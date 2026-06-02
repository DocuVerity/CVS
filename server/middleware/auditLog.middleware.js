/**
 * auditLog — Express middleware that records mutating admin actions.
 *
 * Usage:
 *   router.put('/aws', checkRole('admin'), auditLog({ resourceType: 'engine.aws' }), updateAwsCredentials);
 *
 * It captures the actor (from req.user), the request body (with redactions),
 * and the response status. Sensitive fields (`password`, `accessKeyId`, etc.)
 * are redacted before persistence.
 */

const AuditLog = require('../models/AuditLog');

const REDACT_KEYS = new Set([
    'password',
    'accessKeyId',
    'secretAccessKey',
    'token',
    'refreshToken',
    'webhookSecret',
    'platformMasterKey'
]);

function redact(obj) {
    if (obj == null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(redact);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (REDACT_KEYS.has(k)) out[k] = '[redacted]';
        else if (typeof v === 'object') out[k] = redact(v);
        else out[k] = v;
    }
    return out;
}

const auditLog = ({ resourceType, action } = {}) => {
    return (req, res, next) => {
        const start = Date.now();
        const originalEnd = res.end.bind(res);
        const originalJson = res.json.bind(res);
        let payload = null;

        res.json = (body) => { payload = body; return originalJson(body); };

        res.end = function (...args) {
            const success = res.statusCode >= 200 && res.statusCode < 300;
            const entry = {
                actor: {
                    userId: req.user?._id || null,
                    username: req.user?.username || null,
                    role: req.user?.role || null,
                    ip: req.ip || req.headers['x-forwarded-for'] || null
                },
                action: action || `${req.method} ${req.baseUrl}${req.path}`,
                resourceType: resourceType || 'unknown',
                resourceId: req.params?.id || req.body?.id || null,
                method: req.method,
                path: req.originalUrl,
                requestBody: redact(req.body),
                statusCode: res.statusCode,
                success,
                errorMessage: success ? null : (payload?.message || null)
            };

            // Fire-and-forget: do not delay the response on audit-log writes.
            AuditLog.create(entry).catch((e) => {
                console.error('[audit] failed to persist log:', e.message);
            });

            return originalEnd(...args);
        };

        next();
    };
};

module.exports = { auditLog, redact };
