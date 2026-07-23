const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/documentGuidelines.controller');

router.use(protect);

router.get('/', ctrl.get);
router.get('/check-library', ctrl.checkLibrary);

router.put('/',
    checkRole('admin'),
    auditLog({ resourceType: 'documentGuidelines', action: 'update_document_guidelines' }),
    ctrl.update);

router.post('/reset',
    checkRole('admin'),
    auditLog({ resourceType: 'documentGuidelines', action: 'reset_document_guidelines' }),
    ctrl.reset);

module.exports = router;
