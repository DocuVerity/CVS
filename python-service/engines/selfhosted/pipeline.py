"""
Self-hosted pipeline.

Inputs:
  - pdf_path:    path to the dealer's PDF on local disk
  - chassis:     chassis number (matches the SalesRecord)

Steps:
  1. Poppler — PDF to per-page images (300 DPI).
  2. PaddleOCR — extract text from each page.
  3. Bedrock-Vision — classify each page + detect stamp/signature.
  4. Re-stitch tax-invoice continuation pages (Vision call).
  5. Emit a JobResult-shaped dict for the Node side.

Note: PaddleOCR is heavy and slow to import. We import it lazily so the
FastAPI orchestrator (which runs both engines side-by-side in dev) doesn't
pay the cost when Bedrock-only requests come in.
"""

import os
import re
import tempfile
from typing import Dict, List

from .visual_classifier import classify_page, is_tax_invoice_continuation


def _pdf_to_images(pdf_path: str, output_dir: str) -> List[str]:
    from pdf2image import convert_from_path

    pages = convert_from_path(pdf_path, dpi=300, fmt="jpeg", output_folder=output_dir, paths_only=True)
    return list(pages)


def _ocr_lazy_singleton():
    """Initialize PaddleOCR once per worker process."""
    if not hasattr(_ocr_lazy_singleton, "_ocr"):
        from paddleocr import PaddleOCR

        _ocr_lazy_singleton._ocr = PaddleOCR(use_angle_cls=False, lang="en")
    return _ocr_lazy_singleton._ocr


def _ocr_page(image_path: str) -> str:
    ocr = _ocr_lazy_singleton()
    result = ocr.ocr(image_path, cls=False)
    lines = []
    for page in result or []:
        for det in page or []:
            if not det:
                continue
            text = det[1][0] if isinstance(det[1], (list, tuple)) else None
            if text:
                lines.append(text)
    return "\n".join(lines)


def _normalize_doc_type(dt: str) -> str:
    if not dt:
        return "other"
    return dt.lower().strip().replace(" ", "_").replace("-", "_")


_VIN_RE = re.compile(r"\b[A-HJ-NPR-Z0-9]{17}\b")


def _extract_vin(text: str) -> str:
    for m in _VIN_RE.finditer(text or ""):
        return m.group(0)
    return None


def process_pdf(pdf_path: str, chassis: str) -> Dict:
    workdir = tempfile.mkdtemp(prefix="cp_self_")
    try:
        images = _pdf_to_images(pdf_path, workdir)

        pages = []
        for idx, img in enumerate(images, start=1):
            text = _ocr_page(img)
            visual = classify_page(img)
            pages.append({
                "page_number": idx,
                "image_path": img,
                "text": text,
                "document_type": _normalize_doc_type(visual.get("document_type")),
                "stamp": bool(visual.get("stamp")),
                "signature": bool(visual.get("signature")),
            })

        # Re-stitch tax-invoice continuations: if a tax_invoice page has no stamp
        # and the next page is "other" but visually a continuation, fold its
        # stamp/signature in.
        for i, p in enumerate(pages):
            if p["document_type"] == "tax_invoice" and not p["stamp"] and i + 1 < len(pages):
                nxt = pages[i + 1]
                if nxt["document_type"] in ("other", "tax_invoice"):
                    cont = is_tax_invoice_continuation(nxt["image_path"])
                    if cont.get("is_continuation"):
                        p["stamp"] = p["stamp"] or bool(cont.get("stamp"))
                        p["signature"] = p["signature"] or bool(cont.get("signature"))

        # Roll up per-document-type aggregates that the rule evaluator + Node
        # side will read.
        documents: Dict[str, Dict] = {}
        for p in pages:
            dt = p["document_type"]
            if dt == "other":
                continue
            slot = documents.setdefault(dt, {
                "present": True,
                "stamp": False,
                "signature": False,
                "text_excerpt": "",
                "vin_extracted": None,
            })
            slot["stamp"] = slot["stamp"] or p["stamp"]
            slot["signature"] = slot["signature"] or p["signature"]
            if not slot["text_excerpt"]:
                slot["text_excerpt"] = (p["text"] or "")[:500]
            if not slot["vin_extracted"]:
                slot["vin_extracted"] = _extract_vin(p["text"])

        # Verification flags. These mirror the legacy bedrock pipeline so the
        # cross-engine parity gate has a chance.
        dan = documents.get("dan", {})
        tax = documents.get("tax_invoice", {})
        cddn = documents.get("customer_discount_declaration_note", {}) or documents.get("cddn", {})
        verification = {
            "customerVerification": "valid" if any(
                k in documents for k in ("aadhaar", "pan", "driving_license", "passport")
            ) else "invalid",
            "vehicleVerification": "valid" if (
                (dan.get("vin_extracted") == chassis) or (tax.get("vin_extracted") == chassis)
            ) else "inconsistent",
            "documentVerification": "completed" if (
                dan.get("stamp") and dan.get("signature") and (
                    (tax.get("stamp") and tax.get("signature")) or
                    (cddn.get("stamp") and cddn.get("signature"))
                )
            ) else "pending",
        }

        # Flat extracted_fields bag for the rule evaluator.
        extracted_fields = {}
        for dt, slot in documents.items():
            if slot.get("vin_extracted"):
                extracted_fields[f"{dt}_vin"] = slot["vin_extracted"]

        return {
            "chassisNumber": chassis,
            "engine": "selfhosted",
            "extractedFields": extracted_fields,
            "documents": documents,
            "verification": verification,
            "errors": [],
        }

    finally:
        try:
            for f in os.listdir(workdir):
                os.remove(os.path.join(workdir, f))
            os.rmdir(workdir)
        except Exception:
            pass
