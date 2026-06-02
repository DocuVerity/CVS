const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/taxonomy.controller');

router.use(protect);
router.get('/', ctrl.get);
router.put('/',
    checkRole('admin'),
    auditLog({ resourceType: 'taxonomy', action: 'update_taxonomy' }),
    ctrl.update);

module.exports = router;
