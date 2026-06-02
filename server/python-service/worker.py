# # /root/backend/python-service/src/worker.py
# # This is the main worker.py file which co-ordinates with the S3, SQS and the pipeline.py module

# import os, sys
# sys.path.append(os.path.dirname(__file__))

# import re
# import json
# import time
# import shutil
# import psycopg2
# from datetime import datetime
# from paddleocr import PaddleOCR
# from pdf2image import convert_from_path
# import requests
# from requests.exceptions import ConnectionError, Timeout
# import boto3
# import json
# import time
# from botocore.exceptions import ClientError
# from dotenv import load_dotenv
# from urllib.parse import unquote

# # Load the pipeline file
# # from services.pipeline import process_pdf
# from services.pdfprocessor import PDF_Processor

# load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '.env'))

# sqs=boto3.client('sqs', region_name="eu-north-1")
# s3=boto3.client('s3', region_name="eu-north-1")

# # QUEUE_URL=os.getenv("QUEUE_URL")
# DOWNLOAD_DIR = os.getenv("DOWNLOAD_DIR")
# HIGH_QUEUE = os.getenv("HIGH_QUEUE_URL")
# NORMAL_QUEUE = os.getenv("NORMAL_QUEUE_URL")
# os.makedirs(DOWNLOAD_DIR, exist_ok=True)

# def receive(queue_url):
#     return sqs.receive_message(
#         QueueUrl=queue_url,
#         MaxNumberOfMessages=1,
#         WaitTimeSeconds=5
#     )

# def run_worker():
#     print("Worker started (priority-aware)")

#     while True:
#         resp = receive(HIGH_QUEUE)

#         if "Messages" not in resp:
#             resp = receive(NORMAL_QUEUE)

#         if "Messages" not in resp:
#             continue

#         for msg in resp["Messages"]:
#             try:
#                 body = json.loads(msg["Body"])
#                 bucket = body["bucket"]
#                 key = unquote(body["key"])

#                 local_file = os.path.join(DOWNLOAD_DIR, os.path.basename(key))
#                 s3.download_file(bucket, key, local_file)

#                 processor = PDF_Processor()
#                 processor.connect_to_db()
#                 processor.process_pdf_to_database(local_file)
#                 processor.close_db_connection()

#                 os.remove(local_file)

#                 sqs.delete_message(
#                     QueueUrl=HIGH_QUEUE if body["urgency"] == "high" else NORMAL_QUEUE,
#                     ReceiptHandle=msg["ReceiptHandle"]
#                 )

#             except Exception as e:
#                 print("Processing error:", e)


# if __name__ == "__main__":
#     run_worker()




# /root/server/python-service/worker.py
# This is the main worker.py file which co-ordinates with the S3, SQS and the pipeline.py module

import os, sys
sys.path.append(os.path.dirname(__file__))
os.environ["FLAGS_use_mkldnn"] = "0"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["MKL_NUM_THREADS"] = "1"
os.environ["FLAGS_cpu_deterministic"] = "1"
os.environ["FLAGS_use_pir_api"] = "0"
os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["CPU_NUM"] = "1"

import re
import json
import time
import shutil
import psycopg2
from datetime import datetime

# import paddle
# if not hasattr(paddle.base.libpaddle.AnalysisConfig, "set_optimization_level"):
#     def _dummy(self, level):
#         return None
#     paddle.base.libpaddle.AnalysisConfig.set_optimization_level = _dummy
# paddle.set_device("cpu")
# from paddleocr import PaddleOCR
from pdf2image import convert_from_path
import requests
from requests.exceptions import ConnectionError, Timeout
import boto3
from botocore.exceptions import ClientError
from dotenv import load_dotenv
from urllib.parse import unquote
import google.generativeai as genai

# Load the pipeline file
# from services.pdfprocessor import PDF_Processor

# ✅ NEW: Import Phase 1 pipeline
from services.pipelines.phase1_ocr_pipeline import Phase1OCRPipeline

load_dotenv(os.path.join(os.path.dirname(__file__), '.env'))
AWS_REGION = os.getenv("AWS_REGION", "ap-south-1")

sqs = boto3.client('sqs', region_name=AWS_REGION)
s3 = boto3.client('s3', region_name=AWS_REGION)

QUEUE_URL = os.getenv("QUEUE_URL")
DOWNLOAD_DIR = os.getenv("DOWNLOAD_DIR")
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

def run_worker():
    print("Worker is running - Split Worker Logic - Updated Stamp Sign Detection")

    pipeline = Phase1OCRPipeline()

    while True:
        try:
            resp = sqs.receive_message(
                QueueUrl=QUEUE_URL,
                MaxNumberOfMessages=1,
                WaitTimeSeconds=10
            )
        except Exception as e:
            print(f"Error receiving messages from SQS: {e}")
            continue

        if 'Messages' not in resp:
            continue

        for msg in resp['Messages']:
            try:
                body = json.loads(msg['Body'])
                print("DEBUG body:", body)

                bucket = body['bucket']
                key = unquote(body['key'])

                # ----------------------------------------------------
                # 🔑 FETCH S3 METADATA (document_id is source of truth)
                # ----------------------------------------------------
                head = s3.head_object(Bucket=bucket, Key=key)
                metadata = head.get("Metadata", {})

                # document_id = metadata.get("document_id")
                # filename = metadata.get("filename")

                # print("Document Id-", document_id)
                # print("Filename-", filename)

                record_id = metadata.get("recordid")
                chassis_number = metadata.get("chassisnumber")

                print("Record-", record_id)
                print("Chassis-", chassis_number)

                # if not document_id:
                #     raise Exception("❌ document_id missing in S3 metadata")

                local_file = os.path.join(DOWNLOAD_DIR, os.path.basename(key))

                # Download from S3
                s3.download_file(bucket, key, local_file)
                print(f"Downloaded {key} → {local_file}")

                # Process PDF
                # processor = PDF_Processor()
                # processor.connect_to_db()

                # result = processor.process_pdf_to_database(
                #     pdf_path=local_file,
                #     chassis_number=chassis_number,
                #     record_id=record_id
                #     # document_id=document_id
                # )

                # print(f"Processing complete → {result}")

                # processor.close_db_connection()

                # ✅ Run Phase 1 OCR
                pipeline.process_pdf(
                    pdf_path=local_file,
                    record_id=record_id,
                    chassis_number=chassis_number
                )

                # Cleanup
                # if os.path.exists(local_file):
                #     print("Deleting file")
                #     os.remove(local_file)

                # Delete SQS message
                sqs.delete_message(
                    QueueUrl=QUEUE_URL,
                    ReceiptHandle=msg['ReceiptHandle']
                )
                print(f"Deleted message from SQS: {msg['MessageId']}")

            except Exception as e:
                print(f"Error processing message: {e}")

if __name__ == "__main__":
    run_worker()
