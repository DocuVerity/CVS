# root/services/extraction_service/cedn_extractor.py

from engines.bedrock.infrastructure.llm import BedrockLLM


class CEDNExtractor:

    def __init__(self):

        self.llm = BedrockLLM()

    def validate_document(
        self,
        image_path,
        mongo_record
    ):

        customer_name = mongo_record.get(
            "customerName",
            ""
        )

        chassis_number = mongo_record.get(
            "chasisNumber",
            ""
        )

        prompt = f"""
You are a CEDN validation engine.

Validate the NEW CAR details in the document against MongoDB sales record.

MongoDB Record:

Customer Name:
{customer_name}

Chassis Number:
{chassis_number}

Validation Rules:

1. Extract NEW CAR OWNER NAME
2. Extract NEW CAR VIN
3. Compare with MongoDB record
4. Approximate matching allowed
5. Minor OCR mistakes allowed
6. Return only JSON

Expected JSON:

{{
    "document_type": "cedn",
    "new_car_owner_name": "",
    "new_car_vin": "",
    "customer_name_match": true,
    "vin_match": true,
    "dealer_stamp_present": true,
    "customer_signature_present": true,
    "overall_validation": true,
    "confidence": 0.0
}}
"""

        return self.llm.extract_structured_json(
            image_path=image_path,
            prompt=prompt
        )