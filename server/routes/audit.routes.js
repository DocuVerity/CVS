const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/audit.controller');

router.use(protect);
router.use(checkRole('admin'));
router.get('/', ctrl.list);

module.exports = router;
