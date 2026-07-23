"""
Rollup evaluator — evaluates admin-defined verification rollup expressions
against the standardized extraction output.

The rollup tree is a small nested-JSON DSL. Each node has:
  { "op": "<operator>", "args": [ ... ] }

Operators (15):
  - Logical:    and, or, not, true, false
  - Document:   document_present, document_valid
  - Field:      field_truthy, field_equals
  - Category:   any_document_valid_in_category, any_document_present_in_category
  - Multi-doc:  all_documents_valid, all_documents_present
  - Record:     record_field_equals, record_field_truthy

`args` semantics vary per operator — see OPERATORS below.
"""

from typing import Any, Dict, List, Optional
from engines.bedrock.check_library import evaluate_document, _truthy, _to_number


def _flatten_documents(extracted: Dict[str, Any]) -> Dict[str, Any]:
    """Given standardized_extraction output ({cat_key: {doc_key: doc_dict}, summary: {}}),
    return { doc_key: doc_dict } across every category.
    """
    out = {}
    for cat_key, cat_val in extracted.items():
        if cat_key == "summary":
            continue
        if isinstance(cat_val, dict):
            for dk, dv in cat_val.items():
                if isinstance(dv, dict):
                    out[dk] = dv
    return out


def _doc_def_by_key(guidelines: Dict[str, Any], doc_key: str) -> Optional[Dict[str, Any]]:
    for d in (guidelines or {}).get("documents", []) or []:
        if d.get("key") == doc_key:
            return d
    return None


def _docs_in_category(guidelines: Dict[str, Any], category_key: str) -> List[Dict[str, Any]]:
    return [d for d in (guidelines or {}).get("documents", []) or []
            if d.get("category") == category_key]


def _eval_document_valid(guidelines, extracted_docs, mongo_record, doc_key: str) -> bool:
    doc_def = _doc_def_by_key(guidelines, doc_key)
    if not doc_def:
        return False
    extracted = extracted_docs.get(doc_key)
    if not extracted:
        return False
    result = evaluate_document(doc_def, extracted, mongo_record)
    return bool(result.get("is_valid"))


def evaluate_expression(expr: Any,
                        ctx: Dict[str, Any]) -> bool:
    """Recursively evaluate a rollup expression node.

    ctx keys:
      - guidelines:    the DocumentGuidelines JSON
      - extracted:     the standardized extraction output (category-grouped)
      - extracted_docs: flat { doc_key: doc_dict } derived from extracted
      - mongo_record:  the master Mongo row (dict)
    """
    if expr is None:
        return False
    if not isinstance(expr, dict):
        return bool(expr)

    op = expr.get("op")
    args = expr.get("args") or []

    if op == "true":
        return True
    if op == "false":
        return False
    if op == "and":
        return all(evaluate_expression(a, ctx) for a in args)
    if op == "or":
        return any(evaluate_expression(a, ctx) for a in args)
    if op == "not":
        if not args:
            return False
        return not evaluate_expression(args[0], ctx)

    if op == "document_present":
        doc_key = args[0] if args else None
        return doc_key in ctx["extracted_docs"] if doc_key else False

    if op == "document_valid":
        doc_key = args[0] if args else None
        if not doc_key:
            return False
        return _eval_document_valid(
            ctx["guidelines"], ctx["extracted_docs"], ctx["mongo_record"], doc_key
        )

    if op == "field_truthy":
        if len(args) < 2:
            return False
        doc_key, field_key = args[0], args[1]
        doc = ctx["extracted_docs"].get(doc_key) or {}
        return _truthy(doc.get(field_key))

    if op == "field_equals":
        if len(args) < 3:
            return False
        doc_key, field_key, value = args[0], args[1], args[2]
        doc = ctx["extracted_docs"].get(doc_key) or {}
        return doc.get(field_key) == value

    if op in ("field_gt", "field_lt", "field_gte", "field_lte"):
        if len(args) < 3:
            return False
        doc_key, field_key, threshold = args[0], args[1], args[2]
        doc = ctx["extracted_docs"].get(doc_key) or {}
        v = _to_number(doc.get(field_key))
        t = _to_number(threshold)
        if v is None or t is None:
            return False
        if op == "field_gt":
            return v > t
        if op == "field_lt":
            return v < t
        if op == "field_gte":
            return v >= t
        if op == "field_lte":
            return v <= t

    if op == "any_document_valid_in_category":
        cat_key = args[0] if args else None
        if not cat_key:
            return False
        for d in _docs_in_category(ctx["guidelines"], cat_key):
            if _eval_document_valid(
                ctx["guidelines"], ctx["extracted_docs"], ctx["mongo_record"], d.get("key")
            ):
                return True
        return False

    if op == "any_document_present_in_category":
        cat_key = args[0] if args else None
        if not cat_key:
            return False
        for d in _docs_in_category(ctx["guidelines"], cat_key):
            if d.get("key") in ctx["extracted_docs"]:
                return True
        return False

    if op == "all_documents_valid":
        keys = args[0] if args and isinstance(args[0], list) else args
        for k in keys:
            if not _eval_document_valid(
                ctx["guidelines"], ctx["extracted_docs"], ctx["mongo_record"], k
            ):
                return False
        return len(keys) > 0

    if op == "all_documents_present":
        keys = args[0] if args and isinstance(args[0], list) else args
        for k in keys:
            if k not in ctx["extracted_docs"]:
                return False
        return len(keys) > 0

    if op == "record_field_equals":
        if len(args) < 2:
            return False
        field_key, value = args[0], args[1]
        return (ctx["mongo_record"] or {}).get(field_key) == value

    if op == "record_field_truthy":
        if not args:
            return False
        field_key = args[0]
        return _truthy((ctx["mongo_record"] or {}).get(field_key))

    if op == "record_field_contains":
        if len(args) < 2:
            return False
        field_key, needle = args[0], args[1]
        val = (ctx["mongo_record"] or {}).get(field_key)
        if not isinstance(val, str) or not isinstance(needle, str):
            return False
        return needle.lower() in val.lower()

    # Unknown operator — fail closed.
    return False


