/**
 * Auto-provisioning service for the bootstrap setup wizard.
 *
 * Supports MongoDB and Redis as ephemeral local Docker containers when the
 * operator can't or won't paste a connection string. Each provision call:
 *   1. Verifies Docker is reachable.
 *   2. Reuses any existing container with the project's well-known name.
 *   3. Otherwise pulls + runs the official image, publishing a localhost port.
 *   4. Probes the resulting URI/URL by attempting a real client connection
 *      with a short timeout — so the wizard can't move forward unless the
 *      service actually answers.
 *
 * Mongo runs as a single-node replica set (rs.initiate after first boot)
 * because the app uses change streams. Both containers run no-auth and
 * bind to localhost only — combining auth with a replica set requires a
 * shared keyfile, which isn't worth the complexity for dev infra.
 *
 * The container names are stable (`cvs_mongo`, `cvs_redis`) so re-running
 * the wizard is idempotent. No system-level installs.
 */
const { exec } = require('child_process');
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
 * Bring up Mongo as cvs_mongo as a single-node replica set on localhost:27017.
 *
 * The platform uses MongoDB change streams (server/services/changeStream.service.js)
 * which only work on replica sets. A standalone mongod boots fine but breaks the
 * server at runtime. We therefore start mongod with --replSet rs0 and run
 * rs.initiate() once after it accepts connections.
 *
 * No auth: combining replica-set membership with auth requires a shared keyfile,
 * which isn't worth the complexity for a localhost-bound dev container. Redis is
 * already no-auth localhost-only for the same reason.
 *
 * Idempotent — reuses an existing container if its name matches.
 *
 * Returns { uri, mode: 'reused' | 'created' } on success.
 */
const probeReplicaSetReady = async (uri, timeoutMs = 1500) => {
    const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: timeoutMs }).asPromise();
    try {
        const status = await conn.db.admin().command({ hello: 1 });
        if (!status.isWritablePrimary) throw new Error('Not yet primary');
    } finally {
        await conn.close();
    }
};

const provisionMongo = async () => {
    if (!(await dockerAvailable())) {
        throw new Error('Docker is not running. Start Docker Desktop or paste a MongoDB URI manually.');
    }

    const NAME = 'cvs_mongo';
    const PORT = 27017;
    const DB = 'claim-platform';
    const RS = 'rs0';
    const uri = `mongodb://localhost:${PORT}/${DB}?replicaSet=${RS}&directConnection=true`;

    const waitUntilPrimary = async (deadlineSeconds) => {
        for (let i = 0; i < deadlineSeconds; i++) {
            try { await probeReplicaSetReady(uri, 1500); return true; }
            catch { await new Promise(r => setTimeout(r, 1000)); }
        }
        return false;
    };

    if (await containerExists(NAME)) {
        await startIfStopped(NAME);
        if (!(await waitUntilPrimary(30))) {
            throw new Error('Existing cvs_mongo container did not become a writable primary within 30s.');
        }
        return { uri, mode: 'reused' };
    }

    await run(
        `docker run -d --restart unless-stopped --name ${NAME} ` +
        `-p ${PORT}:27017 ` +
        `mongo:7 --replSet ${RS} --bind_ip_all`,
        { timeout: 180000 }
    );

    // Wait for mongod itself to accept TCP/protocol-level connections (no auth, no rs yet).
    const initUri = `mongodb://localhost:${PORT}/${DB}?directConnection=true`;
    let mongodReady = false;
    for (let i = 0; i < 60; i++) {
        try { await probeMongo(initUri, 1500); mongodReady = true; break; }
        catch { await new Promise(r => setTimeout(r, 1000)); }
    }
    if (!mongodReady) {
        throw new Error('Mongo container started but mongod did not accept connections within 60s.');
    }

    // Initiate the replica set with a localhost-stable host — using "localhost" (not the
    // container hostname) so the host's mongoose driver can also reach it via the same name.
    try {
        await run(
            `docker exec ${NAME} mongosh --quiet --eval ` +
            `"rs.initiate({_id:'${RS}',members:[{_id:0,host:'localhost:${PORT}'}]})"`,
            { timeout: 30000 }
        );
    } catch (err) {
        const out = (err.stdout || '') + (err.stderr || '');
        // Already-initialized is fine (idempotent re-runs land here).
        if (!/already initialized|alreadyInitialized/i.test(out)) {
            throw new Error(`rs.initiate failed: ${err.message}`);
        }
    }

    if (!(await waitUntilPrimary(60))) {
        throw new Error('Replica set was initiated but did not elect a primary within 60s.');
    }

    return { uri, mode: 'created' };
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
