const mongoose = require('mongoose');

const scopeDimensionSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    dataType: { type: String, enum: ['string', 'number', 'date', 'boolean'], default: 'string' },
    multiValue: { type: Boolean, default: true }
}, { _id: false });

const conditionOperatorSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    enabled: { type: Boolean, default: true }
}, { _id: false });

const decisionTypeSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    color: { type: String, default: 'slate' }
}, { _id: false });

const outcomeSectionSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: {
        type: String,
        enum: ['string', 'number', 'boolean', 'date', 'string_array', 'number_map'],
        default: 'string'
    },
    description: { type: String, default: '' }
}, { _id: false });

const ruleSchemaDefinitionSchema = new mongoose.Schema({
    singletonKey: { type: String, default: 'ruleSchema', unique: true },
    scopeDimensions: { type: [scopeDimensionSchema], default: [] },
    conditionOperators: { type: [conditionOperatorSchema], default: [] },
    decisionTypes: { type: [decisionTypeSchema], default: [] },
    outcomeSections: { type: [outcomeSectionSchema], default: [] },
    conditionLogic: { type: String, enum: ['AND_ONLY', 'AND_OR_GROUPS'], default: 'AND_ONLY' },
    isFrozen: { type: Boolean, default: false },
    updatedBy: { type: String, default: null }
}, { timestamps: true });

// Minimal brand-neutral starter. All 12 built-in condition operators are
// enabled so admins have the full grammar available; scope dimensions,
// decision types, and outcome sections are trimmed to bare defaults the
// admin extends during brand onboarding.
const STARTER_SCHEMA = {
    singletonKey: 'ruleSchema',
    scopeDimensions: [],
    conditionOperators: [
        { key: 'eq', label: 'Equals', enabled: true },
        { key: 'neq', label: 'Not equals', enabled: true },
        { key: 'in', label: 'Is one of', enabled: true },
        { key: 'nin', label: 'Is not one of', enabled: true },
        { key: 'gte', label: 'At least', enabled: true },
        { key: 'lte', label: 'At most', enabled: true },
        { key: 'gt', label: 'Greater than', enabled: true },
        { key: 'lt', label: 'Less than', enabled: true },
        { key: 'regex', label: 'Matches regex', enabled: true },
        { key: 'exists', label: 'Exists', enabled: true },
        { key: 'between', label: 'Between', enabled: true },
        { key: 'family_linked', label: 'Kinship in', enabled: true }
    ],
    decisionTypes: [
        { key: 'approve', label: 'Approve', color: 'emerald' },
        { key: 'reject', label: 'Reject', color: 'rose' }
    ],
    outcomeSections: [
        { key: 'reasonCode', label: 'Reason Code', type: 'string', description: 'Short machine-readable reason' },
        { key: 'message', label: 'Message', type: 'string', description: 'Human-readable explanation shown to auditor' }
    ],
    conditionLogic: 'AND_ONLY',
    isFrozen: false
};

ruleSchemaDefinitionSchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'ruleSchema' });
    if (!doc) {
        doc = await this.create(STARTER_SCHEMA);
    }
    return doc;
};

ruleSchemaDefinitionSchema.statics.STARTER_SCHEMA = STARTER_SCHEMA;

module.exports = mongoose.model('RuleSchemaDefinition', ruleSchemaDefinitionSchema);
