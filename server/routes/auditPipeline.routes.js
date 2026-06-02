const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect } = require('../middleware/auth.middleware');
const { uploadAndProcess } = require('../controllers/auditPipeline.controller');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

router.use(protect);

// Dealers upload PDFs; auditors and admins can also trigger reprocessing.
router.post('/upload', upload.single('pdf'), uploadAndProcess);

module.exports = router;
