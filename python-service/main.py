"""
Python service — engine orchestrator (FastAPI).

POST /process
    multipart/form-data with:
        - pdf:    file (the dealer's uploaded PDF)
        - chassis: string (chassis number, must match the Mongo sales record)
        - lot_type: 'first' | 'final'
        - engine: 'bedrock' | 'selfhosted'
        - aws_access_key_id, aws_secret_access_key, aws_region (only when engine=='bedrock')
        - text_model_id, vision_model_id (optional Bedrock model IDs)

Returns the JobResult shape defined in shared-schemas/job.schema.json.

In v1 the Node side passes credentials per-request. In v1.1 we'll switch to a
short-lived credentials proxy.
"""

import os
import sys
import tempfile
import traceback
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

app = FastAPI(title="Claim Platform Python Service", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class HealthResponse(BaseModel):
    status: str
    engines_available: list[str]


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    available = []
    try:
        from engines.bedrock import pipeline as _bp  # noqa: F401
        available.append("bedrock")
    except Exception:
        pass
    return HealthResponse(status="ok", engines_available=available)


@app.post("/process")
async def process_pdf(
    pdf: UploadFile = File(...),
    chassis: str = Form(...),
    lot_type: str = Form("first"),
    engine: str = Form("bedrock"),
    aws_access_key_id: Optional[str] = Form(None),
    aws_secret_access_key: Optional[str] = Form(None),
    aws_region: Optional[str] = Form("ap-south-1"),
    text_model_id: Optional[str] = Form(None),
    vision_model_id: Optional[str] = Form(None),
):
    if engine not in ("bedrock", "selfhosted"):
        raise HTTPException(status_code=400, detail=f"Unknown engine: {engine}")
    if engine == "selfhosted":
        # Phase 4 wires the self-hosted SQS queue path; the orchestrator does
        # not call the worker directly.
        raise HTTPException(
            status_code=501,
            detail="Self-hosted engine is not implemented in this service. "
                   "Node enqueues self-hosted jobs to SQS directly.",
        )

    if not aws_access_key_id or not aws_secret_access_key:
        raise HTTPException(
            status_code=400,
            detail="aws_access_key_id and aws_secret_access_key are required for the bedrock engine.",
        )

    suffix = os.path.splitext(pdf.filename or "input.pdf")[1] or ".pdf"
    tmp_dir = tempfile.mkdtemp(prefix="cp_pdf_")
    tmp_path = os.path.join(tmp_dir, f"{chassis}{suffix}")

    try:
        with open(tmp_path, "wb") as fh:
            fh.write(await pdf.read())

        os.environ["AWS_ACCESS_KEY_ID"] = aws_access_key_id
        os.environ["AWS_SECRET_ACCESS_KEY"] = aws_secret_access_key
        os.environ["AWS_REGION"] = aws_region or "ap-south-1"
        if text_model_id:
            os.environ["BEDROCK_TEXT_MODEL_ID"] = text_model_id
        if vision_model_id:
            os.environ["BEDROCK_VISION_MODEL_ID"] = vision_model_id

        from engines.bedrock.pdf_processor import process_pdf as bedrock_process_pdf

        metadata = {"chassis_number": chassis}
        result = bedrock_process_pdf(
            pdf_path=tmp_path,
            metadata=metadata,
            lot_type=lot_type,
        )

        # The legacy bedrock pipeline updates Mongo directly. For v1 we re-emit
        # the standardized shape so Node can run its own rule evaluator on top.
        # If `result` is None (pipeline failed), return an explicit error.
        if result is None:
            return {
                "chassisNumber": chassis,
                "engine": "bedrock",
                "extractedFields": {},
                "documents": {},
                "verification": {
                    "customerVerification": "unknown",
                    "vehicleVerification": "unknown",
                    "documentVerification": "unknown",
                },
                "errors": ["bedrock pipeline returned no result"],
            }

        # Translate the legacy shape into the JobResult contract.
        vehicle_docs = result.get("vehicle_documents", {}) or {}
        kyc_docs = result.get("kyc_documents", {}) or {}
        exchange_docs = result.get("exchange_loyalty_documents", {}) or {}
        corporate_docs = result.get("corporate_documents", {}) or {}
        summary = result.get("summary", {}) or {}

        documents = {
            **{k: v for k, v in vehicle_docs.items()},
            **{k: v for k, v in kyc_docs.items()},
            **{k: v for k, v in exchange_docs.items()},
            **{k: v for k, v in corporate_docs.items()},
        }

        extracted_fields = {}
        for key in ("dan", "tax_invoice", "cddn", "cedn"):
            doc = vehicle_docs.get(key) or {}
            if doc.get("vin_extracted"):
                extracted_fields[f"{key}_vin"] = doc.get("vin_extracted")
            if doc.get("customer_name_extracted"):
                extracted_fields[f"{key}_customer_name"] = doc.get("customer_name_extracted")

        return {
            "chassisNumber": chassis,
            "engine": "bedrock",
            "extractedFields": extracted_fields,
            "documents": documents,
            "verification": {
                "customerVerification": summary.get("customer_verification", "unknown") or "unknown",
                "vehicleVerification": summary.get("vehicle_verification", "unknown") or "unknown",
                "documentVerification": summary.get("document_verification", "unknown") or "unknown",
            },
            "errors": [],
        }

    except HTTPException:
        raise
    except Exception as e:
        traceback.print_exc()
        return {
            "chassisNumber": chassis,
            "engine": engine,
            "extractedFields": {},
            "documents": {},
            "verification": {
                "customerVerification": "unknown",
                "vehicleVerification": "unknown",
                "documentVerification": "unknown",
            },
            "errors": [str(e)],
        }
    finally:
        try:
            os.remove(tmp_path)
            os.rmdir(tmp_dir)
        except Exception:
            pass


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PYTHON_SERVICE_PORT", "5500"))
    uvicorn.run(app, host="0.0.0.0", port=port)
