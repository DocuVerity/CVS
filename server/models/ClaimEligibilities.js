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

// Minimal brand-neutral starter. Seeds four claim types matching CVS semantics.
const STARTER_CLAIMS = {
    singletonKey: 'claimEligibilities',
    claims: [
        {
            key: 'retail',
            label: 'Retail Claim',
            triggerCondition: { op: 'record_field_equals', args: ['retailClaim', 'Yes'] },
            eligibilityFormula: { op: 'and', args: [
                { op: 'document_valid', args: ['tax_invoice'] },
                { op: 'any_document_valid_in_category', args: ['kyc_documents'] }
            ]},
            approvedRemark: 'Retail claim approved',
            ineligibleRemarks: [
                { when: { op: 'not', args: [{ op: 'document_valid', args: ['tax_invoice'] }] }, message: 'Tax Invoice invalid or missing' }
            ],
            notTriggeredRemark: 'No retail claim',
            order: 1
        },
        {
            key: 'loyalty',
            label: 'Loyalty Claim',
            triggerCondition: { op: 'record_field_equals', args: ['loyaltyClaim', 'Yes'] },
            eligibilityFormula: { op: 'document_valid', args: ['tax_invoice'] },
            approvedRemark: 'Loyalty claim approved',
            ineligibleRemarks: [
                { when: { op: 'true', args: [] }, message: 'Loyalty requirements not met' }
            ],
            notTriggeredRemark: 'No loyalty claim',
            order: 2
        },
        {
            key: 'exchange',
            label: 'Exchange Claim',
            triggerCondition: { op: 'record_field_equals', args: ['exchangeClaim', 'Yes'] },
            eligibilityFormula: { op: 'document_valid', args: ['tax_invoice'] },
            approvedRemark: 'Exchange claim approved',
            ineligibleRemarks: [
                { when: { op: 'true', args: [] }, message: 'Exchange requirements not met' }
            ],
            notTriggeredRemark: 'No exchange claim',
            order: 3
        },
        {
            key: 'corporate',
            label: 'Corporate Claim',
            triggerCondition: { op: 'record_field_equals', args: ['corporateClaim', 'Yes'] },
            eligibilityFormula: { op: 'document_valid', args: ['tax_invoice'] },
            approvedRemark: 'Corporate claim approved',
            ineligibleRemarks: [
                { when: { op: 'true', args: [] }, message: 'Corporate requirements not met' }
            ],
            notTriggeredRemark: 'No corporate claim',
            order: 4
        }
    ],
    isFrozen: false
};

claimEligibilitiesSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'claimEligibilities' });
    if (!doc) doc = await this.create(STARTER_CLAIMS);
    return doc;
};

claimEligibilitiesSchema.statics.STARTER_CLAIMS = STARTER_CLAIMS;

module.exports = mongoose.model('ClaimEligibilities', claimEligibilitiesSchema);
