/**
 * BullMQ Worker
 * ─────────────────────────────────────────────────────────────────────────────
 * Runs as a SEPARATE PROCESS from the main API server.
 * Start with: node worker.js
 *
 * Handles heavy async jobs so the main API thread stays responsive:
 *   - Excel file parsing & bulk imports
 *   - RTO/Sales deadline recalculations
 *   - Email batch notifications
 * ─────────────────────────────────────────────────────────────────────────────
 */

// Env validation first
require('dotenv').config();
const env = require('./config/env');

const { Worker, Queue } = require('bullmq');
const mongoose = require('mongoose');
const { SalesRecord, RTORecord, ClaimsRecord } = require('./models');

// ── Redis connection config (shared with main server) ────────────────────────
const redisConnection = { url: env.REDIS_URL, family: 0 };
// ────────────────────────────────────────────────────────────────────────────

// Connect to MongoDB
mongoose.connect(env.MONGO_URI)
    .then(() => console.log('✅ Worker: MongoDB connected'))
    .catch(err => { console.error('❌ Worker: MongoDB error:', err); process.exit(1); });

// ── Queue Definitions (export for use in main API to add jobs) ────────────────
const salesQueue = new Queue('sales-processing', { connection: redisConnection });
const rtoQueue = new Queue('rto-processing', { connection: redisConnection });
const deadlineQueue = new Queue('deadline-recalc', { connection: redisConnection });
const emailQueue = new Queue('email-notifications', { connection: redisConnection });

module.exports = { salesQueue, rtoQueue, deadlineQueue, emailQueue };
// ────────────────────────────────────────────────────────────────────────────

// ── Worker: Sales Excel File Processing ──────────────────────────────────────
const salesWorker = new Worker('sales-processing', async (job) => {
    const { brand, dealerCode, records } = job.data;
    console.log(`[SalesWorker] Processing ${records.length} records for ${brand} dealer ${dealerCode}`);

    const bulkOps = records.map(record => ({
        updateOne: {
            filter: { chasisNumber: record.chasisNumber, brand, dealerCode },
            update: {
                $set: {
                    ...record,
                    brand,
                    dealerCode,
                    submissionDeadline: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)
                }
            },
            upsert: true
        }
    }));

    const result = await SalesRecord.bulkWrite(bulkOps);
    console.log(`[SalesWorker] Done: ${result.upsertedCount} new, ${result.modifiedCount} updated`);
    return { upserted: result.upsertedCount, modified: result.modifiedCount };

}, { connection: redisConnection, concurrency: 5 });

// ── Worker: Deadline Recalculation (replaces fixRTODeadlines.js) ──────────────
const deadlineWorker = new Worker('deadline-recalc', async (job) => {
    const { brand, recordType, daysFromNow } = job.data;
    const Model = recordType === 'rto' ? RTORecord : recordType === 'claims' ? ClaimsRecord : SalesRecord;

    console.log(`[DeadlineWorker] Recalculating ${recordType} deadlines for brand: ${brand}`);

    const affected = await Model.updateMany(
        { brand, status: 'Pending for Submission', submissionDeadline: { $exists: false } },
        [{
            $set: {
                submissionDeadline: {
                    $dateAdd: { startDate: '$addedTime', unit: 'day', amount: daysFromNow || 15 }
                }
            }
        }]
    );

    console.log(`[DeadlineWorker] Updated ${affected.modifiedCount} records`);
    return { modifiedCount: affected.modifiedCount };

}, { connection: redisConnection, concurrency: 3 });

// ── Global Worker Error Handlers ─────────────────────────────────────────────
[salesWorker, deadlineWorker].forEach(worker => {
    worker.on('completed', job => console.log(`✅ Job ${job.id} [${job.name}] completed`));
    worker.on('failed', (job, err) => console.error(`❌ Job ${job?.id} [${job?.name}] failed:`, err.message));
});

console.log('🏭 BullMQ Worker started — listening for jobs...');