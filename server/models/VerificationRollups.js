const mongoose = require('mongoose');

const invalidRemarkSchema = new mongoose.Schema({
    when: { type: mongoose.Schema.Types.Mixed, default: null },
    message: { type: String, default: '' }
}, { _id: false });

const rollupSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    validValue: { type: String, default: 'valid' },
    invalidValue: { type: String, default: 'invalid' },
    validIf: { type: mongoose.Schema.Types.Mixed, default: null },
    fallbackTo: { type: mongoose.Schema.Types.Mixed, default: null },
    validRemark: { type: String, default: '' },
    invalidRemarks: { type: [invalidRemarkSchema], default: [] },
    order: { type: Number, default: 100 }
}, { _id: false });

const verificationRollupsSchema = new mongoose.Schema({
    singletonKey: { type: String, default: 'verificationRollups', unique: true },
    rollups: { type: [rollupSchema], default: [] },
    isFrozen: { type: Boolean, default: false },
    updatedBy: { type: String, default: null }
}, { timestamps: true });

// Minimal brand-neutral starter. Admins define rollups (customer / vehicle /
// document verification, or whatever the brand needs) via
// /admin/verification-rollups during onboarding.
const STARTER_ROLLUPS = {
    singletonKey: 'verificationRollups',
    rollups: [],
    isFrozen: false
};

verificationRollupsSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'verificationRollups' });
    if (!doc) doc = await this.create(STARTER_ROLLUPS);
    return doc;
};

verificationRollupsSchema.statics.STARTER_ROLLUPS = STARTER_ROLLUPS;

module.exports = mongoose.model('VerificationRollups', verificationRollupsSchema);
