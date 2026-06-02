import os
import sys
import json
import traceback
from utils.logger import log

from dotenv import load_dotenv
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")


from excel.excel_reader import read_all_excels
from llm.rule_extractor import extract_rules_for_pdf
from llm.mapper_generator import generate_mapper
from llm.rule_extender import extend_rules
from llm.rule_normalizer import normalize_rules
from doc_processor.docx_to_rules import parse_corrected_docx


# --------------------------------------------------
# BOOTSTRAP
# --------------------------------------------------
if len(sys.argv) < 2:
    raise RuntimeError("run_id not provided")

# RUN_ID = sys.argv[1]

# BASE_DIR = os.path.dirname(os.path.abspath(__file__))
# RUN_DIR = os.path.join(BASE_DIR, "runs", RUN_ID)

# INPUT_PDF_DIR = os.path.join(RUN_DIR, "input", "pdfs")
# INPUT_EXCEL_DIR = os.path.join(RUN_DIR, "input", "excels")
# CORRECTED_DOC_DIR = os.path.join(RUN_DIR, "input", "corrected_docs")
# INTERMEDIATE_DIR = os.path.join(RUN_DIR, "intermediate")

# os.makedirs(INTERMEDIATE_DIR, exist_ok=True)


YEAR = sys.argv[1]
MONTH = sys.argv[2]

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

MONTH_DIR = os.path.join(BASE_DIR, "data", YEAR, MONTH)

INPUT_PDF_DIR = os.path.join(MONTH_DIR, "input", "pdfs")
INPUT_EXCEL_DIR = os.path.join(MONTH_DIR, "input", "excels")
INTERMEDIATE_DIR = os.path.join(MONTH_DIR, "intermediate")
OUTPUT_DIR = os.path.join(MONTH_DIR, "output")
STATUS_FILE = os.path.join(MONTH_DIR, "status.json")
CORRECTED_DOC_DIR = os.path.join(MONTH_DIR, "input", "corrected_docs")

os.makedirs(INTERMEDIATE_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)


def update_status(**kwargs):
    status = {}
    if os.path.exists(STATUS_FILE):
        with open(STATUS_FILE, "r") as f:
            status = json.load(f)
    status.update(kwargs)
    with open(STATUS_FILE, "w") as f:
        json.dump(status, f, indent=2)


def run_pipeline():
    try:
        log("INFO", "PIPELINE STARTED")
        update_status(state="RUNNING")

        # ---------------- PHASE 1 ----------------
        log("INFO", "PHASE 1 | PDF → IMAGE → RULE EXTRACTION")

        extracted_programs = []

        for pdf in os.listdir(INPUT_PDF_DIR):
            if not pdf.lower().endswith(".pdf"):
                continue

            pdf_path = os.path.join(INPUT_PDF_DIR, pdf)

            programs = extract_rules_for_pdf(
                pdf_name=pdf,
                pdf_path=pdf_path,
                # run_id=RUN_ID
            )

            extracted_programs.extend(programs)

        rules_json = {"sales_promotion_rules": extracted_programs}
        with open(os.path.join(INTERMEDIATE_DIR, "rules.json"), "w") as f:
            json.dump(rules_json, f, indent=2)

        update_status(state="PHASE_1_DONE")

        # ---------------- PHASE 2 ----------------
        log("INFO", "PHASE 2 | EXCEL MAPPING")

        excel_meta = read_all_excels(INPUT_EXCEL_DIR)
        mapper = generate_mapper(rules_json, excel_meta)

        with open(os.path.join(INTERMEDIATE_DIR, "mapper.json"), "w") as f:
            json.dump(mapper, f, indent=2)

        update_status(state="PHASE_2_DONE")

        # ---------------- PHASE 3 ----------------
        log("INFO", "PHASE 3 | RULE EXTENSION")

        corrected_doc = os.path.join(
            CORRECTED_DOC_DIR, "normalized_rules_corrected.docx"
        )

        if os.path.exists(corrected_doc):
            corrected_rules = parse_corrected_docx(corrected_doc)
            extended = extend_rules(corrected_rules, mapper, excel_meta)
        else:
            extended = extend_rules(rules_json, mapper, excel_meta)

        with open(os.path.join(INTERMEDIATE_DIR, "extended_rules.json"), "w") as f:
            json.dump(extended, f, indent=2)

        update_status(state="PHASE_3_DONE")

        # ---------------- PHASE 4 ----------------
        log("INFO", "PHASE 4 | NORMALIZED DOCX")

        normalize_rules(extended, OUTPUT_DIR)

        update_status(state="READY_FOR_REVIEW")
        log("INFO", "PIPELINE COMPLETED")

    except Exception as e:
        update_status(state="FAILED", error=str(e))
        traceback.print_exc()


if __name__ == "__main__":
    run_pipeline()
