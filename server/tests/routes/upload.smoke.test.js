/**
 * Multer / upload smoke tests.
 *
 * We test against the shared `createUpload()` factory in
 * `server/middleware/upload.js` because every upload route in the codebase
 * uses it. Rather than wiring auth + record-id + retail-master gates just to
 * poke multer, we mount an ad-hoc `/upload` endpoint that behaves exactly like
 * the production upload routes at the multer layer.
 *
 * What this verifies:
 *   - The 50MB fileSize limit fires and surfaces as HTTP 413.
 *   - `originalname` values containing traversal segments cannot cause the
 *     written path to escape os.tmpdir().
 *
 * Note on the 413 test — it depends on the test app's error translator
 * converting Multer's `LIMIT_FILE_SIZE` error into a 413 response. See
 * helpers/testApp.js. Matt's hardened production build must mirror that
 * translator (either inside createUpload() or as a global handler in
 * server.js) or the same error surfaces as a bare 500 in prod.
 */

require('../helpers/setup');

const os = require('os');
const path = require('path');
const fs = require('fs');
const request = require('supertest');

const { buildUploadOnlyApp } = require('../helpers/testApp');

let app;

beforeAll(() => {
    app = buildUploadOnlyApp();
});

describe('multer fileSize limit', () => {
    it('rejects a >50MB multipart upload with 413', async () => {
        // 50 MiB + 1 byte — just over the limit configured in
        // middleware/upload.js (`fileSize: 50 * 1024 * 1024`).
        const oversized = Buffer.alloc(50 * 1024 * 1024 + 1);

        const res = await request(app)
            .post('/upload')
            .attach('file', oversized, 'big.bin');

        expect(res.status).toBe(413);
        expect(res.body.success).toBe(false);
    }, 120000); // give the 50MB stream some breathing room on slow disks
});

describe('multer filename traversal', () => {
    it('keeps the stored file inside os.tmpdir() even when originalname has ../ segments', async () => {
        const evilName = '../../etc/passwd';
        const payload = Buffer.from('irrelevant-contents');

        const res = await request(app)
            .post('/upload')
            .attach('file', payload, evilName);

        // Two acceptable hardened outcomes:
        //   (a) 200 with a sanitized path that lives inside os.tmpdir()
        //   (b) 4xx — filename validation rejects the upload outright
        //
        // The failure we're guarding against: 200 with a path that resolves
        // outside os.tmpdir() (or a 500 caused by EACCES when the sanitized
        // path pointed at a system-owned location).
        if (res.status === 200) {
            expect(res.body.path).toBeTruthy();
            const abs = path.resolve(res.body.path);
            const tmpRoot = path.resolve(os.tmpdir());

            // Windows is case-insensitive on the tmp root; normalize.
            const absNorm = process.platform === 'win32' ? abs.toLowerCase() : abs;
            const tmpNorm = process.platform === 'win32' ? tmpRoot.toLowerCase() : tmpRoot;

            expect(absNorm.startsWith(tmpNorm + path.sep)).toBe(true);

            // Belt-and-braces: the stored file's basename must not literally
            // be "passwd" or contain traversal segments.
            const base = path.basename(abs);
            expect(base).not.toBe('passwd');
            expect(base.includes('..')).toBe(false);

            // Cleanup so we don't leave artifacts under tmp.
            try { fs.unlinkSync(abs); } catch (_) { /* ignore */ }
        } else {
            expect([400, 422]).toContain(res.status);
        }
    });

    it('preserves a normal originalname untouched (regression guard)', async () => {
        // Sanity check — the sanitizer must not mangle innocuous filenames.
        const payload = Buffer.from('hello');
        const res = await request(app)
            .post('/upload')
            .attach('file', payload, 'invoice-2026-08.pdf');

        expect(res.status).toBe(200);
        expect(res.body.path).toBeTruthy();
        const abs = path.resolve(res.body.path);
        const tmpRoot = path.resolve(os.tmpdir());
        const absNorm = process.platform === 'win32' ? abs.toLowerCase() : abs;
        const tmpNorm = process.platform === 'win32' ? tmpRoot.toLowerCase() : tmpRoot;
        expect(absNorm.startsWith(tmpNorm + path.sep)).toBe(true);
        // The .pdf suffix should survive sanitization.
        expect(path.basename(abs).endsWith('.pdf')).toBe(true);
        try { fs.unlinkSync(abs); } catch (_) { /* ignore */ }
    });
});

/* ─── SUITE INSTALL NOTES ────────────────────────────────────────────────────
 *
 * These smoke tests need TWO devDependencies that are not currently in
 * server/package.json — Asmit needs to run:
 *
 *   cd server
 *   npm install --save-dev supertest@^7 mongodb-memory-server@^10 jest@^29
 *
 * And add a jest script to server/package.json:
 *
 *   "test:smoke": "jest tests/routes --runInBand --forceExit"
 *
 * `--runInBand` matters: mongodb-memory-server spins up a real mongod binary
 * per worker, and jest's default parallel workers will fight over ports and
 * the download cache on first run.
 *
 * ────────────────────────────────────────────────────────────────────────── */
