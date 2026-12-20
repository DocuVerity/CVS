const { getIdentityChecks, getVehicleDocuments } = require("./verification/documents");

const isPresent = (doc) =>
  typeof doc === "object" && doc.present !== false && Object.keys(doc).length > 0;

const isCompleteRecord = (record) => {
  const ext = record.extracted_data || {};

  const { dan, taxInvoice } = getVehicleDocuments(ext);
  return getIdentityChecks(ext).length > 0 && isPresent(dan) && isPresent(taxInvoice);
};

module.exports = { isCompleteRecord };
