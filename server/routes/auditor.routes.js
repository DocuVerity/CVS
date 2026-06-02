const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const {
    listAuditors,
    createAuditor,
    resetAuditorPassword,
    deleteAuditor
} = require('../controllers/auditor.controller');

router.use(protect);
router.use(checkRole('admin'));

router.get('/', listAuditors);
router.post('/',
    auditLog({ resourceType: 'auditor', action: 'create_auditor' }),
    createAuditor);
router.put('/:id/password',
    auditLog({ resourceType: 'auditor', action: 'reset_auditor_password' }),
    resetAuditorPassword);
router.delete('/:id',
    auditLog({ resourceType: 'auditor', action: 'delete_auditor' }),
    deleteAuditor);

module.exports = router;
