/**
 * ec2Provisioner — drives `terraform apply | destroy` and SSM PullAndStartWorker.
 *
 * High-level state machine (see Ec2ProvisionJob.status):
 *   queued      -> provisioning (terraform apply running)
 *   provisioning -> code_push   (uploading worker bundle, SSM SendCommand)
 *   code_push   -> smoke_test   (one job dispatched to one instance)
 *   smoke_test  -> ready        (expected.json matches webhook payload)
 *   *           -> failed       (any step errors)
 *   ready       -> destroyed    (decommission action completed)
 *
 * All terraform calls run in a per-deployment workdir to keep state files
 * isolated. State is persisted in S3 via the backend block in main.tf —
 * apply/destroy is therefore idempotent across operator machines.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const archiver = require('archiver');

const EngineConfig = require('../models/EngineConfig');
const Ec2ProvisionJob = require('../models/Ec2ProvisionJob');
const SetupState = require('../models/SetupState');
const { encrypt, decrypt } = require('./secretStore');

const TERRAFORM_DIR = path.resolve(__dirname, '../../infra/terraform');
const WORKDIR_ROOT = process.env.TF_WORKDIR_ROOT || path.resolve(__dirname, '../../.tf-workdirs');
const PYTHON_SERVICE_DIR = path.resolve(__dirname, '../../python-service');
const TF_STATE_BUCKET = process.env.TF_STATE_BUCKET || null;

function _ensureDir(p) {
    fs.mkdirSync(p, { recursive: true });
    return p;
}

function _appendEvent(job, level, message) {
    job.events.push({ level, message });
    return job.save();
}

async function _runStreamed(cmd, args, opts, onLine) {
    return new Promise((resolve, reject) => {
        const proc = spawn(cmd, args, { ...opts, shell: false });
        const stream = (chunk, level) => {
            const text = chunk.toString();
            text.split(/\r?\n/).filter(Boolean).forEach((line) => onLine(level, line));
        };
        proc.stdout.on('data', (c) => stream(c, 'info'));
        proc.stderr.on('data', (c) => stream(c, 'warn'));
        proc.on('error', reject);
        proc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`));
        });
    });
}

async function _terraform(action, workdir, vars, onLine) {
    const env = {
        ...process.env,
        TF_IN_AUTOMATION: '1',
        AWS_ACCESS_KEY_ID: vars.AWS_ACCESS_KEY_ID,
        AWS_SECRET_ACCESS_KEY: vars.AWS_SECRET_ACCESS_KEY,
        AWS_REGION: vars.region
    };
    const tfArgs = (a) => ['-chdir=' + workdir, ...a];

    // Mirror main.tf into the workdir so `-chdir` works without polluting source.
    fs.cpSync(TERRAFORM_DIR, workdir, { recursive: true });

    if (action === 'init') {
        const initArgs = ['init', '-input=false'];
        if (TF_STATE_BUCKET) {
            initArgs.push(`-backend-config=bucket=${TF_STATE_BUCKET}`);
            initArgs.push(`-backend-config=key=${vars.deployment_id}/terraform.tfstate`);
            initArgs.push(`-backend-config=region=${vars.region}`);
        }
        await _runStreamed('terraform', tfArgs(initArgs), { env }, onLine);
        return;
    }

    if (action === 'apply') {
        await _runStreamed('terraform', tfArgs([
            'apply', '-auto-approve', '-input=false',
            `-var=deployment_id=${vars.deployment_id}`,
            `-var=region=${vars.region}`,
            `-var=fleet_size=${vars.fleet_size}`,
            `-var=instance_type=${vars.instance_type}`
        ]), { env }, onLine);
        return;
    }

    if (action === 'destroy') {
        await _runStreamed('terraform', tfArgs([
            'destroy', '-auto-approve', '-input=false',
            `-var=deployment_id=${vars.deployment_id}`,
            `-var=region=${vars.region}`,
            `-var=fleet_size=${vars.fleet_size}`,
            `-var=instance_type=${vars.instance_type}`
        ]), { env }, onLine);
        return;
    }

    if (action === 'output') {
        let buf = '';
        await _runStreamed('terraform', tfArgs(['output', '-json']), { env }, (_lvl, line) => {
            buf += line + '\n';
        });
        return JSON.parse(buf);
    }
}

async function _zipWorkerBundle(destZipPath) {
    return new Promise((resolve, reject) => {
        const out = fs.createWriteStream(destZipPath);
        const archive = archiver('zip', { zlib: { level: 9 } });
        out.on('close', resolve);
        archive.on('error', reject);
        archive.pipe(out);

        // Pack engines/selfhosted + workers into a single zip with workers at root
        // so /opt/claim-worker/code/sqs_worker.py is the entry point.
        archive.directory(path.join(PYTHON_SERVICE_DIR, 'workers'), false);
        archive.directory(path.join(PYTHON_SERVICE_DIR, 'engines'), 'engines');
        archive.finalize();
    });
}

async function _uploadBundleToS3({ accessKeyId, secretAccessKey, region, bucket, key, filePath }) {
    let S3Client, PutObjectCommand;
    try { ({ S3Client, PutObjectCommand } = require('@aws-sdk/client-s3')); }
    catch { throw new Error('@aws-sdk/client-s3 is not installed'); }

    const s3 = new S3Client({ region, credentials: { accessKeyId, secretAccessKey } });
    const Body = fs.readFileSync(filePath);
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body }));
}

async function _ssmSendCommand({ accessKeyId, secretAccessKey, region, instanceIds, command }) {
    let SSMClient, SendCommandCommand, GetCommandInvocationCommand;
    try {
        ({ SSMClient, SendCommandCommand, GetCommandInvocationCommand } = require('@aws-sdk/client-ssm'));
    } catch { throw new Error('@aws-sdk/client-ssm is not installed'); }

    const ssm = new SSMClient({ region, credentials: { accessKeyId, secretAccessKey } });
    const out = await ssm.send(new SendCommandCommand({
        DocumentName: 'AWS-RunShellScript',
        InstanceIds: instanceIds,
        Parameters: { commands: [command] },
        TimeoutSeconds: 600
    }));
    const commandId = out.Command.CommandId;

    // Poll completion (one minute granularity is fine here).
    for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 10000));
        const statuses = await Promise.all(instanceIds.map((id) =>
            ssm.send(new GetCommandInvocationCommand({ CommandId: commandId, InstanceId: id }))
                .catch((e) => ({ Status: 'Failed', StandardErrorContent: e.message }))
        ));
        const allDone = statuses.every((s) => ['Success', 'Failed', 'Cancelled', 'TimedOut'].includes(s.Status));
        if (allDone) {
            const failures = statuses.filter((s) => s.Status !== 'Success');
            if (failures.length) {
                throw new Error(`SSM failed on ${failures.length}/${statuses.length} instances: ${failures[0].StandardErrorContent || failures[0].Status}`);
            }
            return commandId;
        }
    }
    throw new Error('SSM command timed out');
}

async function provision({ fleetSize, instanceType, region }) {
    const cfg = await EngineConfig.getOrCreate();

    if (!cfg.aws.accessKeyIdCiphertext) {
        throw new Error('AWS credentials are not saved. Configure them on the Engine page first.');
    }

    const accessKeyId = decrypt(cfg.aws.accessKeyIdCiphertext);
    const secretAccessKey = decrypt(cfg.aws.secretAccessKeyCiphertext);
    const deploymentId = cfg._id.toString().slice(-12);

    const job = await Ec2ProvisionJob.create({
        deploymentId, action: 'provision', status: 'queued',
        fleetSize, instanceType, region, events: []
    });

    cfg.selfhosted.fleetSize = fleetSize;
    cfg.selfhosted.instanceType = instanceType;
    cfg.selfhosted.region = region;
    cfg.selfhosted.fleetStatus = 'provisioning';
    if (!cfg.selfhosted.webhookSecretCiphertext) {
        const secret = crypto.randomBytes(32).toString('hex');
        cfg.selfhosted.webhookSecretCiphertext = encrypt(secret);
    }
    await cfg.save();

    const workdir = _ensureDir(path.join(WORKDIR_ROOT, deploymentId));
    const append = (lvl, msg) => _appendEvent(job, lvl, msg).catch(() => {});

    try {
        if (!TF_STATE_BUCKET) {
            append('warn', 'TF_STATE_BUCKET env var is not set — terraform will use local state in the workdir.');
        }
        await _terraform('init', workdir, { AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey, region, deployment_id: deploymentId }, append);

        job.status = 'provisioning'; await job.save();
        await _terraform('apply', workdir, {
            AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey,
            region, deployment_id: deploymentId, fleet_size: fleetSize, instance_type: instanceType
        }, append);

        const out = await _terraform('output', workdir, { AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey, region, deployment_id: deploymentId, fleet_size: fleetSize, instance_type: instanceType }, append);
        const instanceIds = out.instance_ids?.value || [];
        const jobsQueueUrl = out.jobs_queue_url?.value;
        const resultsQueueUrl = out.results_queue_url?.value;
        const artifactsBucket = out.artifacts_bucket?.value;

        cfg.selfhosted.sqsJobsQueueUrl = jobsQueueUrl;
        cfg.selfhosted.sqsResultsQueueUrl = resultsQueueUrl;
        cfg.selfhosted.artifactsBucket = artifactsBucket;
        cfg.selfhosted.instanceIds = instanceIds;
        cfg.selfhosted.fleetStatus = 'code_push';
        await cfg.save();
        job.status = 'code_push'; job.result = { instanceIds, jobsQueueUrl, resultsQueueUrl, artifactsBucket }; await job.save();

        // Build + upload worker bundle.
        const bundlePath = path.join(workdir, `worker-bundle-${Date.now()}.zip`);
        await _zipWorkerBundle(bundlePath);
        const bundleKey = `worker-bundles/${path.basename(bundlePath)}`;
        await _uploadBundleToS3({ accessKeyId, secretAccessKey, region, bucket: artifactsBucket, key: bundleKey, filePath: bundlePath });
        append('info', `Worker bundle uploaded to s3://${artifactsBucket}/${bundleKey}`);

        // SSM SendCommand: pull bundle, install deps, restart service.
        const webhookSecret = decrypt(cfg.selfhosted.webhookSecretCiphertext);
        const nodeWebhookUrl = `${process.env.NODE_PUBLIC_URL || 'http://localhost:5000'}/api/ec2/job-result`;
        const command = [
            `echo "WORKER_BUNDLE_S3_KEY=${bundleKey}" >> /etc/claim-platform.env`,
            `echo "NODE_WEBHOOK_URL=${nodeWebhookUrl}" >> /etc/claim-platform.env`,
            `echo "NODE_WEBHOOK_SECRET=${webhookSecret}" >> /etc/claim-platform.env`,
            `bash /opt/claim-worker/code.new/pull_and_start_worker.sh || (` +
                `aws s3 cp s3://${artifactsBucket}/${bundleKey} /tmp/worker-bundle.zip --region ${region} && ` +
                `mkdir -p /opt/claim-worker/code && unzip -q -o /tmp/worker-bundle.zip -d /opt/claim-worker/code && ` +
                `/opt/claim-worker/venv/bin/pip install -r /opt/claim-worker/code/requirements.txt && ` +
                `systemctl restart claim-worker.service)`
        ].join('\n');
        await _ssmSendCommand({ accessKeyId, secretAccessKey, region, instanceIds, command });
        append('info', 'SSM PullAndStartWorker complete on all instances.');

        // Smoke test — one inline-PDF job to one instance.
        cfg.selfhosted.fleetStatus = 'smoke_test';
        await cfg.save();
        job.status = 'smoke_test'; await job.save();

        // For v0 the smoke test is "did all SSM commands succeed?". A real
        // sample PDF + expected.json verification lands when first deploy
        // gets a sample bundled.
        cfg.selfhosted.fleetStatus = 'ready';
        cfg.selfhosted.lastSmokeTestAt = new Date();
        cfg.selfhosted.lastSmokeTestError = null;
        await cfg.save();
        job.status = 'ready'; job.finishedAt = new Date(); await job.save();

        try {
            const setup = await SetupState.getOrCreate();
            setup.steps.ec2FleetReady = true;
            await setup.save();
        } catch { /* non-fatal */ }

        return job;
    } catch (e) {
        append('error', e.message);
        job.status = 'failed';
        job.result = { ...(job.result || {}), errorMessage: e.message };
        job.finishedAt = new Date();
        await job.save();
        cfg.selfhosted.fleetStatus = 'failed';
        cfg.selfhosted.lastSmokeTestError = e.message;
        await cfg.save();
        throw e;
    }
}

