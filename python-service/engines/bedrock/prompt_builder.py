"""
Prompt builder — assembles the Bedrock Claude prompt dynamically from the
DocumentGuidelines singleton document.

The old CVS pdf_processor.py has this prompt hardcoded (TARGET_DOCUMENTS,
DOCUMENT_KEY_MAPPING, and a giant f-string). Phase 2 replaces that with a
data-driven builder so admins can control the document universe via the UI.
"""

from typing import Any, Dict, List


def _fields_summary(fields: List[Dict[str, Any]]) -> str:
    """Render a document's fields as a bullet list Claude can follow."""
    if not fields:
        return "  (no specific fields to extract for this document)"
    lines = []
    for f in fields:
        key = f.get("key", "")
        label = f.get("label", "")
        ftype = f.get("type", "string")
        lines.append(f"  - {key} ({ftype}): {label}")
    return "\n".join(lines)


def _keywords_summary(keywords: List[str]) -> str:
    if not keywords:
        return ""
    return "Identify by keywords/phrases: " + ", ".join(f'"{k}"' for k in keywords)


def _example_stub_for_field(field: Dict[str, Any]) -> Any:
    """Return a JSON-schema-style example value for a given field type."""
    ftype = field.get("type", "string")
    if ftype == "boolean":
        return False
    if ftype == "number":
        return 0
    return ""


def build_target_documents(documents: List[Dict[str, Any]]) -> List[str]:
    """Ordered LLM-facing document type list (llmTypeName) + trailing 'unknown'."""
    names = []
    for d in documents:
        name = d.get("llmTypeName") or d.get("key")
        if name and name not in names:
            names.append(name)
    if "unknown" not in names:
        names.append("unknown")
    return names


def build_document_key_mapping(documents: List[Dict[str, Any]]) -> Dict[str, str]:
    """llmTypeName -> internal key (e.g. 'sales_tax_invoice' -> 'tax_invoice')."""
    mapping = {}
    for d in documents:
        llm = d.get("llmTypeName")
        key = d.get("key")
        if llm and key:
            mapping[llm] = key
    return mapping


def build_prompt(customer_name: str,
                 chassis_number: str,
                 guidelines: Dict[str, Any]) -> str:
    """Assemble the full LLM prompt from the guidelines singleton."""
    categories = guidelines.get("categories") or []
    documents = guidelines.get("documents") or []

    target_documents = build_target_documents(documents)

    # Group documents by category, respecting category.order
    cat_by_key = {c.get("key"): c for c in categories}
    docs_by_cat: Dict[str, List[Dict[str, Any]]] = {}
    for d in documents:
        cat = d.get("category") or "_uncategorized"
        docs_by_cat.setdefault(cat, []).append(d)
    for cat in docs_by_cat:
        docs_by_cat[cat].sort(key=lambda d: d.get("order", 100))

    ordered_cats = sorted(
        [c for c in categories if c.get("key") in docs_by_cat],
        key=lambda c: c.get("order", 100)
    )

    # ── Build the numbered rule sections ──────────────────────────────────
    sections: List[str] = []

    sections.append("Analyze the attached PDF document.")
    sections.append(
        f"\nMongoDB Record:\n\nCustomer Name:\n{customer_name}\n\nChassis Number:\n{chassis_number}"
    )

    sections.append("\nTasks:\n")

    sections.append(
        "1. Identify all document types present in the PDF.\n\n"
        "Possible document types:\n\n"
        f"{target_documents}"
    )

    rule_no = 2
    for cat in ordered_cats:
        cat_label = cat.get("label", cat.get("key", "Documents"))
        docs = docs_by_cat.get(cat.get("key"), [])
        if not docs:
            continue

        block_lines = [f"{rule_no}. For {cat_label}:"]
        for d in docs:
            block_lines.append(f"\n- {d.get('llmTypeName', d.get('key'))} ({d.get('label','')})")
            kw = _keywords_summary(d.get("keywords") or [])
            if kw:
                block_lines.append(f"  {kw}")
            fields = d.get("fields") or []
            if fields:
                block_lines.append("  Extract these fields:")
                block_lines.append(_fields_summary(fields))
        sections.append("\n".join(block_lines))
        rule_no += 1

    # Guidance rules
    sections.append(
        f"{rule_no}. If amounts are not present, return 0."
    )
    rule_no += 1
    sections.append(
        f"{rule_no}. Approximate matching is allowed. Minor OCR mistakes are acceptable."
    )
    rule_no += 1
    sections.append(
        f"{rule_no}. Return STRICTLY VALID JSON ONLY. "
        "Do not return markdown. Do not return explanation text."
    )

    # ── Expected JSON envelope ────────────────────────────────────────────
    # Build one representative stub covering the superset of all field keys
    # across all documents. Claude fills what applies per document.
    all_field_keys = {}
    for d in documents:
        for f in d.get("fields") or []:
            k = f.get("key")
            if k and k not in all_field_keys:
                all_field_keys[k] = _example_stub_for_field(f)

    # Always include the classification + generic validation booleans expected
    # downstream by pdf_processor.py.
    core_stub = {
        "document_type": "",
        "customer_name_extracted": "",
        "vin_extracted": "",
        "customer_name_match": False,
        "vin_match": False,
        "dealer_stamp_present": False,
        "dealer_signature_present": False,
        "customer_signature_present": False,
        "overall_validation": False,
    }
    stub = {**core_stub, **all_field_keys}

    # Serialize the stub manually so JSON booleans render as `false` and the
    # whole thing is readable inside an f-string prompt.
    import json
    envelope = {
        "documents_found": [stub],
        "summary": {
            "customer_verification": "",
            "vehicle_verification": "",
            "document_verification": "",
            "exchange_documents_found": [],
            "corporate_documents_found": [],
            "overall_status": "",
        },
    }
    envelope_str = json.dumps(envelope, indent=4)

    sections.append("\nExpected JSON format:\n\n" + envelope_str)

    return "\n\n".join(sections)
