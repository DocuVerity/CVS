# excel/excel_reader.py
import os
import pandas as pd
from collections import defaultdict

def read_all_excels(excel_dir):
    """
    Reads ALL Excel files and returns EXACT sheet and column names.
    No normalization. No assumptions.
    """
    meta = defaultdict(set)

    for file in os.listdir(excel_dir):
        if not file.lower().endswith(".xlsx"):
            continue

        path = os.path.join(excel_dir, file)
        xls = pd.ExcelFile(path)

        for sheet in xls.sheet_names:
            df = pd.read_excel(xls, sheet_name=sheet, nrows=0)
            for col in df.columns:
                meta[sheet].add(col)

    # convert sets → lists (JSON-safe)
    return {sheet: sorted(cols) for sheet, cols in meta.items()}
