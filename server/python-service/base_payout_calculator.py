import os
import sys
import json
import pandas as pd
import traceback
from sockets.socket_client import connect, emit, emit_with_ack

# --------------------------------------------------
# Paths
# --------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INPUT_DIR = os.path.join(BASE_DIR, "input")
OUTPUT_DIR = os.path.join(BASE_DIR, "output")

# --------------------------------------------------
# ENTRY POINT
# --------------------------------------------------

def run():
    try:
        print("[INFO] Connecting to Socket.IO...")
        connect()

        emit("payoutStatus", {"status": "Processing Base Payout..."})

        # --------------------------------------------------
        # LOAD INPUT FILES
        # --------------------------------------------------
        conso_path = os.path.join(INPUT_DIR, "Conso.xlsx")
        sold_path = os.path.join(INPUT_DIR, "Sold Cars.xlsx")

        if not os.path.exists(conso_path):
            raise FileNotFoundError("Conso.xlsx not found in input folder")

        if not os.path.exists(sold_path):
            raise FileNotFoundError("Sold Cars.xlsx not found in input folder")


        print(f"[LOAD] {conso_path}")
        dealers_df = pd.read_excel(conso_path, sheet_name="Dealers")
        models_df = pd.read_excel(conso_path, sheet_name="Models")
        targets_df = pd.read_excel(conso_path, sheet_name="Targets")
        list_df = pd.read_excel(conso_path, sheet_name="List")
        demo_df = pd.read_excel(conso_path, sheet_name="Demo")
        achievements_df = pd.read_excel(conso_path, sheet_name="Achievements")

        print(f"[LOAD] {sold_path}")
        sales_df = pd.read_excel(sold_path, sheet_name=0)

        # --------------------------------------------------
        # DEALER BASE DATA
        # --------------------------------------------------
        dealer_df = pd.merge(
            targets_df,
            achievements_df,
            on="Dealer Code",
            how="left"
        )

        dealer_df.rename(
            columns={"Achievement": "Prev_Achievement"},
            inplace=True
        )

        dealer_df["Prev_Achievement"] = dealer_df["Prev_Achievement"].fillna(0)
        dealer_df["Prev_target"] = dealer_df["Targets"] < dealer_df["Prev_Achievement"]
        dealer_df["Achievement"] = 0

        # --------------------------------------------------
        # SALES ENRICHMENT
        # --------------------------------------------------
        sales_df["Type"] = sales_df["VIN Number"].isin(
            demo_df["VIN Number"]
        ).map({True: "Demo", False: "Retail"})

        sales_df = pd.merge(sales_df, models_df, on="Model Code", how="left")

        sales_df["Empty Col"] = ""

        sales_df = sales_df.merge(list_df, on="VIN Number", how="left")

        # Normalize Base Amount
        if "Base Amount (INR)_x" in sales_df.columns:
            sales_df["Base Amount (INR)"] = sales_df["Base Amount (INR)_x"]
        elif "Base Amount (INR)" not in sales_df.columns:
            raise ValueError("Base Amount (INR) column missing")

        sales_df["Discount"] = 0.0
        sales_df["Final Cost"] = 0.0

        # --------------------------------------------------
        # CONSOLIDATION
        # --------------------------------------------------
        conso_df = pd.merge(
            sales_df,
            dealer_df,
            on="Dealer Code",
            how="left"
        )

        # --------------------------------------------------
        # BASE PAYOUT RULES
        # --------------------------------------------------

        # Rule 1: Previous Target Achieved → 0.5%
        conso_df.loc[
            conso_df["Prev_target"] == True,
            "Discount"
        ] += conso_df["Base Amount (INR)"] * 0.005

        # Rule 2: Demo Car → 10%
        conso_df.loc[
            conso_df["Type"].str.lower() == "demo",
            "Discount"
        ] += conso_df["Base Amount (INR)"] * 0.10

        # Rule 3: PLC Category → Flat 200000
        conso_df.loc[
            conso_df["Category Tag"] == "PLC",
            "Discount"
        ] += 200000

        conso_df["Final Cost"] = (
            conso_df["Base Amount (INR)"] - conso_df["Discount"]
        )

        # --------------------------------------------------
        # UPDATE DEALER ACHIEVEMENTS
        # --------------------------------------------------
        dealer_sales_count = (
            conso_df.groupby("Dealer Code")
            .size()
            .reset_index(name="sales_count")
        )

        dealer_df = dealer_df.merge(
            dealer_sales_count,
            on="Dealer Code",
            how="left"
        )

        dealer_df["sales_count"] = dealer_df["sales_count"].fillna(0).astype(int)
        dealer_df["Achievement"] = dealer_df["sales_count"]
        dealer_df.drop(columns=["sales_count"], inplace=True)

        # --------------------------------------------------
        # WRITE OUTPUT EXCEL
        # --------------------------------------------------
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        output_file = "base_payout_output.xlsx"
        output_path = os.path.join(OUTPUT_DIR, output_file)

        print(f"[SAVE] {output_path}")

        with pd.ExcelWriter(output_path, engine="openpyxl") as writer:
            conso_df.to_excel(
                writer,
                sheet_name="Consolidated",
                index=False
            )

            dealer_df.to_excel(
                writer,
                sheet_name="Updated Dealer",
                index=False
            )

        # --------------------------------------------------
        # PREVIEW (TOP 20)
        # --------------------------------------------------
        preview_df = conso_df.head(20).copy()
        preview_df = preview_df.where(pd.notnull(preview_df), None)
        preview_df = preview_df.astype(str)

        preview = json.loads(
            preview_df.to_json(
                orient="records",
                force_ascii=False
            )
        )

        emit_with_ack("payoutCompleted", {
            "message": "Base payout processing completed",
            "outputFile": output_file,
            "preview": preview
        })

        print("[OK] Base payout job completed")

    except Exception as e:
        print("[ERROR] Base payout failed")
        traceback.print_exc()

        try:
            emit("payoutFailed", {
                "message": "Base payout failed",
                "error": str(e)
            })
        except Exception:
            pass

    time.sleep(5)

if __name__ == "__main__":
    run()
