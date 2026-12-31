const Rule = require("../models/Rule");
const { getVehicleDocuments } = require("./verification/documents");
const deploymentHeartbeat = require("./deploymentHeartbeat.service");

function isApplicationRestricted() {
  return deploymentHeartbeat.getStatus().restricted;
}

// ---------------- HELPERS ----------------

function extractVariantCondition(conditions = []) {
  return conditions.find((c) => c.field === "variant_name")?.value;
}

function normalizeText(str = "") {
  return String(str)
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^A-Z0-9.]/g, "");
}

function toNumber(val) {
  if (val === null || val === undefined || val === "") return 0;
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

function safeLimit(val) {
  if (val === null || val === undefined) return Infinity;
  const n = Number(val);
  return isNaN(n) ? Infinity : n;
}

function minSafe(...vals) {
  return Math.min(...vals.map((v) => toNumber(v)));
}

function parseDDMMYYYY(str) {
  if (!str) return null;
  const [dd, mm, yyyy] = str.split("-");
  return new Date(`${yyyy}-${mm}-${dd}`);
}

function extractCondition(conditions = [], fieldName) {
  return conditions.find((c) => c.field === fieldName)?.value;
}

function ruleMaxPayout(rule) {
  const then = rule.then || {};
  const dealer = then.dealer_share || {};
  const logic = then.logic || {};

  const dan = Math.max(
    0,
    toNumber(then.dan_support) - toNumber(dealer.dan_support)
  );

  const corp = Math.max(
    0,
    toNumber(then.corporate) - toNumber(dealer.corporate)
  );

  const loy = Math.max(
    0,
    toNumber(then.loyalty) - toNumber(dealer.loyalty)
  );

  const exch = Math.max(
    0,
    toNumber(then.exchange) - toNumber(dealer.exchange)
  );

  let corpLoy;

  if (logic.corporate_loyalty === "OR") {
    corpLoy = Math.max(corp, loy);
  } else {
    corpLoy = corp + loy;
  }

  return dan + corpLoy + exch;
}

function pushStatusHistory(record, status, reason) {
  record.statusHistory.push({
    status,
    changedAt: new Date(),
    changedBy: "system",
    reason
  });
}

// ---------------- SERVICE ----------------

exports.verifyClaimsForRecord = async (record) => {
  if (isApplicationRestricted()) return;
  try {
    if (record.claim_verification === "completed") return;

    const ext = record.extracted_data || {};
    const { dan, cddn } = getVehicleDocuments(ext);
    const supports = ext.supports_offered || {};
    const verification = record.verification_result || {};

    // ---------------- DELIVERY DATE ----------------
    if (!dan.delivery_date) {
      console.log(`⚠️ Claim verification skipped for ${record._id}. No Delivery Date Found.`);
      if (record.status === "Under 1st Lot Review") {

        const reason = "First Lot Rejection - Issues in Record, Requires Manual Intervention";

        record.status = "Processed 1st Lot - Submission Pending";
        record.firstLotApprovalStatus = "rejected";
        record.firstLotRejectedAt = new Date();

        record.firstLotRejectionReason =
          record.firstLotRejectionReason
            ? `${record.firstLotRejectionReason}; ${reason}`
            : reason;

        pushStatusHistory(record, record.status, reason);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
      else if (record.status === "Under Final Review") {

        const reason = "Final Lot Rejection - Issues in Record, Requires Manual Intervention";

        record.status = "Final Processing Done";
        record.finalApprovalStatus = "rejected";
        record.finalLotRejectedAt = new Date();

        record.finalLotRejectionReason =
          record.finalLotRejectionReason
            ? `${record.finalLotRejectionReason}; ${reason}`
            : reason;

        pushStatusHistory(record, record.status, reason);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
      return;
    }

    const deliveryDate = parseDDMMYYYY(dan.delivery_date);

    // ---------------- MODEL / VARIANT ----------------
    const rawModel =
      record.model ||
      cddn.model_name ||
      "";

    const rawVariant =
      record.variantDescription ||
      cddn.variant_name ||
      "";

    let cleanedVariant = rawVariant;

    if (rawModel) {
      const upperVariant = rawVariant.toUpperCase();
      const upperModel = rawModel.toUpperCase();

      if (upperVariant.includes(upperModel)) {
        cleanedVariant = rawVariant
          .substring(upperVariant.indexOf(upperModel) + rawModel.length)
          .trim();
      }
    }

    const model = normalizeText(rawModel);
    const variant = normalizeText(cleanedVariant);

    if (!model || !variant) {
      console.log(`⚠️ Claim verification skipped for ${record._id}. No Model or Variant Found in record.`);
      if (record.status === "Under 1st Lot Review") {

        const reason = "First Lot Rejection - Issues in Record, Requires Manual Intervention";

        record.status = "Processed 1st Lot - Submission Pending";
        record.firstLotApprovalStatus = "rejected";
        record.firstLotRejectedAt = new Date();

        record.firstLotRejectionReason =
          record.firstLotRejectionReason
            ? `${record.firstLotRejectionReason}; ${reason}`
            : reason;

        pushStatusHistory(record, record.status, reason);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
      else if (record.status === "Under Final Review") {

        const reason = "Final Lot Rejection - Issues in Record, Requires Manual Intervention";

        record.status = "Final Processing Done";
        record.finalApprovalStatus = "rejected";
        record.finalLotRejectedAt = new Date();

        record.finalLotRejectionReason =
          record.finalLotRejectionReason
            ? `${record.finalLotRejectionReason}; ${reason}`
            : reason;

        pushStatusHistory(record, record.status, reason);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
      return;
    }

    // ---------------- FETCH RULES ----------------
    const allRules = await Rule.find({ model: rawModel });
    if (isApplicationRestricted()) return;

    let matchedRules = [];

    for (const rule of allRules) {
      const ruleModel = normalizeText(rule.model);

      if (ruleModel !== model) continue;

      // ----- DATE RANGE CHECK -----
      const from = parseDDMMYYYY(rule.effective_from);
      const to = parseDDMMYYYY(rule.effective_to);

      if (from && deliveryDate < from) continue;
      if (to && deliveryDate > to) continue;

      // ----- VARIANT MATCH -----
      const sfdcCondition = extractCondition(rule.conditions, "sfdc_grade_description");
      const variantCondition = extractCondition(rule.conditions, "variant_name");

      let ruleVariant = null;

      if (sfdcCondition) {
        ruleVariant = normalizeText(sfdcCondition);
      } else if (variantCondition) {
        ruleVariant = normalizeText(variantCondition);
      }

      if (ruleVariant && ruleVariant === variant) {
          matchedRules.push(rule);
        }
      }

    let selectedRule = null;

    if (matchedRules.length === 1) {
      selectedRule = matchedRules[0];
    } else if (matchedRules.length > 1) {
      selectedRule = matchedRules.reduce((best, rule) => {
        return ruleMaxPayout(rule) > ruleMaxPayout(best) ? rule : best;
      });
    }
    
    // ---------------- NO RULE ----------------
    if (!selectedRule) {
      console.log(`⚠️ Claim verification skipped for ${record._id}. No Matching Rule Found.`);
      if (record.status === "Under 1st Lot Review") {

        const reason = "First Lot Rejection - No Rules found, Requires Manual Intervention";

        record.status = "Processed 1st Lot - Submission Pending";
        record.firstLotApprovalStatus = "rejected";
        record.firstLotRejectedAt = new Date();

        record.firstLotRejectionReason =
          record.firstLotRejectionReason
            ? `${record.firstLotRejectionReason}; ${reason}`
            : reason;

        pushStatusHistory(record, record.status, reason);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
      else if (record.status === "Under Final Review") {

        const reason = "Final Lot Rejection - No Rules found, Requires Manual Intervention";

        record.status = "Final Processing Done";
        record.finalApprovalStatus = "rejected";
        record.finalLotRejectedAt = new Date();

        record.finalLotRejectionReason =
          record.finalLotRejectionReason
            ? `${record.finalLotRejectionReason}; ${reason}`
            : reason;

        pushStatusHistory(record, record.status, reason);

        if (isApplicationRestricted()) return;

        await record.save();

        if (isApplicationRestricted()) return;
      }
      return;
    }

    // ---------------- LIMITS ----------------
    const then = selectedRule.then || {};
    const dealer = then.dealer_share || {};
    const logic = then.logic || {};

    const maxRetail = Math.max(
      0,
      toNumber(then.dan_support) - toNumber(dealer.dan_support)
    );

    const maxCorporate = Math.max(
      0,
      toNumber(then.corporate) - toNumber(dealer.corporate)
    );

    const maxLoyalty = Math.max(
      0,
      toNumber(then.loyalty) - toNumber(dealer.loyalty)
    );

    const maxExchange = Math.max(
      0,
      toNumber(then.exchange) - toNumber(dealer.exchange)
    );

    let approved = {
      retail_claim_approved: Math.min(
        toNumber(record.retailRule),
        maxRetail
      ),
      // TODO: Add corporate_eligibility check once verification pipeline supports it
      corporate_claim_approved: Math.min(
        toNumber(record.corporateAmount),
        maxCorporate
      ),
      loyalty_claim_approved: verification.loyalty_eligibility
        ? Math.min(toNumber(record.loyaltyAmount), maxLoyalty)
        : 0,
      exchange_claim_approved: verification.exchange_eligibility
        ? Math.min(toNumber(record.exchangeAmount), maxExchange)
        : 0,
    };

    if (logic.corporate_loyalty === "OR") {
        if (approved.corporate_claim_approved > approved.loyalty_claim_approved) {
          approved.loyalty_claim_approved = 0;
        } else {
          approved.corporate_claim_approved = 0;
        }
      }

    // ---------------- SAVE ----------------
    record.approved_claims = approved;
    if (record.status === "Under 1st Lot Review") {
      const reason = "First Lot Approved - Claim verification successful";

      record.status = "Final Processing Done";
      record.firstLotApprovalStatus = "approved";

      pushStatusHistory(record, record.status, reason);
    }
    else if (record.status === "Under Final Review") {
      const reason = "Final Lot Approved - Claim verification successful";

      record.status = "Final Processing Done";
      record.finalApprovalStatus = "approved";

      pushStatusHistory(record, record.status, reason);
    }
    record.claim_verification = "completed";

    if (isApplicationRestricted()) return;

    await record.save();

    if (isApplicationRestricted()) return;

    console.log(`💰 Claim verification completed for ${record._id}`);
  } catch (err) {
    console.error("❌ Claim verification error:", err);
  }
};
