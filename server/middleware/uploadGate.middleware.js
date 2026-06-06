const SetupState = require('../models/SetupState');

const isRetailMasterUploaded = async () => {
    const state = await SetupState.getOrCreate();
    return !!state?.steps?.retailMasterUploaded;
};

const requireRetailMaster = async (req, res, next) => {
    try {
        const role = req.user?.role?.toLowerCase();
        if (role !== 'dealer') return next();

        if (await isRetailMasterUploaded()) return next();

        return res.status(403).json({
            success: false,
            code: 'RETAIL_MASTER_MISSING',
            message: 'Document uploads are locked. The auditor must upload the retail file before dealers can submit documents.'
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

const markRetailMasterUploaded = async () => {
    const state = await SetupState.getOrCreate();
    if (!state.steps.retailMasterUploaded) {
        state.steps.retailMasterUploaded = true;
        state.complete = Object.values(state.steps.toObject()).every(Boolean);
        await state.save();
    }
};

module.exports = { requireRetailMaster, isRetailMasterUploaded, markRetailMasterUploaded };
