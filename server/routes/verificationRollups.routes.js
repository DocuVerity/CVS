const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/verificationRollups.controller');

router.use(protect);

router.get('/', ctrl.get);
router.get('/operator-library', ctrl.operatorLibrary);

router.put('/',
    checkRole('admin'),
    auditLog({ resourceType: 'verificationRollups', action: 'update_verification_rollups' }),
    ctrl.update);

router.post('/reset',
    checkRole('admin'),
    auditLog({ resourceType: 'verificationRollups', action: 'reset_verification_rollups' }),
    ctrl.reset);

module.exports = router;
