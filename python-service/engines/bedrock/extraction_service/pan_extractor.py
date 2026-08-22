# root/services/extraction_service/pan_extractor.py

from engines.bedrock.infrastructure.llm import BedrockLLM


class PANExtractor:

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

        prompt = f"""
You are a PAN validation engine.

MongoDB Customer Name:
{customer_name}

Tasks:

1. Extract PAN holder name
2. Compare with MongoDB customer name
3. Approximate matching allowed
4. Minor OCR errors allowed
5. If image is backside/non-relevant/relative document,
   return low confidence
6. Return only JSON

Expected JSON:

{{
    "document_type": "pan",
    "pan_holder_name": "",
    "customer_name_match": true,
    "overall_validation": true,
    "confidence": 0.0
}}
"""

        return self.llm.extract_structured_json(
            image_path=image_path,
            prompt=prompt
        )