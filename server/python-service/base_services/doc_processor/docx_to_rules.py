from docx import Document


def parse_corrected_docx(path):
    doc = Document(path)

    programs = []
    current_program = None

    for para in doc.paragraphs:
        if para.style.name.startswith("Heading 1"):
            if current_program:
                programs.append(current_program)
            current_program = {
                "program_title": para.text.strip(),
                "rules": []
            }

    if current_program:
        programs.append(current_program)

    for table in doc.tables:
        headers = [c.text.strip() for c in table.rows[0].cells]

        for row in table.rows[1:]:
            rule = {}
            for idx, cell in enumerate(row.cells):
                rule[headers[idx]] = cell.text.strip()
            if programs:
                programs[-1]["rules"].append(rule)

    return {"sales_promotion_rules": programs}
