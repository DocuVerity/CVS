# root/services/extraction_service/cddn_extractor.py

from engines.bedrock.infrastructure.llm import BedrockLLM


class CDDNExtractor:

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
You are a CDDN validation engine.

Validate the document against MongoDB sales record.

MongoDB Record:

Customer Name:
{customer_name}

Chassis Number:
{chassis_number}

Rules:
- Extract customer name
- Extract VIN/chassis number
- Approximate matching allowed
- Ignore small OCR mistakes
- Return only JSON

Expected JSON:

{{
    "document_type": "cddn",
    "customer_name_extracted": "",
    "vin_extracted": "",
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