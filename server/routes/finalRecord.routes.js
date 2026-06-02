const express = require('express');
const router = express.Router();
const {
    getFinalRecords,
    createFinalRecord,
    updateFinalRecord,
    deleteFinalRecord,
    bulkDeleteFinalRecords,
    importFinalRecords,
    exportFinalRecords
} = require('../controllers/finalRecord.controller');
const { protect } = require('../middleware/auth.middleware');

router.route('/')
    .get(protect, getFinalRecords)
    .post(protect, createFinalRecord);

router.route('/:id')
    .put(protect, updateFinalRecord)
    .delete(protect, deleteFinalRecord);

router.post('/import', protect, require('multer')().single('file'), importFinalRecords);
router.get('/export', protect, exportFinalRecords);
router.post('/bulk-delete', protect, bulkDeleteFinalRecords);

module.exports = router;
