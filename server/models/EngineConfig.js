/**
 * EngineConfig — singleton document.
 *
 * Schema mirrors shared-schemas/engine_config.schema.json. AWS credentials are
 * stored as `accessKeyIdCiphertext` / `secretAccessKeyCiphertext`; plaintext
 * never lives at rest in this collection.
 */
const mongoose = require('mongoose');

const EngineConfigSchema = new mongoose.Schema(
    {
        singletonKey: { type: String, default: 'engine', unique: true },
        engine: { type: String, enum: ['bedrock', 'selfhosted'], default: 'bedrock' },

        aws: {
            accessKeyIdCiphertext: { type: String, default: null },
            secretAccessKeyCiphertext: { type: String, default: null },
            region: { type: String, default: 'ap-south-1' },
            lastValidatedAt: { type: Date, default: null },
            lastValidationError: { type: String, default: null }
        },

        bedrock: {
            textModelId: {
                type: String,
                default: 'apac.anthropic.claude-3-7-sonnet-20250219-v1:0'
            },
            visionModelId: {
                type: String,
                default: 'apac.anthropic.claude-3-7-sonnet-20250219-v1:0'
            }
        },

        selfhosted: {
            sqsJobsQueueUrl: { type: String, default: null },
            sqsResultsQueueUrl: { type: String, default: null },
            artifactsBucket: { type: String, default: null },
            instanceIds: { type: [String], default: [] },
            fleetSize: { type: Number, default: 0 },
            instanceType: { type: String, default: 't3.medium' },
            region: { type: String, default: 'ap-south-1' },
            fleetStatus: {
                type: String,
                enum: ['not_provisioned', 'provisioning', 'code_push', 'smoke_test', 'ready', 'failed'],
                default: 'not_provisioned'
            },
            lastSmokeTestAt: { type: Date, default: null },
            lastSmokeTestError: { type: String, default: null },
            // HMAC secret for worker -> Node webhook auth.
            // Stored encrypted via secretStore (same key as AWS creds).
            webhookSecretCiphertext: { type: String, default: null }
        },

        updatedBy: { type: String, default: null }
    },
    { timestamps: true, collection: 'engine_config' }
);

EngineConfigSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'engine' });
    if (!doc) doc = await this.create({ singletonKey: 'engine' });
    return doc;
};

module.exports = mongoose.model('EngineConfig', EngineConfigSchema);
