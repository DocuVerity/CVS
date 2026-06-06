/**
 * Auto-provisioning service for the bootstrap setup wizard.
 *
 * Supports MongoDB and Redis as ephemeral local Docker containers when the
 * operator can't or won't paste a connection string. Each provision call:
 *   1. Verifies Docker is reachable.
 *   2. Reuses any existing container with the project's well-known name.
 *   3. Otherwise pulls + runs the official image with a randomized password
 *      (Mongo) or a fresh container (Redis), publishing a localhost port.
 *   4. Probes the resulting URI/URL by attempting a real client connection
 *      with a short timeout — so the wizard can't move forward unless the
 *      service actually answers.
 *
 * The container names are stable (`cvs_mongo`, `cvs_redis`) so re-running
 * the wizard is idempotent. Credentials live only inside the container env
 * + server/.env (written by system.controller). No system-level installs.
 */
const { exec } = require('child_process');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { createClient } = require('redis');

const run = (cmd, opts = {}) => new Promise((resolve, reject) => {
    exec(cmd, { timeout: opts.timeout || 30000, windowsHide: true }, (err, stdout, stderr) => {
        if (err) return reject(Object.assign(err, { stdout, stderr }));
        resolve({ stdout: (stdout || '').toString().trim(), stderr: (stderr || '').toString().trim() });
    });
});

const dockerAvailable = async () => {
    try {
        await run('docker info --format "{{.ServerVersion}}"', { timeout: 5000 });
        return true;
    } catch {
        return false;
    }
};

const containerExists = async (name) => {
    try {
        const { stdout } = await run(`docker ps -a --filter name=^/${name}$ --format "{{.Names}}"`);
        return stdout === name;
    } catch {
        return false;
    }
};

const containerRunning = async (name) => {
    try {
        const { stdout } = await run(`docker ps --filter name=^/${name}$ --format "{{.Names}}"`);
        return stdout === name;
    } catch {
        return false;
    }
};

const startIfStopped = async (name) => {
    if (await containerRunning(name)) return;
    if (await containerExists(name)) {
        await run(`docker start ${name}`);
    }
};

const probeMongo = async (uri, timeoutMs = 8000) => {
    const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: timeoutMs }).asPromise();
    await conn.close();
};

const probeRedis = async (url, timeoutMs = 8000) => {
    const client = createClient({ url, socket: { connectTimeout: timeoutMs, family: 0 } });
    let connectError = null;
    client.on('error', (e) => { connectError = e; });
    await client.connect();
    if (connectError) throw connectError;
    await client.ping();
    await client.quit();
};

/**
 * Bring up Mongo as cvs_mongo on localhost:27017 with a random root password.
 * Idempotent — reuses an existing container if its name matches.
 *
 * Returns { uri, mode: 'reused' | 'created' } on success.
 */
const provisionMongo = async () => {
    if (!(await dockerAvailable())) {
        throw new Error('Docker is not running. Start Docker Desktop or paste a MongoDB URI manually.');
    }

    const NAME = 'cvs_mongo';
    const PORT = 27017;
    const DB = 'claim-platform';

    if (await containerExists(NAME)) {
        await startIfStopped(NAME);
        const { stdout: envOut } = await run(`docker exec ${NAME} printenv MONGO_INITDB_ROOT_USERNAME MONGO_INITDB_ROOT_PASSWORD`);
        const lines = envOut.split('\n').filter(Boolean);
        const user = lines[0] || 'cvs';
        const pass = lines[1] || '';
        const uri = pass
            ? `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@localhost:${PORT}/${DB}?authSource=admin`
            : `mongodb://localhost:${PORT}/${DB}`;
        for (let i = 0; i < 30; i++) {
            try { await probeMongo(uri, 1500); return { uri, mode: 'reused' }; }
            catch { await new Promise(r => setTimeout(r, 1000)); }
        }
        throw new Error('Existing cvs_mongo container did not become reachable within 30s.');
    }

    const user = 'cvs';
    const pass = crypto.randomBytes(18).toString('base64url');
    await run(
        `docker run -d --restart unless-stopped --name ${NAME} ` +
        `-p ${PORT}:27017 ` +
        `-e MONGO_INITDB_ROOT_USERNAME=${user} ` +
        `-e MONGO_INITDB_ROOT_PASSWORD=${pass} ` +
        `mongo:7`,
        { timeout: 180000 }
    );

    const uri = `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@localhost:${PORT}/${DB}?authSource=admin`;

    for (let i = 0; i < 60; i++) {
        try { await probeMongo(uri, 1500); return { uri, mode: 'created' }; }
        catch { await new Promise(r => setTimeout(r, 1000)); }
    }
    throw new Error('Mongo container started but did not accept connections within 60s.');
};

/**
 * Bring up Redis as cvs_redis on localhost:6379 (no auth — local-only).
 * Returns { url, mode } on success.
 */
const provisionRedis = async () => {
    if (!(await dockerAvailable())) {
        throw new Error('Docker is not running. Start Docker Desktop or paste a Redis URL manually.');
    }

    const NAME = 'cvs_redis';
    const PORT = 6379;
    const url = `redis://localhost:${PORT}`;

    if (await containerExists(NAME)) {
        await startIfStopped(NAME);
        for (let i = 0; i < 30; i++) {
            try { await probeRedis(url, 1500); return { url, mode: 'reused' }; }
            catch { await new Promise(r => setTimeout(r, 1000)); }
        }
        throw new Error('Existing cvs_redis container did not become reachable within 30s.');
    }

    await run(
        `docker run -d --restart unless-stopped --name ${NAME} -p ${PORT}:6379 redis:7-alpine`,
        { timeout: 120000 }
    );

    for (let i = 0; i < 30; i++) {
        try { await probeRedis(url, 1500); return { url, mode: 'created' }; }
        catch { await new Promise(r => setTimeout(r, 1000)); }
    }
    throw new Error('Redis container started but did not accept connections within 30s.');
};

module.exports = {
    dockerAvailable,
    provisionMongo,
    provisionRedis,
    probeMongo,
    probeRedis
};
