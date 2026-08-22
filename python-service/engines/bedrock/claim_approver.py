import re
from datetime import datetime
import json

from engines.bedrock.infrastructure.mongo_service import (
    get_tactical_rules_by_model
)

# =========================================================
# HELPERS
# =========================================================

def normalize_text(value=""):

    return (
        str(value)
        .upper()
        .replace(" ", "")
        .replace("-", "")
    )


def to_number(value):

    try:

        if value in [None, ""]:
            return 0

        return float(value)

    except:
        return 0


def parse_ddmmyyyy(date_str):

    try:

        return datetime.strptime(
            date_str,
            "%d-%m-%Y"
        )

    except:

        return None

def normalize_datetime(dt):

    if not dt:
        return None

    return dt.replace(tzinfo=None)

def compute_approved_amount(
    document_amount,
    claimed_amount,
    rule_amount
):

    return min(
        to_number(document_amount),
        to_number(claimed_amount),
        to_number(rule_amount)
    )


def format_record_vy(vy):

    if not vy:
        return None

    vy = str(vy)

    if len(vy) >= 2:

        return "VY" + vy[-2:]

    return None


def rule_interval_days(rule):

    start = parse_ddmmyyyy(
        rule.get("effective_from")
    )

    end = parse_ddmmyyyy(
        rule.get("effective_to")
    )

    if not start or not end:

        return 999999

    return (end - start).days


def rule_generated_time(rule):

    try:

        return datetime.strptime(
            rule.get("generated_on"),
            "%Y-%m-%d %H:%M:%S"
        )

    except:

        return datetime.min


def rule_max_payout(rule):

    then = rule.get("then", {})
    logic = then.get("logic", {})

    retail = to_number(
        then.get("dan_support")
    )

    corporate = to_number(
        then.get("corporate")
    )

    loyalty = to_number(
        then.get("loyalty")
    )

    exchange = to_number(
        then.get("exchange")
    )

    if logic.get(
        "corporate_loyalty"
    ) == "OR":

        corp_loyalty = max(
            corporate,
            loyalty
        )

    else:

        corp_loyalty = (
            corporate + loyalty
        )

    return (
        retail
        + corp_loyalty
        + exchange
    )

# =========================================================
# MAIN APPROVER
# =========================================================

