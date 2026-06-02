const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/rules.controller');

router.use(protect);

router.get('/', ctrl.list);
router.get('/export', ctrl.exportJson);
router.post('/test', ctrl.test);
router.get('/:id', ctrl.get);

router.post('/',
    checkRole('admin'),
    auditLog({ resourceType: 'rule', action: 'create_rule' }),
    ctrl.create);
router.post('/import',
    checkRole('admin'),
    auditLog({ resourceType: 'rule', action: 'import_rules' }),
    ctrl.importJson);
router.post('/reorder',
    checkRole('admin'),
    auditLog({ resourceType: 'rule', action: 'reorder_rules' }),
    ctrl.reorder);
router.put('/:id',
    checkRole('admin'),
    auditLog({ resourceType: 'rule', action: 'update_rule' }),
    ctrl.update);
router.delete('/:id',
    checkRole('admin'),
    auditLog({ resourceType: 'rule', action: 'delete_rule' }),
    ctrl.remove);

module.exports = router;
