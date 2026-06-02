# services/pdfprocessor.py
# Updated pdfprocessor.py with 5-pass extraction pipeline

import os

import os

os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"
os.environ["KMP_INIT_AT_FORK"] = "FALSE"
os.environ["OMP_WAIT_POLICY"] = "PASSIVE"
os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"
os.environ["FLAGS_use_mkldnn"] = "0"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["MKL_NUM_THREADS"] = "1"
os.environ["FLAGS_cpu_deterministic"] = "1"
os.environ["FLAGS_use_pir_api"] = "0"
os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["CPU_NUM"] = "1"


import re
import json
import time
from datetime import datetime

import paddle
if not hasattr(paddle.base.libpaddle.AnalysisConfig, "set_optimization_level"):
    def _dummy(self, level):
        return None
    paddle.base.libpaddle.AnalysisConfig.set_optimization_level = _dummy
paddle.set_device("cpu")
# paddle.set_num_threads(1)
from paddleocr import PaddleOCR
import requests
from requests.exceptions import ConnectionError, Timeout
import boto3
from dotenv import load_dotenv
import shutil

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '..', '.env'))

# ---------------------------------------------------------------------
# Existing infrastructure imports (UNCHANGED)
# ---------------------------------------------------------------------
# from services.db_service import db
# from services.db_service import db_initial_insert, db_update
# from services.db_service import db_update
from services.mongo_service import connect_to_mongo, close_mongo, update_sales_record
from services.poppler_service import popplermodule
from services.ocr_service import ocr_module
from services.cleanup_service import cleanup_module

# ---------------------------------------------------------------------
# Extraction modules
# ---------------------------------------------------------------------
from services.extraction_service.document_classifier import DocumentClassifier
from services.extraction_service.name_extractor import NameExtractor
from services.extraction_service.json_generator import JSONGenerator

from services.extraction_service.dan_extractor import DanExtractor
from services.extraction_service.tax_invoice_extractor import TaxInvoiceExtractor
from services.extraction_service.cddn_extractor import CDDNExtractor
from services.extraction_service.cedn_extractor import CEDNExtractor
from services.extraction_service.stamp_signature_extractor import StampAndSignatureExtractor
from services.extraction_service.aadhaar_extractor import AadhaarExtractor
from services.extraction_service.pan_extractor import PANExtractor
from services.extraction_service.dl_extractor import DLExtractor
from services.extraction_service.rc_extractor import RCExtractor
from services.extraction_service.relatives_extractor import RelativesExtractor

from services.extraction_service.name_utils import NameUtils
from services.validation_service import ValidationService