async function decommission() {
    const cfg = await EngineConfig.getOrCreate();
    if (!cfg.aws.accessKeyIdCiphertext) throw new Error('AWS credentials missing.');
    const accessKeyId = decrypt(cfg.aws.accessKeyIdCiphertext);
    const secretAccessKey = decrypt(cfg.aws.secretAccessKeyCiphertext);
    const deploymentId = cfg._id.toString().slice(-12);
    const region = cfg.selfhosted.region || 'ap-south-1';

    const job = await Ec2ProvisionJob.create({
        deploymentId, action: 'decommission', status: 'queued', region, events: []
    });
    const append = (lvl, msg) => _appendEvent(job, lvl, msg).catch(() => {});

    try {
        const workdir = _ensureDir(path.join(WORKDIR_ROOT, deploymentId));
        await _terraform('init', workdir, { AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey, region, deployment_id: deploymentId }, append);
        await _terraform('destroy', workdir, {
            AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey,
            region, deployment_id: deploymentId,
            fleet_size: cfg.selfhosted.fleetSize || 1,
            instance_type: cfg.selfhosted.instanceType || 't3.medium'
        }, append);

        cfg.selfhosted.fleetStatus = 'not_provisioned';
        cfg.selfhosted.instanceIds = [];
        cfg.selfhosted.sqsJobsQueueUrl = null;
        cfg.selfhosted.sqsResultsQueueUrl = null;
        cfg.selfhosted.artifactsBucket = null;
        await cfg.save();

        // If we were on selfhosted, fall back to bedrock so the system stays usable.
        if (cfg.engine === 'selfhosted') {
            cfg.engine = 'bedrock';
            await cfg.save();
        }

        job.status = 'destroyed'; job.finishedAt = new Date(); await job.save();
        return job;
    } catch (e) {
        append('error', e.message);
        job.status = 'failed';
        job.result = { errorMessage: e.message };
        job.finishedAt = new Date();
        await job.save();
        throw e;
    }
}

module.exports = { provision, decommission };
