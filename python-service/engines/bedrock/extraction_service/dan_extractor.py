# root/services/extraction_service/dan_extractor.py

import json

from engines.bedrock.infrastructure.llm import BedrockLLM


class DANExtractor:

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
You are a vehicle document validation engine.

Validate whether the document is consistent with the MongoDB sales record.

MongoDB Record:

Customer Name:
{customer_name}

Chassis Number:
{chassis_number}

Validation Rules:

1. Extract the Delivered To customer name from the document
2. Extract the VIN / Chassis Number from the document
3. Compare with Mongo record
4. Approximate matching is allowed
5. Consider minor OCR mistakes valid
6. Consider names valid if similarity is approximately above 60%
7. Consider VIN valid if most characters match
8. Detect whether dealer/company stamp is present
9. Detect whether customer signature is present
10. Return only JSON


Expected JSON:

{{
    "document_type": "dan",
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