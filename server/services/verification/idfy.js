const { createHmac, randomUUID } = require('node:crypto');
const Task = require('../../models/IdfyTask');
const { normalizeDOB, isNameMatching } = require('../../utils/verification.utils');

const endpoint = 'https://eve.idfy.com/v3/tasks';
const types = new Map([
    ['pan', 'ind_pan'], ['dl', 'ind_driving_license'], ['voter', 'ind_voter_id'],
    ['passport', 'ind_passport'], ['gst', 'ind_gst_certificate'], ['udyam', 'udyam_aadhaar']
]);
const pollIntervalMs = 60000;
const pending = { outcome: 'pending' };
const unavailable = { outcome: 'unavailable' };
const compare = matches => ({ outcome: matches ? 'matched' : 'mismatch' });
const identifier = value => typeof value === 'string' ? value.trim().toUpperCase() : '';

function payload(check, input) {
    if (!identifier(input?.idNumber)) return null;
    const { idNumber, name } = input;
    const dob = normalizeDOB(input.dob);
    switch (check) {
        case 'pan': return name && dob && { id_number: idNumber, full_name: name, dob };
        case 'dl': return name && dob && { id_number: idNumber, date_of_birth: dob };
        case 'voter': return name && { id_number: idNumber, name_on_card: name };
        case 'passport': return name && dob && { passport_file_number: idNumber, date_of_birth: dob };
        case 'gst': return { gstin: idNumber };
        case 'udyam': return /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(identifier(idNumber)) && { uam_number: identifier(idNumber) };
    }
}

function interpret(check, input, result) {
    const source = result?.source_output;
    if (!source) return unavailable;
    if (source.status === 'id_not_found') return compare(false);
    // Merchant examples sometimes omit the source status value. In those
    // cases require corroborating business details in the correlated result.
    if (source.status !== 'id_found' && !(['gst', 'udyam'].includes(check) && !source.status)) return unavailable;
    if (check === 'pan') {
        if (typeof source.name_match !== 'boolean' || typeof source.dob_match !== 'boolean') return unavailable;
        if (!source.name_match || !source.dob_match) return compare(false);
        return source.pan_status === 'Existing and Valid. PAN is Operative.' ? compare(true) : unavailable;
    }
    if (check === 'udyam') {
        const company = source.general_details?.enterprise_name;
        if (!company) return unavailable;
        if (input.name) return compare(isNameMatching(input.name, company));
        return source.status === 'id_found' ? compare(true) : unavailable;
    }
    if (check === 'gst') {
        if (!identifier(source.gstin) || !source.gstin_status) return unavailable;
        if (identifier(source.gstin) !== identifier(input.idNumber)) return unavailable;
        if (identifier(source.gstin_status) !== 'ACTIVE') return unavailable;
        if (input.name && !source.legal_name) return unavailable;
        return compare(!input.name || isNameMatching(input.name, source.legal_name));
    }
    if (check === 'dl' && source.dl_status && identifier(source.dl_status) !== 'ACTIVE') return unavailable;
    const passport = check === 'passport';
    const id = passport ? source.file_number : source.id_number;
    if (!identifier(id) || identifier(id) !== identifier(input.idNumber)) return unavailable;
    const name = passport ? [source.name, source.surname].filter(Boolean).join(' ') : source.name_on_card ?? source.name;
    if (!name) return unavailable;
    if (check !== 'voter') {
        const dob = normalizeDOB(source.date_of_birth ?? source.dob);
        if (!dob) return unavailable;
        if (dob !== normalizeDOB(input.dob)) return compare(false);
    }
    return compare(isNameMatching(input.name, name));
}

function accountRef(accountId) {
    return createHmac('sha256', process.env.PLATFORM_MASTER_KEY)
        .update(JSON.stringify(['idfy-account', accountId]))
        .digest('hex');
}

