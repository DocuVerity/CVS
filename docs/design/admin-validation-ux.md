# Admin Validation UX

**Date:** 2026-08-23  
**Owner:** Paige  
**Context:** Matt is adding server-side validation to the four admin singleton PUT endpoints. The current admin pages have raw JSON textareas with no client-side validation. When the server rejects, the admin sees a generic 400 error and doesn't know what to fix.

---

## 1. Inline Validation UX

### Principle
Validation happens as the admin types, not just on submit. Every field that has a length cap or character whitelist shows live feedback before the save button is pressed.

### Text Input Fields (label, key, keywords)

**Length counter**
- Show remaining characters below every text input that has a cap (200 chars for label/keywords, presumably same for key).
- Format: `"120 / 200"` in slate-500 when under 80% capacity, amber-600 when 80-95%, rose-600 when ≥96%.
- Counter sits below the input, right-aligned, 11px (text-xs).

**Character whitelist warning**
- Whitelist is `[a-zA-Z0-9 _\-.,:()\/]` for label and keywords.
- When a disallowed character is typed, the input border flashes rose-400 (400ms transition) and a warning appears below: `"Contains unsupported characters. Allowed: letters, numbers, spaces, and _ - . , : ( ) /"` in rose-600 text-xs.
- The warning sits above the length counter, left-aligned.
- The input stays editable — this is a warning, not a block. The server will strip or reject on submit.

**Prompt-injection flag**
- Server regex: `/ignore|system:|assistant:|<\|/i`
- If any of these patterns are detected (case-insensitive), show an inline error below the field: `"Blocked pattern detected. Remove instruction-like language (e.g., 'ignore', 'system:', '<|')."` in rose-600 text-xs.
- The save button is NOT disabled by this flag, but the error stays visible until fixed.
- This check runs on blur, not keystroke-by-keystroke (too aggressive otherwise).

**Newlines and `</` stripping**
- The server strips these silently. Don't show a warning — just accept that the value will be cleaned on save.

---

### JSON Expression Fields (validIf, fallbackTo, triggerCondition, eligibilityFormula, when)

These are the high-risk fields. Current implementation is a `textarea` with onBlur parse. We keep that interaction but add:

**JSON parse error (existing)**
- Already implemented: red border + error message below on parse failure.
- Keep this. Error text should be: `"Invalid JSON. Check brackets and quotes."` (11px, rose-600).

**Operator whitelist warning**
- The server validates that `op` values are in the allowed operator set (20 built-in operators).
- On blur, after successful JSON parse, walk the expression tree and check every `op` field against the allowed list (fetched from `/api/admin/rollup-operator-library` on page load).
- If an unknown operator is found, show below the textarea: `"Unknown operator 'xyz'. See reference below for valid operators."` in amber-600 text-xs.
- Don't block save, but the server will reject.

**Length cap for serialized JSON**
- The server likely has a cap on the full stringified expression (e.g., 2000 chars for a single expression).
- Show a character counter below the textarea: `"850 / 2000"` in slate-500, same color rules as text inputs.
- This counts the stringified JSON length (the value that will be sent to the server), not the pretty-printed textarea content.

**Field reference warnings**
- Expressions can reference document keys and field keys (e.g., `{ op: 'document_valid', args: ['aadhaar_card'] }`).
- On blur, after parse, check if any referenced document/field keys exist in the current schema. If a key is not found, show: `"Referenced document 'xyz' not found. Check spelling or add it in Documents to Check."` in amber-600 text-xs.
- This is a soft warning, not an error — the schema might be saved later.

---

### Array Length Caps

The server enforces:
- Max 200 documents per category (DocumentGuidelines)
- Max 50 fields per document (DocumentGuidelines)
- Max 100 rollups (VerificationChecks)
- Max 100 claims (ClaimApprovals)

**Add button state**
- When the array length hits the cap, disable the "Add X" button and show a tooltip on hover: `"Limit reached (100 / 100). Delete an existing item to add more."`
- The button's disabled state is `opacity-50 cursor-not-allowed` (existing pattern).

