"""
Check library — evaluators for admin-defined document validity rules.

Each field on a document (as defined in the DocumentGuidelines collection) may
carry a `check: { name, args }` object. This module maps `name` to a callable
that returns True/False given the extracted document data and the master
Mongo record.

Cross-field checks live in the same registry but receive a whole document
dict and a `fields` argument specifying which field keys to combine.

To add a new check accessible to admins:
  1. Define a function in FIELD_CHECKS or CROSS_FIELD_CHECKS below.
  2. Add its descriptor to CHECK_LIBRARY in
     server/controllers/documentGuidelines.controller.js so admin sees it.
"""

from typing import Any, Dict, List, Optional
import re


def _get_value(doc: Dict[str, Any], key: str) -> Any:
    """Read a value from the extracted document by key."""
    return doc.get(key)


def _truthy(v: Any) -> bool:
    if v is None:
        return False
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return v != 0
    if isinstance(v, str):
        return v.strip() != ""
    return True


# ─────────────────────────────────────────────────────────────────────────────
# FIELD-LEVEL CHECKS
# Signature: (value, args, doc, mongo_record) -> bool
# ─────────────────────────────────────────────────────────────────────────────

def _check_presence(value, args, doc, mongo_record) -> bool:
    return _truthy(value)


def _check_match(value, args, doc, mongo_record) -> bool:
    """String-similarity match against a Mongo record field.
    The LLM output already carries `customer_name_match` / `vin_match` booleans
    computed against the Mongo target. So this check just asserts the flag is
    truthy — the actual similarity comparison happens inside the LLM.
    """
    return _truthy(value)


def _check_equals(value, args, doc, mongo_record) -> bool:
    target = args.get("value") if isinstance(args, dict) else None
    return value == target


def _check_not_equals(value, args, doc, mongo_record) -> bool:
    target = args.get("value") if isinstance(args, dict) else None
    return value != target


def _check_regex(value, args, doc, mongo_record) -> bool:
    if not isinstance(value, str):
        return False
    pattern = args.get("pattern") if isinstance(args, dict) else None
    if not pattern:
        return False
    try:
        return re.search(pattern, value) is not None
    except re.error:
        return False


def _to_number(v: Any) -> Optional[float]:
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        try:
            return float(v.replace(",", ""))
        except ValueError:
            return None
    return None


def _check_range(value, args, doc, mongo_record) -> bool:
    n = _to_number(value)
    if n is None:
        return False
    if not isinstance(args, dict):
        return False
    lo = _to_number(args.get("min"))
    hi = _to_number(args.get("max"))
    if lo is None or hi is None:
        return False
    return lo <= n <= hi


def _check_greater_than(value, args, doc, mongo_record) -> bool:
    n = _to_number(value)
    threshold = _to_number(args.get("value")) if isinstance(args, dict) else None
    if n is None or threshold is None:
        return False
    return n > threshold


def _check_less_than(value, args, doc, mongo_record) -> bool:
    n = _to_number(value)
    threshold = _to_number(args.get("value")) if isinstance(args, dict) else None
    if n is None or threshold is None:
        return False
    return n < threshold


def _check_not_empty(value, args, doc, mongo_record) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return value.strip() != ""
    return True


FIELD_CHECKS = {
    "presence": _check_presence,
    "match": _check_match,
    "equals": _check_equals,
    "not_equals": _check_not_equals,
    "regex": _check_regex,
    "range": _check_range,
    "greater_than": _check_greater_than,
    "less_than": _check_less_than,
    "not_empty": _check_not_empty,
}


# ─────────────────────────────────────────────────────────────────────────────
# CROSS-FIELD CHECKS
# Signature: (doc, args, mongo_record, field_check_results) -> bool
# field_check_results is a { field_key: bool } dict already computed by the
# per-field checks so cross-field logic composes on top.
# ─────────────────────────────────────────────────────────────────────────────

def _cross_any_of(doc, args, mongo_record, field_check_results) -> bool:
    fields = args.get("fields", []) if isinstance(args, dict) else []
    if not fields:
        return False
    for f in fields:
        if field_check_results.get(f) is True:
            return True
        # Fallback: if the field has no explicit per-field check, treat the
        # raw truthy value as "passed" for the purpose of any_of.
        if f not in field_check_results and _truthy(doc.get(f)):
            return True
    return False


def _cross_all_of(doc, args, mongo_record, field_check_results) -> bool:
    fields = args.get("fields", []) if isinstance(args, dict) else []
    if not fields:
        return False
    for f in fields:
        result = field_check_results.get(f)
        if result is True:
            continue
        if result is False:
            return False
        if not _truthy(doc.get(f)):
            return False
    return True


def _cross_xor(doc, args, mongo_record, field_check_results) -> bool:
    fields = args.get("fields", []) if isinstance(args, dict) else []
    if not fields:
        return False
    count = 0
    for f in fields:
        passed = field_check_results.get(f)
        if passed is True or (passed is None and _truthy(doc.get(f))):
            count += 1
    return count == 1


CROSS_FIELD_CHECKS = {
    "any_of": _cross_any_of,
    "all_of": _cross_all_of,
    "xor": _cross_xor,
}


# ─────────────────────────────────────────────────────────────────────────────
# DOCUMENT VALIDITY EVALUATOR
# ─────────────────────────────────────────────────────────────────────────────

def evaluate_document(doc_def: Dict[str, Any],
                      extracted: Dict[str, Any],
                      mongo_record: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Evaluate a single document instance against its guideline definition.

    Returns:
      {
        "is_valid":       bool,
        "field_results":  { field_key: bool },
        "cross_results":  [ { name, passed } ],
        "failed_fields":  [ field_key ],   # fields whose check returned False
      }

    A document is `is_valid` iff every field with an explicit check passed AND
    every cross-field check passed. Fields without a check don't contribute to
    validity (they're extraction-only).
    """
    if not doc_def or not isinstance(doc_def, dict):
        return {"is_valid": False, "field_results": {}, "cross_results": [], "failed_fields": []}

    fields = doc_def.get("fields") or []
    cross_checks = doc_def.get("crossFieldChecks") or []
    mongo_record = mongo_record or {}

    field_results: Dict[str, bool] = {}
    failed_fields = []

    for f in fields:
        check = f.get("check")
        if not check or not isinstance(check, dict):
            continue
        name = check.get("name")
        args = check.get("args") or {}
        fn = FIELD_CHECKS.get(name)
        if not fn:
            # Unknown check name — treat as failed but don't crash.
            field_results[f["key"]] = False
            failed_fields.append(f["key"])
            continue
        value = extracted.get(f["key"])
        try:
            passed = bool(fn(value, args, extracted, mongo_record))
        except Exception:
            passed = False
        field_results[f["key"]] = passed
        if not passed:
            failed_fields.append(f["key"])

    cross_results = []
    for c in cross_checks:
        name = c.get("name")
        args = c.get("args") or {}
        fn = CROSS_FIELD_CHECKS.get(name)
        if not fn:
            cross_results.append({"name": name, "passed": False, "reason": "unknown check"})
            continue
        try:
            passed = bool(fn(extracted, args, mongo_record, field_results))
        except Exception:
            passed = False
        cross_results.append({"name": name, "args": args, "passed": passed})

    is_valid = (not failed_fields) and all(cr["passed"] for cr in cross_results)

    return {
        "is_valid": is_valid,
        "field_results": field_results,
        "cross_results": cross_results,
        "failed_fields": failed_fields,
    }
