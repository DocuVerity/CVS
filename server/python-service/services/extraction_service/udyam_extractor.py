# services/extraction_service/udyam_extractor.py

class UdyamExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):

        pages = [
            p for p in page_data_list
            if p["document_type"] == "udyam_certificate"
        ]

        if not pages:
            return {
                "udyam_registration_number": None,
                "enterprise_name": None,
                "owner_name": None,
                "udyam_provided": False
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

        prompt = f"""
Extract UDYAM Registration Certificate details.

Fields to extract:
- udyam_registration_number
- enterprise_name
- owner_name

Rules:

udyam REGISTRATION NUMBER
- Must follow pattern:
  UDYAM-XX-00-0000000
- Where:
  UDYAM is constant prefix
  XX is state code (MH, DL, etc.)
  00 is system code
  Last part is 7 digit number
- Remove spaces if present
- Ignore values not matching this pattern

ENTERPRISE NAME
- Extract value labelled as:
  "Name of Enterprise"

OWNER NAME
- Extract value labelled as:
  "Name of Owner" or "Proprietor Name" or "Owner Name"

Output format MUST be exactly:

{{
"udyam_registration_number": null,
"enterprise_name": null,
"owner_name": null
}}

Return ONLY valid JSON.

OCR TEXT:
{text}
"""

        result = self.processor._make_llm_call(prompt, page_file) or {}

        if isinstance(result, list):
            result = result[0] if result else {}

        result.setdefault("udyam_registration_number", None)
        result.setdefault("enterprise_name", None)
        result.setdefault("owner_name", None)

        result["udyam_provided"] = bool(result.get("udyam_registration_number"))

        return result