/**
 * String / address utilities for FamilyRelationResolver.
 *
 * Pure functions, zero deps. Indian KYC document conventions baked in:
 *   - honorifics (Mr/Mrs/Shri/Smt/Sri/Km/Dr) get stripped before name comparison
 *   - kinship markers (S/O, W/O, D/O, H/O, C/O) are explicit; we parse them
 *   - addresses contain a 6-digit PIN code we can use as a hard match
 */

const HONORIFICS_RE = /^(mr|mrs|ms|shri|smt|sri|km|dr)\.?\s+/i;

function normalizeName(s) {
    return String(s || '')
        .toLowerCase()
        .replace(HONORIFICS_RE, '')
        .replace(/[^a-z\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function nameTokens(s) {
    const t = normalizeName(s).split(' ').filter(Boolean);
    return new Set(t);
}

function tokenSetRatio(a, b) {
    const A = nameTokens(a);
    const B = nameTokens(b);
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const t of A) if (B.has(t)) inter++;
    const union = A.size + B.size - inter;
    return union === 0 ? 0 : inter / union;
}

function surnameMatch(a, b) {
    const ta = normalizeName(a).split(' ').filter(Boolean);
    const tb = normalizeName(b).split(' ').filter(Boolean);
    if (!ta.length || !tb.length) return false;
    return ta[ta.length - 1] === tb[tb.length - 1];
}

const KINSHIP_RE = /\b([SWDHC])\s*[\/\\]\s*O[\s.:,\-]+([A-Za-z][A-Za-z.\s]+?)(?:[\n,;]|$)/i;

function parseKinshipMarker(s) {
    const m = KINSHIP_RE.exec(String(s || ''));
    if (!m) return null;
    return {
        marker: m[1].toUpperCase(),
        referent: m[2].replace(/\s+/g, ' ').trim()
    };
}

const MARKER_RELATION = {
    W: 'spouse',
    H: 'spouse',
    S: 'parent',
    D: 'parent',
    C: 'household_member'
};

function normalizeAddress(s) {
    const str = String(s || '').toLowerCase();
    const pinMatch = /\b(\d{6})\b/.exec(str);
    const pin = pinMatch ? pinMatch[1] : null;
    const tokens = new Set(
        str
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t && t.length > 2 && !/^\d{6}$/.test(t))
    );
    return { pin, tokens };
}

function addressMatch(a, b) {
    const A = normalizeAddress(a);
    const B = normalizeAddress(b);
    if (!A.pin || !B.pin) return false;
    if (A.pin !== B.pin) return false;
    if (!A.tokens.size || !B.tokens.size) return true;
    let inter = 0;
    for (const t of A.tokens) if (B.tokens.has(t)) inter++;
    const union = A.tokens.size + B.tokens.size - inter;
    const j = union === 0 ? 0 : inter / union;
    return j >= 0.6;
}

function parseDob(s) {
    if (!s) return null;
    const str = String(s).trim();
    const dmy = /^(\d{2})[-\/](\d{2})[-\/](\d{4})$/.exec(str);
    if (dmy) return new Date(`${dmy[3]}-${dmy[2]}-${dmy[1]}`);
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
}

function yearsBetween(a, b) {
    const da = parseDob(a);
    const db = parseDob(b);
    if (!da || !db) return null;
    return Math.abs((da.getTime() - db.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
}

module.exports = {
    normalizeName,
    nameTokens,
    tokenSetRatio,
    surnameMatch,
    parseKinshipMarker,
    MARKER_RELATION,
    normalizeAddress,
    addressMatch,
    parseDob,
    yearsBetween
};
