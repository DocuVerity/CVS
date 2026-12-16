// server/utils/verification.utils.js
const stringSimilarity = require("string-similarity");

// ---------------- SAFE VALUE ----------------
const safe = (val) => {
  if (val === null || val === undefined) return "";
  return String(val).trim();
};

// ---------------- NORMALIZE NAME ----------------
const normalizeName = (name) =>
  safe(name).toLowerCase().replace(/\s+/g, "");

// ---------------- NAME MATCH CHECK ----------------
const isNameMatching = (name1, name2, threshold = 75) => {
  const n1 = normalizeName(name1);
  const n2 = normalizeName(name2);

  if (!n1 || !n2) return false;

  const score = stringSimilarity.compareTwoStrings(n1, n2) * 100;
  return score >= threshold;
};

// ---------------- DATE NORMALIZATION ----------------
// dd.mm.yyyy | dd/mm/yyyy | dd-mm-yyyy → yyyy-mm-dd
const normalizeDOB = (dob) => {
  dob = safe(dob);
  if (!dob) return "";

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(dob);
  if (!iso && !local) return "";
  const normalized = iso ? dob : `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  const date = new Date(normalized + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(normalized) ? normalized : "";
};

// ---------------- VIN NORMALIZATION ----------------
const normalizeVehicleId = (vin) =>
  safe(vin).toUpperCase().replace(/\s+/g, "");

module.exports = {
  safe,
  normalizeName,
  isNameMatching,
  normalizeDOB,
  normalizeVehicleId,
};
