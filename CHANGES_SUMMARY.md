# CVS — Summary of Changes from Upstream

**Upstream:** [asmitdash/CVS](https://github.com/asmitdash/CVS.git) (main)
**Local:** `c:/Users/sarat/Desktop/CVS-main/CVS-main`
**Report generated:** 2026-07-23

---

## 1. Overview

The upstream CVS repo is a generic claim verification platform (React + Vite client, Node/Express server, FastAPI Python extraction service, Terraform infra). Its rules engine and document universe were already partially data-driven, but large parts of the extraction, verification, and eligibility logic were still **hardcoded in Python** and in the **frontend rules editor**.

The local repository extends the upstream in one coherent direction: **make every brand-specific decision admin-editable through the UI**, so onboarding a new brand no longer requires a code change. Two initiative streams drive this — one for the **rule schema** (how a rule is shaped) and one for the **document guidelines / verification rollups / claim eligibilities** (how documents are extracted, verified, and paid out).

Both streams' rationales and phase histories are captured in the local [changes/](changes/) folder:

- [changes/rules_changes.md](changes/rules_changes.md) — Rule Meta-Schema initiative (Phases 1–3 done, Phase 4 pending)
- [changes/document_guidelines_changes.md](changes/document_guidelines_changes.md) — Document universe + Verification Rollups + Claim Eligibilities (Phases 1–4 all done)

---

## 2. High-level differences from upstream

| Area | Upstream | Local |
|---|---|---|
| Root files | `README.md`, `.gitignore` | Adds `changes/`, `prompt.txt`, `startup.txt` |
| Server models | 13 files | **+4 new**: `RuleSchemaDefinition.js`, `DocumentGuidelines.js`, `VerificationRollups.js`, `ClaimEligibilities.js` |
| Server controllers | 21 files | **+4 new**: `ruleSchema`, `documentGuidelines`, `verificationRollups`, `claimEligibilities` (plus `auditPipeline.controller.js` modified) |
| Server routes | 20 files | **+4 new** matching route modules (mounted in [server/server.js](server/server.js)) |
| Client pages | 23 files | **+4 new admin pages**: `RuleSchemaPage.jsx`, `DocumentGuidelinesPage.jsx`, `VerificationRollupsPage.jsx`, `ClaimEligibilitiesPage.jsx` |
| Python (Bedrock) | 3 files: `pdf_processor.py`, `pipeline.py`, `claim_approver.py` | **+4 new**: `check_library.py`, `prompt_builder.py`, `rollup_evaluator.py`, `eligibility_evaluator.py` (plus `pdf_processor.py` refactored to consume guidelines at runtime) |

Everything else (infra, setup, shared schemas, other pages/controllers/models) is untouched.

---

## 3. Stream A — Rule Meta-Schema

### Motivation (from [changes/rules_changes.md](changes/rules_changes.md))

The upstream rules editor at `/admin/rules` hardcoded the list of operators, decision types, scope dimensions, and outcome sections inside [client/src/pages/RulesEditorPage.jsx](client/src/pages/RulesEditorPage.jsx). Every new brand that wanted a different scope dimension (e.g. `dealerZone`) or a new decision type required a code change. The local work introduces a **singleton "rule schema" document** that admins can edit, and the rules editor (eventually) reads from it.

### What was added

**Backend**
- [server/models/RuleSchemaDefinition.js](server/models/RuleSchemaDefinition.js) — singleton Mongoose model with `scopeDimensions`, `conditionOperators`, `decisionTypes`, `outcomeSections`, plus freeze switch. `getOrCreate()` self-seeds a starter schema (5 dimensions, 12 operators, 4 decisions, 4 outcome sections).
- [server/controllers/ruleSchema.controller.js](server/controllers/ruleSchema.controller.js) — `get / update / reset` with freeze guard.
- [server/routes/ruleSchema.routes.js](server/routes/ruleSchema.routes.js) — `GET /api/rule-schema`, admin-only `PUT`, admin-only `POST /reset`.
- [server/server.js](server/server.js) — mounts the new route.

**Frontend**
- [client/src/pages/RuleSchemaPage.jsx](client/src/pages/RuleSchemaPage.jsx) — full admin editor: four tabs (Scope Dimensions / Operators / Decisions / Outcomes), freeze toggle, reset button, live JSON preview of a sample rule under the current schema.
- [client/src/App.jsx](client/src/App.jsx) — route `/admin/rule-schema`.
- [client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx) — sidebar entry under Configuration.
- [client/src/services/api.js](client/src/services/api.js) — `getRuleSchema`, `updateRuleSchema`, `resetRuleSchema` helpers.

### Status
- Phases 2 & 3 complete: backend + schema-editing UI live and verified.
- **Phase 4 not started** — [client/src/pages/RulesEditorPage.jsx](client/src/pages/RulesEditorPage.jsx) still has hardcoded `OPS`, `DECISIONS`, `PIPELINES`, and scope inputs. Until Phase 4, editing the schema does not propagate to the rules editor. Detailed Phase 4 task list lives in [changes/rules_changes.md](changes/rules_changes.md).

---

## 4. Stream B — Document Guidelines, Rollups, Eligibilities

Three sequential admin-editable layers were added on top of the extraction pipeline. Each one moves brand-specific vocabulary out of Python code and into a Mongo singleton. Rationale for each is captured in [changes/document_guidelines_changes.md](changes/document_guidelines_changes.md).

### 4.1 Phase 1 — Document Guidelines (the document universe)

Defines *what* documents exist, *what* fields to extract from each, and *what* per-field / cross-field checks make each one valid.

**Backend**
- [server/models/DocumentGuidelines.js](server/models/DocumentGuidelines.js) — singleton with `categories[]` and `documents[]` (each doc has `fields`, `keywords`, `crossFieldChecks`). Starter seed: 4 categories, 23 documents mirroring the previous hardcoded Bedrock list (Vehicle: DAN/Tax Invoice/CDDN; KYC: Aadhaar/PAN/DL/Passport/Voter ID; Exchange-Loyalty: CEDN/RC/Form 29/Form 30; Corporate: GSTIN/Udyam/CSD ID/Leasing PO/Lawyer/Architect/Doctor/CA/Employee ID/Payslip/Corp Identity).
- [server/controllers/documentGuidelines.controller.js](server/controllers/documentGuidelines.controller.js) — CRUD + freeze + `check-library` endpoint. Inline check library exposes 9 field checks (`presence`, `match`, `equals`, `not_equals`, `regex`, `range`, `greater_than`, `less_than`, `not_empty`) and 3 cross-field checks (`any_of`, `all_of`, `xor`).
- [server/routes/documentGuidelines.routes.js](server/routes/documentGuidelines.routes.js) — REST endpoints.

**Frontend**
- [client/src/pages/DocumentGuidelinesPage.jsx](client/src/pages/DocumentGuidelinesPage.jsx) — categories table + collapsible per-document cards with dynamic `CheckPicker` per field and `FieldMultiSelect` for cross-field checks.
- Wiring in [client/src/App.jsx](client/src/App.jsx), [client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx), [client/src/services/api.js](client/src/services/api.js).

### 4.2 Phase 2 — Bedrock pipeline consumes the guidelines

The extraction service is now data-driven end-to-end.

- **New:** [python-service/engines/bedrock/check_library.py](python-service/engines/bedrock/check_library.py) — Python mirror of the check registry. Exports `evaluate_document(doc_def, extracted, mongo_record)`; check names match the frontend exactly.
- **New:** [python-service/engines/bedrock/prompt_builder.py](python-service/engines/bedrock/prompt_builder.py) — builds the Bedrock prompt from guidelines (categories, keywords, fields, expected JSON stub) instead of a hardcoded f-string. Also exports `build_target_documents` and `build_document_key_mapping`.
- Modified [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py) — `process_pdf(...)` and `standardize_verification_output(...)` accept an optional `guidelines` param. When supplied, prompt + output grouping are guideline-driven; falls back to legacy hardcoded behavior when absent.
- Modified [python-service/main.py](python-service/main.py) — `/process` endpoint accepts new `guidelines_json` form field and forwards it into the processor. The JobResult translation loop was made generic (iterates all non-`summary` categories in the result).
- Modified [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js) — fetches the guidelines singleton and appends it as `guidelines_json` to the FormData before POSTing to `/process`.

**Effect:** editing a document field in the UI immediately changes what the LLM is asked to extract on the next upload. No restart, no code change.

### 4.3 Phase 3 — Verification Rollups

The customer / vehicle / document verification verdicts (previously hardcoded in `build_verification_status_json`) become admin-editable expression trees with per-outcome remark templates.

**Backend**
- [server/models/VerificationRollups.js](server/models/VerificationRollups.js) — singleton with 3 seeded rollups. Each carries `validIf`, optional `fallbackTo`, `validRemark`, and an ordered `invalidRemarks[]` ladder (first matching `when` wins).
- [server/controllers/verificationRollups.controller.js](server/controllers/verificationRollups.controller.js) — CRUD + freeze + operator-library endpoint.
- [server/routes/verificationRollups.routes.js](server/routes/verificationRollups.routes.js).
- [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js) — additionally fetches rollups and piggybacks them onto `guidelines_json` as `_verification_rollups`.

**Python**
- **New:** [python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py) — expression evaluator supporting 15 operators (logical / document / field / category / multi-doc / record). Exports `apply_rollups(...)`.
- [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py) — after legacy `build_verification_status_json`, overlays the rollup evaluator output when `_verification_rollups` is present. Recomputes `claim_eligibility` from the overlaid customer+vehicle values. Silently falls back to legacy on error.

**Frontend**
- [client/src/pages/VerificationRollupsPage.jsx](client/src/pages/VerificationRollupsPage.jsx) — rollup cards with operator reference, `validIf` / `fallbackTo` JSON textareas, and invalid-remarks ladder editor.

### 4.4 Phase 4 — Claim Eligibilities

Per-claim payout eligibility (retail / loyalty / exchange / corporate) becomes admin-editable — replacing ~600 lines of hardcoded retail/loyalty remark logic that was in the legacy `build_verification_status_json`.

**Backend**
- [server/models/ClaimEligibilities.js](server/models/ClaimEligibilities.js) — singleton with 4 seeded claims. Each has `triggerCondition`, `eligibilityFormula`, `approvedRemark`, ordered `ineligibleRemarks[]`, and `notTriggeredRemark`.
- [server/controllers/claimEligibilities.controller.js](server/controllers/claimEligibilities.controller.js) + [server/routes/claimEligibilities.routes.js](server/routes/claimEligibilities.routes.js).
- [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js) — also embeds `_claim_eligibilities` in `guidelines_json`.

**Python**
- **New:** [python-service/engines/bedrock/eligibility_evaluator.py](python-service/engines/bedrock/eligibility_evaluator.py) — reuses the rollup evaluator's grammar; exports `apply_eligibilities(...)` gated by the current `claim_eligibility` value.
- [python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py) — extended with 5 new operators for eligibility: `field_gt`, `field_gte`, `field_lt`, `field_lte`, `record_field_contains`. Operator library now totals **20 operators**.
- [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py) — after rollup overlay, calls `apply_eligibilities(...)` and merges `<key>_eligibility` and `<key>_claim_remark` fields into the verification result.

**Frontend**
- [client/src/pages/ClaimEligibilitiesPage.jsx](client/src/pages/ClaimEligibilitiesPage.jsx) — claim cards with trigger, formula, and ineligible-remarks ladder. Shares the operator library with the rollups page and highlights the 5 Phase-4 additions.

---

## 5. What is now fully admin-editable (that wasn't upstream)

1. **Document universe** — categories, documents, fields, per-field checks, cross-field checks. *(Stream B, Phase 1)*
2. **Bedrock LLM prompt** — rebuilt from the document universe on every upload. *(Stream B, Phase 2)*
3. **Verification rollups** — customer / vehicle / document verdict formulas + remark ladders. *(Stream B, Phase 3)*
4. **Claim eligibilities** — per-claim payout formulas + trigger conditions + ineligible-remark ladders. *(Stream B, Phase 4)*
5. **Rule schema** — scope dimensions, allowed operators, decisions, outcome sections. *(Stream A, Phases 2–3; not yet wired into the rules editor pending Phase 4)*

Effectively the entire Bedrock extraction + verification + eligibility pipeline is now brand-configurable through Mongo singletons written from admin UIs — zero code change per brand.

---

## 6. What remains from the plans

- **Stream A / Phase 4** — refactor [client/src/pages/RulesEditorPage.jsx](client/src/pages/RulesEditorPage.jsx) (and the sandbox / import path / evaluator guard) to consume `RuleSchemaDefinition` instead of the local hardcoded `OPS` / `DECISIONS` / scope fields. Full task list in [changes/rules_changes.md](changes/rules_changes.md).
- **Stream B / Phase 5 (optional)** — visual expression-tree editor to replace raw JSON textareas on the Rollups and Eligibilities pages; on-page test sandbox against synthetic extractions; config import/export; removal of the legacy `build_verification_status_json` fallback once all deployments have admin configs. Detailed in [changes/document_guidelines_changes.md](changes/document_guidelines_changes.md).
- **Later phases (bulletin ingest, auditor role for uploads)** — untouched from the upstream vision; see [changes/rules_changes.md](changes/rules_changes.md) Phases 5–8.

---

## 7. File-change inventory

### Added — server
- [server/models/RuleSchemaDefinition.js](server/models/RuleSchemaDefinition.js)
- [server/models/DocumentGuidelines.js](server/models/DocumentGuidelines.js)
- [server/models/VerificationRollups.js](server/models/VerificationRollups.js)
- [server/models/ClaimEligibilities.js](server/models/ClaimEligibilities.js)
- [server/controllers/ruleSchema.controller.js](server/controllers/ruleSchema.controller.js)
- [server/controllers/documentGuidelines.controller.js](server/controllers/documentGuidelines.controller.js)
- [server/controllers/verificationRollups.controller.js](server/controllers/verificationRollups.controller.js)
- [server/controllers/claimEligibilities.controller.js](server/controllers/claimEligibilities.controller.js)
- [server/routes/ruleSchema.routes.js](server/routes/ruleSchema.routes.js)
- [server/routes/documentGuidelines.routes.js](server/routes/documentGuidelines.routes.js)
- [server/routes/verificationRollups.routes.js](server/routes/verificationRollups.routes.js)
- [server/routes/claimEligibilities.routes.js](server/routes/claimEligibilities.routes.js)

### Added — client
- [client/src/pages/RuleSchemaPage.jsx](client/src/pages/RuleSchemaPage.jsx)
- [client/src/pages/DocumentGuidelinesPage.jsx](client/src/pages/DocumentGuidelinesPage.jsx)
- [client/src/pages/VerificationRollupsPage.jsx](client/src/pages/VerificationRollupsPage.jsx)
- [client/src/pages/ClaimEligibilitiesPage.jsx](client/src/pages/ClaimEligibilitiesPage.jsx)

### Added — python-service
- [python-service/engines/bedrock/check_library.py](python-service/engines/bedrock/check_library.py)
- [python-service/engines/bedrock/prompt_builder.py](python-service/engines/bedrock/prompt_builder.py)
- [python-service/engines/bedrock/rollup_evaluator.py](python-service/engines/bedrock/rollup_evaluator.py)
- [python-service/engines/bedrock/eligibility_evaluator.py](python-service/engines/bedrock/eligibility_evaluator.py)

### Added — root
- [changes/document_guidelines_changes.md](changes/document_guidelines_changes.md)
- [changes/rules_changes.md](changes/rules_changes.md)
- `prompt.txt`, `startup.txt` (working notes)

### Modified
- [server/server.js](server/server.js) — four new route mounts
- [server/controllers/auditPipeline.controller.js](server/controllers/auditPipeline.controller.js) — embeds guidelines + rollups + eligibilities in `guidelines_json` FormData
- [python-service/engines/bedrock/pdf_processor.py](python-service/engines/bedrock/pdf_processor.py) — guideline-driven prompt + category grouping + rollup overlay + eligibility overlay
- [python-service/main.py](python-service/main.py) — accepts `guidelines_json` form field; generic JobResult flattening
- [client/src/App.jsx](client/src/App.jsx) — four new admin routes
- [client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx) — four new sidebar entries under Configuration
- [client/src/services/api.js](client/src/services/api.js) — API helper functions for all four new resources
