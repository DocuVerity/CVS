"""
Eligibility evaluator — evaluates admin-defined claim eligibility formulas.

Each claim (retail / loyalty / exchange / corporate / custom) has:
  - triggerCondition:  when this claim applies at all (usually record.<X>Claim == 'Yes')
  - eligibilityFormula: the approval expression
  - approvedRemark:    string shown when eligible
  - ineligibleRemarks: [{ when, message }] — first matching `when` wins
  - notTriggeredRemark: string shown when the trigger condition is false (default "No Claim")

Uses the same expression evaluator as rollups (rollup_evaluator.evaluate_expression).
"""

from typing import Any, Dict, List
from engines.bedrock.rollup_evaluator import evaluate_expression, _flatten_documents


def _pick_ineligible_remark(ineligible_remarks: List[Dict[str, Any]], ctx: Dict[str, Any]) -> str:
    """Return the first ineligible remark whose `when` expression passes."""
    for r in ineligible_remarks or []:
        when = r.get("when")
        if when is None:
            return r.get("message") or ""
        try:
            if evaluate_expression(when, ctx):
                return r.get("message") or ""
        except Exception:
            continue
    return ""


def apply_eligibilities(claims_config: Dict[str, Any],
                        standardized_extraction: Dict[str, Any],
                        guidelines: Dict[str, Any],
                        mongo_record: Dict[str, Any],
                        claim_eligibility_gate: bool = True) -> Dict[str, Any]:
    """Evaluate every claim eligibility formula and return the overlay for
    verification_status_json.verification_result:

      {
        "verification_result": {
          "<key>_eligibility":    bool,
          "<key>_claim_remark":   string
        }
      }

    Rules:
      - If claim_eligibility_gate is False (upstream customer/vehicle failed),
        every claim gets eligibility=False; when the trigger is met, the remark
        uses the first ineligibleRemarks entry whose `when` passes.
      - If trigger is false, eligibility=False and remark = notTriggeredRemark.
      - If trigger is true and formula passes, eligibility=True, remark = approvedRemark.
      - Else eligibility=False, remark from ineligibleRemarks ladder.
    """
    if not claims_config or not claims_config.get("claims"):
        return {}

    extracted_docs = _flatten_documents(standardized_extraction or {})
    ctx = {
        "guidelines": guidelines or {},
        "extracted": standardized_extraction or {},
        "extracted_docs": extracted_docs,
        "mongo_record": mongo_record or {},
    }

    verification_result: Dict[str, Any] = {}

    for claim in claims_config.get("claims") or []:
        key = claim.get("key")
        if not key:
            continue

        elig_key = f"{key}_eligibility"
        remark_key = f"{key}_claim_remark"

        # 1) Trigger check
        trigger = claim.get("triggerCondition")
        try:
            triggered = evaluate_expression(trigger, ctx) if trigger is not None else True
        except Exception:
            triggered = False

        if not triggered:
            verification_result[elig_key] = False
            verification_result[remark_key] = claim.get("notTriggeredRemark") or "No Claim"
            continue

        # 2) Upstream gate — if customer/vehicle failed, no claim can approve
        if not claim_eligibility_gate:
            verification_result[elig_key] = False
            remark = _pick_ineligible_remark(claim.get("ineligibleRemarks") or [], ctx)
            verification_result[remark_key] = remark or "Claim eligibility failed."
            continue

        # 3) Formula check
        formula = claim.get("eligibilityFormula")
        try:
            approved = evaluate_expression(formula, ctx) if formula is not None else False
        except Exception:
            approved = False

        if approved:
            verification_result[elig_key] = True
            verification_result[remark_key] = claim.get("approvedRemark") or "Approved"
        else:
            verification_result[elig_key] = False
            remark = _pick_ineligible_remark(claim.get("ineligibleRemarks") or [], ctx)
            verification_result[remark_key] = remark or "Claim eligibility failed."

    return {"verification_result": verification_result}
