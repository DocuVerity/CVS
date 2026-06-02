import os
import json
import re
import time
import requests
import boto3
from requests.exceptions import ConnectionError, Timeout

# --------------------------------------------------
# CONFIG
# --------------------------------------------------

DEFAULT_BACKEND = "sagemaker"  # lmstudio | sagemaker
SAGEMAKER_ENDPOINT = "meta-llama-model"

# --------------------------------------------------
# SYSTEM PROMPT
# --------------------------------------------------

SYSTEM_PROMPT = """
You extract payout rules from sales promotion documents.

MANDATORY RULES:
- Output ONLY valid JSON
- Output MUST be a JSON ARRAY
- Each rule MUST strictly follow the given schema
- Do NOT add or remove fields
- Do NOT modify existing rules
- Use null for fields that are not explicitly mentioned
- Do NOT explain anything
- No markdown, no commentary

If no valid rules exist, return [] only.
"""

# --------------------------------------------------
# RULE SCHEMA (REFERENCE ONLY)
# --------------------------------------------------

RULE_SCHEMA_REFERENCE = """
Rule schema (STRICT):

{
  "rule_id": "RULE_XXX",
  "source_document": "<pdf filename>",
  "effective_from": "YYYY-MM-DD",
  "effective_to": "YYYY-MM-DD",
  "priority": <number>,
  "model": "<model name>",
  "variant_type": "<variant type>",
  "offer_type": "<offer type>",
  "conditions": [
    { "field": "variant_name", "operator": "==", "value": "<string>" }
  ],
  "then": {
    "payout_type": "TACTICAL_SUPPORT",
    "dan_support": <number>,
    "corporate": <number>,
    "loyalty": <number>,
    "exchange": <number>,
    "description": "<string>"
  }
}
"""

# --------------------------------------------------
# JSON SAFE CONVERSION
# --------------------------------------------------

def _to_json_safe(obj):
    import numpy as np

    if isinstance(obj, dict):
        return {k: _to_json_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_json_safe(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        return float(obj)
    return obj


# --------------------------------------------------
# PROMPT BUILDER
# --------------------------------------------------

# def _build_prompt(ocr_text, ocr_blocks, source_document):
#     safe_blocks = _to_json_safe(ocr_blocks[:50])  # ⬅ TEMP: reduce size for debug
#     blocks_preview = json.dumps(safe_blocks, indent=2)

#     prompt = f"""
# {RULE_SCHEMA_REFERENCE}

# SOURCE DOCUMENT:
# {source_document}

# OCR FULL TEXT:
# {ocr_text}

# OCR STRUCTURED BLOCKS:
# {blocks_preview}

# INSTRUCTIONS:
# - Extract ONLY rules that are explicitly present
# - If a required field is missing, SKIP that rule
# - If no rules exist, return []

# OUTPUT:
# Return the JSON array below:
# """

#     return prompt


def _build_prompt(ocr_text, ocr_blocks, source_document):
    # HARD LIMITS for DJL
    ocr_text = ocr_text[:2500]          # ✅ critical
    # DO NOT include structured blocks at all

    prompt = f"""
{RULE_SCHEMA_REFERENCE}

SOURCE DOCUMENT:
{source_document}

OCR FULL TEXT:
{ocr_text}

INSTRUCTIONS:
- Extract ONLY rules that are explicitly present
- If a required field is missing, SKIP that rule
- If no rules exist, return []

OUTPUT:
Return the JSON array below:
"""
    return prompt


# --------------------------------------------------
# JSON EXTRACTION
# --------------------------------------------------

# def _extract_json(text):
#     try:
#         match = re.search(r"\[[\s\S]*\]", text)
#         if not match:
#             return []
#         parsed = json.loads(match.group())
#         return parsed if isinstance(parsed, list) else []
#     except Exception:
#         return []


def _extract_json(text):
    try:
        text = text.strip()
        start = text.find("[")
        end = text.rfind("]")
        if start == -1 or end == -1 or end <= start:
            return []
        return json.loads(text[start:end+1])
    except Exception:
        return []


# --------------------------------------------------
# MAIN ENTRY
# --------------------------------------------------

def extract_rules_from_text(
    ocr_text: str,
    ocr_blocks: list,
    source_document: str,
    llm_backend: str = DEFAULT_BACKEND,
    retries: int = 3
):
    print("\n================ DEBUG: LLM CALL ================")
    print(f"[LLM] Backend: {llm_backend}")
    print(f"[LLM] Source document: {source_document}")
    print(f"[LLM] OCR text length: {len(ocr_text)}")
    print(f"[LLM] OCR blocks count: {len(ocr_blocks)}")

    prompt = _build_prompt(ocr_text, ocr_blocks, source_document)

    print(f"[DEBUG] Prompt length (chars): {len(prompt)}")
    print("[DEBUG] Prompt START ↓↓↓")
    print(prompt[:1000])
    print("[DEBUG] Prompt END ↑↑↑")
    print(prompt[-500:])

    return _make_llm_call_sagemaker(prompt, retries)


# --------------------------------------------------
# SAGEMAKER BACKEND (DEBUG MODE)
# --------------------------------------------------

def _make_llm_call_sagemaker(prompt, retries):
    print("[LLM] Using SageMaker")

    client = boto3.client("sagemaker-runtime")

    for attempt in range(retries):
        try:
            full_prompt = prompt

            # 🔴 DEBUG: minimal sanity test
            # if attempt == 0:
            #     print("\n[DEBUG] Sending minimal test prompt first")

            #     test_payload = {
            #         "inputs": "Return [] as valid JSON.",
            #         "parameters": {"max_new_tokens": 20}
            #     }

            #     test_resp = client.invoke_endpoint(
            #         EndpointName=SAGEMAKER_ENDPOINT,
            #         ContentType="application/json",
            #         Body=json.dumps(test_payload)
            #     )

            #     test_raw = test_resp["Body"].read().decode()
            #     print("[DEBUG] Minimal test response:", test_raw)

            formatted_prompt = f"""<|begin_of_text|><|start_header_id|>system<|end_header_id|>

                You extract payout rules from sales promotion documents.
                You MUST return ONLY a JSON ARRAY.
                No explanations.

                <|eot_id|><|start_header_id|>user<|end_header_id|>

                {full_prompt}

                <|eot_id|><|start_header_id|>assistant<|end_header_id|>
                """

            payload = {
                "inputs": formatted_prompt,
                "parameters": {
                    "max_new_tokens": 1200,
                    "temperature": 0,
                    "top_p": 0.9,
                    "do_sample": False,
                    "return_full_text": False,
                    "stop": ["<|eot_id|>", "<|end_of_text|>"]
                }
            }



            response = client.invoke_endpoint(
                EndpointName=SAGEMAKER_ENDPOINT,
                ContentType="application/json",
                Body=json.dumps(payload)
            )

            raw = response["Body"].read().decode()
            print("🔍 RAW SAGEMAKER RESPONSE:")
            print(raw[:2000])

            result = json.loads(raw)

            reply = ""
            if "choices" in result:
                reply = result["choices"][0].get("text", "")
            elif "text" in result:
                reply = result.get("text", "")
            elif "generated_text" in result:
                reply = result.get("generated_text", "")

            print(f"[DEBUG] Extracted reply length: {0 if not reply else len(reply)}")

            if not reply or not reply.strip():
                raise ValueError("Empty generation")

            return _extract_json(reply)

        except Exception as e:
            print(f"[SAGEMAKER] Retry {attempt+1}/{retries} failed:", e)
            time.sleep(5)

    return []
