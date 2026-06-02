# This module is being shifted to "services/infrastructure/mongo_service.py"
# If testing succeeds, then comment out this page, and also pdfprocessor.py


from pymongo import MongoClient
from bson import ObjectId
import os
from dotenv import load_dotenv

load_dotenv()

client = None
db = None
collection = None

def connect_to_mongo():
    global client, db, collection
    client = MongoClient(os.getenv("MONGO_URI"))
    db = client[os.getenv("MONGO_DB_NAME")]
    collection = db["salesrecords"]
    print("MongoDB connected")

def close_mongo():
    if client:
        client.close()

def update_sales_record(record_id, extracted_json, processing_pile=None):
    try:
        update_fields = {
            "extracted_data": extracted_json
        }

        if processing_pile:
            update_fields["processing_pile"] = processing_pile

        result = collection.update_one(
            { "_id": ObjectId(record_id) },
            { "$set": update_fields }
        )

        if result.matched_count == 0:
            print("⚠️ No Mongo record found")
        else:
            print("✅ Mongo updated")

    except Exception as e:
        print(f"❌ Mongo update failed: {e}")
