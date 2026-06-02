const SalesRecord = require('../models/SalesRecord');
const RTORecord = require('../models/RTORecord');
const ClaimsRecord = require('../models/ClaimsRecord');

const getModel = (req) => {
    const path = req.baseUrl || req.url || '';
    if (path.includes('/rto')) return RTORecord;
    if (path.includes('/claims')) return ClaimsRecord;
    return SalesRecord;
};

const getS3FolderPrefix = (req) => {
    const path = req.baseUrl || req.url || '';
    if (path.includes('/rto')) return 'rto';
    if (path.includes('/claims')) return 'claims';
    return 'sales';
};

/**
 * Get presigned URL for viewing a document
 * Accessible by all authenticated users (admin, auditor, dealer)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
const getDocumentViewUrl = async (req, res) => {
    try {
        const { id } = req.params;
        const { type = 'first' } = req.query; // 'first' or 'final'
        const { getPresignedUrl } = require('../services/s3.service');

        const Model = getModel(req);
        const record = await Model.findById(id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Record not found' });
        }

        let documentUrl;
        if (type === 'final') {
            documentUrl = record.uploadDataFinalLot;
        } else {
            documentUrl = record.uploadData1stLot;
        }

        if (!documentUrl) {
            return res.status(404).json({
                success: false,
                message: `No ${type} lot document uploaded for this record`
            });
        }

        // If user is a dealer, verify they own this record
        if (req.user.role?.toLowerCase() === 'dealer') {
            if (record.dealerCode !== req.user.dealerCode) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only view documents for your own records'
                });
            }
        }

        // Generate presigned URL (valid for 1 hour)
        const presignedUrl = await getPresignedUrl(documentUrl, 3600);

        res.json({
            success: true,
            data: {
                url: presignedUrl,
                expiresIn: 3600, // seconds
                recordId: record._id,
                chasisNumber: record.chasisNumber,
                type
            }
        });
    } catch (error) {
        console.error('Error generating document view URL:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to generate document URL'
        });
    }
};

/**
 * Delete document from S3 and MongoDB
 * Accessible by admins only (not auditors or dealers)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
const deleteDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const { deleteFromS3 } = require('../services/s3.service');

        const Model = getModel(req);
        const record = await Model.findById(id);
        if (!record) {
            return res.status(404).json({ success: false, message: 'Record not found' });
        }

        if (!record.uploadData1stLot) {
            return res.status(404).json({
                success: false,
                message: 'No document to delete'
            });
        }

        // Delete from S3
        await deleteFromS3(record.uploadData1stLot);

        // Update MongoDB record
        record.uploadData1stLot = null;
        record.status = 'Pending for Submission'; // Reset status
        record.uploadedAt = null;
        record.uploadedBy = null;

        await record.save();

        res.json({
            success: true,
            message: 'Document deleted successfully from S3 and database',
            data: {
                recordId: record._id,
                status: record.status
            }
        });
    } catch (error) {
        console.error('Error deleting document:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to delete document'
        });
    }
};

/**
 * Upload first lot document
 * Uploads to S3 and stores URL in MongoDB
 */
const uploadFirstLotDocument = async (req, res) => {
    try {
        const { recordId } = req.params;
        const { uploadToS3, deleteLocalFile } = require('../services/s3.service');

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }

        const Model = getModel(req);
        const record = await Model.findById(recordId);

        
        if (!record) {
            deleteLocalFile(req.file.path);
            return res.status(404).json({ success: false, message: 'Record not found' });
        }
        
        const recordChassis = record.chasisNumber;
        const metadata = {
            recordid: recordId.toString(),
            chassisnumber: recordChassis?.toString() || "",
        };

        // Verify ownership for dealers
        if (req.user?.role?.toLowerCase() === 'dealer') {
            if (record.dealerCode !== req.user.dealerCode) {
                deleteLocalFile(req.file.path);
                return res.status(403).json({
                    success: false,
                    message: 'You can only upload documents for your own records'
                });
            }
        }

        const typePrefix = getS3FolderPrefix(req);
        // e.g. "sales/first-lot/<dealerCode>"
        const s3Path = `${typePrefix}/first-lot/${record.dealerCode}`;

        console.log(`📤 Uploading file to S3: ${req.file.filename} -> ${s3Path}`);
        const s3Url = await uploadToS3(req.file.path, req.file.filename, s3Path, metadata);
        console.log(`✅ File uploaded to S3: ${s3Url}`);

        deleteLocalFile(req.file.path);

        record.uploadData1stLot = s3Url;
        record.status = 'Under 1st Lot Review';
        record.uploadedAt = new Date();
        record.uploadedBy = req.user?.username || req.user?.email || 'dealer';

        await record.save();

        res.json({
            success: true,
            message: 'Document uploaded successfully to S3',
            data: {
                uploadData1stLot: s3Url,
                status: record.status,
                uploadedAt: record.uploadedAt
            }
        });
    } catch (error) {
        console.error('Upload error:', error);
        if (req.file && req.file.path) {
            const { deleteLocalFile } = require('../services/s3.service');
            deleteLocalFile(req.file.path);
        }
        res.status(500).json({ success: false, message: error.message || 'Failed to upload document' });
    }
};

/**
 * Upload document for final lot (S3)
 */
const uploadFinalLotDocument = async (req, res) => {
    try {
        const { recordId } = req.params;
        const { uploadToS3, deleteLocalFile } = require('../services/s3.service');

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }

        const Model = getModel(req);
        const record = await Model.findById(recordId);
        
        if (!record) {
            deleteLocalFile(req.file.path);
            return res.status(404).json({ success: false, message: 'Record not found' });
        }

        const recordChassis = record.chasisNumber;
        const metadata = {
            recordid: recordId.toString(),
            chassisnumber: recordChassis?.toString() || "",
        };

        // Verify ownership for dealers
        if (req.user?.role?.toLowerCase() === 'dealer') {
            if (record.dealerCode !== req.user.dealerCode) {
                deleteLocalFile(req.file.path);
                return res.status(403).json({
                    success: false,
                    message: 'You can only upload documents for your own records'
                });
            }
        }

        const typePrefix = getS3FolderPrefix(req);
        const brandName = record.brand ? record.brand.toLowerCase() : 'unknown_brand';
        const s3Path = `${brandName}/${typePrefix}/final-lot/${record.dealerCode}`;

        const s3Url = await uploadToS3(req.file.path, req.file.filename, s3Path, metadata);
        deleteLocalFile(req.file.path);

        record.uploadDataFinalLot = s3Url;
        record.status = 'Under Final Review';
        record.uploadedAt = new Date();
        record.uploadedBy = req.user?.username || req.user?.email || 'dealer';

        await record.save();

        res.json({
            success: true,
            message: 'Final lot document uploaded successfully',
            data: {
                uploadDataFinalLot: s3Url,
                status: record.status
            }
        });
    } catch (error) {
        if (req.file && req.file.path) {
            const { deleteLocalFile } = require('../services/s3.service');
            deleteLocalFile(req.file.path);
        }
        res.status(500).json({ success: false, message: error.message || 'Failed to upload document' });
    }
};


module.exports = {
    getDocumentViewUrl,
    deleteDocument,
    deleteDocument,
    uploadFirstLotDocument,
    uploadFinalLotDocument
};
