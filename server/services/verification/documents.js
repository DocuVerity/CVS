// Existing sales records use *_col fields. Newer extractions group the same
// documents by category or return them in a job's documents map.
function getIdentityChecks(extracted) {
    const kyc = extracted.kyc_documents ?? extracted.documents ?? {};
    const checks = [];

    for (const [check, label] of [['aadhaar', 'Aadhaar'], ['pan', 'PAN'], ['dl', 'DL'], ['voter', 'Voter ID'], ['passport', 'Passport']]) {
        const legacyKey = check === 'voter' ? 'voter_id' : check;
        const legacy = extracted[`${legacyKey}_col`];
        const grouped = kyc[legacyKey] ?? kyc[check] ?? (check === 'dl' ? kyc.driving_license : undefined);
        const doc = legacy ?? grouped;
        if (!doc || doc.present === false || !Object.keys(doc).length) continue;
        if (legacy && !legacy[`${legacyKey}_provided`]) continue;

        checks.push({
            check,
            label,
            idNumber: check === 'passport' ? (doc.passport_file_number ?? doc.file_number) :
                doc[`${legacyKey}_number`] ?? doc.number ?? doc.id_number,
            name: doc[`name_on_${legacyKey}`] ?? doc.customer_name_extracted ?? doc.name,
            dob: doc[`dob_${legacyKey}`] ?? doc.dob
        });
    }
    return checks;
}

function getVehicleDocuments(extracted) {
    const vehicle = extracted.vehicle_documents ?? extracted.documents ?? {};
    return {
        dan: extracted.dan ?? vehicle.dan ?? {},
        taxInvoice: extracted.tax_invoice ?? vehicle.tax_invoice ?? {},
        cddn: extracted.cddn ?? vehicle.cddn ?? {}
    };
}

module.exports = { getIdentityChecks, getVehicleDocuments };
