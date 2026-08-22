/**
 * Unified multer upload factory — single config for all file uploads.
 */
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');

/**
 * @param {Object} options
 * @param {boolean} [options.useDisk=false] - Use disk storage (for large files) instead of memory
 * @returns {multer.Multer}
 */
const createUpload = (options = {}) => {
    const useDisk = options.useDisk || false;

    let storage;
    if (useDisk) {
        const tempDir = path.join(os.tmpdir(), 'cvs-uploads');
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
        storage = multer.diskStorage({
            destination: (req, file, cb) => {
                const reqTempDir = path.join(tempDir, `req-${Date.now()}`);
                fs.mkdirSync(reqTempDir, { recursive: true });
                cb(null, reqTempDir);
            },
            filename: (req, file, cb) => {
                cb(null, `${Date.now()}-${file.originalname}`);
            }
        });
    } else {
        storage = multer.memoryStorage();
    }

    return multer({
        storage,
        limits: {
            fileSize: 50 * 1024 * 1024,
            files: 5,
            fields: 20
        }
    });
};

module.exports = { createUpload };