**Counter in section header**
- Each section header already shows count (e.g., "Checks (12)"). When approaching the cap (≥90%), turn the count amber-600. At cap, rose-600.

---

### Unique Key Validation

The server requires unique `key` values within each array (scopeDimensions, documents, checks, claims, etc.).

**Duplicate key warning**
- On blur of a `key` input, check if the value already exists in the same array.
- If duplicate, show below the input: `"This key is already used. Keys must be unique."` in rose-600 text-xs.
- Don't block save — let the server reject with a precise error.

---

## 2. Error Mapping (Server Rejection → Admin Message)

Matt's server returns `400` with an array of `{ field, code, message }` on validation failure.

### Error Codes → Admin-Friendly Copy

| Server Code | Admin Message | Where It Shows |
|---|---|---|
| `INVALID_CHAR` | "Contains unsupported characters. Use only letters, numbers, spaces, and _ - . , : ( ) /" | Below the offending field (inline) |
| `TOO_LONG` | "Too long (250 / 200 chars). Shorten this value." | Below the field, replacing length counter |
| `PROMPT_INJECTION` | "Blocked pattern detected. Remove instruction-like language (e.g., 'ignore', 'system:', '<\|')." | Below the field |
| `DUPLICATE_KEY` | "This key is already used in another item. Keys must be unique." | Below the key input |
| `MAX_DOCUMENTS` | "Document limit reached (200). Delete an existing document to add more." | Toast (global) + inline at Add button |
| `MAX_FIELDS` | "Field limit reached (50). Delete an existing field to add more." | Toast (global) + inline at Add button |
| `MAX_ROLLUPS` | "Check limit reached (100). Delete an existing check to add more." | Toast (global) + inline at Add button |
| `MAX_CLAIMS` | "Claim limit reached (100). Delete an existing claim to add more." | Toast (global) + inline at Add button |
| `INVALID_OPERATOR` | "Unknown operator 'xyz'. See the operator reference above." | Below the JSON expression field |
| `MALFORMED_JSON` | "Invalid JSON in expression. Check brackets and quotes." | Below the JSON expression field |
| `MISSING_REQUIRED` | "Required field is empty." | Below the field |
| `UNKNOWN_DOC_REF` | "Referenced document 'xyz' does not exist. Check spelling or add it in Documents to Check." | Below the JSON expression field |
| `UNKNOWN_FIELD_REF` | "Referenced field 'abc' not found in document 'xyz'." | Below the JSON expression field |
| (any other) | `message` from server verbatim | Toast (global) |

### Action to Close Error

All inline errors disappear when:
1. The user edits the field and the condition no longer holds (live validation passes), OR
2. The user saves again and the server accepts.

Toast errors auto-dismiss after 5 seconds (existing behavior).

---

## 3. Server Error Handling

### Response Shape

Matt returns:
```json
{
  "message": "Validation failed",
  "errors": [
    { "field": "documents[2].fields[1].label", "code": "TOO_LONG", "message": "Label exceeds 200 characters" },
    { "field": "checks[5].validIf", "code": "INVALID_OPERATOR", "message": "Unknown operator 'xyz'" }
  ]
}
```

### Client-Side Mapping

**Field path parsing**
- The `field` string uses bracket notation: `"documents[2].fields[1].label"`.
- Parse this to identify the array index and nested property.
- Map it to the corresponding DOM element (the input or textarea with the error).

**Inline error display**
- For each error in the `errors` array:
  1. Parse the field path to find the exact input/textarea.
  2. Add `border-rose-400` to the input.
  3. Inject an error message div below the input: `<div class="text-xs text-rose-600 mt-1">{adminMessage}</div>`.
  4. If the field is inside a collapsed card, auto-expand that card.

**Error state object**
- Store errors in component state as a map: `{ "documents[2].fields[1].label": { code: "TOO_LONG", message: "..." }, ... }`.
- Clear an individual error when the user edits that field and the new value passes client-side validation.

