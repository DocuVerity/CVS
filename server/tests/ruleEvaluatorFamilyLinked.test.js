/**
 * Rule evaluator — `family_linked` operator tests.
 *
 * Verifies the new operator integrates cleanly: a rule conditioning on
 * `relationship` matches when the value is in the allow-list, and falls
 * through otherwise.
 */

const assert = require('node:assert/strict');
const { evaluate, COMPARATORS } = require('../services/ruleEvaluator');

const taxonomy = {
    lotActionMap: new Map([
        ['first', 'hold'],
        ['final', 'reject']
    ])
};

const familyApproveRule = (over = {}) => ({
    name: 'loyalty-spouse-ok',
    pipeline: 'claims',
    enabled: true,
    priority: 10,
    scope: {},
    conditions: [
        { field: 'relationship', op: 'family_linked', value: ['self', 'spouse'] }
    ],
    outcome: {
        decision: 'approve',
        reasonCode: 'FAMILY_LINKED',
        amounts: { loyalty: 7000 }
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

test('family_linked is registered as a comparator', () => {
    assert.equal(typeof COMPARATORS.family_linked, 'function');
});

test('relationship=spouse passes ["self","spouse"] allow-list', () => {
    const out = evaluate(
        {
            extractedFields: { relationship: 'spouse', relationshipConfidence: 0.95 },
            record: {},
            lotType: 'first'
        },
        taxonomy,
        [familyApproveRule()]
    );
    assert.equal(out.decision, 'approve');
    assert.equal(out.matchedRule.name, 'loyalty-spouse-ok');
});

test('relationship=self passes the same allow-list', () => {
    const out = evaluate(
        {
            extractedFields: { relationship: 'self', relationshipConfidence: 0.99 },
            record: {},
            lotType: 'first'
        },
        taxonomy,
        [familyApproveRule()]
    );
    assert.equal(out.decision, 'approve');
});

test('relationship=unrelated misses → fallback hold', () => {
    const out = evaluate(
        {
            extractedFields: { relationship: 'unrelated', relationshipConfidence: 0.2 },
            record: {},
            lotType: 'first'
        },
        taxonomy,
        [familyApproveRule()]
    );
    assert.equal(out.decision, 'hold');
    assert.equal(out.matchedRule, null);
});

test('relationship=unknown misses spouse-only rule → fallback', () => {
    const out = evaluate(
        {
            extractedFields: { relationship: 'unknown', relationshipConfidence: 0 },
            record: {},
            lotType: 'first'
        },
        taxonomy,
        [familyApproveRule()]
    );
    assert.equal(out.decision, 'hold');
});

test('high-confidence spouse rule with confidence threshold', () => {
    const rule = familyApproveRule({
        name: 'loyalty-spouse-strict',
        conditions: [
            { field: 'relationship', op: 'family_linked', value: ['self', 'spouse'] },
            { field: 'relationshipConfidence', op: 'gte', value: 0.85 }
        ]
    });
    const passes = evaluate(
        {
            extractedFields: { relationship: 'spouse', relationshipConfidence: 0.95 },
            record: {},
            lotType: 'first'
        },
        taxonomy,
        [rule]
    );
    assert.equal(passes.decision, 'approve');

    const blocks = evaluate(
        {
            extractedFields: { relationship: 'spouse', relationshipConfidence: 0.6 },
            record: {},
            lotType: 'first'
        },
        taxonomy,
        [rule]
    );
    assert.equal(blocks.decision, 'hold');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
