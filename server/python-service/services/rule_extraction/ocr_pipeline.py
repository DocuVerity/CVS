import os
import easyocr
from PIL import Image

# --------------------------------------------------
# EASYOCR PIPELINE (WITH BOUNDING BOXES)
# --------------------------------------------------

def extract_text_from_images(image_paths):
    """
    Returns:
    {
        "full_text": str,
        "blocks": [
            {
                "page": int,
                "bbox": [[x,y],...],
                "text": str,
                "confidence": float
            }
        ]
    }
    """

    print("[OCR] Initializing EasyOCR reader (lang=en)")
    reader = easyocr.Reader(['en'], gpu=False)

    ocr_blocks = []
    all_lines = []

    for page_idx, img_path in enumerate(image_paths, start=1):
        print(f"[OCR] Processing page {page_idx}: {img_path}")

        if not os.path.exists(img_path):
            print(f"[OCR] Image not found: {img_path}")
            continue

        # -------------------------------
        # Image normalization
        # -------------------------------
        try:
            img = Image.open(img_path).convert("RGB")

            max_side = 3000
            w, h = img.size
            if max(w, h) > max_side:
                scale = max_side / max(w, h)
                new_size = (int(w * scale), int(h * scale))
                print(f"[OCR] Resizing {img.size} → {new_size}")
                img = img.resize(new_size)
                img.save(img_path)

        except Exception as e:
            print(f"[OCR] Image preprocessing failed: {e}")
            continue

        # -------------------------------
        # OCR
        # -------------------------------
        try:
            results = reader.readtext(img_path, detail=1)

            for bbox, text, confidence in results:
                if not text or not text.strip():
                    continue

                clean_text = text.strip()

                block = {
                    "page": page_idx,
                    "bbox": bbox,
                    "text": clean_text,
                    "confidence": round(float(confidence), 3)
                }

                ocr_blocks.append(block)
                all_lines.append(clean_text)

        except Exception as e:
            print(f"[OCR] OCR failed on page {page_idx}: {e}")
            continue

    print(f"[OCR] Total OCR blocks: {len(ocr_blocks)}")

    return {
        "full_text": "\n".join(all_lines),
        "blocks": ocr_blocks
    }
