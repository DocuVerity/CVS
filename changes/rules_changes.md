# Rules Section — Progress & Roadmap

**Last touched:** 2026-07-09
**Status:** Phase 1 (partial) + Phase 2 + Phase 3 complete. Phase 4 not started.

---

## The overall vision

Build a per-tenant deployment (separate DB per brand) where the **rule schema** is admin-configurable through the frontend UI — no code changes per brand.

- **Rule schema** = "what a rule looks like for this brand" (scope dimensions, allowed operators, decision types, outcome sections). **Set once during onboarding, rarely edited afterwards.**
- **Rules** = individual policy entries that conform to the schema. **Grow monthly** as new bulletins arrive.
- **Bulletins** = the source PDFs from the OEM. Should eventually be uploaded to the UI and auto-extracted into rules matching the brand's schema. (Later phase.)

Business reality (clarified by user):
- Schema is a one-time setup per brand — no versioning needed
- Rules are append-only monthly — no edit history needed
- Field deletion cascade guard, mandatory test sandbox, rule versioning — all dropped from the plan
- Rule snapshot on records — still valuable, retained for traceability

---

## Phase plan (rules section only)

| Phase | Goal | Status | Effort |
|---|---|---|---|
| **1** | Traceability foundation — rule snapshot on records + source-bulletin tags + impact preview | ⏸ Deferred | ~4-5 days |
| **2** | Rule Meta-Schema backend (Mongoose model, API, evaluator reads from schema) | ✅ **Done** | ~2 weeks |
| **3** | Meta-Schema Builder UI (admin edits schema in browser) | ✅ **Done** | ~2 weeks |
| **4** | Dynamic Rule Editor — the existing rules editor renders from the schema | ❌ **Next up** | ~2 weeks |
| 5 | Bulletin PDF upload + storage plumbing | Not started | ~1 week |
| 6 | Schema-aware bulletin → rule extraction (LLM prompt built from schema) | Not started | ~3 weeks |
| 7 | Review & approve extracted rules (admin sanity-checks before publishing) | Not started | ~2 weeks |
| 8 | Auditor role for bulletin upload | Not started | ~3 days |

Cumulative through Phase 4: ~7 weeks. Through Phase 8: ~14 weeks.

---

## What's been implemented so far

### Backend

**[server/models/RuleSchemaDefinition.js](server/models/RuleSchemaDefinition.js)** — new Mongoose model.

Singleton document. One row in the `ruleschemadefinitions` collection. Schema:

```
{
  singletonKey: "ruleSchema",           // always this — enforces singleton
  scopeDimensions: [
    { key, label, dataType, multiValue }
  ],
  conditionOperators: [
    { key, label, enabled }
  ],
  decisionTypes: [
    { key, label, color }
  ],
  outcomeSections: [
    { key, label, type, description }
  ],
  conditionLogic: "AND_ONLY",           // or AND_OR_GROUPS (future)
  isFrozen: false,                       // admin-controlled freeze switch
  updatedBy: "admin",
  createdAt, updatedAt
}
```

- Exposes `RuleSchemaDefinition.getOrCreate()` — reads-or-seeds the singleton.
- Exposes `RuleSchemaDefinition.STARTER_SCHEMA` — the default values used when seeding.
- Starter seed:
  - **5 scope dimensions:** `model`, `modelYear`, `vehicleYear`, `channel`, `segment` (all string, multiValue)
  - **12 operators:** `eq`, `neq`, `in`, `nin`, `gte`, `lte`, `gt`, `lt`, `regex`, `exists`, `between`, `family_linked` (all enabled)
  - **4 decisions:** `approve` (emerald), `hold` (amber), `reject` (rose), `manual_review` (slate)
  - **4 outcome sections:** `reasonCode` (string), `message` (string), `amounts` (number_map), `requiredDocuments` (string_array)

**[server/controllers/ruleSchema.controller.js](server/controllers/ruleSchema.controller.js)** — new controller.

- `get` — returns the singleton (creates it lazily if missing)
- `update` — updates fields; blocks non-`isFrozen=false` edits when `isFrozen: true`
- `reset` — deletes the doc and re-seeds from `STARTER_SCHEMA`

**[server/routes/ruleSchema.routes.js](server/routes/ruleSchema.routes.js)** — new routes.

- `GET  /api/rule-schema` — protected, any authenticated user
- `PUT  /api/rule-schema` — admin-only, audit-logged
- `POST /api/rule-schema/reset` — admin-only, audit-logged

**[server/server.js](server/server.js)** — added `app.use('/api/rule-schema', require('./routes/ruleSchema.routes'))` alongside the other route mounts.

**Verified working:** ran a script hitting `getOrCreate()` — it created the singleton in Mongo with all defaults populated correctly (5+12+4+4 counts).

### Frontend

**[client/src/services/api.js](client/src/services/api.js)** — added three helpers:
- `getRuleSchema()`
- `updateRuleSchema(patch)`
- `resetRuleSchema()`

