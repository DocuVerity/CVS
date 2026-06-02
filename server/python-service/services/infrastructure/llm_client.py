# backend/python-service/services/infrastructure/llm_client.py

import os
import re
import json
import time
import boto3
import requests
from requests.exceptions import ConnectionError, Timeout
from dotenv import load_dotenv

load_dotenv()


class LLMClient:
    def __init__(self):
        self.llm_backend = "sagemaker"
        self.MODEL_NAME = "meta-llama-3-8b-instruct"
        self.lm_studio_url = os.getenv("LM_STUDIO_URL")
        self.sagemaker_endpoint = os.getenv("sagemaker_endpoint")
        self.sagemaker_client = boto3.client("sagemaker-runtime")

    # ---------------------------------------------------------
    # Utility
    # ---------------------------------------------------------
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

    # ---------------------------------------------------------
    # Main LLM Router
    # ---------------------------------------------------------
    def make_call(self, prompt, pagefile, retries=3):
        if self.llm_backend == "lmstudio":
            return self._call_lmstudio(prompt, pagefile, retries)
        return self._call_sagemaker(prompt, pagefile, retries)

    # ---------------------------------------------------------
    # SageMaker
    # ---------------------------------------------------------
    def _call_sagemaker(self, prompt, pagefile, retries):
        for attempt in range(retries):
            try:
                formatted_prompt = f"""<|begin_of_text|><|start_header_id|>system<|end_header_id|>

You are a helpful AI assistant that extracts structured data from documents. You MUST respond with valid JSON only, no other text.<|eot_id|><|start_header_id|>user<|end_header_id|>

{prompt}<|eot_id|><|start_header_id|>assistant<|end_header_id|>

"""

                payload = {
                    "inputs": formatted_prompt,
                    "parameters": {
                        "max_new_tokens": 800,
                        "temperature": 0.1,
                        "top_p": 0.9,
                        "do_sample": False,
                        "return_full_text": False,
                        "stop": ["<|eot_id|>", "<|end_of_text|>"]
                    }
                }

                response = self.sagemaker_client.invoke_endpoint(
                    EndpointName=self.sagemaker_endpoint,
                    ContentType='application/json',
                    Body=json.dumps(payload)
                )

                response_body = response['Body'].read().decode()
                result = json.loads(response_body)

                reply = None
                if isinstance(result, list) and len(result) > 0:
                    reply = result[0].get("generated_text")
                elif isinstance(result, dict):
                    reply = result.get("generated_text") or list(result.values())[0]

                if not reply:
                    return {}

                reply_str = re.sub(r'<\|.*?\|>', '', str(reply)).strip()
                return self.extract_json(reply_str)

            except Exception as e:
                print(f"LLM error attempt {attempt+1}: {e}")
                time.sleep(3)

        return {}

    # ---------------------------------------------------------
    # LM Studio
    # ---------------------------------------------------------
    def _call_lmstudio(self, prompt, pagefile, retries):
        for attempt in range(retries):
            try:
                payload = {
                    "model": self.MODEL_NAME,
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 800,
                    "temperature": 0,
                    "top_p": 1
                }

                response = requests.post(
                    self.lm_studio_url,
                    json=payload,
                    timeout=60
                )

                if response.status_code == 200:
                    reply = response.json()["choices"][0]["message"]["content"]
                    return self.extract_json(reply)

            except (ConnectionError, Timeout) as e:
                print(f"LMStudio retry: {e}")
                time.sleep(3)

        return {}
