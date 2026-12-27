const { isNameMatching } = require('../../utils/verification.utils');
const ENDPOINT = 'https://api-dev.springscan.springverify.com/v4/databaseCheck';

const docTypes = new Map([
    ['aadhaar', 'ind_aadhaar'], ['pan', 'ind_pan'], ['dl', 'ind_driving_license'],
    ['voter', 'ind_voter_id'], ['passport', 'ind_passport'], ['rc', 'ind_rc'], ['gst', 'ind_gst_certificate']
]);

function buildPayload(check, input) {
    const payload = { docType: docTypes.get(check) };
    if (!input?.idNumber) return null;
    if (check === 'passport') {
        if (!input.dob || !input.name) return null;
        payload.manual_input = { passport_file_number: input.idNumber, dob: input.dob };
        payload.success_parameters = ['dob'];
    } else if (check === 'voter') {
        if (!input.name) return null;
        payload.manual_input = { id_number: input.idNumber, name: input.name };
        payload.success_parameters = ['id_number', 'name'];
    } else if (check === 'gst') {
        payload.manual_input = { gstin: input.idNumber };
    } else if (check === 'rc') {
        if (!input.chassisNumber || !input.name) return null;
        payload.success_parameters = ['rc_number'];
        payload.manual_input = { rc_number: input.idNumber };
    } else {
        if (!input.name || (['dl', 'pan'].includes(check) && !input.dob)) return null;
        payload.manual_input = { id_number: input.idNumber, name: input.name };
        if (input.dob) {
            payload.manual_input.dob = check === 'pan' ? input.dob.split('-').reverse().join('-') : input.dob;
        }
        payload.name_match_threshold = 100;
        if (check !== 'pan') payload.success_parameters = ['id_number'];
    }
    return payload;
}

function verifyRcEvidence(source, input) {
    // The public RC endpoint only verifies the registration number. CVS also
    // requires owner and chassis evidence to establish exchange/loyalty eligibility.
    const normalize = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
    const chassis = normalize(source?.chassis_number);
    const owner = normalize(source?.owner_name);
    if (chassis && owner && chassis === normalize(input.chassisNumber) && owner === normalize(input.name)
        && !/[*•]|X{3,}/.test(chassis) && !/[*•]/.test(owner)) {
        return { outcome: 'matched' };
    }
    return { outcome: 'unavailable', reason: 'unconfirmed_rc_checks' };
}

function interpret(body, payload, input) {
    const api = body?.configuration?.api_config;
    if (api?.api_status !== 'success' || api.api_doc_type !== payload.docType ||
        body?.status?.got_source_response !== true) {
        return { outcome: 'unavailable', reason: 'unconfirmed_source' };
    }
    switch (body.status.status_matching) {
        case 'success':
            if (payload.docType === 'ind_passport') {
                const source = body.output?.source;
                if (!source?.name || !source.passport_file_number) return { outcome: 'unavailable' };
                if (source.passport_file_number !== input.idNumber) return { outcome: 'unavailable' };
                return { outcome: isNameMatching(input.name, source.name) ? 'matched' : 'mismatch' };
            }
            return payload.docType === 'ind_rc'
                ? verifyRcEvidence(body.output?.source, input)
                : { outcome: 'matched' };
        case 'fail':
        case 'failed': return { outcome: 'mismatch' };
        default: return { outcome: 'unavailable', reason: 'unexpected_response' };
    }
}

async function verify(check, input, { apiKey }, context = {}) {
    const request = typeof context === 'function' ? context : context.request ?? fetch;
    if (check === 'udyam') return { outcome: 'unsupported', reason: 'udyam_contract_unconfirmed' };
    if (!docTypes.has(check)) return { outcome: 'unsupported' };
    const payload = buildPayload(check, input);
    if (!payload) return { outcome: 'missing_input' };
    try {
        const response = await request(ENDPOINT, {
            method: 'POST',
            headers: { tokenKey: apiKey, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(15000),
            redirect: 'error'
        });
        if (!response.ok) return { outcome: 'unavailable', reason: 'http_' + response.status };
        return interpret(await response.json(), payload, input);
    } catch {
        return { outcome: 'unavailable', reason: 'request_failed' };
    }
}

module.exports = {
    id: 'springscan',
    label: 'SpringScan',
    fields: [{ key: 'apiKey', label: 'API key', type: 'password' }],
    verify
};
