const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const ctrl = require('../controllers/ec2.controller');

// Worker callbacks (HMAC-secured, NOT JWT — these come from EC2 instances).
router.post('/job-result', ctrl.jobResult);
router.post('/heartbeat', ctrl.heartbeat);

// Admin-facing.
router.use(protect);
router.get('/fleet', ctrl.fleet);
router.get('/jobs', ctrl.listJobs);
router.get('/jobs/:id', ctrl.getJob);
router.post('/provision',
    checkRole('admin'),
    auditLog({ resourceType: 'ec2_fleet', action: 'provision_fleet' }),
    ctrl.startProvision);
router.post('/decommission',
    checkRole('admin'),
    auditLog({ resourceType: 'ec2_fleet', action: 'decommission_fleet' }),
    ctrl.startDecommission);

module.exports = router;
