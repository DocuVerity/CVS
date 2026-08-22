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

const validateDocumentGuidelines = (data) => {
    const errors = [];
    const maxDocs = 200;
    const maxFieldsPerDoc = 50;
    const maxStringLen = 200;
    const dangerousPattern = /ignore|system:|assistant:|<\||\/>/i;
    const allowedChars = /^[a-zA-Z0-9 _\-.,:()\/]*$/;

    if (!data.documents || !Array.isArray(data.documents)) {
        errors.push('documents must be an array');
        return errors;
    }
    if (data.documents.length > maxDocs) {
        errors.push(`Maximum ${maxDocs} documents allowed`);
    }

    const docKeys = new Set();
    data.documents.forEach((doc, idx) => {
        if (!doc.key) {
            errors.push(`Document at index ${idx} missing key`);
        } else {
            if (docKeys.has(doc.key)) {
                errors.push(`Duplicate document key: ${doc.key}`);
            }
            docKeys.add(doc.key);
        }

        ['label', 'llmTypeName'].forEach(field => {
            const val = doc[field];
            if (val && (typeof val !== 'string' || val.length > maxStringLen)) {
                errors.push(`Document ${doc.key || idx}: ${field} too long`);
            }
            if (val && (!allowedChars.test(val) || dangerousPattern.test(val))) {
                errors.push(`Document ${doc.key || idx}: ${field} contains forbidden characters`);
            }
        });

        if (doc.keywords && Array.isArray(doc.keywords)) {
            doc.keywords.forEach((kw, kwIdx) => {
                if (typeof kw !== 'string' || kw.length > maxStringLen || !allowedChars.test(kw) || dangerousPattern.test(kw)) {
                    errors.push(`Document ${doc.key || idx}: keyword ${kwIdx} invalid`);
                }
            });
        }

        if (doc.fields && Array.isArray(doc.fields)) {
            if (doc.fields.length > maxFieldsPerDoc) {
                errors.push(`Document ${doc.key || idx}: max ${maxFieldsPerDoc} fields allowed`);
            }
            const fieldKeys = new Set();
            doc.fields.forEach((field, fIdx) => {
                if (!field.key) {
                    errors.push(`Document ${doc.key || idx}, field ${fIdx}: missing key`);
                } else if (fieldKeys.has(field.key)) {
                    errors.push(`Document ${doc.key || idx}: duplicate field key ${field.key}`);
                } else {
                    fieldKeys.add(field.key);
                }
            });
        }
    });

    return errors;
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

        if (req.body.documents) {
            const errors = validateDocumentGuidelines(req.body);
            if (errors.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Validation failed',
                    errors
                });
            }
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
