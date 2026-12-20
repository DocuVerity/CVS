const router = require('express').Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { configure, getConfiguration, InvalidVendorSettings } = require('../services/verificationService');

router.use(protect, checkRole('admin'));

router.get('/', async (_req, res) => {
    try {
        res.json({ success: true, data: await getConfiguration() });
    } catch {
        res.status(503).json({ success: false, message: 'Cannot read verification vendor settings.' });
    }
});

router.put('/', async (req, res) => {
    try {
        await configure(req.body?.vendor, req.body?.settings);
        res.sendStatus(204);
    } catch (error) {
        if (error instanceof InvalidVendorSettings) {
            return res.status(400).json({ success: false, message: error.message });
        }
        res.status(503).json({ success: false, message: 'Cannot save verification vendor settings.' });
    }
});

module.exports = router;
