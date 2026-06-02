# services/extraction_service/dl_extractor.py

class DLExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "driving_license"
        ]

        if not pages:
            return {"data": [], "dl_provided": False}

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract Driving License details.

# Fields:
# - dl_number
# - name_on_dl
# - dob_dl
# - gender_dl
# - relations_dl
# - relative_name_dl

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """
        prompt = f"""
            Extract Driving License information from the OCR text.

            Fields to extract:
            - dl_number
            - name_on_dl
            - dob_dl
            - gender_dl
            - relations_dl
            - relative_name_dl

            Rules:

            DRIVING LICENSE NUMBER
            - DL number typically follows formats such as:
            AA99 99999999999
            AA9999999999999
            AA99-99999999999
            - It usually begins with:
            2 uppercase letters (state code)
            followed by digits.
            - Remove spaces or hyphens.
            - Ignore values that do not resemble a DL number.

            DATE OF BIRTH
            - Extract DOB exactly as written.
            - Possible formats: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY.

            GENDER
            - Normalize gender to either "Male" or "Female".

            RELATIONSHIP
            - relations_dl should contain ONLY the relationship prefix:
            S/O, D/O, W/O, H/O.
            - relative_name_dl should contain ONLY the relative's name.
            - Do NOT include the prefix inside relative_name_dl.

            MULTIPLE DRIVING LICENSES
            - If multiple Driving Licenses appear in the document, extract each separately.

            Output format MUST be exactly:

            {{
            "data": [
                {{
                "dl_number": null,
                "name_on_dl": null,
                "dob_dl": null,
                "gender_dl": null,
                "relations_dl": null,
                "relative_name_dl": null
                }}
            ]
            }}

            If no Driving License is present return:

            {{
            "data": []
            }}

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """

        result = self.processor._make_llm_call(prompt, page_file) or {}
        # Normalize LLM list output
        if isinstance(result, list):
            result = result[0] if result else {}

        # Ensure deterministic schema
        if "data" not in result:
            result["data"] = []

        if not isinstance(result.get("data"), list):
            result["data"] = []

        result["dl_provided"] = len(result["data"]) > 0
        return result
