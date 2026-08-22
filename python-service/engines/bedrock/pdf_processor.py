
import os
import json
import base64
import traceback
import time
import boto3

from engines.bedrock.infrastructure.mongo_service import (
    connect_to_mongo,
    close_mongo,
    get_sales_record_by_chassis,
    update_verification_fields,
    update_claim_approval_fields
)

from engines.bedrock.claim_approver import (
    approve_claim
)

from engines.bedrock.cleanup_service.cleanup_service import (
    CleanupService
)

# -----------------------------------
# AWS BEDROCK CONFIG
# -----------------------------------
# Module-level bedrock client + hardcoded MODEL_ID are intentionally NOT
# defined here. Both are built inside process_pdf() using per-request
# credentials so concurrent workers cannot leak creds via os.environ and
# so we do not pin to the first request's creds for the process lifetime.

DEFAULT_TEXT_MODEL_ID = "global.anthropic.claude-opus-4-7"

# -----------------------------------
# TARGET DOCUMENT TYPES
# -----------------------------------

TARGET_DOCUMENTS = [

    "delivery_acknowledgement_note",

    "sales_tax_invoice",

    "customer_discount_declaration_note",

    "registration_certificate",

    "customer_exchange_declaration_note",

    "aadhaar",

    "pan",

    "driving_license",

    "passport",

    "form_29",

    "form_30",

    "gstin_registration_certificate",

    "udyam_certificate",

    "csd_id",

    "leasing_purchase_order",

    "lawyer_card",

    "architect_card",

    "vw_employee_card",

    "doctor_card",

    "ca_card",

    "corporate_payslip",

    "corporate_identity_card",

    "unknown"
]

# -----------------------------------
# DOCUMENT KEY MAPPING
# -----------------------------------

DOCUMENT_KEY_MAPPING = {

    # Vehicle Documents
    "sales_tax_invoice": "tax_invoice",

    "delivery_acknowledgement_note": "dan",

    "customer_discount_declaration_note": "cddn",

    # KYC Documents
    "aadhaar": "aadhaar",

    "pan": "pan",

    "driving_license": "dl",

    "passport": "passport",

    # Exchange / Loyalty Documents
    "customer_exchange_declaration_note": "cedn",

    "registration_certificate": "rc",

    "form_29": "form_29",

    "form_30": "form_30",

    # Corporate Documents
    "gstin_registration_certificate":
        "gstin_registration_certificate",

    "udyam_certificate":
        "udyam_certificate",

    "csd_id":
        "csd_id",

    "leasing_purchase_order":
        "leasing_purchase_order",

    "lawyer_card":
        "lawyer_card",

    "architect_card":
        "architect_card",

    "doctor_card":
        "doctor_card",

    "ca_card":
        "ca_card",

    "vw_employee_card":
        "vw_employee_card",

    "corporate_payslip":
        "corporate_payslip",

    "corporate_identity_card":
        "corporate_identity_card"
}

# -----------------------------------
# STANDARDIZE FINAL JSON
# -----------------------------------

def standardize_verification_output(
    verification_result,
    guidelines=None
):
    """Group Claude's flat 'documents_found' list into category-keyed sections.

    When `guidelines` is provided, sections + mapping come from admin data.
    Otherwise falls back to the hardcoded legacy layout below.
    """

    documents = verification_result.get(
        "documents_found",
        []
    )

    summary = verification_result.get(
        "summary",
        {}
    )

    # -----------------------------------
    # CREATE LOOKUP
    # -----------------------------------

    document_lookup = {}

    # Choose the llmTypeName -> internal-key map: guidelines-derived if
    # provided, otherwise the legacy hardcoded one.
    if guidelines:
        from engines.bedrock.prompt_builder import build_document_key_mapping
        active_mapping = build_document_key_mapping(guidelines.get("documents") or [])
    else:
        active_mapping = DOCUMENT_KEY_MAPPING

    for doc in documents:

        document_type = doc.get(
            "document_type"
        )

        mapped_key = active_mapping.get(
            document_type
        )

        if mapped_key:

            document_lookup[mapped_key] = doc

    # ── Guidelines-driven grouping ──────────────────────────────────────
    if guidelines:
        categories = guidelines.get("categories") or []
        docs_defs = guidelines.get("documents") or []
        # Build { category_key: [document.key in guideline order] }
        cat_to_keys = {c.get("key"): [] for c in categories}
        for d in sorted(docs_defs, key=lambda x: x.get("order", 100)):
            cat = d.get("category")
            if cat in cat_to_keys:
                cat_to_keys[cat].append(d.get("key"))

        final_extracted_json = {
            cat.get("key"): {} for cat in categories
        }
        final_extracted_json["summary"] = summary

        for cat_key, keys in cat_to_keys.items():
            for k in keys:
                if k in document_lookup:
                    final_extracted_json[cat_key][k] = document_lookup[k]

        return final_extracted_json

    # -----------------------------------
    # FINAL STRUCTURED JSON
    # -----------------------------------

    final_extracted_json = {

        "vehicle_documents": {},

        "kyc_documents": {},

        "exchange_loyalty_documents": {},

        "corporate_documents": {},

        "summary": summary
    }

    # -----------------------------------
    # VEHICLE DOCUMENTS
    # -----------------------------------

    vehicle_sequence = [
        "tax_invoice",
        "dan",
        "cddn"
    ]

    for key in vehicle_sequence:

        if key in document_lookup:

            final_extracted_json[
                "vehicle_documents"
            ][key] = document_lookup[key]

    # -----------------------------------
    # KYC DOCUMENTS
    # -----------------------------------

    kyc_sequence = [
        "aadhaar",
        "pan",
        "dl",
        "passport"
    ]

    for key in kyc_sequence:

        if key in document_lookup:

            final_extracted_json[
                "kyc_documents"
            ][key] = document_lookup[key]

    # -----------------------------------
    # EXCHANGE / LOYALTY DOCUMENTS
    # -----------------------------------

    exchange_sequence = [
        "cedn",
        "rc",
        "form_29",
        "form_30"
    ]

    for key in exchange_sequence:

        if key in document_lookup:

            final_extracted_json[
                "exchange_loyalty_documents"
            ][key] = document_lookup[key]

    # -----------------------------------
    # CORPORATE DOCUMENTS
    # -----------------------------------

    corporate_sequence = [

        "gstin_registration_certificate",

        "udyam_certificate",

        "csd_id",

        "leasing_purchase_order",

        "lawyer_card",

        "architect_card",

        "doctor_card",

        "ca_card",

        "vw_employee_card",

        "corporate_payslip",

        "corporate_identity_card"
    ]

    for key in corporate_sequence:

        if key in document_lookup:

            final_extracted_json[
                "corporate_documents"
            ][key] = document_lookup[key]

    return final_extracted_json


