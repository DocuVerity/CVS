// server/config/changeStream.config.js

/**
 * Collections allowed to emit realtime UI events.
 */
const ALLOWED_COLLECTIONS = new Set([
  'salesrecords',
  'rtorecords',
  'claimsrecords',
  'finalrecords',
  'payouts'
]);

module.exports = {
  ALLOWED_COLLECTIONS
};
