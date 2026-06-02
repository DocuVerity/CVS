# backend/python-service/services/pipelines/phase1_ocr_pipeline.py

import os
import json
import re
from services.poppler_service import popplermodule
from services.ocr_service import ocr_module
from services.cleanup_service import cleanup_module
from paddleocr import PaddleOCR
import google.generativeai as genai
from PIL import Image


class Phase1OCRPipeline:

    def __init__(self):
        self.ocr = PaddleOCR(use_angle_cls=False, lang="en")
        genai.configure(api_key=os.getenv("GEMINI_API_KEY"))
        self.gemini_model = genai.GenerativeModel("gemini-2.5-flash")
    
    def normalize_document_type(self, dt):
        if not dt:
            return "other"

        dt = dt.lower().strip()
        dt = dt.replace(" ", "_")

        mapping = {
            "invoice": "tax_invoice",
            "sales_invoice": "tax_invoice",
            "sales_tax_invoice": "tax_invoice",
            "taxinvoice": "tax_invoice",
            "tax-invoice": "tax_invoice",

            "delivery_acknowledgement_note": "dan",
            "delivery_note": "dan",
            "acknowledgement_note": "dan",

            "discount_declaration": "cddn",
            "exchange_declaration": "cedn"
        }

        if dt in ["dan", "tax_invoice", "cddn", "cedn", "other"]:
            return dt

        return mapping.get(dt, "other")
    
    def detect_tax_invoice_continuation(self, image_path):
        prompt = """
            You are analyzing a page that MAY be the SECOND PAGE of a split Tax Invoice.

            Your job:

            1. Determine if this page is a CONTINUATION of a Tax Invoice.
            2. If yes, detect:
                - dealer stamp visible → true/false
                - customer signature visible → true/false

            A continuation page usually contains:
            - Terms and Conditions
            - Footer content
            - Stamp and/or signature section

            IMPORTANT RULES:
            - If this looks like a continuation of a Tax Invoice → continuation = true
            - If this is a different document → continuation = false

            Return STRICT JSON ONLY:

            {
                "is_continuation": true,
                "stamp": true,
                "signature": true
            }
        """

        try:
            with Image.open(image_path) as img:
                response = self.gemini_model.generate_content([prompt, img])

            text = response.text.replace("```json", "").replace("```", "").strip()
            return json.loads(text)

        except Exception as e:
            print("Gemini continuation detection failed:", e)
            return {
                "is_continuation": False,
                "stamp": False,
                "signature": False
            }

    def detect_visual_compliance(self, image_path):

        prompt = """
            You are analyzing a scanned vehicle dealership document page.

            Classify the page into EXACTLY ONE document_type from the following ENUM only:

            - dan
            - tax_invoice
            - cddn
            - cedn
            - other

            Rules:
            - Sales Tax Invoice / Invoice / Billing → tax_invoice
            - Delivery Acknowledgement Note → dan
            - Customer Discount Declaration Note → cddn
            - Customer Exchange Declaration Note → cedn
            - If unsure → other

            Also detect:
            - dealer stamp visible → true/false
            - customer signature visible → true/false

            Return STRICT JSON ONLY (no markdown, no explanation):

            {
                "document_type": "dan | tax_invoice | cddn | cedn | other",
                "stamp": true,
                "signature": true
            }
        """

        try:
            with Image.open(image_path) as img:
                response = self.gemini_model.generate_content([prompt, img])

            text = response.text.replace("```json", "").replace("```", "").strip()

            result = json.loads(text)

            # VERY IMPORTANT NORMALIZATION STEP
            result["document_type"] = self.normalize_document_type(
                result.get("document_type")
            )

            return result

        except Exception as e:
            print("Gemini visual detection failed:", e)
            return {
                "document_type": "other",
                "stamp": False,
                "signature": False
            }

    def process_pdf(self, pdf_path, record_id, chassis_number):
        pdf_name = os.path.splitext(os.path.basename(pdf_path))[0]
        base_dir = os.path.dirname(pdf_path)
        img_folder = os.path.join(base_dir, f"{pdf_name}_images")
        text_file = os.path.join(base_dir, f"{pdf_name}_extracted.txt")

        images = popplermodule.pdf_to_images_function(
            pdf_path,
            img_folder,
            dpi=300,
            image_format="png"
        )

        paddle_ocr_per_page = {}

        for img in images:
            ocr_result = ocr_module.extract_text_from_image(self.ocr, img, text_file)
            paddle_ocr_per_page[os.path.basename(img)] = ocr_result or []
        
        print("\n🔎 Running Gemini visual compliance detection...")

        visual_results = []

        for img in images:
            page_name = os.path.basename(img)
            print(f"\n [Visual Compliance] Processing page → {page_name}")
            result = self.detect_visual_compliance(img)
            result["page"] = os.path.basename(img)
            visual_results.append(result)

        print("Visual Results:", visual_results)

        print("\n🔁 Running Pass 2 for Tax Invoice split detection...")

        for i in range(len(visual_results) - 1):

            current = visual_results[i]

            # Only check tax_invoice pages
            if current["document_type"] != "tax_invoice":
                continue

            # If already has both, skip
            if current["stamp"] and current["signature"]:
                continue

            next_page = visual_results[i + 1]
            next_image_path = images[i + 1]

            print(f"\n [Pass2] Checking continuation for {current['page']} → {next_page['page']}")

            continuation_result = self.detect_tax_invoice_continuation(next_image_path)

            if continuation_result.get("is_continuation"):

                print(f"✅ Continuation detected for {current['page']}")

                # Merge stamp/sign from next page
                current["stamp"] = current["stamp"] or continuation_result.get("stamp", False)
                current["signature"] = current["signature"] or continuation_result.get("signature", False)

            else:
                print(f"❌ Not a continuation for {current['page']}")

        with open(text_file, "r", encoding="utf-8") as f:
            raw_text = f.read()

        page_blocks = re.split(r"={70,}\nText extracted from: (.*?)\n", raw_text)
        page_data_list = []

        for i in range(1, len(page_blocks), 2):
            page_file = page_blocks[i]
            page_text = page_blocks[i + 1]

            rec_texts = []
            for line in page_text.splitlines():
                line = line.strip()
                conf_match = re.match(r"^(.*?)\s*\(confidence:\s*[\d.]+\)\s*$", line)
                if conf_match:
                    text = conf_match.group(1).strip()
                    if text:
                        rec_texts.append(text)

            text_only = "\n".join(rec_texts)

            page_data_list.append({
                "page_key": os.path.basename(page_file),
                "page_file": page_file,
                "raw_ocr_text": text_only,
                "cleaned_ocr_text": text_only,
                "paddle_ocr_raw": paddle_ocr_per_page.get(os.path.basename(page_file), [])
            })

        doc_flags = {
            "dan": {"dan_present": False, "dan_stamp": False, "dan_sign": False},
            "tax_invoice": {"tax_invoice_present": False, "tax_invoice_stamp": False, "tax_invoice_sign": False},
            "cddn": {"cddn_present": False, "cddn_stamp": False, "cddn_sign": False},
            "cedn": {"cedn_present": False, "cedn_stamp": False, "cedn_sign": False}
        }

        for vr in visual_results:

            dt = vr["document_type"]
            stamp = vr["stamp"]
            sign = vr["signature"]

            if dt == "dan":
                doc_flags["dan"]["dan_present"] = True
                doc_flags["dan"]["dan_stamp"] |= stamp
                doc_flags["dan"]["dan_sign"] |= sign

            elif dt == "tax_invoice":
                doc_flags["tax_invoice"]["tax_invoice_present"] = True
                doc_flags["tax_invoice"]["tax_invoice_stamp"] |= stamp
                doc_flags["tax_invoice"]["tax_invoice_sign"] |= sign

            elif dt == "cddn":
                doc_flags["cddn"]["cddn_present"] = True
                doc_flags["cddn"]["cddn_stamp"] |= stamp
                doc_flags["cddn"]["cddn_sign"] |= sign

            elif dt == "cedn":
                doc_flags["cedn"]["cedn_present"] = True
                doc_flags["cedn"]["cedn_stamp"] |= stamp
                doc_flags["cedn"]["cedn_sign"] |= sign

        output_data = {
            "record_id": record_id,
            "chassis_number": chassis_number,
            "filename": pdf_name,
            "page_data_list": page_data_list,

            "dan": doc_flags["dan"],
            "tax_invoice": doc_flags["tax_invoice"],
            "cddn": doc_flags["cddn"],
            "cedn": doc_flags["cedn"]
        }

        os.makedirs("storage/ocr_text", exist_ok=True)
        output_path = f"storage/ocr_text/{record_id}.json"

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(output_data, f, indent=2)

        # Cleanup
        cleanup_module.cleanup_files([text_file], [img_folder])
        os.remove(pdf_path)

        print(f"OCR JSON saved → {output_path}")
