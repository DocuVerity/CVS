# # extraction_service/stamp_signature_extractor.py

# import os
# import re
# import cv2
# import numpy as np
# import easyocr
# from pdf2image import convert_from_path


# class StampAndSignatureExtractor:
#     def __init__(self, processor):
#         self.processor = processor
#         self.reader = easyocr.Reader(['en'], gpu=False)

#         self.DOCUMENT_TYPES = {
#             "Delivery Acknowledgement Note (DAN)": [
#                 "delivery acknowledgement",
#                 "delivery acknowledgment",
#                 "delivery acknowledgement note",
#                 "dan"
#             ],
#             "Sales Tax Invoice": [
#                 "sales tax invoice",
#                 "tax invoice",
#                 "invoice no",
#                 "invoice number",
#                 "gstin"
#             ],
#             "Customer Discount Declaration Note": [
#                 "discount declaration",
#                 "customer discount",
#                 "discount note",
#                 "declaration note"
#             ]
#         }

#         self.CUSTOMER_SIGN_KEYWORDS = [
#             "customer signature",
#             "customer sign",
#             "signature of customer",
#             "new car owner sign",
#             "new car owner",
#             "owner sign",
#             "customer declaration",
#             "buyer signature",
#             "purchaser signature"
#         ]

#         self.DEALER_STAMP_KEYWORDS = [
#             "authorized signatory",
#             "authorised signatory",
#             "for company",
#             "for dealership",
#             "dealer stamp",
#             "stamp of dealership",
#             "company stamp",
#             "seal and signature"
#         ]

#     # ----------------------------------------------------
#     # Utilities
#     # ----------------------------------------------------
#     def _clean_text(self, t):
#         return re.sub(r"[^a-zA-Z0-9 ]", " ", t.lower())

#     def _identify_document(self, text):
#         text = text.lower()
#         for doc, keys in self.DOCUMENT_TYPES.items():
#             for k in keys:
#                 if k in text:
#                     return doc
#         return "Unknown Document"

#     def _find_anchor_boxes(self, ocr_results, keywords):
#         anchors = []
#         for (bbox, text, conf) in ocr_results:
#             txt = self._clean_text(text)
#             for key in keywords:
#                 if key in txt:
#                     anchors.append(np.array(bbox).astype(int))
#         return anchors

#     def _expand_bbox(self, bbox, img_shape):
#         h, w = img_shape[:2]
#         x1 = np.min(bbox[:, 0])
#         y1 = np.min(bbox[:, 1])
#         x2 = np.max(bbox[:, 0])
#         y2 = np.max(bbox[:, 1])

#         return (
#             max(0, x1 - 300),
#             max(0, y1),
#             min(w, x2 + 300),
#             min(h, y2 + 400)
#         )

#     def _ink_present(self, region):
#         if region.size == 0:
#             return False

#         gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
#         blur = cv2.GaussianBlur(gray, (5, 5), 0)
#         edges = cv2.Canny(blur, 50, 150)

#         ratio = np.sum(edges > 0) / edges.size
#         return ratio > 0.01

#     # ----------------------------------------------------
#     # MAIN EXTRACTION
#     # ----------------------------------------------------
#     def extract(self, page_data_list, image_folder):
#         results = []

#         for idx, page in enumerate(page_data_list):
#             image_path = os.path.join(image_folder, page["page_key"])

#             if not os.path.exists(image_path):
#                 continue

#             image = cv2.imread(image_path)
#             if image is None:
#                 continue

#             ocr_results = self.reader.readtext(image)
#             ocr_texts = [t[1] for t in ocr_results]

#             document_type = self._identify_document(" ".join(ocr_texts))

#             # Skip unknown docs
#             if document_type not in self.DOCUMENT_TYPES:
#                 results.append({
#                     "page": idx + 1,
#                     "document_type": document_type,
#                     "customer_signature": False,
#                     "dealer_stamp": False
#                 })
#                 continue

#             customer_boxes = self._find_anchor_boxes(
#                 ocr_results, self.CUSTOMER_SIGN_KEYWORDS
#             )

#             dealer_boxes = self._find_anchor_boxes(
#                 ocr_results, self.DEALER_STAMP_KEYWORDS
#             )

#             customer_present = False
#             dealer_present = False

#             for box in customer_boxes:
#                 x1, y1, x2, y2 = self._expand_bbox(box, image.shape)
#                 if self._ink_present(image[y1:y2, x1:x2]):
#                     customer_present = True
#                     break

#             for box in dealer_boxes:
#                 x1, y1, x2, y2 = self._expand_bbox(box, image.shape)
#                 if self._ink_present(image[y1:y2, x1:x2]):
#                     dealer_present = True
#                     break

#             results.append({
#                 "page": idx + 1,
#                 "document_type": document_type,
#                 "customer_signature": customer_present,
#                 "dealer_stamp": dealer_present
#             })

#         return results


# extraction_service/stamp_signature_extractor.py

import os
import re
import cv2
import numpy as np


