const cron = require('node-cron');
const SalesRecord = require('../models/SalesRecord');
const deploymentHeartbeat = require("./deploymentHeartbeat.service");

const { resumeIdfy } = require('./verification/resumeIdfy');

const initCronJobs = () => {
    console.log('Initializing Cron Jobs...');

    cron.schedule('* * * * *', async () => {
        try {
            await resumeIdfy();
        } catch {
            console.error('[Cron] Could not resume IDfy verification tasks.');
        }
    }, { noOverlap: true });

    // Run every day at midnight (00:00)
    cron.schedule('0 0 * * *', async () => {
        if (deploymentHeartbeat.getStatus().restricted) return;
        console.log('Running daily check for Time Barred records...');
        try {
            const now = new Date();
            const res = await SalesRecord.updateMany(
                {
                    status: 'Processed 1st Lot - Submission Pending',
                    deadline2ndLot: { $lt: now }
                },
                {
                    $set: {
                        status: 'Time Barred',
                        isFrozen: true,
                        rejectedBy: 'System (Auto)',
                        rejectedAt: now,
                        dealerRemarksFinal: 'Deadline missed - Auto Rejected'
                    }
                }
            );

            if (res.modifiedCount > 0) {
                console.log(`Auto-rejected ${res.modifiedCount} records as Time Barred.`);
            } else {
                console.log('No expired records found.');
            }
        } catch (error) {
            console.error('Error in Time Barred cron job:', error);
        }
    });
};

module.exports = initCronJobs;