# -----------------------------------
# BUILD VERIFICATION STATUS JSON
# -----------------------------------

def build_verification_status_json(
    final_extracted_json,
    mongo_record
):

    # -----------------------------------
    # EXTRACT SECTIONS
    # -----------------------------------

    vehicle_documents = final_extracted_json.get(
        "vehicle_documents",
        {}
    )

    kyc_documents = final_extracted_json.get(
        "kyc_documents",
        {}
    )

    exchange_documents = final_extracted_json.get(
        "exchange_loyalty_documents",
        {}
    )

    corporate_documents = final_extracted_json.get(
        "corporate_documents",
        {}
    )

    # -----------------------------------
    # DEFAULT OUTPUT
    # -----------------------------------

    verification_json = {

        "customer_verification": "invalid",

        "vehicle_verification": "inconsistent",

        "document_verification": "pending",

        "verification_result": {

            "customer_verification_result": "",

            "vehicle_verification_result": "",

            "document_verification_result": "",

            "exchange_eligibility": False,

            "loyalty_eligibility": False,

            "corporate_eligibility": False,

            "claim_eligibility": False,

            "retail_claim_remark": "",

            "exchange_claim_remark": "",

            "loyalty_claim_remark": "",

            "corporate_claim_remark": ""

        }
    }

    # =========================================================
    # CUSTOMER VERIFICATION
    # =========================================================

    customer_verified = False

    for kyc_doc_name, kyc_doc in kyc_documents.items():

        if kyc_doc.get("customer_name_match") == True:

            verification_json[
                "customer_verification"
            ] = "valid"

            verification_json[
                "verification_result"
            ][
                "customer_verification_result"
            ] = (
                f"Customer Verified via "
                f"{kyc_doc_name}"
            )

            customer_verified = True

            break

    if not kyc_documents:

        verification_json[
            "verification_result"
        ][
            "customer_verification_result"
        ] = (
            "No KYC Document found, please update the PDF"
        )
    
    elif not customer_verified:

        verification_json[
            "verification_result"
        ][
            "customer_verification_result"
        ] = (
            "Customer name mismatch in KYC documents"
        )

    dan = vehicle_documents.get(
        "dan",
        {}
    )

    tax_invoice = vehicle_documents.get(
        "tax_invoice",
        {}
    )

    cddn = vehicle_documents.get(
        "cddn",
        {}
    )

    # # -----------------------------------
    # # DOCUMENT PRESENCE
    # # -----------------------------------

    dan_present = bool(dan)

    tax_invoice_present = bool(tax_invoice)

    cddn_present = bool(cddn)

    # -----------------------------------
    # DAN STAMP/SIGN
    # -----------------------------------


    dan_stamp = dan.get(
        "dealer_stamp_present",
        False
    )

    dan_sign = (

        dan.get(
            "dealer_signature_present",
            False
        )

        or

        dan.get(
            "customer_signature_present",
            False
        )
    )

    dan_valid = dan_stamp and dan_sign

    # -----------------------------------
    # TAX INVOICE STAMP/SIGN
    # -----------------------------------

    tax_stamp = tax_invoice.get(
        "dealer_stamp_present",
        False
    )

    tax_sign = (

        tax_invoice.get(
            "dealer_signature_present",
            False
        )

        or

        tax_invoice.get(
            "customer_signature_present",
            False
        )
    )

    tax_valid = tax_stamp and tax_sign

    # -----------------------------------
    # CDDN STAMP/SIGN
    # -----------------------------------

    cddn_stamp = cddn.get(
        "dealer_stamp_present",
        False
    )

    cddn_sign = (

        cddn.get(
            "dealer_signature_present",
            False
        )

        or

        cddn.get(
            "customer_signature_present",
            False
        )
    )

    cddn_valid = cddn_stamp and cddn_sign

    # =========================================================
    # VEHICLE VERIFICATION
    # =========================================================

    dan_vin = dan.get(
        "vin_match",
        False
    )

    tax_invoice_vin = tax_invoice.get(
        "vin_match",
        False
    )

    # ---------------------------------------------------------
    # DAN SUCCESS
    # ---------------------------------------------------------

    dan_vehicle_valid = (

        dan_present
        and
        dan_valid
        and
        dan_vin
    )

    # ---------------------------------------------------------
    # TAX INVOICE SUCCESS
    # ---------------------------------------------------------

    tax_vehicle_valid = (

        tax_invoice_present
        and
        tax_valid
        and
        tax_invoice_vin
    )

    cddn_vehicle_valid = (

        cddn_present
        and
        cddn_valid
    )

    # ---------------------------------------------------------
    # FINAL VEHICLE VERIFICATION
    # ---------------------------------------------------------

    if (
        dan_vehicle_valid
        or
        tax_vehicle_valid
        or
        cddn_vehicle_valid
    ):

        verification_json[
            "vehicle_verification"
        ] = "valid"

        valid_documents = []

        if dan_vehicle_valid:
            valid_documents.append("DAN")

        if tax_vehicle_valid:
            valid_documents.append("Tax Invoice")

        if cddn_vehicle_valid:
            valid_documents.append("CDDN")

        verification_json[
            "verification_result"
        ][
            "vehicle_verification_result"
        ] = (
            ", ".join(valid_documents)
            + " valid"
        )

    # ---------------------------------------------------------
    # FAILURE CASES
    # ---------------------------------------------------------

    else:

        if ( not dan_present and not tax_invoice_present and not cddn_present):

            verification_json[
                "verification_result"
            ][
                "vehicle_verification_result"
            ] = (
                "DAN, Tax Invoice and CDDN not found"
            )

        elif dan_present and not dan_vin:

            verification_json[
                "verification_result"
            ][
                "vehicle_verification_result"
            ] = (
                "DAN VIN mismatch"
            )

        elif tax_invoice_present and not tax_invoice_vin:

            verification_json[
                "verification_result"
            ][
                "vehicle_verification_result"
            ] = (
                "Tax Invoice VIN mismatch"
            )

        elif cddn_present and not cddn_valid:

            verification_json[
                "verification_result"
            ][
                "vehicle_verification_result"
            ] = (
                "CDDN stamp/sign missing"
            )

        else:

            verification_json[
                "verification_result"
            ][
                "vehicle_verification_result"
            ] = (
                "Vehicle verification failed. Please check manually"
            )

    # # -----------------------------------
    # # VIN MATCH CHECKS
    # # -----------------------------------

    # tax_invoice_vin = tax_invoice.get(
    #     "vin_match",
    #     False
    # )

    # dan_vin = dan.get(
    #     "vin_match",
    #     False
    # )

    # # -----------------------------------
    # # DAN ABSENT
    # # -----------------------------------

    # if not dan_present:

    #     verification_json[
    #         "verification_result"
    #     ][
    #         "vehicle_verification_result"
    #     ] = "DAN not found"

    # # -----------------------------------
    # # TAX INVOICE ABSENT
    # # -----------------------------------

    # elif not tax_invoice_present:

    #     verification_json[
    #         "verification_result"
    #     ][
    #         "vehicle_verification_result"
    #     ] = "Tax Invoice not found"

    # # -----------------------------------
    # # BOTH PRESENT + VALID
    # # -----------------------------------

    # elif tax_invoice_vin and dan_vin:

    #     verification_json[
    #         "vehicle_verification"
    #     ] = "valid"

    #     verification_json[
    #         "verification_result"
    #     ][
    #         "vehicle_verification_result"
    #     ] = (
    #         "Vehicle Data consistent"
    #     )

    # # -----------------------------------
    # # VIN MISMATCH
    # # -----------------------------------

    # else:

    #     verification_json[
    #         "verification_result"
    #     ][
    #         "vehicle_verification_result"
    #     ] = (
    #         "VIN mismatch between "
    #         "DAN and Tax Invoice"
    #     )

    # =========================================================
    # DOCUMENT VERIFICATION
    # =========================================================

    # cddn = vehicle_documents.get(
    #     "cddn",
    #     {}
    # )

    # -----------------------------------
    # DOCUMENT PRESENCE
    # -----------------------------------

    dan_present = bool(dan)

    tax_invoice_present = bool(
        tax_invoice
    )

    cddn_present = bool(cddn)

    # -----------------------------------
    # DAN STAMP/SIGN
    # -----------------------------------

    # dan_stamp = dan.get(
    #     "dealer_stamp_present",
    #     False
    # )

    # dan_sign = (

    #     dan.get(
    #         "dealer_signature_present",
    #         False
    #     )

    #     or

    #     dan.get(
    #         "customer_signature_present",
    #         False
    #     )
    # )

    # dan_valid = dan_stamp and dan_sign

    # -----------------------------------
    # TAX INVOICE STAMP/SIGN
    # -----------------------------------

    # tax_stamp = tax_invoice.get(
    #     "dealer_stamp_present",
    #     False
    # )

    # tax_sign = (

    #     tax_invoice.get(
    #         "dealer_signature_present",
    #         False
    #     )

    #     or

    #     tax_invoice.get(
    #         "customer_signature_present",
    #         False
    #     )
    # )

    # tax_valid = tax_stamp and tax_sign

    # -----------------------------------
    # CDDN STAMP/SIGN
    # -----------------------------------

    cddn_stamp = cddn.get(
        "dealer_stamp_present",
        False
    )

    cddn_sign = (

        cddn.get(
            "dealer_signature_present",
            False
        )

        or

        cddn.get(
            "customer_signature_present",
            False
        )
    )

    cddn_valid = cddn_stamp and cddn_sign

    # -----------------------------------
    # DEFAULT
    # -----------------------------------

    document_verified = False

    # =========================================================
    # DAN ABSENT
    # =========================================================

    if not dan_present:

        verification_json[
            "verification_result"
        ][
            "document_verification_result"
        ] = "DAN not found"

    # =========================================================
    # DAN PRESENT BUT SIGN/STAMP ABSENT
    # =========================================================

    elif not dan_valid:

        verification_json[
            "verification_result"
        ][
            "document_verification_result"
        ] = (
            "Stamp and Sign Absent on DAN"
        )

    # =========================================================
    # TAX INVOICE PRESENT + VALID
    # =========================================================

    elif tax_invoice_present and tax_valid:

        document_verified = True

        verification_json[
            "verification_result"
        ][
            "document_verification_result"
        ] = (
            "Stamp Sign Present on "
            "DAN and Tax Invoice"
        )

    # =========================================================
    # TAX INVOICE ABSENT
    # =========================================================

    elif not tax_invoice_present:

        # -----------------------------------
        # CDDN PRESENT + VALID
        # -----------------------------------

        if cddn_present and cddn_valid:

            document_verified = True

            verification_json[
                "verification_result"
            ][
                "document_verification_result"
            ] = (
                "Stamp Sign found on "
                "DAN and CDDN"
            )

        # -----------------------------------
        # CDDN PRESENT BUT INVALID
        # -----------------------------------

        elif cddn_present and not cddn_valid:

            verification_json[
                "verification_result"
            ][
                "document_verification_result"
            ] = (
                "Stamp Sign found on "
                "DAN but not on CDDN"
            )

        # -----------------------------------
        # CDDN ABSENT
        # -----------------------------------

        else:

            verification_json[
                "verification_result"
            ][
                "document_verification_result"
            ] = (
                "Tax Invoice or CDDN absent"
            )

    # =========================================================
    # TAX INVOICE PRESENT BUT INVALID
    # =========================================================

    elif tax_invoice_present and not tax_valid:

        # -----------------------------------
        # CDDN PRESENT + VALID
        # -----------------------------------

        if cddn_present and cddn_valid:

            document_verified = True

            verification_json[
                "verification_result"
            ][
                "document_verification_result"
            ] = (
                "Stamp Sign found on "
                "DAN and CDDN"
            )

        # -----------------------------------
        # CDDN PRESENT BUT INVALID
        # -----------------------------------

        else:

            verification_json[
                "verification_result"
            ][
                "document_verification_result"
            ] = (
                "Stamp Sign found on "
                "DAN but not on CDDN"
            )

    # =========================================================
    # FINAL DOCUMENT STATUS
    # =========================================================

    if document_verified:

        verification_json[
            "document_verification"
        ] = "completed"

    # =========================================================
    # CLAIM ELIGIBILITY
    # =========================================================

    if (
        verification_json[
            "customer_verification"
        ] == "valid"

        and

        verification_json[
            "vehicle_verification"
        ] == "valid"
    ):

        verification_json[
            "verification_result"
        ][
            "claim_eligibility"
        ] = True

    # =========================================================
    # RETAIL CLAIM REMARK
    # =========================================================

    if verification_json[
        "verification_result"
    ][
        "claim_eligibility"
    ]:

        verification_json[
            "verification_result"
        ][
            "retail_claim_remark"
        ] = "Approved"

    # ---------------------------------------------------------
    # CUSTOMER VERIFICATION FAILED
    # ---------------------------------------------------------

    elif (
        verification_json[
            "customer_verification"
        ] != "valid"
    ):

        customer_result = (
            verification_json[
                "verification_result"
            ][
                "customer_verification_result"
            ]
        )

        # NO KYC DOCUMENTS
        if (
            "No KYC Document found"
            in
            customer_result
        ):

            verification_json[
                "verification_result"
            ][
                "retail_claim_remark"
            ] = (
                "Incomplete Claim Documentation - Kindly attach Customer KYC Documents like Aadhaar, PAN, DL, Passport, etc."
            )

        # NAME MISMATCH
        else:

            verification_json[
                "verification_result"
            ][
                "retail_claim_remark"
            ] = (
                "Mismatch in Document - The given KYC documents do not match the customer. Please attach valid customer KYC Documents"
            )

    # ---------------------------------------------------------
    # VEHICLE VERIFICATION FAILED
    # ---------------------------------------------------------

    elif (
        verification_json[
            "vehicle_verification"
        ] != "valid"
    ):

        verification_json[
            "verification_result"
        ][
            "retail_claim_remark"
        ] = (
            "Incomplete Claim Documentation - DAN, Tax Invoice or CDDN is not found or invalid. Please upload the valid documents for showing the discounts"
        )

    # =========================================================
    # SECONDARY ELIGIBILITY CHECKS
    # =========================================================

    claim_eligible = verification_json[
        "verification_result"
    ][
        "claim_eligibility"
    ]

    if claim_eligible:

        # =====================================================
        # LOYALTY ELIGIBILITY
        # =====================================================

        loyalty_claim = mongo_record.get(
            "loyaltyClaim",
            ""
        )

        if loyalty_claim == "Yes":

            # -----------------------------------
            # RC PRESENT
            # -----------------------------------

            if exchange_documents.get("rc"):

                verification_json[
                    "verification_result"
                ][
                    "loyalty_eligibility"
                ] = True

                verification_json[
                    "verification_result"
                ][
                    "loyalty_claim_remark"
                ] = "Approved"

            # -----------------------------------
            # RC ABSENT
            # -----------------------------------

            else:

                verification_json[
                    "verification_result"
                ][
                    "loyalty_claim_remark"
                ] = (
                    "Incomplete Loyalty Documentation Provided - Kindly attach Loyalty RC"
                )

        # =====================================================
        # EXCHANGE ELIGIBILITY
        # =====================================================

        exchange_claim = mongo_record.get(
            "exchangeClaim",
            ""
        )

        if exchange_claim == "Yes":

            required_exchange_documents = {

                "cedn": "Customer Exchange Declaration Note",

                "rc": "Registration Certificate",

                "form_29": "Form 29",

                "form_30": "Form 30"
            }

            missing_exchange_documents = []

            # -------------------------------------------------
            # CEDN SIGN / STAMP VALIDATION
            # -------------------------------------------------

            cedn = exchange_documents.get(
                "cedn",
                {}
            )

            cedn_present = bool(cedn)

            cedn_stamp = cedn.get(
                "dealer_stamp_present",
                False
            )

            cedn_sign = (

                cedn.get(
                    "dealer_signature_present",
                    False
                )

                or

                cedn.get(
                    "customer_signature_present",
                    False
                )
            )

            cedn_valid = (
                cedn_stamp
                and
                cedn_sign
            )

            # -------------------------------------------------
            # INVALID CEDN
            # -------------------------------------------------

            if cedn_present and not cedn_valid:

                verification_json[
                    "verification_result"
                ][
                    "exchange_eligibility"
                ] = False

                verification_json[
                    "verification_result"
                ][
                    "exchange_claim_remark"
                ] = (
                    "Invalid Exchange Documentation - "
                    "Stamp/Sign Not present on CEDN"
                )

            else:

                # -----------------------------------
                # CHECK MISSING DOCUMENTS
                # -----------------------------------

                for doc_key, doc_label in (
                    required_exchange_documents.items()
                ):

                    if not exchange_documents.get(doc_key):

                        missing_exchange_documents.append(
                            doc_label
                        )

                # -----------------------------------
                # ALL DOCUMENTS PRESENT
                # -----------------------------------

                if len(missing_exchange_documents) == 0:

                    verification_json[
                        "verification_result"
                    ][
                        "exchange_eligibility"
                    ] = True

                    verification_json[
                        "verification_result"
                    ][
                        "exchange_claim_remark"
                    ] = "Approved"

                # -----------------------------------
                # DOCUMENTS MISSING
                # -----------------------------------

                else:

                    missing_docs_string = ", ".join(
                        missing_exchange_documents
                    )

                    verification_json[
                        "verification_result"
                    ][
                        "exchange_claim_remark"
                    ] = (
                        "Incomplete Exchange Documentation provided - Kindly attach "
                        f"{missing_docs_string}"
                    )
        # =====================================================
        # CORPORATE ELIGIBILITY
        # =====================================================

        corporate_claim = mongo_record.get(
            "corporateClaim",
            ""
        )

        if corporate_claim == "Yes":

            corporate_type = str(
                    mongo_record.get(
                        "corporateType",
                        ""
                    )
                ).lower()
            
            required_documents = []

            required_document_labels = []

            if "msme" in corporate_type:

                required_documents = [
                    "gstin_registration_certificate", "udyam_certificate"
                ]

                required_document_labels = [
                    "GSTIN Registration Certificate", "Udyam Certificate"
                ]
            
            elif "professional" in corporate_type:
                required_documents = [ 
                    "lawyer_card", "architect_card", "doctor_card", "ca_card"
                ]

                required_document_labels = [ 
                    "Lawyer Certificate", "Architect Certificate", "Doctor Certificate", "CA Certificate"
                ]
            
            elif "savwipl" in corporate_type:
                required_documents = [
                    "vw_employee_card"
                ]

                required_document_labels = [
                    "VW Employee Card"
                ]

            elif "canteen stores department" in corporate_type:
                required_documents = [
                    "csd_id"
                ]

                required_document_labels = [
                    "CSD ID"
                ]
            
            elif "leasing" in corporate_type:
                required_documents = [
                    "leasing_purchase_order"
                ]

                required_document_labels = [
                    "Leasing Purchase Order"
                ]

            else:
                required_documents = [

                    "corporate_identity_card",

                    "corporate_payslip"
                ]

                required_document_labels = [

                    "Corporate Identity Card",

                    "Corporate Payslip"
                ]

            document_found = False

            for doc_key in required_documents:

                if corporate_documents.get(doc_key):

                    document_found = True

                    break
            
            if document_found:

                verification_json[
                    "verification_result"
                ][
                    "corporate_eligibility"
                ] = True

                verification_json[
                    "verification_result"
                ][
                    "corporate_claim_remark"
                ] = "Approved"

            else:

                required_docs_string = ", ".join(
                    required_document_labels
                )

                verification_json[
                    "verification_result"
                ][
                    "corporate_claim_remark"
                ] = (
                    "Incomplete Corporate Documentation - Kindly attach "
                    f"{required_docs_string}"
                )

    return verification_json

