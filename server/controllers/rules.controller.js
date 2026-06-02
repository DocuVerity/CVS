/**
 * Rules controller — admin-only mutations, all-roles read.
 */

const Rule = require('../models/Rule');
const PlatformTaxonomy = require('../models/PlatformTaxonomy');
const { evaluate } = require('../services/ruleEvaluator');

const list = async (req, res) => {
    try {
        const { pipeline, enabled } = req.query;
        const q = {};
        if (pipeline) q.pipeline = pipeline;
        if (enabled !== undefined) q.enabled = enabled === 'true';
        const rules = await Rule.find(q).sort({ pipeline: 1, priority: 1 }).lean();
        res.json({ success: true, data: rules });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const get = async (req, res) => {
    try {
        const rule = await Rule.findById(req.params.id).lean();
        if (!rule) return res.status(404).json({ success: false, message: 'Rule not found' });
        res.json({ success: true, data: rule });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const create = async (req, res) => {
    try {
        const rule = await Rule.create(req.body);
        res.status(201).json({ success: true, data: rule });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

const update = async (req, res) => {
    try {
        const rule = await Rule.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true
        });
        if (!rule) return res.status(404).json({ success: false, message: 'Rule not found' });
        res.json({ success: true, data: rule });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

const remove = async (req, res) => {
    try {
        const result = await Rule.deleteOne({ _id: req.params.id });
        if (result.deletedCount === 0) return res.status(404).json({ success: false, message: 'Rule not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const reorder = async (req, res) => {
    try {
        const { items } = req.body; // [{ id, priority }]
        if (!Array.isArray(items)) return res.status(400).json({ success: false, message: 'items must be an array' });
        await Promise.all(items.map((it) => Rule.updateOne({ _id: it.id }, { $set: { priority: it.priority } })));
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const test = async (req, res) => {
    try {
        const { extractedFields = {}, record = {}, lotType = 'first', pipeline = 'claims' } = req.body;
        const taxonomy = await PlatformTaxonomy.getOrCreate();
        const rules = await Rule.find({ pipeline, enabled: true }).sort({ priority: 1 }).lean();
        const result = evaluate({ extractedFields, record, lotType, pipeline }, taxonomy, rules);
        res.json({ success: true, data: result });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const exportJson = async (_req, res) => {
    try {
        const rules = await Rule.find({}).sort({ pipeline: 1, priority: 1 }).lean();
        res.setHeader('Content-Disposition', 'attachment; filename="rules.json"');
        res.setHeader('Content-Type', 'application/json');
        res.send(JSON.stringify(rules, null, 2));
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const importJson = async (req, res) => {
    try {
        const { rules, replace } = req.body;
        if (!Array.isArray(rules)) {
            return res.status(400).json({ success: false, message: 'rules must be an array' });
        }
        if (replace) await Rule.deleteMany({});
        const inserted = await Rule.insertMany(rules, { ordered: false });
        res.json({ success: true, data: { inserted: inserted.length } });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

module.exports = { list, get, create, update, remove, reorder, test, exportJson, importJson };
