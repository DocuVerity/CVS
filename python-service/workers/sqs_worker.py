"""
sqs_worker.py — long-running daemon that runs on every self-hosted EC2 instance.

Loop:
  1. Receive a message from JOBS_QUEUE_URL.
  2. Download the PDF from S3 (key inside the message).
  3. Run engines/selfhosted/pipeline.py.
  4. POST the result to NODE_WEBHOOK_URL with an HMAC signature.
  5. Delete the SQS message on success.

Special "smoke" jobs (kind == "smoke") read a baked-in sample PDF from S3 and
emit their result to the same webhook so the Node side can verify against
expected.json before flipping fleet_status to "ready".

Env (sourced from /etc/claim-platform.env on the EC2 host):
  AWS_REGION
  JOBS_QUEUE_URL
  RESULTS_QUEUE_URL  (unused for v1; kept for future fan-out)
  ARTIFACTS_BUCKET
  DEPLOYMENT_ID
  NODE_WEBHOOK_URL
  NODE_WEBHOOK_SECRET
"""

import hashlib
import hmac
import json
import os
import sys
import tempfile
import time
import traceback
from typing import Optional

import boto3
import requests


sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from engines.selfhosted.pipeline import process_pdf  # noqa: E402


REGION = os.environ["AWS_REGION"]
JOBS_QUEUE_URL = os.environ["JOBS_QUEUE_URL"]
ARTIFACTS_BUCKET = os.environ["ARTIFACTS_BUCKET"]
DEPLOYMENT_ID = os.environ["DEPLOYMENT_ID"]
NODE_WEBHOOK_URL = os.environ["NODE_WEBHOOK_URL"]
NODE_WEBHOOK_SECRET = os.environ["NODE_WEBHOOK_SECRET"]


def _imds_instance_id() -> str:
    try:
        token = requests.put(
            "http://169.254.169.254/latest/api/token",
            headers={"X-aws-ec2-metadata-token-ttl-seconds": "60"},
            timeout=2,
        ).text
        r = requests.get(
            "http://169.254.169.254/latest/meta-data/instance-id",
            headers={"X-aws-ec2-metadata-token": token},
            timeout=2,
        )
        return r.text
    except Exception:
        return "unknown"


INSTANCE_ID = _imds_instance_id()
sqs = boto3.client("sqs", region_name=REGION)
s3 = boto3.client("s3", region_name=REGION)


def _sign(message_id: str) -> str:
    return hmac.new(
        NODE_WEBHOOK_SECRET.encode("utf-8"),
        message_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _send_result(message_id: str, kind: str, payload: dict) -> None:
    body = {
        "deploymentId": DEPLOYMENT_ID,
        "instanceId": INSTANCE_ID,
        "messageId": message_id,
        "kind": kind,
        "payload": payload,
    }
    headers = {
        "Content-Type": "application/json",
        "X-Worker-Signature": _sign(message_id),
        "X-Instance-Id": INSTANCE_ID,
        "X-Deployment-Id": DEPLOYMENT_ID,
    }
    r = requests.post(NODE_WEBHOOK_URL, json=body, headers=headers, timeout=30)
    r.raise_for_status()


def _heartbeat(state: str = "idle", extra: Optional[dict] = None) -> None:
    try:
        url = NODE_WEBHOOK_URL.rsplit("/", 1)[0] + "/heartbeat"
        body = {
            "deploymentId": DEPLOYMENT_ID,
            "instanceId": INSTANCE_ID,
            "state": state,
            "extra": extra or {},
            "ts": int(time.time()),
        }
        requests.post(url, json=body, headers={
            "Content-Type": "application/json",
            "X-Instance-Id": INSTANCE_ID,
            "X-Deployment-Id": DEPLOYMENT_ID,
        }, timeout=5)
    except Exception:
        pass


def _process_one(msg: dict) -> None:
    body = json.loads(msg["Body"])
    message_id = msg["MessageId"]
    kind = body.get("kind", "job")
    chassis = body.get("chassis", "unknown")
    pdf_key = body.get("pdfKey")  # S3 key under ARTIFACTS_BUCKET

    if not pdf_key:
        _send_result(message_id, kind, {
            "chassisNumber": chassis,
            "engine": "selfhosted",
            "errors": ["missing pdfKey in message"],
            "extractedFields": {},
            "documents": {},
            "verification": {
                "customerVerification": "unknown",
                "vehicleVerification": "unknown",
                "documentVerification": "unknown",
            },
        })
        return

    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
        s3.download_file(ARTIFACTS_BUCKET, pdf_key, tmp.name)
        tmp_path = tmp.name

    try:
        result = process_pdf(tmp_path, chassis)
        _send_result(message_id, kind, result)
    except Exception as e:
        traceback.print_exc()
        _send_result(message_id, kind, {
            "chassisNumber": chassis,
            "engine": "selfhosted",
            "errors": [str(e)],
            "extractedFields": {},
            "documents": {},
            "verification": {
                "customerVerification": "unknown",
                "vehicleVerification": "unknown",
                "documentVerification": "unknown",
            },
        })
    finally:
        try:
            os.remove(tmp_path)
        except Exception:
            pass


def main() -> None:
    print(f"[worker {INSTANCE_ID}] starting; queue={JOBS_QUEUE_URL}", flush=True)
    while True:
        try:
            _heartbeat("idle")
            resp = sqs.receive_message(
                QueueUrl=JOBS_QUEUE_URL,
                MaxNumberOfMessages=1,
                WaitTimeSeconds=10,
                VisibilityTimeout=600,
            )
            for msg in resp.get("Messages", []):
                _heartbeat("busy", {"messageId": msg["MessageId"]})
                try:
                    _process_one(msg)
                    sqs.delete_message(QueueUrl=JOBS_QUEUE_URL, ReceiptHandle=msg["ReceiptHandle"])
                except Exception as e:
                    print(f"[worker {INSTANCE_ID}] error: {e}", flush=True)
                    traceback.print_exc()
        except Exception as e:
            print(f"[worker {INSTANCE_ID}] loop error: {e}", flush=True)
            time.sleep(5)


if __name__ == "__main__":
    main()
