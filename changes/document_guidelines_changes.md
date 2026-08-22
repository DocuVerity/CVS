# Document Guidelines Section — Progress & Roadmap

**Last touched:** 2026-07-09
**Status:** Phase 1 + Phase 2 + Phase 3 + Phase 4 done. All 4 admin-editable extraction layers complete.

---

## Vision

Same philosophy as the Rule Schema work: move brand-specific vocabulary out of Python code and into an admin-editable Mongo document. Applied here to the **document universe** — what documents exist, what fields to extract, and what makes each document valid.

**User's business model:** one deployment per brand (separate DB), admin does a one-time onboarding of the document universe, then day-to-day operations don't touch this page.

**End goal (fully data-driven, all phases):** Zero-code brand onboarding for the entire extraction + verification + eligibility pipeline. Full estimate: 8-10 weeks.

---

## Phase plan

| Phase | Goal | Status | Effort |
|---|---|---|---|
| **1** | Document Guidelines backend + admin UI (document universe, fields, per-field & cross-field checks) | ✅ **Done** | ~3 weeks |
| **2** | Refactor Bedrock `pdf_processor.py` to consume DocumentGuidelines instead of hardcoded lists / prompt | ✅ **Done** | ~1 week |
| **3** | Verification Rollups page — customer / vehicle / document verification formulas admin-editable | ✅ **Done** | ~2-3 weeks |
| **4** | Claim Eligibilities page — retail / loyalty / exchange / corporate eligibility formulas admin-editable | ✅ **Done** | ~3-4 weeks |
| **5** | Migration/rollback tools, sandbox testing UI, end-to-end verification | Not started | ~1 week |

---

## What's implemented (Phase 1)

### Backend

**[server/models/DocumentGuidelines.js](server/models/DocumentGuidelines.js)** — singleton Mongoose model. Structure:

```
{
  singletonKey: "documentGuidelines",
  categories: [{ key, label, order }],
  documents: [{
    key, label, category, llmTypeName,
    keywords: [string],
    fields: [{ key, label, type, check: { name, args } }],
    crossFieldChecks: [{ name, args }],
    required, order
  }],
  isFrozen: boolean,
  updatedBy: string
}
```

Exposes `getOrCreate()` and `STARTER_GUIDELINES`. Starter seed populated with 4 categories + 23 documents mirroring the current `pdf_processor.py` hardcoded list:
- Vehicle: DAN, Tax Invoice, CDDN
- KYC: Aadhaar, PAN, DL, Passport, Voter ID
- Exchange/Loyalty: CEDN, RC, Form 29, Form 30
- Corporate: GSTIN, Udyam, CSD ID, Leasing PO, Lawyer, Architect, Doctor, CA, Employee ID, Payslip, Corp Identity

Cross-field checks currently used for DAN / Tax Invoice / CDDN / CEDN: `any_of(dealer_stamp_present, dealer_signature_present)`.

**[server/controllers/documentGuidelines.controller.js](server/controllers/documentGuidelines.controller.js)** — `get / update / reset / checkLibrary`. Freeze-guard on update.

**Check library** (defined inline in controller — will need extraction to a shared module later):
- **Field checks:** `presence`, `match(target)`, `equals(value)`, `not_equals(value)`, `regex(pattern)`, `range(min,max)`, `greater_than(value)`, `less_than(value)`, `not_empty`
- **Cross-field checks:** `any_of(fields)`, `all_of(fields)`, `xor(fields)`

Each check exposes:
- `name` — machine key
- `label` — admin-facing display
- `appliesTo` — array of field data types it's valid for
- `args` — parameters admin must fill in

**[server/routes/documentGuidelines.routes.js](server/routes/documentGuidelines.routes.js)** — routes:
```
GET  /api/document-guidelines            — protected, any authenticated user
GET  /api/document-guidelines/check-library — returns the check library JSON
PUT  /api/document-guidelines            — admin-only, audited
POST /api/document-guidelines/reset      — admin-only, audited
```

