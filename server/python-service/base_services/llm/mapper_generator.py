# llm/mapper_generator.py

import os
import json
import time
import google.generativeai as genai
from google.api_core import exceptions
from utils.logger import log

# --------------------------------------------------
# GEMINI CONFIG
# --------------------------------------------------

GEMINI_MODEL = "gemini-2.5-flash"
MAX_RETRIES = 3
BASE_WAIT = 5

API_KEY=os.getenv("GEMINI_API_KEY")
if not API_KEY:
    raise RuntimeError("GEMINI_API_KEY not set")

genai.configure(api_key=API_KEY)


def get_model():
    return genai.GenerativeModel(
        model_name=GEMINI_MODEL,
        generation_config={
            "temperature": 0.1,
            "response_mime_type": "application/json"
        }
    )


def generate_with_retry(model, prompt):
    for attempt in range(MAX_RETRIES):
        try:
            return model.generate_content(prompt)

        except exceptions.ResourceExhausted:
            wait = BASE_WAIT * (attempt + 1)
            time.sleep(wait)

    raise RuntimeError("Gemini max retries exceeded")


# --------------------------------------------------
# PROMPT BUILDER
# --------------------------------------------------

def build_prompt(payload):
    return f"""
You are an EXCEL MAPPING ENGINE.

INPUT:
{json.dumps(payload, indent=2)}

TASK:
For each program, map which Excel sheet(s) and column(s)
are required to evaluate the rules.

OUTPUT STRICT JSON ONLY:

{{
  "Program Name": {{
    "sheets": {{
      "Sheet Name": ["Column1", "Column2"]
    }}
  }}
}}

Rules:
- Use ONLY sheets/columns present in excel_metadata.
- Never invent sheet names.
- Map retail rules to retail columns.
- Map wholesale rules to wholesale columns.
- Model rules → dealer wise retail.
- Percent/achievement → master retail.
"""

def safe_json(text):
    try:
        return json.loads(text)
    except:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1:
            return json.loads(text[start:end+1])
        raise ValueError("Gemini did not return valid JSON")


# --------------------------------------------------
# MAIN FUNCTION
# --------------------------------------------------

def generate_mapper(rules_json, excel_meta):

    log("PHASE2", "Using Gemini mapper")

    # --------------------------------------------------
    # GROUP RULES BY PROGRAM
    # --------------------------------------------------
    grouped = {}

    for doc in rules_json.get("sales_promotion_rules", []):
        for rule in doc.get("rules", []):
            program = rule.get("program", "Unknown Program")
            grouped.setdefault(program, []).append(rule)

    # --------------------------------------------------
    # TAKE 3 SAMPLE RULES PER PROGRAM
    # --------------------------------------------------
    program_samples = {}
    for program, rules in grouped.items():
        program_samples[program] = rules[:3]

    payload = {
        "program_samples": program_samples,
        "excel_metadata": excel_meta
    }

    # --------------------------------------------------
    # GEMINI CALL
    # --------------------------------------------------
    model = get_model()
    prompt = build_prompt(payload)

    log("PHASE2", "Sending mapping request to Gemini")


    response = generate_with_retry(model, prompt)

    log("PHASE2", f"Payload size={len(prompt)}")


    raw = response.text
    log("PHASE2", f"Raw Gemini mapper output length={len(raw)}")

    try:
        proposed = safe_json(raw)
    except Exception as e:
        log("PHASE2", f"JSON parse failed: {e}")
        log("PHASE2", f"RAW RESPONSE:\n{raw}")
        return {}


    # --------------------------------------------------
    # HARD VALIDATION
    # --------------------------------------------------
    final_mapper = {}

    for program, cfg in proposed.items():
        sheets_out = {}

        for sheet, cols in cfg.get("sheets", {}).items():
            if sheet not in excel_meta:
                log("PHASE2", f"Rejected sheet: {sheet}")
                continue

            valid_cols = [c for c in cols if c in excel_meta[sheet]]

            if valid_cols:
                sheets_out[sheet] = valid_cols

        final_mapper[program] = {"sheets": sheets_out}

    log("PHASE2", f"Final mapper:\n{json.dumps(final_mapper, indent=2)}")

    return final_mapper