class StampAndSignatureExtractor:
    def __init__(self, processor, debug=True):
        self.processor = processor
        self.debug = debug

        self.CUSTOMER_SIGN_KEYWORDS = [
            "customer signature",
            "customer sign",
            "signature of customer",
            "new car owner sign",
            "new car owner",
            "owner sign",
            "buyer signature",
            "purchaser signature"
        ]

        self.DEALER_STAMP_KEYWORDS = [
            "authorized signatory",
            "authorised signatory",
            "for company",
            "for dealership",
            "dealer stamp",
            "company stamp",
            "seal and signature"
        ]

    # ----------------------------------------------------
    # Utilities
    # ----------------------------------------------------
    def _log(self, msg):
        if self.debug:
            print(msg)

    def _clean_text(self, t):
        return re.sub(r"[^a-zA-Z0-9 ]", " ", t.lower())

    def _extract_boxes_from_paddle(self, paddle_ocr_raw):
        """
        Accepts BOTH:
        - dict
        - list[dict]
        Returns EasyOCR-like boxes:
        [
          { "text": str, "bbox": np.array([[x,y]...]) }
        ]
        """
        boxes = []

        # 🔥 PaddleOCR returns list[dict]
        if isinstance(paddle_ocr_raw, list) and len(paddle_ocr_raw) > 0:
            paddle_ocr_raw = paddle_ocr_raw[0]

        if not isinstance(paddle_ocr_raw, dict):
            self._log("  [DEBUG] Paddle OCR raw is not dict after normalization")
            return boxes

        texts = paddle_ocr_raw.get("rec_texts", [])
        polys = paddle_ocr_raw.get("rec_polys", [])

        for text, poly in zip(texts, polys):
            try:
                boxes.append({
                    "text": text,
                    "bbox": np.array(poly).astype(int)
                })
            except Exception:
                continue

        return boxes

    def _find_anchor_boxes(self, ocr_boxes, keywords):
        anchors = []

        for item in ocr_boxes:
            txt = self._clean_text(item["text"])

            for key in keywords:
                key_words = key.split()
                if all(w in txt for w in key_words):
                    anchors.append(item["bbox"])

        return anchors

    def _expand_bbox(self, bbox, img_shape):
        h, w = img_shape[:2]

        x1 = np.min(bbox[:, 0])
        y1 = np.min(bbox[:, 1])
        x2 = np.max(bbox[:, 0])
        y2 = np.max(bbox[:, 1])

        return (
            max(0, x1 - 300),
            max(0, y1),
            min(w, x2 + 300),
            min(h, y2 + 400)
        )

    def _ink_present(self, region):
        if region.size == 0:
            return False

        gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
        blur = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blur, 50, 150)

        ratio = np.sum(edges > 0) / edges.size
        return ratio > 0.008

    # ----------------------------------------------------
    # MAIN EXTRACTION
    # ----------------------------------------------------
    def extract(self, page_data_list, image_folder):
        results = []

        self._log("\n[STAMP DEBUG] Starting stamp & signature extraction")

        for idx, page in enumerate(page_data_list):
            doc_type = page.get("document_type")

            if doc_type not in [
                "delivery_acknowledgement_note",
                "sales_tax_invoice",
                "customer_discount_declaration_note"
            ]:
                continue

            self._log(f"\n[STAMP DEBUG] Page {idx + 1}")
            self._log(f"  Document type: {doc_type}")

            image_path = os.path.join(image_folder, page["page_key"])
            image = cv2.imread(image_path)

            if image is None:
                self._log("  ❌ Image could not be read")
                continue

            paddle_raw = page.get("paddle_ocr_raw", {})
            ocr_boxes = self._extract_boxes_from_paddle(paddle_raw)

            self._log(f"  OCR boxes extracted: {len(ocr_boxes)}")

            customer_boxes = self._find_anchor_boxes(
                ocr_boxes, self.CUSTOMER_SIGN_KEYWORDS
            )
            dealer_boxes = self._find_anchor_boxes(
                ocr_boxes, self.DEALER_STAMP_KEYWORDS
            )

            self._log(f"  Customer keyword hits: {len(customer_boxes)}")
            self._log(f"  Dealer keyword hits: {len(dealer_boxes)}")

            customer_present = False
            dealer_present = False

            for box in customer_boxes:
                x1, y1, x2, y2 = self._expand_bbox(box, image.shape)
                if self._ink_present(image[y1:y2, x1:x2]):
                    customer_present = True
                    self._log("  ✅ Customer signature ink detected")
                    break

            for box in dealer_boxes:
                x1, y1, x2, y2 = self._expand_bbox(box, image.shape)
                if self._ink_present(image[y1:y2, x1:x2]):
                    dealer_present = True
                    self._log("  ✅ Dealer stamp ink detected")
                    break

            self._log(
                f"  RESULT → customer_signature={customer_present}, "
                f"dealer_stamp={dealer_present}"
            )

            results.append({
                "page": idx + 1,
                "document_type": doc_type,
                "customer_signature": customer_present,
                "dealer_stamp": dealer_present
            })

        return results
