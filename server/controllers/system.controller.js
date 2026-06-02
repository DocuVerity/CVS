/**
 * /api/system endpoints — pre-auth bootstrap.
 *
 *   GET  /api/system/status   — returns mongo + redis connectivity flags
 *   POST /api/system/connect  — accepts { mongoUri, redisUrl }, validates each
 *                               by attempting a real connection, persists to
 *                               server/.env, and hot-reconnects Mongo. Redis
 *                               needs a process restart because Socket.io's
 *                               Redis adapter binds at boot.
 *
 * These are intentionally NOT behind `protect` — until Mongo is up there is
 * no User collection to authenticate against.
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { createClient } = require('redis');

const ENV_PATH = path.resolve(__dirname, '..', '.env');

const status = async (req, res) => {
    const mongoState = mongoose.connection.readyState; // 0 disconnected, 1 connected, 2 connecting, 3 disconnecting
    const mongoOk = mongoState === 1;

    let redisOk = false;
    try {
        const pubClient = req.app.get('redisPubClient');
        if (pubClient && pubClient.isReady) {
            await pubClient.ping();
            redisOk = true;
        }
    } catch { /* not connected */ }

    res.json({
        success: true,
        data: {
            mongo: { connected: mongoOk, readyState: mongoState, uriConfigured: !!process.env.MONGO_URI },
            redis: { connected: redisOk, urlConfigured: !!process.env.REDIS_URL },
            // True if ANYTHING is missing — UI uses this to decide whether to
            // gate the rest of the app behind the Connection page.
            needsConfiguration: !mongoOk || !process.env.MONGO_URI || !process.env.REDIS_URL
        }
    });
};

async function _testMongo(uri) {
    // Use a one-shot connection — don't reuse the global mongoose.
    const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 }).asPromise();
    await conn.close();
}

async function _testRedis(url) {
    const client = createClient({ url, socket: { connectTimeout: 5000, family: 0 } });
    let connectError = null;
    client.on('error', (e) => { connectError = e; });
    await client.connect();
    if (connectError) throw connectError;
    await client.ping();
    await client.quit();
}

function _writeEnvFile(updates) {
    let lines = [];
    if (fs.existsSync(ENV_PATH)) {
        lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
    }
    const seen = new Set();
    const next = lines.map((line) => {
        const m = line.match(/^([A-Z0-9_]+)=/);
        if (!m) return line;
        const key = m[1];
        if (key in updates) {
            seen.add(key);
            return `${key}=${updates[key]}`;
        }
        return line;
    });
    for (const [k, v] of Object.entries(updates)) {
        if (!seen.has(k)) next.push(`${k}=${v}`);
    }
    fs.writeFileSync(ENV_PATH, next.filter((l, i) => l !== '' || i === next.length - 1).join('\n'));
}

const connect = async (req, res) => {
    const { mongoUri, redisUrl } = req.body || {};
    if (!mongoUri && !redisUrl) {
        return res.status(400).json({ success: false, message: 'mongoUri or redisUrl is required.' });
    }

    const updates = {};
    let mongoReconnected = false;
    let redisRestartRequired = false;

    try {
        if (mongoUri) {
            await _testMongo(mongoUri);
            updates.MONGO_URI = mongoUri;
        }
        if (redisUrl) {
            await _testRedis(redisUrl);
            updates.REDIS_URL = redisUrl;
        }
    } catch (err) {
        return res.status(400).json({ success: false, message: `Connection test failed: ${err.message}` });
    }

    try {
        _writeEnvFile(updates);
    } catch (err) {
        return res.status(500).json({ success: false, message: `Could not write .env: ${err.message}` });
    }

    // Update the live process so subsequent module loads see the new values.
    Object.assign(process.env, updates);

    // Hot-reconnect Mongo: mongoose handles disconnect+reconnect cleanly.
    if (mongoUri) {
        try {
            if (mongoose.connection.readyState !== 0) {
                await mongoose.disconnect();
            }
            await mongoose.connect(mongoUri);
            mongoReconnected = true;
        } catch (err) {
            return res.status(500).json({ success: false, message: `Mongo hot-reconnect failed: ${err.message}` });
        }
    }

    // Redis: the running pubClient is bound to Socket.io's adapter. Hot-swap
    // is risky (in-flight subscriptions), so signal a restart.
    if (redisUrl) redisRestartRequired = true;

    res.json({
        success: true,
        data: {
            updated: Object.keys(updates),
            mongoReconnected,
            redisRestartRequired,
            envPath: ENV_PATH
        }
    });
};

module.exports = { status, connect };
