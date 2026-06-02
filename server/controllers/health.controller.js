/**
 * Admin /api/health/full — deep health for the System Health page.
 *
 * The lightweight /health endpoint (in server.js) is for load balancers.
 * This one returns enough detail to populate the dashboard.
 */

const mongoose = require('mongoose');
const axios = require('axios');
const EngineConfig = require('../models/EngineConfig');
const AuditLog = require('../models/AuditLog');
const Rule = require('../models/Rule');
const SalesRecord = require('../models/SalesRecord');

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || 'http://localhost:5500';

const fullHealth = async (req, res) => {
    const checks = { ts: new Date().toISOString() };

    checks.mongodb = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';

    try {
        const pubClient = req.app.get('redisPubClient');
        if (pubClient) {
            await pubClient.ping();
            checks.redis = 'connected';
        } else {
            checks.redis = 'unknown';
        }
    } catch {
        checks.redis = 'disconnected';
    }

    try {
        await axios.get(`${PYTHON_SERVICE_URL}/health`, { timeout: 2000 });
        checks.pythonService = 'connected';
    } catch (e) {
        checks.pythonService = 'disconnected';
        checks.pythonServiceError = e.message;
    }

    try {
        const cfg = await EngineConfig.getOrCreate();
        checks.engine = {
            engine: cfg.engine,
            awsCredentialsSet: !!cfg.aws.accessKeyIdCiphertext,
            awsLastValidatedAt: cfg.aws.lastValidatedAt,
            fleetStatus: cfg.selfhosted?.fleetStatus,
            fleetSize: cfg.selfhosted?.fleetSize
        };
    } catch (e) {
        checks.engine = { error: e.message };
    }

    try {
        checks.counts = {
            rules: await Rule.countDocuments({}),
            sales: await SalesRecord.countDocuments({})
        };
    } catch (e) {
        checks.counts = { error: e.message };
    }

    try {
        checks.recentAuditLog = await AuditLog.find({}).sort({ createdAt: -1 }).limit(50).lean();
    } catch (e) {
        checks.recentAuditLog = [];
    }

    res.json({ success: true, data: checks });
};

module.exports = { fullHealth };
