const { User } = require('../models');

const listAuditors = async (req, res) => {
    try {
        const auditors = await User.find({ role: 'auditor' })
            .select('_id username role createdAt updatedAt')
            .sort({ createdAt: -1 })
            .lean();
        res.json({ success: true, data: auditors });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const createAuditor = async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ success: false, message: 'username and password are required' });
        }

        const exists = await User.findOne({ username });
        if (exists) {
            return res.status(409).json({ success: false, message: 'Username already taken' });
        }

        const auditor = await User.create({ username, password, role: 'auditor' });
        res.status(201).json({
            success: true,
            data: { _id: auditor._id, username: auditor.username, role: auditor.role }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const resetAuditorPassword = async (req, res) => {
    try {
        const { password } = req.body;
        if (!password) {
            return res.status(400).json({ success: false, message: 'password is required' });
        }
        const auditor = await User.findOne({ _id: req.params.id, role: 'auditor' });
        if (!auditor) {
            return res.status(404).json({ success: false, message: 'Auditor not found' });
        }
        auditor.password = password;
        await auditor.save();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const deleteAuditor = async (req, res) => {
    try {
        const result = await User.deleteOne({ _id: req.params.id, role: 'auditor' });
        if (result.deletedCount === 0) {
            return res.status(404).json({ success: false, message: 'Auditor not found' });
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { listAuditors, createAuditor, resetAuditorPassword, deleteAuditor };
