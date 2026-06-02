/**
 * FieldDefinition — registry of valid extracted-field keys.
 *
 * Drives the rules editor's condition-builder dropdowns so admins don't free-
 * text field names. A field showing up here doesn't mean the engine populates
 * it — that's a separate concern handled by the extractors.
 */
const mongoose = require('mongoose');

const FieldDefinitionSchema = new mongoose.Schema(
    {
        key: { type: String, required: true, unique: true },
        label: { type: String, required: true },
        dataType: {
            type: String,
            enum: ['string', 'number', 'boolean', 'date', 'enum'],
            default: 'string'
        },
        // Only used when dataType === 'enum'.
        enumValues: { type: [String], default: undefined },
        description: { type: String, default: null },
        // Optional grouping for UI: e.g. 'vehicle', 'kyc', 'claim_amounts'.
        group: { type: String, default: null }
    },
    { timestamps: true, collection: 'field_definitions' }
);

module.exports = mongoose.model('FieldDefinition', FieldDefinitionSchema);
