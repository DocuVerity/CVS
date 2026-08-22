const VerificationRollups = require('../models/VerificationRollups');

const OPERATOR_LIBRARY = [
    { name: 'and', label: 'AND — all sub-expressions must pass', arity: 'variadic' },
    { name: 'or', label: 'OR — at least one sub-expression must pass', arity: 'variadic' },
    { name: 'not', label: 'NOT — inverts one sub-expression', arity: 1 },
    { name: 'true', label: 'Always true', arity: 0 },
    { name: 'false', label: 'Always false', arity: 0 },
    { name: 'document_present', label: 'Document is present in output', args: ['doc_key'] },
    { name: 'document_valid', label: 'Document passes its own validity checks', args: ['doc_key'] },
    { name: 'field_truthy', label: 'A specific field on a document is truthy', args: ['doc_key', 'field_key'] },
    { name: 'field_equals', label: 'A specific field equals a value', args: ['doc_key', 'field_key', 'value'] },
    { name: 'any_document_valid_in_category', label: 'Any document in category is valid', args: ['category_key'] },
    { name: 'any_document_present_in_category', label: 'Any document in category is present', args: ['category_key'] },
    { name: 'all_documents_valid', label: 'All listed documents are valid', args: ['doc_keys[]'] },
    { name: 'all_documents_present', label: 'All listed documents are present', args: ['doc_keys[]'] },
    { name: 'record_field_equals', label: 'Mongo record field equals value', args: ['field_key', 'value'] },
    { name: 'record_field_truthy', label: 'Mongo record field is truthy', args: ['field_key'] }
];

const get = async (_req, res) => {
    try {
        const doc = await VerificationRollups.getOrCreate();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const VALID_OPERATORS = new Set([
    'and', 'or', 'not', 'true', 'false',
    'document_present', 'document_valid', 'field_truthy', 'field_equals',
    'any_document_valid_in_category', 'any_document_present_in_category',
    'all_documents_valid', 'all_documents_present',
    'record_field_equals', 'record_field_truthy'
]);

const validateRollups = (data) => {
    const errors = [];
    const maxRollups = 100;

    if (!data.rollups || !Array.isArray(data.rollups)) {
        errors.push('rollups must be an array');
        return errors;
    }
    if (data.rollups.length > maxRollups) {
        errors.push(`Maximum ${maxRollups} rollups allowed`);
    }

    const keys = new Set();
    data.rollups.forEach((rollup, idx) => {
        if (!rollup.key) {
            errors.push(`Rollup at index ${idx} missing key`);
        } else if (keys.has(rollup.key)) {
            errors.push(`Duplicate rollup key: ${rollup.key}`);
        } else {
            keys.add(rollup.key);
        }

        const checkExpression = (expr, path) => {
            if (!expr || typeof expr !== 'object') return;
            if (expr.op && !VALID_OPERATORS.has(expr.op)) {
                errors.push(`${path}: invalid operator ${expr.op}`);
            }
        };

        if (rollup.validIf) checkExpression(rollup.validIf, `Rollup ${rollup.key || idx} validIf`);
        if (rollup.fallbackTo) checkExpression(rollup.fallbackTo, `Rollup ${rollup.key || idx} fallbackTo`);
    });

    return errors;
};

const update = async (req, res) => {
    try {
        const doc = await VerificationRollups.getOrCreate();

        if (doc.isFrozen && req.body.isFrozen !== false) {
            return res.status(400).json({
                success: false,
                message: 'Verification rollups are frozen. Unfreeze first.'
            });
        }

        if (req.body.rollups) {
            const errors = validateRollups(req.body);
            if (errors.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Validation failed',
                    errors
                });
            }
        }

        const editable = ['rollups', 'isFrozen'];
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
        await VerificationRollups.deleteOne({ singletonKey: 'verificationRollups' });
        const doc = await VerificationRollups.getOrCreate();
        doc.updatedBy = req.user?.username || null;
        await doc.save();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const operatorLibrary = (_req, res) => {
    res.json({ success: true, data: { operators: OPERATOR_LIBRARY } });
};

module.exports = { get, update, reset, operatorLibrary };
