const express = require('express');
const router = express.Router();
const {
    getSalesRecords,
    createSalesRecord,
    updateSalesRecord,
    deleteSalesRecord,
    bulkDeleteSales
} = require('../controllers/salesRecord.controller');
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

// All routes require authentication + brand authorization
const auth = [protect, authorizeBrand];
const auditorUp = [protect, authorizeBrand, roleGuard('auditor', 'admin', 'superadmin')];
const adminUp = [protect, authorizeBrand, roleGuard('admin', 'superadmin')];
const { canUploadDocument, canDeleteDocument } = require('../middleware/auth.middleware');
const { requireRetailMaster } = require('../middleware/uploadGate.middleware');

router.route('/')
    .get(auth, getSalesRecords)
    .post(auth, createSalesRecord);

router.delete('/bulk', auditorUp, bulkDeleteSales);

router.route('/:id')
    .put(auth, updateSalesRecord)
    .delete(auditorUp, deleteSalesRecord);

// Document Endpoints — dealers gated until auditor uploads the retail (sales) file
router.post('/:recordId/upload-first-lot', auth, canUploadDocument, requireRetailMaster, upload.single('file'), docAccessController.uploadFirstLotDocument);
router.post('/:recordId/upload-final-lot', auth, canUploadDocument, requireRetailMaster, upload.single('file'), docAccessController.uploadFinalLotDocument);
router.get('/:id/document/view', auth, docAccessController.getDocumentViewUrl);
router.delete('/:id/document', auth, canDeleteDocument, docAccessController.deleteDocument);

// Bulk Excel import is the auditor/admin's "retail file" upload — dealers cannot run it
router.post('/import', auditorUp, uploadMemory.single('file'), require('../controllers/salesRecord.controller').importSalesRecords);
router.get('/export', auth, require('../controllers/salesRecord.controller').exportSalesRecords);
router.post('/bulk-delete', auditorUp, bulkDeleteSales);

// Manual time-barred check (admin only)
router.post('/check-timebarred', adminUp, async (req, res) => {
    try {
        const { checkTimeBarredRecords } = require('../services/statusAutomation.service');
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
        const { updateRecordStatus } = require('../services/statusAutomation.service');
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

// Approval and Rejection routes (auditor/admin only)
router.put('/:id/approve-first', auditorUp, async (req, res) => {
    try {
        const { updateRecordStatus } = require('../services/statusAutomation.service');
        const result = await updateRecordStatus(req.params.id, 'approve1stLot', {
            approverEmail: req.user?.email || 'system',
            userId: req.user?.email || 'system'
        });

        // Emit Socket.IO event
        const io = req.app.get('io');
        if (io) {
            io.emit('document:approved', {
                recordId: req.params.id,
                lot: 'first',
                approverEmail: req.user?.email
            });
        }

        res.json({ success: true, data: result.record });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
});

router.put('/:id/reject-first', auditorUp, async (req, res) => {
    try {
        const { updateRecordStatus } = require('../services/statusAutomation.service');
        const { rejectionReason } = req.body;

        const result = await updateRecordStatus(req.params.id, 'reject1stLot', {
            rejectionReason: rejectionReason || 'No reason provided',
            approverEmail: req.user?.email || 'system',
            userId: req.user?.email || 'system'
        });

        // Emit Socket.IO event
        const io = req.app.get('io');
        if (io) {
            io.emit('document:rejected', {
                recordId: req.params.id,
                lot: 'first',
                rejectionReason: rejectionReason,
                secondLotDeadline: result.record.secondLotDeadline
            });
        }

        res.json({ success: true, data: result.record });
    } catch (error) {
        console.error('reject-first error:', error);
        res.status(400).json({ success: false, message: error.message });
    }
});

router.put('/:id/approve-second', auditorUp, async (req, res) => {
    try {
        const { updateRecordStatus } = require('../services/statusAutomation.service');
        const result = await updateRecordStatus(req.params.id, 'approve2ndLot', {
            approverEmail: req.user?.email || 'system',
            userId: req.user?.email || 'system'
        });

        // Emit Socket.IO event
        const io = req.app.get('io');
        if (io) {
            io.emit('document:approved', {
                recordId: req.params.id,
                lot: 'second',
                approverEmail: req.user?.email
            });
        }

        res.json({ success: true, data: result.record });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
});

router.put('/:id/reject-second', auditorUp, async (req, res) => {
    try {
        const { updateRecordStatus } = require('../services/statusAutomation.service');
        const { rejectionReason } = req.body;

        const result = await updateRecordStatus(req.params.id, 'reject2ndLot', {
            rejectionReason: rejectionReason || 'No reason provided',
            approverEmail: req.user?.email || 'system',
            userId: req.user?.email || 'system'
        });

        // Emit Socket.IO event
        const io = req.app.get('io');
        if (io) {
            io.emit('document:rejected', {
                recordId: req.params.id,
                lot: 'second',
                rejectionReason: rejectionReason,
                finalStatus: 'rejected'
            });
        }

        res.json({ success: true, data: result.record });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
});

module.exports = router;
