import os

# --------------------------------------------------
# 🔥 CRITICAL FLAGS (WINDOWS SAFETY)
# --------------------------------------------------
os.environ["FLAGS_use_mkldnn"] = "0"
os.environ["FLAGS_enable_pir_api"] = "0"

import re
import json
import pandas as pd
import tempfile
import traceback
from pdf2image import convert_from_path
import easyocr
from PIL import Image
from openpyxl import load_workbook
from openpyxl.styles import PatternFill

from sockets.socket_client import connect, emit, emit_with_ack

# --------------------------------------------------
# PATHS
# --------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INPUT_DIR = os.path.join(BASE_DIR, "input")
OUTPUT_DIR = os.path.join(BASE_DIR, "output")

EXCEL_PATH = os.path.join(INPUT_DIR, "rto_input.xlsx")
PDF_DIR = os.path.join(INPUT_DIR, "pdfs")
OUTPUT_FILE = "rto_verification_updated.xlsx"
OUTPUT_PATH = os.path.join(OUTPUT_DIR, OUTPUT_FILE)

# --------------------------------------------------
# OCR INIT
# --------------------------------------------------
print("[INIT] Loading EasyOCR model...")
reader = easyocr.Reader(['en'], gpu=False)
print("[INIT] EasyOCR loaded successfully")

# --------------------------------------------------
# HELPERS
# --------------------------------------------------
def normalize_text(text):
    return re.sub(r"[^\w\s]", " ", str(text)).lower().strip()

def check_name_match(excel_name, doc_name):
    if not excel_name or not doc_name:
        return False
    e = normalize_text(excel_name).split()
    d = normalize_text(doc_name).split()
    ratio = sum(1 for w in d if w in e) / max(len(d), 1)
    return ratio >= 0.5

# --------------------------------------------------
# PDF OCR
# --------------------------------------------------
def extract_text_from_pdf(pdf_path):
    print(f"[OCR] Converting PDF to images: {pdf_path}")
    text_blocks = []

    images = convert_from_path(pdf_path, dpi=300)
    print(f"[OCR] Pages detected: {len(images)}")

    for page_idx, img in enumerate(images, start=1):
        print(f"[OCR] Running OCR on page {page_idx}")

        # Save image to temp file
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp_path = tmp.name
            img.save(tmp_path)
        
        # Process OCR after file is closed
        try:
            # EasyOCR returns list of (bbox, text, confidence)
            result = reader.readtext(tmp_path)
            if result:
                rec_texts = [item[1] for item in result]  # Extract text only
                text_blocks.extend(rec_texts)
                print(f"[OCR] Page {page_idx} → {len(rec_texts)} text blocks")
            else:
                print(f"[OCR] Page {page_idx} → No OCR result")
        finally:
            # Delete temp file after OCR is done
            try:
                os.unlink(tmp_path)
            except Exception as e:
                print(f"[WARN] Could not delete temp file: {e}")

    print(f"[OCR] Total text blocks extracted: {len(text_blocks)}")
    return "\n".join(text_blocks)

# --------------------------------------------------
# PARSER
# --------------------------------------------------
def parse_document(text):
    print("[PARSE] Parsing document text...")
    data = {}

    data["reg_type"] = "Temporary" if "temporary" in text.lower() else "Permanent"

    # Try multiple patterns for chassis/VIN number
    chassis = None
    
    # Pattern 1: Standard 17-character VIN (no I, O, Q)
    chassis = re.search(r"\b[A-HJ-NPR-Z0-9]{17}\b", text)
    
    # Pattern 2: VIN with spaces or special characters
    if not chassis:
        chassis_text = re.search(r"(?:Chassis|VIN|Engine)\s*(?:No|Number)?[:\s]*([A-Z0-9\s-]{15,20})", text, re.IGNORECASE)
        if chassis_text:
            # Remove spaces and special chars
            cleaned = re.sub(r"[^A-Z0-9]", "", chassis_text.group(1).upper())
            if len(cleaned) >= 15:
                chassis = type('obj', (object,), {'group': lambda self, x: cleaned})()
    
    data["chassis"] = chassis.group(0) if chassis else None

    regno = re.search(
        r"\b[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}\b|\b[0-9]{2}BH[0-9]{4}[A-Z]{1,2}\b",
        text,
    )
    data["reg_no"] = regno.group(0) if regno else None

    name = re.search(
        r"(?:Name|Customer Name|Received From)[:\s]*([A-Za-z\s]+)",
        text,
        re.IGNORECASE,
    )
    data["name"] = name.group(1).strip() if name else None

    date = re.search(
        r"\d{1,2}[-/][A-Za-z]{3}[-/]\d{4}|\d{2}[-/]\d{2}[-/]\d{4}",
        text,
    )
    data["date"] = date.group(0) if date else None

    print("[PARSE] Extracted fields:", data)
    return data

