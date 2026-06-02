class CEDNExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "customer_exchange_declaration_note"
        ]

        if not pages:
            return {
                "old_car_vin": None,
                "old_car_chassis": None,
                "old_car_owner_name": None,
                "old_car_model": None,
                "new_car_vin": None,
                "new_car_chassis": None,
                "new_car_owner_name": None,
                "exchange_bonus_amount": 0
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract Customer Exchange Declaration Note (CEDN) details.

# Fields:
# - old_car_vin
# - old_car_chassis
# - old_car_owner_name
# - old_car_model
# - new_car_vin
# - new_car_chassis
# - new_car_owner_name

# Exchange Benefit:
# - exchange_bonus_amount

# Rules:
# - exchnage_bonus_amount is mentioned as "Exchange Bonus Offered to Customer" 
# - exchange_bonus_amount must be numeric only
# - If exchange bonus is NOT mentioned, return 0
# - Do NOT infer or guess values

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """
        prompt = f"""
            Extract information from a Customer Exchange Declaration Note (CEDN).

            Fields to extract:

            OLD VEHICLE DETAILS
            - old_car_vin
            - old_car_chassis
            - old_car_owner_name
            - old_car_model

            NEW VEHICLE DETAILS
            - new_car_vin
            - new_car_chassis
            - new_car_owner_name

            EXCHANGE BENEFIT
            - exchange_bonus_amount

            Rules:

            VIN / CHASSIS NUMBER
            - VIN and Chassis Number refer to the SAME vehicle identifier.
            - Must be exactly 17 characters.
            - Format: [A-HJ-NPR-Z0-9]{{17}}
            - Remove spaces if present.
            - If only VIN appears, use it for BOTH vin and chassis fields.
            - If only Chassis Number appears, use it for BOTH vin and chassis fields.
            - Look for labels such as:
            "VIN", "VIN No", "Chassis No", "Chassis Number".

            OLD CAR OWNER NAME
            - Extract the name of the owner of the exchanged vehicle.

            NEW CAR OWNER NAME
            - Extract the name of the buyer receiving the new vehicle.

            OLD CAR MODEL
            - Extract the model name of the exchanged vehicle if present.

            EXCHANGE BONUS
            - exchange_bonus_amount is usually mentioned as:
            "Exchange Bonus Offered to Customer"
            - Extract numbers only.
            - Remove commas and currency symbols.
            - If not mentioned return 0.

            Output format MUST be exactly this JSON object:

            {{
            "old_car_vin": "",
            "old_car_chassis": "",
            "old_car_owner_name": "",
            "old_car_model": "",
            "new_car_vin": "",
            "new_car_chassis": "",
            "new_car_owner_name": "",
            "exchange_bonus_amount": 0
            }}

            If a field cannot be found return null.

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """

        result = self.processor._make_llm_call(prompt, page_file) or {}
        # Normalize list output
        if isinstance(result, list):
            result = result[0] if result else {}

        # --------------------------------------------
        # Post-normalization of Exchange Bonus(safety)
        # --------------------------------------------
        result["exchange_bonus_amount"] = int(result.get("exchange_bonus_amount") or 0)

        return result
