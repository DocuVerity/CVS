const mongoose = require('mongoose');

const remarkSchema = new mongoose.Schema({
    when: { type: mongoose.Schema.Types.Mixed, default: null },
    message: { type: String, default: '' }
}, { _id: false });

const claimSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    triggerCondition: { type: mongoose.Schema.Types.Mixed, default: null },
    eligibilityFormula: { type: mongoose.Schema.Types.Mixed, default: null },
    approvedRemark: { type: String, default: 'Approved' },
    ineligibleRemarks: { type: [remarkSchema], default: [] },
    notTriggeredRemark: { type: String, default: 'No Claim' },
    order: { type: Number, default: 100 }
}, { _id: false });

const claimEligibilitiesSchema = new mongoose.Schema({
    singletonKey: { type: String, default: 'claimEligibilities', unique: true },
    claims: { type: [claimSchema], default: [] },
    isFrozen: { type: Boolean, default: false },
    updatedBy: { type: String, default: null }
}, { timestamps: true });

// Minimal brand-neutral starter. Admins define claim types (retail / loyalty /
// custom) with their trigger conditions and eligibility formulas via
// /admin/claim-eligibilities during onboarding.
const STARTER_CLAIMS = {
    singletonKey: 'claimEligibilities',
    claims: [],
    isFrozen: false
};

claimEligibilitiesSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'claimEligibilities' });
    if (!doc) doc = await this.create(STARTER_CLAIMS);
    return doc;
};

claimEligibilitiesSchema.statics.STARTER_CLAIMS = STARTER_CLAIMS;

module.exports = mongoose.model('ClaimEligibilities', claimEligibilitiesSchema);
