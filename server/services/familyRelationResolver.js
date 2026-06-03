/**
 * Family Relationship Resolver.
 *
 * Decides the relationship between the *claimant* (the person whose KYC bundle
 * appears in the uploaded PDF) and the *RC owner / master record holder* (the
 * person tied to the chassis on file).
 *
 * The system used to compare names with string-equality, which false-rejected
 * legitimate claims where:
 *   - a spouse claims on the other spouse's vehicle (RC in xyz, claim by ayz)
 *   - loyalty earned on vehicle 1 (in xyz's name) is used on vehicle 2 (in
 *     ayz's name, his/her spouse)
 *
 * Indian KYC has explicit kinship markers — S/O, W/O, D/O, H/O, C/O — plus
 * father's-name on PAN/DL and shared-address signals. We mine those
 * deterministically, no LLM call on the hot path.
 *
 * Verdict shape:
 *   {
 *     relationship: 'self' | 'spouse' | 'parent' | 'child'
 *                 | 'sibling' | 'household_member' | 'unrelated' | 'unknown',
 *     confidence:  0..1,
 *     evidence:    [{ source, value, matched, score, rule }]
 *   }
 *
 * Verdict is the highest-confidence rung that fired. Multiple rungs can fire
 * and all of their evidence is returned, so an auditor sees the full case.
 */

const {
    normalizeName,
    tokenSetRatio,
    surnameMatch,
    parseKinshipMarker,
    MARKER_RELATION,
    addressMatch,
    yearsBetween
} = require('./relationshipUtils');

const REL_PARENT_TO_CHILD = {
    spouse: 'spouse',
    parent: 'child',
    child: 'parent',
    sibling: 'sibling',
    household_member: 'household_member',
    self: 'self'
};

function pickKyc(extractedFields) {
    const ef = extractedFields || {};
    const kyc = ef.kyc_documents || ef.kycDocuments || {};
    const rc = ef.vehicle_documents?.rc || ef.vehicleDocuments?.rc || ef.rc || {};
    return { kyc, rc };
}

function getClaimantId(kyc) {
    return {
        aadhaar: kyc.aadhaar?.aadhaar_number || kyc.aadhaar?.number || null,
        pan: kyc.pan?.pan_number || kyc.pan?.number || null,
        dl: kyc.dl?.dl_number || kyc.dl?.number || kyc.driving_license?.number || null
    };
}

function getClaimantName(kyc) {
    return (
        kyc.aadhaar?.name ||
        kyc.pan?.name ||
        kyc.dl?.name ||
        kyc.driving_license?.name ||
        null
    );
}

function getClaimantAddress(kyc) {
    return (
        kyc.aadhaar?.address ||
        kyc.dl?.address ||
        kyc.driving_license?.address ||
        null
    );
}

function getClaimantDob(kyc) {
    return (
        kyc.aadhaar?.dob ||
        kyc.pan?.dob ||
        kyc.dl?.dob ||
        kyc.driving_license?.dob ||
        null
    );
}

function getClaimantGender(kyc) {
    const g =
        kyc.aadhaar?.gender ||
        kyc.dl?.gender ||
        kyc.driving_license?.gender ||
        null;
    if (!g) return null;
    const c = String(g).trim().toLowerCase()[0];
    if (c === 'm') return 'M';
    if (c === 'f') return 'F';
    return null;
}

function getClaimantFathersName(kyc) {
    return (
        kyc.pan?.fathers_name ||
        kyc.pan?.father_name ||
        kyc.dl?.fathers_name ||
        kyc.dl?.father_name ||
        kyc.driving_license?.fathers_name ||
        kyc.driving_license?.father_name ||
        null
    );
}

function getCareOf(kyc) {
    return (
        kyc.aadhaar?.care_of ||
        kyc.aadhaar?.careOf ||
        kyc.aadhaar?.guardian ||
        null
    );
}

