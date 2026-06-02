/**
 * Migrate rules from a bulletin-format JSON dump (the bedrock_services
 * march_26_rules.json shape) into the new Rule collection.
 *
 * Usage:
 *   node scripts/migrateRulesFromBulletinJson.js path/to/march_26_rules.seed.json [--replace]
 *
 * The source file is an export of the Bulletin collection where each Bulletin
 * holds `files[].rulesContent` as a JSON-encoded string of rule objects with
 * the shape:
 *   { rule_id, source_document, generated_on, effective_from, effective_to,
 *     priority, model, variant_type, offer_type, vy, my,
 *     conditions: [{field, operator, value}],
 *     then: { dan_support, corporate, loyalty, exchange, logic, dealer_share, description } }
 *
 * Translation:
 *   - model       -> scope.model         (single-element list)
 *   - vy          -> scope.vehicleYear   (single-element list)
 *   - my          -> scope.modelYear     (single-element list)
 *   - operator    -> op                  (==/!=/>=/<=/in/regex -> eq/neq/gte/lte/in/regex)
 *   - then.dan_support -> outcome.amounts.retail
 *   - then.{corporate,loyalty,exchange} -> outcome.amounts.{corporate,loyalty,exchange}
 *   - then.logic -> outcome.logic
 *   - decision is set to 'approve' since matching the conditions = payout earned.
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Rule = require('../models/Rule');

const OPERATOR_MAP = {
    '==': 'eq',
    '=': 'eq',
    '!=': 'neq',
    '>=': 'gte',
    '<=': 'lte',
    '>': 'gt',
    '<': 'lt',
    'in': 'in',
    'nin': 'nin',
    'not in': 'nin',
    'regex': 'regex'
};

const filePath = process.argv[2];
const replace = process.argv.includes('--replace');

if (!filePath) {
    console.error('Usage: node migrateRulesFromBulletinJson.js <path> [--replace]');
    process.exit(1);
}

function translateRule(raw) {
    const conditions = (raw.conditions || []).map((c) => ({
        field: c.field,
        op: OPERATOR_MAP[c.operator] || c.operator || 'eq',
        value: c.value
    }));

    const then = raw.then || {};
    const amounts = {};
    if (then.dan_support !== undefined) amounts.retail = Number(then.dan_support) || 0;
    if (then.corporate !== undefined) amounts.corporate = Number(then.corporate) || 0;
    if (then.loyalty !== undefined) amounts.loyalty = Number(then.loyalty) || 0;
    if (then.exchange !== undefined) amounts.exchange = Number(then.exchange) || 0;

    const scope = {};
    if (raw.model) scope.model = [String(raw.model)];
    if (raw.vy) scope.vehicleYear = [String(raw.vy)];
    if (raw.my) scope.modelYear = [String(raw.my)];

    const logic = then.logic && typeof then.logic === 'object' ? then.logic : undefined;

    return {
        name: raw.offer_type || raw.rule_id || 'Imported rule',
        ruleId: raw.rule_id || null,
        pipeline: 'claims',
        enabled: true,
        priority: typeof raw.priority === 'number' ? raw.priority : 100,
        scope,
        conditions,
        outcome: {
            decision: 'approve',
            reasonCode: 'RULE_MATCHED',
            message: then.description || null,
            amounts: Object.keys(amounts).length ? amounts : undefined,
            approvedAmountSource: 'min_doc_claim_rule',
            logic
        },
        effectiveFrom: raw.effective_from || null,
        effectiveTo: raw.effective_to || null,
        sourceDocument: raw.source_document || null,
        generatedOn: raw.generated_on || null
    };
}

function extractRawRules(json) {
    // Two shapes supported:
    //   1. Array of rule objects directly.
    //   2. Bulletin documents with files[].rulesContent (stringified JSON array).
    if (Array.isArray(json)) {
        return json;
    }
    const bulletins = Array.isArray(json) ? json : (Array.isArray(json.bulletins) ? json.bulletins : [json]);
    const out = [];
    for (const b of bulletins) {
        for (const f of (b.files || [])) {
            if (!f.rulesContent) continue;
            try {
                const arr = JSON.parse(f.rulesContent);
                if (Array.isArray(arr)) out.push(...arr);
            } catch (e) {
                console.warn(`[migrate] Skipping unparseable rulesContent in ${f.filename || 'unknown'}: ${e.message}`);
            }
        }
    }
    return out;
}

(async () => {
    const abs = path.resolve(filePath);
    if (!fs.existsSync(abs)) {
        console.error(`File not found: ${abs}`);
        process.exit(1);
    }
    const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const rawRules = extractRawRules(raw);
    console.log(`Found ${rawRules.length} raw rules in ${path.basename(abs)}`);

    const translated = rawRules.map(translateRule);

    if (!process.env.MONGO_URI) {
        console.error('MONGO_URI not set. Set it before running this script.');
        process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_URI);

    if (replace) {
        const { deletedCount } = await Rule.deleteMany({});
        console.log(`Replaced — deleted ${deletedCount} existing rules.`);
    }

    const inserted = await Rule.insertMany(translated, { ordered: false });
    console.log(`Inserted ${inserted.length} rules.`);
    await mongoose.disconnect();
    process.exit(0);
})().catch((e) => {
    console.error('Migration failed:', e);
    process.exit(1);
});