**[client/src/pages/RuleSchemaPage.jsx](client/src/pages/RuleSchemaPage.jsx)** — new page component.

Layout:
- Header with "Frozen/Editable" toggle, "Reset to starter" button, "Save schema" button
- Amber banner explaining one-time-setup nature
- Four tabs: Scope Dimensions / Condition Operators / Decision Types / Outcome Sections
- Below tabs: **live JSON preview** showing what a rule *would* look like given the current schema

Behavior:
- Loads schema on mount via `getRuleSchema()`
- Any edit sets `dirty=true` — Save button enables
- Save calls `updateRuleSchema()` and reflects the response
- Freeze toggle calls `updateRuleSchema({ isFrozen })` directly (bypasses the frozen-check via explicit `isFrozen: false` when needed)
- Reset calls `resetRuleSchema()` and clears dirty state
- When frozen, all inputs are `disabled`

Sub-editors for each tab:
- `ScopeDimensionsEditor` — table with add/remove rows, columns for key/label/dataType/multiValue
- `OperatorsEditor` — 12 built-in operators; enabled checkbox + editable label. **Can't add new keys — that requires code.**
- `DecisionsEditor` — table with add/remove, columns for key/label/color (color palette limited to 8 Tailwind hues)
- `OutcomesEditor` — table with add/remove, columns for key/label/type/description; types = `string | number | boolean | date | string_array | number_map`
- `PreviewPanel` — renders a synthetic rule as JSON using the current schema

**[client/src/App.jsx](client/src/App.jsx)** — added route `/admin/rule-schema` → `RuleSchemaPage` (behind `PrivateRoute`).

**[client/src/components/Layout/Layout.jsx](client/src/components/Layout/Layout.jsx)** — added sidebar entry "Rule Schema" (FileText icon) under the Configuration group, right after "Rules".

---

## What is NOT yet done — Phase 4 checklist

Phase 4 is the next chunk of work. Goal: **make the existing rules editor at `/admin/rules` actually consume the schema** instead of hardcoded constants.

### The problem to solve