**Toast for global errors**
- If an error can't be mapped to a specific field (e.g., `"isFrozen"` or an unknown field path), show a toast: `toast.error(message)`.

**Scroll-to-first-error**
- After mapping all errors to inline positions, scroll to the first error in document order.
- Use `element.scrollIntoView({ behavior: 'smooth', block: 'center' })`.

---

## 4. Empty / Loading / Error States

### RuleSchemaPage

**Empty state** (no scope dimensions / operators / decisions / outcomes)
- Each tab's table shows: `"No {entity} yet. Add one to define the rule structure."` in slate-400 text-sm, center-aligned in the table body.
- Existing implementation already handles this (see line 208, 351 in RuleSchemaPage.jsx).

**Loading state**
- Existing: spinner + "Loading schema…" in slate-500 (line 94).
- Keep this. Loading only happens on initial page load.

**Error state** (load failure)
- Current implementation shows a toast and leaves the page blank (line 31).
- Add: If load fails, show a centered empty state with a retry button:
  ```
  <div class="flex flex-col items-center gap-4 p-8">
    <AlertTriangle size={32} class="text-amber-600" />
    <div class="text-slate-900 font-semibold">Failed to load schema</div>
    <div class="text-sm text-slate-600">Check your connection and try again.</div>
    <button onclick={load} class="btn-primary">Retry</button>
  </div>
  ```

### DocumentGuidelinesPage

**Empty state** (no documents)
- Existing: shows "No fields. Add one to extract data from this document." for fields table (line 353).
- Add same pattern for documents: if `guidelines.documents.length === 0`, show below the "Add document" button:
  ```
  <div class="text-center p-8 text-sm text-slate-400">
    No documents yet. Add one to tell the system what to look for in each PDF.
  </div>
  ```

**Loading state**
- Existing: spinner + "Loading guidelines…" (line 87).
- Keep this.

**Error state** (load failure)
- Same pattern as RuleSchemaPage: centered error state with retry button.

### VerificationChecksPage (VerificationRollupsPage.jsx)

**Empty state** (no checks)
- Add below the "Add check" button if `config.checks.length === 0`:
  ```
  <div class="text-center p-8 text-sm text-slate-400">
    No verification checks yet. Add one to validate customer, vehicle, or document data.
  </div>
  ```

**Loading state**
- Existing: spinner + "Loading checks…" (line 82).
- Keep this.

**Error state** (load failure)
- Same retry pattern.

### ClaimEligibilitiesPage (ClaimApprovalsPage.jsx)

**Empty state** (no claims)
- Add below the "Add claim" button if `config.claims.length === 0`:
  ```
  <div class="text-center p-8 text-sm text-slate-400">
    No claim eligibilities yet. Add one to define approval rules for each claim type.
  </div>
  ```

**Loading state**
- Existing: spinner + "Loading claim eligibilities…" (line 82).
- Keep this.

**Error state** (load failure)
- Same retry pattern.

---

## 5. Migration Note: Structured Expression Builder

### Current State
The rollup and eligibility expression editors are raw JSON textareas. This works for operators who understand the schema, but it's error-prone and has zero discoverability — an admin doesn't know what operators exist or what arguments they take without looking at the reference panel.

### Long-Term Vision
Replace the JSON textarea with a **structured tree builder** that constructs the expression visually. The interaction:

1. **Root node starts as a dropdown** — admin selects an operator from the allowed list (grouped by category: Logic, Document Checks, Field Checks, Record Checks).
2. **Arguments render as typed inputs** — when admin selects an operator, the UI shows labeled inputs for each argument. For example:
   - `document_valid` → one text input labeled "Document Key" with autocomplete from the Documents to Check list.
   - `and` → a list of nested expression slots (each is itself a tree builder).
   - `field_gt` → three inputs: "Document Key" (autocomplete), "Field Key" (autocomplete from that doc's fields), "Threshold" (number input).
3. **Nested expressions are collapsible cards** — for logic operators like `and` / `or` / `not`, each child is a card with a trash icon to remove. Add button at the bottom to append a new child.
4. **Field/document autocomplete** — when an argument expects a document key or field key, show a dropdown of valid options fetched from the current schema (Documents to Check, fields within that document). Typing filters the list.
5. **Validation is instant** — unknown keys, type mismatches, missing arguments all surface immediately as inline errors. No "JSON parse failed" errors because the output is always well-formed.
6. **JSON export is hidden** — the admin never sees the JSON. It's built behind the scenes. Advanced users can click "View JSON" to expand a read-only textarea showing the compiled expression.

### Why Not Build This Now
Three reasons:
1. **Complexity surface is large** — the operator set has 20+ operators with varying argument shapes (some take arrays, some take nested expressions, some take literals). A generic tree builder that handles all cases is 4-5 days of component work.
2. **Current pages are functional** — the JSON textarea is a known escape hatch. Admins who set up these pages are technical enough to read the operator reference and write JSON. The real users (dealers, auditors) never touch these pages.
3. **Validation unblocks the immediate problem** — Matt's server validation + the inline error mapping in section 3 closes the gap where an admin blindly submits invalid JSON and gets a cryptic 400. Once validation is live, the textarea becomes a "loud but safe" tool.

### Sketch of the Tree Builder (High-Level)

**Component hierarchy:**
```
ExpressionBuilder
  ├─ OperatorSelect (dropdown)
  ├─ ArgumentRow (for each operator argument)
  │   ├─ TextInput (if arg is string/number)
  │   ├─ Autocomplete (if arg is document_key / field_key)
  │   └─ ExpressionBuilder (if arg is nested expression)
  └─ AddChildButton (for logic operators with variable children)
```

**Example: Building `{ op: 'and', args: [{ op: 'document_valid', args: ['aadhaar_card'] }, { op: 'field_gt', args: ['tax_invoice', 'document_retail_amount', 0] }] }`**

1. Admin selects "and" from the root dropdown.
2. UI shows two empty expression slots (because `and` takes an array of children).
3. Admin clicks into slot 1, selects "document_valid".
4. UI renders one text input labeled "Document Key". Admin types "aad", autocomplete shows "aadhaar_card", admin selects it.
5. Admin clicks into slot 2, selects "field_gt".
6. UI renders three inputs: "Document Key" (autocomplete → "tax_invoice"), "Field Key" (autocomplete filtered to fields in tax_invoice → "document_retail_amount"), "Threshold" (number input → "0").
7. The compiled JSON is live-updated in the background. When admin saves, this JSON is sent to the server.

**Interaction for editing:**
- Each operator node is a card with a header showing the operator name and a trash icon to delete it.
- Clicking the card expands it to show arguments.
- For logic operators, the children are vertically stacked cards with draggable handles (for reordering).

**Rollback plan:**
- Keep a "Switch to JSON" toggle at the top of the expression field. If an admin prefers raw JSON (or if the tree builder can't represent a complex expression for some reason), they can opt out and use the textarea.

### Timeline
Tentative: Q2 2027, after the CVS brand pilot is live and we have usage data on how often these pages are edited. If they're truly one-time setup pages (frozen after onboarding), the tree builder is lower priority. If rule editing becomes frequent, it jumps to P0.

---

## The Bet

The bet here is **fail loud, don't fail silent**. The raw JSON textarea is a footgun — one typo and the admin has no idea what broke. Matt's server validation + inline error mapping makes the footgun visible: every mistake is flagged at the field level, and the admin knows exactly what to fix. The tree builder is the long-term answer, but validation buys us time to ship CVS without tripping over bad expressions every week.

---

## Flags

- [needs Matt] Client-side implementation of the inline validation patterns (length counter, character whitelist, prompt-injection detection, duplicate key checks).
- [needs Matt] Error mapping logic to parse server `{ field, code, message }` responses and inject inline errors at the correct DOM nodes.
- [needs Matt] Field path parsing for nested arrays (e.g., `"documents[2].fields[1].label"`) and auto-expand collapsed cards when an error is inside.