class PDF_Processor:
    def __init__(self):
        # ------------------------------------------------------------
        # OCR
        # ------------------------------------------------------------
        self.ocr = PaddleOCR(
                use_angle_cls=False,
                lang="en"
            )


        # ------------------------------------------------------------
        # LLM Configuration
        # ------------------------------------------------------------
        # Choose LLM backend: "lmstudio" or "sagemaker"
        self.llm_backend = "sagemaker"
        self.lm_studio_url = "https://ventilable-pivotally-keely.ngrok-free.dev/v1/chat/completions"
        self.MODEL_NAME = "meta-llama-3-8b-instruct"

        self.sagemaker_endpoint = os.getenv("sagemaker_endpoint")
        self.sagemaker_client = boto3.client("sagemaker-runtime")

        # ------------------------------------------------------------
        # Old Postgres Database
        # ------------------------------------------------------------
        # self.conn = None
        # self.cursor = None

        # ------------------------------------------------------------
        # Utilities & Extractors
        # ------------------------------------------------------------
        self.document_classifier = DocumentClassifier(self)
        self.name_extractor = NameExtractor(self)
        self.name_utils = NameUtils()

        self.dan_extractor = DanExtractor(self)
        self.tax_invoice_extractor = TaxInvoiceExtractor(self)
        self.cddn_extractor = CDDNExtractor(self)
        self.cedn_extractor = CEDNExtractor(self)
        self.stamp_signature_extractor = StampAndSignatureExtractor(self)

        self.aadhaar_extractor = AadhaarExtractor(self)
        self.pan_extractor = PANExtractor(self)
        self.dl_extractor = DLExtractor(self)
        self.rc_extractor = RCExtractor(self)

        self.relatives_extractor = RelativesExtractor(self)
        self.json_generator = JSONGenerator()

    # -----------------------------------------------------------------
    # Old Postgres DB helpers
    # -----------------------------------------------------------------
    # def connect_to_db(self):
    #     self.conn, self.cursor = db.connect_to_db()

    # def close_db_connection(self):
    #     if self.cursor:
    #         self.cursor.close()
    #     if self.conn:
    #         self.conn.close()

    # -----------------------------------------------------------------
    # OCR helpers
    # -----------------------------------------------------------------
    def pdf_to_images(self, pdf_path, output_folder):
        return popplermodule.pdf_to_images_function(
            pdf_path,
            output_folder,
            poppler_path=r"C:\poppler-24.08.0\Library\bin",
            dpi=300,
            image_format="png"
        )

    def extract_text_from_image(self, image_path, output_file):
        return ocr_module.extract_text_from_image(self.ocr, image_path, output_file)

    def cleanup_files(self, files, folders):
        cleanup_module.cleanup_files(files, folders)

    # -----------------------------------------------------------------
    # LLM helpers
    # -----------------------------------------------------------------
    def extract_json(self, text):
        try:
            return json.loads(text)
        except:
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    return json.loads(match.group(0))
                except:
                    pass
        return {}

    def build_llm_safe_text(self, pages, max_chars=12000):
        text = "\n".join(p["raw_ocr_text"] for p in pages if p.get("raw_ocr_text"))
        return text[:max_chars]

    def _make_llm_call(self, prompt, pagefile, retries=3):
        """
        Route LLM calls based on configured backend.
        """
        if self.llm_backend == "lmstudio":
            return self._make_llm_call_lmstudio(prompt, pagefile, retries)
        elif self.llm_backend == "sagemaker":
            return self._make_llm_call_sagemaker(prompt, pagefile, retries)
        else:
            print("❌ Invalid LLM backend configured")
            return {}


    def _make_llm_call_lmstudio(self, prompt, pagefile, retries=3):
        """Make call to LMStudio local endpoint using ngrok."""

        for attempt in range(retries):
            try:
                payload = {
                    "model": self.MODEL_NAME,
                    "messages": [
                        {"role": "user", "content": prompt}
                    ],
                    "max_tokens": 800,
                    "temperature": 0,
                    "top_p": 1
                }

                headers = {"Content-Type": "application/json"}

                response = requests.post(
                    self.lm_studio_url,
                    headers=headers,
                    json=payload,
                    timeout=60
                )

                if response.status_code == 200:
                    result = response.json()
                    reply = result["choices"][0]["message"]["content"]
                    return self.extract_json(reply)

                else:
                    print(f"LMStudio error {response.status_code}: {response.text}")

            except (ConnectionError, Timeout) as e:
                print(f"LMStudio connection failed ({attempt + 1}/{retries}): {e}")
                time.sleep(5)

            except Exception as e:
                print(f"Unexpected LMStudio error: {e}")
                break

        print(f"⚠️ Skipping {pagefile} after LMStudio failures")
        return {}
    

    def _make_llm_call_sagemaker(self, prompt, pagefile, retries=3):
        """Make call to AWS SageMaker endpoint for Llama model with proper chat formatting."""
        
        print(f"\n{'='*60}")
        print(f"Making LLM call for: {pagefile}")
        print(f"{'='*60}")
        
        for attempt in range(retries):
            try:
                print(f"Attempt {attempt + 1}/{retries}")
                
                # Format prompt as a proper chat conversation for Llama
                formatted_prompt = f"""<|begin_of_text|><|start_header_id|>system<|end_header_id|>

You are a helpful AI assistant that extracts structured data from documents. You MUST respond with valid JSON only, no other text.<|eot_id|><|start_header_id|>user<|end_header_id|>

{prompt}<|eot_id|><|start_header_id|>assistant<|end_header_id|>

"""
                
                # Prepare the payload for SageMaker
                payload = {
                    "inputs": formatted_prompt,
                    "parameters": {
                        "max_new_tokens": 800,
                        "temperature": 0.1,
                        "top_p": 0.9,
                        "do_sample": True,
                        "return_full_text": False,
                        "stop": ["<|eot_id|>", "<|end_of_text|>"]
                    }
                }
                
                print(f"Payload prepared (formatted prompt length: {len(formatted_prompt)} chars)")
                
                # Convert payload to JSON string
                payload_json = json.dumps(payload)
                
                print(f"Invoking SageMaker endpoint: {self.sagemaker_endpoint}")
                
                # Invoke the SageMaker endpoint
                response = self.sagemaker_client.invoke_endpoint(
                    EndpointName=self.sagemaker_endpoint,
                    ContentType='application/json',
                    Body=payload_json
                )
                
                print("SageMaker endpoint responded successfully")
                
                # Parse the response
                response_body = response['Body'].read().decode()
                print(f"Raw response (first 500 chars): {response_body[:500]}")
                
                result = json.loads(response_body)
                print(f"Response type: {type(result)}")
                
                # Extract the generated text
                reply = None
                
                if isinstance(result, list) and len(result) > 0:
                    if isinstance(result[0], dict) and "generated_text" in result[0]:
                        reply = result[0]["generated_text"]
                elif isinstance(result, dict):
                    if "generated_text" in result:
                        reply = result["generated_text"]
                    elif "predictions" in result:
                        reply = result["predictions"]
                    elif "output" in result:
                        reply = result["output"]
                    elif len(result) == 1:
                        reply = list(result.values())[0]
                elif isinstance(result, str):
                    reply = result
                
                if reply is None:
                    print(f"ERROR: Could not extract reply from response structure")
                    raise ValueError("Unable to extract text from SageMaker response")
                
                print(f"Reply extracted (length: {len(str(reply))} chars)")
                
                # Clean up the reply
                reply_str = str(reply).strip()
                reply_str = re.sub(r'<\|.*?\|>', '', reply_str)
                
                if formatted_prompt in reply_str:
                    reply_str = reply_str.replace(formatted_prompt, '').strip()
                
                # Extract JSON
                extracted_json = self.extract_json(reply_str)
                
                if extracted_json:
                    print(f"Successfully extracted JSON with keys: {extracted_json.keys()}")
                    print(f"{'='*60}\n")
                    return extracted_json
                else:
                    print("WARNING: No JSON could be extracted from reply")
                    return {}
                        
            except Exception as e:
                print(f"ERROR in attempt {attempt + 1}: {type(e).__name__}: {str(e)}")
                
                if attempt < retries - 1:
                    print(f"Retrying in 5 seconds...")
                    time.sleep(5)
                else:
                    print(f"All retries exhausted. Skipping {pagefile}")
                    return {}
        
        return {}



    def standardize_date(self, date_str):
        if not date_str:
            return date_str

        date_str = str(date_str).strip()

        patterns = [
            "%d/%m/%Y",
            "%d-%m-%Y",
            "%d.%m.%Y",
            "%d/%m/%y",
            "%d-%m-%y",
            "%d.%m.%y",
            "%Y-%m-%d",
            "%Y/%m/%d"
        ]

        for fmt in patterns:
            try:
                dt = datetime.strptime(date_str, fmt)
                return dt.strftime("%d-%m-%Y")
            except:
                continue

        return date_str  # fallback if unknown
    


    def normalize_dates_in_dict(self, data_dict, keys):
        if not data_dict:
            return data_dict

        for k in keys:
            if k in data_dict and data_dict[k]:
                data_dict[k] = self.standardize_date(data_dict[k])

        return data_dict



    # -----------------------------------------------------------------
    # MAIN PIPELINE (5 PASSES)
    # -----------------------------------------------------------------
    def process_pdf_to_database(self, 
                                pdf_path, 
                                chassis_number,
                                record_id
                                # document_id
                                ):
        print("\n" + "=" * 80)
        print(f"STARTING PDF PROCESSING PIPELINE: {pdf_path}")
        print("=" * 80)

        pdf_name = os.path.splitext(os.path.basename(pdf_path))[0]

        try:
            # --------------------------------------------------------
            # STEP 1: PDF → Images → OCR
            # --------------------------------------------------------
            # images = self.pdf_to_images(pdf_path, img_folder)
            # for img in images:
            #     self.extract_text_from_image(img, text_file)

            max_attempts = 2
            attempt = 1
            validation_passed = False
            final_json = None

            while attempt <= max_attempts:

                print(f"\n=== EXTRACTION ATTEMPT {attempt} ===")

                img_folder = f"{pdf_name}_images_attempt_{attempt}"
                text_file = f"{pdf_name}_extracted_attempt_{attempt}.txt"

                images = self.pdf_to_images(pdf_path, img_folder)

                paddle_ocr_per_page = {}

                for img in images:
                    ocr_result = self.extract_text_from_image(img, text_file)
                    paddle_ocr_per_page[os.path.basename(img)] = ocr_result or []


                # --------------------------------------------------------
                # STEP 2: Initial DB Insert - This is not required, as an entry is created by Node during the upload
                # --------------------------------------------------------
                # if not db_initial_insert.insert_initial_record(self.conn, self.cursor, pdf_name):
                #     return False

                # --------------------------------------------------------
                # STEP 3: Parse OCR pages
                # --------------------------------------------------------
                with open(text_file, "r", encoding="utf-8") as f:
                    raw_text = f.read()

                page_blocks = re.split(r"={70,}\nText extracted from: (.*?)\n", raw_text)
                page_data_list = []

                # --------------------------------------------------------
                # PASS 1: DOCUMENT CLASSIFICATION
                # --------------------------------------------------------
                print("\n[PASS 1] Document classification")
                for i in range(1, len(page_blocks), 2):
                    page_file = page_blocks[i]
                    page_text = page_blocks[i + 1]

                    # rec_texts = []
                    # match = re.search(r"'rec_texts': \[(.*?)\]", page_text, re.DOTALL)
                    # if match:
                    #     for item in re.split(r"',\s*'", match.group(1)):
                    #         item = item.strip().strip("'").strip('"')
                    #         if item:
                    #             rec_texts.append(item)

                    # text_only = "\n".join(rec_texts)

                    rec_texts = []
                    for line in page_text.splitlines():
                        line = line.strip()
                        # Match lines ending with (confidence: X.XX)
                        conf_match = re.match(r"^(.*?)\s*\(confidence:\s*[\d.]+\)\s*$", line)
                        if conf_match:
                            text = conf_match.group(1).strip()
                            if text:
                                rec_texts.append(text)

                    text_only = "\n".join(rec_texts)

                    doc_type = self.document_classifier.identify_document_type(page_file, text_only)

                    page_data_list.append({
                        "page_key": os.path.basename(page_file),
                        "page_file": page_file,
                        "raw_ocr_text": text_only,
                        "cleaned_ocr_text": text_only,

                        # ✅ RAW PaddleOCR output (unchanged format)
                        "paddle_ocr_raw": paddle_ocr_per_page.get(os.path.basename(page_file), []),


                        "document_type": doc_type.get("document_type"),
                        "sub_type": doc_type.get("sub_type"),
                        "confidence": doc_type.get("confidence"),
                        "indicators": doc_type.get("indicators", [])
                    })



                # print(page_data_list)
                # --------------------------------------------------------
                # PASS 2: VEHICLE DOCUMENTS → PRIMARY CUSTOMER
                # --------------------------------------------------------
                print("\n[PASS 2] Vehicle documents & primary customer")

                dan = self.dan_extractor.extract(page_data_list)
                dan = self.normalize_dates_in_dict(dan, ["delivery_date"])

                tax_invoice = self.tax_invoice_extractor.extract(page_data_list)
                tax_invoice = self.normalize_dates_in_dict(tax_invoice, ["invoice_date"])

                cddn = self.cddn_extractor.extract(page_data_list)

                # -----------------------------
                # VIN / CHASSIS NORMALIZATION
                # -----------------------------
                vin = (
                    dan.get("vin_number")
                    or tax_invoice.get("vin_number_tax_invoice")
                    or tax_invoice.get("chassis_number_tax_invoice")
                )

                chassis = (
                    dan.get("chassis_number")
                    or tax_invoice.get("chassis_number_tax_invoice")
                    or dan.get("vin_number")
                )

                # Write back normalized values
                if vin:
                    dan["vin_number_dan"] = vin
                    tax_invoice["vin_number_tax_invoice"] = vin
                    cddn["vin_cddn"]=vin

                if chassis:
                    dan["chassis_number_dan"] = chassis
                    tax_invoice["chassis_number_tax_invoice"] = chassis
                    cddn["chassis_number_cddn"]=chassis

                # -----------------------------
                # PRIMARY CUSTOMER NAME LOGIC
                # -----------------------------
                dan_name = dan.get("customer_name_dan")
                invoice_name = tax_invoice.get("customer_name_tax_invoice")

                primary_customer = None

                if dan_name and invoice_name:
                    if self.name_utils.is_name_match(dan_name, invoice_name):
                        # prefer invoice format (usually cleaner)
                        primary_customer = self.name_utils.normalize_name_for_comparison(invoice_name)
                    else:
                        # fallback preference
                        primary_customer = self.name_utils.normalize_name_for_comparison(dan_name)

                else:
                    primary_customer = self.name_utils.normalize_name_for_comparison(
                        dan_name or invoice_name
                    )

                print(f"Primary customer resolved as: {primary_customer}")

                # --------------------------------------------------------
                # PASS 2.5: STAMP & SIGNATURE DETECTION
                # --------------------------------------------------------
                print("\n[PASS 2.5] Stamp & Signature detection")




                stamp_signature_results = self.stamp_signature_extractor.extract(
                    page_data_list=page_data_list,
                    image_folder=img_folder
                )

                doc_type_to_json_key = {
                    "delivery_acknowledgement_note": "dan",
                    "sales_tax_invoice": "tax_invoice",
                    "customer_discount_declaration_note": "cddn"
                }

                for r in stamp_signature_results:
                    doc_key = doc_type_to_json_key.get(r["document_type"])

                    if not doc_key:
                        continue

                    target = None
                    if doc_key == "dan":
                        target = dan
                    elif doc_key == "tax_invoice":
                        target = tax_invoice
                    elif doc_key == "cddn":
                        target = cddn

                    if not target:
                        continue

                    target["customer_signature_present"] = (
                        target.get("customer_signature_present", False)
                        or r["customer_signature"]
                    )

                    target["dealer_stamp_present"] = (
                        target.get("dealer_stamp_present", False)
                        or r["dealer_stamp"]
                    )




                print("[PASS 2.5] Stamp & Signature Results:")
                for r in stamp_signature_results:
                    print(r)



                # --------------------------------------------------------
                # PASS 3: PRIMARY CUSTOMER IDENTITY
                # --------------------------------------------------------
                print("\n[PASS 3] Primary customer identity")
                aadhaar = self.aadhaar_extractor.extract(page_data_list)
                aadhaar = self.normalize_dates_in_dict(aadhaar, ["dob_aadhaar"])

                pan = self.pan_extractor.extract(page_data_list)
                pan = self.normalize_dates_in_dict(pan, ["dob_pan"])

                dl = self.dl_extractor.extract(page_data_list)
                dl = self.normalize_dates_in_dict(dl, ["dob_dl"])

                def valid_identity(name):
                    return self.name_utils.is_name_match(name, primary_customer)

                # Aadhaar (strict)
                if aadhaar.get("name_on_aadhaar") and not self.name_utils.is_name_match(
                    aadhaar["name_on_aadhaar"], primary_customer, threshold=0.7
                ):
                    aadhaar = {}

                # PAN (lenient)
                if pan.get("name_on_pan") and not self.name_utils.is_name_match(
                    pan["name_on_pan"], primary_customer, threshold=0.6
                ):
                    pan["name_mismatch_flag"] = True   # don't discard

                # DL (strict)
                if dl.get("name_on_dl") and not self.name_utils.is_name_match(
                    dl["name_on_dl"], primary_customer, threshold=0.7
                ):
                    dl = {}


                # # --------------------------------------------------------
                # # PASS 4: RC & CEDN → SECONDARY CUSTOMER
                # # --------------------------------------------------------
                # print("\n[PASS 4] RC & Exchange")
                # rc = self.rc_extractor.extract(page_data_list)
                # cedn = self.cedn_extractor.extract(page_data_list)

                # secondary_candidates = []

                # if rc.get("registered_owner"):
                #     secondary_candidates.append(rc["registered_owner"])

                # if cedn.get("old_car_owner_name"):
                #     secondary_candidates.append(cedn["old_car_owner_name"])

                # relative_name = None
                # for name in secondary_candidates:
                #     if name and not self.name_utils.is_name_match(name, primary_customer):
                #         relative_name = name
                #         break
                
                # print("\nSecondary Candidates:", secondary_candidates)
                # print("\nRelatives:", relative_name)
                # # --------------------------------------------------------
                # # PASS 5: RELATIVE IDENTITY
                # # --------------------------------------------------------
                # print("\n[PASS 5] Relative extraction")
                # relatives = {}
                # if relative_name:
                #     relatives = self.relatives_extractor.extract(
                #         page_data_list,
                #         secondary_name=relative_name,
                #         primary_name=primary_customer
                #     )

                # --------------------------------------------------------
                # PASS 4: RC & CEDN → SECONDARY CUSTOMER
                # --------------------------------------------------------
                print("\n[PASS 4] RC & Exchange")
                rc = self.rc_extractor.extract(page_data_list)
                rc = self.normalize_dates_in_dict(rc, ["registration_date"])

                cedn = self.cedn_extractor.extract(page_data_list)

                secondary_customer = None
                secondary_sources = []

                if rc.get("registered_owner"):
                    secondary_sources.append(rc["registered_owner"])

                if cedn.get("old_car_owner_name"):
                    secondary_sources.append(cedn["old_car_owner_name"])

                for name in secondary_sources:
                    if name:
                        secondary_customer = name
                        break

                secondary_is_primary = False
                if secondary_customer and primary_customer:
                    secondary_is_primary = self.name_utils.is_name_match(
                        secondary_customer, primary_customer
                    )

                print("\nSecondary Customer:", secondary_customer)
                print("Secondary is Primary:", secondary_is_primary)

                # --------------------------------------------------------
                # SUPPORTS OFFERED (CONSOLIDATION)
                # --------------------------------------------------------
                print("\n[SUPPORTS] Consolidating supports offered")

                supports_offered = {
                    "retail_support_offered": int(cddn.get("retail_support_amount", 0)) if cddn else 0,
                    "loyalty_support_offered": int(cddn.get("loyalty_support_amount", 0)) if cddn else 0,
                    "corporate_support_offered": int(cddn.get("corporate_support_amount", 0)) if cddn else 0,
                    "exchange_support_offered": int(cedn.get("exchange_bonus_amount", 0)) if cedn else 0
                }

                print("[SUPPORTS] Final supports_offered JSON:")
                print(json.dumps(supports_offered, indent=2))


                # --------------------------------------------------------
                # PASS 5: RELATIONSHIP (PRIMARY ↔ SECONDARY)
                # --------------------------------------------------------
                print("\n[PASS 5] Relationship extraction")

                relatives = {}

                if secondary_customer and not secondary_is_primary:
                    relatives = self.relatives_extractor.extract(
                        page_data_list=page_data_list,
                        primary_name=primary_customer,
                        secondary_name=secondary_customer
                    )


                # --------------------------------------------------------
                # FINAL JSON + DB UPDATE
                # --------------------------------------------------------
                final_json = self.json_generator.generate_document_centric_json(
                    # document_id=document_id,
                    record_id=record_id,
                    chassis_number=chassis_number,
                    filename=pdf_name,
                    customer_name=primary_customer,
                    dan=dan,
                    tax_invoice=tax_invoice,
                    cddn=cddn,
                    aadhaar_col=aadhaar,
                    pan_col=pan,
                    dl_col=dl,
                    rc_col=rc,
                    cedn_col=cedn,
                    relative_col=relatives,
                    supports_offered=supports_offered
                )

                print("\n[DEBUG] Final JSON keys:", final_json.keys())
                print("[DEBUG] Final customer_name:", final_json.get("customer_name"))
                print("\n[DEBUG]:\n", final_json)

                validation_passed = ValidationService.validate_all(final_json)

                if validation_passed:
                    # final_json["processing_pile"] = "automatic"
                    break
                
                self.cleanup_files([text_file], [img_folder])
                attempt += 1
                time.sleep(2)

            # db_update.update_customer_record(self.conn, self.cursor, final_json)

            connect_to_mongo()

            if validation_passed:
                update_sales_record(record_id, final_json, "automatic")
            else:
                update_sales_record(record_id, {}, "manual")


            close_mongo()



            self.cleanup_files([text_file], [img_folder])
            return True

        except Exception as e:
            print("PIPELINE ERROR:", e)

            try:
                if 'text_file' in locals() and os.path.exists(text_file):
                    os.remove(text_file)
                if 'img_folder' in locals() and os.path.exists(img_folder):
                    shutil.rmtree(img_folder)
            except Exception as cleanup_error:
                print("Cleanup error:", cleanup_error)

            return False



if __name__ == "__main__":
    processor = PDF_Processor()
    # processor.connect_to_db()
    processor.process_pdf_to_database(
        os.path.join(os.path.dirname(__file__), "downloads", "TMBBMKNPXNA301407.pdf")
    )
    # processor.close_db_connection()
