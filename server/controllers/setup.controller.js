const SetupState = require('../models/SetupState');

const getSetupState = async (_req, res) => {
    try {
        const state = await SetupState.getOrCreate();
        res.json({ success: true, data: state });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const updateSetupStep = async (req, res) => {
    try {
        const { step, value } = req.body;
        const state = await SetupState.getOrCreate();
        if (step in state.steps) {
            state.steps[step] = !!value;
            // complete only when every step is true
            state.complete = Object.values(state.steps.toObject()).every(Boolean);
            await state.save();
            return res.json({ success: true, data: state });
        }
        return res.status(400).json({ success: false, message: `Unknown setup step: ${step}` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * Lightweight, role-agnostic flag that the dealer UI polls to decide whether
 * the document-upload UI should be enabled. Returns just the boolean so we
 * never leak full setup state to dealers.
 */
const getUploadGate = async (_req, res) => {
    try {
        const state = await SetupState.getOrCreate();
        res.json({
            success: true,
            data: { retailMasterUploaded: !!state?.steps?.retailMasterUploaded }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { getSetupState, updateSetupStep, getUploadGate };
