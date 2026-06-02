# root/services/cleanup_service/cleanup_service.py

import os
import shutil


class CleanupService:

    def __init__(self):

        self.processed_folder = "processed_documents"
        self.failed_folder = "failed_batch"

        os.makedirs(self.processed_folder, exist_ok=True)
        os.makedirs(self.failed_folder, exist_ok=True)

    # -----------------------------------------
    # MOVE SUCCESSFULLY PROCESSED PDF
    # -----------------------------------------

    def move_processed_pdf(self, pdf_path):

        try:

            filename = os.path.basename(pdf_path)

            destination_path = os.path.join(
                self.processed_folder,
                filename
            )

            shutil.move(pdf_path, destination_path)

            print(f"\nMoved PDF to processed folder:")
            print(destination_path)

        except Exception as e:

            print(f"Cleanup Error (processed): {str(e)}")

    # -----------------------------------------
    # MOVE FAILED PDF
    # -----------------------------------------

    def move_failed_pdf(self, pdf_path):

        try:

            filename = os.path.basename(pdf_path)

            destination_path = os.path.join(
                self.failed_folder,
                filename
            )

            shutil.move(pdf_path, destination_path)

            print(f"\nMoved PDF to failed folder:")
            print(destination_path)

        except Exception as e:

            print(f"Cleanup Error (failed): {str(e)}")

    # -----------------------------------------
    # DELETE TEMP IMAGE FOLDER
    # -----------------------------------------

    def delete_temp_images(self, temp_image_folder):

        try:

            if os.path.exists(temp_image_folder):

                shutil.rmtree(temp_image_folder)

                print(f"\nDeleted temp image folder:")
                print(temp_image_folder)

        except Exception as e:

            print(f"Cleanup Error (temp images): {str(e)}")