function taskKey(recordId, accountId, check, data, name) {
    return createHmac('sha256', process.env.PLATFORM_MASTER_KEY)
        .update(JSON.stringify(['idfy', String(recordId), accountId, check, data, name ?? '']))
        .digest('hex');
}

async function verify(check, input, settings, { recordId, request = fetch, resumeBatch = false } = {}) {
    if (!types.has(check)) {
        return { outcome: 'unsupported', reason: check === 'aadhaar' ? 'manual_aadhaar_unavailable' : 'unsupported_check' };
    }
    const data = payload(check, input);
    if (!data) return { outcome: 'missing_input' };
    if (!recordId) return { outcome: 'missing_input', reason: 'record_id_required' };
    const key = taskKey(recordId, settings.accountId, check, data, input.name);
    const headers = { 'account-id': settings.accountId, 'api-key': settings.apiKey, 'Content-Type': 'application/json' };
    const options = () => ({ headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
    try {
        const taskId = randomUUID();
        const task = await Task.findOneAndUpdate({ _id: key }, {
            $setOnInsert: { taskId, recordId, accountRef: accountRef(settings.accountId) }
        }, { upsert: true, new: true }).lean();
        if (task.outcome) return { outcome: task.outcome };
        if (task.taskId === taskId) {
            // Reserve before POST. On an ambiguous timeout the reservation
            // prevents a second billable submission. Reconcile by taskId.
            const response = await request(endpoint + '/async/verify_with_source/' + types.get(check), {
                ...options(), method: 'POST', body: JSON.stringify({ task_id: taskId, group_id: taskId, data })
            });
            if (!response.ok) {
                if ([400, 401, 403, 422, 429].includes(response.status)) await Task.deleteOne({ _id: key, taskId });
                return unavailable;
            }
            const { request_id: requestId } = await response.json();
            if (typeof requestId !== 'string' || !requestId.trim()) return unavailable;
            const update = { requestId };
            if (resumeBatch) update.nextPollAt = new Date(Date.now() + pollIntervalMs);
            await Task.updateOne({ _id: key, taskId }, { $set: update });
            return pending;
        }
        if (!task.requestId) return { outcome: 'unavailable', reason: 'awaiting_submission_reference' };
        if (resumeBatch) {
            await Task.updateOne({ _id: key, outcome: null }, { $set: { nextPollAt: new Date(Date.now() + pollIntervalMs) } });
        }
        const response = await request(endpoint + '?request_id=' + encodeURIComponent(task.requestId), options());
        if (!response.ok) return unavailable;
        const body = await response.json();
        const rows = Array.isArray(body) ? body : [body];
        const row = rows.find(r => r?.request_id === task.requestId && r.task_id === task.taskId &&
            r.type === types.get(check) && r.action === 'verify_with_source');
        if (!row) return unavailable;
        if (['created', 'queued', 'in_progress', 'pending'].includes(row.status)) return pending;
        if (!['completed', 'failed'].includes(row.status)) return unavailable;
        const result = row.status === 'completed' ? interpret(check, input, row.result) : unavailable;
        // Keep the batch wake-up until the controller has saved the record.
        // A restart after caching the decision can then finish the same job.
        const final = await Task.findOneAndUpdate({ _id: key, outcome: null }, {
            $set: { outcome: result.outcome, expiresAt: new Date(Date.now() + 86400000) }
        }, { new: true }).lean() ?? await Task.findById(key).lean();
        return final?.outcome ? { outcome: final.outcome } : unavailable;
    } catch {
        return { outcome: 'unavailable', reason: 'idfy_request_unavailable' };
    }
}

module.exports = {
    id: 'idfy', label: 'IDfy',
    description: 'Supports PAN, driving licence, voter ID, passport, GST and Udyam. Manual Aadhaar and vehicle RC checks remain unresolved with this provider.',
    fields: [{ key: 'accountId', label: 'Account ID', type: 'text' }, { key: 'apiKey', label: 'API key', type: 'password' }],
    verify, accountRef
};
