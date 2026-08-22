"""
Bedrock-Vision visual classifier — replaces the legacy Gemini calls in
DCP/python-service/services/pipelines/phase1_ocr_pipeline.py.

Two operations:
  - classify_page(image_path)        -> { document_type, stamp, signature }
  - is_tax_invoice_continuation(image_path) -> { is_continuation, stamp, signature }

Both return a strict JSON envelope. Errors are caught — caller decides what to
do with `{ "error": "...", "document_type": "other" }`.
"""

import base64
import json
import os
from typing import Optional

import boto3


def _client(region: Optional[str] = None):
    return boto3.client(
        "bedrock-runtime",
        region_name=region or os.getenv("AWS_REGION", "ap-south-1"),
    )


def _model_id() -> str:
    return os.getenv(
        "BEDROCK_VISION_MODEL_ID",
        "global.anthropic.claude-opus-4-7",
    )


def _read_image_b64(image_path: str) -> str:
    with open(image_path, "rb") as fh:
        return base64.b64encode(fh.read()).decode("utf-8")


def _media_type(image_path: str) -> str:
    ext = os.path.splitext(image_path)[1].lower()
    return {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}.get(ext, "image/jpeg")


def _invoke(prompt: str, image_path: str) -> dict:
    client = _client()
    body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": 600,
        # temperature / top_p omitted — Claude Opus 4.7 rejects
        # sampling params outside its defaults.
        "messages": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": _media_type(image_path),
                            "data": _read_image_b64(image_path),
                        },
                    },
                    {"type": "text", "text": prompt},
                ],
            }
        ],
    }
    response = client.invoke_model(modelId=_model_id(), body=json.dumps(body))
    payload = json.loads(response["body"].read())
    text = payload["content"][0]["text"].strip()
    text = text.replace("```json", "").replace("```", "").strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError(f"Bedrock-Vision returned non-JSON: {text[:200]}")
    return json.loads(text[start : end + 1])


CLASSIFY_PROMPT = """
You are analyzing a scanned vehicle dealership document page.

Classify the page into EXACTLY ONE document_type from this enum:
  - dan, tax_invoice, cddn, cedn, aadhaar, pan, driving_license, passport,
    registration_certificate, form_29, form_30,
    gstin_registration_certificate, udyam_certificate, csd_id,
    leasing_purchase_order, lawyer_card, architect_card, doctor_card, ca_card,
    vw_employee_card, corporate_payslip, corporate_identity_card, other

Also detect (boolean):
  - dealer stamp visible
  - customer signature visible

Return STRICT JSON ONLY (no markdown, no explanation):
{ "document_type": "...", "stamp": true|false, "signature": true|false }
""".strip()


CONTINUATION_PROMPT = """
You are analyzing a page that may be the SECOND PAGE of a split tax invoice.

Determine:
  - is_continuation: true if this is a continuation of the previous tax invoice page
  - stamp: dealer stamp visible
  - signature: customer signature visible

A continuation page typically contains terms-and-conditions, footers, or the
stamp/signature block missing from the first page.

Return STRICT JSON ONLY:
{ "is_continuation": true|false, "stamp": true|false, "signature": true|false }
""".strip()


def classify_page(image_path: str) -> dict:
    try:
        return _invoke(CLASSIFY_PROMPT, image_path)
    except Exception as e:
        return {"document_type": "other", "stamp": False, "signature": False, "error": str(e)}


def is_tax_invoice_continuation(image_path: str) -> dict:
    try:
        return _invoke(CONTINUATION_PROMPT, image_path)
    except Exception as e:
        return {"is_continuation": False, "stamp": False, "signature": False, "error": str(e)}
