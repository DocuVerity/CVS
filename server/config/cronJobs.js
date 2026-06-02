const cron = require('node-cron');
const { checkTimeBarredRecords: checkSalesTimeBarred } = require('../services/statusAutomation.service');
const { checkTimeBarredRecords: checkClaimsTimeBarred } = require('../services/claimsAutomation.service');
const { checkTimeBarredRecords: checkRTOTimeBarred } = require('../services/rtoAutomation.service');

/**
 * Initialize all cron jobs for the application
 */
const initCronJobs = () => {
    // Run time-barred check every day at midnight (00:00) for all sections
    cron.schedule('0 0 * * *', async () => {
        console.log('[Cron] Running daily time-barred check for all sections (first and second lot)...');
        try {
            // Check Sales/Document Verification
            const salesResult = await checkSalesTimeBarred();
            if (salesResult.success) {
                console.log(`[Cron] Sales: First lot ${salesResult.firstLotCount} records, Second lot ${salesResult.secondLotCount} records.`);
            } else {
                console.error('[Cron] Sales time-barred check failed:', salesResult.error);
            }

            // Check Claims
            const claimsResult = await checkClaimsTimeBarred();
            if (claimsResult.success) {
                console.log(`[Cron] Claims: First lot ${claimsResult.firstLotCount} records, Second lot ${claimsResult.secondLotCount} records.`);
            } else {
                console.error('[Cron] Claims time-barred check failed:', claimsResult.error);
            }

            // Check RTO Registration
            const rtoResult = await checkRTOTimeBarred();
            if (rtoResult.success) {
                console.log(`[Cron] RTO: First lot ${rtoResult.firstLotCount} records, Second lot ${rtoResult.secondLotCount} records.`);
            } else {
                console.error('[Cron] RTO time-barred check failed:', rtoResult.error);
            }
        } catch (error) {
            console.error('[Cron] Error running time-barred checks:', error);
        }
    });

    console.log('[Cron] Cron jobs initialized successfully');
    console.log('[Cron] - Time-barred check: Daily at 00:00 for Sales, Claims, and RTO (first & second lot)');
};

module.exports = { initCronJobs };
