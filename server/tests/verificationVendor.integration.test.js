// Runs against a disposable database. Set MONGOMS_SYSTEM_BINARY to use a local mongod.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const vendorRoutes = require('../routes/verificationVendor.routes');
const Config = require('../models/VerificationVendorConfig');
const SalesRecord = require('../models/SalesRecord');
const { checkThresholdAndTrigger } = require('../services/verificationTrigger.service');
const { VERIFICATION_THRESHOLD } = require('../config/verification.config');

test('admin configuration through to persisted KYC with a simulated SpringScan response', async t => {
    const mongo = await MongoMemoryServer.create({ instance: { storageEngine: 'wiredTiger' } });
    t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
    await mongoose.connect(mongo.getUri());
    process.env.PLATFORM_MASTER_KEY = randomBytes(32).toString('hex');
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    delete process.env.SPRING_VERIFY_API_KEY;

    const app = express();
    app.use(express.json());
    app.use('/api/verification-vendor', vendorRoutes);
    const api = request(app);
    const path = '/api/verification-vendor';
    const bearer = role => 'Bearer ' + jwt.sign({ role }, process.env.JWT_SECRET);
    const admin = bearer('admin');
    const body = { vendor: 'springscan', settings: { apiKey: 'synthetic-test-token' } };
    await api.get(path).expect(401);
    for (const role of ['dealer', 'auditor']) {
        await api.get(path).set('Authorization', bearer(role)).expect(403);
        await api.put(path).set('Authorization', bearer(role)).send(body).expect(403);
    }
    assert.equal((await api.get(path).set('Authorization', admin)).body.data.activeVendor, null);
    await api.put(path).set('Authorization', admin).send(body).expect(204);
    await api.put(path).set('Authorization', admin).send({ vendor: 'unknown', settings: {} }).expect(400);
    await api.put(path).set('Authorization', admin).send({ ...body, settings: {} }).expect(400);
    const read = await api.get(path).set('Authorization', admin).expect(200);
    assert.equal(read.body.data.activeVendor, body.vendor);
    const stored = await Config.collection.findOne({ _id: 'active' });
    assert.ok(stored.encryptedSettings);
    assert.ok(!JSON.stringify(stored).includes(body.settings.apiKey));
    assert.ok(!read.text.includes(stored.encryptedSettings));
    assert.ok(!read.text.includes(body.settings.apiKey));

    const idfy = { vendor: 'idfy', settings: { accountId: 'fixture-account', apiKey: 'fixture-api-key' } };
    const providers = read.body.data.vendors;
    assert.deepEqual(providers.find(item => item.id === 'idfy').fields.map(field => field.key), ['accountId', 'apiKey']);
    await api.put(path).set('Authorization', admin).send(idfy).expect(204);
    const selected = await api.get(path).set('Authorization', admin).expect(200);
    assert.equal(selected.body.data.activeVendor, 'idfy');
    for (const secret of Object.values(idfy.settings)) assert.ok(!selected.text.includes(secret));
    await api.put(path).set('Authorization', admin).send(body).expect(204);

    const baseRecord = {
        dealerCode: 'TEST', chasisNumber: 'TEST-CHASSIS', customerName: 'Example Buyer',
        status: 'Under 1st Lot Review', processing_pile: 'automatic', claim_verification: 'completed'
    };
    const record = await SalesRecord.create({
        ...baseRecord,
        extracted_data: {
            pan_col: { pan_provided: true, pan_number: 'TEST-PAN', name_on_pan: 'Example Buyer', dob_pan: '05/04/2000' },
            dan: { vin_number_dan: 'TEST-CHASSIS' }, tax_invoice: { chassis_number_tax_invoice: 'TEST-CHASSIS' }
        }
    });
    const incomplete = await SalesRecord.create({
        ...baseRecord, chasisNumber: 'TEST-INCOMPLETE',
        extracted_data: { pan_col: record.extracted_data.pan_col }
    });
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }));
    if (VERIFICATION_THRESHOLD > 1) {
        await checkThresholdAndTrigger();
        assert.equal(fetchMock.mock.callCount(), 0);
    }

    // Fill the batch with grouped extraction results. The incomplete record
    // must never be picked up by a second query for all pending records.
    const grouped = [];
    for (let i = 1; i < VERIFICATION_THRESHOLD; i++) {
        const vin = 'TEST-VIN-' + i;
        grouped.push(await SalesRecord.create({
            ...baseRecord, chasisNumber: vin,
            extracted_data: {
                kyc_documents: { pan: { number: 'GROUPED-' + i, customer_name_extracted: 'Example Buyer', dob: '2000-04-05' } },
                vehicle_documents: { dan: { vin_extracted: vin }, tax_invoice: { vin_extracted: vin } }
            }
        }));
    }
    await checkThresholdAndTrigger();
    assert.equal(fetchMock.mock.callCount(), VERIFICATION_THRESHOLD);
    assert.equal((await SalesRecord.findById(record._id)).verification_status, 'pending');
    const requests = [];
    fetchMock.mock.mockImplementation(async (_url, options) => {
        requests.push(options);
        return Response.json({
            configuration: { api_config: { api_doc_type: 'ind_pan', api_status: 'success' } },
            status: { got_source_response: true, status_matching: 'success' }
        });
    });
    await checkThresholdAndTrigger();
    assert.equal(requests.length, VERIFICATION_THRESHOLD);
    for (const options of requests) {
        assert.equal(options.headers.tokenKey, body.settings.apiKey);
        assert.equal(JSON.parse(options.body).manual_input.dob, '05-04-2000');
    }
    for (const item of [record, ...grouped]) {
        const verified = await SalesRecord.findById(item._id);
        assert.equal(verified.verification_status, 'completed');
        assert.equal(verified.customer_verification, 'valid');
        assert.equal(verified.verification_result.claim_eligibility, true);
    }
    const untouched = await SalesRecord.findById(incomplete._id);
    assert.equal(untouched.verification_status, 'pending');
    assert.equal(untouched.status, 'Under 1st Lot Review');
});
