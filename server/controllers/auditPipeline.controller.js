/**
 * Audit pipeline controller — Phase 5 supports both 'claims' and 'rto' pipelines.
 *
 * POST /api/audit/upload?pipeline=claims|rto
 *   multipart: pdf, chassis, lotType
 *
 * Flow:
 *   1. Match chassis against the right collection (SalesRecord or RTORecord).
 *   2. Read EngineConfig — pick Bedrock or self-hosted dispatch.
 *   3. Send PDF to python-service /process.
 *   4. Run the JobResult through the rule evaluator with rules scoped to
 *      the chosen pipeline.
 *   5. Persist verification + decision onto the matched record.
 */

const axios = require('axios');
const FormData = require('form-data');
const SalesRecord = require('../models/SalesRecord');
const RTORecord = require('../models/RTORecord');
const EngineConfig = require('../models/EngineConfig');
const Rule = require('../models/Rule');
const PlatformTaxonomy = require('../models/PlatformTaxonomy');
const DocumentGuidelines = require('../models/DocumentGuidelines');
const VerificationRollups = require('../models/VerificationRollups');
const ClaimEligibilities = require('../models/ClaimEligibilities');
const { decrypt } = require('../services/secretStore');
const { evaluate } = require('../services/ruleEvaluator');
const { resolveFamilyRelation } = require('../services/familyRelationResolver');

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || 'http://localhost:5500';

const PIPELINE_MODELS = {
    claims: SalesRecord,
    rto: RTORecord
};

const uploadAndProcess = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'PDF file is required (multipart field "pdf").' });
    }
    const { chassis, lotType } = req.body;
    const pipeline = (req.query.pipeline || req.body.pipeline || 'claims').toLowerCase();
    if (!PIPELINE_MODELS[pipeline]) {
        return res.status(400).json({ success: false, message: `Invalid pipeline: ${pipeline}` });
    }
    if (!chassis) {
        return res.status(400).json({ success: false, message: 'chassis is required.' });
    }

    try {
        const Model = PIPELINE_MODELS[pipeline];
        const record = await Model.findOne({ chasisNumber: chassis });
        if (!record) {
            return res.status(404).json({
                success: false,
                message: `No ${pipeline} record found for chassis "${chassis}". Upload the master first.`
            });
        }

        const cfg = await EngineConfig.getOrCreate();
        if (cfg.engine !== 'bedrock' && cfg.selfhosted?.fleetStatus !== 'ready') {
            return res.status(409).json({
                success: false,
                message: 'Self-hosted fleet is not ready. Switch to Bedrock or provision the fleet.'
            });
        }
        if (!cfg.aws.accessKeyIdCiphertext) {
            return res.status(409).json({
                success: false,
                message: 'AWS credentials are not saved yet. Configure them in Engine settings.'
            });
        }

        const accessKeyId = decrypt(cfg.aws.accessKeyIdCiphertext);
        const secretAccessKey = decrypt(cfg.aws.secretAccessKeyCiphertext);
        const region = cfg.aws.region || 'ap-south-1';

        let jobResult;
        if (cfg.engine === 'bedrock') {
            const [guidelinesDoc, rollupsDoc, claimsDoc] = await Promise.all([
                DocumentGuidelines.getOrCreate(),
                VerificationRollups.getOrCreate(),
                ClaimEligibilities.getOrCreate()
            ]);
            const guidelinesJson = JSON.stringify({
                categories: guidelinesDoc.categories,
                documents: guidelinesDoc.documents,
                _verification_rollups: {
                    rollups: rollupsDoc.rollups
                },
                _claim_eligibilities: {
                    claims: claimsDoc.claims
                }
            });

            const form = new FormData();
            form.append('pdf', req.file.buffer, { filename: req.file.originalname || `${chassis}.pdf` });
            form.append('chassis', chassis);
            form.append('lot_type', (lotType || 'first').toLowerCase());
            form.append('engine', 'bedrock');
            form.append('aws_access_key_id', accessKeyId);
            form.append('aws_secret_access_key', secretAccessKey);
            form.append('aws_region', region);
            if (cfg.bedrock?.textModelId) form.append('text_model_id', cfg.bedrock.textModelId);
            if (cfg.bedrock?.visionModelId) form.append('vision_model_id', cfg.bedrock.visionModelId);
            form.append('guidelines_json', guidelinesJson);

            const headers = { ...form.getHeaders() };
            if (process.env.PYTHON_SERVICE_TOKEN) {
                headers['Authorization'] = `Bearer ${process.env.PYTHON_SERVICE_TOKEN}`;
            }

            ({ data: jobResult } = await axios.post(`${PYTHON_SERVICE_URL}/process`, form, {
                headers,
                maxContentLength: Infinity,
                maxBodyLength: Infinity,
                timeout: 5 * 60 * 1000
            }));
        } else {
            // selfhosted: enqueue to SQS, the worker will POST a result to /api/ec2/job-result.
            // For v1 we still respond synchronously by polling the result; a fully async
            // dispatch lands in v1.1.
            return res.status(501).json({
                success: false,
                message: 'Self-hosted live dispatch is async (SQS) — synchronous /audit/upload not wired for selfhosted in v1. Switch to Bedrock for inline processing.'
            });
        }

        const [taxonomy, rules] = await Promise.all([
            PlatformTaxonomy.getOrCreate(),
            Rule.find({ pipeline, enabled: true }).sort({ priority: 1 }).lean()
        ]);

        // Family-relationship resolution. Runs before rule evaluation so admin
        // rules can condition on `relationship` / `relationshipConfidence` via
        // the `family_linked` operator. Verdict is also persisted on the
        // record for the auditor UI.
        const familyVerdict = resolveFamilyRelation({
            extractedFields: jobResult.extractedFields || {},
            record
        });
        const fieldsWithRelationship = {
            ...(jobResult.extractedFields || {}),
            relationship: familyVerdict.relationship,
            relationshipConfidence: familyVerdict.confidence
        };

        const ruleVerdict = evaluate(
            {
                extractedFields: fieldsWithRelationship,
                record: {
                    model: record.model,
                    modelYear: record.my,
                    vehicleYear: record.vy,
                    deliveryDate: record.deliveryToCustomer
                },
                lotType: (lotType || 'first').toLowerCase(),
                pipeline
            },
            taxonomy,
            rules
        );

        record.extractedData = jobResult;
        record.verificationResult = ruleVerdict;
        record.relationshipVerdict = familyVerdict;
        if (ruleVerdict.decision === 'approve') record.status = 'Processed 1st Lot';
        else if (ruleVerdict.decision === 'hold') record.status = 'Under 1st Lot Review';
        else if (ruleVerdict.decision === 'reject') record.status = 'Rejected - Second Lot Pending';
        await record.save();

        res.json({
            success: true,
            data: {
                pipeline,
                chassis,
                engine: jobResult.engine,
                verification: jobResult.verification,
                decision: ruleVerdict.decision,
                reasons: ruleVerdict.reasons,
                relationship: familyVerdict.relationship,
                relationshipConfidence: familyVerdict.confidence,
                recordId: record._id
            }
        });
    } catch (err) {
        const detail = err.response?.data?.detail || err.response?.data?.message || err.message;
        res.status(500).json({ success: false, message: `Pipeline error: ${detail}` });
    }
};

module.exports = { uploadAndProcess };
