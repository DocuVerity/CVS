/**
 * EC2 controller — fleet provisioning + worker webhooks.
 *
 *   POST   /api/ec2/provision        admin   — kick off provisioning (returns immediately, async)
 *   POST   /api/ec2/decommission     admin   — terraform destroy
 *   GET    /api/ec2/jobs             auth    — list recent provision jobs
 *   GET    /api/ec2/jobs/:id         auth    — single job (poll-friendly)
 *   POST   /api/ec2/job-result       worker  — HMAC-secured callback from sqs_worker.py
 *   POST   /api/ec2/heartbeat        worker  — best-effort ping; updates EC2Instance liveness
 */

const crypto = require('crypto');
const Ec2ProvisionJob = require('../models/Ec2ProvisionJob');
const EngineConfig = require('../models/EngineConfig');
const { provision, decommission } = require('../services/ec2Provisioner');
const { decrypt } = require('../services/secretStore');

const inflight = new Map(); // deploymentId -> Promise

function _verifyHmac(req) {
    const sig = req.header('X-Worker-Signature');
    const messageId = req.body?.messageId;
    if (!sig || !messageId) return false;
    return EngineConfig.getOrCreate().then((cfg) => {
        if (!cfg.selfhosted.webhookSecretCiphertext) return false;
        const secret = decrypt(cfg.selfhosted.webhookSecretCiphertext);
        const expected = crypto.createHmac('sha256', secret).update(messageId).digest('hex');
        try {
            return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
        } catch { return false; }
    });
}

const startProvision = async (req, res) => {
    try {
        const { fleetSize = 1, instanceType = 't3.medium', region = 'ap-south-1' } = req.body || {};
        const cfg = await EngineConfig.getOrCreate();
        const deploymentId = cfg._id.toString().slice(-12);
        if (inflight.has(deploymentId)) {
            return res.status(409).json({ success: false, message: 'A provision job is already in flight.' });
        }
        const p = provision({ fleetSize, instanceType, region })
            .catch((e) => console.error('[ec2] provision failed', e))
            .finally(() => inflight.delete(deploymentId));
        inflight.set(deploymentId, p);
        res.status(202).json({ success: true, message: 'Provisioning started.' });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

const startDecommission = async (_req, res) => {
    try {
        const cfg = await EngineConfig.getOrCreate();
        const deploymentId = cfg._id.toString().slice(-12);
        if (inflight.has(deploymentId)) {
            return res.status(409).json({ success: false, message: 'A provision job is already in flight.' });
        }
        const p = decommission()
            .catch((e) => console.error('[ec2] decommission failed', e))
            .finally(() => inflight.delete(deploymentId));
        inflight.set(deploymentId, p);
        res.status(202).json({ success: true, message: 'Decommission started.' });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

const listJobs = async (_req, res) => {
    try {
        const jobs = await Ec2ProvisionJob.find({}).sort({ createdAt: -1 }).limit(20).lean();
        res.json({ success: true, data: jobs });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

const getJob = async (req, res) => {
    try {
        const job = await Ec2ProvisionJob.findById(req.params.id).lean();
        if (!job) return res.status(404).json({ success: false, message: 'Not found' });
        res.json({ success: true, data: job });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

const jobResult = async (req, res) => {
    try {
        const ok = await _verifyHmac(req);
        if (!ok) return res.status(401).json({ success: false, message: 'Bad HMAC' });
        const { messageId, kind, payload } = req.body;
        // For Phase 4 the controller just logs the result back into the latest job.
        const latest = await Ec2ProvisionJob.findOne({}).sort({ createdAt: -1 });
        if (latest) {
            latest.events.push({ ts: new Date(), level: 'info', message: `worker result kind=${kind} msg=${messageId}` });
            await latest.save();
        }
        // The router for live job dispatch (Bedrock or selfhosted-result-fanout) ships in Phase 5.
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

const heartbeat = async (req, res) => {
    try {
        const { instanceId, state } = req.body || {};
        // Stash in memory for now — proper EC2Instance model lands when Phase 5
        // ties heartbeats to a tracked-instance collection.
        global.__ec2HeartbeatCache = global.__ec2HeartbeatCache || new Map();
        global.__ec2HeartbeatCache.set(instanceId, { state, ts: Date.now() });
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

const fleet = async (_req, res) => {
    try {
        const cfg = await EngineConfig.getOrCreate();
        const cache = global.__ec2HeartbeatCache || new Map();
        const now = Date.now();
        const instances = (cfg.selfhosted.instanceIds || []).map((id) => {
            const hb = cache.get(id);
            return {
                instanceId: id,
                state: hb?.state || 'unknown',
                lastHeartbeat: hb?.ts || null,
                stale: !hb || (now - hb.ts > 90_000)
            };
        });
        res.json({
            success: true,
            data: {
                fleetStatus: cfg.selfhosted.fleetStatus,
                fleetSize: cfg.selfhosted.fleetSize,
                instanceType: cfg.selfhosted.instanceType,
                region: cfg.selfhosted.region,
                lastSmokeTestAt: cfg.selfhosted.lastSmokeTestAt,
                lastSmokeTestError: cfg.selfhosted.lastSmokeTestError,
                instances
            }
        });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
};

module.exports = { startProvision, startDecommission, listJobs, getJob, jobResult, heartbeat, fleet };
