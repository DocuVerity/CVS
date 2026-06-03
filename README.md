# CVS — Claim Verification System

A generic, IP-clean platform for verifying vehicle-dealer claim documents and approving payouts based on admin-configurable rules.

A dealer uploads a PDF tied to a chassis number. The system extracts the documents inside (DAN, Tax Invoice, CDDN, KYC, RC, etc.), runs verification (customer/vehicle/document), and applies admin-configurable rules to decide retail/loyalty/corporate/exchange claim outcomes. Two extraction engines, selectable in the admin panel: AWS Bedrock Claude (high cost / high accuracy / no infra) or self-hosted PaddleOCR + Bedrock Vision running on a fleet of EC2 instances the system itself provisions via Terraform.

---

## Table of contents

1. [What this is](#what-this-is)
2. [Status — what's done, what's pending](#status--whats-done-whats-pending)
3. [Architecture at a glance](#architecture-at-a-glance)
4. [Family Relationship Resolution](#family-relationship-resolution)
5. [Repository layout](#repository-layout)
6. [What every module does](#what-every-module-does)
7. [Setup — local development](#setup--local-development)
8. [First-run admin walkthrough](#first-run-admin-walkthrough)
9. [Running tests](#running-tests)
10. [Production deployment](#production-deployment)
11. [Why this exists](#why-this-exists)

---

## What this is

CVS is a generic claim-approval platform for vehicle dealerships. It is the IP-clean rebuild of an internal system that was previously coupled to a single dealer-network's brand vocabulary; this version has every brand-specific string replaced with admin-editable data so the same codebase serves any dealer network with their own document types, payout rules, and lot semantics.

Key capabilities:

- **Two extraction engines**, selectable in the admin panel:
  - **Bedrock**: each uploaded PDF goes to AWS Bedrock Claude in one call. Higher cost, higher accuracy, no infra to operate.
  - **Self-hosted**: PaddleOCR for text extraction + Bedrock Vision for stamp / signature / classification. Lower per-PDF cost. The system itself provisions and operates a fleet of EC2 instances on AWS via Terraform.
- **Admin-configurable rules engine.** Customers define their own field registry, taxonomy (lot types, claim types, customer segments), and payout rules through a UI — no code changes needed when their bulletins change.
- **Two pipelines**: `claims` (sales document verification + payout decisions) and `rto` (registration certificate verification).
- **AES-256-GCM encrypted secrets at rest.** AWS access keys are encrypted with `PLATFORM_MASTER_KEY` (a 32-byte env var); never persisted in plaintext.
- **Append-only audit log** of every admin mutation (engine switch, rule edit, fleet provision, etc.). Required for resale.
- **Built-in System Health page** showing live status of MongoDB, Redis, the Python service, the active engine, fleet instances, and the audit log.

---

## Status — what's done, what's pending

### Done — all build-verified locally

- Phase 0: brand strip, repo scaffold, neutral palette.
- Phase 1: auth + admin shell + tenant scaffolding + admin seed script.
- Phase 2: engine selector + Bedrock path + AES-256-GCM secret store + Python orchestrator.
- Phase 3: rules engine — `Rule` schema, `FieldDefinition`, `PlatformTaxonomy`, evaluator, controllers, UI editor with test sandbox, migration script, **rule parity tests passing 7/7**.
- Phase 4: self-hosted engine port (Paddle text + Bedrock Vision) + Terraform fleet (SQS + IAM + EC2 + S3 artifacts) + SSM-based code push + EC2FleetPage + **cross-engine contract parity tests passing 3/3**.
- Phase 5: Setup wizard + RTO as second pipeline + QA tabs (Brute Force + Sample Testing) + `install.sh` / `install.ps1`.
- Phase 6: Audit log model + middleware + UI panel + System Health page + Packer AMI config + structured JSON logger + correlation IDs.
- UI revamp: design tokens (brand/surface/ink/sidebar), Inter font, depth treatment, sectioned sidebar, gradient login.
- **Family Relationship Resolution**: deterministic resolver (`server/services/familyRelationResolver.js`) for KYC ↔ RC kinship using S/O, W/O, D/O, H/O markers + father's-name reciprocity + address cohabitation. New `family_linked` rule operator. Auditor UI shows a `RelationshipBadge` with hover-evidence. **17 new tests** (11 resolver + 6 operator) wired into `npm test`.
- **Connection page**: bootstrap UI for the admin to point the platform at any MongoDB and Redis instance. Server boots in "needs configuration" mode if `MONGO_URI` / `REDIS_URL` aren't set.

### Pending — needs real infrastructure to validate

These are the things that can't be checked from a development machine without spending real money or spinning up real services:

- **Live `terraform apply`** on a real AWS account. First real provisioning will surface AMI-per-region issues, paddle wheel install quirks, IAM gaps. Budget 1–2 days to debug.
- **Live cross-engine PDF parity** — same PDF through Bedrock and self-hosted, same final decision. Plan calls this NON-NEGOTIABLE before launch. Needs a real Bedrock account, a real EC2 fleet, a real PDF.
- **Five real DCP record fixtures** for the rule parity test. Current 7 tests are synthetic.
- **Bedrock Vision prompt hardening.** The Gemini-to-Claude prompt port assumes clean translation; one full week is budgeted in the plan for benching one extractor at a time.
- **One end-to-end customer onboarding rehearsal** — `install.sh` on a fresh machine, seed admin, configure, upload retail master, dealer uploads PDF, auditor sees decision.
- **Mongo `_redacted` cleanup of legacy fields** on records ingested before brand-strip.
- **Self-hosted live dispatch path** in `auditPipeline.controller.js` returns 501 — only Bedrock has the synchronous /audit/upload path. Self-hosted is async-via-SQS; v1.1 should add a job-id + SSE pattern.

Honest gap from "code-complete" (today) to "first customer install works" — roughly **2–3 weeks of calendar time** when you have AWS access.

---

## Architecture at a glance

```
┌─────────────┐      ┌─────────────┐      ┌─────────────────────────────┐
│   Client    │  →   │   Server    │  →   │   Python service (FastAPI)  │
│ (Vite/React)│      │ (Express)   │      │   engines/bedrock           │
│             │      │             │      │   engines/selfhosted        │
└─────────────┘      └─────────────┘      └─────────────────────────────┘
                            │
                            ↓
                     ┌──────┴──────┐
                     ↓             ↓
                 ┌───────┐    ┌────────┐    ┌──────────────────────┐
                 │ Mongo │    │ Redis  │    │ AWS (Bedrock + EC2)  │
                 └───────┘    └────────┘    │ via Terraform + SSM  │
                                            └──────────────────────┘
```

- **Client** (`client/`): React + Vite + Tailwind + Recharts. Single SPA; admin / auditor / dealer all live under the same React Router tree.
- **Server** (`server/`): Node + Express + Mongoose + Socket.io. Models, routes, controllers, middleware, audit log, EC2 provisioner.
- **Python service** (`python-service/`): FastAPI orchestrator that exposes `POST /process` and dispatches to one of two engines:
  - `engines/bedrock/` — ported verbatim from the original bedrock-only proof-of-concept. One Claude call per PDF.
  - `engines/selfhosted/` — Paddle OCR for text + Bedrock Vision for stamp/signature.
- **Self-hosted workers** (`python-service/workers/sqs_worker.py`): long-running Python daemon that runs on every EC2 instance the platform provisions. Pulls jobs from SQS, processes via the self-hosted engine, posts back to a HMAC-secured webhook on the server.
- **Infra** (`infra/`): Terraform main.tf + user-data + Packer AMI config.

Data flow per dealer upload:

1. Dealer uploads PDF → `POST /api/audit/upload?pipeline=claims|rto`.
2. Server matches the chassis number against `SalesRecord` (or `RTORecord`).
3. Server reads `EngineConfig` to decide engine.
4. **Bedrock path**: server proxies the PDF to `python-service /process` synchronously.
5. **Self-hosted path** (planned for v1.1 sync; SQS-based async exists today): server enqueues to SQS, an EC2 worker processes it and POSTs the result back to the server.
6. Server runs the result through `ruleEvaluator.js` with the active rules + taxonomy.
7. Decision + extracted data is persisted on the matched record.

---

## Family Relationship Resolution

CVS used to compare the claimant's KYC name against the RC owner's name with a string-exact match. That false-rejected legitimate cases the platform now has to handle:

- A spouse claims on the other spouse's vehicle (RC is in *xyz*'s name, claim is filed by *ayz* who is *xyz*'s wife).
- Loyalty earned on vehicle 1 (registered to *xyz*) is consumed on vehicle 2 (bought in spouse *ayz*'s name) — the loyalty-linkage breaks under string-match because the previous-RC-owner ≠ new-RC-owner, even though the household entitlement is intact.

Indian KYC documents carry this information explicitly — Aadhaar's `C/O` field, the `S/O` / `W/O` / `D/O` / `H/O` markers in addresses, and the father's-name on PAN and DL — so we can resolve the relationship deterministically, with no LLM call on the hot path.

### What the resolver consumes

Pulled from `extractedFields` after the engine runs and from the matched master record:

- **Aadhaar:** `name`, `dob`, `gender`, `address`, `care_of`
- **PAN:** `name`, `dob`, `fathers_name`
- **DL / Driving License:** `name`, `dob`, `gender`, `address`, `fathers_name`
- **RC:** `owner_name`, `owner_dob`, `owner_gender`, `owner_fathers_name`, `address`
- **Master record:** `customerName` (the canonical entitlement-holder)

### Inference ladder

The resolver returns the highest-confidence relationship that fired, plus *all* triggered evidence so an auditor sees the full case. From most to least decisive:

| Tier | Confidence | Trigger |
|---|---|---|
| `self` | 0.92–0.99 | Same Aadhaar/PAN/DL number, OR name token-set ratio ≥ 0.95 (boosted to 0.98 if DOB also matches) |
| `spouse` / `parent` / `child` | 0.95 | Explicit kinship marker (`S/O`, `W/O`, `D/O`, `H/O`) on Aadhaar `care_of` or RC owner-name field, with referent name matching the master holder |
| `parent` (reciprocal) | 0.85 | PAN/DL `fathers_name` of claimant matches the master holder's name |
| `child` (reciprocal) | 0.85 | RC `owner_fathers_name` matches the claimant's name |
| `sibling` | 0.75 | Same `fathers_name` on both KYC bundles AND addresses share PIN + ≥ 60% token Jaccard |
| `spouse` (heuristic) | 0.6 | Same address + same surname + opposite gender + age delta ≤ 25y |
| `household_member` | 0.4 | Address cohabitation only |
| `unrelated` | 0.2 | Names diverge cleanly with no other signals |
| `unknown` | 0 | KYC bundle missing or insufficient |

The verdict is persisted on the matched record as `relationshipVerdict: { relationship, confidence, evidence[] }` and surfaced as a coloured `RelationshipBadge` in the auditor's record-detail drawer.

### The `family_linked` rule operator

Admins decide what counts as "close enough" through the existing rules engine — no relationship → payout-type binding is hardcoded. A new condition operator `family_linked` is registered in [`server/services/ruleEvaluator.js`](server/services/ruleEvaluator.js) and added to the `Rule` `op` enum.

A rule conditioning on relationship looks like this:

```json
{
  "name": "loyalty-self-or-spouse",
  "pipeline": "claims",
  "priority": 10,
  "conditions": [
    { "field": "relationship", "op": "family_linked", "value": ["self", "spouse"] },
    { "field": "relationshipConfidence", "op": "gte", "value": 0.85 }
  ],
  "outcome": {
    "decision": "approve",
    "reasonCode": "FAMILY_LINKED",
    "amounts": { "loyalty": 7000 }
  }
}
```

`relationship` and `relationshipConfidence` are injected into the rule-evaluator's `extractedFields` view *before* evaluation, so they compose with every other condition operator (combine with `gte` for confidence floors, with scope filters by model/year, etc.).

### Failure semantics

- `unknown` is the safe default when KYC fields aren't in the extracted bundle — it never auto-approves and never auto-rejects. Admin rules decide whether `unknown` falls through to legacy string-match, routes to manual review, or rejects.
- The resolver is a *pre-filter* on the rule engine, not a replacement for it. If no rule fires, the existing lot-action fallback (`taxonomy.lotActionMap[lotType]`) still applies.
- The verdict is computed once per upload and persisted with the record. Re-running the rules engine (e.g. via the QA Brute Force tab) re-uses the stored verdict — no re-extraction needed.

### Tests

The resolver and the operator are covered by two new test files, both wired into `npm test`:

- `server/tests/familyRelationResolver.test.js` — 11 tests covering self / spouse via W/O / spouse via H/O reciprocal / parent via S/O / parent via father-name reciprocity / sibling / household / address-only / unknown / unrelated / cross-spouse loyalty.
- `server/tests/ruleEvaluatorFamilyLinked.test.js` — 6 tests covering operator registration, allow-list pass/miss, `unknown` behaviour, and confidence-floor composition.

---

## Repository layout

```
claim-platform/
├── README.md                       this file
├── client/                         React + Vite frontend
│   ├── src/
│   │   ├── pages/                  21 pages (admin / auditor / dealer)
│   │   ├── components/Layout/      sectioned sidebar + sticky header
│   │   ├── context/                AuthContext + (no-op) BrandContext
│   │   └── services/api.js         axios wrapper + 50+ helpers
│   ├── tailwind.config.js          design system: brand/surface/ink/sidebar tokens
│   └── vite.config.js
├── server/                         Node + Express backend
│   ├── server.js                   Express + Socket.io + Redis adapter + rate limiter
│   ├── config/
│   │   ├── env.js                  Zod-validated env (Mongo/Redis optional)
│   │   ├── db.js                   resilient Mongo connect (warns instead of exits)
│   │   ├── dbListener.js           SpringVerify threshold listener (legacy)
│   │   └── changeStream.config.js  whitelist of collections that emit live events
│   ├── controllers/                21 controllers (see "What every module does")
│   ├── routes/                     20 route files
│   ├── middleware/
│   │   ├── auth.middleware.js      JWT + role checks
│   │   ├── auditLog.middleware.js  append-only admin-action capture
│   │   ├── requestContext.middleware.js   X-Correlation-Id per request
│   │   ├── authorizeBrand.js       legacy compat → tenant no-op
│   │   └── tenantScope.js          re-export of authorizeBrand
│   ├── models/                     12 Mongoose models
│   ├── services/                   ec2Provisioner, ruleEvaluator, secretStore, logger…
│   ├── scripts/
│   │   ├── seedAdmin.js            npm run seed
│   │   └── migrateRulesFromBulletinJson.js   npm run migrate-rules
│   └── tests/
│       ├── ruleEvaluator.test.js          7 tests
│       └── crossEngineParity.test.js      3 tests
├── python-service/                 FastAPI extraction service
│   ├── main.py                     dispatcher (Bedrock vs selfhosted)
│   ├── engines/
│   │   ├── bedrock/                ported from original bedrock_services
│   │   └── selfhosted/
│   │       ├── visual_classifier.py    Bedrock Vision (replaces Gemini)
│   │       └── pipeline.py             Paddle text + visual classifier
│   ├── workers/
│   │   ├── sqs_worker.py           the daemon that runs on each EC2 instance
│   │   ├── expected.json           target output for smoke test
│   │   └── requirements.txt        pinned wheels for the worker venv
│   ├── qa/random_sampler.py        N-row random sample generator
│   ├── march_26_rules.seed.json    164-rule starter pack (importable in admin UI)
│   └── requirements.txt
├── shared-schemas/                 JSON Schema contracts shared by Node + Python
│   ├── engine_config.schema.json
│   ├── job.schema.json
│   └── rule.schema.json
├── infra/
│   ├── terraform/
│   │   ├── main.tf                 SQS + IAM + EC2 + S3 artifacts bucket
│   │   └── user-data.sh.tpl        EC2 boot script (poppler + python + systemd unit)
│   ├── packer/
│   │   ├── worker.pkr.hcl          custom AMI bake (paddle + poppler preinstalled)
│   │   └── README.md
│   └── scripts/pull_and_start_worker.sh   SSM-driven code push
└── setup/
    ├── install.sh                  Linux / macOS installer (idempotent)
    ├── install.ps1                 Windows PowerShell installer
    └── README.md
```

---

## What every module does

### Server controllers (`server/controllers/`)

| File | Purpose |
|---|---|
| `system.controller.js` | **Bootstrap connectivity.** `GET /api/system/status` (no auth) returns Mongo + Redis liveness; `POST /api/system/connect` accepts `{mongoUri, redisUrl}`, validates each by attempting a real connection, persists to `server/.env`, hot-reconnects Mongo. Lets the admin point the platform at any DB without re-deploying. |
| `auth.controller.js` | `POST /api/auth/login` `/refresh` `/logout` `/register`. JWT access + HttpOnly refresh cookie. |
| `auditor.controller.js` | Admin-only CRUD over auditor users. |
| `dealer.controller.js` | CRUD for dealer master + Excel import. |
| `setup.controller.js` | Drives the 6-step setup wizard's persistent state. |
| `engineConfig.controller.js` | Singleton `EngineConfig` — engine choice (bedrock / selfhosted), AWS credentials (encrypted), Bedrock model IDs, fleet metadata. Hard-gated switch (cannot select selfhosted unless `fleetStatus === 'ready'`). |
| `auditPipeline.controller.js` | The hot path — receives a dealer's PDF upload, dispatches to the active engine, runs the rule evaluator, persists the verdict on the matched record. Supports both `claims` and `rto` pipelines via `?pipeline=` query. |
| `rules.controller.js` | CRUD over the `Rule` collection + reorder + import/export JSON + `POST /api/rules/test` test-sandbox. |
| `fieldDefinition.controller.js` | CRUD over the `FieldDefinition` registry — drives the rules editor's condition-builder dropdowns. |
| `taxonomy.controller.js` | Singleton `PlatformTaxonomy` — `lotTypes`, `claimTypes`, `lotActionMap` (e.g. `{first: hold, final: reject}`). What replaces hardcoded brand vocabulary. |
| `ec2.controller.js` | Fleet management — `POST /api/ec2/provision` and `/decommission` (admin-only); `POST /api/ec2/job-result` and `/heartbeat` (HMAC-secured worker callbacks); `GET /api/ec2/fleet` for the UI to poll fleet liveness. |
| `qa.controller.js` | Two QA endpoints. **Brute Force**: re-runs the rule evaluator across the entire dataset (read-only) so an admin can preview the impact of a rule change. **Sample Testing**: spawns `python-service/qa/random_sampler.py` to grab N random rows from an uploaded Excel. |
| `audit.controller.js` | `GET /api/audit-log` — admin-only listing of every mutating action. |
| `health.controller.js` | `GET /api/health/full` — full system status (Mongo, Redis, Python service, engine, fleet, counts, last 50 audit entries). |
| `salesRecord.controller.js` | Sales records — list, create, update, delete, **Excel import** (the retail master upload), **PDF export**. The brand-coupled column headers were replaced with generic `Retail Rule Amount` etc. |
| `claimsRecord.controller.js`, `rtoRecord.controller.js`, `finalRecord.controller.js` | Same shape as sales but for the claims / RTO / final-lot collections. |
| `documentAccess.controller.js` | S3 presigned-URL upload for dealer PDF documents. |
| `verificationController.js` | Optional SpringVerify integration (lazy — disabled if `SPRING_VERIFY_API_KEY` is unset). |
| `ultimatum.controller.js` | Sends a 15-day deadline ultimatum to a dealer for missing submissions. |

### Server services (`server/services/`)

| File | Purpose |
|---|---|
| `secretStore.js` | AES-256-GCM `encrypt()` / `decrypt()` rooted in `PLATFORM_MASTER_KEY`. Only place plaintext AWS keys live, briefly, before each boto3 call. |
| `ruleEvaluator.js` | The core decision engine. Pure function `evaluate({extractedFields, record, lotType, pipeline}, taxonomy, rules)` — filters enabled rules, sorts by priority, returns first scoped + condition-matched winner. Falls back to `taxonomy.lotActionMap[lotType]` when no rule matches. |
| `ec2Provisioner.js` | Drives `terraform apply / destroy`, zips + uploads worker bundle to S3, calls SSM `SendCommand` to `pull_and_start_worker.sh` on every instance, polls until ready. |
| `logger.js` | Zero-dep structured JSON logger. Child loggers for component scoping. |
| `cronJobs.js` | Daily midnight job that auto-rejects records past their `deadline2ndLot`. |
| `changeStream.service.js` | Mongo change-stream → Socket.io fanout for live UI updates. |
| `s3.service.js` | S3 upload helper for dealer PDFs. |
| `claimVerificationService.js` | Legacy in-Node rule evaluator — kept for back-compat; superseded by `ruleEvaluator.js`. |
| `claimsAutomation.service.js`, `rtoAutomation.service.js`, `statusAutomation.service.js` | Legacy auto-status-progression helpers. Will be replaced by data-driven rules in v1.1. |
| `verificationTrigger.service.js`, `completeness.service.js`, `springVerify.service.js`, `ultimatum.service.js` | Existing helpers; documented in code. |
| `aws.service.js` | Generic AWS SDK wrapper. |

### Server middleware (`server/middleware/`)

| File | Purpose |
|---|---|
| `auth.middleware.js` | `protect` (JWT verify) and `checkRole(...roles)`. |
| `auditLog.middleware.js` | Wraps `res.end`, captures actor + redacted request body, fire-and-forget DB write. Wired into every mutating admin route. |
| `requestContext.middleware.js` | Per-request UUID assigned to `req.cid` and echoed in `X-Correlation-Id` response header. |
| `authorizeBrand.js` / `tenantScope.js` | Legacy-compatible no-op tenant scoping. Sets `req.brandFilter = {}` for admins/auditors and `{dealerCode}` for dealers, so existing query spreads keep working. |

### Server models (`server/models/`)

| File | Purpose |
|---|---|
| `User`, `Dealer` (in `index.js`) | Auth + dealer master. Roles: admin / auditor / dealer. |
| `SalesRecord`, `ClaimsRecord`, `RTORecord`, `FinalRecord` | The four record types per pipeline. |
| `Rule` | Admin-configurable payout rules — `scope`, `conditions[]`, `outcome.{decision, amounts, logic}`, `effectiveFrom/To`. |
| `FieldDefinition` | Registry of valid extracted-field keys (drives rules-editor dropdowns). |
| `PlatformTaxonomy` | Singleton — `lotTypes`, `lotActionMap`, `claimTypes`, `customerSegments`. The thing that replaces hardcoded brand vocabulary. |
| `EngineConfig` | Singleton — engine choice, encrypted AWS creds, Bedrock model IDs, fleet status. |
| `Ec2ProvisionJob` | Append-only log of fleet provision/decommission attempts (UI tails this). |
| `SetupState` | Singleton tracking which setup-wizard steps are complete. |
| `AuditLog` | Append-only admin-action log. |
| `Bulletin` | Source documents that rules were extracted from (legacy). |

### Python service (`python-service/`)

| File | Purpose |
|---|---|
| `main.py` | FastAPI dispatcher. `POST /process` reads `engine` from form-data, lazy-imports the right pipeline, returns the standardized `JobResult` shape (`shared-schemas/job.schema.json`). |
| `engines/bedrock/pipeline.py`, `pdf_processor.py` | Single-Claude-call extraction. Standardizes per-document output into `vehicle_documents` / `kyc_documents` / etc. |
| `engines/bedrock/claim_approver.py` | Legacy approver — kept for the bedrock-side smoke path; final approval now lives in `server/services/ruleEvaluator.js`. |
| `engines/bedrock/extraction_service/` | 8 per-document extractors (DAN, Tax Invoice, CDDN, CEDN, Aadhaar, PAN, DL, corporate). |
| `engines/selfhosted/visual_classifier.py` | Bedrock-Vision page classifier + tax-invoice continuation detector (the Gemini replacement). |
| `engines/selfhosted/pipeline.py` | Paddle OCR text → visual classify → re-stitch continuations → emit `JobResult`. |
| `workers/sqs_worker.py` | Long-running daemon for self-hosted EC2 instances. Polls SQS, downloads PDF from S3, runs `engines/selfhosted/pipeline.py`, posts back via HMAC-signed webhook. |
| `qa/random_sampler.py` | The Sample Testing tab's helper. |

### Client pages (`client/src/pages/`)

| File | Purpose |
|---|---|
| `LoginPage.jsx` | Fresh modern login with gradient blob bg. |
| `ConnectionPage.jsx` | **Bootstrap UI.** Form for MongoDB URI + Redis URL. Renders fullscreen as a hard-gate before login when the system is unconfigured; also reachable post-config at `/admin/connection`. |
| `DashboardPage.jsx` | Live counts + recharts (bar by status / by model, pies for retail/loyalty/corporate/exchange claim status). Powered by `/api/analytics`. |
| `SetupPage.jsx` | 6-step setup wizard with auto-derived completion. |
| `EngineConfigPage.jsx` | Two-card engine picker (Bedrock vs Self-hosted) + AWS-creds form + Validate (STS GetCallerIdentity). |
| `Ec2FleetPage.jsx` | Provision/decommission wizard, instances table with heartbeat, recent-runs log. Polls `/api/ec2/fleet` every 8s. |
| `RulesEditorPage.jsx` | Three sub-tabs: Rules (drag-orderable, condition builder, test sandbox, import/export JSON), Field Definitions, Taxonomy. |
| `AuditorsPage.jsx`, `DealersPage.jsx` | CRUD over auditor / dealer users. |
| `UploadDataPage.jsx` | Retail master Excel import. |
| `FirstLotReviewPage.jsx`, `FinalReviewPage.jsx`, `AllReviewPage.jsx` | The auditor's review queues for the document-verification pipeline. Same pattern repeats for `Claims*ReviewPage.jsx` and `RTO*ReviewPage.jsx`. |
| `QAPage.jsx` | Two tabs — Brute Force (re-run rules across dataset) + Sample Testing (random N-row Excel). |
| `SystemHealthPage.jsx` | Live status of every backing service + last 50 audit-log entries. Polls `/api/health/full` every 15s. |

### Client design system

`client/tailwind.config.js` exposes 4 token families:
- **`brand`** — single configurable accent. Tweak this once to rebrand.
- **`surface`** — `base` (page bg), `card`, `muted`, `border`, `border-soft`.
- **`ink`** — `900` / `700` / `500` / `400` / `300`.
- **`sidebar`** — `bg`, `fg`, `muted`, `accent`, `border`.

`client/src/index.css` defines `.input`, `.btn`, `.btn-primary/secondary/danger/ghost`, `.card`, `.pill-emerald/amber/rose/slate/brand` primitives so the same look-and-feel applies everywhere.

---

## Setup — local development

### Prerequisites

- **Node.js 20+**
- **Python 3.11+**
- **MongoDB 6+** running locally (or any reachable URI)
- **Redis 6+** running locally (or any reachable URL; Memurai works on Windows)
- **Terraform 1.5+** (only needed if you'll provision a self-hosted EC2 fleet)

### Quick start

```bash
# 1. Run the installer (idempotent — re-running is safe)
bash setup/install.sh                       # Linux / macOS
# or
powershell -ExecutionPolicy Bypass -File setup/install.ps1   # Windows

# 2. Seed the admin user
cd server
ADMIN_USERNAME=admin ADMIN_PASSWORD='your-strong-password' npm run seed
cd ..

# 3. Start the python service
cd python-service
.venv/bin/python main.py                    # macOS/Linux
# or
.venv/Scripts/python main.py                # Windows
# (defaults to http://localhost:5500)

# 4. Start the Node server (separate shell)
cd server
npm start                                   # http://localhost:5000

# 5. Start the React client (separate shell)
cd client
npm run dev                                 # http://localhost:5173
```

If `MONGO_URI` or `REDIS_URL` aren't in `server/.env` when the server starts, it boots in **needs-configuration** mode. Open the client and you'll see the **Connection** screen first — paste the URIs there and they get tested, persisted to `.env`, and Mongo hot-reconnects (Redis needs a server restart).

### Environment variables

The installer generates `server/.env` with safe defaults. The variables it creates:

| Var | Required? | Purpose |
|---|---|---|
| `NODE_ENV` | yes | `development` / `production` / `test` |
| `PORT` | yes | server port (default 5000) |
| `MONGO_URI` | optional | wired in via Connection page if missing |
| `REDIS_URL` | optional | wired in via Connection page if missing |
| `JWT_SECRET` | yes (≥32 chars) | access-token HMAC |
| `JWT_REFRESH_SECRET` | yes (≥32 chars) | refresh-token HMAC |
| `PLATFORM_MASTER_KEY` | yes (64 hex chars = 32 bytes) | AES-256-GCM root for encrypted secrets |
| `CLIENT_URL` | yes | CORS allowlist for the client origin |
| `PYTHON_SERVICE_URL` | yes | where the Node side reaches the Python orchestrator |
| `NODE_PUBLIC_URL` | yes (when self-hosted) | the URL workers use to POST results back |

**Do not delete `PLATFORM_MASTER_KEY` after you've encrypted secrets with it.** All AWS credentials in Mongo become unreadable without it. The installer generates it once and never overwrites.

---

## First-run admin walkthrough

After `npm run seed` and the three services running:

1. **`http://localhost:5173`** → if Mongo/Redis aren't configured, you land on the Connection page first. Paste the URIs.
2. **Log in** as the admin you seeded.
3. **`/admin/setup`** — 6-step wizard. Each step links to the page that completes it.
4. **`/admin/engine`** — pick Bedrock or Self-hosted. Save AWS credentials (encrypted at rest with the master key). Click **Validate** to confirm the keys work via STS GetCallerIdentity.
5. **(If Self-hosted)** **`/admin/fleet`** — set fleet size + instance type, click Provision. Terraform runs in the background; the page polls until status is `ready`.
6. **`/admin/upload-data`** — upload your retail master Excel.
7. **`/admin/rules`** — either click **Import JSON** with `python-service/march_26_rules.seed.json` for the 164-rule starter pack, or build rules from scratch in the UI.
8. **Switch role to dealer** (or use the dealer login flow). Upload a PDF tied to a chassis number → the system runs the engine + rule evaluator + persists the decision on the matched record.
9. **`/admin/qa`** — click **Run brute force** to preview how the current rules decide every record in the dataset.
10. **`/admin/health`** — live monitoring of all backing services + the audit log of every action you just took.

---

## Running tests

```bash
cd server
npm test                                # 27 tests: rule evaluator (7) + cross-engine parity (3) + family resolver (11) + family_linked operator (6)
```

The rule-evaluator tests are the **non-negotiable Phase 3 gate** — they verify that the new data-driven evaluator produces the same decision as the old hardcoded approver across the lot fallback / scope / priority / disabled-rule / `in`-operator / out-of-scope cases.

The cross-engine parity tests are the **non-negotiable Phase 4 gate** — they verify that both engines emit the same JobResult shape and that the rule evaluator yields the same decision regardless of which engine produced the input.

Live PDF cross-engine parity (the same PDF processed by Bedrock and Self-hosted) is gated at the launch step and runs against a real fleet.

---

## Production deployment

### Option A: single VM, Bedrock engine

Smallest viable production. One VM running Node + Python + Mongo + Redis. Bedrock engine handles all extraction; no EC2 fleet to operate.

1. Provision a Linux VM (4 vCPU / 8 GB RAM is comfortable).
2. Install Node 20, Python 3.11, MongoDB, Redis, nginx.
3. `git clone` this repo, `bash setup/install.sh`.
4. Edit `server/.env` for production values (real `CLIENT_URL`, real Mongo URI, etc.).
5. Use `pm2` or `systemd` to run server, python-service, and the client (`vite preview` or pre-built `dist/` served by nginx).
6. Point an nginx vhost at the client `dist/` for `/`, the server for `/api`, and the python-service for any direct calls if needed.

### Option B: self-hosted engine on a fleet

Adds ~30–60 min to first deploy.

1. Same as Option A.
2. **Optionally bake the custom AMI** — see `infra/packer/README.md`. Cuts cold-boot from 10–15 min to ~90 s.
3. In the admin UI, switch to Self-hosted, set fleet size, click Provision. The platform shells out to Terraform (which needs to be on the server's PATH), provisions everything, pushes the worker bundle via SSM, runs a smoke test, marks the fleet ready.
4. Decommission the same way — confirmation modal → Terraform destroy → all instances + queues + IAM role + S3 bucket are gone.

### Backup

- Mongo: `mongodump` of the `claim-platform` database (or whatever the URI points to).
- The audit log is in the same database.
- The encrypted AWS credentials in `EngineConfig.aws.*Ciphertext` are useless without `PLATFORM_MASTER_KEY` — back that env var up separately, somewhere safe.

---

## Why this exists

The platform was originally built brand-coupled (every model, route, page hardcoded a single dealer network's vocabulary). This rebuild:

1. **Removes IP coupling** — every brand string (`Skoda`, `VW`, `Tactical`, `MSME`, `SAVWIPL`, etc.) is gone from source. Customer-specific vocabulary now lives in `PlatformTaxonomy` and `Rule` documents that the admin edits.
2. **Adds the engine selector** — the same platform can be run on AWS Bedrock (turn-key, expensive) or self-hosted EC2 (cheaper, more ops).
3. **Adds admin-configurable rules** — payout logic that used to require a code change is now an edit in the rules editor.
4. **Adds first-class operability** — audit log, system health page, structured logs with correlation IDs, an installer that generates secrets on first run, and a Connection page that lets the admin point the platform at any Mongo / Redis without re-deploying.

The plan is at `~/.claude/plans/ok-for-phase-two-steady-nygaard.md` (in the developer's working environment) — six phases (0 through 6) plus a UI revamp pass. All seven phases are code-complete and build-verified locally; the gap to a production install is real-AWS validation work.
