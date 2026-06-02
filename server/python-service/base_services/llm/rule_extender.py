# llm/rule_extender.py

import json
import time
import os
import google.generativeai as genai
from google.api_core import exceptions
from utils.logger import log

# --------------------------------------------------
# GEMINI CONFIG
# --------------------------------------------------

GEMINI_MODEL = "gemini-2.5-flash"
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


# --------------------------------------------------
# HELPERS
# --------------------------------------------------

CHUNK_SIZE = 5


def chunk(items, size=CHUNK_SIZE):
    if not isinstance(items, list):
        log("PHASE3", "WARNING: chunk() received non-list input")
        return []

    for i in range(0, len(items), size):
        yield items[i:i + size]


def safe_json(text):
    if not text or not isinstance(text, str):
        raise ValueError("Empty LLM output")

    start = text.find("{")
    if start == -1:
        raise ValueError("No JSON found")

    brace = 0
    for i, ch in enumerate(text[start:], start=start):
        if ch == "{":
            brace += 1
        elif ch == "}":
            brace -= 1
            if brace == 0:
                return json.loads(text[start:i + 1])

    raise ValueError("Unbalanced JSON")


# --------------------------------------------------
# PROMPT BUILDER
# --------------------------------------------------

def build_prompt(payload):
    return f"""
You are a BUSINESS RULE EXECUTION ENGINE.

INPUT:
{json.dumps(payload, indent=2)}

TASK:
Convert rules into deterministic execution blocks.

OUTPUT STRICT JSON ONLY:

{{
  "execution_blocks": [
    {{
      "rule_id": "",
      "conditions": [],
      "excel_lookups": [],
      "payout": 0
    }}
  ]
}}

Rules:
- Never omit payout.
- Use mapper sheets only.
- No explanations.
"""


def call_gemini(prompt):
    model = get_model()

    try:
        return model.generate_content(prompt)

    except exceptions.ResourceExhausted:
        raise RuntimeError("Gemini rate limit hit")


# --------------------------------------------------
# MAIN EXTENSION
# --------------------------------------------------

def extend_rules(rules_json, mapper, excel_meta):

    final_output = {"extended_rules": []}

    programs = rules_json.get("sales_promotion_rules", [])

    if not programs:
        log("PHASE3", "No programs found")
        return final_output

    for doc in programs:

        rules = doc.get("rules", [])

        if not rules:
            continue

        # group by program
        grouped = {}
        for rule in rules:
            p = rule.get("program", "UNKNOWN_PROGRAM")
            grouped.setdefault(p, []).append(rule)

        for title, program_rules in grouped.items():

            log("PHASE3", f"Program: {title} | Rules: {len(program_rules)}")

            execution_flow = []
            program_mapper = mapper.get(title, {})

            for idx, rule_chunk in enumerate(chunk(program_rules), start=1):

                log("PHASE3", f"{title} | Chunk {idx} | Rules: {len(rule_chunk)}")

                payload = {
                    "program_title": title,
                    "rules": rule_chunk,
                    "mapper": program_mapper,
                    "excel_metadata": excel_meta
                }

                prompt = build_prompt(payload)

                response = call_gemini(prompt)

                raw = response.text
                parsed = safe_json(raw)

                blocks = parsed.get("execution_blocks", [])

                execution_flow.extend(blocks)

                time.sleep(1)  # small burst protection

            final_output["extended_rules"].append({
                "program_title": title,
                "execution_flow": execution_flow
            })

            log("PHASE3", f"{title} | Execution blocks: {len(execution_flow)}")

    return final_output
