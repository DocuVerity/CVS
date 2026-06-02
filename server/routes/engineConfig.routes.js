const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth.middleware');
const { auditLog } = require('../middleware/auditLog.middleware');
const {
    getEngineConfig,
    updateEngineConfig,
    updateAwsCredentials,
    validateAwsCredentials,
    switchEngine
} = require('../controllers/engineConfig.controller');

router.use(protect);

router.get('/', getEngineConfig);

router.put('/',
    checkRole('admin'),
    auditLog({ resourceType: 'engine_config', action: 'update_engine' }),
    updateEngineConfig);
router.put('/aws',
    checkRole('admin'),
    auditLog({ resourceType: 'engine_config.aws', action: 'set_aws_credentials' }),
    updateAwsCredentials);
router.post('/validate',
    checkRole('admin'),
    auditLog({ resourceType: 'engine_config.aws', action: 'validate_aws_credentials' }),
    validateAwsCredentials);
router.post('/switch',
    checkRole('admin'),
    auditLog({ resourceType: 'engine_config', action: 'switch_engine' }),
    switchEngine);

module.exports = router;
