const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/ruleSchema.controller');

router.use(protect);

router.get('/', ctrl.get);

router.put('/',
    checkRole('admin'),
    auditLog({ resourceType: 'ruleSchema', action: 'update_rule_schema' }),
    ctrl.update);

router.post('/reset',
    checkRole('admin'),
    auditLog({ resourceType: 'ruleSchema', action: 'reset_rule_schema' }),
    ctrl.reset);

module.exports = router;
