/**
 * Rule — admin-configurable payout rule.
 *
 * Schema mirrors shared-schemas/rule.schema.json. Strictly generic: no MSME /
 * SAVWIPL / VY / MY / "tactical" string literals. Brand-equivalent vocabulary
 * lives entirely in PlatformTaxonomy + customer-defined data.
 */
const mongoose = require('mongoose');

const ConditionSchema = new mongoose.Schema(
    {
        field: { type: String, required: true },
        op: {
            type: String,
            enum: ['eq', 'neq', 'in', 'nin', 'gte', 'lte', 'gt', 'lt', 'regex', 'exists', 'between', 'family_linked'],
            required: true
        },
        // Schema.Types.Mixed because value can be string/number/array/etc.
        value: { type: mongoose.Schema.Types.Mixed }
    },
    { _id: false }
);

const ScopeSchema = new mongoose.Schema(
    {
        model: { type: [String], default: undefined },
        modelYear: { type: [String], default: undefined },
        vehicleYear: { type: [String], default: undefined },
        channel: { type: [String], default: undefined },
        segment: { type: [String], default: undefined }
    },
    { _id: false }
);

const OutcomeSchema = new mongoose.Schema(
    {
        decision: {
            type: String,
            enum: ['approve', 'hold', 'reject', 'manual_review'],
            required: true
        },
        reasonCode: { type: String, default: null },
        message: { type: String, default: null },
        amounts: { type: Map, of: Number, default: undefined },
        approvedAmountSource: {
            type: String,
            enum: ['rule_amount', 'min_doc_claim_rule'],
            default: undefined
        },
        logic: { type: Map, of: String, default: undefined },
        requiredDocuments: { type: [String], default: undefined }
    },
    { _id: false }
);

const RuleSchema = new mongoose.Schema(
    {
        name: { type: String, required: true },
        ruleId: { type: String, default: null, index: true },
        pipeline: {
            type: String,
            enum: ['claims', 'rto'],
            required: true,
            default: 'claims',
            index: true
        },
        enabled: { type: Boolean, default: true, index: true },
        priority: { type: Number, default: 100, index: true },
        scope: { type: ScopeSchema, default: () => ({}) },
        conditions: { type: [ConditionSchema], default: [] },
        outcome: { type: OutcomeSchema, required: true },
        thenEvaluate: { type: [String], default: undefined },
        effectiveFrom: { type: String, default: null },
        effectiveTo: { type: String, default: null },
        sourceDocument: { type: String, default: null },
        generatedOn: { type: String, default: null }
    },
    { timestamps: true, collection: 'rules' }
);

// Most queries: by pipeline, enabled, priority asc.
RuleSchema.index({ pipeline: 1, enabled: 1, priority: 1 });

module.exports = mongoose.model('Rule', RuleSchema);
