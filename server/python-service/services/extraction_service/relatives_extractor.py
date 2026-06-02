# services/extraction_service/relatives_extractor.py

class RelativesExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list, primary_name, secondary_name):
        """
        This extractor determines the RELATIONSHIP (if any)
        between PRIMARY CUSTOMER and SECONDARY CUSTOMER.

        It does NOT discover random relatives.
        """

        allowed_docs = {
            "aadhaar",
            "pan",
            "driving_license",
            "registration_certificate"
        }

        pages = [
            p for p in page_data_list
            if p.get("document_type") in allowed_docs
        ]

        if not pages:
            return []

        text = self.processor.build_llm_safe_text(pages)
        page_file = "relationship_combined"

        prompt = f"""
Determine whether a relationship exists between the two persons below.

PRIMARY CUSTOMER:
{primary_name}

SECONDARY CUSTOMER:
{secondary_name}

Rules:
- Extract relationship ONLY if explicitly mentioned (S/O, D/O, W/O, H/O)
- Do NOT invent or assume relationships
- If no relationship is found return an empty list [].

Fields:
- related_person_name
- relation_type        (father | mother | husband | wife | son | daughter)
- source_document      (aadhaar | pan | driving_license)

Return ONLY valid JSON.

OCR TEXT:
{text}
"""

        result = self.processor._make_llm_call(prompt, page_file) or []

        # Normalize
        if isinstance(result, dict):
            result = [result]

        if not isinstance(result, list):
            return []

        valid_relatives = []

        for r in result:

            relation_type = r.get("relation_type")
            related_name = r.get("related_person_name")

            if not relation_type or not related_name:
                continue

            if (
                self.processor.name_utils.is_name_match(related_name, primary_name)
                or self.processor.name_utils.is_name_match(related_name, secondary_name)
            ):
                valid_relatives.append(r)

        return valid_relatives
