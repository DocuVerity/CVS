/**
 * /api/system — bootstrap / connectivity routes.
 *
 * Intentionally NOT behind protect — until Mongo is connected there is no
 * User collection to authenticate against.
 */
const express = require('express');
const router = express.Router();
const { status, connect } = require('../controllers/system.controller');

router.get('/status', status);
router.post('/connect', connect);

module.exports = router;
