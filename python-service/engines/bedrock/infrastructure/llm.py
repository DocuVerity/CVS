# root/services/infrastructure/llm.py

import boto3
import json
import os
from dotenv import load_dotenv
import traceback

load_dotenv()


class BedrockLLM:

    def __init__(self):

        self.client = boto3.client(
            "bedrock-runtime",
            region_name=os.getenv("AWS_REGION", "ap-south-1"),
            aws_access_key_id=os.getenv("AWS_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("AWS_SECRET_ACCESS_KEY")
        )

        self.model_id = "global.anthropic.claude-opus-4-7"

    def classify_document(self, image_path, prompt):

        with open(image_path, "rb") as f:
            image_bytes = f.read()

        image_format = image_path.split(".")[-1].lower()

        response = self.client.converse(

            modelId=self.model_id,

            # temperature / topP omitted — Claude Opus 4.7 rejects
            # sampling params outside its defaults.
            inferenceConfig={
                "maxTokens": 300
            },

            messages=[
                {
                    "role": "user",
                    "content": [

                        {
                            "image": {
                                "format": image_format,
                                "source": {
                                    "bytes": image_bytes
                                }
                            }
                        },

                        {
                            "text": prompt
                        }
                    ]
                }
            ]
        )

        raw_text = response["output"]["message"]["content"][0]["text"]

        try:
            return json.loads(raw_text)

        except Exception as e:
            traceback.print_exc()
            print("RAW ERROR:", str(e))

            return {
                "document_type": "unknown",
                "raw_response": raw_text
            }
        
    def extract_structured_json(
        self,
        image_path,
        prompt
    ):

        with open(image_path, "rb") as f:
            image_bytes = f.read()

        image_format = image_path.split(".")[-1].lower()

        response = self.client.converse(

            modelId=self.model_id,

            # temperature / topP omitted — Claude Opus 4.7 rejects
            # sampling params outside its defaults.
            inferenceConfig={
                "maxTokens": 1000
            },

            messages=[
                {
                    "role": "user",
                    "content": [

                        {
                            "image": {
                                "format": image_format,
                                "source": {
                                    "bytes": image_bytes
                                }
                            }
                        },

                        {
                            "text": prompt
                        }
                    ]
                }
            ]
        )

        raw_text = response["output"]["message"]["content"][0]["text"]

        try:

            # -----------------------------------
            # CLEAN COMMON MARKDOWN FORMATTING
            # -----------------------------------

            cleaned_text = raw_text.strip()

            cleaned_text = cleaned_text.replace(
                "```json",
                ""
            )

            cleaned_text = cleaned_text.replace(
                "```",
                ""
            )

            # -----------------------------------
            # EXTRACT JSON OBJECT SAFELY
            # -----------------------------------

            start_index = cleaned_text.find("{")

            end_index = cleaned_text.rfind("}")

            if start_index == -1 or end_index == -1:

                raise Exception(
                    "No JSON object found in response"
                )

            json_text = cleaned_text[
                start_index:end_index + 1
            ]

            return json.loads(json_text)

        except Exception as e:

            traceback.print_exc()

            print("\n===== RAW LLM RESPONSE =====\n")

            print(raw_text)

            return {
                "status": "failed",
                "raw_response": raw_text
            }