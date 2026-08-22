const RuleSchemaDefinition = require('../models/RuleSchemaDefinition');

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
