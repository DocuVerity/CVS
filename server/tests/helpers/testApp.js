/**
 * Test-only Express app builder.
 *
 * Constructs a stripped-down app that mounts the same route files the
 * production server does, minus the noisy startup side effects (redis pub/sub,
 * socket.io bind, cron jobs, mongoose.connect side-effects, morgan logging).
 *
 * Kept in a helper so every smoke test file gets an identically-wired app.
 * Also exposes a helper for the upload smoke tests which need a bare route
 * mounting `createUpload({ useDisk: true })` for path-sanitization checks.
 */

require('./setup'); // plant env before any downstream require

const express = require('express');
const cookieParser = require('cookie-parser');

function buildApp({ routes = [] } = {}) {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    app.use(cookieParser());

    const defaultRoutes = [
        ['/api/system', '../../routes/system.routes'],
        ['/api/auth', '../../routes/auth.routes'],
        ['/api/document-guidelines', '../../routes/documentGuidelines.routes'],
        ['/api/verification-rollups', '../../routes/verificationRollups.routes']
    ];

    for (const [mount, modulePath] of (routes.length ? routes : defaultRoutes)) {
        app.use(mount, require(modulePath));
    }

    // Multer-aware error handler.
    //
    // Matt: the hardened production build must wire something equivalent to
    // this — either inside `middleware/upload.js` (wrap the multer instance)
    // or as a global handler in `server.js`. Without it, LIMIT_FILE_SIZE
    // surfaces as a generic 500 in prod. Tests here assert 413.
    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (err && err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ success: false, message: 'File too large' });
        }
        if (err && err.code && String(err.code).startsWith('LIMIT_')) {
            return res.status(400).json({ success: false, message: err.message });
        }
        if (err) {
            return res.status(err.status || 500).json({
                success: false,
                message: err.message || 'Server error'
            });
        }
        next();
    });

    return app;
}

function buildUploadOnlyApp() {
    // Mounts the actual `createUpload({ useDisk: true })` middleware behind a
    // bare route so upload smoke tests exercise the shared multer config
    // (limits + filename callback) without touching production routes.
    const { createUpload } = require('../../middleware/upload');
    const upload = createUpload({ useDisk: true });

    const app = express();
    app.post('/upload', upload.single('file'), (req, res) => {
        if (!req.file) return res.status(400).json({ success: false, message: 'no file' });
        res.json({
            success: true,
            path: req.file.path,
            originalname: req.file.originalname,
            size: req.file.size
        });
    });

    // Same error translator as buildApp — see comment above.
    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (err && err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ success: false, message: 'File too large' });
        }
        if (err) return res.status(err.status || 500).json({ success: false, message: err.message });
        next();
    });

    return app;
}

module.exports = { buildApp, buildUploadOnlyApp };
