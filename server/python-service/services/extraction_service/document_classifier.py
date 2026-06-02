# services/extraction_service/document_classifier.py

import json


class DocumentClassifier:
    def __init__(self, processor):
        self.processor = processor

        # Canonical keyword map (used by BOTH LLM and fallback)
        self.keyword_map = {
            "delivery_acknowledgement_note": [
                "delivery acknowledgement note",
                "delivered to",
                "delivery"
            ],
            "sales_tax_invoice": [
                "sales tax invoice",
                "tax invoice",
                "invoice no",
                "invoice date"
            ],
            "customer_discount_declaration_note": [
                "customer discount declaration note",
                "we hereby declare"
            ],
            "registration_certificate": [
                "certificate of registration",
                "reg no",
                "regn.no.", 
                "regd.owner",
                "regd owner",
                "form 23",
                "registering authority",
                "regn"
            ],
            "customer_exchange_declaration_note": [
                "customer exchange declaration note",
                "exchange",
                "old car",
                "new car"
            ],
            "aadhaar": [
                "government of india",
                "unique identification authority",
                "aadhaar"
            ],
            "pan": [
                "permanent account number",
                "income tax department",
                "pan"
            ],
            "driving_license": [
                "driving licence",
                "driving license",
                "dl no",
                "licensing authority",
                "authorization to drive",
                "authorisation to drive"
            ],
            "form_29": [
                "form 29",
                "notice of transfer of ownership of a motor vehicle",
                "rule 55(1)",
                "transferee"
            ],
            "form_30": [
                "form 30",
                "rule 55(2) and (3)",
                "application for intimation and transfer of ownership of motor vehicle",
                "transferor"
            ],
            "gstin_registration_certificate": [
                "form gst reg 06",
                "see rule 10(1)",
                "legal name",
                "trade name",
                "type of registration",
                "gstin",
            ],

            "udyam_certificate": [
                "udyam registration certificate",
                "udyam registration number",
                "type of enterprise",
                "major activity",
                "type of organization",
                "name of enterprise",
                "bank details",
                "employment details"
            ]
        }

    def identify_document_type(self, page_file, ocr_text):
        """
        First try LLM-based classification with keyword guidance.
        If that fails, fall back to deterministic keyword scoring.
        """

        # Build readable keyword instructions for LLM
        keyword_instructions = json.dumps(self.keyword_map, indent=2)

        prompt = f"""
You are a document classification engine.

Your task is to classify the document based on OCR text.

You are provided with a list of known document types and their indicative keywords.
Use these keywords as STRONG signals.
Do not use Semantic Understanding

Known Document Types and Keywords:
{keyword_instructions}

Allowed document_type values:
- delivery_acknowledgement_note
- sales_tax_invoice
- customer_discount_declaration_note
- registration_certificate
- customer_exchange_declaration_note
- aadhaar
- pan
- driving_license
- form_29
- form_30
- gstin_registration_certificate
- udyam_certificate
- unknown

Rules:
- Choose ONLY one document_type
- Confidence should be between 0.0 and 1.0
- Indicators should list keywords or phrases that influenced your decision
- If unsure, return "unknown" with low confidence

Return ONLY valid JSON in the format:
{{
  "document_type": "<one_of_above>",
  "confidence": 0.0,
  "indicators": []
}}

OCR TEXT:
{ocr_text}
"""

        # ---------- LLM attempt ----------
        result = self.processor._make_llm_call(prompt, page_file)

        if (
            isinstance(result, dict)
            and "document_type" in result
            and result.get("document_type")
        ):
            return {
                "document_type": result.get("document_type", "unknown"),
                "confidence": float(result.get("confidence", 0.0)),
                "indicators": result.get("indicators", [])
            }

        # ---------- FALLBACK: keyword scoring ----------
        text_lower = ocr_text.lower()
        best_match = "unknown"
        best_score = 0
        best_indicators = []

        for doc_type, keywords in self.keyword_map.items():
            matched = [k for k in keywords if k in text_lower]
            score = len(matched)

            if score > best_score:
                best_score = score
                best_match = doc_type
                best_indicators = matched

        confidence = min(best_score / 5.0, 1.0) if best_score > 0 else 0.0

        return {
            "document_type": best_match,
            "confidence": confidence,
            "indicators": best_indicators
        }
