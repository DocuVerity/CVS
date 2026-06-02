from docx import Document
import ast


def normalize_key(k: str) -> str:
    return k.strip().lower().replace(" ", "_")


def safe_eval_list(text):
    if not text:
        return []
    try:
        return ast.literal_eval(text)
    except:
        return []


def safe_int(val):
    try:
        return int(str(val).replace(",", "").strip())
    except:
        return 0


def parse_corrected_docx(path):
    doc = Document(path)

    rules = []

    for table in doc.tables:
        raw_headers = [c.text.strip() for c in table.rows[0].cells]
        headers = [normalize_key(h) for h in raw_headers]

        for row in table.rows[1:]:
            values = [c.text.strip() for c in row.cells]
            data = dict(zip(headers, values))

            rule_id = data.get("rule_id", "").strip()

            if not rule_id:
                continue  # ignore empty rows

            rule = {
                "rule_id": rule_id,
                "conditions": safe_eval_list(data.get("conditions")),
                "payout": safe_int(data.get("payout")),
                "excel_lookups": safe_eval_list(data.get("excel_lookups")),
            }

            rules.append(rule)

    return {"rules": rules}
