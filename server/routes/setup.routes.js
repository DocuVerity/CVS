const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const { getSetupState, updateSetupStep, getUploadGate } = require('../controllers/setup.controller');

router.use(protect);

router.get('/', getSetupState);
router.get('/upload-gate', getUploadGate);
router.post('/step',
    checkRole('admin'),
    auditLog({ resourceType: 'setup_state', action: 'mark_setup_step' }),
    updateSetupStep);

module.exports = router;
