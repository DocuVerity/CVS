const DocumentGuidelines = require('../models/DocumentGuidelines');

const CHECK_LIBRARY = [
    { name: 'presence', label: 'Field is present / truthy', appliesTo: ['boolean', 'string', 'number'], args: [] },
    { name: 'match', label: 'String-similarity match against a Mongo record field', appliesTo: ['string'], args: [{ key: 'target', label: 'Record field (e.g. customerName, chasisNumber)', type: 'string' }] },
    { name: 'equals', label: 'Value equals argument', appliesTo: ['string', 'number', 'boolean'], args: [{ key: 'value', label: 'Expected value', type: 'string' }] },
    { name: 'not_equals', label: 'Value does not equal argument', appliesTo: ['string', 'number', 'boolean'], args: [{ key: 'value', label: 'Value', type: 'string' }] },
    { name: 'regex', label: 'String matches regex pattern', appliesTo: ['string'], args: [{ key: 'pattern', label: 'Pattern', type: 'string' }] },
    { name: 'range', label: 'Number in [min, max] inclusive', appliesTo: ['number'], args: [{ key: 'min', label: 'Min', type: 'number' }, { key: 'max', label: 'Max', type: 'number' }] },
    { name: 'greater_than', label: 'Number greater than', appliesTo: ['number'], args: [{ key: 'value', label: 'Threshold', type: 'number' }] },
    { name: 'less_than', label: 'Number less than', appliesTo: ['number'], args: [{ key: 'value', label: 'Threshold', type: 'number' }] },
    { name: 'not_empty', label: 'Non-empty string', appliesTo: ['string'], args: [] }
];

const CROSS_FIELD_CHECK_LIBRARY = [
    { name: 'any_of', label: 'At least one of these field checks passed', args: [{ key: 'fields', label: 'Field keys', type: 'string_array' }] },
    { name: 'all_of', label: 'All of these field checks passed', args: [{ key: 'fields', label: 'Field keys', type: 'string_array' }] },
    { name: 'xor', label: 'Exactly one of these field checks passed', args: [{ key: 'fields', label: 'Field keys', type: 'string_array' }] }
];

const get = async (_req, res) => {
    try {
        const doc = await DocumentGuidelines.getOrCreate();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const update = async (req, res) => {
    try {
        const doc = await DocumentGuidelines.getOrCreate();

        if (doc.isFrozen && req.body.isFrozen !== false) {
            return res.status(400).json({
                success: false,
                message: 'Document guidelines are frozen. Unfreeze first.'
            });
        }

        const editable = ['categories', 'documents', 'isFrozen'];
        for (const field of editable) {
            if (req.body[field] !== undefined) doc[field] = req.body[field];
        }

        doc.updatedBy = req.user?.username || null;
        await doc.save();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

const reset = async (req, res) => {
    try {
        await DocumentGuidelines.deleteOne({ singletonKey: 'documentGuidelines' });
        const doc = await DocumentGuidelines.getOrCreate();
        doc.updatedBy = req.user?.username || null;
        await doc.save();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const checkLibrary = (_req, res) => {
    res.json({
        success: true,
        data: {
            fieldChecks: CHECK_LIBRARY,
            crossFieldChecks: CROSS_FIELD_CHECK_LIBRARY
        }
    });
};

module.exports = { get, update, reset, checkLibrary };
