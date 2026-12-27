const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const springScan = require('../services/verification/springScan');
const { createVerificationService } = require('../services/verificationService');
const { normalizeDOB } = require('../utils/verification.utils');
const SalesRecord = require('../models/SalesRecord');
const { runVerification } = require('../controllers/verificationController');

const input = { idNumber: 'TEST-ID', name: 'Example Buyer', dob: '2000-04-05', chassisNumber: 'TEST-CHASSIS' };
const settings = { apiKey: 'synthetic-key' };

function response(docType, matching = 'success') {
    return {
        configuration: { api_config: { api_status: 'success', api_doc_type: docType } },
        status: { got_source_response: true, status_matching: matching }
    };
}

for (const [check, docType, manualInput] of [
    ['pan', 'ind_pan', { id_number: input.idNumber, name: input.name, dob: '05-04-2000' }],
    ['dl', 'ind_driving_license', { id_number: input.idNumber, name: input.name, dob: input.dob }],
    ['aadhaar', 'ind_aadhaar', { id_number: input.idNumber, name: input.name, dob: input.dob }],
    ['rc', 'ind_rc', { rc_number: input.idNumber }],
    ['gst', 'ind_gst_certificate', { gstin: input.idNumber }]
]) {
    test(check + ' builds its documented request and normalizes success', async () => {
        const result = await springScan.verify(check, input, settings, async (url, opts) => {
            assert.equal(url, 'https://api-dev.springscan.springverify.com/v4/databaseCheck');
            assert.equal(opts.headers.tokenKey, settings.apiKey);
            assert.ok(opts.signal instanceof AbortSignal);
            const payload = JSON.parse(opts.body);
            assert.equal(payload.docType, docType);
            assert.deepEqual(payload.manual_input, manualInput);
            const body = response(docType);
            body.output = { source: { owner_name: input.name, chassis_number: input.chassisNumber } };
            return Response.json(body);
        });
        assert.deepEqual(result, { outcome: 'matched' });
    });
}

test('documented mismatch, missing source, malformed and unrelated responses stay distinct', async () => {
    async function verify(body) {
        return (await springScan.verify('pan', input, settings, async () => Response.json(body))).outcome;
    }
    const mismatch = response('ind_pan', 'failed');
    assert.equal(await verify(mismatch), 'mismatch');
    mismatch.status.got_source_response = false;
    assert.equal(await verify(mismatch), 'unavailable');
    assert.equal(await verify(response('ind_pan', 'pending')), 'unavailable');
    assert.equal(await verify(response('ind_rc')), 'unavailable');
    assert.equal(await verify({}), 'unavailable');
});

test('partial RC evidence cannot establish eligibility', async () => {
    for (const source of [{}, { owner_name: input.name }, { owner_name: input.name, chassis_number: '*****123' }]) {
        const body = { ...response('ind_rc'), output: { source } };
        const result = await springScan.verify('rc', input, settings, async () => Response.json(body));
        assert.equal(result.reason, 'unconfirmed_rc_checks');
    }
});

test('input validation and provider failures', async () => {
    let calls = 0;
    const timeout = async () => { calls++; throw new Error('timeout'); };
    assert.equal((await springScan.verify('dl', {}, settings, timeout)).outcome, 'missing_input');
    assert.equal((await springScan.verify('unknown', {}, settings, timeout)).outcome, 'unsupported');
    assert.equal(calls, 0);
    assert.equal((await springScan.verify('pan', input, settings, timeout)).outcome, 'unavailable');
    assert.equal(calls, 1);
    for (const reply of [new Response('', { status: 401 }), new Response('', { status: 429 }), new Response('invalid json')]) {
        assert.equal((await springScan.verify('pan', input, settings, async () => reply)).outcome, 'unavailable');
    }
});

test('date conversion preserves ISO dates, accepts extraction format, and rejects invalid calendar dates', () => {
    for (const date of ['05.04.2000', '5/4/2000', '05-04-2000', input.dob]) assert.equal(normalizeDOB(date), input.dob);
    assert.equal(normalizeDOB('31/02/2000'), '');
});

test('switching replaces credentials, validates all fields, and resolves the current vendor per call', async t => {
    const previousKey = process.env.PLATFORM_MASTER_KEY;
    process.env.PLATFORM_MASTER_KEY = randomBytes(32).toString('hex');
    t.after(() => {
        if (previousKey === undefined) delete process.env.PLATFORM_MASTER_KEY;
        else process.env.PLATFORM_MASTER_KEY = previousKey;
    });
    let saved;
    const store = {
        findOne: () => ({ select: () => ({ lean: async () => saved }) }),
        updateOne: async (_filter, update) => { saved = update.$set; }
    };
    const called = [];
    const recordCall = async (_check, _input, credentials) => {
        called.push(credentials);
        return { outcome: 'matched' };
    };
    const second = { id: 'fixture', label: 'Test provider', fields: [{ key: 'secret', label: 'Secret', type: 'password' }], verify: recordCall };
    const service = createVerificationService({ store, providers: [{ ...springScan, verify: recordCall }, second] });
    await service.configure(springScan.id, settings);
    assert.ok(!JSON.stringify(saved).includes(settings.apiKey));
    await service.verify('pan', input);
    await service.configure(second.id, { secret: 'synthetic-2' });
    await assert.rejects(service.configure(springScan.id, {}));
    assert.equal((await service.getConfiguration()).activeVendor, second.id);
    assert.ok(!JSON.stringify(await service.getConfiguration()).includes('synthetic-2'));
    await service.verify('pan', input);
    await service.configure(springScan.id, { apiKey: 'fresh-key' });
    await service.verify('pan', input);
    assert.deepEqual(called, [settings, { secret: 'synthetic-2' }, { apiKey: 'fresh-key' }]);
});

