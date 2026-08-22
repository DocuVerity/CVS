/**
 * Test env bootstrap — MUST be required FIRST at the top of every smoke test
 * file, before any source module is loaded.
 *
 * The reason: `server/config/env.js` runs a Zod validation at require-time and
 * `process.exit(1)`s if JWT_SECRET / JWT_REFRESH_SECRET are missing. Several
 * controllers require env.js transitively, so we must plant the secrets on
 * process.env before those requires resolve.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-32-chars-minimum-length-xxxxx';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-32-chars-min-length-yyyy';
process.env.JWT_ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES || '15m';
process.env.JWT_REFRESH_EXPIRES = process.env.JWT_REFRESH_EXPIRES || '7d';
// CLIENT_URL is required by env.js's default; leave it explicit for stability.
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

module.exports = {};
