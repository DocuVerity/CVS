# services/extraction_service/pan_extractor.py

class PANExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "pan"
        ]

        if not pages:
            return {"data": [], "pan_provided": False}

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract PAN details.

# Fields:
# - pan_number
# - name_on_pan
# - dob_pan
# - relations_pan
# - relative_name_pan

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """

        prompt = f"""
            Extract PAN card information from the OCR text.

            Fields to extract:
            - pan_number
            - name_on_pan
            - dob_pan
            - relations_pan
            - relative_name_pan

            Rules:

            PAN NUMBER
            - PAN format is EXACTLY: AAAAA9999A
            - 5 uppercase letters + 4 digits + 1 uppercase letter
            - Example: ABCDE1234F
            - Remove spaces if present.
            - Ignore strings that do not match this format.

            DATE OF BIRTH
            - Extract DOB exactly as written.
            - Possible formats: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY.

            NAME
            - Extract the full name written on the PAN card.

            RELATIONSHIP
            - relations_pan should contain ONLY the relationship prefix such as:
            S/O, D/O, W/O, H/O.
            - relative_name_pan should contain ONLY the relative's name.
            - Do NOT include the prefix inside relative_name_pan.

            MULTIPLE PAN CARDS
            - If multiple PAN cards appear in the document, extract each separately.

            Output format MUST be exactly:

            {{
            "data": [
                {{
                "pan_number": null,
                "name_on_pan": null,
                "dob_pan": null,
                "relations_pan": null,
                "relative_name_pan": null
                }}
            ]
            }}

            If no PAN card is present return:

            {{
            "data": []
            }}

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """

        result = self.processor._make_llm_call(prompt, page_file) or {}
        # Normalize list output from LLM
        if isinstance(result, list):
            result = result[0] if result else {}

        # Ensure schema consistency
        if "data" not in result:
            result["data"] = []

        if not isinstance(result.get("data"), list):
            result["data"] = []

        result["pan_provided"] = len(result["data"]) > 0
        return result
