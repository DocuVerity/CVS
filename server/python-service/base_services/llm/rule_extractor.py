import os
import json
import time
from pdf2image import convert_from_path
import google.generativeai as genai
from google.api_core import exceptions
from utils.logger import log
# from dotenv import load_dotenv
# from pathlib import Path

# # Load .env
# BASE_DIR = Path(__file__).resolve().parents[2]
# load_dotenv(BASE_DIR / ".env")

GEMINI_MODEL = "gemini-2.5-flash"
MAX_RETRIES = 1
BASE_WAIT = 10

API_KEY = os.getenv("GEMINI_API_KEY")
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


def generate_with_retry(model, inputs, run_id):
    for attempt in range(MAX_RETRIES):
        try:
            return model.generate_content(inputs)

        except exceptions.ResourceExhausted:
            wait = BASE_WAIT * (attempt + 1)
            log(run_id, f"Rate limited. Waiting {wait}s")
            time.sleep(wait)

    raise RuntimeError("Gemini max retries exceeded")


def build_prompt():
    return """
You are a RULE COMPILER.

From this page, generate EXECUTABLE BUSINESS RULES.

OUTPUT STRICT JSON ARRAY ONLY.
NO TEXT.
NO MARKDOWN.
NO COMMENTS.

Each rule must follow EXACT schema:

[
  {
    "rule_id": "",
    "program": "",
    "effective_from": "YYYY-MM-DD",
    "effective_to": "YYYY-MM-DD",
    "model": "",
    "variant_type": "",
    "conditions": [
      {
        "field": "",
        "operator": "",
        "value": ""
      }
    ],
    "then": {
      "payout_type": "",
      "amount": 0,
      "description": ""
    },
    "source_page": 0
  }
]

CRITICAL RULES:

1. Expand ALL tables into individual rule rows.
2. Convert % bands into >= and < conditions.
3. Normalize months like Aug'25 → 2025-08-01 to 2025-08-31.
4. Generate deterministic rule_id:
   PROGRAMCODE_MONTH_FIELDVALUES
5. Never omit payout amount.
6. If no conditions → empty array.
7. Use uppercase payout_type.
8. Always include source_page.
9. Models exclusions must be described.
10. DO NOT MERGE RULES.

Return ONLY JSON ARRAY.
"""


def extract_rules_for_pdf(pdf_name: str, pdf_path: str, run_id: str = "NA"):

    log(run_id, f"[GEMINI] Extracting RULE OBJECTS from {pdf_name}")
    model = get_model()

    images = convert_from_path(pdf_path, dpi=200)
    all_rules = []

    for idx, image in enumerate(images):
        page_num = idx + 1
        log(run_id, f"[GEMINI] Page {page_num}")

        prompt = build_prompt()

        try:
            log(run_id, f"Sending page {page_num} to Gemini")
            response = generate_with_retry(model, [prompt, image], run_id)
            log(run_id, f"Gemini response received")


            page_rules = json.loads(response.text)

            # ensure list
            if isinstance(page_rules, dict):
                page_rules = [page_rules]

            for rule in page_rules:
                rule["source_page"] = page_num

            all_rules.extend(page_rules)

            time.sleep(1)

        except Exception as e:
            log(run_id, f"Page {page_num} failed: {e}")

    # wrap to match pipeline expectation
    return [{
        "source_pdf": pdf_name,
        "page": "ALL",
        "rules": all_rules
    }]
