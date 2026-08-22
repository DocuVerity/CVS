/**
 * Rule evaluator — pure function.
 *
 *   evaluate({ extractedFields, lotType, jobResult }, taxonomy, rules)
 *     -> { decision, reasons[], outcome, matchedRule }
 *
 * Behavior:
 *   - Filter to enabled rules whose pipeline matches the job's pipeline.
 *   - Sort by priority ascending (lower first).
 *   - Skip rules where scope is set and the record's value is not in the scope list.
 *   - Skip rules whose conditions don't all match (AND-joined).
 *   - First match wins; outcome is returned.
 *   - If no rule matches, fall back to taxonomy.lotActionMap[lotType] for the default decision.
 *
 * The function is pure: no DB, no side effects. The caller is responsible for
 * loading rules + taxonomy and persisting whatever it wants from the result.
 */

const RE2 = require('re2');

const COMPARATORS = {
    eq: (a, b) => a === b,
    neq: (a, b) => a !== b,
    in: (a, b) => Array.isArray(b) && b.includes(a),
    nin: (a, b) => Array.isArray(b) && !b.includes(a),
    gte: (a, b) => num(a) >= num(b),
    lte: (a, b) => num(a) <= num(b),
    gt: (a, b) => num(a) > num(b),
    lt: (a, b) => num(a) < num(b),
    regex: (a, b) => {
        try {
            return new RE2(b).test(String(a ?? ''));
        } catch (err) {
            console.error(`[ruleEvaluator] Invalid RE2 pattern: ${b} — ${err.message}`);
            return false;
        }
    },
    exists: (a) => a !== undefined && a !== null && a !== '',
    between: (a, b) => Array.isArray(b) && b.length === 2 && num(a) >= num(b[0]) && num(a) <= num(b[1]),
    // family_linked: passes when the resolver-derived relationship is in the allow-list.
    // Use on field 'relationship', value e.g. ['self', 'spouse'].
    family_linked: (a, b) => Array.isArray(b) && b.includes(String(a ?? 'unknown'))
};

function num(v) {
    if (v == null || v === '') return NaN;
    const n = Number(v);
    return Number.isNaN(n) ? NaN : n;
}

function scopeMatches(scope, record) {
    if (!scope) return true;
    const checks = [
        ['model', record.model],
        ['modelYear', record.modelYear],
        ['vehicleYear', record.vehicleYear],
        ['channel', record.channel],
        ['segment', record.segment]
    ];
    for (const [key, recordVal] of checks) {
        const allowed = scope[key];
        if (allowed && allowed.length > 0) {
            if (recordVal == null) return false;
            const norm = (s) => String(s).toUpperCase().replace(/\s+/g, '');
            if (!allowed.map(norm).includes(norm(recordVal))) return false;
        }
    }
    return true;
}

function conditionMatches(cond, fields) {
    const cmp = COMPARATORS[cond.op];
    if (!cmp) return false;
    const left = fields[cond.field];
    return cmp(left, cond.value);
}

function effectiveDateMatches(rule, dateStr) {
    if (!dateStr) return true;
    const recordDate = new Date(dateStr);
    if (Number.isNaN(recordDate.getTime())) return true; // skip the check rather than reject
    const parse = (s) => {
        if (!s) return null;
        // accept dd-mm-yyyy or ISO
        const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
        if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}`);
        const d = new Date(s);
        return Number.isNaN(d.getTime()) ? null : d;
    };
    const from = parse(rule.effectiveFrom);
    const to = parse(rule.effectiveTo);
    if (from && recordDate < from) return false;
    if (to && recordDate > to) return false;
    return true;
}

function evaluate(input, taxonomy, rules) {
    const reasons = [];
    const fields = (input && input.extractedFields) || {};
    const record = (input && input.record) || {};
    const lotType = (input && input.lotType) || 'first';
    const pipeline = (input && input.pipeline) || 'claims';

    const candidates = (rules || [])
        .filter((r) => r.enabled !== false)
        .filter((r) => (r.pipeline || 'claims') === pipeline)
        .filter((r) => effectiveDateMatches(r, record.deliveryDate || record.deliveryToCustomer))
        .filter((r) => scopeMatches(r.scope, record))
        .filter((r) => (r.conditions || []).every((c) => conditionMatches(c, fields)))
        .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

    if (candidates.length === 0) {
        const lotMap = taxonomy?.lotActionMap || {};
        const fallback = (lotMap.get ? lotMap.get(lotType) : lotMap[lotType]) || 'manual_review';
        reasons.push(`no rule matched; lot=${lotType} fallback=${fallback}`);
        return {
            decision: fallback,
            reasons,
            outcome: { decision: fallback, reasonCode: 'NO_MATCH', message: 'No rule matched.' },
            matchedRule: null
        };
    }

    const winner = candidates[0];
    reasons.push(`matched rule "${winner.name}" (priority ${winner.priority ?? 100})`);

    const outcome = winner.outcome || { decision: 'manual_review' };
    return {
        decision: outcome.decision,
        reasons,
        outcome,
        matchedRule: { _id: winner._id, name: winner.name, ruleId: winner.ruleId, priority: winner.priority }
    };
}

module.exports = { evaluate, COMPARATORS };
