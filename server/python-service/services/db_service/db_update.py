# # services/db_service/db_update.py

# from psycopg2.extras import Json

# def update_customer_record(conn, cursor, json_data):
#     try:
#         filename = json_data.get("filename")

#         if not filename:
#             print("❌ Filename missing in JSON")
#             return False

#         cursor.execute(
#             """
#             UPDATE customersupdated SET
#                 customer_name = %s,
#                 dan = %s,
#                 tax_invoice = %s,
#                 cddn = %s,
#                 cedn_col = %s,
#                 aadhaar_col = %s,
#                 pan_col = %s,
#                 dl_col = %s,
#                 rc_col = %s,
#                 gstin_col = %s,
#                 relative_col = %s,
#                 supports_offered = %s
#             WHERE filename = %s
#             """,
#             (
#                 json_data.get("customer_name"),
#                 Json(json_data.get("dan")),
#                 Json(json_data.get("tax_invoice")),
#                 Json(json_data.get("cddn")),
#                 Json(json_data.get("cedn_col")),
#                 Json(json_data.get("aadhaar_col")),
#                 Json(json_data.get("pan_col")),
#                 Json(json_data.get("dl_col")),
#                 Json(json_data.get("rc_col")),
#                 Json(json_data.get("gstin_col")),
#                 Json(json_data.get("relative_col")),
#                 Json(json_data.get("supports_offered")),
#                 filename
#             )
#         )

#         conn.commit()

#         if cursor.rowcount == 0:
#             print("⚠️ No row updated")
#             return False

#         print(f"✅ DB updated for {filename}")
#         return True

#     except Exception as e:
#         conn.rollback()
#         print(f"❌ DB update failed: {e}")
#         return False



# services/db_service/db_update.py

from psycopg2.extras import Json

def update_customer_record(conn, cursor, json_data):
    try:
        document_id = json_data.get("document_id")

        if not document_id:
            print("❌ document_id missing in JSON")
            return False

        cursor.execute(
            """
            UPDATE customersupdated SET
                customer_name = %s,
                dan = %s,
                tax_invoice = %s,
                cddn = %s,
                cedn_col = %s,
                aadhaar_col = %s,
                pan_col = %s,
                dl_col = %s,
                rc_col = %s,
                gstin_col = %s,
                relative_col = %s,
                supports_offered = %s
            WHERE document_id = %s
            """,
            (
                json_data.get("customer_name"),
                Json(json_data.get("dan")),
                Json(json_data.get("tax_invoice")),
                Json(json_data.get("cddn")),
                Json(json_data.get("cedn_col")),
                Json(json_data.get("aadhaar_col")),
                Json(json_data.get("pan_col")),
                Json(json_data.get("dl_col")),
                Json(json_data.get("rc_col")),
                Json(json_data.get("gstin_col")),
                Json(json_data.get("relative_col")),
                Json(json_data.get("supports_offered")),
                document_id
            )
        )

        conn.commit()

        if cursor.rowcount == 0:
            print(f"⚠️ No row updated for document_id={document_id}")
            return False

        print(f"✅ DB updated for document_id={document_id}")
        return True

    except Exception as e:
        conn.rollback()
        print(f"❌ DB update failed: {e}")
        return False