function getRcOwnerName(rc, record) {
    // Prefer record.customerName — the master-record holder is the canonical
    // "person whose entitlement we're checking". RC owner_name is a fallback
    // for the standard case (RC owner == master holder), but in cross-spouse
    // loyalty scenarios the RC owner IS the claimant (owns the new vehicle)
    // while the master holder is the loyalty-bearing spouse.
    return record?.customerName || rc?.owner_name || rc?.ownerName || rc?.name || null;
}

function getRcOwnerAddress(rc) {
    return rc?.owner_address || rc?.ownerAddress || rc?.address || null;
}

function resolveFamilyRelation({ extractedFields, record } = {}) {
    const evidence = [];
    const { kyc, rc } = pickKyc(extractedFields);

    const claimantName = getClaimantName(kyc);
    const claimantAddr = getClaimantAddress(kyc);
    const claimantDob = getClaimantDob(kyc);
    const claimantGender = getClaimantGender(kyc);
    const claimantFather = getClaimantFathersName(kyc);
    const claimantIds = getClaimantId(kyc);
    const careOf = getCareOf(kyc);

    const ownerName = getRcOwnerName(rc, record);
    const ownerAddr = getRcOwnerAddress(rc);
    const ownerDob = rc?.owner_dob || rc?.ownerDob || null;
    const ownerGender = (() => {
        const g = rc?.owner_gender || rc?.ownerGender || null;
        if (!g) return null;
        const c = String(g).trim().toLowerCase()[0];
        if (c === 'm') return 'M';
        if (c === 'f') return 'F';
        return null;
    })();
    const ownerFather = rc?.owner_fathers_name || rc?.ownerFathersName || null;

    if (!claimantName && !ownerName && !careOf && !claimantFather) {
        return {
            relationship: 'unknown',
            confidence: 0,
            evidence: [{ source: 'kyc', value: null, matched: null, score: 0, rule: 'no_kyc_fields' }]
        };
    }

    const candidates = [];

    if (rc?.owner_id_match || rc?.ownerIdMatch) {
        const matched = rc.owner_id_match || rc.ownerIdMatch;
        if (
            (claimantIds.aadhaar && matched.aadhaar && claimantIds.aadhaar === matched.aadhaar) ||
            (claimantIds.pan && matched.pan && claimantIds.pan === matched.pan) ||
            (claimantIds.dl && matched.dl && claimantIds.dl === matched.dl)
        ) {
            candidates.push({
                relationship: 'self',
                score: 0.99,
                evidence: { source: 'rc.ownerId', value: matched, matched: claimantIds, score: 0.99, rule: 'self_id_exact' }
            });
        }
    }

    if (claimantName && ownerName) {
        const r = tokenSetRatio(claimantName, ownerName);
        if (r >= 0.95) {
            const dobMatch = claimantDob && ownerDob && claimantDob === ownerDob;
            candidates.push({
                relationship: 'self',
                score: dobMatch ? 0.98 : 0.92,
                evidence: {
                    source: 'name+dob',
                    value: { claimant: claimantName, owner: ownerName },
                    matched: r,
                    score: dobMatch ? 0.98 : 0.92,
                    rule: dobMatch ? 'self_name_dob' : 'self_name_strong'
                }
            });
        }
    }

    const markerSources = [
        ['aadhaar.careOf', careOf],
        ['rc.ownerName', ownerName],
        ['kyc.dl.address', kyc.dl?.address],
        ['kyc.aadhaar.address', kyc.aadhaar?.address]
    ];
    for (const [src, raw] of markerSources) {
        const parsed = parseKinshipMarker(raw);
        if (!parsed) continue;
        const referentMatchOwner = ownerName && tokenSetRatio(parsed.referent, ownerName) >= 0.85;
        const referentMatchClaimantFather =
            claimantFather && tokenSetRatio(parsed.referent, claimantFather) >= 0.85;
        if (!referentMatchOwner && !referentMatchClaimantFather) continue;
        const baseRel = MARKER_RELATION[parsed.marker];
        if (!baseRel) continue;
        const score = baseRel === 'household_member' ? 0.5 : 0.95;
        const isOnClaimant = src.startsWith('aadhaar') || src.startsWith('kyc');
        const relation = isOnClaimant ? baseRel : REL_PARENT_TO_CHILD[baseRel] || baseRel;
        candidates.push({
            relationship: relation,
            score,
            evidence: {
                source: src,
                value: raw,
                matched: parsed,
                score,
                rule: `kinship_marker_${parsed.marker.toLowerCase()}`
            }
        });
    }

    if (claimantFather && ownerName && tokenSetRatio(claimantFather, ownerName) >= 0.85) {
        candidates.push({
            relationship: 'parent',
            score: 0.85,
            evidence: {
                source: 'pan_or_dl.fathersName',
                value: claimantFather,
                matched: ownerName,
                score: 0.85,
                rule: 'fathers_name_reciprocity'
            }
        });
    }

    if (ownerFather && claimantName && tokenSetRatio(ownerFather, claimantName) >= 0.85) {
        candidates.push({
            relationship: 'child',
            score: 0.85,
            evidence: {
                source: 'rc.ownerFathersName',
                value: ownerFather,
                matched: claimantName,
                score: 0.85,
                rule: 'fathers_name_reciprocity_rc'
            }
        });
    }

    if (
        claimantFather &&
        ownerFather &&
        tokenSetRatio(claimantFather, ownerFather) >= 0.85 &&
        addressMatch(claimantAddr, ownerAddr)
    ) {
        candidates.push({
            relationship: 'sibling',
            score: 0.75,
            evidence: {
                source: 'fathers_name+address',
                value: { claimantFather, ownerFather },
                matched: true,
                score: 0.75,
                rule: 'sibling_shared_father_and_address'
            }
        });
    }

    if (
        claimantName &&
        ownerName &&
        addressMatch(claimantAddr, ownerAddr) &&
        surnameMatch(claimantName, ownerName) &&
        claimantGender &&
        ownerGender &&
        claimantGender !== ownerGender
    ) {
        const ageDelta = yearsBetween(claimantDob, ownerDob);
        if (ageDelta == null || ageDelta <= 25) {
            candidates.push({
                relationship: 'spouse',
                score: 0.6,
                evidence: {
                    source: 'address+surname+gender',
                    value: { claimantName, ownerName, ageDelta },
                    matched: true,
                    score: 0.6,
                    rule: 'spouse_heuristic'
                }
            });
        }
    }

    if (addressMatch(claimantAddr, ownerAddr)) {
        candidates.push({
            relationship: 'household_member',
            score: 0.4,
            evidence: {
                source: 'address',
                value: { claimantAddr, ownerAddr },
                matched: true,
                score: 0.4,
                rule: 'address_cohabitation'
            }
        });
    }

    if (candidates.length === 0) {
        if (claimantName && ownerName) {
            const r = tokenSetRatio(claimantName, ownerName);
            return {
                relationship: 'unrelated',
                confidence: 0.2,
                evidence: [
                    {
                        source: 'name_diverge',
                        value: { claimant: claimantName, owner: ownerName },
                        matched: r,
                        score: 0.2,
                        rule: 'no_signals'
                    }
                ]
            };
        }
        return {
            relationship: 'unknown',
            confidence: 0,
            evidence: [{ source: 'kyc', value: null, matched: null, score: 0, rule: 'insufficient_signals' }]
        };
    }

    candidates.sort((a, b) => b.score - a.score);
    const winner = candidates[0];

    for (const c of candidates) evidence.push(c.evidence);

    return {
        relationship: winner.relationship,
        confidence: winner.score,
        evidence
    };
}

module.exports = { resolveFamilyRelation };
