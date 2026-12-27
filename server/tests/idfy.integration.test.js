// All vendor responses are synthetic. MONGOMS_SYSTEM_BINARY can select a local mongod.
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Task = require('../models/IdfyTask');
const Sales = require('../models/SalesRecord');
const { createVerificationService } = require('../services/verificationService');
const { runVerification } = require('../controllers/verificationController');
const { resumeIdfy } = require('../services/verification/resumeIdfy');

const settings = { accountId: 'fixture-account', apiKey: 'fixture-key' };
const person = { idNumber: 'TEST-123', name: 'Example Buyer', dob: '2000-04-05' };
const panResult = { status: 'id_found', pan_status: 'Existing and Valid. PAN is Operative.', name_match: true, dob_match: true };

function vendor(t, type, data, source) {
    let posts = 0;
    let gets = 0;
    let row;
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
        assert.equal(opts.headers['account-id'], settings.accountId);
        assert.equal(opts.headers['api-key'], settings.apiKey);
        if (opts.method === 'POST') {
            assert.equal(url, 'https://eve.idfy.com/v3/tasks/async/verify_with_source/' + type);
            const body = JSON.parse(opts.body);
            assert.deepEqual(body.data, data);
            posts++;
            row = { type, task_id: body.task_id, request_id: randomUUID(), status: 'completed',
                action: 'verify_with_source', result: { source_output: source } };
            return Response.json({ request_id: row.request_id });
        }
        gets++;
        assert.equal(url, 'https://eve.idfy.com/v3/tasks?request_id=' + row.request_id);
        return Response.json([row]);
    });
    return { posts: () => posts, gets: () => gets, row: () => row };
}

describe('IDfy verification with disposable MongoDB', () => {
    let db;
    let service;
    before(async () => {
        db = await MongoMemoryServer.create({ instance: { storageEngine: 'wiredTiger' } });
        await mongoose.connect(db.getUri());
        process.env.PLATFORM_MASTER_KEY = randomBytes(32).toString('hex');
    });
    beforeEach(async () => {
        await Task.deleteMany({});
        await Sales.deleteMany({});
        service = createVerificationService();
        await service.configure('idfy', settings);
    });
    after(async () => { await mongoose.disconnect(); await db?.stop(); });

    for (const [check, type, input, data, source] of [
        ['pan', 'ind_pan', person, { id_number: person.idNumber, full_name: person.name, dob: person.dob }, panResult],
        ['dl', 'ind_driving_license', person, { id_number: person.idNumber, date_of_birth: person.dob },
            { status: 'id_found', id_number: person.idNumber, name: person.name, dob: person.dob }],
        ['voter', 'ind_voter_id', person, { id_number: person.idNumber, name_on_card: person.name },
            { status: 'id_found', id_number: person.idNumber, name_on_card: person.name }],
        ['passport', 'ind_passport', person, { passport_file_number: person.idNumber, date_of_birth: person.dob },
            { status: 'id_found', file_number: person.idNumber, name: 'Example', surname: 'Buyer', date_of_birth: person.dob }],
        ['gst', 'ind_gst_certificate', person, { gstin: person.idNumber },
            { gstin: person.idNumber, gstin_status: 'Active', legal_name: person.name }],
        ['udyam', 'udyam_aadhaar', { idNumber: 'UDYAM-MH-01-1234567', name: 'Example Firm' },
            { uam_number: 'UDYAM-MH-01-1234567' }, { status: '', general_details: { enterprise_name: 'Example Firm' } }]
    ]) {
        it(check + ' submits once, resumes with a fresh service and reuses the decision', async t => {
            const api = vendor(t, type, data, source);
            const ctx = { recordId: new mongoose.Types.ObjectId() };
            assert.equal((await service.verify(check, input, ctx)).outcome, 'pending');
            assert.equal((await createVerificationService().verify(check, input, ctx)).outcome, 'matched');
            assert.equal((await service.verify(check, input, ctx)).outcome, 'matched');
            assert.equal(api.posts(), 1);
            assert.equal(api.gets(), 1);
            const stored = JSON.stringify(await Task.findOne().lean());
            for (const sensitive of [settings.accountId, settings.apiKey, input.idNumber, input.name]) {
                assert.ok(!stored.includes(sensitive));
            }
        });
    }

    it('distinguishes pending, foreign, mismatching and incomplete responses', async t => {
        const api = vendor(t, 'ind_pan', { id_number: person.idNumber, full_name: person.name, dob: person.dob }, panResult);
        const ctx = { recordId: new mongoose.Types.ObjectId() };
        const check = async () => (await service.verify('pan', person, ctx)).outcome;
        assert.equal(await check(), 'pending');
        const row = api.row();
        row.status = 'in_progress';
        assert.equal(await check(), 'pending');
        row.status = 'completed';
        row.type = 'ind_voter_id';
        assert.equal(await check(), 'unavailable');
        row.type = 'ind_pan';
        row.result.source_output = { ...panResult, dob_match: false };
        assert.equal(await check(), 'mismatch');
        const other = { recordId: new mongoose.Types.ObjectId() };
        await service.verify('pan', person, other);
        delete api.row().result.source_output;
        assert.equal((await service.verify('pan', person, other)).outcome, 'unavailable');
    });

    it('keeps a submission timeout from creating another task on a concurrent or later retry', async t => {
        const net = t.mock.method(globalThis, 'fetch', async () => { throw new Error('timeout'); });
        const ctx = { recordId: new mongoose.Types.ObjectId() };
        const check = () => service.verify('pan', person, ctx);
        await Promise.all([check(), check()]);
        assert.equal((await check()).outcome, 'unavailable');
        assert.equal(net.mock.callCount(), 1);
        assert.equal(await Task.countDocuments(), 1);
        assert.equal((await service.verify('aadhaar', person, ctx)).outcome, 'unsupported');
        assert.equal((await service.verify('udyam', person, ctx)).outcome, 'missing_input');
        assert.equal(net.mock.callCount(), 1);
    });

    it('resumes a pending Sales record below the threshold only for its configured account', async t => {
        const api = vendor(t, 'ind_pan', { id_number: person.idNumber, full_name: person.name, dob: person.dob }, panResult);
        const record = await Sales.create({
            dealerCode: 'TEST', chasisNumber: 'TEST-VIN', customerName: person.name,
            processing_pile: 'automatic', verification_status: 'pending', claim_verification: 'completed',
            extracted_data: {
                kyc_documents: { pan: { number: person.idNumber, name: person.name, dob: person.dob } },
                vehicle_documents: { dan: { vin_extracted: 'TEST-VIN' }, tax_invoice: { vin_extracted: 'TEST-VIN' } }
            }
        });
        await runVerification({ records: [record] });
        assert.equal(api.posts(), 1);
        await Task.updateMany({}, { nextPollAt: new Date(0) });
        await service.configure('springscan', { apiKey: 'other' });
        await resumeIdfy();
        await service.configure('idfy', { ...settings, accountId: 'different' });
        await resumeIdfy();
        assert.equal(api.gets(), 0);
        assert.equal((await Sales.findById(record._id)).verification_status, 'pending');
        await service.configure('idfy', settings);
        await resumeIdfy();
        assert.equal((await Sales.findById(record._id)).customer_verification, 'valid');
        assert.equal((await Sales.findById(record._id)).verification_status, 'completed');
        assert.equal(api.posts(), 1);
        assert.equal(api.gets(), 1);
    });
});
