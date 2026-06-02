const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const fs = require('fs');
const path = require('path');

// Check for credentials
if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
    console.error('❌ CRITICAL: AWS Credentials missing in environment variables!');
    console.error('AWS_ACCESS_KEY_ID present:', !!process.env.AWS_ACCESS_KEY_ID);
    console.error('AWS_SECRET_ACCESS_KEY present:', !!process.env.AWS_SECRET_ACCESS_KEY);
} else {
    console.log('✅ AWS Credentials found in environment.');
}

// Initialize S3 client with credentials from environment
const s3Client = new S3Client({
    region: process.env.AWS_REGION || 'eu-north-1',
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
    }
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME;

/**
 * Upload file to S3
 * @param {string} filePath - Local file path
 * @param {string} fileName - Name to save in S3
 * @param {string} folder - Folder in bucket (e.g., 'sales/first-lot')
 * @returns {Promise<string>} - S3 URL
 */
const uploadToS3 = async (filePath, fileName, folder = 'sales/first-lot', metadata = {}) => {
    try {
        // Read file from local path
        const fileContent = fs.readFileSync(filePath);

        // Generate S3 key (path in bucket)
        const key = `${folder}/${fileName}`;

        // Upload parameters
        const uploadParams = {
            Bucket: BUCKET_NAME,
            Key: key,
            Body: fileContent,
            ContentType: 'application/pdf',
            ServerSideEncryption: 'AES256', // Encrypt at rest
            Metadata: metadata
        };

        // Upload to S3
        const command = new PutObjectCommand(uploadParams);
        await s3Client.send(command);

        console.log(`✅ S3 Upload Success: ${key}`);

        // Return S3 URL
        return `https://${BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
    } catch (error) {
        console.error('❌ S3 Upload Error:', error);
        throw new Error(`Failed to upload file to S3: ${error.message}`);
    }
};

/**
 * Generate presigned URL for viewing PDF (1-hour expiry)
 * @param {string} s3Url - Full S3 URL
 * @param {number} expiresIn - URL expiry time in seconds (default: 1 hour = 3600s)
 * @returns {Promise<string>} - Presigned URL
 */
const getPresignedUrl = async (s3Url, expiresIn = 3600) => {
    try {
        // Extract key from S3 URL
        const urlPattern = new RegExp(`https://${BUCKET_NAME}\\.s3\\.${process.env.AWS_REGION}\\.amazonaws\\.com/(.+)`);
        const match = s3Url.match(urlPattern);

        if (!match || !match[1]) {
            throw new Error('Invalid S3 URL format');
        }

        const key = match[1];

        // Generate presigned URL
        const command = new GetObjectCommand({
            Bucket: BUCKET_NAME,
            Key: key
        });

        const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn });
        console.log(`✅ Presigned URL generated for: ${key} (expires in ${expiresIn}s)`);

        return presignedUrl;
    } catch (error) {
        console.error('❌ Presigned URL Error:', error);
        throw new Error(`Failed to generate presigned URL: ${error.message}`);
    }
};

/**
 * Delete file from S3
 * @param {string} s3Url - Full S3 URL
 * @returns {Promise<boolean>} - Success status
 */
const deleteFromS3 = async (s3Url) => {
    try {
        // Extract key from S3 URL
        const urlPattern = new RegExp(`https://${BUCKET_NAME}\\.s3\\.${process.env.AWS_REGION}\\.amazonaws\\.com/(.+)`);
        const match = s3Url.match(urlPattern);

        if (!match || !match[1]) {
            throw new Error('Invalid S3 URL format');
        }

        const key = match[1];

        // Delete from S3
        const command = new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: key
        });

        await s3Client.send(command);
        console.log(`✅ S3 Delete Success: ${key}`);

        return true;
    } catch (error) {
        console.error('❌ S3 Delete Error:', error);
        throw new Error(`Failed to delete file from S3: ${error.message}`);
    }
};

/**
 * Delete local file after successful S3 upload
 * @param {string} filePath - Local file path to delete
 */
const deleteLocalFile = (filePath) => {
    try {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            console.log(`✅ Deleted local file: ${filePath}`);
        }
    } catch (error) {
        console.error('❌ Failed to delete local file:', error.message);
        // Non-critical error, don't throw
    }
};

module.exports = {
    uploadToS3,
    getPresignedUrl,
    deleteFromS3,
    deleteLocalFile,
    s3Client
};
