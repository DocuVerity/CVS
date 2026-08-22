const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/claimEligibilities.controller');

router.use(protect);

router.get('/', ctrl.get);

router.put('/',
    checkRole('admin'),
    auditLog({ resourceType: 'claimEligibilities', action: 'update_claim_eligibilities' }),
    ctrl.update);

router.post('/reset',
    checkRole('admin'),
    auditLog({ resourceType: 'claimEligibilities', action: 'reset_claim_eligibilities' }),
    ctrl.reset);

module.exports = router;
