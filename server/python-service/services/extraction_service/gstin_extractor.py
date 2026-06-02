# services/extraction_service/gstin_extractor.py

class GSTINExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):

        pages = [
            p for p in page_data_list
            if p["document_type"] == "gstin_registration_certificate"
        ]

        if not pages:
            return {
                "gstin_registration_number": None,
                "gst_legal_name": None,
                "gst_trade_name": None,
                "gstin_provided": False
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

        prompt = f"""
Extract GST Registration Certificate details.

Fields to extract:
- gstin_registration_number
- gst_legal_name
- gst_trade_name

Rules:

GSTIN REGISTRATION NUMBER
- GSTIN format is EXACTLY 15 characters.
- Pattern:
  2 digits + 5 uppercase letters + 4 digits + 1 letter + 1 digit + Z + 1 digit
- Remove spaces or hyphens.
- Ignore invalid numbers.

LEGAL NAME
- Extract value labelled as:
  "Legal Name"

TRADE NAME
- Extract value labelled as:
  "Trade Name" or "Trade Name, if any" or "Business Name"

Output format MUST be exactly:

{{
"gstin_registration_number": null,
"gst_legal_name": null,
"gst_trade_name": null
}}

Return ONLY valid JSON.

OCR TEXT:
{text}
"""

        result = self.processor._make_llm_call(prompt, page_file) or {}

        if isinstance(result, list):
            result = result[0] if result else {}

        result.setdefault("gstin_registration_number", None)
        result.setdefault("gst_legal_name", None)
        result.setdefault("gst_trade_name", None)

        result["gstin_provided"] = bool(result.get("gstin_registration_number"))

        return result