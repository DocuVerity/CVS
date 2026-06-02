# services/extraction_service/aadhaar_extractor.py

class AadhaarExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "aadhaar"
        ]

        if not pages:
            return {"data": [], "aadhaar_provided": False}

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract Aadhaar details.

# Fields:
# - aadhaar_number
# - name_on_aadhaar
# - dob_aadhaar
# - gender_aadhaar
# - relations_aadhaar
# - relative_name_aadhaar

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """

        prompt = f"""
            Extract Aadhaar card information from the OCR text.

            Fields to extract:
            - aadhaar_number
            - name_on_aadhaar
            - dob_aadhaar
            - gender_aadhaar
            - relations_aadhaar
            - relative_name_aadhaar

            Rules:

            AADHAAR NUMBER
            - Must contain exactly 12 digits.
            - Aadhaar may appear with spaces like XXXX XXXX XXXX.
            - Remove spaces and return a 12 digit number.
            - Ignore numbers that are not exactly 12 digits.
            - Ignore numbers labelled as VID or phone numbers.

            DATE OF BIRTH
            - Extract DOB exactly as written.
            - Possible formats: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY.

            GENDER
            - Normalize gender to either "Male" or "Female".

            RELATIONSHIP
            - relations_aadhaar should represent the relationship prefix such as:
            S/O, D/O, W/O, H/O.
            - relative_name_aadhaar should contain the name following the relationship prefix.
            - Do NOT include the relationship prefix inside relative_name_aadhaar.

            MULTIPLE AADHAAR CARDS
            - If multiple Aadhaar cards appear in the document, extract each separately.

            Output format MUST be exactly:

            {{
            "data": [
                {{
                "aadhaar_number": null,
                "name_on_aadhaar": null,
                "dob_aadhaar": null,
                "gender_aadhaar": null,
                "relations_aadhaar": null,
                "relative_name_aadhaar": null
                }}
            ]
            }}

            If no Aadhaar card is present return:

            {{
            "data": []
            }}

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """

        result = self.processor._make_llm_call(prompt, page_file) or {}
        if isinstance(result, list):
            result = result[0] if result else {}

        if "data" not in result:
            result["data"] = []

        result["aadhaar_provided"] = len(result.get("data", [])) > 0
        return result
