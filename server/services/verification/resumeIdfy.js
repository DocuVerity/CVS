
const Task = require('../../models/IdfyTask');
const SalesRecord = require('../../models/SalesRecord');
const { activeIdfyAccount } = require('../verificationService');
const { isCompleteRecord } = require('../completeness.service');
const { runVerification } = require('../../controllers/verificationController');
const deploymentHeartbeat = require('../deploymentHeartbeat.service');

function isApplicationRestricted() {
    return deploymentHeartbeat.getStatus().restricted;
}

// Once a batch has submitted a task, it can finish even when the pending
// record count has fallen below the threshold for starting a new batch.
async function resumeIdfy() {
    if (isApplicationRestricted()) return;

    const accountRef = await activeIdfyAccount();
    if (!accountRef || isApplicationRestricted()) return;

    const due = new Date();

    for (let i = 0; i < 25; i++) {
        if (isApplicationRestricted()) return;

        const leaseUntil = new Date(Date.now() + 5 * 60000);

        const task = await Task.findOneAndUpdate(
            { accountRef, nextPollAt: { $lte: due } },
            { $set: { nextPollAt: leaseUntil } },
            { sort: { nextPollAt: 1 }, new: true }
        ).lean();

        if (isApplicationRestricted()) return;
        if (!task) return;

        const record = await SalesRecord.findOne({
            _id: task.recordId,
            processing_pile: 'automatic',
            verification_status: 'pending'
        });

        if (isApplicationRestricted()) return;

        if (record && isCompleteRecord(record)) {
            await runVerification({
                records: [record],
                resumeAccount: accountRef
            });
        }

        // Do not retire the task if verification was interrupted
        // because the application became restricted.
        if (isApplicationRestricted()) return;

        if (await activeIdfyAccount() !== accountRef) return;
        if (isApplicationRestricted()) return;

        // A still-pending lookup renews its poll time in the adapter.
        // Only retire a wake-up that no longer corresponds to a current lookup.
        await Task.updateOne(
            { _id: task._id, nextPollAt: leaseUntil },
            {
                $unset: { nextPollAt: 1 },
                $set: { expiresAt: new Date(Date.now() + 86400000) }
            }
        );
    }
}

module.exports = { resumeIdfy };
