# root/services/pipeline.py

import os
import traceback

from engines.bedrock.poppler_service.poppler_module import (
    pdf_to_images_function
)

from engines.bedrock.extraction_service.document_classifier import (
    DocumentClassifier
)

from engines.bedrock.cleanup_service.cleanup_service import (
    CleanupService
)

from engines.bedrock.infrastructure.mongo_service import (
    connect_to_mongo,
    close_mongo,
    get_sales_record_by_chassis
)

from engines.bedrock.extraction_service.dan_extractor import (
    DANExtractor
)

from engines.bedrock.extraction_service.tax_invoice_extractor import (
    TaxInvoiceExtractor
)

from engines.bedrock.extraction_service.cddn_extractor import (
    CDDNExtractor
)

from engines.bedrock.extraction_service.cedn_extractor import (
    CEDNExtractor
)

from engines.bedrock.extraction_service.aadhaar_extractor import (
    AadhaarExtractor
)

from engines.bedrock.extraction_service.pan_extractor import (
    PANExtractor
)

from engines.bedrock.extraction_service.dl_extractor import (
    DLExtractor
)

from engines.bedrock.extraction_service.corporate_document_extractor import (
    CorporateDocumentExtractor
)

def get_first_validation_result(
    document_validation_map,
    document_type
):

    results = document_validation_map.get(
        document_type,
        []
    )

    if not results:

        return None

    return results[0].get(
        "validation_result"
    )

TEMP_IMAGE_DIR = "temp_images"


