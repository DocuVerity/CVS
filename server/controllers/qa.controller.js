/**
 * QA controller — admin/auditor.
 *
 *   POST /api/qa/sample-test          spawn python qa/random_sampler.py
 *   POST /api/qa/brute-force          re-run rule evaluator across all sales records (read-only)
 *   GET  /api/qa/download/:file       serve generated samples
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SalesRecord = require('../models/SalesRecord');
const Rule = require('../models/Rule');
const PlatformTaxonomy = require('../models/PlatformTaxonomy');
const { evaluate } = require('../services/ruleEvaluator');

const PYTHON_SERVICE_DIR = path.resolve(__dirname, '../../python-service');
const VENV_PYTHON = process.platform === 'win32'
    ? path.join(PYTHON_SERVICE_DIR, '.venv', 'Scripts', 'python.exe')
    : path.join(PYTHON_SERVICE_DIR, '.venv', 'bin', 'python');

const runSampleTesting = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'file is required' });
    }
    const n = parseInt(req.body.n || '10', 10);
    if (!Number.isFinite(n) || n <= 0) {
        return res.status(400).json({ success: false, message: 'n must be a positive integer' });
    }

    const safeFileName = path.basename(req.file.originalname || 'upload.xlsx');
    const tmpPath = path.join(os.tmpdir(), `qa-${Date.now()}-${safeFileName}`);
    fs.writeFileSync(tmpPath, req.file.buffer);

    const py = fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : (process.platform === 'win32' ? 'python' : 'python3');
    const script = path.join(PYTHON_SERVICE_DIR, 'qa', 'random_sampler.py');
    const proc = spawn(py, [script, tmpPath, String(n)], { cwd: PYTHON_SERVICE_DIR });

    let out = '', err = '';
    proc.stdout.on('data', (c) => { out += c.toString(); });
    proc.stderr.on('data', (c) => { err += c.toString(); });
    proc.on('close', (code) => {
        try { fs.unlinkSync(tmpPath); } catch {}
        if (code !== 0) {
            return res.status(500).json({ success: false, message: `random_sampler.py exited ${code}`, stderr: err });
        }
        try {
            const parsed = JSON.parse(out.trim().split('\n').pop());
            res.json({ success: true, data: parsed });
        } catch (e) {
            res.status(500).json({ success: false, message: `Could not parse sampler output: ${e.message}`, stdout: out });
        }
    });
    proc.on('error', (e) => {
        try { fs.unlinkSync(tmpPath); } catch {}
        res.status(500).json({ success: false, message: `Failed to spawn python: ${e.message}` });
    });
};

const bruteForce = async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit || '500', 10), 5000);
        const [taxonomy, rules] = await Promise.all([
            PlatformTaxonomy.getOrCreate(),
            Rule.find({ pipeline: 'claims', enabled: true }).sort({ priority: 1 }).lean()
        ]);

        const records = await SalesRecord.find({}).limit(limit).lean();
        const summary = { approve: 0, hold: 0, reject: 0, manual_review: 0 };
        const rows = records.map((r) => {
            const verdict = evaluate(
                {
                    extractedFields: r.extractedData?.extractedFields || {},
                    record: {
                        model: r.model,
                        modelYear: r.my,
                        vehicleYear: r.vy,
                        deliveryDate: r.deliveryToCustomer
                    },
                    lotType: 'first',
                    pipeline: 'claims'
                },
                taxonomy,
                rules
            );
            summary[verdict.decision] = (summary[verdict.decision] || 0) + 1;
            return {
                _id: r._id,
                chasisNumber: r.chasisNumber,
                customerName: r.customerName,
                dealerName: r.dealerName,
                model: r.model,
                decision: verdict.decision,
                matchedRule: verdict.matchedRule?.name || null
            };
        });

        res.json({
            success: true,
            data: { evaluated: rows.length, rules: rules.length, summary, rows }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

const downloadSample = (req, res) => {
    const filePath = path.join(process.cwd(), 'uploads/qa_outputs', req.params.file);
    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ success: false, message: 'Sample not found' });
    }
    res.download(filePath);
};

module.exports = { runSampleTesting, bruteForce, downloadSample };
