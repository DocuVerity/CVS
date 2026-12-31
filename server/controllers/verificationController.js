const SalesRecord = require("../models/SalesRecord");

const verificationService = require("../services/verificationService");
const {
  getIdentityChecks,
  getVehicleDocuments,
} = require("../services/verification/documents");

const {
  safe,
  isNameMatching,
  normalizeDOB,
  normalizeVehicleId,
} = require("../utils/verification.utils");

const claimVerificationService = require("../services/claimVerificationService");
const deploymentHeartbeat = require("../services/deploymentHeartbeat.service");

function isApplicationRestricted() {
  return deploymentHeartbeat.getStatus().restricted;
}

function pushStatusHistory(record, status, reason) {
  record.statusHistory.push({
    status,
    changedAt: new Date(),
    changedBy: "system",
    reason,
  });
}

const runVerification = async ({
  records,
  verify = verificationService.verify,
  resumeAccount,
} = {}) => {
  if (isApplicationRestricted()) return;
  console.log("\n===============================================");
  console.log("🚀 AUTO VERIFICATION PIPELINE STARTED");
  console.log("===============================================\n");

  if (isApplicationRestricted()) return;

  const batch =
    records ??
    (await SalesRecord.find({
      processing_pile: "automatic",
      verification_status: "pending",
    }));

  if (isApplicationRestricted()) return;

  console.log(`🔍 Records fetched: ${batch.length}`);

  for (const record of batch) {
    if (isApplicationRestricted()) return;
    console.log("\n--------------------------------------");
    console.log(`📄 Record ID: ${record._id}`);
    console.log("--------------------------------------");

    const context = { recordId: record._id, resumeAccount, resumeBatch: true };
    const ext = record.extracted_data || {};
    let verification_result = {
      customer_verification_result: null,
      vehicle_verification_result: null,
      document_verification_result: null,
      exchange_eligibility: false,
      loyalty_eligibility: false,
      claim_eligibility: false,
    };

    let customer_verified = false;
    let unresolvedCustomerCheck = false;
    let vehicle_verified = false;
    let document_verified = false;

    // =====================================================
    // CUSTOMER VERIFICATION
    // =====================================================
    console.log("➡️ Customer Verification Started");

    const customerName = safe(ext.customer_name || record.customerName);

    const customerFlows = getIdentityChecks(ext);
    if (!customerFlows.length) continue;

    for (const flow of customerFlows) {
      const idNumber = safe(flow.idNumber);
      const nameOnDoc = safe(flow.name);
      const dob = normalizeDOB(flow.dob);

      if (!idNumber || !nameOnDoc || !customerName) {
        unresolvedCustomerCheck = true;
        continue;
      }
      if (!isNameMatching(customerName, nameOnDoc)) {
        console.log(`❌ ${flow.label} Name mismatch`);
        continue;
      }

      if (isApplicationRestricted()) return;

      const result = await verify(
        flow.check,
        { idNumber, name: nameOnDoc, dob },
        context,
      );

      if (isApplicationRestricted()) return;
      if (result.outcome === "matched") {
        customer_verified = true;
        verification_result.customer_verification_result = `Verified by ${flow.label}`;
        break;
      }
      if (result.outcome !== "mismatch") {
        unresolvedCustomerCheck = true;
        console.warn(
          "[Verification] Inconclusive customer check",
          record._id,
          flow.check,
          result.outcome,
          result.reason,
        );
      }
    }

    // Another available identity document may still establish a match.
    // Until one does, an inconclusive check leaves the current review pending.
    if (!customer_verified && unresolvedCustomerCheck) continue;

    if (!customer_verified) {
      verification_result.customer_verification_result = "Customer Invalid";
      console.log("❌ Customer verification failed");
    }

    // =====================================================
    // VEHICLE VERIFICATION
    // =====================================================
    console.log("\n➡️ Vehicle Verification Started");

    const { dan, taxInvoice, cddn } = getVehicleDocuments(ext);
    const vinDan = normalizeVehicleId(dan.vin_number_dan ?? dan.vin_extracted);
    const vinInvoice = normalizeVehicleId(
      taxInvoice.chassis_number_tax_invoice ?? taxInvoice.vin_extracted,
    );
    const vinRecord = normalizeVehicleId(record.chasisNumber);

    if (vinDan && vinInvoice && vinRecord) {
      if (vinDan === vinInvoice && vinDan === vinRecord) {
        vehicle_verified = true;
      } else if (vinDan === vinRecord || vinInvoice === vinRecord) {
        vehicle_verified = true;
      }
    } else if (vinDan && vinRecord) {
      vehicle_verified = vinDan === vinRecord;
    } else if (vinInvoice && vinRecord) {
      vehicle_verified = vinInvoice === vinRecord;
    }

    verification_result.vehicle_verification_result = vehicle_verified
      ? "Vehicle Consistent"
      : "Vehicle Inconsistent";

    console.log(vehicle_verified ? "✅ Vehicle Verified" : "❌ Vehicle Failed");

    // =====================================================
    // DOCUMENT VERIFICATION
    // =====================================================
    console.log("\n➡️ Document Verification Started");

    // ---------------- DAN MUST HAVE STAMP + SIGN ----------------
    const danValid =
      dan.dealer_stamp_present === true &&
      dan.customer_signature_present === true;

    if (!danValid) {
      console.log("❌ DAN stamp/sign missing");
    } else {
      // ---------------- SECONDARY DOCUMENT CHECK ----------------
      const taxInvoiceValid =
        taxInvoice.dealer_stamp_present === true &&
        taxInvoice.customer_signature_present === true;

      let cddnValid = false;

      // Only check CDDN if tax invoice visual flags missing
      if (!taxInvoiceValid) {
        const cddnPresent =
          cddn && (cddn.customer_name_cddn || cddn.vin_cddn || cddn.model_name);
        if (cddnPresent) {
          cddnValid =
            cddn.dealer_stamp_present === true &&
            cddn.customer_signature_present === true;

          if (!cddnValid) {
            console.log("❌ CDDN stamp/sign missing");
          }
        } else {
          console.log("❌ Tax Invoice stamp/sign missing and CDDN not present");
        }
      }

      if (taxInvoiceValid || cddnValid) {
        document_verified = true;
        verification_result.document_verification_result = taxInvoiceValid
          ? "DAN + Tax Invoice visual verified"
          : "DAN + CDDN visual verified";

        console.log("✅ Document Visual Verification Passed");
      }
    }

    // RC + CEDN
    const exchange = ext.exchange_loyalty_documents ?? ext.documents ?? {};
    const rc = ext.rc_col ?? exchange.rc ?? ext.vehicle_documents?.rc ?? {};
    const cedn = ext.cedn_col ?? exchange.cedn ?? {};

    const cednPresent =
      cedn &&
      (cedn.old_car_owner_name || cedn.old_car_chassis || cedn.old_car_model);

    //
    if (Object.keys(rc).length && rc.present !== false) {
      if (isApplicationRestricted()) return;

      const result = await verify(
        "rc",
        {
          idNumber: safe(rc.rc_number),
          chassisNumber: safe(
            rc.chassis_number_rc ?? rc.chassis_number ?? rc.vin_extracted,
          ),
          name: safe(rc.registered_owner ?? rc.owner_name),
        },
        context,
      );

      if (isApplicationRestricted()) return;

      if (result.outcome === "matched") {
        if (cednPresent) {
          verification_result.exchange_eligibility = true;
        } else {
          verification_result.loyalty_eligibility = true;
        }
      } else if (result.outcome !== "mismatch") {
        console.warn(
          "[Verification] Inconclusive RC check",
          record._id,
          result.outcome,
          result.reason,
        );
        continue;
      }
    }

    // THIS IS THE ACTUAL CASE TO FINALIZE CLAIM ELIGIBILITY
    verification_result.claim_eligibility =
      customer_verified && vehicle_verified;
    // document_verified;

    console.log("✅ Document Verification Completed");

    // =====================================================
    // FINAL UPDATE
    // =====================================================
    record.customer_verification = customer_verified ? "valid" : "invalid";
    record.vehicle_verification = vehicle_verified ? "valid" : "inconsistent";
    record.document_verification = document_verified ? "completed" : "pending";
    record.verification_status = "completed";
    record.verification_result = verification_result;

    if (isApplicationRestricted()) return;

    await record.save();

    if (isApplicationRestricted()) return;
    if (verification_result.claim_eligibility) {
      if (isApplicationRestricted()) return;
      await claimVerificationService.verifyClaimsForRecord(record);
      if (isApplicationRestricted()) return;
    } else {
      let reason;
      if (!customer_verified) {
        reason = "Customer verification failed";
      } else if (!vehicle_verified) {
        reason = "Vehicle verification failed";
      } else if (!document_verified) {
        reason = "Document verification failed";
      }

      if (record.status === "Under 1st Lot Review") {
        const rejection = `First Lot Rejection - ${reason}`;

        record.status = "Processed 1st Lot - Submission Pending";
        record.firstLotApprovalStatus = "rejected";
        record.firstLotRejectedAt = new Date();

        record.firstLotRejectionReason = record.firstLotRejectionReason
          ? `${record.firstLotRejectionReason}; ${rejection}`
          : rejection;

        pushStatusHistory(record, record.status, rejection);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      } else if (record.status === "Under Final Review") {
        const rejection = `Final Lot Rejection - ${reason}`;

        record.status = "Final Processing Done";
        record.finalApprovalStatus = "rejected";
        record.finalLotRejectedAt = new Date();

        record.finalLotRejectionReason = record.finalLotRejectionReason
          ? `${record.finalLotRejectionReason}; ${rejection}`
          : rejection;

        pushStatusHistory(record, record.status, rejection);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
    }
  }

  console.log("\n===============================================");
  console.log("🎉 VERIFICATION PIPELINE COMPLETED");
  console.log("===============================================\n");
};

module.exports = { runVerification };
