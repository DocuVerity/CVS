const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { fullHealth } = require('../controllers/health.controller');

router.get('/full', protect, checkRole('admin'), fullHealth);

module.exports = router;
