# main.py

import argparse
from pipelines.phase1_ocr_pipeline import Phase1OCRPipeline
from pipelines.phase2_llm_pipeline import Phase2LLMPipeline


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--phase", required=True, choices=["phase1", "phase2"])
    parser.add_argument("--pdf", help="PDF path for phase1")
    parser.add_argument("--record_id", help="Record ID")
    parser.add_argument("--chassis_number", help="Chassis number")

    args = parser.parse_args()

    if args.phase == "phase1":
        pipeline = Phase1OCRPipeline()
        pipeline.process_pdf(args.pdf, args.record_id, args.chassis_number)

    elif args.phase == "phase2":
        pipeline = Phase2LLMPipeline()
        pipeline.process_all()
