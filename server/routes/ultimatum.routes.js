const express = require('express');
const router = express.Router();
const ultimatumController = require('../controllers/ultimatum.controller');

// Send ultimatum to specific dealer
router.post('/send', ultimatumController.sendUltimatum);

// Send bulk ultimatum to multiple dealers
router.post('/bulk', ultimatumController.sendBulkUltimatum);

// Get ultimatum history for a dealer
router.get('/history/:dealerCode', ultimatumController.getUltimatumHistory);

// Get active ultimatums for a dealer
router.get('/active/:dealerCode', ultimatumController.getActiveUltimatums);

module.exports = router;
