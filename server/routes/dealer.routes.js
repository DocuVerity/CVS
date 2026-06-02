const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect } = require('../middleware/auth.middleware');
const {
    getDealers,
    getDealerById,
    createDealer,
    updateDealer,
    deleteDealer,
    bulkUpdateDealers,
    bulkDeleteDealers,
    importDealers,
    exportDealers
} = require('../controllers/dealer.controller');

const upload = multer({ storage: multer.memoryStorage() });

router.use(protect);

router.route('/')
    .get(getDealers)
    .post(createDealer);

router.post('/import', upload.single('file'), importDealers);
router.get('/export', exportDealers);

router.post('/bulk-update', bulkUpdateDealers);
router.post('/bulk-delete', bulkDeleteDealers);

router.route('/:id')
    .get(getDealerById)
    .put(updateDealer)
    .delete(deleteDealer);

module.exports = router;
