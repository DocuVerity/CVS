const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/fieldDefinition.controller');

router.use(protect);
router.get('/', ctrl.list);
router.post('/',
    checkRole('admin'),
    auditLog({ resourceType: 'field_definition', action: 'create_field' }),
    ctrl.create);
router.put('/:id',
    checkRole('admin'),
    auditLog({ resourceType: 'field_definition', action: 'update_field' }),
    ctrl.update);
router.delete('/:id',
    checkRole('admin'),
    auditLog({ resourceType: 'field_definition', action: 'delete_field' }),
    ctrl.remove);

module.exports = router;
