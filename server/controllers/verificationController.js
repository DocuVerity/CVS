const SalesRecord = require("../models/SalesRecord");

const {
  aadharVerificaion,
  panVerificaion,
  dlVerification,
  rcVerification,
} = require("../services/verificationService");

const {
  safe,
  isNameMatching,
  normalizeDOB,
  normalizeVehicleId,
} = require("../utils/verification.utils");

const claimVerificationService = require("../services/claimVerificationService");

function pushStatusHistory(record, status, reason) {
  record.statusHistory.push({
    status,
    changedAt: new Date(),
    changedBy: "system",
    reason
  });
}

const runVerification = async () => {
  console.log("\n===============================================");
  console.log("🚀 AUTO VERIFICATION PIPELINE STARTED");
  console.log("===============================================\n");

  const records = await SalesRecord.find({
    processing_pile: "automatic",
    verification_status: "pending",
  });

  console.log(`🔍 Records fetched: ${records.length}`);

  for (const record of records) {
    console.log("\n--------------------------------------");
    console.log(`📄 Record ID: ${record._id}`);
    console.log("--------------------------------------");

    const ext = record.extracted_data || {};
    let verification_result = {
      customer_verification_result: null,
      vehicle_verification_result: null,
      document_verification_result: null,
      exchange_eligibility: false,
      loyalty_eligibility: false,
      claim_eligibility: false
    };

    let customer_verified = false;
    let vehicle_verified = false;
    let document_verified = false;

    // =====================================================
    // CUSTOMER VERIFICATION
    // =====================================================
    console.log("➡️ Customer Verification Started");

    const customerName = safe(ext.customer_name || record.customerName);

    const customerFlows = [
      {
        type: "Aadhaar",
        col: ext.aadhaar_col,
        verifyFn: aadharVerificaion,
        id: "aadhaar_number",
        name: "name_on_aadhaar",
        dob: "dob_aadhaar",
      },
      {
        type: "PAN",
        col: ext.pan_col,
        verifyFn: panVerificaion,
        id: "pan_number",
        name: "name_on_pan",
        dob: "dob_pan",
      },
      {
        type: "DL",
        col: ext.dl_col,
        verifyFn: dlVerification,
        id: "dl_number",
        name: "name_on_dl",
        dob: "dob_dl",
      },
    ];

    for (const flow of customerFlows) {
      if (!flow.col || !flow.col[`${flow.type.toLowerCase()}_provided`])
        continue;

      console.log(`🔎 Trying ${flow.type} verification`);

      const nameOnDoc = safe(flow.col[flow.name]);
      const dob = normalizeDOB(flow.col[flow.dob]);

      if (!isNameMatching(customerName, nameOnDoc)) {
        console.log(`❌ ${flow.type} Name mismatch`);
        continue;
      }

      try {
        const result = await flow.verifyFn({
          name: nameOnDoc,
          dob,
          [flow.id]: safe(flow.col[flow.id]),
        });

        if (result?.status?.status_matching === "success") {
          customer_verified = true;
          verification_result.customer_verification_result = `Verified by ${flow.type}`;
          console.log(`✅ Customer verified via ${flow.type}`);
          break;
        }
      } catch (err) {
        console.log(`⚠️ ${flow.type} API error`);
      }
    }

    if (!customer_verified) {
      verification_result.customer_verification_result = "Customer Invalid";
      console.log("❌ Customer verification failed");
    }

    // =====================================================
    // VEHICLE VERIFICATION
    // =====================================================
    console.log("\n➡️ Vehicle Verification Started");

    const vinDan = normalizeVehicleId(ext.dan?.vin_number_dan);
    const vinInvoice = normalizeVehicleId(
      ext.tax_invoice?.chassis_number_tax_invoice
    );
    const vinRecord = normalizeVehicleId(record.chasisNumber);

    console.log({ vinDan, vinInvoice, vinRecord });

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

    console.log(
      vehicle_verified ? "✅ Vehicle Verified" : "❌ Vehicle Failed"
    );

    // =====================================================
    // DOCUMENT VERIFICATION
    // =====================================================
    console.log("\n➡️ Document Verification Started");

    const dan = ext.dan || {};
    const taxInvoice = ext.tax_invoice || {};
    const cddn = ext.cddn || {};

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
          cddn &&
          (cddn.customer_name_cddn ||
          cddn.vin_cddn ||
          cddn.model_name);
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
        verification_result.document_verification_result =
          taxInvoiceValid
            ? "DAN + Tax Invoice visual verified"
            : "DAN + CDDN visual verified";

        console.log("✅ Document Visual Verification Passed");
      }
    }

    // RC + CEDN
    const rc = ext.rc_col || {};
    const cedn = ext.cedn_col || {};

    const cednPresent =
      cedn &&
      (cedn.old_car_owner_name ||
      cedn.old_car_chassis ||
      cedn.old_car_model);

    // =============================================== THIS ENTIRE SECTION IS THE ACTUAL CHECKS FOR EXCHANGE ELIGIBILITY ==================================================
    // ==================================== THIS IS COMMENTED FOR NOW DUE TO GEMINI API UNAVAILABILITY and HUMAN HANDWRITING ON CEDN =================================

    // if (Object.keys(rc).length && cednPresent) {
    //   console.log("🔎 Exchange Case");

    //   const ownerMatch = isNameMatching(
    //     rc.registered_owner,
    //     cedn.old_car_owner_name
    //   );

    //   if (ownerMatch) {
    //     try {
    //       const rcResult = await rcVerification({
    //         vehicle_rc: rc.rc_number,
    //         chassis_number: rc.chassis_number_rc,
    //         name: rc.registered_owner,
    //       });

    //       const cednValid =
    //         cedn.dealer_stamp_present === true &&
    //         cedn.customer_signature_present === true;

    //       if (rcResult?.status?.status_matching === "success" && cednValid) {
    //         verification_result.exchange_eligibility = true;
    //         console.log("✅ Exchange Verified");
    //       } else {
    //         console.log("❌ Exchange Visual Verification Failed");
    //       }
    //     } catch (e) {
    //       console.log("⚠️ RC API error");
    //     }
    //   }
    // } 
    

    // =============================================== THIS ENTIRE SECTION IS THE ACTUAL CHECKS FOR EXCHANGE ELIGIBILITY ==================================================
    // ==================================== THIS IS COMMENTED FOR NOW DUE TO GEMINI API UNAVAILABILITY and HUMAN HANDWRITING ON CEDN =================================

    // =============================================== THIS ENTIRE SECTION IS THE TEMPORARY CHECKS FOR EXCHANGE ELIGIBILITY ==================================================
    // ==================================== THIS IS COMMENTED FOR NOW DUE TO GEMINI API UNAVAILABILITY and HUMAN HANDWRITING ON CEDN =================================

    if (Object.keys(rc).length && cednPresent) {
      console.log("🔎 Exchange Case");

      // 🔴 TEMPORARILY DISABLED: Name Matching (handwritten issues)
      /*
      const ownerMatch = isNameMatching(
        rc.registered_owner,
        cedn.old_car_owner_name
      );
      */

      const ownerMatch = true; // bypass for now

      if (ownerMatch) {
        try {
          const rcResult = await rcVerification({
            vehicle_rc: rc.rc_number,
            chassis_number: rc.chassis_number_rc,
            name: rc.registered_owner,
          });

          // 🔴 TEMPORARILY DISABLED: CEDN stamp + signature validation
          /*
          const cednValid =
            cedn.dealer_stamp_present === true &&
            cedn.customer_signature_present === true;
          */

          const cednValid = true; // bypass for now

          if (rcResult?.status?.status_matching === "success" && cednValid) {
            verification_result.exchange_eligibility = true;
            console.log("✅ Exchange Verified (relaxed rules)");
          } else {
            console.log("❌ Exchange Verification Failed");
          }
        } catch (e) {
          console.log("⚠️ RC API error");
        }
      }
    }

    // =============================================== THIS ENTIRE SECTION IS THE ACTUAL CHECKS FOR EXCHANGE ELIGIBILITY ==================================================
    // ==================================== THIS IS COMMENTED FOR NOW DUE TO GEMINI API UNAVAILABILITY and HUMAN HANDWRITING ON CEDN =================================
    
    else if (Object.keys(rc).length) {
      console.log("🔎 Loyalty Case");

      try {
        const rcResult = await rcVerification({
          vehicle_rc: rc.rc_number,
          chassis_number: rc.chassis_number_rc,
          name: rc.registered_owner,
        });

        if (rcResult?.status?.status_matching === "success") {
          verification_result.loyalty_eligibility = true;
          console.log("✅ Loyalty Verified");
        }
      } catch (e) {
        console.log("⚠️ RC API error");
      }
    }

    // THIS IS THE ACTUAL CASE TO FINALIZE CLAIM ELIGIBILITY
    verification_result.claim_eligibility =
      customer_verified &&
      vehicle_verified;
      // document_verified;

    console.log("✅ Document Verification Completed");

    // =====================================================
    // FINAL UPDATE
    // =====================================================
    record.customer_verification = customer_verified ? "valid" : "invalid";
    record.vehicle_verification = vehicle_verified
      ? "valid"
      : "inconsistent";
    record.document_verification = document_verified
      ? "completed"
      : "pending";
    record.verification_status = "completed";
    record.verification_result = verification_result;

    
    await record.save();
    if (verification_result.claim_eligibility) {
      await claimVerificationService.verifyClaimsForRecord(record);

      
    } else {
      let reason;
      if (!customer_verified) {
        reason = "Customer verification failed";
      } else if (!vehicle_verified) {
        reason = "Vehicle verification failed";
      } else if (!document_verified) {
        reason = "Document verification failed";
      }

      if(record.status === "Under 1st Lot Review") {
        const rejection = `First Lot Rejection - ${reason}`;

        record.status = "Processed 1st Lot - Submission Pending";
        record.firstLotApprovalStatus = "rejected";
        record.firstLotRejectedAt = new Date();

        record.firstLotRejectionReason =
          record.firstLotRejectionReason
            ? `${record.firstLotRejectionReason}; ${rejection}`
            : rejection;

        pushStatusHistory(record, record.status, rejection);

        await record.save();
      }
      else if (record.status === "Under Final Review") {
        const rejection = `Final Lot Rejection - ${reason}`;

        record.status = "Final Processing Done";
        record.finalApprovalStatus = "rejected";
        record.finalLotRejectedAt = new Date();

        record.finalLotRejectionReason =
          record.finalLotRejectionReason
            ? `${record.finalLotRejectionReason}; ${rejection}`
            : rejection;

        pushStatusHistory(record, record.status, rejection);

        await record.save();
      }
    }


  }

  console.log("\n===============================================");
  console.log("🎉 VERIFICATION PIPELINE COMPLETED");
  console.log("===============================================\n");
};

module.exports = { runVerification };
