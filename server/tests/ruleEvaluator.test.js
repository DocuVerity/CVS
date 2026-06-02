/**
 * Rule evaluator parity tests.
 *
 * Plain Node assertion-based tests — no external test runner needed. Run with:
 *   npm test
 *
 * Phase 3 NON-NEGOTIABLE GATE: this file must pass before Phase 4 begins.
 * The five fixtures below cover the decision lattice the data-driven evaluator
 * has to honor:
 *
 *   1. No rule matches first-lot     -> hold (per default lotActionMap)
 *   2. No rule matches final-lot     -> reject (per default lotActionMap)
 *   3. Scope+condition match approve -> approve, amounts surface
 *   4. Disabled rule never matches   -> falls back to lotActionMap
 *   5. Priority order is respected   -> lower priority wins
 */

const assert = require('node:assert/strict');
const { evaluate } = require('../services/ruleEvaluator');

const taxonomy = {
    lotActionMap: new Map([['first', 'hold'], ['final', 'reject']])
};

const baseRule = (over = {}) => ({
    name: 'kushaq-vy26-promo',
    pipeline: 'claims',
    enabled: true,
    priority: 100,
    scope: { model: ['NEWKUSHAQ'], vehicleYear: ['VY26'] },
    conditions: [{ field: 'variant_name', op: 'eq', value: 'KUSHAQCLASSIC+1.0TSIAT' }],
    outcome: {
        decision: 'approve',
        reasonCode: 'RULE_MATCHED',
        amounts: { retail: 5000 },
        approvedAmountSource: 'min_doc_claim_rule'
    },
    ...over
});

let passed = 0;
let failed = 0;
function test(name, fn) {
    try {
        fn();
        passed++;
        console.log(`✓ ${name}`);
    } catch (e) {
        failed++;
        console.error(`✗ ${name}\n   ${e.message}`);
    }
}

// 1
test('no rule matches first-lot → hold', () => {
    const out = evaluate(
        { extractedFields: {}, record: { model: 'NEWKUSHAQ' }, lotType: 'first' },
        taxonomy,
        []
    );
    assert.equal(out.decision, 'hold');
    assert.equal(out.outcome.reasonCode, 'NO_MATCH');
});

// 2
test('no rule matches final-lot → reject', () => {
    const out = evaluate(
        { extractedFields: {}, record: { model: 'NEWKUSHAQ' }, lotType: 'final' },
        taxonomy,
        []
    );
    assert.equal(out.decision, 'reject');
});

// 3
test('scope + condition match → approve, amounts surfaced', () => {
    const out = evaluate(
        {
            extractedFields: { variant_name: 'KUSHAQCLASSIC+1.0TSIAT' },
            record: { model: 'NEWKUSHAQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [baseRule()]
    );
    assert.equal(out.decision, 'approve');
    assert.equal(out.outcome.amounts.retail, 5000);
    assert.equal(out.matchedRule.name, 'kushaq-vy26-promo');
});

// 4
test('disabled rule does not match → falls back', () => {
    const out = evaluate(
        {
            extractedFields: { variant_name: 'KUSHAQCLASSIC+1.0TSIAT' },
            record: { model: 'NEWKUSHAQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [baseRule({ enabled: false })]
    );
    assert.equal(out.decision, 'hold');
    assert.equal(out.matchedRule, null);
});

// 5
test('lower-priority rule wins', () => {
    const lo = baseRule({
        name: 'low-priority',
        priority: 10,
        outcome: { decision: 'approve', amounts: { retail: 9999 } }
    });
    const hi = baseRule({
        name: 'high-priority',
        priority: 200,
        outcome: { decision: 'approve', amounts: { retail: 1 } }
    });
    const out = evaluate(
        {
            extractedFields: { variant_name: 'KUSHAQCLASSIC+1.0TSIAT' },
            record: { model: 'NEWKUSHAQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [hi, lo]
    );
    assert.equal(out.matchedRule.name, 'low-priority');
    assert.equal(out.outcome.amounts.retail, 9999);
});

// Bonus: scope mismatch makes the rule miss
test('record outside scope → no match', () => {
    const out = evaluate(
        {
            extractedFields: { variant_name: 'KUSHAQCLASSIC+1.0TSIAT' },
            record: { model: 'KAROQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [baseRule()]
    );
    assert.equal(out.decision, 'hold'); // fallback
    assert.equal(out.matchedRule, null);
});

// Bonus: 'in' operator
test('in-operator condition matches', () => {
    const rule = baseRule({
        conditions: [{ field: 'channel', op: 'in', value: ['retail', 'fleet'] }]
    });
    const out = evaluate(
        {
            extractedFields: { variant_name: 'X', channel: 'fleet' },
            record: { model: 'NEWKUSHAQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [rule]
    );
    assert.equal(out.decision, 'approve');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
