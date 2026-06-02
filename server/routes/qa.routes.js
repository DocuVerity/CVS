const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect } = require('../middleware/auth.middleware');
const { runSampleTesting, bruteForce, downloadSample } = require('../controllers/qa.controller');

// Sample test uploads stay in memory; we write to a tmp file ourselves.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

router.post('/sample-test', protect, upload.single('file'), runSampleTesting);
router.post('/brute-force', protect, bruteForce);
router.get('/download/:file', protect, downloadSample);

module.exports = router;
