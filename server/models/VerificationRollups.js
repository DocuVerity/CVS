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

// Minimal brand-neutral starter. Seeds three rollups matching CVS semantics.
const STARTER_ROLLUPS = {
    singletonKey: 'verificationRollups',
    rollups: [
        {
            key: 'customer_verification',
            label: 'Customer Verification',
            validValue: 'valid',
            invalidValue: 'invalid',
            validIf: { op: 'any_document_valid_in_category', args: ['kyc_documents'] },
            fallbackTo: null,
            validRemark: 'Customer identity verified',
            invalidRemarks: [
                { when: { op: 'not', args: [{ op: 'any_document_present_in_category', args: ['kyc_documents'] }] }, message: 'No KYC document found' }
            ],
            order: 1
        },
        {
            key: 'vehicle_verification',
            label: 'Vehicle Verification',
            validValue: 'valid',
            invalidValue: 'inconsistent',
            validIf: { op: 'all_documents_valid', args: [['tax_invoice']] },
            fallbackTo: null,
            validRemark: 'Vehicle documentation verified',
            invalidRemarks: [
                { when: { op: 'not', args: [{ op: 'document_present', args: ['tax_invoice'] }] }, message: 'Tax Invoice not found' }
            ],
            order: 2
        },
        {
            key: 'document_verification',
            label: 'Document Verification',
            validValue: 'completed',
            invalidValue: 'pending',
            validIf: { op: 'and', args: [
                { op: 'document_valid', args: ['tax_invoice'] },
                { op: 'any_document_valid_in_category', args: ['kyc_documents'] }
            ]},
            fallbackTo: null,
            validRemark: 'All required documents verified',
            invalidRemarks: [
                { when: { op: 'not', args: [{ op: 'document_present', args: ['tax_invoice'] }] }, message: 'Tax Invoice not found' }
            ],
            order: 3
        }
    ],
    isFrozen: false
};

verificationRollupsSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'verificationRollups' });
    if (!doc) doc = await this.create(STARTER_ROLLUPS);
    return doc;
};

verificationRollupsSchema.statics.STARTER_ROLLUPS = STARTER_ROLLUPS;

module.exports = mongoose.model('VerificationRollups', verificationRollupsSchema);
