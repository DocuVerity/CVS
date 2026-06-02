import os
import json
import time

from services.extraction_service.document_classifier import DocumentClassifier
from services.extraction_service.dan_extractor import DanExtractor
from services.extraction_service.tax_invoice_extractor import TaxInvoiceExtractor
from services.extraction_service.cddn_extractor import CDDNExtractor
from services.extraction_service.cedn_extractor import CEDNExtractor
from services.extraction_service.aadhaar_extractor import AadhaarExtractor
from services.extraction_service.pan_extractor import PANExtractor
from services.extraction_service.dl_extractor import DLExtractor
from services.extraction_service.rc_extractor import RCExtractor
from services.extraction_service.relatives_extractor import RelativesExtractor
from services.extraction_service.gstin_extractor import GSTINExtractor
from services.extraction_service.udyam_extractor import UdyamExtractor
from services.extraction_service.json_generator import JSONGenerator
from services.extraction_service.name_utils import NameUtils

from services.validation_service import ValidationService
from services.infrastructure.mongo_service import (
    connect_to_mongo,
    close_mongo,
    update_sales_record
)
from services.infrastructure.llm_client import LLMClient
from services.pipelines.shared_utils import normalize_dates_in_dict


# ============================================================
# LLM Wrapper
# ============================================================

class ProcessorWrapper:
    def __init__(self):
        self.llm_client = LLMClient()
        self.name_utils = NameUtils()

    def _make_llm_call(self, prompt, pagefile):
        print("\n[LLM CALL]")
        # print("Page:", pagefile)
        # print("Prompt Preview:", prompt[:300])
        result = self.llm_client.make_call(prompt, pagefile)
        # print("[LLM RESPONSE]", result)
        return result

    def build_llm_safe_text(self, pages):
        return self.llm_client.build_llm_safe_text(pages)


# ============================================================
# Phase 2 Pipeline
# ============================================================

