import os
import re
import json
import requests
from pdf2image import convert_from_path
import pdfplumber
import pytesseract


class Phase1RTOPipeline:

    def __init__(self):
        self.rc_token = os.getenv("SPRINGVERIFY_TOKEN")
        pass

    # -------------------------------------------------
    # 🔹 TEXT NORMALIZATION
    # -------------------------------------------------
    def normalize_text(self, text):
        if not text:
            return ""
        text = re.sub(r"[^\w\s]", " ", str(text))
        return text.lower().strip()

    def clean_extracted_value(self, value):
        if not value:
            return None
        # Remove newlines and extra spaces
        value = value.replace("\n", " ").replace("\r", " ")
        value = re.sub(r"\s+", " ", value)
        return value.strip()

    # -------------------------------------------------
    # 🔹 NAME MATCH
    # -------------------------------------------------
    def check_name_match(self, excel_name, doc_name):
        if not doc_name or not excel_name:
            return False

        clean_excel = self.normalize_text(excel_name)
        clean_doc = self.normalize_text(doc_name)

        excel_tokens = clean_excel.split()
        doc_tokens = clean_doc.split()

        matches = sum(
            1 for token in doc_tokens
            if token in excel_tokens
        )

        return len(doc_tokens) > 0 and (matches / len(doc_tokens)) >= 0.5

    # -------------------------------------------------
    # 🔹 PDF TEXT EXTRACTION (Digital + OCR fallback)
    # -------------------------------------------------
    def extract_text_from_pdf(self, pdf_path):
        text_content = ""

        try:
            # Try digital extraction
            with pdfplumber.open(pdf_path) as pdf:
                for page in pdf.pages:
                    text = page.extract_text()
                    if text:
                        text_content += text + "\n"

            # Check chassis
            chassis_found = re.search(r"\b[A-HJ-NPR-Z0-9]{17}\b", text_content)

            if not chassis_found:
                images = convert_from_path(pdf_path, dpi=200)
                ocr_texts = []
                for img in images:
                    ocr_texts.append(pytesseract.image_to_string(img))
                text_content = "\n".join(ocr_texts)

        except Exception as e:
            print(f"OCR Error: {e}")

        return text_content

    # -------------------------------------------------
    # 🔹 PARSE DOCUMENT DATA
    # -------------------------------------------------
    def parse_document_data(self, text):
        data = {}

        # Chassis
        chassis_match = re.search(r"\b[A-HJ-NPR-Z0-9]{17}\b", text)
        data["doc_chassis"] = self.clean_extracted_value(chassis_match.group(0)) if chassis_match else None

        # Vehicle number (Normal + BH Series)
        perm_pattern = r"\b[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}\b"
        bh_pattern = r"\b[0-9]{2}BH[0-9]{4}[A-Z]{1,2}\b"

        found_perm = re.search(perm_pattern, text)
        found_bh = re.search(bh_pattern, text)

        if found_perm:
            data["reg_type"] = "Permanent"
            data["vehicle_no"] = self.clean_extracted_value(found_perm.group(0))

        elif found_bh:
            data["reg_type"] = "Permanent"
            data["vehicle_no"] = self.clean_extracted_value(found_bh.group(0))

        else:
            data["reg_type"] = "Temporary"
            data["vehicle_no"] = "TEMP"

        # Name
        name_match = re.search(
            r"(?:Received From|Customer Name|Name|Mr\.|Ms\.)[:\s]*([A-Za-z ]+)",
            text,
            re.IGNORECASE
        )

        data["doc_name"] = self.clean_extracted_value(name_match.group(1)) if name_match else None

        # Registration Date Extraction (Priority: Regn Date > Receipt Date)
        date_pattern = r"\d{2}-[A-Za-z]{3}-\d{4}"

        regn_match = re.search(r"Regn\s*Date[:\s]*(" + date_pattern + ")", text, re.IGNORECASE)
        receipt_match = re.search(r"Receipt\s*date[:\s]*(" + date_pattern + ")", text, re.IGNORECASE)

        if regn_match:
            data["registration_date"] = regn_match.group(1)
        elif receipt_match:
            data["registration_date"] = receipt_match.group(1)
        else:
            data["registration_date"] = None

        return data

    
    def call_rc_api(self, rc_number):
        try:
            url = "https://api-dev.springscan.springverify.com/v4/databaseCheck"

            headers = {
                "tokenKey": self.rc_token,
                "Content-Type": "application/json"
            }

            payload = {
                "docType": "ind_rc",
                "success_parameters": ["rc_number"],
                "manual_input": {
                    "rc_number": rc_number
                }
            }

            response = requests.post(url, headers=headers, json=payload, timeout=30)

            if response.status_code == 200:
                data = response.json()

                matching_status = data.get("status", {}).get("status_matching")

                if matching_status == "success":
                    return "SUCCESS", data
                else:
                    return "NOT_FOUND", None

            if response.status_code == 404:
                return "NOT_FOUND", None

            if response.status_code == 503:
                return "UNRESPONSIVE", None

            return "ERROR", None

        except Exception as e:
            print("RC API ERROR:", e)
            return "ERROR", None

    def normalize_chassis(self, ch):
        if not ch:
            return None
        return re.sub(r'[^A-Z0-9]', '', str(ch).upper())

    def normalize_name(self, name):
        return self.normalize_text(name)
    
    # -------------------------------------------------
    # 🔹 DECISION ENGINE
    # -------------------------------------------------
    def analyze(self, extracted_data, chassis_number, customer_name, vehicle_no):

        if not extracted_data.get("doc_chassis"):
            return "Ineligible", "MISSING DOCUMENT"

        doc_chassis = self.normalize_chassis(extracted_data.get("doc_chassis"))
        record_chassis = self.normalize_chassis(chassis_number)

        doc_name = self.normalize_name(extracted_data.get("doc_name"))
        record_name = self.normalize_name(customer_name)

        is_permanent = extracted_data.get("reg_type") == "Permanent"

        # -------------------------------------------------
        # STEP 1 — TEMPORARY REGISTRATION → OLD FLOW
        # -------------------------------------------------
        if not is_permanent:
            chassis_match = doc_chassis == record_chassis
            name_match = self.check_name_match(record_name, doc_name)

            if chassis_match and name_match:
                return "Hold", "TEMP REGISTRATION"

            if not chassis_match:
                return "Hold", "CHASSIS MISMATCH"

            if chassis_match and not name_match:
                return "Hold", "NAME MISMATCH"

            return "Hold", "UNKNOWN ERROR"
    
        # -------------------------------------------------
        # STEP 2 — PERMANENT REGISTRATION → CALL API
        # -------------------------------------------------
        api_status, api_response = self.call_rc_api(vehicle_no)
        print(f"\n[Extracted] RC API STATUS → {api_status}")
        print(f"[Extracted] RC NUMBER → {vehicle_no}")

        # -------------------------------------------------
        # CASE 2 — API SAYS REG NUMBER INVALID
        # -------------------------------------------------
        if api_status == "NOT_FOUND":
            return "Hold", "IMPROPER REGISTRATION DOCUMENT"

        # -------------------------------------------------
        # CASE 3 — API UNRESPONSIVE → FALLBACK TO OLD FLOW
        # -------------------------------------------------
        if api_status in ["UNRESPONSIVE", "ERROR"]:
            chassis_match = doc_chassis == record_chassis
            name_match = self.check_name_match(record_name, doc_name)

            if chassis_match and name_match:
                return "Approved", "None"

            if not chassis_match:
                return "Hold", "CHASSIS MISMATCH"

            if chassis_match and not name_match:
                return "Hold", "NAME MISMATCH"

            return "Hold", "UNKNOWN ERROR"

        # -------------------------------------------------
        # CASE 1 — API SUCCESS
        # -------------------------------------------------
        try:
            api_source = api_response.get("output", {}).get("source", {})

            api_chassis = self.normalize_chassis(
                api_source.get("vehicle_properties", {}).get("chassis_number")
            )

            api_name = self.normalize_name(
                api_source.get("owner_details", {}).get("owner_name")
            )

            print("[Extracted] API CHASSIS →", api_chassis)
            print("[Extracted] API OWNER NAME →", api_name)

        except Exception:
            api_chassis = None
            api_name = None

        print("[Extracted] RECORD CHASSIS →", record_chassis)
        print("[Extracted] DOCUMENT CHASSIS →", doc_chassis)
        print("[Extracted] RECORD NAME →", record_name)
        print("[Extracted] DOCUMENT NAME →", doc_name)

        # -------------------------------------------------
        # COMPARISON MATRIX
        # -------------------------------------------------
        rec_ext_match = (doc_chassis == record_chassis) and \
                        self.check_name_match(record_name, doc_name)

        rec_api_match = False
        ext_api_match = False
        if api_chassis:
            # record ↔ API comparison
            if api_chassis == record_chassis:

                # if API name exists → check name also
                if api_name:
                    if self.check_name_match(record_name, api_name):
                        rec_api_match = True
                else:
                    # allow chassis-only match
                    rec_api_match = True

            # extracted ↔ API comparison
            if api_chassis == doc_chassis:

                if api_name:
                    if self.check_name_match(doc_name, api_name):
                        ext_api_match = True
                else:
                    ext_api_match = True

        print("[Success] rec_ext_match →", rec_ext_match)
        print("[Success] rec_api_match →", rec_api_match)
        print("[Success] ext_api_match →", ext_api_match)

        # -------------------------------------------------
        # APPROVAL RULE → ANY TWO SOURCES MATCH
        # -------------------------------------------------
        if rec_ext_match or rec_api_match or ext_api_match:
            return "Approved", "None"

        # -------------------------------------------------
        # MISMATCH DECISION
        # -------------------------------------------------
        if doc_chassis != record_chassis:
            return "Hold", "CHASSIS MISMATCH"

        return "Hold", "NAME MISMATCH"

    # -------------------------------------------------
    # 🔹 MAIN PROCESSOR
    # -------------------------------------------------
    def process_rto_pdf(self, pdf_path, record_id, chassis_number, customer_name):

        print("🚗 Processing RTO PDF:", pdf_path)

        raw_text = self.extract_text_from_pdf(pdf_path)
        extracted_data = self.parse_document_data(raw_text)

        status, error = self.analyze(
            extracted_data,
            chassis_number,
            customer_name,
            extracted_data.get("vehicle_no")
        )

        output_data = {
            "record_id": record_id,
            "chassis_number": chassis_number,
            "customer_name": customer_name,
            "extracted_text": raw_text,   # [Success] FULL OCR TEXT ADDED
            "extracted_data": extracted_data,
            "rto_status": status,
            "error_type": error
        }

        os.makedirs("storage/rto_results", exist_ok=True)
        output_path = f"storage/rto_results/{record_id}.json"

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(output_data, f, indent=2)

        os.remove(pdf_path)

        print(f"[Success] RTO JSON saved → {output_path}")

        return output_data