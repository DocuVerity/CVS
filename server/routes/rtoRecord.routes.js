const express = require('express');
const router = express.Router();
const {
    getRTORecords,
    createRTORecord,
    updateRTORecord,
    deleteRTORecord,
    bulkDeleteRTO
} = require('../controllers/rtoRecord.controller');
const { protect } = require('../middleware/auth.middleware');
const { authorizeBrand, roleGuard } = require('../middleware/authorizeBrand');
const docAccessController = require('../controllers/documentAccess.controller');
const multer = require('multer');
const path = require('path');
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueName =
            Date.now() + '-' + Math.round(Math.random() * 1E9);

        cb(null, uniqueName + path.extname(file.originalname));
    }
});

const upload = multer({ storage });
const uploadMemory = multer({ storage: multer.memoryStorage() });

const auth = [protect, authorizeBrand];
const auditorUp = [protect, authorizeBrand, roleGuard('auditor', 'admin', 'superadmin')];
const adminUp = [protect, authorizeBrand, roleGuard('admin', 'superadmin')];
const { canUploadDocument, canDeleteDocument } = require('../middleware/auth.middleware');
const { requireRetailMaster } = require('../middleware/uploadGate.middleware');

router.route('/')
    .get(auth, getRTORecords)
    .post(auth, createRTORecord);

router.delete('/bulk', auditorUp, bulkDeleteRTO);

router.route('/:id')
    .put(auth, updateRTORecord)
    .delete(auditorUp, deleteRTORecord);

// Document Endpoints — dealers gated until auditor uploads the retail file
router.post('/:recordId/upload-first-lot', auth, canUploadDocument, requireRetailMaster, upload.single('file'), docAccessController.uploadFirstLotDocument);
router.post('/:recordId/upload-final-lot', auth, canUploadDocument, requireRetailMaster, upload.single('file'), docAccessController.uploadFinalLotDocument);
router.get('/:id/document/view', auth, docAccessController.getDocumentViewUrl);
router.delete('/:id/document', auth, canDeleteDocument, docAccessController.deleteDocument);

router.post('/import', auditorUp, uploadMemory.single('file'), require('../controllers/rtoRecord.controller').importRTORecords);
router.get('/export', auth, require('../controllers/rtoRecord.controller').exportRTORecords);
router.post('/bulk-delete', auditorUp, bulkDeleteRTO);

// Manual time-barred check (admin only)
router.post('/check-timebarred', adminUp, async (req, res) => {
    try {
        const { checkTimeBarredRecords } = require('../services/rtoAutomation.service');
        const result = await checkTimeBarredRecords();
        res.json({
            success: result.success,
            message: `Updated ${result.modifiedCount} records to Time Barred`,
            data: result
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Update record status manually
router.put('/:id/status', auth, async (req, res) => {
    try {
        const { updateRecordStatus } = require('../services/rtoAutomation.service');
        const { action } = req.body;
        const result = await updateRecordStatus(req.params.id, action, {
            ...req.body,
            userId: req.user?.email || 'user'
        });
        res.json({ success: true, data: result.record });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
});

module.exports = router;
