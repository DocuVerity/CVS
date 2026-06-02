const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
require('dotenv').config();

const s3Client = new S3Client({
    region: process.env.AWS_REGION || 'eu-north-1',
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});

const sqsClient = new SQSClient({
    region: process.env.AWS_REGION || 'eu-north-1',
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});

const uploadToS3 = async (fileBuffer, fileName, mimeType, jobId = null) => {
    const bucketName = process.env.S3_BUCKET_NAME || 'your-bucket-name';


    const generatedJobId = jobId || Date.now().toString();
    const key = `incoming/${generatedJobId}-${fileName}`;

    const params = {
        Bucket: bucketName,
        Key: key,
        Body: fileBuffer,
        ContentType: mimeType,
    };

    try {
        await s3Client.send(new PutObjectCommand(params));
        console.log('✅ Uploaded to S3:', key);
        return { success: true, bucket: bucketName, key: key, jobId: generatedJobId };
    } catch (error) {
        console.error('❌ S3 Upload Error:', error);
        throw error;
    }
};

const sendToSQS = async (messageBody) => {
    const queueUrl = process.env.SQS_QUEUE_URL || 'your-queue-url';
    const params = {
        QueueUrl: queueUrl,
        MessageBody: JSON.stringify(messageBody),
    };

    try {
        const result = await sqsClient.send(new SendMessageCommand(params));
        return { success: true, messageId: result.MessageId };
    } catch (error) {
        console.error('SQS Send Error:', error);
        throw error;
    }
};

module.exports = {
    uploadToS3,
    sendToSQS,
};