**[server/server.js](server/server.js)** — route mounted at `/api/document-guidelines`.

**Verified working:** ran a script hitting `getOrCreate()`, confirmed singleton written with 4 categories + 23 documents. DAN has 7 fields + 1 cross-field check as expected.

### Frontend

**[client/src/services/api.js](client/src/services/api.js)** — added `getDocumentGuidelines`, `updateDocumentGuidelines`, `resetDocumentGuidelines`, `getCheckLibrary`.

**[client/src/pages/DocumentGuidelinesPage.jsx](client/src/pages/DocumentGuidelinesPage.jsx)** — the full editor:
- Header: Freeze toggle, Reset button, Save button
- Amber banner about one-time-setup nature
- Categories table (key/label/order/delete + add)
- Collapsible per-document cards showing summary line; expand to reveal:
  - Basic fields (key, label, category dropdown, llmTypeName, order, required)
  - Keywords chip input
  - Fields table with per-row `CheckPicker` — dropdown of applicable checks, dynamic arg inputs
  - Cross-field checks list with `FieldMultiSelect` chips referencing the document's own fields
- All inputs disable when `isFrozen: true`

**[client/src/App.jsx](client/src/App.jsx)** — route `/admin/document-guidelines`.

**[client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx)** — sidebar entry "Document Guidelines" (FileText icon) under Configuration.

---

## What's done in Phase 2

The extraction pipeline is now guidelines-driven. Editing the DocumentGuidelines UI now affects the actual PDF extraction at runtime.

**New Python modules:**

- **[python-service/engines/bedrock/check_library.py](python-service/engines/bedrock/check_library.py)** — the Python side of the check registry. Exports:
  - `FIELD_CHECKS` dict: `presence`, `match`, `equals`, `not_equals`, `regex`, `range`, `greater_than`, `less_than`, `not_empty` (9 checks)
  - `CROSS_FIELD_CHECKS` dict: `any_of`, `all_of`, `xor` (3 checks)
  - `evaluate_document(doc_def, extracted, mongo_record)` — the single-doc validity evaluator. Returns `{is_valid, field_results, cross_results, failed_fields}`.
  - Names match exactly what admin sees in the frontend `check.name` field.

- **[python-service/engines/bedrock/prompt_builder.py](python-service/engines/bedrock/prompt_builder.py)** — dynamic LLM prompt builder. Exports:
  - `build_prompt(customer_name, chassis_number, guidelines)` — assembles the whole prompt from guidelines. Groups documents by category, injects keywords, lists fields per document, generates the expected-JSON stub from the union of all field keys.
  - `build_target_documents(documents)` — llmTypeName list + trailing `unknown`.
  - `build_document_key_mapping(documents)` — `llmTypeName` → internal `key`.

**Refactored:**

- [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py):
  - `process_pdf(...)` signature now accepts optional `guidelines=None`.
  - When `guidelines` is provided, `build_prompt()` replaces the hardcoded f-string. Otherwise falls back to the legacy prompt (backward compat).
  - `standardize_verification_output(verification_result, guidelines=None)`:
    - Uses `build_document_key_mapping(documents)` for the `llmTypeName` → `key` lookup when guidelines are provided.
    - Groups output by `guidelines.categories` instead of hardcoded `vehicle_documents / kyc_documents / exchange_loyalty_documents / corporate_documents` sections. Every category the admin defined becomes a top-level key in the returned dict.
    - Legacy hardcoded grouping preserved as a fallback when `guidelines=None`.

- [python-service/main.py](python-service/main.py):
  - `/process` endpoint accepts new `guidelines_json` optional form field.
  - Parses it, passes to `process_pdf(guidelines=...)`.
  - The final JobResult translation is now **generic** — iterates all non-`summary` category keys in the result and flattens them into `documents{}`. Also extracts `_vin` / `_customer_name` from every document that has them, not just the hardcoded set.