Right now [client/src/pages/RulesEditorPage.jsx:13-15](client/src/pages/RulesEditorPage.jsx#L13-L15) has hardcoded values:

```js
const OPS = ['eq', 'neq', 'in', 'nin', 'gte', 'lte', 'gt', 'lt', 'regex', 'exists', 'between'];
const DECISIONS = ['approve', 'hold', 'reject', 'manual_review'];
const PIPELINES = ['claims', 'rto'];
```

And [RulesEditorPage.jsx:22](client/src/pages/RulesEditorPage.jsx#L22) hardcodes the 5 scope dimensions:

```js
scope: { model: [], modelYear: [], vehicleYear: [], channel: [], segment: [] }
```

If admin adds a new scope dimension in `/admin/rule-schema` (say `dealerZone`), the rules editor does NOT show it. If admin removes a decision type or disables an operator, the rules editor still shows all of them. **The two pages are disconnected.** Phase 4 connects them.

### Concrete tasks

**1. Load schema in RulesEditorPage.**
- Add `const [schema, setSchema] = useState(null)` at the top of the component.
- On mount, call `getRuleSchema()` and store the result.
- Show a loader while the schema is null.

**2. Replace hardcoded OPS/DECISIONS/PIPELINES with schema-derived values.**
- `OPS` → `schema.conditionOperators.filter(o => o.enabled).map(o => o.key)`
- `DECISIONS` → `schema.decisionTypes.map(d => d.key)`
- Both should also carry display labels for the dropdowns, not just keys.
- `PIPELINES` — leave hardcoded for now (not in current schema; can add later if needed).

**3. Rewrite the scope section to render dynamically.**
- Old: hardcoded 5 inputs.
- New: `schema.scopeDimensions.map(dim => <ScopeInput dim={dim} value={form.scope[dim.key]} onChange={...} />)`.
- If `dim.multiValue`, render a chip/tag input. If not, a single-value input typed per `dim.dataType`.

**4. Rewrite `emptyRule()` to derive its shape from the schema.**
- Iterate `schema.scopeDimensions` to build the empty `scope` object.
- Iterate `schema.outcomeSections` to build the empty `outcome` object with type-appropriate defaults.
- Decision defaults to the first entry in `schema.decisionTypes`.

**5. Rewrite the outcome editor to render per section.**
- Old: hardcoded reasonCode / message / amounts / logic.
- New: `schema.outcomeSections.map(section => <OutcomeEditor section={section} />)`
- Editor renders differently per `section.type`:
  - `string`, `number`, `date`, `boolean` → single input
  - `string_array` → chip/tag input
  - `number_map` → keyed table (row per key, number input for value) — existing "amounts" editor pattern

**6. Update the condition builder's operator dropdown.**
- Options come from `schema.conditionOperators.filter(o => o.enabled)`.
- Display `label`, submit `key`.

**7. Update the condition builder's value input.**
- Type per operator:
  - `in`, `nin`, `family_linked` → chip input (multi-value)
  - `between` → two number inputs
  - `gte`, `lte`, `gt`, `lt` → single number input
  - `exists` → no input (just the field name)
  - `regex` → single string input with monospace font
  - `eq`, `neq` → single input typed to match the field's data type

**8. Test Sandbox — same treatment.**
- Its condition builder shares the same dropdowns; refactor to use the same components.

**9. Import JSON — schema validation on the server side.**
- Add `validateRuleAgainstSchema(rule, schemaDoc)` in a new `server/services/ruleSchemaValidator.js`.
- Call it from [server/controllers/rules.controller.js](server/controllers/rules.controller.js) `create` / `update` / `importJson` handlers.
- Return per-rule error messages when validation fails so the admin sees what's wrong.

**10. Rule evaluator — dynamic operator dispatch.**
- Currently [server/services/ruleEvaluator.js](server/services/ruleEvaluator.js) has a hardcoded switch on operator names.
- Ideally, the evaluator continues to switch (operators are code-backed), but should ONLY apply operators that are enabled in the schema. Guard with `if (!enabledOperators.has(cond.op)) skip rule with warning`.
- This prevents runtime surprises when admin disables an operator but a rule still references it.

### Suggested implementation order

1. Task 1 — load schema
2. Task 4 — rewrite `emptyRule()`
3. Task 2 — schema-derived OPS/DECISIONS
4. Task 3 — dynamic scope inputs
5. Task 5 — dynamic outcome editor
6. Task 6, 7 — condition dropdowns
7. Task 8 — test sandbox parity
8. Task 9 — server-side validator
9. Task 10 — evaluator guard

Then manual E2E: add a scope dimension in `/admin/rule-schema`, save, go to `/admin/rules`, create a rule — the new dimension should appear.

### Files that will be modified in Phase 4

- [client/src/pages/RulesEditorPage.jsx](client/src/pages/RulesEditorPage.jsx) — significant refactor
- **New** `client/src/components/Rules/DynamicScopeInput.jsx`
- **New** `client/src/components/Rules/DynamicOutcomeEditor.jsx`
- **New** `client/src/components/Rules/DynamicConditionBuilder.jsx`
- [server/controllers/rules.controller.js](server/controllers/rules.controller.js) — call the schema validator on create/update/import
- **New** `server/services/ruleSchemaValidator.js`
- [server/services/ruleEvaluator.js](server/services/ruleEvaluator.js) — guard operator dispatch against `enabled` flag

---

## Phase 1 deferred items — bring back later if useful

These were originally in Phase 1 but deferred as low-value against the append-only rules workflow. Retain the mental model though; if any of these bite the user, revisit.

- **Rule snapshot on records** — persist full rule JSON on `record.verificationResult.matchedRuleSnapshot`. Still worth doing before serious audit exposure. **Recommended before production.**
- **Source-bulletin tags on rules** — `sourceBulletinId` + `sourceBulletinLabel` fields. Only useful once Phase 5 lands.
- **Blast-radius preview** — impact-summary button in the rule modal reusing QA brute-force logic. Nice-to-have.
- **Taxonomy JSON textarea → structured form** — user explicitly wanted this parked until bulletin extraction is proven.

---

## Testing / verification checkpoints

**What's confirmed working (as of Phase 3 completion):**
- GET `/api/rule-schema` returns the singleton or seeds it
- PUT `/api/rule-schema` updates fields, blocked when frozen
- POST `/api/rule-schema/reset` re-seeds starter schema
- Frontend page at `/admin/rule-schema` loads, edits, saves, refreshes
- Sidebar navigation entry visible under Configuration
- Live preview reflects edits in real time

**What is NOT yet tested / won't work until Phase 4:**
- Adding a new scope dimension in the schema → **does not appear** in the rules editor at `/admin/rules`
- Disabling an operator in the schema → **still shows** as an option in condition builders
- Adding a custom decision type → **not selectable** in rule outcome dropdowns
- Adding a new outcome section → **not editable** in rule form

That disconnect is the whole point of Phase 4.

---

## When resuming this work

1. Read this file top-to-bottom to reload context
2. Re-verify Phase 3 still works — visit `/admin/rule-schema`, edit + save something
3. Confirm the singleton exists in Mongo:
   ```
   mongosh "mongodb://localhost:27017/claim-platform" --quiet --eval "db.ruleschemadefinitions.findOne()"
   ```
4. Start on Phase 4 Task 1 (load schema in RulesEditorPage)
5. Progress through the checklist in order

---

## Open design questions to think about before Phase 4

None currently blocking. The suggested implementation is straightforward. If any of these come up in Phase 4, note them here:

- Should `PIPELINES` (claims/rto) move into the schema? Currently hardcoded — arguably a brand might have different pipeline names. **Deferred — leave hardcoded for now.**
- Should removing a scope dimension from the schema warn if existing rules reference it? **Yes eventually, but deferred — rule-editing is rare.**
- Should the schema JSON export/import for backup? **Nice-to-have; add if the user asks.**
