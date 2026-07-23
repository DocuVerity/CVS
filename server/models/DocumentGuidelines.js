const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    order: { type: Number, default: 100 }
}, { _id: false });

const fieldCheckSchema = new mongoose.Schema({
    name: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { _id: false });

const fieldSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: {
        type: String,
        enum: ['string', 'number', 'boolean', 'date'],
        default: 'string'
    },
    check: { type: fieldCheckSchema, default: null }
}, { _id: false });

const crossFieldCheckSchema = new mongoose.Schema({
    name: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { _id: false });

const documentSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    category: { type: String, required: true },
    llmTypeName: { type: String, required: true },
    keywords: { type: [String], default: [] },
    fields: { type: [fieldSchema], default: [] },
    crossFieldChecks: { type: [crossFieldCheckSchema], default: [] },
    required: { type: Boolean, default: false },
    order: { type: Number, default: 100 }
}, { _id: false });

const documentGuidelinesSchema = new mongoose.Schema({
    singletonKey: { type: String, default: 'documentGuidelines', unique: true },
    categories: { type: [categorySchema], default: [] },
    documents: { type: [documentSchema], default: [] },
    isFrozen: { type: Boolean, default: false },
    updatedBy: { type: String, default: null }
}, { timestamps: true });

// Brand-neutral starter — common vehicle & identity documents most brands
// need. Admins can add / remove / rename any of these on the
// "Documents to Check" page during onboarding.
const NAME_MATCH_FIELDS = [
    { key: 'customer_name_extracted', label: 'Customer Name (read from document)', type: 'string', check: null },
    { key: 'customer_name_match', label: 'Customer name matches record', type: 'boolean', check: { name: 'presence', args: {} } }
];
const VEHICLE_DOC_FIELDS = [
    { key: 'customer_name_extracted', label: 'Customer Name (read from document)', type: 'string', check: null },
    { key: 'vin_extracted', label: 'VIN / Chassis Number (read from document)', type: 'string', check: null },
    { key: 'customer_name_match', label: 'Customer name matches record', type: 'boolean', check: { name: 'presence', args: {} } },
    { key: 'vin_match', label: 'VIN matches record chassis', type: 'boolean', check: { name: 'presence', args: {} } },
    { key: 'dealer_stamp_present', label: 'Dealer stamp visible', type: 'boolean', check: null },
    { key: 'dealer_signature_present', label: 'Dealer signature visible', type: 'boolean', check: null },
    { key: 'customer_signature_present', label: 'Customer signature visible', type: 'boolean', check: { name: 'presence', args: {} } }
];
const STAMP_OR_SIGN_CROSS = [
    { name: 'any_of', args: { fields: ['dealer_stamp_present', 'dealer_signature_present'] } }
];

const STARTER_GUIDELINES = {
    singletonKey: 'documentGuidelines',
    categories: [
        { key: 'vehicle_documents', label: 'Vehicle Documents', order: 1 },
        { key: 'kyc_documents', label: 'KYC Documents', order: 2 }
    ],
    documents: [
        {
            key: 'tax_invoice',
            label: 'Tax Invoice',
            category: 'vehicle_documents',
            llmTypeName: 'tax_invoice',
            keywords: ['Tax Invoice', 'Sales Invoice', 'Sales Tax Invoice'],
            fields: VEHICLE_DOC_FIELDS,
            crossFieldChecks: STAMP_OR_SIGN_CROSS,
            required: true,
            order: 1
        },
        {
            key: 'purchase_note',
            label: 'Purchase Note',
            category: 'vehicle_documents',
            llmTypeName: 'purchase_note',
            keywords: ['Purchase Note', 'Purchase Order', 'Delivery Note'],
            fields: VEHICLE_DOC_FIELDS,
            crossFieldChecks: STAMP_OR_SIGN_CROSS,
            required: false,
            order: 2
        },
        {
            key: 'aadhaar',
            label: 'Aadhaar',
            category: 'kyc_documents',
            llmTypeName: 'aadhaar',
            keywords: ['Aadhaar', 'UIDAI', 'Unique Identification'],
            fields: NAME_MATCH_FIELDS,
            crossFieldChecks: [],
            required: false,
            order: 1
        },
        {
            key: 'pan',
            label: 'PAN Card',
            category: 'kyc_documents',
            llmTypeName: 'pan',
            keywords: ['PAN', 'Permanent Account Number', 'Income Tax'],
            fields: NAME_MATCH_FIELDS,
            crossFieldChecks: [],
            required: false,
            order: 2
        },
        {
            key: 'passport',
            label: 'Passport',
            category: 'kyc_documents',
            llmTypeName: 'passport',
            keywords: ['Passport', 'Republic of India'],
            fields: NAME_MATCH_FIELDS,
            crossFieldChecks: [],
            required: false,
            order: 3
        },
        {
            key: 'driving_license',
            label: 'Driving License',
            category: 'kyc_documents',
            llmTypeName: 'driving_license',
            keywords: ['Driving License', 'Driving Licence', 'DL'],
            fields: NAME_MATCH_FIELDS,
            crossFieldChecks: [],
            required: false,
            order: 4
        }
    ],
    isFrozen: false
};

documentGuidelinesSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'documentGuidelines' });
    if (!doc) doc = await this.create(STARTER_GUIDELINES);
    return doc;
};

documentGuidelinesSchema.statics.STARTER_GUIDELINES = STARTER_GUIDELINES;

module.exports = mongoose.model('DocumentGuidelines', documentGuidelinesSchema);
