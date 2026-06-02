from pymongo import MongoClient
from bson import ObjectId
import os
from dotenv import load_dotenv

load_dotenv()

client = None
db = None
collection = "salesrecords"

def connect_to_mongo():
    global client, db, collection
    client = MongoClient(os.getenv("MONGO_URI"))
    db = client[os.getenv("MONGO_DB_NAME")]
    collection = db["salesrecords"]
    print("MongoDB connected")

def close_mongo():

    global client

    if client:
        client.close()

        print("MongoDB connection closed")

# -----------------------------------------
# FETCH SALES RECORD
# -----------------------------------------

def get_sales_record_by_chassis(
    chassis_number
):

    global collection

    try:

        record = collection.find_one({
            "chasisNumber": chassis_number
        })

        if not record:

            print(
                f"No Mongo record found for chassis:"
                f" {chassis_number}"
            )

            return None

        print(
            f"Mongo record found for chassis:"
            f" {chassis_number}"
        )

        return record

    except Exception as e:

        print(
            f"Mongo fetch failed: {str(e)}"
        )

        return None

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

# -----------------------------------------
# UPDATE VERIFICATION FIELDS
# -----------------------------------------

def update_verification_fields(
    record_id,
    final_extracted_json,
    verification_status_json,
    lot_type
):

    try:

        if lot_type == "first":

            retail_remark_field = (
                "retailTacticalRemarks1st"
            )

            exchange_remark_field = (
                "exchangeClaimRemarks1st"
            )

            loyalty_remark_field = (
                "loyaltyClaimRemarks1st"
            )

            corporate_remark_field = (
                "corporateClaimRemarks1st"
            )

        else:

            retail_remark_field = (
                "retailTacticalRemarksFinal"
            )

            exchange_remark_field = (
                "exchangeClaimRemarksFinal"
            )

            loyalty_remark_field = (
                "loyaltyClaimRemarksFinal"
            )

            corporate_remark_field = (
                "corporateClaimRemarksFinal"
            )

        update_fields = {

            "extracted_data":
                final_extracted_json,

            "customer_verification":
                verification_status_json.get(
                    "customer_verification"
                ),

            "vehicle_verification":
                verification_status_json.get(
                    "vehicle_verification"
                ),

            "document_verification":
                verification_status_json.get(
                    "document_verification"
                ),

            "verification_result":
                verification_status_json.get(
                    "verification_result",
                    {}
                ),

            retail_remark_field:
                verification_status_json
                .get(
                    "verification_result",
                    {}
                )
                .get(
                    "retail_claim_remark",
                    ""
                ),

            exchange_remark_field:
                verification_status_json
                .get(
                    "verification_result",
                    {}
                )
                .get(
                    "exchange_claim_remark",
                    ""
                ),
            
            loyalty_remark_field:
                verification_status_json
                .get(
                    "verification_result",
                    {}
                )
                .get(
                    "loyalty_claim_remark",
                    ""
                ),
            
            corporate_remark_field:
                verification_status_json
                .get(
                    "verification_result",
                    {}
                )
                .get(
                    "corporate_claim_remark",
                    ""
                ),
        }

        collection.update_one(

            {
                "_id": ObjectId(record_id)
            },

            {
                "$set": update_fields
            }
        )

        print(
            "Verification fields updated"
        )

    except Exception as e:

        print(
            f"Verification update failed: {str(e)}"
        )

# -----------------------------------------
# UPDATE CLAIM APPROVAL FIELDS
# -----------------------------------------

def update_claim_approval_fields(
    record_id,
    claim_approval_result,
    lot_type,
    success=False
):

    try:

        if lot_type == "first":

            retail_remark_field = (
                "retailTacticalRemarks1st"
            )

            loyalty_remark_field = (
                "loyaltyClaimRemarks1st"
            )

            corporate_remark_field = (
                "corporateClaimRemarks1st"
            )

            exchange_remark_field = (
                "exchangeClaimRemarks1st"
            )

        else:

            retail_remark_field = (
                "retailTacticalRemarksFinal"
            )

            loyalty_remark_field = (
                "loyaltyClaimRemarksFinal"
            )

            corporate_remark_field = (
                "corporateClaimRemarksFinal"
            )

            exchange_remark_field = (
                "exchangeClaimRemarksFinal"
            )

        update_fields = {

            "verification_status":
                "completed",

            "processing_pile":

                "automatic"

                if success

                else

                "manual",

            "retailClaimStatus":
                claim_approval_result
                .get(
                    "claim_statuses",
                    {}
                )
                .get(
                    "retailClaimStatus"
                ),

            "loyaltyClaimStatus":
                claim_approval_result
                .get(
                    "claim_statuses",
                    {}
                )
                .get(
                    "loyaltyClaimStatus"
                ),

            "corporateClaimStatus":
                claim_approval_result
                .get(
                    "claim_statuses",
                    {}
                )
                .get(
                    "corporateClaimStatus"
                ),

            "exchangeClaimStatus":
                claim_approval_result
                .get(
                    "claim_statuses",
                    {}
                )
                .get(
                    "exchangeClaimStatus"
                ),
            
            retail_remark_field:
                claim_approval_result
                .get(
                    "claim_remarks",
                    {}
                )
                .get(
                    "retail_claim_remark"
                ),

            loyalty_remark_field:
                claim_approval_result
                .get(
                    "claim_remarks",
                    {}
                )
                .get(
                    "loyalty_claim_remark"
                ),

            corporate_remark_field:
                claim_approval_result
                .get(
                    "claim_remarks",
                    {}
                )
                .get(
                    "corporate_claim_remark"
                ),

            exchange_remark_field:
                claim_approval_result
                .get(
                    "claim_remarks",
                    {}
                )
                .get(
                    "exchange_claim_remark"
                ),
        }

        # =====================================
        # SUCCESS CASE
        # =====================================

        if success:

            update_fields[
                "claim_verification"
            ] = "completed"

            update_fields[
                "approved_claims"
            ] = claim_approval_result.get(
                "approved_claims",
                {}
            )

        # =====================================
        # FAILURE CASE
        # =====================================

        else:

            update_fields[
                "claim_verification"
            ] = "pending"

        collection.update_one(

            {
                "_id": ObjectId(record_id)
            },

            {
                "$set": update_fields
            }
        )

        print(
            "Claim approval fields updated"
        )

    except Exception as e:

        print(
            f"Claim update failed: {str(e)}"
        )

def get_tactical_rules_by_model(model):

    global db

    tactical_rules_collection = db[
        "tacticalrules"
    ]

    rules = list(

        tactical_rules_collection.find({

            "model": {

                "$regex": f"{model}$",

                "$options": "i"
            }
        })
    )

    return rules