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
const { S3Client, HeadBucketCommand } = require('@aws-sdk/client-s3');
const provisionSvc = require('../services/provision.service');
const runtimeConfig = require('../config/runtime');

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

    const s3Configured = !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.S3_BUCKET_NAME);
    const dockerOk = await provisionSvc.dockerAvailable();

    res.json({
        success: true,
        data: {
            mongo: { connected: mongoOk, readyState: mongoState, uriConfigured: !!process.env.MONGO_URI },
            redis: { connected: redisOk, urlConfigured: !!process.env.REDIS_URL },
            s3: {
                configured: s3Configured,
                bucket: process.env.S3_BUCKET_NAME || null,
                region: process.env.AWS_REGION || null
            },
            docker: { available: dockerOk },
            // True if ANYTHING required is missing — UI uses this to decide
            // whether to gate the rest of the app behind the Connection page.
            // S3 is NOT in this gate (the platform boots without it; uploads
            // just fail until configured), but the wizard surfaces it.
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
    for (const [k, v] of Object.entries(updates)) {
        if (typeof v !== 'string') continue;
        if (v.includes('\n') || v.includes('\r') || v.includes('`') || v.includes('$(') || v.includes('${')) {
            throw new Error(`Env value for ${k} contains forbidden characters (newline, backtick, or shell substitution)`);
        }
    }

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
            return `${key}="${updates[key]}"`;
        }
        return line;
    });
    for (const [k, v] of Object.entries(updates)) {
        if (!seen.has(k)) next.push(`${k}="${v}"`);
    }
    fs.writeFileSync(ENV_PATH, next.filter((l, i) => l !== '' || i === next.length - 1).join('\n'));
}

const connect = async (req, res) => {
    const SetupState = require('../models/SetupState');
    try {
        const setupState = await SetupState.getOrCreate();
        if (setupState.complete) {
            return res.status(403).json({
                success: false,
                message: 'Setup is already complete. Bootstrap endpoints are disabled.'
            });
        }
    } catch (err) {
        // Mongo not available yet — allow bootstrap
    }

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

    runtimeConfig.set(updates);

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

/**
 * Bring up MongoDB locally via Docker and persist the resulting URI.
 * Hot-reconnects mongoose on success.
 */
const autoProvisionMongo = async (req, res) => {
    const SetupState = require('../models/SetupState');
    try {
        const setupState = await SetupState.getOrCreate();
        if (setupState.complete) {
            return res.status(403).json({
                success: false,
                message: 'Setup is already complete. Bootstrap endpoints are disabled.'
            });
        }
    } catch (err) {
        // Mongo not available yet — allow bootstrap
    }

    try {
        const { uri, mode } = await provisionSvc.provisionMongo();

        try {
            _writeEnvFile({ MONGO_URI: uri });
        } catch (err) {
            return res.status(500).json({ success: false, message: `Could not write .env: ${err.message}` });
        }
        runtimeConfig.set({ MONGO_URI: uri });

        try {
            if (mongoose.connection.readyState !== 0) {
                await mongoose.disconnect();
            }
            await mongoose.connect(uri);
        } catch (err) {
            return res.status(500).json({ success: false, message: `Mongo hot-reconnect failed: ${err.message}` });
        }

        res.json({
            success: true,
            data: { uri, mode, mongoReconnected: true }
        });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

/**
 * Bring up Redis locally via Docker and persist the URL. Socket.io's adapter
 * binds at boot so a restart is still required even after we provision —
 * we report restartRequired: true so the wizard shows the right banner.
 */
const autoProvisionRedis = async (req, res) => {
    const SetupState = require('../models/SetupState');
    try {
        const setupState = await SetupState.getOrCreate();
        if (setupState.complete) {
            return res.status(403).json({
                success: false,
                message: 'Setup is already complete. Bootstrap endpoints are disabled.'
            });
        }
    } catch (err) {
        // Mongo not available yet — allow bootstrap
    }

    try {
        const { url, mode } = await provisionSvc.provisionRedis();

        try {
            _writeEnvFile({ REDIS_URL: url });
        } catch (err) {
            return res.status(500).json({ success: false, message: `Could not write .env: ${err.message}` });
        }
        runtimeConfig.set({ REDIS_URL: url });

        res.json({
            success: true,
            data: { url, mode, redisRestartRequired: true }
        });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

/**
 * Validate AWS credentials by HEAD-ing the bucket, then persist them. The
 * S3 client is constructed per-call so we don't need to restart the server
 * — uploads pick up the new env on the next call. Returns 400 with the AWS
 * error if validation fails (most useful: bucket not found, signature
 * mismatch, region wrong).
 */
const configureS3 = async (req, res) => {
    const { accessKeyId, secretAccessKey, region, bucket } = req.body || {};
    if (!accessKeyId || !secretAccessKey || !bucket) {
        return res.status(400).json({
            success: false,
            message: 'accessKeyId, secretAccessKey, and bucket are required.'
        });
    }
    const resolvedRegion = region || process.env.AWS_REGION || 'ap-south-1';

    try {
        const client = new S3Client({
            region: resolvedRegion,
            credentials: { accessKeyId, secretAccessKey }
        });
        await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch (err) {
        const msg = err?.$metadata?.httpStatusCode === 301
            ? `Bucket exists but is in a different region. Try the correct region.`
            : (err.message || 'S3 validation failed');
        return res.status(400).json({ success: false, message: `S3 validation failed: ${msg}` });
    }

    try {
        _writeEnvFile({
            AWS_ACCESS_KEY_ID: accessKeyId,
            AWS_SECRET_ACCESS_KEY: secretAccessKey,
            AWS_REGION: resolvedRegion,
            S3_BUCKET_NAME: bucket,
            AWS_S3_BUCKET: bucket
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: `Could not write .env: ${err.message}` });
    }
    runtimeConfig.set({
        AWS_ACCESS_KEY_ID: accessKeyId,
        AWS_SECRET_ACCESS_KEY: secretAccessKey,
        AWS_REGION: resolvedRegion,
        S3_BUCKET_NAME: bucket,
        AWS_S3_BUCKET: bucket
    });

    try {
        const SetupState = require('../models/SetupState');
        const state = await SetupState.getOrCreate();
        state.steps.s3Configured = true;
        state.steps.awsCredentialsSet = true;
        state.complete = Object.values(state.steps.toObject()).every(Boolean);
        await state.save();
    } catch (e) {
        console.error('SetupState.s3Configured flag write failed:', e.message);
    }

    res.json({
        success: true,
        data: { bucket, region: resolvedRegion, configured: true }
    });
};

module.exports = { status, connect, autoProvisionMongo, autoProvisionRedis, configureS3 };
