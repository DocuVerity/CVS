# services/extraction_service/name_extractor.py

import re

class NameExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract_names_from_vehicle_documents(self, page_data_list):
        names = set()

        for p in page_data_list:
            if p["document_type"] == "vehicle_document":
                names.update(self._extract_names_llm(p))

        return list(names)

    def extract_names_from_identity_documents(self, page_data_list):
        names = set()

        for p in page_data_list:
            if p["document_type"] == "government_identity":
                names.update(self._extract_names_llm(p))

        return list(names)

    def _extract_names_llm(self, page_data):
        prompt = f"""
Extract all PERSON NAMES mentioned in the document.

Return JSON:
{{ "names": ["name1", "name2"] }}

OCR Text:
{page_data["cleaned_ocr_text"]}
"""
        result = self.processor._make_llm_call(prompt, page_data["page_file"])
        return result.get("names", []) if isinstance(result, dict) else []

    def match_customer_name(self, vehicle_names, identity_names):
        if not identity_names and not vehicle_names:
            return None

        for name in identity_names:
            if name in vehicle_names:
                return name

        return identity_names[0] if identity_names else vehicle_names[0]
