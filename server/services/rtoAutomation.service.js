const RTORecord = require('../models/RTORecord');

/**
 * Check and update time-barred records for RTO section (both first and second lot)
 * Records that are "Pending for Submission" and past their submission deadline
 * or "Rejected - Second Lot Pending" and past second lot deadline
 * will be automatically marked as "Time Barred" or "Time Barred - Second Lot"
 */
const checkTimeBarredRecords = async () => {
    try {
        const now = new Date();

        // Check first lot time-barred
        const firstLotResult = await RTORecord.updateMany(
            {
                status: 'Pending for Submission',
                submissionDeadline: { $lt: now },
                $or: [
                    { uploadData1stLot: { $exists: false } },
                    { uploadData1stLot: null },
                    { uploadData1stLot: '' }
                ]
            },
            {
                $set: {
                    status: 'Time Barred',
                    finalApprovalStatus: 'time_barred'
                },
                $push: {
                    statusHistory: {
                        status: 'Time Barred',
                        changedAt: now,
                        changedBy: 'system',
                        reason: 'Submission deadline exceeded (15 days)'
                    }
                }
            }
        );

        // Check second lot time-barred
        const secondLotResult = await RTORecord.updateMany(
            {
                status: 'Rejected - Second Lot Pending',
                secondLotDeadline: { $lt: now },
                $or: [
                    { uploadDataFinalLot: { $exists: false } },
                    { uploadDataFinalLot: null },
                    { uploadDataFinalLot: '' }
                ]
            },
            {
                $set: {
                    status: 'Time Barred - Second Lot',
                    finalApprovalStatus: 'time_barred'
                },
                $push: {
                    statusHistory: {
                        status: 'Time Barred - Second Lot',
                        changedAt: now,
                        changedBy: 'system',
                        reason: 'Second lot submission deadline exceeded (10 days)'
                    }
                }
            }
        );

        console.log(`[RTO Time-Barred Check] First lot: ${firstLotResult.modifiedCount} records, Second lot: ${secondLotResult.modifiedCount} records`);
        return {
            success: true,
            firstLotCount: firstLotResult.modifiedCount,
            secondLotCount: secondLotResult.modifiedCount,
            timestamp: now
        };
    } catch (error) {
        console.error('[RTO Time-Barred Check] Error:', error);
        return {
            success: false,
            error: error.message,
            timestamp: new Date()
        };
    }
};

/**
 * Update record status based on actions and document uploads
 * @param {String} recordId - MongoDB ObjectId of the record
 * @param {String} action - Action type
 * @param {Object} data - Additional data including userId and document URLs
 */
const updateRecordStatus = async (recordId, action, data = {}, Model = RTORecord) => {
    try {
        const record = await Model.findById(recordId);

        if (!record) {
            throw new Error('Record not found');
        }

        let newStatus = record.status;
        let updateFields = {};

        switch (action) {
            case 'upload1stLot':
                if (data.uploadData1stLot) {
                    newStatus = 'Under 1st Lot Review';
                    updateFields.uploadData1stLot = data.uploadData1stLot;
                    updateFields.firstLotSubmittedAt = new Date();
                }
                break;

            case 'approve1stLot':
                newStatus = 'Approved - First Lot';
                updateFields.firstLotApprovalStatus = 'approved';
                updateFields.finalApprovalStatus = 'approved';
                if (data.approverEmail) {
                    updateFields.brandApproverEmail = data.approverEmail;
                }
                break;

            case 'reject1stLot':
                newStatus = 'Rejected - Second Lot Pending';
                updateFields.firstLotApprovalStatus = 'rejected';
                updateFields.firstLotRejectedAt = new Date();
                updateFields.secondLotDeadline = calculateSecondLotDeadline();
                if (data.rejectionReason) {
                    updateFields.rejectionReason = data.rejectionReason;
                }
                if (data.approverEmail) {
                    updateFields.brandApproverEmail = data.approverEmail;
                }
                break;

            case 'uploadSecondLot':
                if (data.uploadDataFinalLot) {
                    newStatus = 'Under Second Lot Review';
                    updateFields.uploadDataFinalLot = data.uploadDataFinalLot;
                    updateFields.secondLotSubmittedAt = new Date();
                }
                break;

            case 'approve2ndLot':
                newStatus = 'Final Processing Done';
                updateFields.finalApprovalStatus = 'approved';
                if (data.approverEmail) {
                    updateFields.brandApproverEmail = data.approverEmail;
                }
                break;

            case 'reject2ndLot':
                newStatus = 'Time Barred';
                updateFields.finalApprovalStatus = 'rejected';
                if (data.rejectionReason) {
                    updateFields.rejectionReason = data.rejectionReason;
                }
                if (data.approverEmail) {
                    updateFields.brandApproverEmail = data.approverEmail;
                }
                break;

            case 'hold1stLot':
                newStatus = 'Processed 1st Lot - Submission Pending';
                break;

            case 'uploadFinalLot':
                if (data.uploadDataFinalLot) {
                    newStatus = 'Under Final Review';
                    updateFields.uploadDataFinalLot = data.uploadDataFinalLot;
                }
                break;

            case 'approve':
                newStatus = 'Final Processing Done';
                break;

            default:
                throw new Error(`Unknown action: ${action}`);
        }

        // Copy remarks if present in data
        if (data.dealerRemarks1st) updateFields.dealerRemarks1st = data.dealerRemarks1st;
        if (data.dealerRemarksFinal) updateFields.dealerRemarksFinal = data.dealerRemarksFinal;
        if (data.auditorRemarks1st) updateFields.auditorRemarks1st = data.auditorRemarks1st;
        if (data.auditorRemarksFinal) updateFields.auditorRemarksFinal = data.auditorRemarksFinal;

        // Update record with new status and history
        record.status = newStatus;
        Object.assign(record, updateFields);

        record.statusHistory.push({
            status: newStatus,
            changedAt: new Date(),
            changedBy: data.userId || 'system',
            reason: action
        });

        await record.save();

        console.log(`[RTO Status Update] Record ${recordId} updated to "${newStatus}" via action "${action}"`);

        return {
            success: true,
            record,
            previousStatus: record.status,
            newStatus
        };
    } catch (error) {
        console.error('[RTO Status Update] Error:', error);
        throw error;
    }
};

/**
 * Calculate submission deadline (15 days from addedTime)
 * @param {Date} addedTime - The time when record was added
 * @returns {Date} Submission deadline
 */
const calculateSubmissionDeadline = (addedTime = new Date()) => {
    const deadline = new Date(addedTime);
    deadline.setDate(deadline.getDate() + 15);
    return deadline;
};

/**
 * Calculate second lot deadline (10 days from rejection date)
 * @param {Date} rejectionDate - The time when first lot was rejected
 * @returns {Date} Second lot submission deadline
 */
const calculateSecondLotDeadline = (rejectionDate = new Date()) => {
    const deadline = new Date(rejectionDate);
    deadline.setDate(deadline.getDate() + 10);
    return deadline;
};

module.exports = {
    checkTimeBarredRecords,
    updateRecordStatus,
    calculateSubmissionDeadline,
    calculateSecondLotDeadline
};
