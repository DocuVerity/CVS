const AuditLog = require('../models/AuditLog');

const list = async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit || '100', 10), 500);
        const filter = {};
        if (req.query.resourceType) filter.resourceType = req.query.resourceType;
        if (req.query.actor) filter['actor.username'] = req.query.actor;
        const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
        res.json({ success: true, data: logs });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

module.exports = { list };
