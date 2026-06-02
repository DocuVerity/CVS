import os
import pandas as pd
from docx import Document
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from utils.logger import log


def normalize_rules(extended_rules, out_dir):
    log("PHASE4", "Generating normalized DOCX")

    doc = Document()

    title = doc.add_heading("Sales Promotion Rules", 0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_paragraph(
        f"Generated on: {pd.Timestamp.now().strftime('%d %b %Y')}"
    ).alignment = WD_ALIGN_PARAGRAPH.CENTER

    for program in extended_rules.get("extended_rules", []):
        program_title = program.get("program_title", "Unknown Program")
        rules = program.get("execution_flow", [])

        doc.add_page_break()
        h = doc.add_heading(program_title, level=1)
        h.alignment = WD_ALIGN_PARAGRAPH.CENTER

        if not rules:
            doc.add_paragraph("No rules extracted.")
            continue

        # Dynamic columns
        columns = set()
        for r in rules:
            columns.update(r.keys())

        columns = list(columns)
        table = doc.add_table(rows=1, cols=len(columns))
        table.style = "Table Grid"

        for i, col in enumerate(columns):
            cell = table.rows[0].cells[i]
            run = cell.paragraphs[0].add_run(col)
            run.bold = True

        for rule in rules:
            row = table.add_row().cells
            for i, col in enumerate(columns):
                row[i].text = str(rule.get(col, ""))

    path = os.path.join(out_dir, "normalized_rules.docx")
    doc.save(path)

    log("PHASE4", f"Saved DOCX → {path}")
