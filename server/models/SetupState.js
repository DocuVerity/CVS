const mongoose = require('mongoose');

const SetupStateSchema = new mongoose.Schema(
    {
        // Singleton document — there is only ever one row.
        singletonKey: { type: String, default: 'setup', unique: true },
        complete: { type: Boolean, default: false },
        steps: {
            adminPasswordSet: { type: Boolean, default: false },
            engineConfigured: { type: Boolean, default: false },
            awsCredentialsSet: { type: Boolean, default: false },
            s3Configured: { type: Boolean, default: false },
            ec2FleetReady: { type: Boolean, default: false },
            retailMasterUploaded: { type: Boolean, default: false },
            rulesSeeded: { type: Boolean, default: false }
        }
    },
    { timestamps: true, collection: 'setup_state' }
);

SetupStateSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'setup' });
    if (!doc) doc = await this.create({ singletonKey: 'setup' });
    return doc;
};

module.exports = mongoose.model('SetupState', SetupStateSchema);
