/**
 * AuditLog — append-only record of admin actions.
 *
 * Captured automatically by the auditLog middleware for any mutating
 * admin endpoint. Required for resale: a buyer's security review will
 * want this.
 */
const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema(
    {
        // Who
        actor: {
            userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            username: String,
            role: String,
            ip: String
        },
        // What
        action: { type: String, required: true, index: true },
        resourceType: { type: String, required: true, index: true },
        resourceId: { type: String, default: null },
        method: String,
        path: String,
        // Diff — store before/after when meaningful (engine config changes,
        // rule edits, fleet provision/decommission). For some actions only the
        // request body matters.
        before: { type: mongoose.Schema.Types.Mixed, default: null },
        after: { type: mongoose.Schema.Types.Mixed, default: null },
        requestBody: { type: mongoose.Schema.Types.Mixed, default: null },
        // Outcome
        statusCode: Number,
        success: Boolean,
        errorMessage: { type: String, default: null }
    },
    { timestamps: true, collection: 'audit_log' }
);

AuditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', AuditLogSchema);
