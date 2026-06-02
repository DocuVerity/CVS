import sys
import os
import json
import shutil
from utils.logger import log
from llm.docx_rule_parser import parse_corrected_docx

YEAR = sys.argv[1]
MONTH = sys.argv[2]

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MONTH_DIR = os.path.join(BASE_DIR, "data", YEAR, MONTH)

CORRECTED_DOC = os.path.join(
    MONTH_DIR,
    "input",
    "corrected_docs",
    "normalized_rules_corrected.docx"
)

EXTENDED_RULES = os.path.join(
    MONTH_DIR,
    "intermediate",
    "extended_rules.json"
)

OUTPUT_DOC = os.path.join(
    MONTH_DIR,
    "output",
    "normalized_rules.docx"
)


def main():
    log("INFO", "CORRECTION STARTED")

    if not os.path.exists(CORRECTED_DOC):
        raise FileNotFoundError("Corrected DOCX not found")

    if not os.path.exists(EXTENDED_RULES):
        raise FileNotFoundError("extended_rules.json not found")

    corrected = parse_corrected_docx(CORRECTED_DOC)

    if not corrected["rules"]:
        log("WARN", "No rules parsed from DOCX — skipping update")
        return

    with open(EXTENDED_RULES, "r", encoding="utf-8") as f:
        existing = json.load(f)

    # Build rule map
    corrected_map = {r["rule_id"]: r for r in corrected["rules"]}

    # Patch existing rules
    for program in existing.get("extended_rules", []):
        for rule in program.get("execution_flow", []):
            rid = rule.get("rule_id")
            if rid in corrected_map:
                new_rule = corrected_map[rid]

                rule["conditions"] = new_rule["conditions"]
                rule["payout"] = new_rule["payout"]
                rule["excel_lookups"] = new_rule["excel_lookups"]

    # Save updated JSON
    with open(EXTENDED_RULES, "w", encoding="utf-8") as f:
        json.dump(existing, f, indent=2)

    # Replace output DOCX
    shutil.copyfile(CORRECTED_DOC, OUTPUT_DOC)

    log("INFO", "CORRECTION DONE")


if __name__ == "__main__":
    main()