# -----------------------------------
# MAIN PDF PROCESSOR
# -----------------------------------

def process_pdf(
    pdf_path,
    metadata,
    lot_type,
    guidelines=None,
    bedrock_client=None,
    aws_access_key_id=None,
    aws_secret_access_key=None,
    aws_region=None,
    text_model_id=None,
):
    """Process a PDF through Bedrock.

    Args:
      pdf_path:    absolute path to the PDF file on disk.
      metadata:    dict, must contain 'chassis_number'.
      lot_type:    'first' | 'final'.
      guidelines:  optional DocumentGuidelines JSON. When provided, the LLM
                   prompt is built from it and standardize_verification_output
                   uses its categories. When None, falls back to the legacy
                   hardcoded prompt and TARGET_DOCUMENTS.
      bedrock_client: an already-constructed boto3 bedrock-runtime client.
                   If None, one is built from the aws_* args below. Callers
                   should prefer passing an explicit client so credentials
                   never touch os.environ.
      aws_access_key_id / aws_secret_access_key / aws_region: fallback creds
                   used only when bedrock_client is None.
      text_model_id: Bedrock model ID for the text/document call. Defaults
                   to DEFAULT_TEXT_MODEL_ID. Read from arg (never env) so
                   concurrent workers cannot race on os.environ.
    """
    cleanup_service = CleanupService()

    # Build a per-request Bedrock client if the caller did not pass one.
    if bedrock_client is None:
        if not aws_access_key_id or not aws_secret_access_key:
            raise Exception(
                "process_pdf requires either bedrock_client or "
                "aws_access_key_id + aws_secret_access_key."
            )
        bedrock_client = boto3.client(
            service_name="bedrock-runtime",
            region_name=aws_region or "ap-south-1",
            aws_access_key_id=aws_access_key_id,
            aws_secret_access_key=aws_secret_access_key,
        )

    active_model_id = text_model_id or DEFAULT_TEXT_MODEL_ID

    try:

        print("\n===== PDF PROCESSING STARTED =====\n")

        print(f"PDF Path: {pdf_path}")

        print(f"Metadata: {metadata}")

        if guidelines:
            print(
                f"Guidelines: {len(guidelines.get('documents') or [])} documents, "
                f"{len(guidelines.get('categories') or [])} categories"
            )

        # -----------------------------------
        # CONNECT MONGO
        # -----------------------------------

        connect_to_mongo()

        chassis_number = metadata.get(
            "chassis_number"
        )

        mongo_record = (
            get_sales_record_by_chassis(
                chassis_number
            )
        )

        if not mongo_record:

            raise Exception(
                f"No Mongo record found for "
                f"chassis: {chassis_number}"
            )

        customer_name = mongo_record.get(
            "customerName",
            ""
        )

        print("\n===== MONGO RECORD =====\n")

        print(
            f"Customer Name: {customer_name}"
        )

        print(
            f"Chassis Number: {chassis_number}"
        )

        # -----------------------------------
        # READ PDF
        # -----------------------------------

        with open(pdf_path, "rb") as pdf_file:

            pdf_bytes = pdf_file.read()

            pdf_size_mb = round(
                len(pdf_bytes) / (1024 * 1024),
                2
            )

            print(
                f"PDF Size: {pdf_size_mb} MB"
            )

        encoded_pdf = base64.b64encode(
            pdf_bytes
        ).decode("utf-8")

        # -----------------------------------
        # BUILD PROMPT
        # -----------------------------------
        # When admin-defined guidelines are provided, use the dynamic builder
        # so the prompt reflects the current DocumentGuidelines singleton.
        # Otherwise fall through to the legacy hardcoded prompt below.

        if guidelines:
            from engines.bedrock.prompt_builder import build_prompt
            prompt = build_prompt(customer_name, chassis_number, guidelines)
        else:
            prompt = f"""
Analyze the attached PDF document.

MongoDB Record:

Customer Name:
{customer_name}

Chassis Number:
{chassis_number}

Tasks:

1. Identify all document types present in the PDF.

Possible document types:

{TARGET_DOCUMENTS}

2. For vehicle documents:
- delivery_acknowledgement_note
- sales_tax_invoice
- customer_discount_declaration_note
- customer_exchange_declaration_note

Extract:
- customer name
- VIN/chassis number

Validate:
- approximate customer name match
- approximate VIN match

3. For customer KYC documents:
- aadhaar
- pan
- driving_license
- passport

Check if customer name matches MongoDB customer.

4. For DAN, Tax Invoice, CDDN, CEDN:
Check:
- customer signature present
- dealer signature present
- dealer stamp present

IMPORTANT FOR sales_tax_invoice:

The sales_tax_invoice document may sometimes span across two continuous pages in the PDF.

The first page may contain invoice details while the second page may contain:
- terms and conditions
- dealer stamp
- dealer signature
- customer signature

When analyzing sales_tax_invoice:
- always check both continuous pages belonging to the same invoice
- if signatures or stamps are not found on the first page, check the second page before deciding
- do not mark stamp/signature as absent unless both pages have been checked

If a document continues onto the next page, treat both pages as part of the same document instead of separate documents.

5. For corporate documents:
Identify corporate document type if present.

6. For exchange documents:
Identify:
- registration_certificate
- form_29
- form_30
- customer_exchange_declaration_note

7. For CDDN documents extract:
- document_retail_amount
- document_loyalty_amount
- document_corporate_amount

8. For CEDN documents extract:
- document_exchange_amount

9. If amounts are not present, return 0.

10. Approximate matching is allowed.
Minor OCR mistakes are acceptable.

11. Return STRICTLY VALID JSON ONLY.
Do not return markdown.
Do not return explanation text.

Expected JSON format:

{{
    "documents_found": [

        {{
            "document_type": "",

            "customer_name_extracted": "",

            "vin_extracted": "",

            "customer_name_match": false,

            "vin_match": false,

            "dealer_stamp_present": false,

            "dealer_signature_present": false,

            "customer_signature_present": false,

            "overall_validation": false,

            "document_retail_amount": 0,

            "document_loyalty_amount": 0,

            "document_corporate_amount": 0,

            "document_exchange_amount": 0
        }}
    ],

    "summary": {{

        "customer_verification": "",

        "vehicle_verification": "",

        "document_verification": "",

        "exchange_documents_found": [],

        "corporate_documents_found": [],

        "overall_status": ""
    }}
}}
"""

        # -----------------------------------
        # BEDROCK REQUEST
        # -----------------------------------

        request_body = {

            "anthropic_version":
                "bedrock-2023-05-31",

            "max_tokens": 4000,
            # temperature / top_p omitted — Claude Opus 4.7 rejects
            # sampling params outside its defaults.

            "messages": [

                {
                    "role": "user",

                    "content": [

                        {
                            "type": "document",

                            "source": {

                                "type": "base64",

                                "media_type":
                                    "application/pdf",

                                "data":
                                    encoded_pdf
                            }
                        },

                        {
                            "type": "text",

                            "text": prompt
                        }
                    ]
                }
            ]
        }

        print(
            "\nSending PDF to Claude..."
        )

        max_retries = 3

        response = None

        for attempt in range(max_retries):

            try:

                print(
                    f"\nClaude Request Attempt: "
                    f"{attempt + 1}"
                )

                response = (
                    bedrock_client.invoke_model(
                        modelId=active_model_id,
                        body=json.dumps(
                            request_body
                        )
                    )
                )

                break

            except Exception as invoke_error:

                print(
                    f"\nClaude Invoke Failed: "
                    f"{str(invoke_error)}"
                )

                if attempt < max_retries - 1:

                    wait_time = (attempt + 1) * 5

                    print(
                        f"Retrying in {wait_time} seconds..."
                    )

                    time.sleep(wait_time)

                else:

                    raise invoke_error

        response_body = json.loads(
            response["body"].read()
        )

        raw_text = response_body[
            "content"
        ][0]["text"]

        # -----------------------------------
        # CLEAN JSON
        # -----------------------------------

        raw_text = raw_text.strip()

        # Remove markdown wrappers
        raw_text = raw_text.replace(
            "```json",
            ""
        )

        raw_text = raw_text.replace(
            "```",
            ""
        )

        # Extract only JSON portion
        json_start = raw_text.find("{")

        json_end = raw_text.rfind("}")

        if json_start == -1 or json_end == -1:

            raise Exception(
                "No valid JSON found in Claude response"
            )

        clean_json = raw_text[
            json_start : json_end + 1
        ]

        verification_result = json.loads(
            clean_json
        )

        # -----------------------------------
        # PRINT OUTPUT
        # -----------------------------------

        print(
            "\n===== FINAL VERIFICATION OUTPUT =====\n"
        )

        # -----------------------------------
        # STANDARDIZE OUTPUT
        # -----------------------------------

        final_extracted_json = (
            standardize_verification_output(
                verification_result,
                guidelines=guidelines
            )
        )

        # -----------------------------------
        # VERIFICATION STATUS
        # -----------------------------------
        # When admin-defined guidelines are supplied, the legacy
        # build_verification_status_json() is intentionally NOT run: it reads
        # hardcoded category keys (vehicle_documents / kyc_documents / ...)
        # that do not match the seeded guidelines and would emit spurious
        # "invalid" / "inconsistent" verdicts. Instead we seed an empty shell
        # and let apply_rollups / apply_eligibilities populate the real
        # values from the admin config.
        # When guidelines is None (legacy caller) we keep the old path as a
        # fallback so this file can still be run standalone.
        if guidelines:
            verification_status_json = {
                "customer_verification": "unknown",
                "vehicle_verification": "unknown",
                "document_verification": "unknown",
                "verification_result": {
                    "customer_verification_result": "",
                    "vehicle_verification_result": "",
                    "document_verification_result": "",
                    "exchange_eligibility": False,
                    "loyalty_eligibility": False,
                    "corporate_eligibility": False,
                    "claim_eligibility": False,
                    "retail_claim_remark": "",
                    "exchange_claim_remark": "",
                    "loyalty_claim_remark": "",
                    "corporate_claim_remark": "",
                },
            }
        else:
            verification_status_json = (
                build_verification_status_json(
                    final_extracted_json,
                    mongo_record
                )
            )

        # =========================================
        # OVERLAY ADMIN-DEFINED VERIFICATION ROLLUPS
        # =========================================
        # When verification_rollups is provided (admin-configured), overlay
        # its evaluated values on top of the legacy rollup fields. Then
        # recompute claim_eligibility since it derives from customer + vehicle.
        verification_rollups = None
        if guidelines and isinstance(guidelines, dict):
            verification_rollups = guidelines.get("_verification_rollups")

        if verification_rollups:
            try:
                from engines.bedrock.rollup_evaluator import apply_rollups
                overlay = apply_rollups(
                    verification_rollups,
                    final_extracted_json,
                    guidelines,
                    mongo_record,
                )
                for k, v in overlay.items():
                    if k == "verification_result":
                        # Merge remark keys into verification_result
                        vr = verification_status_json.setdefault("verification_result", {})
                        for rk, rv in (v or {}).items():
                            vr[rk] = rv
                    else:
                        verification_status_json[k] = v

                # Recompute claim_eligibility if customer + vehicle rollups exist
                cust = verification_status_json.get("customer_verification")
                veh = verification_status_json.get("vehicle_verification")
                # Only override when both rollup values are present in overlay.
                if "customer_verification" in overlay and "vehicle_verification" in overlay:
                    cust_valid_value = None
                    veh_valid_value = None
                    for r in verification_rollups.get("rollups", []) or []:
                        if r.get("key") == "customer_verification":
                            cust_valid_value = r.get("validValue") or "valid"
                        if r.get("key") == "vehicle_verification":
                            veh_valid_value = r.get("validValue") or "valid"
                    if cust_valid_value and veh_valid_value:
                        verification_status_json["verification_result"]["claim_eligibility"] = (
                            cust == cust_valid_value and veh == veh_valid_value
                        )
            except Exception as e:
                print(f"[pdf_processor] rollup overlay failed, keeping legacy: {e}")

        # =========================================
        # OVERLAY ADMIN-DEFINED CLAIM ELIGIBILITIES
        # =========================================
        claim_eligibilities_cfg = None
        if guidelines and isinstance(guidelines, dict):
            claim_eligibilities_cfg = guidelines.get("_claim_eligibilities")

        if claim_eligibilities_cfg:
            try:
                from engines.bedrock.eligibility_evaluator import apply_eligibilities
                gate = bool(
                    verification_status_json
                    .get("verification_result", {})
                    .get("claim_eligibility", False)
                )
                elig_overlay = apply_eligibilities(
                    claim_eligibilities_cfg,
                    final_extracted_json,
                    guidelines,
                    mongo_record,
                    claim_eligibility_gate=gate,
                )
                vr = verification_status_json.setdefault("verification_result", {})
                for rk, rv in (elig_overlay.get("verification_result") or {}).items():
                    vr[rk] = rv
            except Exception as e:
                print(f"[pdf_processor] eligibility overlay failed, keeping legacy: {e}")

        # =========================================
        # UPDATE VERIFICATION FIELDS
        # =========================================

        update_verification_fields(

            mongo_record["_id"],

            final_extracted_json,

            verification_status_json,

            lot_type
        )

        # print(
        #     json.dumps(
        #         verification_result,
        #         indent=4
        #     )
        # )
        

        print("=============================================================================")
        print(
            json.dumps(
                final_extracted_json,
                indent=4
            )
        )

        print(
            json.dumps(
                verification_status_json,
                indent=4
            )
        )

        # =====================================================
        # CLAIM APPROVAL
        # =====================================================

        claim_eligible = (
            verification_status_json
            .get(
                "verification_result",
                {}
            )
            .get(
                "claim_eligibility",
                False
            )
        )

        if claim_eligible:

            claim_approval_result = approve_claim(

                mongo_record=mongo_record,

                final_extracted_json=
                    final_extracted_json,

                verification_status_json=
                    verification_status_json,

                lot_type=lot_type
            )

            # =========================================
            # STORE RULE USED INSIDE extracted_data
            # =========================================

            selected_rule = (
                claim_approval_result.get(
                    "selected_rule"
                )
            )

            if selected_rule:

                final_extracted_json[
                    "rule_used"
                ] = selected_rule

            # =========================================
            # CLAIM SUCCESS CHECK
            # =========================================

            approval_success = (

                claim_approval_result.get(
                    "claim_verification"
                )

                ==

                "completed"
            )

            # =========================================
            # UPDATE CLAIM FIELDS
            # =========================================

            update_claim_approval_fields(

                mongo_record["_id"],

                claim_approval_result,

                lot_type,

                success=approval_success
            )

            # =========================================
            # UPDATE extracted_data AGAIN
            # (because rule_used added now)
            # =========================================

            update_verification_fields(

                mongo_record["_id"],

                final_extracted_json,

                verification_status_json,

                lot_type
            )

            print("\nCLAIM APPROVAL RESULT\n")

            print(
                json.dumps(
                    claim_approval_result,
                    indent=4,
                    default=str
                )
            )

        else:

            print(
                "\nClaim not eligible."
            )

            update_claim_approval_fields(

                mongo_record["_id"],

                {},

                lot_type,

                success=False
            )

        # -----------------------------------
        # MOVE SUCCESS PDF
        # -----------------------------------

        cleanup_service.move_processed_pdf(
            pdf_path
        )

        return final_extracted_json

    except Exception as e:

        print(
            "\n===== PDF PROCESSING FAILED =====\n"
        )

        traceback.print_exc()

        # -----------------------------------
        # MOVE FAILED PDF
        # -----------------------------------

        cleanup_service.move_failed_pdf(
            pdf_path
        )

    finally:

        close_mongo()

        print(
            "\n===== PDF PROCESSING FINISHED =====\n"
        )
