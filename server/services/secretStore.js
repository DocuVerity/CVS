/**
 * Secret store — AES-256-GCM encryption rooted in PLATFORM_MASTER_KEY env var.
 *
 * Design constraints (from plan):
 *   - PLATFORM_MASTER_KEY lives ONLY in env, never in DB.
 *   - Never derived from a passphrase the admin re-types — must survive unattended restarts.
 *   - Each ciphertext is self-describing: 12-byte IV + 16-byte auth tag + ciphertext, base64-encoded.
 */

const crypto = require('crypto');

const ALG = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

const getKey = () => {
    const raw = process.env.PLATFORM_MASTER_KEY;
    if (!raw) {
        throw new Error(
            'PLATFORM_MASTER_KEY is not set. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
        );
    }
    if (raw.length !== 64) {
        throw new Error('PLATFORM_MASTER_KEY must be 64 hex chars (32 bytes).');
    }
    return Buffer.from(raw, 'hex');
};

const encrypt = (plaintext) => {
    if (plaintext == null || plaintext === '') return null;
    const key = getKey();
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv(ALG, key, iv);
    const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ct]).toString('base64');
};

const decrypt = (ciphertextB64) => {
    if (!ciphertextB64) return null;
    const key = getKey();
    const buf = Buffer.from(ciphertextB64, 'base64');
    if (buf.length < IV_BYTES + TAG_BYTES) {
        throw new Error('Ciphertext is too short to be valid.');
    }
    const iv = buf.subarray(0, IV_BYTES);
    const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ct = buf.subarray(IV_BYTES + TAG_BYTES);
    const decipher = crypto.createDecipheriv(ALG, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
};

const isMasterKeyConfigured = () => {
    try { getKey(); return true; } catch { return false; }
};

module.exports = { encrypt, decrypt, isMasterKeyConfigured };
