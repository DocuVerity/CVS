/**
 * Family Relationship Resolver tests.
 *
 * Plain Node assertions, same harness style as ruleEvaluator.test.js.
 * Covers the inference ladder defined in familyRelationResolver.js.
 */

const assert = require('node:assert/strict');
const { resolveFamilyRelation } = require('../services/familyRelationResolver');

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

test('self via name + DOB exact', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: { name: 'Ramesh Kumar', dob: '1980-05-12', address: 'Block A, Andheri, Mumbai 400053' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ramesh Kumar', owner_dob: '1980-05-12', address: 'Block A, Andheri, Mumbai 400053' }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'self');
    assert.ok(v.confidence >= 0.95, `expected high confidence, got ${v.confidence}`);
});

test('spouse via Aadhaar W/O marker', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: { name: 'Sita Kumar', care_of: 'W/O Ramesh Kumar', address: 'Block A, Andheri, Mumbai 400053' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ramesh Kumar', address: 'Block A, Andheri, Mumbai 400053' }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'spouse');
    assert.ok(v.confidence >= 0.9);
    assert.ok(v.evidence.some((e) => e.rule === 'kinship_marker_w'));
});

test('spouse via H/O marker (husband-of, reciprocal)', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: { name: 'Ramesh Kumar', care_of: 'H/O Sita Kumar' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Sita Kumar' }
            }
        },
        record: { customerName: 'Sita Kumar' }
    });
    assert.equal(v.relationship, 'spouse');
});

test('parent via S/O marker', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: { name: 'Arjun Kumar', care_of: 'S/O Ramesh Kumar' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ramesh Kumar' }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'parent');
});

test('parent via father-name reciprocity (PAN fathers_name == owner)', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                pan: { name: 'Arjun Kumar', fathers_name: 'Ramesh Kumar' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ramesh Kumar' }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'parent');
    assert.ok(v.evidence.some((e) => e.rule === 'fathers_name_reciprocity'));
});

test('sibling via shared father + same address', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                pan: { name: 'Priya Kumar', fathers_name: 'Ramesh Kumar' },
                aadhaar: { name: 'Priya Kumar', address: 'Block A, Andheri, Mumbai 400053' }
            },
            vehicle_documents: {
                rc: {
                    owner_name: 'Arjun Kumar',
                    owner_fathers_name: 'Ramesh Kumar',
                    address: 'Block A, Andheri, Mumbai 400053'
                }
            }
        },
        record: { customerName: 'Arjun Kumar' }
    });
    assert.equal(v.relationship, 'sibling');
});

test('spouse heuristic: address + surname + opposite gender', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: {
                    name: 'Sita Kumar',
                    gender: 'F',
                    dob: '1985-02-10',
                    address: 'Plot 14, Bandra West, Mumbai 400050'
                }
            },
            vehicle_documents: {
                rc: {
                    owner_name: 'Ramesh Kumar',
                    owner_gender: 'M',
                    owner_dob: '1982-09-21',
                    address: 'Plot 14, Bandra West, Mumbai 400050'
                }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'spouse');
    assert.ok(v.confidence >= 0.6);
});

test('household_member when only address matches', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: { name: 'Vikram Singh', address: 'Plot 14, Bandra West, Mumbai 400050' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ramesh Kumar', address: 'Plot 14, Bandra West, Mumbai 400050' }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'household_member');
});

test('unknown when KYC bundle is empty', () => {
    const v = resolveFamilyRelation({
        extractedFields: {},
        record: {}
    });
    assert.equal(v.relationship, 'unknown');
    assert.equal(v.confidence, 0);
});

test('unrelated when names diverge with no other signals', () => {
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: { name: 'Vikram Singh', address: 'A-1, Pune 411001' }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ramesh Kumar', address: 'B-2, Mumbai 400053' }
            }
        },
        record: { customerName: 'Ramesh Kumar' }
    });
    assert.equal(v.relationship, 'unrelated');
});

test('loyalty case: spouse buys vehicle 2 in their own name with W/O on Aadhaar', () => {
    // The classic spec example: vehicle 1 in xyz's name → loyalty earned.
    // Vehicle 2 RC is in spouse ayz's name. Claim runs against the loyalty
    // entitlement on xyz's record. The resolver returns 'spouse' so admins
    // can approve loyalty for `family_linked: ['self', 'spouse']`.
    const v = resolveFamilyRelation({
        extractedFields: {
            kyc_documents: {
                aadhaar: {
                    name: 'Ayz Sharma',
                    care_of: 'W/O Xyz Sharma',
                    gender: 'F',
                    address: 'Flat 12, Powai, Mumbai 400076'
                }
            },
            vehicle_documents: {
                rc: { owner_name: 'Ayz Sharma', address: 'Flat 12, Powai, Mumbai 400076' }
            }
        },
        record: { customerName: 'Xyz Sharma' }
    });
    assert.equal(v.relationship, 'spouse');
    assert.ok(v.evidence.length >= 1);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
