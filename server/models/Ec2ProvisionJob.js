/**
 * Ec2ProvisionJob — append-only log of fleet provision/decommission attempts.
 * The UI tails this collection (via Mongo change streams) for live status.
 */
const mongoose = require('mongoose');

const Ec2ProvisionJobSchema = new mongoose.Schema(
    {
        deploymentId: { type: String, required: true },
        action: { type: String, enum: ['provision', 'redeploy', 'decommission'], required: true },
        status: {
            type: String,
            enum: ['queued', 'provisioning', 'code_push', 'smoke_test', 'ready', 'failed', 'destroyed'],
            default: 'queued'
        },
        fleetSize: Number,
        instanceType: String,
        region: String,
        events: [
            {
                ts: { type: Date, default: Date.now },
                level: { type: String, enum: ['info', 'warn', 'error'], default: 'info' },
                message: String
            }
        ],
        result: {
            instanceIds: [String],
            jobsQueueUrl: String,
            resultsQueueUrl: String,
            artifactsBucket: String,
            workerRoleArn: String,
            errorMessage: String
        },
        startedAt: { type: Date, default: Date.now },
        finishedAt: { type: Date, default: null }
    },
    { timestamps: true, collection: 'ec2_provision_jobs' }
);

module.exports = mongoose.model('Ec2ProvisionJob', Ec2ProvisionJobSchema);
