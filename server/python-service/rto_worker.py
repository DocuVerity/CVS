# /root/server/python-service/rto_worker.py
# Worker that listens to RTO SQS queue and processes RTO PDFs

import os
import sys
sys.path.append(os.path.dirname(__file__))

# --- CPU Safety Settings (same as your OCR worker) ---
os.environ["FLAGS_use_mkldnn"] = "0"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["MKL_NUM_THREADS"] = "1"
os.environ["FLAGS_cpu_deterministic"] = "1"
os.environ["FLAGS_use_pir_api"] = "0"
os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["CPU_NUM"] = "1"

import json
import boto3
from dotenv import load_dotenv
from urllib.parse import unquote
from pymongo import MongoClient
from datetime import datetime
from bson import ObjectId

# ✅ Import RTO Pipeline
from rto_services.pipelines.phase1_rto_pipeline import Phase1RTOPipeline

# --- Load ENV ---
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

MONGO_URI = os.getenv("MONGO_URI")
AWS_REGION = os.getenv("AWS_REGION", "ap-south-1")

mongo_client = MongoClient(MONGO_URI)
db = mongo_client[os.getenv("MONGO_DB_NAME")]
collection = db["rtorecords"]

sqs = boto3.client("sqs", region_name=AWS_REGION)
s3 = boto3.client("s3", region_name=AWS_REGION)

RTO_QUEUE_URL = os.getenv("RTO_QUEUE_URL")
BASE_DOWNLOAD_DIR = os.getenv("DOWNLOAD_DIR", "downloads")

# ✅ Create RTO-specific directory
RTO_DOWNLOAD_DIR = os.path.join(BASE_DOWNLOAD_DIR, "rto_docs")
os.makedirs(RTO_DOWNLOAD_DIR, exist_ok=True)

def parse_regn_date(date_str):
    if not date_str:
        return None

    try:
        return datetime.strptime(date_str, "%d-%b-%Y")
    except:
        return None
    

def update_rto_record(record_id, result):

    extracted = result["extracted_data"]
    status_result = result["rto_status"]
    error = result["error_type"]

    reg_number = extracted.get("vehicle_no")
    reg_type = extracted.get("reg_type")
    reg_date = parse_regn_date(extracted.get("registration_date"))

    try:
        record_object_id = ObjectId(record_id)
    except:
        print("❌ Invalid Mongo ID:", record_id)
        return

    record = collection.find_one({"_id": record_object_id})

    if not record:
        print("❌ Record not found in DB:", record_id)
        return

    current_status = record.get("status")

    update_fields = {
        "rtoRegistrationReceiptStatus": status_result
    }

    # -------------------------------------------------
    # FIRST LOT
    # -------------------------------------------------
    if current_status == "Under 1st Lot Review":

        if status_result == "Approved":

            update_fields.update({
                "status": "Final Processing Done",
                "temporaryPermanent": "Permanent",
                "registrationNumber": reg_number,
                "regnDate": reg_date,
                "auditorRemarks1st": "Permanent",
                "firstLotApprovalStatus": "approved"
            })

        elif status_result == "Hold":

            if error == "CHASSIS MISMATCH":

                update_fields.update({
                    "status": "Rejected - Second Lot Pending",
                    "auditorRemarks1st": "Chassis Mismatch",
                    "firstLotApprovalStatus": "rejected"
                })

            elif error == "NAME MISMATCH":

                update_fields.update({
                    "status": "Rejected - Second Lot Pending",
                    "auditorRemarks1st": "Name mentioned on final certificate/tax receipt does not match with name mentioned on DCP.",
                    "firstLotApprovalStatus": "rejected"
                })

            elif error == "TEMP REGISTRATION":

                update_fields.update({
                    "status": "Rejected - Second Lot Pending",
                    "temporaryPermanent": "Temporary",
                    "auditorRemarks1st": "Uploaded document is temporary registration. Kindly upload VAHAN screenshot/Permanent Registration copy/Tax paid receipt.",
                    "firstLotApprovalStatus": "rejected"
                })

            elif error == "MISSING DOCUMENT":

                update_fields.update({
                    "status": "Rejected - Second Lot Pending",
                    "auditorRemarks1st": "Document not readable / Missing registration details",
                    "firstLotApprovalStatus": "rejected"
                })

        elif status_result == "Ineligible":

            update_fields.update({
                "status": "Rejected - Second Lot Pending",
                "auditorRemarks1st": "Document not readable / Missing registration details",
                "firstLotApprovalStatus": "rejected"
            })

    # -------------------------------------------------
    # FINAL LOT
    # -------------------------------------------------
    elif current_status == "Under Final Review":

        if status_result == "Approved":

            update_fields.update({
                "status": "Final Processing Done",
                "temporaryPermanent": "Permanent",
                "registrationNumber": reg_number,
                "regnDate": reg_date,
                "auditorRemarksFinal": "Permanent",
                "finalApprovalStatus": "approved"
            })

        elif status_result == "Hold":

            if error == "CHASSIS MISMATCH":

                update_fields.update({
                    "status": "Final Processing Done",
                    "auditorRemarksFinal": "Chassis Mismatch",
                    "finalApprovalStatus": "rejected"
                })

            elif error == "NAME MISMATCH":

                update_fields.update({
                    "status": "Final Processing Done",
                    "auditorRemarksFinal": "Name mentioned on final certificate/tax receipt does not match with name mentioned on DCP.",
                    "finalApprovalStatus": "rejected"
                })

            elif error == "TEMP REGISTRATION":

                update_fields.update({
                    "status": "Final Processing Done",
                    "temporaryPermanent": "Temporary",
                    "auditorRemarksFinal": "Uploaded document is temporary registration. Kindly upload VAHAN screenshot/Permanent Registration copy/Tax paid receipt.",
                    "finalApprovalStatus": "rejected"
                })

            elif error == "MISSING DOCUMENT":

                update_fields.update({
                    "status": "Final Processing Done",
                    "auditorRemarksFinal": "Document not readable / Missing registration details",
                    "finalApprovalStatus": "rejected"
                })

        elif status_result == "Ineligible":

            update_fields.update({
                "status": "Final Processing Done",
                "auditorRemarksFinal": "Document not readable / Missing registration details",
                "finalApprovalStatus": "rejected"
            })
    
    new_status = update_fields.get("status", current_status)

    status_history_entry = {
        "status": new_status,
        "changedAt": datetime.utcnow(),
        "changedBy": "system",
        "reason": error
    }


    collection.update_one(
        {"_id": record_object_id},
        {
            "$set": update_fields,
            "$push": {"statusHistory": status_history_entry}
        }
    )

    print("✅ Mongo record updated:", record_id)



