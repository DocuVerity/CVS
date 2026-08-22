# root/services/extraction_service/corporate_document_extractor.py

from engines.bedrock.infrastructure.llm import BedrockLLM


class CorporateDocumentExtractor:

    def __init__(self):

        self.llm = BedrockLLM()

    def validate_document(
        self,
        image_path,
        mongo_record,
        expected_document_type
    ):

        customer_name = mongo_record.get(
            "customerName",
            ""
        )

        prompt = f"""
You are a corporate eligibility document validation engine.

MongoDB Customer Name:
{customer_name}

Expected Document Type:
{expected_document_type}

Your Tasks:

1. Verify whether the document belongs to the expected type
2. Extract organization/person/entity name
3. Extract relevant identifiers if present
4. Determine whether document is valid and relevant
5. Approximate matching allowed
6. Minor OCR mistakes allowed
7. Return ONLY raw JSON
8. Do not include markdown
9. Do not include explanations

Possible document types:
- gstin_registration_certificate
- udyam_certificate
- corporate_identity_card
- corporate_payslip
- doctor_certificate
- lawyer_certificate
- architect_certificate
- ca_certificate
- leasing_purchase_order
- csd_id
- csd_receipt

Expected JSON format:

{{
    "document_type": "",
    "document_detected": true,
    "holder_name": "",
    "organization_name": "",
    "document_identifier": "",
    "customer_name_match": false,
    "overall_validation": true,
    "confidence": 0.0
}}
"""

        return self.llm.extract_structured_json(
            image_path=image_path,
            prompt=prompt
        )