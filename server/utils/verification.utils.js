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

  const parts = dob.split(/[./-]/);
  if (parts.length !== 3) return "";

  const [dd, mm, yyyy] = parts;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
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
