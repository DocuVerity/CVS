#!/bin/bash
set -euxo pipefail

# claim-platform worker node bootstrap.
# Stays SHORT and STABLE — worker code lands later via SSM PullAndStartWorker.

# Stamp these into instance env so the worker can read them at runtime.
cat >/etc/claim-platform.env <<EOF
DEPLOYMENT_ID=${deployment_id}
AWS_REGION=${region}
ARTIFACTS_BUCKET=${artifacts_bucket}
JOBS_QUEUE_URL=${jobs_queue_url}
RESULTS_QUEUE_URL=${results_queue_url}
EOF
chmod 0644 /etc/claim-platform.env

# System packages.
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
    poppler-utils \
    python3.11 \
    python3.11-venv \
    python3-pip \
    unzip \
    awscli \
    ca-certificates

# Dedicated non-root user for the worker process. Nothing else runs as this
# user so any exploit of the Python worker is confined to /opt/claim-worker.
if ! id cvs-worker >/dev/null 2>&1; then
    useradd --system --home /opt/claim-worker --shell /usr/sbin/nologin cvs-worker
fi

# Worker virtualenv (empty until SSM pushes the bundle).
python3.11 -m venv /opt/claim-worker/venv
mkdir -p /opt/claim-worker/code
chown -R cvs-worker:cvs-worker /opt/claim-worker

# systemd unit. The worker bundle (SSM) is responsible for `pip install -r requirements.txt`.
cat >/etc/systemd/system/claim-worker.service <<'SERVICE'
[Unit]
Description=Claim Platform self-hosted worker
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=/etc/claim-platform.env
WorkingDirectory=/opt/claim-worker/code
ExecStart=/opt/claim-worker/venv/bin/python /opt/claim-worker/code/sqs_worker.py
Restart=always
RestartSec=5
User=cvs-worker
Group=cvs-worker
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/opt/claim-worker

[Install]
WantedBy=multi-user.target
SERVICE

systemctl daemon-reload
systemctl enable claim-worker.service
# DO NOT start yet — will be started by SSM after PullAndStartWorker pushes code.