def approve_claim(
    mongo_record,
    final_extracted_json,
    verification_status_json,
    lot_type
):

    print("\n================================================")
    print("CLAIM APPROVAL STARTED")
    print("================================================")

    vehicle_documents = final_extracted_json.get(
        "vehicle_documents",
        {}
    )

    exchange_documents = final_extracted_json.get(
        "exchange_loyalty_documents",
        {}
    )

    # =====================================================
    # DOCUMENT AMOUNTS
    # =====================================================

    cddn = vehicle_documents.get(
        "cddn",
        {}
    )

    cedn = exchange_documents.get(
        "cedn",
        {}
    )

    retail_from_doc = to_number(
        cddn.get(
            "document_retail_amount",
            0
        )
    )

    loyalty_from_doc = to_number(
        cddn.get(
            "document_loyalty_amount",
            0
        )
    )

    corporate_from_doc = to_number(
        cddn.get(
            "document_corporate_amount",
            0
        )
    )

    exchange_from_doc = to_number(
        cedn.get(
            "document_exchange_amount",
            0
        )
    )

    # =====================================================
    # RECORD CLAIMS
    # =====================================================

    retail_claim = to_number(
        mongo_record.get(
            "retailTactical",
            0
        )
    )

    loyalty_claim = to_number(
        mongo_record.get(
            "loyaltyAmount",
            0
        )
    )

    corporate_claim = to_number(
        mongo_record.get(
            "corporateAmount",
            0
        )
    )

    exchange_claim = to_number(
        mongo_record.get(
            "exchangeAmount",
            0
        )
    )

    # =====================================================
    # RECORD DATA
    # =====================================================

    model = mongo_record.get(
        "model",
        ""
    )

    variant = mongo_record.get(
        "variantDescription",
        ""
    )

    delivery_date = normalize_datetime(

        mongo_record.get(
            "deliveryToCustomer"
        )
    )

    record_vy = format_record_vy(
        mongo_record.get("vy")
    )

    record_my = normalize_text(
        mongo_record.get("my", "")
    )

    normalized_model = normalize_text(
        model
    )

    # =====================================================
    # CLEAN VARIANT
    # =====================================================

    cleaned_variant = variant

    if model:

        upper_variant = variant.upper()

        upper_model = model.upper()

        if upper_model in upper_variant:

            cleaned_variant = (
                upper_variant.replace(
                    upper_model,
                    ""
                ).strip()
            )

    normalized_variant = normalize_text(
        cleaned_variant
    )

    # =====================================================
    # FETCH RULES
    # =====================================================

    all_rules = get_tactical_rules_by_model(
        model
    )

    matched_rules = []

    for rule in all_rules:

        rule_model = normalize_text(
            rule.get("model", "")
        )

        if rule_model != normalized_model:
            continue

        # ================================================
        # DATE FILTER
        # ================================================

        start = parse_ddmmyyyy(
            rule.get("effective_from")
        )

        end = parse_ddmmyyyy(
            rule.get("effective_to")
        )

        if start and delivery_date < start:
            continue

        if end and delivery_date > end:
            continue

        # ================================================
        # VARIANT FILTER
        # ================================================

        conditions = rule.get(
            "conditions",
            []
        )

        variant_match = True

        for condition in conditions:

            field = condition.get("field")

            condition_value = normalize_text(
                condition.get("value", "")
            )

            # --------------------------------------------
            # variant_name
            # --------------------------------------------

            if field == "variant_name":

                if condition_value not in normalized_variant:

                    variant_match = False
                    break

            # --------------------------------------------
            # sfdc_grade_description
            # --------------------------------------------

            elif field == "sfdc_grade_description":

                if condition_value != normalized_variant:

                    variant_match = False
                    break

        if not variant_match:
            continue

        matched_rules.append(rule)

    # =====================================================
    # VY FILTER
    # =====================================================

    vy_filtered = []

    for rule in matched_rules:

        rule_vy = normalize_text(
            rule.get("vy")
        )

        if rule_vy == normalize_text(
            record_vy
        ):
            vy_filtered.append(rule)

    if vy_filtered:
        matched_rules = vy_filtered

    # =====================================================
    # MY FILTER
    # =====================================================

    my_filtered = []

    for rule in matched_rules:

        rule_my = normalize_text(
            rule.get("my")
        )

        if rule_my in normalized_variant:

            my_filtered.append(rule)

    if my_filtered:
        matched_rules = my_filtered

    # =====================================================
    # INTERVAL FILTER
    # =====================================================

    if len(matched_rules) > 1:

        min_interval = min(
            rule_interval_days(r)
            for r in matched_rules
        )

        matched_rules = [

            r for r in matched_rules

            if rule_interval_days(r)
            == min_interval
        ]

    # =====================================================
    # PAYOUT FILTER
    # =====================================================

    if len(matched_rules) > 1:

        max_payout = max(
            rule_max_payout(r)
            for r in matched_rules
        )

        matched_rules = [

            r for r in matched_rules

            if rule_max_payout(r)
            == max_payout
        ]

    # =====================================================
    # LATEST GENERATED RULE
    # =====================================================

    selected_rule = None

    if matched_rules:

        selected_rule = max(
            matched_rules,
            key=rule_generated_time
        )

    # =====================================================
    # NO RULE FOUND
    # =====================================================

    if not selected_rule:

        print("NO MATCHING RULE FOUND")

        return {

            "claim_verification":
                "pending",

            "selected_rule":
                None,

            "approved_claims":
                {}
        }

    # =====================================================
    # RULE LIMITS
    # =====================================================

    then = selected_rule.get(
        "then",
        {}
    )

    logic = then.get(
        "logic",
        {}
    )

    max_retail = to_number(
        then.get("dan_support")
    )

    max_loyalty = to_number(
        then.get("loyalty")
    )

    max_corporate = to_number(
        then.get("corporate")
    )

    max_exchange = to_number(
        then.get("exchange")
    )

    verification = verification_status_json.get(
        "verification_result",
        {}
    )

    claim_statuses = {

        "retailClaimStatus": "",

        "loyaltyClaimStatus": "",

        "corporateClaimStatus": "",

        "exchangeClaimStatus": ""
    }

    claim_remarks = {

        "retail_claim_remark": "",

        "loyalty_claim_remark": "",

        "corporate_claim_remark": "",

        "exchange_claim_remark": ""
    }

    default_failure_status = (

        "Hold"

        if lot_type == "first"

        else

        "Rejected"
    )

    # =====================================================
    # APPROVED CLAIMS
    # =====================================================

    approved_claims = {

        "retail_claim_approved":

            compute_approved_amount(
                retail_from_doc,
                retail_claim,
                max_retail
            ),

        "loyalty_claim_approved":

            compute_approved_amount(
                loyalty_from_doc,
                loyalty_claim,
                max_loyalty
            )

            if verification.get(
                "loyalty_eligibility"
            )

            else 0,

        "corporate_claim_approved":

            compute_approved_amount(
                corporate_from_doc,
                corporate_claim,
                max_corporate
            )

            if verification.get(
                "corporate_eligibility"
            )

            else 0,

        "exchange_claim_approved":

            compute_approved_amount(
                exchange_from_doc,
                exchange_claim,
                max_exchange
            )

            if verification.get(
                "exchange_eligibility"
            )

            else 0
    }

    if approved_claims[
        "retail_claim_approved"
    ] > 0:

        if mongo_record.get(
            "retailClaim"
        ) == "Yes":

            if approved_claims[
                "retail_claim_approved"
            ] > 0:

                claim_statuses[
                    "retailClaimStatus"
                ] = "Approved"

                claim_remarks[
                    "retail_claim_remark"
                ] = "Approved"

            else:

                claim_statuses[
                    "retailClaimStatus"
                ] = default_failure_status

    if mongo_record.get(
        "exchangeClaim"
    ) == "Yes":

        if approved_claims[
            "exchange_claim_approved"
        ] > 0:

            claim_statuses[
                "exchangeClaimStatus"
            ] = "Approved"

            claim_remarks[
                "exchange_claim_remark"
            ] = "Approved"

        else:

            claim_statuses[
                "exchangeClaimStatus"
            ] = default_failure_status

    

    # =====================================================
    # OR LOGIC
    # =====================================================

    corporate_eligible = verification.get(
        "corporate_eligibility"
    )

    loyalty_eligible = verification.get(
        "loyalty_eligibility"
    )

    corporate_amount = approved_claims[
        "corporate_claim_approved"
    ]

    loyalty_amount = approved_claims[
        "loyalty_claim_approved"
    ]

    if logic.get(
        "corporate_loyalty"
    ) == "OR":
        if corporate_eligible and not loyalty_eligible:
            claim_statuses[
                "corporateClaimStatus"
            ] = "Approved"

            claim_remarks[
                "corporate_claim_remark"
            ] = "Approved"

            claim_statuses[
                "loyaltyClaimStatus"
            ] = "Rejected"

            claim_remarks[
                "loyalty_claim_remark"
            ] = (
                "Loyalty Claim is Rejected. Only one among Corporate and Loyalty will be approved as per bulletin. Hence, Corporate claim is approved and Loyalty claim is rejected"
            )

            approved_claims[
                "loyalty_claim_approved"
            ] = 0

        elif loyalty_eligible and not corporate_eligible:
            claim_statuses[
                "loyaltyClaimStatus"
            ] = "Approved"

            claim_remarks[
                "loyalty_claim_remark"
            ] = "Approved"

            claim_statuses[
                "corporateClaimStatus"
            ] = "Rejected"

            claim_remarks[
                "corporate_claim_remark"
            ] = (
                "Corporate Claim is Rejected. Only one among Corporate and Loyalty will be approved as per bulletin. Hence, Loyalty claim is approved and Corporate claim is rejected"
            )

            approved_claims[
                "corporate_claim_approved"
            ] = 0

        elif corporate_eligible and loyalty_eligible:
            if corporate_amount >= loyalty_amount:
                claim_statuses[
                    "corporateClaimStatus"
                ] = "Approved"

                claim_remarks[
                    "corporate_claim_remark"
                ] = "Approved"

                claim_statuses[
                    "loyaltyClaimStatus"
                ] = "Rejected"

                claim_remarks[
                    "loyalty_claim_remark"
                ] = (
                    "Loyalty Claim is Rejected. Only one among Corporate and Loyalty will be approved as per bulletin. Hence, Corporate claim is approved and Loyalty claim is rejected"
                )

                approved_claims[
                    "loyalty_claim_approved"
                ] = 0

            else:
                claim_statuses[
                    "loyaltyClaimStatus"
                ] = "Approved"

                claim_remarks[
                    "loyalty_claim_remark"
                ] = "Approved"

                claim_statuses[
                    "corporateClaimStatus"
                ] = "Rejected"

                claim_remarks[
                    "corporate_claim_remark"
                ] = (
                    "Corporate Claim is Rejected. Only one among Corporate and Loyalty will be approved as per bulletin. Hence, Loyalty claim is approved and Corporate claim is rejected"
                )

                approved_claims[
                    "corporate_claim_approved"
                ] = 0

    else:
        if corporate_amount > 0:

            claim_statuses[
                "corporateClaimStatus"
            ] = "Approved"

            claim_remarks[
                "corporate_claim_remark"
            ] = "Approved"

        else:

            if mongo_record.get(
                "corporateClaim"
            ) == "Yes":

                claim_statuses[
                    "corporateClaimStatus"
                ] = default_failure_status

        if loyalty_amount > 0:

            claim_statuses[
                "loyaltyClaimStatus"
            ] = "Approved"

            claim_remarks[
                "loyalty_claim_remark"
            ] = "Approved"

        else:

            if mongo_record.get(
                "loyaltyClaim"
            ) == "Yes":

                claim_statuses[
                    "loyaltyClaimStatus"
                ] = default_failure_status
            

    # =====================================================
    # FINAL OUTPUT
    # =====================================================

    final_claim_output = {

        "claim_verification":
            "completed",

        "selected_rule": {

            "rule_id":
                selected_rule.get("rule_id"),

            "model":
                selected_rule.get("model"),

            "vy":
                selected_rule.get("vy"),

            "my":
                selected_rule.get("my")
        },

        "approved_claims":
            approved_claims,
        
        "claim_statuses":
            claim_statuses,

        "claim_remarks":
            claim_remarks,
    }

    print(
        json.dumps(
            final_claim_output,
            indent=4,
            default=str
        )
    )

    return final_claim_output