def _pick_invalid_remark(invalid_remarks: List[Dict[str, Any]], ctx: Dict[str, Any]) -> str:
    """Return the first remark whose `when` expression passes."""
    for r in invalid_remarks or []:
        when = r.get("when")
        if when is None:
            return r.get("message") or ""
        try:
            if evaluate_expression(when, ctx):
                return r.get("message") or ""
        except Exception:
            continue
    return ""


def apply_rollups(rollups_config: Dict[str, Any],
                  standardized_extraction: Dict[str, Any],
                  guidelines: Dict[str, Any],
                  mongo_record: Dict[str, Any]) -> Dict[str, Any]:
    """Evaluate every rollup entry and return a `verification_status_json`
    fragment containing the rollup keys + a `verification_result` sub-object
    keyed by `{rollup_key}_result` with the remark.

    Callers merge this into their existing verification_status_json.
    """
    if not rollups_config or not rollups_config.get("rollups"):
        return {}

    extracted_docs = _flatten_documents(standardized_extraction or {})

    ctx = {
        "guidelines": guidelines or {},
        "extracted": standardized_extraction or {},
        "extracted_docs": extracted_docs,
        "mongo_record": mongo_record or {},
    }

    output: Dict[str, Any] = {"verification_result": {}}

    for rollup in rollups_config.get("rollups") or []:
        key = rollup.get("key")
        if not key:
            continue

        valid_value = rollup.get("validValue") or "valid"
        invalid_value = rollup.get("invalidValue") or "invalid"
        valid_if = rollup.get("validIf")
        fallback_to = rollup.get("fallbackTo")

        passed = False
        try:
            passed = evaluate_expression(valid_if, ctx)
        except Exception:
            passed = False

        if not passed and fallback_to is not None:
            try:
                passed = evaluate_expression(fallback_to, ctx)
            except Exception:
                pass

        output[key] = valid_value if passed else invalid_value

        if passed:
            remark = rollup.get("validRemark") or ""
        else:
            remark = _pick_invalid_remark(rollup.get("invalidRemarks") or [], ctx)

        output["verification_result"][f"{key}_result"] = remark

    return output
