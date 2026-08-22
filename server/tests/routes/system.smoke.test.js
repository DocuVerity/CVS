/**
 * /api/system smoke tests — bootstrap endpoints are the most dangerous
 * surface in the app because they write to `server/.env` and can hot-swap
 * the Mongo connection. Kenway audit #50 flagged them as unauth-writable.
 *
 * These tests assert:
 *   1. Once SetupState.complete = true, unauth callers cannot re-run bootstrap.
 *   2. Even with bootstrap open, mongoUri values containing shell/env-file
 *      metacharacters (newlines, '=') are rejected before .env is touched.
 */

require('../helpers/setup');

const request = require('supertest');
const { connectDB, disconnectDB } = require('../helpers/db');
const { seedSetupComplete, setSetupOpen } = require('../helpers/seed');
const { buildApp } = require('../helpers/testApp');

let app;

beforeAll(async () => {
    await connectDB();
    await seedSetupComplete();
    app = buildApp();
});

afterAll(async () => {
    await disconnectDB();
});

describe('POST /api/system/connect — bootstrap disabled after setup complete', () => {
    beforeEach(async () => {
        await seedSetupComplete(); // ensure complete=true for these cases
    });

    it('rejects unauthenticated re-bootstrap with 401 or 403', async () => {
        const res = await request(app)
            .post('/api/system/connect')
            .send({ mongoUri: 'mongodb://localhost:27017/does-not-matter' });

        // Hardened outcomes:
        //   401 — Matt adds a bootstrap-token check that returns 401 without token
        //   403 — SetupState.complete gate already returns 403 today
        expect([401, 403]).toContain(res.status);
        expect(res.body.success).toBe(false);
    });
});

describe('POST /api/system/auto-provision/mongo — bootstrap disabled', () => {
    beforeEach(async () => {
        await seedSetupComplete();
    });

    it('rejects unauthenticated auto-provision with 401 or 403', async () => {
        const res = await request(app)
            .post('/api/system/auto-provision/mongo')
            .send({});

        expect([401, 403]).toContain(res.status);
        expect(res.body.success).toBe(false);
    });
});

describe('POST /api/system/connect — input sanitization', () => {
    // Toggle bootstrap to OPEN for this block so we exercise the mongoUri
    // parsing path (past the setup-complete gate).
    beforeEach(async () => {
        await setSetupOpen();
    });
    afterEach(async () => {
        await seedSetupComplete();
    });

    it('rejects mongoUri containing a newline (env-file injection) with 400', async () => {
        // The literal string "\n" in the value — represented in JSON as an
        // actual newline character — is the exact injection vector: if
        // written into server/.env unfiltered, the next line would define
        // JWT_SECRET=owned and be picked up on the next dotenv load.
        const res = await request(app)
            .post('/api/system/connect')
            .send({ mongoUri: 'mongodb://safe\nJWT_SECRET=owned' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    }, 15000);

    it('rejects mongoUri containing a carriage return with 400', async () => {
        const res = await request(app)
            .post('/api/system/connect')
            .send({ mongoUri: 'mongodb://safe\rJWT_SECRET=owned' });

        expect(res.status).toBe(400);
    }, 15000);

    it('rejects mongoUri containing an unescaped equals in value portion with 400', async () => {
        // Same class as the newline test — anything that would let the value
        // break out of its `KEY=VALUE` line in .env has to be rejected.
        const res = await request(app)
            .post('/api/system/connect')
            .send({ mongoUri: 'not-a-mongo-uri=owned' });

        expect(res.status).toBe(400);
    }, 15000);
});
