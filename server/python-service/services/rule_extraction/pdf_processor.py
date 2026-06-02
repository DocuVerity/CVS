import os
from pdf2image import convert_from_path

POPPLER_PATH = r"C:\poppler-24.08.0\Library\bin"  # adjust if needed


def pdf_to_images(pdf_path, output_dir=None, dpi=200):
    """
    Convert PDF to images.

    If output_dir is not provided, images are saved to:
    <same directory as PDF>/images
    """
    print(f"[PDF] Converting PDF → images: {pdf_path}")

    if output_dir is None:
        base_dir = os.path.dirname(os.path.abspath(pdf_path))
        output_dir = os.path.join(base_dir, "images")

    os.makedirs(output_dir, exist_ok=True)

    images = convert_from_path(
        pdf_path,
        dpi=dpi,
        poppler_path=POPPLER_PATH
    )

    image_paths = []

    for idx, img in enumerate(images, start=1):
        img_path = os.path.join(output_dir, f"page_{idx}.png")
        img.save(img_path, "PNG")
        image_paths.append(img_path)
        print(f"[PDF] Saved image: {img_path}")

    print(f"[PDF] Total pages converted: {len(image_paths)}")
    return image_paths
