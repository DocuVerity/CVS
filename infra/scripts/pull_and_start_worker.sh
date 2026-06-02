#!/bin/bash
# Run by SSM SendCommand on every worker node after Terraform finishes.
# Args (env): WORKER_BUNDLE_S3_KEY, ARTIFACTS_BUCKET, AWS_REGION
set -euxo pipefail

source /etc/claim-platform.env

cd /opt/claim-worker
aws s3 cp "s3://$${ARTIFACTS_BUCKET}/$${WORKER_BUNDLE_S3_KEY}" /tmp/worker-bundle.zip --region "$${AWS_REGION}"
rm -rf /opt/claim-worker/code.new
mkdir -p /opt/claim-worker/code.new
unzip -q -o /tmp/worker-bundle.zip -d /opt/claim-worker/code.new
rm -rf /opt/claim-worker/code.old || true
mv /opt/claim-worker/code /opt/claim-worker/code.old || true
mv /opt/claim-worker/code.new /opt/claim-worker/code

/opt/claim-worker/venv/bin/pip install --upgrade pip
/opt/claim-worker/venv/bin/pip install -r /opt/claim-worker/code/requirements.txt

systemctl restart claim-worker.service
systemctl --no-pager --full status claim-worker.service || true
