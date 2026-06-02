import re
from datetime import datetime


class ValidationService:

    aadhaar_pattern = re.compile(r"^\d{12}$")
    pan_pattern = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
    dl_pattern = re.compile(r"^[A-Z]{2}[0-9]{2}[0-9]{11}$")
    rc_pattern = re.compile(r"^[A-Z]{2}[0-9]{2}[A-Z]{1,2}[0-9]{4}$")

    # -----------------------------------------------------
    # DOB VALIDATION
    # -----------------------------------------------------
    @staticmethod
    def validate_dob(dob_str):
        if not dob_str:
            return False

        try:
            # supports dd-mm-yyyy, dd/mm/yyyy, dd.mm.yyyy
            dob_str = dob_str.replace("/", "-").replace(".", "-")
            dt = datetime.strptime(dob_str, "%d-%m-%Y")
            return dt.year > 1950
        except:
            return False

    # -----------------------------------------------------
    # AADHAAR
    # -----------------------------------------------------
    @staticmethod
    def validate_aadhaar(data):
        # aadhaar = data.get("aadhaar_col", {}).get("aadhaar_number")
        # dob = data.get("aadhaar_col", {}).get("dob_aadhaar")

        # if not aadhaar:
        #     return False  # optional document
        # return (
        #     ValidationService.aadhaar_pattern.match(aadhaar)
        #     and ValidationService.validate_dob(dob)
        # )

        aadhaar_obj = data.get("aadhaar_col", {})

        aadhaar = aadhaar_obj.get("aadhaar_number")
        dob = aadhaar_obj.get("dob_aadhaar")

        if not aadhaar:
            return False

        return (
            ValidationService.aadhaar_pattern.match(aadhaar)
            and ValidationService.validate_dob(dob)
        )
        

    # -----------------------------------------------------
    # PAN
    # -----------------------------------------------------
    @staticmethod
    def validate_pan(data):
        # pan = data.get("pan_col", {}).get("pan_number")
        # dob = data.get("pan_col", {}).get("dob_pan")

        # if not pan:
        #     return False

        # return (
        #     ValidationService.pan_pattern.match(pan)
        #     and ValidationService.validate_dob(dob)
        # )

        pan_obj = data.get("pan_col", {})

        pan = pan_obj.get("pan_number")
        dob = pan_obj.get("dob_pan")

        if not pan:
            return False

        return (
            ValidationService.pan_pattern.match(pan)
            and ValidationService.validate_dob(dob)
        )

    # -----------------------------------------------------
    # DL
    # -----------------------------------------------------
    @staticmethod
    def validate_dl(data):
        # dl = data.get("dl_col", {}).get("dl_number")
        # dob = data.get("dl_col", {}).get("dob_dl")

        # if not dl:
        #     return False

        # return (
        #     ValidationService.dl_pattern.match(dl)
        #     and ValidationService.validate_dob(dob)
        # )

        dl_obj = data.get("dl_col", {})

        dl = dl_obj.get("dl_number")
        dob = dl_obj.get("dob_dl")

        if not dl:
            return False

        return (
            ValidationService.dl_pattern.match(dl)
            and ValidationService.validate_dob(dob)
        )

    # -----------------------------------------------------
    # RC
    # -----------------------------------------------------
    @staticmethod
    def validate_rc(data):
        rc = data.get("rc_col", {}).get("rc_number")

        if not rc:
            return True

        return ValidationService.rc_pattern.match(rc)

    # -----------------------------------------------------
    # MASTER VALIDATION
    # -----------------------------------------------------
    # @staticmethod
    # def validate_all(data):

    #     aadhaar = data.get("aadhaar_col", {}).get("aadhaar_number")
    #     pan = data.get("pan_col", {}).get("pan_number")
    #     dl = data.get("dl_col", {}).get("dl_number")
    #     rc = data.get("rc_col", {}).get("rc_number")

    #     # NEW RULE — nothing extracted
    #     if not any([aadhaar, pan, dl, rc]):
    #         print("Validation failed: No identity documents extracted")
    #         return False

    #     result = (
    #         ValidationService.validate_aadhaar(data)
    #         and ValidationService.validate_pan(data)
    #         and ValidationService.validate_dl(data)
    #         and ValidationService.validate_rc(data)
    #     )

    #     return bool(result)


    @staticmethod
    def validate_all(data):

        # aadhaar = data.get("aadhaar_col", {}).get("aadhaar_number")
        # pan = data.get("pan_col", {}).get("pan_number")
        # dl = data.get("dl_col", {}).get("dl_number")

        # # Collect only PRESENT documents
        # present_docs = []

        # if aadhaar:
        #     present_docs.append(ValidationService.validate_aadhaar(data))

        # if pan:
        #     present_docs.append(ValidationService.validate_pan(data))

        # if dl:
        #     present_docs.append(ValidationService.validate_dl(data))

        # if not present_docs:
        #     print("Validation failed: No identity documents extracted")
        #     return False

        # return any(present_docs)


        aadhaar = data.get("aadhaar_col", {}).get("aadhaar_number")
        pan = data.get("pan_col", {}).get("pan_number")
        dl = data.get("dl_col", {}).get("dl_number")

        present_docs = []

        if aadhaar:
            present_docs.append(ValidationService.validate_aadhaar(data))

        if pan:
            present_docs.append(ValidationService.validate_pan(data))

        if dl:
            present_docs.append(ValidationService.validate_dl(data))

        if not present_docs:
            print("Validation failed: No identity documents extracted")
            return False

        return any(present_docs)