class Phase2LLMPipeline:

    def __init__(self):
        self.processor = ProcessorWrapper()

        self.document_classifier = DocumentClassifier(self.processor)
        self.dan_extractor = DanExtractor(self.processor)
        self.tax_invoice_extractor = TaxInvoiceExtractor(self.processor)
        self.cddn_extractor = CDDNExtractor(self.processor)
        self.cedn_extractor = CEDNExtractor(self.processor)
        self.aadhaar_extractor = AadhaarExtractor(self.processor)
        self.pan_extractor = PANExtractor(self.processor)
        self.dl_extractor = DLExtractor(self.processor)
        self.rc_extractor = RCExtractor(self.processor)
        self.relatives_extractor = RelativesExtractor(self.processor)
        self.gstin_extractor = GSTINExtractor(self.processor)
        self.udyam_extractor = UdyamExtractor(self.processor)

        self.json_generator = JSONGenerator()
        self.name_utils = NameUtils()

    # def normalize_extractor_output(self, data):
    #     if isinstance(data, list):
    #         return data[0] if data else {}
    #     if isinstance(data, dict):
    #         return data
    #     return {}

    def filter_primary_identity(self, identity_json, primary_name, name_field, provided_key):
        rows = identity_json.get("data", [])

        filtered = []

        for row in rows:
            doc_name = row.get(name_field)

            if doc_name and self.name_utils.is_name_match(doc_name, primary_name):
                filtered.append(row)

        identity_json["data"] = filtered
        identity_json[provided_key] = len(filtered) > 0

        return identity_json
    
    def flatten_identity(self, identity_json, provided_key):
        rows = identity_json.get("data", [])

        if not rows:
            return {provided_key: False}

        row = rows[0]   # take first primary match

        flat = dict(row)
        flat[provided_key] = True

        return flat


    # ========================================================
    # MAIN ENTRY
    # ========================================================

    def process_all(self):

        print("\n==============================")
        print("PHASE 2 STARTED")
        print("==============================\n")

        files = os.listdir("storage/ocr_text")

        if not files:
            print("No OCR files found.")
            return

        for file in files:

            file_path = os.path.join("storage/ocr_text", file)

            print("\n------------------------------------------------")
            print("Processing:", file)
            print("------------------------------------------------")

            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)

                page_data_list = data["page_data_list"]
                record_id = data["record_id"]
                chassis_number = data["chassis_number"]
                filename = data["filename"]
                visual_dan = data.get("dan", {})
                visual_invoice = data.get("tax_invoice", {})
                visual_cddn = data.get("cddn", {})
                visual_cedn = data.get("cedn", {})

                # ====================================================
                # PASS 1 - CLASSIFICATION
                # ====================================================
                print("\n[PASS 1] Document Classification")

                for page in page_data_list:
                    result = self.document_classifier.identify_document_type(
                        page["page_file"],
                        page["raw_ocr_text"]
                    )

                    page["document_type"] = result.get("document_type")
                    page["confidence"] = result.get("confidence")
                    page["indicators"] = result.get("indicators")

                    print(f"Page {page['page_file']} → {page['document_type']}, {page['indicators']}")
                # ====================================================
                # PASS 2 - VEHICLE DOCUMENTS
                # ====================================================
                print("\n[PASS 2] Vehicle Extraction")

                # dan = self.normalize_extractor_output(self.dan_extractor.extract(page_data_list))
                # dan = normalize_dates_in_dict(dan, ["delivery_date"])

                # tax_invoice = self.normalize_extractor_output(self.tax_invoice_extractor.extract(page_data_list))
                # tax_invoice = normalize_dates_in_dict(tax_invoice, ["invoice_date"])

                # cddn = self.normalize_extractor_output(self.cddn_extractor.extract(page_data_list))
                # cedn = self.normalize_extractor_output(self.cedn_extractor.extract(page_data_list))

                dan = self.dan_extractor.extract(page_data_list)
                dan = normalize_dates_in_dict(dan, ["delivery_date"])

                tax_invoice = self.tax_invoice_extractor.extract(page_data_list)
                tax_invoice = normalize_dates_in_dict(tax_invoice, ["invoice_date"])

                cddn = self.cddn_extractor.extract(page_data_list)
                cedn = self.cedn_extractor.extract(page_data_list)

                print("DAN:", dan)
                print("Invoice:", tax_invoice)

                # ====================================================
                # PRIMARY CUSTOMER RESOLUTION
                # ====================================================
                dan_name_raw = dan.get("customer_name_dan")
                invoice_name_raw = tax_invoice.get("customer_name_tax_invoice")
                
                # ✅ Normalize names BEFORE comparison
                dan_name = self.name_utils.normalize_name_for_comparison(dan_name_raw)
                invoice_name = self.name_utils.normalize_name_for_comparison(invoice_name_raw)
                
                primary_customer = None

                if dan_name and invoice_name:
                    if self.name_utils.is_name_match(dan_name, invoice_name):
                        primary_customer = invoice_name
                    else:
                        primary_customer = invoice_name
                else:
                    primary_customer = invoice_name or dan_name

                print("Primary Customer:", primary_customer)

                # ====================================================
                # PASS 2.5 - VISUAL COMPLIANCE MERGE
                # ====================================================
                print("\n[PASS 2.5] Visual Compliance Merge")

                def merge_visual_flags(doc_obj, visual_obj, stamp_key, sign_key, presence_key):

                    if not isinstance(doc_obj, dict) or not doc_obj:
                        if visual_obj.get(presence_key):
                            doc_obj = {}   # create minimal doc object
                        else:
                            return doc_obj   # document truly not present

                    doc_obj["dealer_stamp_present"] = visual_obj.get(stamp_key, False)
                    doc_obj["customer_signature_present"] = visual_obj.get(sign_key, False)

                    return doc_obj

                dan = merge_visual_flags(dan, visual_dan, "dan_stamp", "dan_sign", "dan_present")
                tax_invoice = merge_visual_flags(tax_invoice, visual_invoice, "tax_invoice_stamp", "tax_invoice_sign", "tax_invoice_present")
                cddn = merge_visual_flags(cddn, visual_cddn, "cddn_stamp", "cddn_sign", "cddn_present")
                cedn = merge_visual_flags(cedn, visual_cedn, "cedn_stamp", "cedn_sign", "cedn_present")

                print("Visual DAN:", visual_dan)
                print("Visual Invoice:", visual_invoice)
                print("Visual CDDN:", visual_cddn)
                print("Visual CEDN:", visual_cedn)

                # ====================================================
                # PASS 3 - IDENTITY DOCUMENTS
                # ====================================================
                print("\n[PASS 3] Identity Extraction")

                # aadhaar = self.normalize_extractor_output(self.aadhaar_extractor.extract(page_data_list))
                # aadhaar = normalize_dates_in_dict(aadhaar, ["dob_aadhaar"])

                # pan = self.normalize_extractor_output(self.pan_extractor.extract(page_data_list))
                # pan = normalize_dates_in_dict(pan, ["dob_pan"])

                # dl = self.normalize_extractor_output(self.dl_extractor.extract(page_data_list))
                # dl = normalize_dates_in_dict(dl, ["dob_dl"])

                # rc = self.normalize_extractor_output(self.rc_extractor.extract(page_data_list))
                # rc = normalize_dates_in_dict(rc, ["registration_date"])

                aadhaar = self.aadhaar_extractor.extract(page_data_list)
                for row in aadhaar.get("data", []):
                    normalize_dates_in_dict(row, ["dob_aadhaar"])
                aadhaar = self.filter_primary_identity(
                    aadhaar,
                    primary_customer,
                    "name_on_aadhaar",
                    "aadhaar_provided"
                )
                aadhaar = self.flatten_identity(aadhaar, "aadhaar_provided")

                pan = self.pan_extractor.extract(page_data_list)
                for row in pan.get("data", []):
                    normalize_dates_in_dict(row, ["dob_pan"])
                pan = self.filter_primary_identity(
                    pan,
                    primary_customer,
                    "name_on_pan",
                    "pan_provided"
                )
                pan = self.flatten_identity(pan, "pan_provided")

                dl = self.dl_extractor.extract(page_data_list)
                for row in dl.get("data", []):
                    normalize_dates_in_dict(row, ["dob_dl"])
                dl = self.filter_primary_identity(
                    dl,
                    primary_customer,
                    "name_on_dl",
                    "dl_provided"
                )
                dl = self.flatten_identity(dl, "dl_provided")

                rc = self.rc_extractor.extract(page_data_list)
                rc = normalize_dates_in_dict(rc, ["registration_date"])

                print("Aadhaar:", aadhaar)
                print("PAN:", pan)
                print("DL:", dl)
                print("RC:", rc)

                # ====================================================
                # PASS 3.5 - BUSINESS DOCUMENTS
                # ====================================================
                print("\n[PASS 3.5] Business Documents Extraction")

                gstin = self.gstin_extractor.extract(page_data_list)
                udyam = self.udyam_extractor.extract(page_data_list)

                print("GSTIN:", gstin)
                print("UDYAM:", udyam)

                # ====================================================
                # PASS 4 - SECONDARY CUSTOMER
                # ====================================================
                print("\n[PASS 4] Secondary Detection")

                secondary_customer = rc.get("registered_owner") or cedn.get("old_car_owner_name")

                secondary_is_primary = False
                if secondary_customer and primary_customer:
                    secondary_is_primary = self.name_utils.is_name_match(
                        secondary_customer,
                        primary_customer
                    )

                print("Secondary:", secondary_customer)
                print("Is Same:", secondary_is_primary)

                # ====================================================
                # PASS 5 - RELATIONSHIP
                # ====================================================
                print("\n[PASS 5] Relationship")

                relatives = []
                if secondary_customer and not secondary_is_primary:
                    relatives = self.relatives_extractor.extract(
                        page_data_list=page_data_list,
                        primary_name=primary_customer,
                        secondary_name=secondary_customer
                    )

                print("Relatives:", relatives)

                # ====================================================
                # FINAL JSON
                # ====================================================
                print("\n[FINAL JSON BUILD]")

                final_json = self.json_generator.generate_document_centric_json(
                    record_id=record_id,
                    chassis_number=chassis_number,
                    filename=filename,
                    customer_name=primary_customer,
                    dan=dan,
                    tax_invoice=tax_invoice,
                    cddn=cddn,
                    aadhaar_col=aadhaar,
                    pan_col=pan,
                    dl_col=dl,
                    rc_col=rc,
                    cedn_col=cedn,
                    gstin_col=gstin,
                    udyam_col=udyam,
                    relative_col=relatives,
                    supports_offered={}
                )

                print(json.dumps(final_json, indent=2))

                # ====================================================
                # VALIDATION
                # ====================================================
                print("\n[VALIDATION]")
                validation_passed = ValidationService.validate_all(final_json)
                print("Validation Result:", validation_passed)

                # ====================================================
                # DATABASE UPDATE
                # ====================================================
                print("\n[DB UPDATE]")

                connect_to_mongo()

                if validation_passed:
                    update_sales_record(record_id, final_json, "automatic")
                else:
                    update_sales_record(record_id, {}, "manual")

                close_mongo()

                # ====================================================
                # CLEANUP
                # ====================================================
                os.remove(file_path)
                print("Deleted:", file)
                print("Phase 2 Worker - waiting for File")

            except Exception as e:
                print("\n❌ ERROR in file:", file)
                print("Error:", str(e))
                print("File retained for retry.")
                continue


if __name__ == "__main__":
    pipeline = Phase2LLMPipeline()
    pipeline.process_all()