- [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js):
  - Imports `DocumentGuidelines` model.
  - Before the POST to `/process`, fetches the current guidelines singleton and appends `guidelines_json` (stringified `{categories, documents}`) to the FormData.
  - If admin edits the guidelines, the next upload picks it up on the next `getOrCreate()` call — no restart needed.

**End-to-end sanity check passed:** ran the prompt builder + check library against the real seeded Mongo document. Generated a 7,282-char prompt correctly grouped by category. Ran `evaluate_document` on a synthetic DAN — returned `is_valid: True` with correct per-field and cross-field results.

## Files touched in Phase 2

- **New:** [python-service/engines/bedrock/check_library.py](python-service/engines/bedrock/check_library.py)
- **New:** [python-service/engines/bedrock/prompt_builder.py](python-service/engines/bedrock/prompt_builder.py)
- Modified: [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py)
- Modified: [python-service/main.py](python-service/main.py)
- Modified: [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js)

---

## Phase 3 & 4 — placeholder plans

### Phase 3 — Verification Rollups
New singleton collection `verificationrollups`. Admin defines:
- `customerVerification.validIf` — an expression referencing documents/categories/fields (e.g. "any document in category kyc has customer_name_match")
- `customerVerification.fallbackTo` — the corporate-KYC-fallback path
- `customerVerification.invalidRemarks.{noDocuments, allMismatch, ...}` — templated remark strings
- Same for `vehicleVerification` and `documentVerification`

Requires:
- Expression evaluator with primitives: `document_valid(key)`, `any_document_valid_in_category(cat)`, `all_documents_valid(keys)`, `field_value(doc, field)`, `field_value_gt(doc, field, value)`, `record_field_equals(field, value)`, `and`, `or`, `not`
- Admin UI: JSON-tree editor OR guided form. Non-trivial to make friendly.
- Backend `rollup_evaluator.py`

### Phase 4 — Claim Eligibilities
New singleton collection `claimeligibilities`. Admin defines per-claim (retail/loyalty/exchange/corporate/custom):
- `triggerCondition` — when this claim applies (e.g. `record.retailClaim == "Yes"`)
- `eligibilityFormula` — the approval expression
- `remarks.{noTaxInvoice, invalidTaxInvoice, noDiscountLine, etc.}` — per-failure-mode messages with variable substitution

Replaces the ~600 lines of retail/loyalty/exchange/corporate remark logic in `build_verification_status_json` (in your reference `prompt.txt`).

---

## Known open items / gotchas

- **The check library is inline in the controller.** Should be extracted to `server/services/checkLibrary.js` before Phase 2 so both Node (validation) and future Python client know the same names. Low priority for now.
- **No validation on save.** Admin can create a document with duplicate field keys, a cross-field check referencing a non-existent field, etc. Should add a validator. Deferred.
- **No import/export.** Admin can't ship a template guidelines JSON between environments. Would be trivial to add later.
- **`voter_id` is now supported** — seed includes it, but old-brand code didn't. Phase 2 refactor will pick this up automatically.
- **DAN, Tax Invoice, CDDN, and CEDN all seed `any_of(stamp, signature)` cross-field check today** — matches reference `prompt.txt` `is_doc_valid` semantics. Verify this is correct for your target brand.

---

## Verified working (as of Phase 1 completion)

- `GET  /api/document-guidelines` returns seeded singleton (4 cats, 23 docs)
- `PUT  /api/document-guidelines` updates, respects freeze
- `POST /api/document-guidelines/reset` wipes and re-seeds
- `GET  /api/document-guidelines/check-library` returns 9 field checks + 3 cross-field checks
- Sidebar entry visible under Configuration
- Page at `/admin/document-guidelines` loads, edits, saves, freezes, resets

## Working after Phase 2

