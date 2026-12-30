const SalesRecord = require("../models/SalesRecord");
const { VERIFICATION_THRESHOLD } = require("../config/verification.config");
const { isCompleteRecord } = require("./completeness.service");
const { runVerification } = require("../controllers/verificationController");
const deploymentHeartbeat = require("./deploymentHeartbeat.service");

function isApplicationRestricted() {
  return deploymentHeartbeat.getStatus().restricted;
}

const checkThresholdAndTrigger = async () => {
  if (isApplicationRestricted()) return;
  console.log("🔍 [Trigger] Checking verification threshold...");

  const pendingRecords = await SalesRecord.find({
    processing_pile: "automatic",
    verification_status: "pending",
  });

  if (isApplicationRestricted()) return;

  const completeRecords = pendingRecords.filter(isCompleteRecord);

  console.log(
    `📊 Pending Complete Records: ${completeRecords.length}`
  );

  if (
    completeRecords.length > 0 &&
    completeRecords.length % VERIFICATION_THRESHOLD === 0
  ) {
    console.log("🚀 Threshold reached → Starting Verification");
    await runVerification({ records: completeRecords });
  }
};

module.exports = { checkThresholdAndTrigger };
