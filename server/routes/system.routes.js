/**
 * /api/system — bootstrap / connectivity routes.
 *
 * Intentionally NOT behind protect — until Mongo is connected there is no
 * User collection to authenticate against.
 */
const express = require('express');
const router = express.Router();
const {
    status,
    connect,
    autoProvisionMongo,
    autoProvisionRedis,
    configureS3
} = require('../controllers/system.controller');
const { protect, checkRole } = require('../middleware/auth.middleware');

// Pre-auth: bootstrap connectivity. Same exposure property as /connect —
// these all run BEFORE Mongo is up, so there's no User collection to
// authenticate against.
router.get('/status', status);
router.post('/connect', connect);
router.post('/auto-provision/mongo', autoProvisionMongo);
router.post('/auto-provision/redis', autoProvisionRedis);

// Post-auth: S3 is not a boot requirement (uploads just fail until
// configured) so by the time anyone hits this endpoint, login + Mongo are
// both up. Admin-only.
router.post('/s3/configure', protect, checkRole('admin', 'superadmin'), configureS3);

module.exports = router;
