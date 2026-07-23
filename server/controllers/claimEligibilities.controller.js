const ClaimEligibilities = require('../models/ClaimEligibilities');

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
