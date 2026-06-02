# services/extraction_service/dan_extractor.py

class DanExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "delivery_acknowledgement_note"
        ]


        if not pages:
            return {
                "customer_name_dan": None,
                "vin_number_dan": None,
                "chassis_number": None,
                "engine_number_dan": None,
                "delivery_date": None
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract details from Delivery Acknowledgement Note (DAN).

# Fields:
# - customer_name_dan
# - vin_number_dan
# - chassis_number
# - engine_number_dan
# - delivery_date

# Rules:
# - VIN must be exactly 17 characters
# - VIN and chassis usually match

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """

        prompt = f"""
            Extract information from a Delivery Acknowledgement Note (DAN).

            Fields to extract:
            - customer_name_dan
            - vin_number_dan
            - chassis_number
            - engine_number_dan
            - delivery_date

            Rules:

            VIN / CHASSIS NUMBER
            - VIN and Chassis Number refer to the SAME value
            - If only VIN is present → use it for BOTH vin_number and chassis_number.
            - If only Chassis is present → use it for BOTH vin_number and chassis_number.
            - Must be exactly 17 characters
            - Format: [A-HJ-NPR-Z0-9]{{17}}
            - Remove spaces if present
            - VIN and chassis_number_dan must be identical

            ENGINE NUMBER
            - 7 to 12 alphanumeric characters
            - Remove spaces

            DELIVERY DATE
            - Extract date exactly as written
            - Possible formats: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY

            CUSTOMER NAME
            - Extract the full customer name mentioned in the DAN

            Output format MUST be exactly this JSON object:

            {{
            "customer_name_dan": "",
            "vin_number_dan": "",
            "chassis_number": "",
            "engine_number_dan": "",
            "delivery_date": ""
            }}

            If a field cannot be found return null.

            Return ONLY valid JSON. Do not include explanations.

            OCR TEXT:
            {text}
            """
        result = self.processor._make_llm_call(prompt, page_file) or {}

        # normalize if LLM accidentally returns list
        if isinstance(result, list):
            result = result[0] if result else {}

        result.setdefault("customer_name_dan", None)
        result.setdefault("vin_number_dan", None)
        result.setdefault("chassis_number", None)
        result.setdefault("engine_number_dan", None)
        result.setdefault("delivery_date", None)

        return result
