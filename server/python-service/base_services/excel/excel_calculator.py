import os
import re
import pandas as pd
from datetime import datetime
from utils.logger import log


# --------------------------------------------------
# NORMALIZATION HELPERS
# --------------------------------------------------
def norm_program(name: str) -> str:
    return name.replace("'", "").replace("’", "").replace("%", "").strip().lower()


# --------------------------------------------------
# CONDITION PARSER
# --------------------------------------------------
def evaluate_conditions(conditions, row):

    def find_value(field, row):
        field = field.lower().strip()

        for col, val in row.items():
            col_l = col.lower().strip()

            if "retail" in field and "retail" in col_l:
                return val
            if "wholesale" in field and "wholesale" in col_l:
                return val
            if field in col_l:
                return val

        return None

    for cond in conditions:

        field = cond["field"].lower()
        op = cond["operator"]
        raw_target = cond["value"]

        value = find_value(field, row)

        if value is None or pd.isna(value):
            return False

        try:
            value = float(value)
            target = float(str(raw_target).replace("%", "").strip())
        except:
            return False

        if op == ">=" and not value >= target:
            return False
        if op == "<=" and not value <= target:
            return False
        if op == ">" and not value > target:
            return False
        if op == "<" and not value < target:
            return False

    return True


# --------------------------------------------------
# CORE CALCULATOR
# --------------------------------------------------
def excel_calculator(input_excel_dir, mapper, extended_rules, output_path):

    log("CALCULATOR", "Starting Excel payout calculation")

    mapper_norm = {norm_program(k): v for k, v in mapper.items()}
    writer = pd.ExcelWriter(output_path, engine="xlsxwriter")

    for program in extended_rules.get("extended_rules", []):

        title = program.get("program_title")
        if not title:
            continue

        log("CALCULATOR", f"---- PROGRAM START: {title} ----")

        program_key = norm_program(title)
        program_map = mapper_norm.get(program_key, {}).get("sheets", {})
        rules = program.get("execution_flow", [])

        ws_df = None
        rtl_df = None
        target_df = None

        # ---------------------------
        # LOAD SHEETS
        # ---------------------------
        for file in os.listdir(input_excel_dir):
            if not file.endswith(".xlsx"):
                continue

            path = os.path.join(input_excel_dir, file)

            for sheet, cols in program_map.items():
                try:
                    df = pd.read_excel(path, sheet_name=sheet)
                except:
                    continue

                if "target" in sheet.lower():
                    if "Dealer Rollout" in df.columns:
                        df.rename(columns={"Dealer Rollout": "DEALER"}, inplace=True)

                    if all(c in df.columns for c in ["DEALER", "Wholesale Target", "Retail Target"]):
                        target_df = df[["DEALER", "Wholesale Target", "Retail Target"]]

                elif "ws" in sheet.lower():
                    if "DEALER" in df.columns:
                        ws_df = df[["DEALER"]]

                elif "rtl" in sheet.lower():
                    if "DEALER" in df.columns:
                        rtl_df = df[["DEALER"]]

        # ---------------------------
        # AGGREGATION
        # ---------------------------
        if ws_df is not None:
            ws_counts = ws_df.groupby("DEALER").size().reset_index(name="WS_COUNT")
        else:
            ws_counts = pd.DataFrame(columns=["DEALER", "WS_COUNT"])

        if rtl_df is not None:
            rtl_counts = rtl_df.groupby("DEALER").size().reset_index(name="RTL_COUNT")
        else:
            rtl_counts = pd.DataFrame(columns=["DEALER", "RTL_COUNT"])

        combined = ws_counts.merge(rtl_counts, on="DEALER", how="outer").fillna(0)

        if target_df is not None:
            combined = combined.merge(target_df, on="DEALER", how="left")

        # ---------------------------
        # ACHIEVEMENT %
        # ---------------------------
        # combined["Overall Wholesales Target Achievement"] = (
        #     combined["WS_COUNT"] / combined["Wholesale Target"]
        # ).fillna(0)

        # combined["Overall Retail Target Achievement"] = (
        #     combined["RTL_COUNT"] / combined["Retail Target"]
        # ).fillna(0)


        if "Wholesale Target" in combined.columns:
            combined["Overall Wholesales Target Achievement"] = (
                combined["WS_COUNT"] / combined["Wholesale Target"]
            ).fillna(0)
        else:
            combined["Overall Wholesales Target Achievement"] = 0

        if "Retail Target" in combined.columns:
            combined["Overall Retail Target Achievement"] = (
                combined["RTL_COUNT"] / combined["Retail Target"]
            ).fillna(0)
        else:
            combined["Overall Retail Target Achievement"] = 0


        # ---------------------------
        # APPLY RULES
        # ---------------------------
        payouts = []

        for _, row in combined.iterrows():
            payout = 0
            for rule in rules:
                if evaluate_conditions(rule.get("conditions", []), row):
                    payout = int(rule.get("payout", 0))
                    break
            payouts.append(payout)

        combined["payout_amount"] = payouts

        combined.to_excel(writer, sheet_name=title[:31], index=False)

        log("CALCULATOR", f"---- PROGRAM END: {title} ----")

    writer.close()
    log("CALCULATOR", f"Payout file generated → {output_path}")