# --------------------------------------------------
# MAIN
# --------------------------------------------------
def run():
    try:
        print("[START] RTO verification job started")
        connect()

        emit("rtoStatus", {"status": "Starting RTO verification..."})

        if not os.path.exists(EXCEL_PATH):
            raise FileNotFoundError("rto_input.xlsx not found")

        df = pd.read_excel(EXCEL_PATH)
        df.columns = df.columns.str.strip()

        print(f"[DATA] Excel rows loaded: {len(df)}")

        if not os.path.exists(PDF_DIR):
            raise FileNotFoundError("PDF directory not found")

        pdf_files = [f for f in os.listdir(PDF_DIR) if f.lower().endswith(".pdf")]
        print(f"[DATA] PDFs found: {len(pdf_files)}")

        for pdf_idx, pdf_file in enumerate(pdf_files, start=1):
            pdf_path = os.path.join(PDF_DIR, pdf_file)

            print(f"[PDF] ({pdf_idx}/{len(pdf_files)}) Processing {pdf_file}")
            emit("rtoStatus", {"status": f"OCR processing {pdf_file}..."})

            text = extract_text_from_pdf(pdf_path)
            doc = parse_document(text)

            if not doc.get("chassis"):
                print(f"[SKIP] No chassis found in {pdf_file}")
                continue

            for idx, row in df.iterrows():

                if pd.notna(row.get("RTO Status")) and str(row["RTO Status"]).strip():
                    continue

                if str(row.get("Chassis number")).strip() != doc["chassis"]:
                    continue

                print(f"[MATCH] Chassis matched → row {idx}")

                if doc["reg_type"] != "Permanent":
                    remark = (
                        "Uploaded document is temporary registration. Kindly upload "
                        "VAHAN screenshot/Permanent Registration copy/Tax paid receipt."
                    )
                    status = "Hold"
                elif not check_name_match(row.get("Customer Name"), doc.get("name")):
                    remark = "Customer name mismatch. Please provide relationship proof."
                    status = "Hold"
                else:
                    remark = "Approved"
                    status = "Approve"

                df.at[idx, "Registration Date [MM/DD/YYYY]"] = doc.get("date")
                df.at[idx, "Permenant/ Temporary"] = doc.get("reg_type")
                df.at[idx, "Certificate attached"] = "Yes"
                df.at[idx, "RTO Status"] = status
                df.at[idx, "Auditor Remarks"] = remark

                print(f"[UPDATE] Row {idx} updated → {status}")

        os.makedirs(OUTPUT_DIR, exist_ok=True)
        df.to_excel(OUTPUT_PATH, index=False)
        print(f"[SAVE] Output saved → {OUTPUT_PATH}")

        # Convert DataFrame to JSON-safe format (convert timestamps to strings)
        preview_df = df.head(20).copy()
        
        # Convert all datetime/timestamp columns to strings
        for col in preview_df.columns:
            if preview_df[col].dtype == 'datetime64[ns]' or str(preview_df[col].dtype).startswith('datetime'):
                preview_df[col] = preview_df[col].astype(str)
        
        # Replace NaN/None with None (JSON null)
        preview = preview_df.where(pd.notnull(preview_df), None).to_dict("records")

        emit_with_ack("rtoCompleted", {
            "message": "RTO verification completed",
            "outputFile": OUTPUT_FILE,
            "preview": preview
        })

        print("[DONE] RTO verification completed successfully")

    except Exception as e:
        print("[ERROR] RTO verification failed")
        traceback.print_exc()
        emit("rtoFailed", {"error": str(e)})

# --------------------------------------------------
if __name__ == "__main__":
    run()
