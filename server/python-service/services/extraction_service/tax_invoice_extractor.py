# services/extraction_service/tax_invoice_extractor.py

class TaxInvoiceExtractor:
    def __init__(self, processor):
        self.processor = processor

    def extract(self, page_data_list):
        pages = [
            p for p in page_data_list
            if p["document_type"] == "sales_tax_invoice"
        ]

        if not pages:
            return {
                "customer_name_tax_invoice": None,
                "chassis_number_tax_invoice": None,
                "vin_number": None,
                "engine_number_tax_invoice": None,
                "invoice_date": None
            }

        text = self.processor.build_llm_safe_text(pages)
        page_file = pages[0]["page_file"]

#         prompt = f"""
# Extract details from Sales Tax Invoice.

# Fields:
# - customer_name_tax_invoice
# - chassis_number_tax_invoice
# - vin_number
# - engine_number_tax_invoice
# - invoice_date

# Return ONLY valid JSON.

# OCR TEXT:
# {text}
# """

        prompt = f"""
            Extract information from a Sales Tax Invoice.

            Fields to extract:
            - customer_name_tax_invoice
            - chassis_number_tax_invoice
            - vin_number
            - engine_number_tax_invoice
            - invoice_date

            Rules:

            VIN / CHASSIS NUMBER
            - VIN and Chassis Number refer to the SAME value.
            - If only VIN is present → use it for BOTH vin_number and chassis_number.
            - If only Chassis is present → use it for BOTH vin_number and chassis_number.
            - Must be exactly 17 characters.
            - Format: [A-HJ-NPR-Z0-9]{{17}}
            - Remove spaces if present.
            - VIN and chassis_number_tax_invoice must be identical.

            ENGINE NUMBER
            - 7 to 12 alphanumeric characters.
            - Remove spaces.

            INVOICE DATE
            - Extract the invoice date exactly as written.
            - Possible formats: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY.

            CUSTOMER NAME
            - Extract the full customer name mentioned in the invoice.

            Output format MUST be exactly this JSON object:

            {{
            "customer_name_tax_invoice": "",
            "chassis_number_tax_invoice": "",
            "vin_number": "",
            "engine_number_tax_invoice": "",
            "invoice_date": ""
            }}

            If a field cannot be found return null.

            Return ONLY valid JSON.

            OCR TEXT:
            {text}
            """
        result = self.processor._make_llm_call(prompt, page_file) or {}

        # normalize if LLM returns list
        if isinstance(result, list):
            result = result[0] if result else {}

        result.setdefault("customer_name_tax_invoice", None)
        result.setdefault("chassis_number_tax_invoice", None)
        result.setdefault("vin_number", None)
        result.setdefault("engine_number_tax_invoice", None)
        result.setdefault("invoice_date", None)

        return result
