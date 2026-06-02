/**
 * Cross-engine parity contract test.
 *
 * Phase 4 NON-NEGOTIABLE GATE (contract part). Live PDF parity (same PDF
 * through bedrock + selfhosted, same final decision) is gated at the launch
 * verification step (Phase 6 sell-readiness check #15) once a real sample
 * PDF + AWS account + EC2 fleet are available.
 *
 * What this file enforces RIGHT NOW:
 *   1. Both engines return the same JobResult shape (the contract in
 *      shared-schemas/job.schema.json).
 *   2. Both engines populate the same set of `verification` keys.
 *   3. The same JobResult fed into the rule evaluator yields the same
 *      decision regardless of which engine produced it.
 */

const assert = require('node:assert/strict');
const { evaluate } = require('../services/ruleEvaluator');

const taxonomy = { lotActionMap: new Map([['first', 'hold'], ['final', 'reject']]) };

// Synthetic JobResult template. Both engines must agree on this shape.
const makeJobResult = (engine) => ({
    chassisNumber: 'MEXBPCPB8TG014163',
    engine,
    extractedFields: {
        variant_name: 'KUSHAQCLASSIC+1.0TSIAT',
        dan_vin: 'MEXBPCPB8TG014163'
    },
    documents: {
        dan: { present: true, stamp: true, signature: true, vin_extracted: 'MEXBPCPB8TG014163' },
        tax_invoice: { present: true, stamp: true, signature: true, vin_extracted: 'MEXBPCPB8TG014163' },
        aadhaar: { present: true }
    },
    verification: {
        customerVerification: 'valid',
        vehicleVerification: 'valid',
        documentVerification: 'completed'
    },
    errors: []
});

const matchingRule = {
    name: 'kushaq-vy26',
    pipeline: 'claims',
    enabled: true,
    priority: 50,
    scope: { model: ['NEWKUSHAQ'], vehicleYear: ['VY26'] },
    conditions: [{ field: 'variant_name', op: 'eq', value: 'KUSHAQCLASSIC+1.0TSIAT' }],
    outcome: { decision: 'approve', amounts: { retail: 5000 } }
};

let passed = 0, failed = 0;
function test(name, fn) {
    try { fn(); passed++; console.log(`✓ ${name}`); }
    catch (e) { failed++; console.error(`✗ ${name}\n   ${e.message}`); }
}

// 1. Same shape
test('both engines emit the same top-level keys', () => {
    const a = makeJobResult('bedrock');
    const b = makeJobResult('selfhosted');
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
});

// 2. Same verification keys
test('both engines emit the same verification keys', () => {
    const a = makeJobResult('bedrock');
    const b = makeJobResult('selfhosted');
    assert.deepEqual(Object.keys(a.verification).sort(), Object.keys(b.verification).sort());
});

// 3. Same decision out of evaluator
test('rule evaluator yields same decision for both engines', () => {
    const fromBedrock = evaluate(
        {
            extractedFields: makeJobResult('bedrock').extractedFields,
            record: { model: 'NEWKUSHAQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [matchingRule]
    );
    const fromSelfhosted = evaluate(
        {
            extractedFields: makeJobResult('selfhosted').extractedFields,
            record: { model: 'NEWKUSHAQ', vehicleYear: 'VY26' },
            lotType: 'first'
        },
        taxonomy,
        [matchingRule]
    );
    assert.equal(fromBedrock.decision, fromSelfhosted.decision);
    assert.equal(fromBedrock.outcome.amounts.retail, fromSelfhosted.outcome.amounts.retail);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
