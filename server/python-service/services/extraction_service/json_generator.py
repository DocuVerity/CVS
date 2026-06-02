# services/extraction_service/json_generator.py

class JSONGenerator:
    def generate_document_centric_json(
        self,
        # document_id,
        record_id,
        chassis_number,
        filename,
        customer_name,
        dan,
        tax_invoice,
        cddn,
        aadhaar_col,
        pan_col,
        dl_col,
        rc_col,
        cedn_col,
        gstin_col,
        udyam_col,
        relative_col,
        supports_offered
    ):
        return {
            # "document_id": document_id,
            "record_id": record_id,
            "chassis_number": chassis_number,
            "filename": filename,
            "customer_name": customer_name,
            "dan": dan or {},
            "tax_invoice": tax_invoice or {},
            "cddn": cddn or {},
            "aadhaar_col": aadhaar_col or {},
            "pan_col": pan_col or {},
            "dl_col": dl_col or {},
            "rc_col": rc_col or {},
            "cedn_col": cedn_col or {},
            "gstin_col": gstin_col or {},
            "udyam_col": udyam_col or {},
            "relative_col": relative_col or {},
            "supports_offered": supports_offered or {}
        }
