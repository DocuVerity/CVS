/**
 * Ultimatum Service - Handles ultimatum creation and management
 * for dealer document submission deadlines.
 */

const SalesRecord = require('../models/SalesRecord');
const ClaimsRecord = require('../models/ClaimsRecord');
const RTORecord = require('../models/RTORecord');

const getModelBySection = (section) => {
    const sectionLower = (section || '').toLowerCase();
    if (sectionLower === 'sales') return SalesRecord;
    if (sectionLower === 'claims') return ClaimsRecord;
    if (sectionLower === 'rto') return RTORecord;
    throw new Error(`Invalid section: ${section}`);
};

const sendUltimatumToDealer = async (dealerCode, section, deadlineDays = 15) => {
    try {
        const Model = getModelBySection(section);

        const addedTime = new Date();
        const deadline = new Date(addedTime);
        deadline.setDate(deadline.getDate() + deadlineDays);

        const records = await Model.find({
            dealerCode,
            status: 'Pending for Submission',
            submissionDeadline: { $exists: false }
        });

        if (records.length === 0) {
            return {
                success: false,
                message: 'No pending records found for this dealer',
                dealerCode,
                section
            };
        }

        const updateResult = await Model.updateMany(
            { dealerCode, status: 'Pending for Submission', submissionDeadline: { $exists: false } },
            { $set: { submissionDeadline: deadline, addedTime } }
        );

        console.log(`[Ultimatum] Sent to dealer ${dealerCode} for ${section}: ${updateResult.modifiedCount} records updated`);

        return {
            success: true,
            dealerCode,
            section,
            deadline,
            recordsUpdated: updateResult.modifiedCount,
            deadlineDays
        };
    } catch (error) {
        console.error('[Ultimatum] Error sending ultimatum:', error);
        return { success: false, error: error.message, dealerCode, section };
    }
};

const sendBulkUltimatum = async (dealerCodes, section, deadlineDays = 15) => {
    try {
        const results = [];
        for (const dealerCode of dealerCodes) {
            results.push(await sendUltimatumToDealer(dealerCode, section, deadlineDays));
        }
        const successCount = results.filter(r => r.success).length;
        const totalRecords = results.reduce((sum, r) => sum + (r.recordsUpdated || 0), 0);
        console.log(`[Bulk Ultimatum] Processed ${dealerCodes.length} dealers: ${successCount} successful, ${totalRecords} records`);
        return {
            success: true,
            totalDealers: dealerCodes.length,
            successfulDealers: successCount,
            totalRecordsUpdated: totalRecords,
            results
        };
    } catch (error) {
        console.error('[Bulk Ultimatum] Error:', error);
        return { success: false, error: error.message };
    }
};

const getUltimatumHistory = async (dealerCode) => {
    try {
        const [sales, claims, rto] = await Promise.all([
            SalesRecord.find({ dealerCode, submissionDeadline: { $exists: true } })
                .select('chasisNumber status submissionDeadline secondLotDeadline addedTime').lean(),
            ClaimsRecord.find({ dealerCode, submissionDeadline: { $exists: true } })
                .select('chasisNumber status submissionDeadline secondLotDeadline addedTime').lean(),
            RTORecord.find({ dealerCode, submissionDeadline: { $exists: true } })
                .select('chasisNumber status submissionDeadline secondLotDeadline addedTime').lean()
        ]);
        return { success: true, dealerCode, history: { sales, claims, rto } };
    } catch (error) {
        console.error('[Ultimatum History] Error:', error);
        return { success: false, error: error.message };
    }
};

const getActiveUltimatums = async (dealerCode) => {
    try {
        const now = new Date();
        const filter = {
            dealerCode,
            status: { $in: ['Pending for Submission', 'Rejected - Second Lot Pending'] },
            $or: [
                { submissionDeadline: { $gte: now } },
                { secondLotDeadline: { $gte: now } }
            ]
        };
        const [sales, claims, rto] = await Promise.all([
            SalesRecord.find(filter).select('chasisNumber status submissionDeadline secondLotDeadline').lean(),
            ClaimsRecord.find(filter).select('chasisNumber status submissionDeadline secondLotDeadline').lean(),
            RTORecord.find(filter).select('chasisNumber status submissionDeadline secondLotDeadline').lean()
        ]);
        return { success: true, dealerCode, active: { sales, claims, rto } };
    } catch (error) {
        console.error('[Active Ultimatums] Error:', error);
        return { success: false, error: error.message };
    }
};

module.exports = {
    sendUltimatumToDealer,
    sendBulkUltimatum,
    getUltimatumHistory,
    getActiveUltimatums
};