def process_pdf_pipeline(pdf_path, metadata):

    cleanup_service = CleanupService()

    output_folder = None
    try:
        print("\n===== PIPELINE STARTED =====")

        print(f"PDF Path: {pdf_path}")
        print(f"Metadata: {metadata}")

        # -----------------------------------
        # FETCH SALES RECORD FROM MONGO
        # -----------------------------------

        connect_to_mongo()

        chassis_number = metadata.get(
            "chassis_number"
        )

        mongo_record = get_sales_record_by_chassis(
            chassis_number
        )

        if not mongo_record:

            raise Exception(
                "Sales record not found in MongoDB"
            )

        customer_name = mongo_record.get(
            "customerName"
        )

        mongo_chassis_number = mongo_record.get(
            "chasisNumber"
        )

        print("\n===== MONGOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO RECORD =====")

        print(f"Customer Name: {customer_name}")

        print(
            f"Mongo Chassis Number:"
            f" {mongo_chassis_number}"
        )

        pdf_name = os.path.splitext(
            os.path.basename(pdf_path)
        )[0]

        output_folder = os.path.join(
            TEMP_IMAGE_DIR,
            pdf_name
        )

        image_paths = pdf_to_images_function(
            pdf_path=pdf_path,
            output_folder=output_folder
        )

        print("\nGenerated Images:")
        for img in image_paths:
            print(img)

        
        # -------------------------------
        # DOCUMENT CLASSIFICATION
        # -------------------------------

        classifier = DocumentClassifier()

        classified_pages = []

        for idx, image_path in enumerate(image_paths, start=1):

            print(f"\nClassifying Page {idx}...")

            result = classifier.classify_page(
                page_number=idx,
                page_image_path=image_path
            )

            classified_pages.append(result)

        print("\n===== DOCUMENT CLASSIFICATION OUTPUT =====\n")

        for item in classified_pages:
            print(item)

        # -----------------------------------
        # VEHICLE VALIDATION
        # -----------------------------------

        print("\n===== VEHICLE VALIDATION =====\n")

        dan_validator = DANExtractor()

        tax_invoice_validator = (
            TaxInvoiceExtractor()
        )

        cddn_validator = CDDNExtractor()

        cedn_validator = CEDNExtractor()

        validation_results = []
        document_validation_map = {}

        for page in classified_pages:

            document_type = page.get(
                "page_document_type"
            )

            image_path = page.get(
                "page_image_path"
            )

            page_number = page.get(
                "page_number"
            )

            validation_result = None

            print(
                f"\nProcessing validation for "
                f"Page {page_number}"
            )

            print(
                f"Detected document type:"
                f" {document_type}"
            )

            # -----------------------------------
            # DAN
            # -----------------------------------

            if document_type in [
                "delivery_acknowledgement_note",
                "dan"
            ]:

                validation_result = (
                    dan_validator.validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # TAX INVOICE
            # -----------------------------------

            elif document_type in [
                "sales_tax_invoice",
                "tax_invoice"
            ]:

                validation_result = (
                    tax_invoice_validator
                    .validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # CDDN
            # -----------------------------------

            elif document_type in [
                "customer_discount_declaration_note",
                "cddn"
            ]:

                validation_result = (
                    cddn_validator.validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # CEDN
            # -----------------------------------

            elif document_type in [
                "customer_exchange_declaration_note",
                "cedn"
            ]:

                validation_result = (
                    cedn_validator.validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # STORE RESULT
            # -----------------------------------

            if validation_result:

                validation_output = {
                    "page_number": page_number,
                    "document_type": document_type,
                    "validation_result":
                        validation_result
                }

                validation_results.append(
                    validation_output
                )

                if document_type not in (
                    document_validation_map
                ):

                    document_validation_map[
                        document_type
                    ] = []

                document_validation_map[
                    document_type
                ].append({

                    "page_number": page_number,

                    "validation_result":
                        validation_result
                })

                print(
                    "\n===== VALIDATION RESULT ====="
                )

                print(validation_output)

        # -----------------------------------
        # CUSTOMER VALIDATION
        # -----------------------------------

        print("\n===== CUSTOMER VALIDATION =====\n")

        aadhaar_validator = AadhaarExtractor()

        pan_validator = PANExtractor()

        dl_validator = DLExtractor()

        customer_validation_results = []

        customer_match_found = False

        matched_document = None

        for page in classified_pages:

            document_type = page.get(
                "page_document_type"
            )

            image_path = page.get(
                "page_image_path"
            )

            page_number = page.get(
                "page_number"
            )

            validation_result = None

            # -----------------------------------
            # AADHAAR
            # -----------------------------------

            if document_type == "aadhaar":

                validation_result = (
                    aadhaar_validator
                    .validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # PAN
            # -----------------------------------

            elif document_type == "pan":

                validation_result = (
                    pan_validator
                    .validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # DL
            # -----------------------------------

            elif document_type == "driving_license":

                validation_result = (
                    dl_validator
                    .validate_document(
                        image_path=image_path,
                        mongo_record=mongo_record
                    )
                )

            # -----------------------------------
            # STORE RESULT
            # -----------------------------------

            if validation_result:

                result_output = {
                    "page_number": page_number,
                    "document_type": document_type,
                    "validation_result":
                        validation_result
                }

                customer_validation_results.append(
                    result_output
                )

                print(
                    "\n===== CUSTOMER VALIDATION RESULT ====="
                )

                print(result_output)

                # -----------------------------------
                # FINAL CUSTOMER MATCH
                # -----------------------------------

                if validation_result.get(
                    "customer_name_match"
                ) is True:

                    customer_match_found = True

                    matched_document = (
                        document_type
                    )

        # -----------------------------------
        # FINAL CUSTOMER VALIDATION STATUS
        # -----------------------------------

        print(
            "\n===== FINAL CUSTOMER VALIDATION ====="
        )

        if customer_match_found:

            print(
                f"\nCustomer validation PASSED "
                f"using {matched_document}"
            )

        else:

            print(
                "\nCustomer validation FAILED"
            )

        # -----------------------------------
        # CORPORATE DOCUMENT VALIDATION
        # -----------------------------------

        print(
            "\n===== CORPORATE DOCUMENT VALIDATION =====\n"
        )

        corporate_validator = (
            CorporateDocumentExtractor()
        )

        corporate_validation_results = []

        corporate_documents_found = []

        corporate_document_mapping = {

            "gstin_registration_certificate":
                "gstin_registration_certificate",

            "udyam_certificate":
                "udyam_certificate",

            "vw_employee_card":
                "corporate_identity_card",

            "corporate_payslip":
                "corporate_payslip",

            "doctor_card":
                "doctor_certificate",

            "lawyer_card":
                "lawyer_certificate",

            "architect_card":
                "architect_certificate",

            "ca_card":
                "ca_certificate",

            "leasing_purchase_order":
                "leasing_purchase_order",

            "csd_id":
                "csd_id"
        }

        for page in classified_pages:

            document_type = page.get(
                "page_document_type"
            )

            image_path = page.get(
                "page_image_path"
            )

            page_number = page.get(
                "page_number"
            )

            if document_type not in (
                corporate_document_mapping
            ):

                continue

            expected_document_type = (
                corporate_document_mapping[
                    document_type
                ]
            )

            print(
                f"\nProcessing corporate "
                f"validation for Page "
                f"{page_number}"
            )

            print(
                f"Detected corporate document:"
                f" {document_type}"
            )

            validation_result = (
                corporate_validator
                .validate_document(
                    image_path=image_path,
                    mongo_record=mongo_record,
                    expected_document_type=
                        expected_document_type
                )
            )

            validation_output = {

                "page_number": page_number,

                "document_type": document_type,

                "validation_result":
                    validation_result
            }

            corporate_validation_results.append(
                validation_output
            )

            corporate_documents_found.append(
                document_type
            )

            print(
                "\n===== CORPORATE VALIDATION RESULT ====="
            )

            print(validation_output)

        # -----------------------------------
        # FINAL CORPORATE STATUS
        # -----------------------------------

        print(
            "\n===== FINAL CORPORATE VALIDATION ====="
        )

        if corporate_documents_found:

            print(
                "\nCorporate supporting documents found:"
            )

            for doc in corporate_documents_found:

                print(f"- {doc}")

        else:

            print(
                "\nNo corporate supporting documents found"
            )

        # -----------------------------------
        # EXCHANGE / LOYALTY DOCUMENT CHECK
        # -----------------------------------

        print(
            "\n===== EXCHANGE / LOYALTY DOCUMENT CHECK =====\n"
        )

        exchange_required_documents = {

            "registration_certificate":
                False,

            "customer_exchange_declaration_note":
                False,

            "form_29":
                False,

            "form_30":
                False
        }

        exchange_document_pages = []

        for page in classified_pages:

            document_type = page.get(
                "page_document_type"
            )

            page_number = page.get(
                "page_number"
            )

            if document_type in (
                exchange_required_documents
            ):

                exchange_required_documents[
                    document_type
                ] = True

                exchange_document_pages.append({

                    "page_number": page_number,

                    "document_type":
                        document_type
                })

        # -----------------------------------
        # PRINT DETECTED DOCUMENTS
        # -----------------------------------

        print(
            "\nDetected Exchange Documents:\n"
        )

        if exchange_document_pages:

            for item in exchange_document_pages:

                print(
                    f"Page "
                    f"{item['page_number']} "
                    f"→ "
                    f"{item['document_type']}"
                )

        else:

            print(
                "No exchange-related documents found"
            )

        # -----------------------------------
        # FINAL STATUS
        # -----------------------------------

        all_documents_present = all(
            exchange_required_documents.values()
        )

        print(
            "\n===== FINAL EXCHANGE STATUS ====="
        )

        print(
            "\nDocument Presence Summary:\n"
        )

        for doc, status in (
            exchange_required_documents.items()
        ):

            print(f"{doc}: {status}")

        if all_documents_present:

            print(
                "\nExchange/Loyalty document set COMPLETE"
            )

        else:

            print(
                "\nExchange/Loyalty document set INCOMPLETE"
            )

        # -----------------------------------
        # DOCUMENT VERIFICATION
        # -----------------------------------

        print(
            "\n===== DOCUMENT VERIFICATION =====\n"
        )

        dan_verified = False

        tax_invoice_verified = False

        cddn_verified = False

        cedn_verified = False

        # -----------------------------------
        # DAN CHECK (MANDATORY)
        # -----------------------------------

        dan_result = get_first_validation_result(
            document_validation_map,
            "delivery_acknowledgement_note"
        )

        if dan_result:

            dan_verified = (

                dan_result.get(
                    "dealer_stamp_present"
                ) is True

                and

                dan_result.get(
                    "customer_signature_present"
                ) is True
            )

        # -----------------------------------
        # TAX INVOICE CHECK
        # -----------------------------------

        tax_results = get_first_validation_result(document_validation_map,
            "sales_tax_invoice",
            []
        )

        for item in tax_results:

            result = item["validation_result"]

            if (

                result.get(
                    "dealer_stamp_present"
                ) is True

                and

                result.get(
                    "customer_signature_present"
                ) is True
            ):

                tax_invoice_verified = True

                break

        # -----------------------------------
        # TAX INVOICE NEXT PAGE CHECK
        # -----------------------------------

        if not tax_invoice_verified:

            tax_invoice_pages = []

            for page in classified_pages:

                if page.get(
                    "page_document_type"
                ) in [

                    "sales_tax_invoice",
                    "tax_invoice"
                ]:

                    tax_invoice_pages.append(
                        page.get("page_number")
                    )

            for tax_page in tax_invoice_pages:

                next_page_number = tax_page + 1

                next_page_validation = None

                for page in classified_pages:

                    if page.get(
                        "page_number"
                    ) == next_page_number:

                        next_doc_type = page.get(
                            "page_document_type"
                        )

                        next_doc_results = (
                            get_first_validation_result(document_validation_map,
                                next_doc_type,
                                []
                            )
                        )

                        for item in next_doc_results:

                            if item.get(
                                "page_number"
                            ) == next_page_number:

                                next_page_validation = (
                                    item.get(
                                        "validation_result"
                                    )
                                )

                                break

                if next_page_validation:

                    if (

                        next_page_validation.get(
                            "dealer_stamp_present"
                        ) is True

                        and

                        next_page_validation.get(
                            "customer_signature_present"
                        ) is True
                    ):

                        tax_invoice_verified = True

                        break

        # -----------------------------------
        # CDDN FALLBACK CHECK
        # -----------------------------------

        cddn_result = get_first_validation_result(document_validation_map,
            "customer_discount_declaration_note"
        )

        if cddn_result:

            cddn_verified = (

                cddn_result.get(
                    "dealer_stamp_present"
                ) is True

                and

                cddn_result.get(
                    "customer_signature_present"
                ) is True
            )

        # -----------------------------------
        # FINAL TAX/CDDN LOGIC
        # -----------------------------------

        tax_or_cddn_verified = (

            tax_invoice_verified

            or

            cddn_verified
        )

        # -----------------------------------
        # CEDN CHECK (OPTIONAL)
        # -----------------------------------

        cedn_result = get_first_validation_result(document_validation_map,
            "customer_exchange_declaration_note"
        )

        cedn_present = cedn_result is not None

        if cedn_present:

            cedn_verified = (

                cedn_result.get(
                    "dealer_stamp_present"
                ) is True

                and

                cedn_result.get(
                    "customer_signature_present"
                ) is True
            )

        else:

            cedn_verified = True

        # -----------------------------------
        # FINAL DOCUMENT VERIFICATION
        # -----------------------------------

        document_verification_approved = (

            dan_verified

            and

            tax_or_cddn_verified

            and

            cedn_verified
        )

        print(f"DAN Verified: {dan_verified}")

        print(
            f"Tax Invoice Verified:"
            f" {tax_invoice_verified}"
        )

        print(
            f"CDDN Verified:"
            f" {cddn_verified}"
        )

        print(
            f"CEDN Verified:"
            f" {cedn_verified}"
        )

        print(
            f"\nFinal Document Verification:"
            f" {document_verification_approved}"
        )

        # -----------------------------------
        # FINAL VERIFICATION JSON
        # -----------------------------------

        customer_verification_status = (
            "valid"
            if customer_match_found
            else "invalid"
        )

        # -----------------------------------
        # VEHICLE VALIDATION FINAL STATUS
        # -----------------------------------

        dan_vehicle_valid = False

        tax_invoice_vehicle_valid = False

        cddn_vehicle_valid = True

        cedn_vehicle_valid = True

        # -----------------------------------
        # DAN (MANDATORY)
        # -----------------------------------

        dan_vehicle_result = (
            get_first_validation_result(document_validation_map,
                "delivery_acknowledgement_note"
            )
        )

        if dan_vehicle_result:

            dan_vehicle_valid = (
                dan_vehicle_result.get(
                    "overall_validation"
                ) is True
            )

        # -----------------------------------
        # TAX INVOICE (MANDATORY)
        # -----------------------------------

        tax_vehicle_result = (
            get_first_validation_result(document_validation_map,
                "sales_tax_invoice"
            )
        )

        if tax_vehicle_result:

            tax_invoice_vehicle_valid = (
                tax_vehicle_result.get(
                    "overall_validation"
                ) is True
            )

        # -----------------------------------
        # CDDN (OPTIONAL)
        # -----------------------------------

        cddn_vehicle_result = (
            get_first_validation_result(document_validation_map,
                "customer_discount_declaration_note"
            )
        )

        if cddn_vehicle_result:

            cddn_vehicle_valid = (
                cddn_vehicle_result.get(
                    "overall_validation"
                ) is True
            )

        # -----------------------------------
        # CEDN (OPTIONAL)
        # -----------------------------------

        cedn_vehicle_result = (
            get_first_validation_result(document_validation_map,
                "customer_exchange_declaration_note"
            )
        )

        if cedn_vehicle_result:

            cedn_vehicle_valid = (
                cedn_vehicle_result.get(
                    "overall_validation"
                ) is True
            )

        # -----------------------------------
        # FINAL VEHICLE STATUS
        # -----------------------------------

        vehicle_valid = (

            dan_vehicle_valid

            and

            tax_invoice_vehicle_valid

            and

            cddn_vehicle_valid

            and

            cedn_vehicle_valid
        )

        vehicle_verification_status = (
            "valid"
            if vehicle_valid
            else "inconsistent"
        )

        document_verification_status = (
            "completed"
            if document_verification_approved
            else "pending"
        )

        verification_output = {

            "customer_verification":
                customer_verification_status,

            "vehicle_verification":
                vehicle_verification_status,

            "document_verification":
                document_verification_status,

            "verification_result": {

                "customer_verification_result":

                    (
                        f"Verified using "
                        f"{matched_document}"
                    )

                    if customer_match_found

                    else

                    "No valid customer KYC found",

                "vehicle_verification_result":

                    (
                        "Vehicle Consistent"
                    )

                    if vehicle_valid

                    else

                    "Vehicle mismatch detected",

                "document_verification_result":

                    (
                        "Document visual verification completed"
                    )

                    if document_verification_approved

                    else

                    "Stamp/sign verification failed"
            }
        }

        print(
            "\n===== FINAL VERIFICATION JSON =====\n"
        )

        print(verification_output)

        # -------------------------------
        # CLEANUP / MOVE PDF
        # -------------------------------
        

        cleanup_service.move_processed_pdf(pdf_path)


        return classified_pages
    # Future steps:
    # OCR
    # LLM extraction
    # Mongo storage
    # Verification APIs

    except Exception as e:

        print("\n===== PIPELINE FAILED =====\n")

        traceback.print_exc()

        cleanup_service.move_failed_pdf(pdf_path)

    finally:

        # -----------------------------------
        # ALWAYS DELETE TEMP IMAGES
        # -----------------------------------

        close_mongo()

        if output_folder:
            cleanup_service.delete_temp_images(
                output_folder
            )

        print("\n===== PIPELINE FINISHED =====\n")