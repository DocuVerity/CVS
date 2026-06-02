const PlatformTaxonomy = require('../models/PlatformTaxonomy');

const get = async (_req, res) => {
    try {
        const tx = await PlatformTaxonomy.getOrCreate();
        res.json({ success: true, data: tx });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const update = async (req, res) => {
    try {
        const tx = await PlatformTaxonomy.getOrCreate();
        const fields = ['lotTypes', 'lotActionMap', 'claimTypes', 'channelTypes', 'customerSegments', 'custom'];
        for (const f of fields) {
            if (req.body[f] !== undefined) tx[f] = req.body[f];
        }
        tx.updatedBy = req.user?.username || null;
        await tx.save();
        res.json({ success: true, data: tx });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
};

module.exports = { get, update };
