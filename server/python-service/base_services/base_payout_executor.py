import os
import sys
import json
import traceback
from utils.logger import log
from excel.excel_calculator import excel_calculator

YEAR = sys.argv[1]
MONTH = sys.argv[2]

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MONTH_DIR = os.path.join(BASE_DIR, "data", YEAR, MONTH)

INPUT_EXCEL_DIR = os.path.join(MONTH_DIR, "input", "excels")
INTERMEDIATE_DIR = os.path.join(MONTH_DIR, "intermediate")
OUTPUT_DIR = os.path.join(MONTH_DIR, "output")

MAPPER_FILE = os.path.join(INTERMEDIATE_DIR, "mapper.json")
EXTENDED_RULES_FILE = os.path.join(INTERMEDIATE_DIR, "extended_rules.json")
OUTPUT_EXCEL = os.path.join(OUTPUT_DIR, "payout_output.xlsx")

os.makedirs(OUTPUT_DIR, exist_ok=True)

def run_execution():
    try:
        log("EXECUTOR", "PAYOUT STARTED")

        mapper = json.load(open(MAPPER_FILE))
        extended_rules = json.load(open(EXTENDED_RULES_FILE))

        excel_calculator(
            input_excel_dir=INPUT_EXCEL_DIR,
            mapper=mapper,
            extended_rules=extended_rules,
            output_path=OUTPUT_EXCEL
        )

        log("EXECUTOR", "PAYOUT COMPLETED")

    except Exception as e:
        log("EXECUTOR", f"FAILED: {e}")
        traceback.print_exc()

if __name__ == "__main__":
    run_execution()
