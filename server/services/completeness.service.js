const isObjectNonEmpty = (obj) =>
  obj && typeof obj === "object" && Object.keys(obj).length > 0;

const isIdentityPresent = (extracted) => {
  return (
    isObjectNonEmpty(extracted?.pan_col) ||
    isObjectNonEmpty(extracted?.aadhaar_col) ||
    isObjectNonEmpty(extracted?.dl_col)
  );
};

const isCompleteRecord = (record) => {
  const ext = record.extracted_data || {};

  const identity = isIdentityPresent(ext);
  const dan = isObjectNonEmpty(ext.dan);
  const taxInvoice = isObjectNonEmpty(ext.tax_invoice);

  return identity && dan && taxInvoice;
};

module.exports = { isCompleteRecord };
