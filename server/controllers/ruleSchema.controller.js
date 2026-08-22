const RuleSchemaDefinition = require('../models/RuleSchemaDefinition');

const validateRuleSchema = (data) => {
    const errors = [];
    const maxItems = 100;

    const checkArray = (arr, name) => {
        if (arr && Array.isArray(arr)) {
            if (arr.length > maxItems) {
                errors.push(`${name}: max ${maxItems} items allowed`);
            }
            const keys = new Set();
            arr.forEach((item, idx) => {
                if (!item.key) {
                    errors.push(`${name}[${idx}]: missing key`);
                } else if (keys.has(item.key)) {
                    errors.push(`${name}: duplicate key ${item.key}`);
                } else {
                    keys.add(item.key);
                }
            });
        }
    };

    checkArray(data.scopeDimensions, 'scopeDimensions');
    checkArray(data.conditionOperators, 'conditionOperators');
    checkArray(data.decisionTypes, 'decisionTypes');
    checkArray(data.outcomeSections, 'outcomeSections');

    return errors;
};

const get = async (_req, res) => {
    try {
        const doc = await RuleSchemaDefinition.getOrCreate();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const update = async (req, res) => {
    try {
        const doc = await RuleSchemaDefinition.getOrCreate();

        if (doc.isFrozen && req.body.isFrozen !== false) {
            return res.status(400).json({
                success: false,
                message: 'Schema is frozen. Unfreeze it before editing.'
            });
        }

        const errors = validateRuleSchema(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Validation failed',
                errors
            });
        }

        const editable = [
            'scopeDimensions', 'conditionOperators', 'decisionTypes',
            'outcomeSections', 'conditionLogic', 'isFrozen'
        ];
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
        await RuleSchemaDefinition.deleteOne({ singletonKey: 'ruleSchema' });
        const doc = await RuleSchemaDefinition.getOrCreate();
        doc.updatedBy = req.user?.username || null;
        await doc.save();
        res.json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

module.exports = { get, update, reset };
