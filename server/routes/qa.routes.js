const express = require('express');
const router = express.Router();
const { createUpload } = require('../middleware/upload');
const { protect } = require('../middleware/auth.middleware');
const { runSampleTesting, bruteForce, downloadSample } = require('../controllers/qa.controller');

const upload = createUpload();

router.post('/sample-test', protect, upload.single('file'), runSampleTesting);
router.post('/brute-force', protect, bruteForce);
router.get('/download/:file', protect, downloadSample);

module.exports = router;