test('controller leaves inconclusive KYC pending, tries alternate evidence, and handles definitive mismatches', async t => {
    const pan = { pan_provided: true, pan_number: input.idNumber, name_on_pan: input.name, dob_pan: input.dob };
    const dl = { dl_provided: true, dl_number: input.idNumber, name_on_dl: input.name, dob_dl: input.dob };
    const record = () => new SalesRecord({ dealerCode: 'TEST', chasisNumber: 'TEST', customerName: input.name,
        status: 'Under 1st Lot Review', extracted_data: { pan_col: pan, dl_col: dl } });
    const pending = record(), matched = record(), mismatch = record(), inconclusiveRc = record();
    inconclusiveRc.extracted_data.rc_col = { rc_number: 'TEST' };
    t.mock.method(SalesRecord, 'find', async () => [pending, matched, mismatch, inconclusiveRc]);
    for (const item of [pending, matched, mismatch, inconclusiveRc]) t.mock.method(item, 'save', async () => item);
    const results = ['unavailable', 'mismatch', 'unavailable', 'matched', 'mismatch', 'mismatch', 'matched', 'unavailable'];
    await runVerification({ verify: async () => ({ outcome: results.shift() }) });
    assert.equal(results.length, 0);
    for (const item of [pending, inconclusiveRc]) {
        assert.equal(item.verification_status, 'pending');
        assert.equal(item.save.mock.calls.length, 0);
    }
    assert.equal(matched.customer_verification, 'valid');
    assert.equal(matched.verification_result.customer_verification_result, 'Verified by DL');
    assert.equal(mismatch.customer_verification, 'invalid');
    assert.equal(mismatch.firstLotApprovalStatus, 'rejected');
});

test('grouped identity evidence needs an ID before the controller can decide KYC', async t => {
    const pending = new SalesRecord({
        customerName: input.name, status: 'Under 1st Lot Review',
        extracted_data: { kyc_documents: { pan: { customer_name_extracted: input.name } } }
    });
    const complete = new SalesRecord({
        customerName: input.name, chasisNumber: input.chassisNumber, claim_verification: 'completed',
        extracted_data: {
            documents: {
                aadhaar: { present: false },
                driving_license: { name: input.name, number: input.idNumber, dob: '05/04/2000' },
                dan: { vin_extracted: input.chassisNumber },
                tax_invoice: { vin_extracted: input.chassisNumber }
            }
        }
    });
    for (const item of [pending, complete]) t.mock.method(item, 'save', async () => item);
    const verify = t.mock.fn(async () => ({ outcome: 'matched' }));
    await runVerification({ records: [pending, complete], verify });
    assert.equal(pending.save.mock.callCount(), 0);
    assert.equal(pending.verification_status, 'pending');
    assert.equal(verify.mock.callCount(), 1);
    assert.deepEqual(verify.mock.calls[0].arguments, [
        'dl', { idNumber: input.idNumber, name: input.name, dob: input.dob }, { recordId: complete._id, resumeAccount: undefined, resumeBatch: true }
    ]);
    assert.equal(complete.customer_verification, 'valid');
    assert.equal(complete.vehicle_verification, 'valid');
});

test('existing RC evidence selects the appropriate exchange or loyalty check', async t => {
    const makeRecord = cedn => new SalesRecord({
        dealerCode: 'TEST', chasisNumber: 'TEST-CHASSIS', customerName: input.name,
        claim_verification: 'completed',
        extracted_data: {
            pan_col: { pan_provided: true, pan_number: input.idNumber, name_on_pan: input.name, dob_pan: input.dob },
            dan: { vin_number_dan: 'TEST-CHASSIS' },
            rc_col: { rc_number: input.idNumber, registered_owner: input.name, chassis_number_rc: input.chassisNumber },
            cedn_col: cedn
        }
    });
    const loyalty = makeRecord({}), exchange = makeRecord({ old_car_owner_name: input.name });
    t.mock.method(SalesRecord, 'find', async () => [loyalty, exchange]);
    for (const item of [loyalty, exchange]) t.mock.method(item, 'save', async () => item);
    const checks = [];
    await runVerification({ verify: async (check, fields) => {
        checks.push(check);
        if (check === 'rc') assert.deepEqual(fields, {
            idNumber: input.idNumber, name: input.name, chassisNumber: input.chassisNumber
        });
        return { outcome: 'matched' };
    } });
    assert.deepEqual(checks, ['pan', 'rc', 'pan', 'rc']);
    assert.equal(loyalty.verification_result.loyalty_eligibility, true);
    assert.equal(loyalty.verification_result.exchange_eligibility, false);
    assert.equal(exchange.verification_result.exchange_eligibility, true);
    assert.equal(exchange.verification_result.loyalty_eligibility, false);
});

test('SpringScan voter and passport requests use the documented manual identifiers', async () => {
    for (const [check, docType, manual] of [
        ['voter', 'ind_voter_id', { id_number: input.idNumber, name: input.name }],
        ['passport', 'ind_passport', { passport_file_number: input.idNumber, dob: input.dob }]
    ]) {
        const result = await springScan.verify(check, input, settings, async (_url, opts) => {
            const request = JSON.parse(opts.body);
            assert.equal(request.docType, docType);
            assert.deepEqual(request.manual_input, manual);
            return Response.json({ ...response(docType), output: { source: { name: input.name, passport_file_number: input.idNumber } } });
        });
        assert.equal(result.outcome, 'matched');
    }
    assert.equal((await springScan.verify('udyam', input, settings)).reason, 'udyam_contract_unconfirmed');
});
