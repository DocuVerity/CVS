const ClaimEligibilities = require('../models/ClaimEligibilities');

const VALID_OPERATORS = new Set([
    'and', 'or', 'not', 'true', 'false',
    'document_present', 'document_valid', 'field_truthy', 'field_equals',
    'any_document_valid_in_category', 'any_document_present_in_category',
    'all_documents_valid', 'all_documents_present',
    'record_field_equals', 'record_field_truthy',
    'field_gt', 'field_gte', 'field_lt', 'field_lte', 'record_field_contains'
]);

const validateClaims = (data) => {
    const errors = [];
    const maxClaims = 100;

    if (!data.claims || !Array.isArray(data.claims)) {
        errors.push('claims must be an array');
        return errors;
    }
    if (data.claims.length > maxClaims) {
        errors.push(`Maximum ${maxClaims} claims allowed`);
    }

    const keys = new Set();
    data.claims.forEach((claim, idx) => {
        if (!claim.key) {
            errors.push(`Claim at index ${idx} missing key`);
        } else if (keys.has(claim.key)) {
            errors.push(`Duplicate claim key: ${claim.key}`);
        } else {
            keys.add(claim.key);
        }

        const checkExpression = (expr, path) => {
            if (!expr || typeof expr !== 'object') return;
            if (expr.op && !VALID_OPERATORS.has(expr.op)) {
                errors.push(`${path}: invalid operator ${expr.op}`);
            }
        };

        if (claim.triggerCondition) checkExpression(claim.triggerCondition, `Claim ${claim.key || idx} triggerCondition`);
        if (claim.eligibilityFormula) checkExpression(claim.eligibilityFormula, `Claim ${claim.key || idx} eligibilityFormula`);
    });

    return errors;
};

const get = async (_req, res) => {
    try {
        const doc = await ClaimEligibilities.getOrCreate();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const update = async (req, res) => {
    try {
        const doc = await ClaimEligibilities.getOrCreate();

        if (doc.isFrozen && req.body.isFrozen !== false) {
            return res.status(400).json({
                success: false,
                message: 'Claim eligibilities are frozen. Unfreeze first.'
            });
        }

        if (req.body.claims) {
            const errors = validateClaims(req.body);
            if (errors.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Validation failed',
                    errors
                });
            }
        }

        const editable = ['claims', 'isFrozen'];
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
        await ClaimEligibilities.deleteOne({ singletonKey: 'claimEligibilities' });
        const doc = await ClaimEligibilities.getOrCreate();
        doc.updatedBy = req.user?.username || null;
        await doc.save();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

module.exports = { get, update, reset };
