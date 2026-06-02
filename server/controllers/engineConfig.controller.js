/**
 * EngineConfig controller — admin-only.
 *
 *   GET    /api/engine            -> sanitized current config (no plaintext secrets, no ciphertext)
 *   PUT    /api/engine            -> patch engine + bedrock model IDs + fleet sizing
 *   PUT    /api/engine/aws        -> set AWS credentials (encrypted at rest)
 *   POST   /api/engine/validate   -> dry-run validation (calls STS GetCallerIdentity)
 *   POST   /api/engine/switch     -> switch active engine, hard-gated
 */

const EngineConfig = require('../models/EngineConfig');
const SetupState = require('../models/SetupState');
const { encrypt, decrypt, isMasterKeyConfigured } = require('../services/secretStore');

const sanitize = (cfg) => {
    const o = cfg.toObject ? cfg.toObject() : cfg;
    return {
        engine: o.engine,
        aws: {
            hasCredentials: !!(o.aws?.accessKeyIdCiphertext && o.aws?.secretAccessKeyCiphertext),
            region: o.aws?.region || 'ap-south-1',
            lastValidatedAt: o.aws?.lastValidatedAt || null,
            lastValidationError: o.aws?.lastValidationError || null
        },
        bedrock: {
            textModelId: o.bedrock?.textModelId,
            visionModelId: o.bedrock?.visionModelId
        },
        selfhosted: {
            sqsJobsQueueUrl: o.selfhosted?.sqsJobsQueueUrl || null,
            sqsResultsQueueUrl: o.selfhosted?.sqsResultsQueueUrl || null,
            fleetSize: o.selfhosted?.fleetSize || 0,
            instanceType: o.selfhosted?.instanceType || 't3.medium',
            region: o.selfhosted?.region || 'ap-south-1',
            fleetStatus: o.selfhosted?.fleetStatus || 'not_provisioned',
            lastSmokeTestAt: o.selfhosted?.lastSmokeTestAt || null,
            lastSmokeTestError: o.selfhosted?.lastSmokeTestError || null
        },
        updatedAt: o.updatedAt,
        updatedBy: o.updatedBy
    };
};

const getEngineConfig = async (_req, res) => {
    try {
        const cfg = await EngineConfig.getOrCreate();
        res.json({ success: true, data: sanitize(cfg), masterKeyConfigured: isMasterKeyConfigured() });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const updateEngineConfig = async (req, res) => {
    try {
        const cfg = await EngineConfig.getOrCreate();
        const { bedrock, selfhosted } = req.body;

        if (bedrock?.textModelId) cfg.bedrock.textModelId = bedrock.textModelId;
        if (bedrock?.visionModelId) cfg.bedrock.visionModelId = bedrock.visionModelId;

        if (selfhosted?.fleetSize !== undefined) cfg.selfhosted.fleetSize = selfhosted.fleetSize;
        if (selfhosted?.instanceType) cfg.selfhosted.instanceType = selfhosted.instanceType;
        if (selfhosted?.region) cfg.selfhosted.region = selfhosted.region;

        cfg.updatedBy = req.user?.username || null;
        await cfg.save();
        res.json({ success: true, data: sanitize(cfg) });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const updateAwsCredentials = async (req, res) => {
    try {
        if (!isMasterKeyConfigured()) {
            return res.status(500).json({
                success: false,
                message: 'PLATFORM_MASTER_KEY env var is not set. Configure it before saving AWS credentials.'
            });
        }
        const { accessKeyId, secretAccessKey, region } = req.body;
        if (!accessKeyId || !secretAccessKey) {
            return res.status(400).json({ success: false, message: 'accessKeyId and secretAccessKey are required.' });
        }
        const cfg = await EngineConfig.getOrCreate();
        cfg.aws.accessKeyIdCiphertext = encrypt(accessKeyId);
        cfg.aws.secretAccessKeyCiphertext = encrypt(secretAccessKey);
        if (region) cfg.aws.region = region;
        cfg.aws.lastValidatedAt = null;
        cfg.aws.lastValidationError = null;
        cfg.updatedBy = req.user?.username || null;
        await cfg.save();

        // mark setup step done
        try {
            const setup = await SetupState.getOrCreate();
            setup.steps.awsCredentialsSet = true;
            await setup.save();
        } catch { /* non-fatal */ }

        res.json({ success: true, data: sanitize(cfg) });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const validateAwsCredentials = async (_req, res) => {
    try {
        const cfg = await EngineConfig.getOrCreate();
        if (!cfg.aws.accessKeyIdCiphertext) {
            return res.status(400).json({ success: false, message: 'No AWS credentials saved yet.' });
        }

        const accessKeyId = decrypt(cfg.aws.accessKeyIdCiphertext);
        const secretAccessKey = decrypt(cfg.aws.secretAccessKeyCiphertext);
        const region = cfg.aws.region || 'ap-south-1';

        // Lazy-require so the boot path doesn't crash when @aws-sdk/client-sts is missing.
        let STSClient, GetCallerIdentityCommand;
        try {
            ({ STSClient, GetCallerIdentityCommand } = require('@aws-sdk/client-sts'));
        } catch {
            return res.status(501).json({
                success: false,
                message: '@aws-sdk/client-sts is not installed yet — install it to enable validation.'
            });
        }

        const sts = new STSClient({ region, credentials: { accessKeyId, secretAccessKey } });
        try {
            const out = await sts.send(new GetCallerIdentityCommand({}));
            cfg.aws.lastValidatedAt = new Date();
            cfg.aws.lastValidationError = null;
            await cfg.save();
            res.json({
                success: true,
                data: { account: out.Account, arn: out.Arn, region }
            });
        } catch (e) {
            cfg.aws.lastValidationError = e.message;
            await cfg.save();
            res.status(400).json({ success: false, message: `AWS validation failed: ${e.message}` });
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const switchEngine = async (req, res) => {
    try {
        const { engine } = req.body;
        if (!['bedrock', 'selfhosted'].includes(engine)) {
            return res.status(400).json({ success: false, message: `Invalid engine: ${engine}` });
        }

        const cfg = await EngineConfig.getOrCreate();

        // Hard gate: switching to selfhosted requires a ready fleet.
        if (engine === 'selfhosted' && cfg.selfhosted.fleetStatus !== 'ready') {
            return res.status(409).json({
                success: false,
                message:
                    'Cannot switch to self-hosted engine: fleet is not ready. ' +
                    `Current fleet status: ${cfg.selfhosted.fleetStatus}. Provision the fleet first.`
            });
        }

        // Hard gate: bedrock requires AWS credentials present.
        if (engine === 'bedrock' && !cfg.aws.accessKeyIdCiphertext) {
            return res.status(409).json({
                success: false,
                message: 'Cannot switch to Bedrock engine: AWS credentials are not saved yet.'
            });
        }

        cfg.engine = engine;
        cfg.updatedBy = req.user?.username || null;
        await cfg.save();

        try {
            const setup = await SetupState.getOrCreate();
            setup.steps.engineConfigured = true;
            await setup.save();
        } catch { /* non-fatal */ }

        res.json({ success: true, data: sanitize(cfg) });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

module.exports = {
    getEngineConfig,
    updateEngineConfig,
    updateAwsCredentials,
    validateAwsCredentials,
    switchEngine
};
