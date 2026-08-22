const express = require('express');
const router = express.Router();
const { createUpload } = require('../middleware/upload');
const { protect } = require('../middleware/auth.middleware');
const { uploadAndProcess } = require('../controllers/auditPipeline.controller');

const upload = createUpload({ useDisk: true });

router.use(protect);

// Dealers upload PDFs; auditors and admins can also trigger reprocessing.
router.post('/upload', upload.single('pdf'), uploadAndProcess);

module.exports = router;
