import re


class CDDNExtractor:
    def __init__(self, processor):
        self.processor = processor

        # Canonical model names
        self.MODEL_NAMES = [
            "kushaq",
            "slavia",
            "kylaq",
            "kodiaq"
        ]

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "customer_discount_declaration_note"
        ]

        if not pages:
            return {
                "customer_name_cddn": None,
                "vin_cddn": None,
                "chassis_number_cddn": None,
                "engine_number_cddn": None,
                "model_name": None,
                "variant_name": None,
                "loyalty_support_amount": 0,
                "corporate_support_amount": 0,
                "retail_support_amount": 0
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract details from Customer Discount Declaration Note (CDDN).

# Fields:
# - customer_name_cddn
# - vin_cddn
# - chassis_number_cddn
# - engine_number_cddn
# - model_name
# - variant_name

# Support / Discount Fields (numeric only):
# - loyalty_support_amount
# - corporate_support_amount
# - retail_support_amount

# Rules:
# - Extract amounts as numbers only (no currency symbols)
# - If a support type is NOT mentioned, return 0
# - Do NOT invent values

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """

        prompt = f"""
            Extract information from a Customer Discount Declaration Note (CDDN).

            Fields to extract:
            - customer_name_cddn
            - vin_cddn
            - chassis_number_cddn
            - engine_number_cddn
            - model_name
            - variant_name
            - loyalty_support_amount
            - corporate_support_amount
            - retail_support_amount

            Rules:

            VIN / CHASSIS NUMBER
            - VIN and Chassis Number refer to the SAME vehicle identifier.
            - Must be exactly 17 characters.
            - Format: [A-HJ-NPR-Z0-9]{{17}}
            - Remove spaces if present.
            - If only VIN appears, use it for BOTH vin_cddn and chassis_number_cddn.
            - If only Chassis Number appears, use it for BOTH vin_cddn and chassis_number_cddn.
            - Look for labels such as:
            "VIN", "VIN No", "Chassis No", "Chassis Number".

            ENGINE NUMBER
            - 7 to 12 alphanumeric characters.
            - Remove spaces.
            - Look for labels:
            "Engine No", "Engine Number", "ENG NO".

            MODEL NAME
            - Extract the base vehicle model name (example: Kushaq, Slavia, Kylaq, Kodiaq).

            VARIANT NAME
            - Extract the variant specification (example: 1.0 TSI MT, 1.5 TSI DSG).

            SUPPORT / DISCOUNT AMOUNTS
            - loyalty_support_amount
            - corporate_support_amount
            - retail_support_amount

            Rules for amounts:
            - Extract numbers only.
            - Remove commas and currency symbols.
            - If a support type is not mentioned return 0.

            Output format MUST be exactly this JSON object:

            {{
            "customer_name_cddn": "",
            "vin_cddn": "",
            "chassis_number_cddn": "",
            "engine_number_cddn": "",
            "model_name": "",
            "variant_name": "",
            "loyalty_support_amount": 0,
            "corporate_support_amount": 0,
            "retail_support_amount": 0
            }}

            If a field cannot be found return null.

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """

        result = self.processor._make_llm_call(prompt, page_file) or {}

        if isinstance(result, list):
            result = result[0] if result else {}

        # --------------------------------------------------
        # Post-normalization: support amounts
        # --------------------------------------------------
        result["loyalty_support_amount"] = int(result.get("loyalty_support_amount") or 0)
        result["corporate_support_amount"] = int(result.get("corporate_support_amount") or 0)
        result["retail_support_amount"] = int(result.get("retail_support_amount") or 0)

        # --------------------------------------------------
        # Post-normalization: model / variant separation
        # --------------------------------------------------
        model = (result.get("model_name") or "").strip()
        variant = (result.get("variant_name") or "").strip()

        if variant:
            variant_lower = variant.lower()

            for m in self.MODEL_NAMES:
                if m in variant_lower:
                    # Remove model name from variant (case-insensitive)
                    variant = re.sub(
                        pattern=rf"\b{m}\b",
                        repl="",
                        string=variant,
                        flags=re.IGNORECASE
                    ).strip()
                    break

            # Clean up extra spaces
            variant = re.sub(r"\s{2,}", " ", variant)

        result["model_name"] = model
        result["variant_name"] = variant

        return result