- Editing a document field in the UI DOES change the actual extraction (next upload picks it up)
- Adding a new document type DOES teach Claude to look for it (added to the prompt's target list)
- Removing a document DOES stop it being extracted (dropped from prompt + mapping)
- The check library on the backend can evaluate any admin-defined validity rule via `evaluate_document()`

## What's done in Phase 3

**Verification rollups are now admin-editable.** After extraction runs, the legacy `build_verification_status_json` still runs, and then the admin-defined rollups are overlaid on top for the rollup keys (`customer_verification`, `vehicle_verification`, `document_verification`). Claim eligibility is auto-recomputed from the overlaid customer + vehicle values.

**New backend:**

- **[server/models/VerificationRollups.js](server/models/VerificationRollups.js)** — singleton with 3 seeded rollups (customer/vehicle/document verification). Each rollup has:
  - `key`, `label`, `validValue`, `invalidValue`
  - `validIf` — expression tree (main rule)
  - `fallbackTo` — optional secondary expression
  - `validRemark` — string shown when the rule passes
  - `invalidRemarks[]` — list of `{ when, message }` pairs; first matching `when` wins
- **[server/controllers/verificationRollups.controller.js](server/controllers/verificationRollups.controller.js)** — CRUD + freeze + operator library (15 operators)
- **[server/routes/verificationRollups.routes.js](server/routes/verificationRollups.routes.js)** — `GET/PUT/reset/operator-library` endpoints
- **[server/server.js](server/server.js)** — mounted `/api/verification-rollups`
- **[server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js)** — fetches `VerificationRollups.getOrCreate()` alongside DocumentGuidelines and embeds it as `_verification_rollups` inside `guidelines_json`

**New Python:**

- **[python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py)** — the expression evaluator. Supports 15 operators:
  - **Logical:** `and`, `or`, `not`, `true`, `false`
  - **Document:** `document_present`, `document_valid` (uses `evaluate_document` from `check_library`)
  - **Field:** `field_truthy`, `field_equals`
  - **Category:** `any_document_valid_in_category`, `any_document_present_in_category`
  - **Multi-doc:** `all_documents_valid`, `all_documents_present`
  - **Record:** `record_field_equals`, `record_field_truthy`
  - Exports `apply_rollups(rollups_config, standardized_extraction, guidelines, mongo_record)` which returns a partial `verification_status_json` with the rollup keys and their remarks.

**Refactored [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py):**

- Right after the legacy `build_verification_status_json` call, if `guidelines._verification_rollups` is present, calls `apply_rollups()` and overlays the results.
- Recomputes `claim_eligibility` when both customer + vehicle rollups have been overlaid.
- On any error, silently falls back to the legacy values.

**New frontend:**

- **[client/src/pages/VerificationRollupsPage.jsx](client/src/pages/VerificationRollupsPage.jsx)** — full editor:
  - Header: Freeze / Reset / Save
  - Collapsible **operator reference** (15 operators)
  - Rollup cards with: key, label, valid/invalid values, valid remark, expression trees for `validIf` and `fallbackTo` (raw JSON textarea for now), invalid-remarks list with per-remark `when` expressions and messages
- **[client/src/App.jsx](client/src/App.jsx)** — route `/admin/verification-rollups`
- **[client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx)** — sidebar entry under Configuration
- **[client/src/services/api.js](client/src/services/api.js)** — helpers: `getVerificationRollups`, `updateVerificationRollups`, `resetVerificationRollups`, `getRollupOperatorLibrary`

**End-to-end tested:** ran the evaluator against real seed data with two synthetic extraction cases:
- **Case A (all docs valid + KYC present):** `customer_verification: valid`, `vehicle_verification: valid`, `document_verification: completed` — remarks: correct positive strings
- **Case B (no DAN, no KYC):** `customer_verification: invalid` ("No KYC Document found…"), `vehicle_verification: inconsistent` ("DAN not found"), `document_verification: pending` ("DAN not found")

Both traversed the invalid-remarks ladder correctly and picked the first matching `when`.

## Files touched in Phase 3

- **New:** [server/models/VerificationRollups.js](server/models/VerificationRollups.js)
- **New:** [server/controllers/verificationRollups.controller.js](server/controllers/verificationRollups.controller.js)
- **New:** [server/routes/verificationRollups.routes.js](server/routes/verificationRollups.routes.js)
- **New:** [python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py)
- **New:** [client/src/pages/VerificationRollupsPage.jsx](client/src/pages/VerificationRollupsPage.jsx)
- Modified: [server/server.js](server/server.js) — route mount
- Modified: [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js) — piggyback rollups on guidelines_json
- Modified: [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py) — overlay rollup evaluator output on legacy build_verification_status_json
- Modified: [client/src/App.jsx](client/src/App.jsx) — route
- Modified: [client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx) — sidebar entry
- Modified: [client/src/services/api.js](client/src/services/api.js) — helpers

## What's done in Phase 4

Per-claim eligibility formulas are now admin-editable. After rollups overlay runs, the eligibility evaluator picks up the `claim_eligibility` gate and applies each claim's `triggerCondition` + `eligibilityFormula` + ineligible-remarks ladder. Legacy retail/loyalty/exchange/corporate hardcoded remark logic is now overlaid on top.

**New evaluator operators (added to `rollup_evaluator.py`)** — 5 new operators needed for eligibility formulas:
- `field_gt(doc_key, field_key, threshold)` — numeric greater-than on an extracted field
- `field_gte(doc_key, field_key, threshold)`
- `field_lt(doc_key, field_key, threshold)`
- `field_lte(doc_key, field_key, threshold)`
- `record_field_contains(field_key, needle)` — case-insensitive substring check on a Mongo record field (useful for `corporateType` routing)

Total operator library now: **20 operators**.

**New backend:**
- **[server/models/ClaimEligibilities.js](server/models/ClaimEligibilities.js)** — singleton with 4 seeded claims (retail, loyalty, exchange, corporate). Each claim carries:
  - `key`, `label`, `order`
  - `triggerCondition` — expression tree (usually `record.<X>Claim == 'Yes'`)
  - `eligibilityFormula` — expression tree (the approval predicate)
  - `approvedRemark` — string on approval
  - `ineligibleRemarks[]` — ordered `{when, message}` pairs, first match wins
  - `notTriggeredRemark` — string when trigger is false (default "No Claim")
- **[server/controllers/claimEligibilities.controller.js](server/controllers/claimEligibilities.controller.js)** — CRUD + freeze
- **[server/routes/claimEligibilities.routes.js](server/routes/claimEligibilities.routes.js)** — REST endpoints at `/api/claim-eligibilities`
- **[server/server.js](server/server.js)** — route mounted
- **[server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js)** — fetches `ClaimEligibilities.getOrCreate()` alongside guidelines + rollups; embeds as `_claim_eligibilities` inside `guidelines_json`

**New Python:**
- **[python-service/engines/bedrock/eligibility_evaluator.py](python-service/engines/bedrock/eligibility_evaluator.py)** — `apply_eligibilities(claims_config, extraction, guidelines, mongo_record, claim_eligibility_gate)`. Uses the same expression evaluator from `rollup_evaluator.py` — no separate grammar.
- **[python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py)** — extended with the 5 new numeric/substring operators (see above).

**Refactored [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py):**
- After the rollup overlay runs, reads `guidelines._claim_eligibilities` and calls `apply_eligibilities(...)` with the current `claim_eligibility` value as the gate.
- Merges per-claim `<key>_eligibility` and `<key>_claim_remark` fields into `verification_status_json.verification_result`.
- On error, falls back silently — the legacy remarks stay in place.

**New frontend:**
- **[client/src/pages/ClaimEligibilitiesPage.jsx](client/src/pages/ClaimEligibilitiesPage.jsx)** — full editor with claim cards showing trigger, formula, ineligible-remarks ladder. Reuses the operator library from Verification Rollups (same grammar) plus a Phase-4 additions callout for the numeric operators.
- **[client/src/App.jsx](client/src/App.jsx)** — route `/admin/claim-eligibilities`
- **[client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx)** — sidebar entry under Configuration
- **[client/src/services/api.js](client/src/services/api.js)** — helpers: `getClaimEligibilities`, `updateClaimEligibilities`, `resetClaimEligibilities`

**End-to-end tested** against real Mongo data with three synthetic extraction scenarios:
- **Case A** (retail claim triggered + retail amount on invoice, loyalty triggered but no RC): retail=Approved, loyalty="Loyalty discount not mentioned on tax invoice", exchange/corporate="No Claim"
- **Case B** (upstream gate=False for all claims): every eligibility=False, remarks pulled from ineligible ladder
- **Case C** (no claims triggered on Mongo record): all "No Claim"

## Files touched in Phase 4

- **New:** [server/models/ClaimEligibilities.js](server/models/ClaimEligibilities.js)
- **New:** [server/controllers/claimEligibilities.controller.js](server/controllers/claimEligibilities.controller.js)
- **New:** [server/routes/claimEligibilities.routes.js](server/routes/claimEligibilities.routes.js)
- **New:** [python-service/engines/bedrock/eligibility_evaluator.py](python-service/engines/bedrock/eligibility_evaluator.py)
- **New:** [client/src/pages/ClaimEligibilitiesPage.jsx](client/src/pages/ClaimEligibilitiesPage.jsx)
- Modified: [python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py) — 5 new operators
- Modified: [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py) — eligibility overlay after rollups
- Modified: [server/server.js](server/server.js) — route mount
- Modified: [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js) — embed `_claim_eligibilities` in guidelines_json
- Modified: [client/src/App.jsx](client/src/App.jsx) — route
- Modified: [client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx) — sidebar entry
- Modified: [client/src/services/api.js](client/src/services/api.js) — API helpers

## What's now fully admin-editable (all 4 phases)

1. **Document universe** — which documents exist, what fields to extract, per-field validity checks, cross-field checks *(Phase 1+2)*
2. **Bedrock prompt** — built dynamically from the document universe on every upload *(Phase 2)*
3. **Verification rollups** — customer/vehicle/document verification formulas with per-outcome remarks *(Phase 3)*
4. **Claim eligibilities** — per-claim payout eligibility formulas with trigger conditions and ineligible-remark ladders *(Phase 4)*

Zero-code brand onboarding for the extraction pipeline is now feasible. When a new brand comes on, the admin:
1. Configures Document Guidelines (their documents + fields + checks)
2. Configures Verification Rollups (how documents combine into customer/vehicle/document verdicts)
3. Configures Claim Eligibilities (their claim types + approval formulas + remark templates)
4. All existing Node/Python code adapts automatically.

---

## Resume protocol when coming back

1. Read this file top to bottom
2. Verify all 4 phases still work by hitting:
   - `/admin/document-guidelines`
   - `/admin/verification-rollups`
   - `/admin/claim-eligibilities`
3. Confirm all singletons in Mongo:
   ```
   mongosh "mongodb://localhost:27017/claim-platform" --quiet --eval "print(db.documentguidelines.countDocuments({}), db.verificationrollups.countDocuments({}), db.claimeligibilities.countDocuments({}))"
   ```
   Should print `1 1 1`.
4. Optional next work (Phase 5 candidates):
   - Visual expression-tree editor to replace the raw JSON textareas
   - Test sandbox on each admin page — evaluate the config against a sample synthetic extraction
   - Import/export JSON for shipping configs between environments
   - Remove the legacy `build_verification_status_json` hardcoded logic once every deployment has admin configs in Mongo
   - Extend the check library / operator library based on real-world brand needs