def run_rto_worker():
    print("🚗 RTO Worker is running...")
    # print("RTO-Worker Queue: ", RTO_QUEUE_URL)

    pipeline = Phase1RTOPipeline()

    while True:
        try:
            response = sqs.receive_message(
                QueueUrl=RTO_QUEUE_URL,
                MaxNumberOfMessages=1,
                WaitTimeSeconds=10
            )
        except Exception as e:
            print(f"❌ Error receiving message: {e}")
            continue

        if "Messages" not in response:
            continue

        for message in response["Messages"]:
            try:
                body = json.loads(message["Body"])
                print("DEBUG Body:", body)

                bucket = body["bucket"]
                key = unquote(body["key"])

                # 🔎 Fetch S3 metadata
                head = s3.head_object(Bucket=bucket, Key=key)
                metadata = head.get("Metadata", {})

                record_id = metadata.get("recordid")
                chassis_number = metadata.get("chassisnumber")
                record = collection.find_one({"_id": ObjectId(record_id)})
                customer_name = record.get("customerName")
                print("Metadata: ", metadata)

                print("Record:", record_id)
                print("Chassis:", chassis_number)

                # Download file
                local_path = os.path.join(RTO_DOWNLOAD_DIR, os.path.basename(key))
                s3.download_file(bucket, key, local_path)

                print(f"Downloaded → {local_path}")

                # 🚀 Run RTO Processing
                result = pipeline.process_rto_pdf(
                    pdf_path=local_path,
                    record_id=record_id,
                    chassis_number=chassis_number,
                    customer_name=customer_name
                )

                update_rto_record(record_id, result)

                # Cleanup JSON audit file
                json_path = os.path.join("storage", "rto_results", f"{record_id}.json")

                if os.path.exists(json_path):
                    try:
                        os.remove(json_path)
                        print(f"🧹 Deleted JSON file → {json_path}")
                    except Exception as e:
                        print(f"⚠️ Failed to delete JSON file: {e}")

                # Delete message from SQS
                sqs.delete_message(
                    QueueUrl=RTO_QUEUE_URL,
                    ReceiptHandle=message["ReceiptHandle"]
                )

                print(f"✅ Deleted SQS message: {message['MessageId']}")

            except Exception as e:
                print(f"❌ Error processing RTO message: {e}")


if __name__ == "__main__":
    run_rto_worker()