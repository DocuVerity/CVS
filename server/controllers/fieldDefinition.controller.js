const FieldDefinition = require('../models/FieldDefinition');

const list = async (_req, res) => {
    try {
        const defs = await FieldDefinition.find({}).sort({ group: 1, key: 1 }).lean();
        res.json({ success: true, data: defs });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const create = async (req, res) => {
    try {
        const def = await FieldDefinition.create(req.body);
        res.status(201).json({ success: true, data: def });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

const update = async (req, res) => {
    try {
        const def = await FieldDefinition.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!def) return res.status(404).json({ success: false, message: 'FieldDefinition not found' });
        res.json({ success: true, data: def });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

const remove = async (req, res) => {
    try {
        const result = await FieldDefinition.deleteOne({ _id: req.params.id });
        if (result.deletedCount === 0) return res.status(404).json({ success: false, message: 'FieldDefinition not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

module.exports = { list, create, update, remove };
