# services/extraction_service/rc_extractor.py

class RCExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "registration_certificate"
        ]

        if not pages:
            return {
                "rc_number": None,
                "registered_owner": None,
                "vin_number_rc": None,
                "chassis_number_rc": None,
                "engine_number": None,
                "registration_date": None,
                "vehicle_model": None,
                "relations_rc": None,
                "relative_name_rc": None,
                "rc_provided": False
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract Registration Certificate (RC) details.

# Fields:
# - rc_number
# - registered_owner
# - vin_number_rc
# - chassis_number_rc
# - engine_number
# - registration_date
# - vehicle_model
# - relations_rc
# - relative_name_rc

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """

        prompt = f"""
            Extract information from a Vehicle Registration Certificate (RC).

            Fields to extract:
            - rc_number
            - registered_owner
            - vin_number_rc
            - chassis_number_rc
            - engine_number
            - registration_date
            - vehicle_model
            - relations_rc
            - relative_name_rc

            Rules:

            RC NUMBER
            - Registration number format usually follows:
            AA99AA9999
            AA99A9999
            - May contain spaces or hyphens like:
            AA 99 AA 9999
            AA-99-AA-9999
            - Remove spaces and hyphens before returning.

            REGISTERED OWNER
            - Extract the name of the registered owner of the vehicle.

            VIN / CHASSIS NUMBER
            - VIN and Chassis Number refer to the SAME identifier.
            - Must contain exactly 17 characters.
            - Format: [A-HJ-NPR-Z0-9]{{17}}
            - Remove spaces if present.
            - If only VIN appears use it for BOTH vin_number_rc and chassis_number_rc.
            - If only chassis appears use it for BOTH vin_number_rc and chassis_number_rc.

            ENGINE NUMBER
            - Usually 7-12 alphanumeric characters.
            - Remove spaces.

            REGISTRATION DATE
            - Extract the date exactly as written.

            VEHICLE MODEL
            - Extract the vehicle model name if present.

            RELATIONSHIP
            - relations_rc should contain ONLY the relationship prefix:
            S/O, D/O, W/O, H/O.
            - relative_name_rc should contain ONLY the relative's name.
            - Do NOT include the prefix inside relative_name_rc.

            Output format MUST be exactly:

            {{
            "rc_number": null,
            "registered_owner": null,
            "vin_number_rc": null,
            "chassis_number_rc": null,
            "engine_number": null,
            "registration_date": null,
            "vehicle_model": null,
            "relations_rc": null,
            "relative_name_rc": null
            }}

            If the RC document is not present return null for all fields.

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """

        result = self.processor._make_llm_call(prompt, page_file) or {}
        # Normalize if LLM returns list
        if isinstance(result, list):
            result = result[0] if result else {}

        # Ensure deterministic schema
        result.setdefault("rc_number", None)
        result.setdefault("registered_owner", None)
        result.setdefault("vin_number_rc", None)
        result.setdefault("chassis_number_rc", None)
        result.setdefault("engine_number", None)
        result.setdefault("registration_date", None)
        result.setdefault("vehicle_model", None)
        result.setdefault("relations_rc", None)
        result.setdefault("relative_name_rc", None)

        result["rc_provided"] = bool(result.get("rc_number"))
        return result
