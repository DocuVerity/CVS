# CVS - Deploy Readiness Runbook

**Audience:** the operator (Asmit or a rotation of one) shipping the post-kenway hardening pass to production.
**Sister docs:**
- `docs/ops/manual-qa-attack-plan.md` - human-executed pentest / regression runbook.
- `CHANGES_SUMMARY.md` - what changed from upstream (data-driven pipeline).
- `changes/rules_changes.md`, `changes/document_guidelines_changes.md` - stream histories.

**Not a general "how to run CVS" doc.** This is the single-shot go/no-go checklist for taking the LvP -97.0 codebase, applying Matt's + Frank's + Randy's hardening deltas, and landing it in prod without waking anyone at 3am.

**Pre-condition to reading further:** Matt's and Frank's PRs must be merged. If they are not, stop and hand back to the orchestrator - do not attempt to deploy any state that is a merge of "old prod" and "half-applied hardening."

---

## 0. TL;DR go / no-go gate

Ship only when **every** box below is checked. Any unchecked = no-go. No exceptions, no "we'll fix it in prod."

- [ ] `PYTHON_SERVICE_TOKEN` set on BOTH Node and Python service. Values match byte-for-byte.
- [ ] `PLATFORM_MASTER_KEY` unchanged from the value that encrypted the AWS creds in Mongo. If rotated, engine config must be re-entered first.
- [ ] `JWT_SECRET` and `JWT_REFRESH_SECRET` rotated on THIS deploy (see section 5 for why).
- [ ] `.env` is not in the git working tree (`git ls-files server/.env` returns empty). If it ever was, section 2 rotation applies.
- [ ] CORS regex is a fixed allowlist, not `/\.vercel\.app$/` or `/cvs-.*\.vercel\.app$/`. Exact origins listed in section 4.
- [ ] Refresh token bcrypt-hash migration accepted as one-way. Every existing user gets logged out on deploy. Support / comms lined up.
- [ ] Staging deploy completed the full section 8 smoke suite. Timestamped run attached to the release ticket.
- [ ] Rollback command tested on staging within the last 24h (section 7).
- [ ] Budget alerts on the AWS account at 50 / 80 / 100% of monthly cap. This is not "nice to have." See section 9.

---

## 1. Env vars introduced or changed by the hardening pass

**Legend:**
- `required` - `yes` = server refuses to boot (or refuses to serve `/process` in Python's case); `no` = optional, degrades a feature but does not crash.
- `where read` - the file that reads `process.env.<VAR>` at runtime. Matters for restart semantics.
- `rotation` - how often to rotate this in normal operation, plus the blast radius if compromised.

### 1.1 New in hardening

| VAR | required | default | where read | rotation guidance |
|---|---|---|---|---|
| `PYTHON_SERVICE_TOKEN` | yes (both sides) | none (fail-closed) | Node: `server/controllers/auditPipeline.controller.js` (per-request); Python: `python-service/main.py` (boot + per-request compare) | 90 days. Rotate any time. Requires simultaneous restart of Node AND Python service or the interval between old-token-removed and new-token-picked-up will 401 every upload. |
| `BEDROCK_TEXT_MODEL_ID` | no | `global.anthropic.claude-opus-4-7` | Python: `python-service/engines/bedrock/pdf_processor.py` (arg from `text_model_id` form field; env override for local dev) | rotate whenever AWS changes the model ID or a cheaper option is validated. Push through staging first - model change without regression is not free. |
| `BEDROCK_VISION_MODEL_ID` | no | `global.anthropic.claude-opus-4-7` | Python: `python-service/engines/selfhosted/visual_classifier.py` | same as above. |
| `NODE_SERVICE_ORIGIN` | yes (in prod) | `http://localhost:5000` | Python: `python-service/main.py` (CORS `allow_origins`) | tie to the Node server's public origin. If Node moves behind a new load balancer, update this or CORS starts failing. |
| `PYTHON_SERVICE_BIND_HOST` | no | `127.0.0.1` | Python: `python-service/main.py` | leave as `127.0.0.1` if Python and Node are colocated. Set to `0.0.0.0` ONLY when Node reaches Python across a network (private subnet). If set to `0.0.0.0`, section 4 CORS + a firewall rule become mandatory. |
| `PYTHON_SERVICE_PORT` | no | `5500` | Python: `python-service/main.py` | change only if 5500 is taken. Node's `PYTHON_SERVICE_URL` must reflect the same port. |

### 1.2 Existing vars, semantics unchanged but re-confirmed

| VAR | required | default | where read | rotation guidance |
|---|---|---|---|---|
| `NODE_ENV` | yes | `development` | `server/config/env.js` (zod validated) | must be `production` in prod. Toggles `helmet` CSP + `morgan` combined-format logs + `cookie.secure`. |
| `PORT` | yes | `5000` | `server/config/env.js` | rotate never; document in `docs/env.md`. |
| `MONGO_URI` | optional at boot, mandatory in steady-state | none | `server/config/env.js` + `server/config/db.js` | 90 days for the credentials portion of the URI. Rotate at the provider (Atlas / self-hosted user). Rolling: create new user, update env, restart, disable old user. Zero downtime. |
| `REDIS_URL` | optional at boot, mandatory for rate limiting + socket.io scale-out | none | `server/config/env.js` + `server/server.js` | 90 days. Socket.io adapter is bound at boot - rotating URL requires a full server restart, not hot-reload. |
| `JWT_SECRET` | yes (>=32 chars) | none | `server/config/env.js`, `server/middleware/auth.middleware.js`, `server/controllers/auth.controller.js` | ROTATE ON THIS DEPLOY (see section 5). After that, 90 days. Rotation logs out all users. |
| `JWT_REFRESH_SECRET` | yes (>=32 chars) | none | same | ROTATE ON THIS DEPLOY. After that, 90 days. Rotation invalidates all refresh tokens. |
| `JWT_ACCESS_EXPIRES` | no | `15m` | `server/config/env.js` | policy decision, not a secret. |
| `JWT_REFRESH_EXPIRES` | no | `7d` | `server/config/env.js` | policy decision. |
| `PLATFORM_MASTER_KEY` | yes (64 hex = 32 bytes) | none | `server/services/secretStore.js` | DO NOT ROTATE without a re-encryption plan. Rotating this bricks the AWS credentials in `EngineConfig.aws.accessKeyIdCiphertext` / `secretAccessKeyCiphertext`. If rotation is genuinely required, the flow is: export decrypted values in-memory with old key, swap env, re-save engine config to re-encrypt, restart. Section 2 has the runbook. |
| `AWS_S3_BUCKET` / `S3_BUCKET_NAME` | for S3 uploads | none | `server/controllers/system.controller.js`, `server/services/s3.service.js` | rotate the bucket only via migration. Credentials rotate separately. |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | for S3 direct | none | `server/config/env.js`, `system.controller.js` | 90 days. Two-key overlap: provision new IAM key, update env, redeploy, wait for propagation, revoke old. |
| `AWS_REGION` | no | `ap-south-1` | `server/config/env.js` | rotate never in-place. |
| `CLIENT_URL` | yes | `http://localhost:5173` | `server/config/env.js`, `server/server.js` CORS | update on frontend origin change. Section 4 enumerates all origins. |
| `PYTHON_SERVICE_URL` | yes | `http://localhost:5500` | `server/controllers/auditPipeline.controller.js` (module-level default at require-time) | if this changes the Node process needs a restart - it is read at module load, not per-request. |
| `NODE_PUBLIC_URL` | yes when self-hosted engine is used | none | `server/services/ec2Provisioner.js` | must be reachable from worker EC2s. |

### 1.3 Prod `.env` template (server side, copy-paste)

Every value is a placeholder - fill from your secrets manager before deploy.

```env
NODE_ENV=production
PORT=5000

MONGO_URI=mongodb+srv://<user>:<pass>@<cluster>/cvs?retryWrites=true&w=majority
REDIS_URL=rediss://:<pass>@<host>:<port>

JWT_SECRET=<64-hex-generated-fresh-for-this-deploy>
JWT_REFRESH_SECRET=<64-hex-generated-fresh-for-this-deploy>
JWT_ACCESS_EXPIRES=15m
JWT_REFRESH_EXPIRES=7d

PLATFORM_MASTER_KEY=<64-hex-existing-do-not-regenerate>

AWS_S3_BUCKET=<prod-bucket>
S3_BUCKET_NAME=<prod-bucket>
AWS_ACCESS_KEY_ID=<least-priv-key>
AWS_SECRET_ACCESS_KEY=<least-priv-secret>
AWS_REGION=ap-south-1

CLIENT_URL=https://cvs.example.com
PYTHON_SERVICE_URL=http://python-service.internal:5500
PYTHON_SERVICE_TOKEN=<64-hex-generated-fresh-for-this-deploy>
NODE_PUBLIC_URL=https://api.cvs.example.com
```

### 1.4 Prod `.env` template (python-service side)

```env
PYTHON_SERVICE_TOKEN=<same-64-hex-as-node-side>
PYTHON_SERVICE_PORT=5500
PYTHON_SERVICE_BIND_HOST=127.0.0.1
NODE_SERVICE_ORIGIN=https://api.cvs.example.com
BEDROCK_TEXT_MODEL_ID=global.anthropic.claude-opus-4-7
BEDROCK_VISION_MODEL_ID=global.anthropic.claude-opus-4-7
```

Generation commands:

```bash
# 32-byte / 64-hex secret (JWT_SECRET, JWT_REFRESH_SECRET, PYTHON_SERVICE_TOKEN)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Same shape works for PLATFORM_MASTER_KEY - only run this once, ever, for the whole platform lifetime.
```

---

## 2. Secrets rotation plan

Rotation policy applies whether or not there is a known compromise. The "compromised" column tells you what to worry about if a specific secret leaks. The "how to rotate" column is the zero-or-minimal-downtime procedure.

### 2.1 AWS access keys (encrypted in Mongo, `EngineConfig`)

- **What:** Long-lived IAM access key + secret encrypted with AES-256-GCM under `PLATFORM_MASTER_KEY` and stored in `EngineConfig.aws.{accessKeyIdCiphertext,secretAccessKeyCiphertext}`. Decrypted per-request in `auditPipeline.controller.js` and passed to Python as form fields (never persisted server-side outside Mongo).
- **Cadence:** 90 days.
- **Blast radius on compromise:** attacker can invoke Bedrock, read/write the artifacts S3 bucket, hit SQS. Bill impact + data exfil from artifacts. No direct RCE.
- **Zero-downtime rotation:**
  1. In AWS IAM, create a second access key for the same user. Do not delete the old key.
  2. In the admin UI at `/admin/engine` (or `POST /api/system/s3/configure` for the S3-scoped keys), enter the new keys. The controller HEADs the bucket to validate, then re-encrypts and stores.
  3. Confirm one successful `/api/audit/upload` run against the new keys (section 8 covers this).
  4. Wait 15 minutes for any in-flight requests holding the old creds to drain.
  5. In AWS IAM, disable (not delete) the old key. Watch CloudTrail for 24h. If nothing errored, delete the old key.
- **Downtime rotation (emergency, key definitely leaked):** disable old key in IAM immediately. Every in-flight upload will 403 mid-processing. Then walk the zero-downtime steps in reverse - new key, save, validate.

### 2.2 `JWT_SECRET`

- **What:** HMAC secret for short-lived (15m) access tokens.
- **Cadence:** 90 days baseline. MANDATORY ROTATE on THIS deploy (section 5 explains).
- **Blast radius on compromise:** attacker can forge access tokens for any role, including `admin`, until the secret is rotated. Full account takeover.
- **Zero-downtime rotation:** not possible with the current single-secret setup. Any rotation invalidates every access token, forcing a silent refresh via the refresh-token cookie. The frontend already handles the 401 -> refresh flow, so from the user's perspective it's a one-request hiccup - as long as their refresh token is still valid. Combined with section 2.4 refresh-token rotation, all users are forced to re-login.
- **Recommended:** accept the forced-login on rotation. Do not attempt to build a dual-secret verifier without a design doc.

### 2.3 `JWT_REFRESH_SECRET`

- **What:** HMAC secret for 7d refresh tokens stored in an HttpOnly cookie.
- **Cadence:** 90 days. MANDATORY ROTATE on THIS deploy.
- **Blast radius on compromise:** attacker with a stolen refresh cookie and this secret can silently mint access tokens for 7 days. Worse than JWT_SECRET alone because refresh cookies are more likely to persist in indexed logs (see section 6).
- **Rotation:** every existing refresh cookie becomes invalid. All users log out. Same forced-login as 2.2. Batch with 2.4.

### 2.4 Refresh tokens in Mongo (bcrypt-hashed, `User.refreshToken`)

- **What:** per-user refresh token stored bcrypt-hashed (Matt's change). Pre-save hook in `server/models/index.js` hashes any value that does not start with `$2`.
- **Cadence:** each successful `/api/auth/refresh` rotates it (token rotation on use). Full flush every 90 days via `db.users.updateMany({}, { $set: { refreshToken: null } })`.
- **Blast radius on compromise:** database dump alone no longer usable because tokens are hashed. Attacker also needs `JWT_REFRESH_SECRET`. Pre-hardening this was plaintext - if the DB was ever exfiltrated before this deploy, treat every user's session as compromised and force a global logout (which this deploy does anyway).
- **Migration note:** the pre-save hook rewrites tokens on the next save. Existing plaintext tokens in the DB from the pre-hardening era will FAIL bcrypt.compare on the next `/api/auth/refresh` call - user gets a 403, has to log in again. This is fine and desired. Do not run a "migration" script that pre-bcrypts existing plaintext values - that would preserve compromised sessions.

### 2.5 `PLATFORM_MASTER_KEY`

- **What:** 32-byte AES-256-GCM key that encrypts the AWS creds in Mongo.
- **Cadence:** NEVER rotate under normal operations. If you must (e.g. key exposure), plan for downtime.
- **Blast radius on compromise:** attacker with DB access + this key gets the plaintext AWS creds. Same as 2.1 blast radius.
- **Rotation (emergency, coordinated downtime):**
  1. Announce maintenance window. Take the audit pipeline offline (block `/api/audit/upload` at the LB).
  2. In a scratch script, decrypt the current AWS creds using the current key (call `secretStore.decrypt` in a REPL).
  3. Set the new `PLATFORM_MASTER_KEY` in env. Restart Node.
  4. Save the AWS creds again via `/api/system/s3/configure` (or the engine UI) - this re-encrypts under the new key.
  5. Unblock `/api/audit/upload`. Verify one live upload.

### 2.6 Mongo / Redis URIs

- **What:** connection strings in `.env`, including password.
- **Cadence:** 90 days.
- **Blast radius:** full DB read/write. Redis leak also lets an attacker impersonate socket.io peers.
- **Zero-downtime rotation (Mongo):** create new user with same roles, update `MONGO_URI` in env, restart Node (mongoose reconnects cleanly on boot). Then delete old user in Atlas.
- **Zero-downtime rotation (Redis):** create new user (Redis 6+ ACL) or new tenant, update `REDIS_URL`, restart Node (socket.io Redis adapter is bound at boot, no hot swap). Then delete old user.

### 2.7 Secrets that must NOT be in git history

Verify before deploy:

```bash
cd d:/codezzz/Claude/CVS
git log -p --all -- server/.env 2>/dev/null | head -20    # should be empty
git log --all --oneline -S "PLATFORM_MASTER_KEY=" 2>/dev/null   # should be empty
git log --all --oneline -S "AWS_SECRET_ACCESS_KEY=" 2>/dev/null  # should be empty
git log --all --oneline -S "MONGO_URI=mongodb+srv" 2>/dev/null   # should only match .env.example / docs, not real creds
```

If any of these return a real commit: rotate the secret at the provider FIRST, then decide whether to purge from history with `git filter-repo`. Deletion of the file alone is not sufficient - the value is still in every clone.

---

## 3. Migration ordering - linear upgrade checklist

**Assumption:** current prod is running the pre-hardening branch. Target is the post-hardening branch (Matt's + Frank's + Randy's PRs merged). Both share the same Mongo cluster.

Order matters. Do not reorder without re-reading section 7 rollback first.

### Step 1 - pre-flight (T-24h)

- [ ] All secrets in section 1.3 / 1.4 assembled in the secrets manager. Do not paste into Slack.
- [ ] Staging deployed to the post-hardening branch. Full section 8 smoke passed against staging.
- [ ] Rollback command tested on staging (section 7).
- [ ] Comms out to users: "planned maintenance window, expect one forced re-login."
- [ ] Snapshot of Mongo taken. Note the snapshot ID.

### Step 2 - env vars set BEFORE deploy (T-30m)

Set every new env var on the target host / platform BEFORE the new code lands. If a new-code binary starts with old-env, it will boot but fail closed on `/process` and refuse uploads.

Order within this step:

1. Set `PYTHON_SERVICE_TOKEN` on the python-service host. Restart python-service. Verify with `curl -s http://python-service.internal:5500/health` (should return `{"status":"ok"}` and NOT require auth).
2. Test the token requirement: `curl -s -X POST http://python-service.internal:5500/process` should return `401 Missing bearer token.` (or `503` if the token env is not set - that would mean step 1 didn't take).
3. Set `PYTHON_SERVICE_TOKEN` (same value) on the Node host env.
4. Rotate `JWT_SECRET` and `JWT_REFRESH_SECRET` in the Node env. Do NOT restart yet - the new code needs to land first so the coincident invalidation is a single event.
5. Confirm `PLATFORM_MASTER_KEY` is UNCHANGED. `openssl dgst -sha256 <(printf '%s' "$PLATFORM_MASTER_KEY")` on the old and new hosts should return identical hashes. If they differ, STOP and follow section 2.5 first.
6. Scope `CLIENT_URL` and CORS - section 4.

### Step 3 - routes that go dark during the upgrade

- `/api/system/status` - continues to serve, still pre-auth, safe.
- `/api/system/connect`, `/api/system/auto-provision/*` - once `SetupState.complete === true` in Mongo, these already 403 (see `system.controller.js:113,187,234`). Confirm by hitting `curl -s -X POST $BASE/api/system/connect -H 'content-type: application/json' -d '{"mongoUri":"x"}'` on prod BEFORE deploy - if it returns 403, you are safe. If it returns 200 you have a setup-not-complete edge case, fix that first (finish the wizard) before deploying the hardening pass.
- `/api/system/s3/configure` - still requires `admin` role. Not affected.
- `/api/audit/upload` - short blip during the Node restart. Frontend already retries 502 via the reverse proxy; users see a spinner for 5-10s.
- **Setup wizards for a brand-new install** - if this is the FIRST deploy on a brand-new environment (fresh Mongo), the wizard flow is the way in. Do not deploy the hardening branch to a fresh environment without an admin already seeded. `npm run seed` in `server/` gets you an admin.

### Step 4 - Mongo schema changes

Matt's additions:

- `User.failedLoginAttempts` (Number, default 0)
- `User.lockedUntil` (Date, default null)
- `User.refreshToken` is now bcrypt-hashed on write (pre-save hook in `server/models/index.js`)

None of these require a migration script. Mongoose adds defaults on first save, and the refresh-token pre-save hook auto-hashes on the next login. The one visible effect:

**Every existing user is logged out on deploy.** This is the intended one-way migration - plaintext refresh tokens in the DB will fail `bcrypt.compare` against the cookie, users get a 403 on `/api/auth/refresh`, and the frontend redirects to login. Do not attempt to grandfather existing tokens.

Verify post-deploy with:

```bash
mongosh "$MONGO_URI" --eval "db.users.findOne({}, { refreshToken: 1, failedLoginAttempts: 1, lockedUntil: 1 })"
# refreshToken should either be null or start with "$2" (bcrypt).
```

### Step 5 - deploy order

1. **Deploy python-service first.** New env (`PYTHON_SERVICE_TOKEN`, `NODE_SERVICE_ORIGIN`, `PYTHON_SERVICE_BIND_HOST`), new code. Restart. Wait for `/health` to return ok.
2. **Deploy Node backend.** New env (`PYTHON_SERVICE_TOKEN`, rotated JWT secrets, scoped `CLIENT_URL`), new code. Restart. Wait for `/health` to return `{"status":"ok","mongodb":"connected","redis":"connected"}` on 200.
3. **Deploy frontend.** No env changes on the client side unless `VITE_API_URL` is moving. Rebuild + push to Vercel (or wherever static assets live).
4. **Run section 8 smoke suite.** Do not declare "deployed" until every item passes.
5. **Monitor for 30 min.** Watch:
   - Sentry (or whatever error aggregator is wired) - error rate should be flat to lower.
   - `/api/auth/login` volume - expect a spike (forced re-login).
   - `/api/auth/refresh` 403 rate - expect a spike, should decay to ~0 within 30 min as users re-login.
6. **Close the deploy ticket.** Post the timestamped smoke results.

### Step 6 - post-deploy grace

- [ ] Do NOT delete the old-branch deploy artifact for 48h. Rollback needs it.
- [ ] Do NOT delete the pre-deploy Mongo snapshot for 7 days.
- [ ] Do NOT rotate the old AWS keys (if you were doing 2.1 in parallel) until 48h clean.

---

## 4. CORS + DNS scoping

### 4.1 The problem

Current `server/server.js` CORS regex is:

```js
origin: [
    env.CLIENT_URL,
    'http://localhost:5173',
    'http://localhost:3000',
    /^https:\/\/(cvs|cvs-.*)\.vercel\.app$/     // <-- too permissive
].filter(Boolean),
```

The regex `/^https:\/\/(cvs|cvs-.*)\.vercel\.app$/` matches any Vercel preview URL under the `cvs-*` project name. That includes:
- every dependabot / renovate preview,
- every unmerged branch preview,
- forked-PR previews (if the repo allows them),
- previews from a compromised contributor account.

Any of those origins can, with a valid session cookie, exfiltrate data through the browser. This is a real "the intern's fork can call prod API" hole.

### 4.2 Prod-scoped origin allowlist

Matt should replace the regex with a fixed allowlist. Exact origins:

```js
const CORS_ALLOWED_ORIGINS = {
    production: [
        'https://cvs.example.com',              // prod frontend, apex
        'https://www.cvs.example.com',          // if the www subdomain is served
    ],
    staging: [
        'https://staging.cvs.example.com',
        'https://cvs-staging.vercel.app',       // if staging is on Vercel
    ],
    development: [
        'http://localhost:5173',                // Vite dev server
        'http://localhost:3000',                // legacy CRA / next dev port
    ],
    // Preview previews - only if PRs come from trusted contributors.
    // Recommend: DO NOT enable previews for prod. Point them at staging Mongo/Redis.
    preview: [
        // regex allowed here ONLY because the Vercel project is org-owned and
        // fork previews are disabled at the Vercel level.
        /^https:\/\/cvs-[a-z0-9-]+-11fsociety\.vercel\.app$/,
    ],
};
```

The regex is scoped to the `11fsociety` Vercel team (or whatever the org slug is - substitute the real one). Fork previews from external contributors will not match because Vercel names them `cvs-<hash>-<forkuser>.vercel.app`, not `cvs-<hash>-11fsociety.vercel.app`.

### 4.3 DNS

Prod origins must resolve to hosts you control. Verify before deploy:

```bash
dig +short cvs.example.com                    # should return the LB IP / CNAME you expect
dig +short api.cvs.example.com                # should return the Node backend origin
```

If DNS is behind Cloudflare, confirm the proxy mode (orange cloud) matches your TLS termination expectation. WebSocket upgrades for socket.io need proxy mode "on" with WebSockets enabled in the Network tab.

### 4.4 Python service origin

Python's CORS is locked to `NODE_SERVICE_ORIGIN` (see `python-service/main.py:45`). This must be the exact Node backend origin, NOT the frontend origin. Users' browsers never hit Python directly.

---

## 5. Log aggregator hygiene

### 5.1 The retention problem

Pre-hardening, `server/middleware/auth.middleware.js` had a `console.log('Decoded Token:', decoded)` line that leaked the full JWT payload (user id, role, dealer code) into every log line for every authenticated request. Matt is deleting that line.

**But:** if CVS runs on any indexed log aggregator - CloudWatch Logs, Datadog, Loki, Vercel logs, Better Stack, Papertrail, etc. - those lines are already in the aggregator's index and will remain there for the aggregator's retention window (typically 30 days). Anyone with read access to the log aggregator has JWT payloads for every user, historical.

The claim "we deleted the log line" is true for future traffic but does not address the historical retention.

### 5.2 Mitigation

1. **Rotate `JWT_SECRET`** on this deploy (already listed in section 2.2). Any JWTs the aggregator captured are now invalid HMACs - the payload is still visible but cannot be replayed.
2. **Rotate `JWT_REFRESH_SECRET`** on this deploy (section 2.3). Same reasoning for refresh tokens - although refresh tokens are usually only in the `Set-Cookie` response header, if `morgan` was in `combined` mode + your aggregator captures response headers, they're indexed too.
3. **Audit the aggregator for other secrets.** Grep the aggregator index for:
   - `AWS_SECRET_ACCESS_KEY`
   - `Bearer ` (Python service token, if any request ever logged headers)
   - `mongodb+srv://`
   - `redis://` / `rediss://`
   - `PLATFORM_MASTER_KEY`
   - anything matching a 64-hex string (`[0-9a-f]{64}`).
   
   If any hits: rotate the corresponding secret. If PLATFORM_MASTER_KEY hits: full 2.5 emergency rotation.
4. **Delete indexed retention if possible.** Most aggregators let you delete specific indices; some (Vercel free tier) do not. Note the aggregator's retention window in `docs/env.md` and set a calendar reminder to re-check secret exposure after the window rolls over.
5. **Env-gate morgan.** Matt is changing `server/server.js:52` from always-verbose to `dev` (short lines, no headers) in non-prod and `combined` (Apache CLF, no bodies) in prod. `combined` does not include response bodies or request bodies, so future JWT payloads are not logged. Confirm by grepping post-deploy logs for `Decoded Token:` - should return zero.

### 5.3 Redaction rules to add to the aggregator (defense-in-depth)

Configure at the aggregator level (Datadog: pipeline processor; Vercel: manual scrubbing script; CloudWatch: subscription filter -> Lambda):

- Redact `Authorization: Bearer <token>` -> `Authorization: Bearer [REDACTED]`
- Redact `cookie: refreshToken=<value>` -> `cookie: refreshToken=[REDACTED]`
- Redact any 64-hex string in log bodies -> `[REDACTED-64HEX]`

---

## 6. CI / CD gates

Randy is adding a supertest smoke suite. It must run automatically or it will not run.

### 6.1 GitHub Actions workflow

Create `.github/workflows/ci.yml` (if it does not already exist). Randy's suite path is TBD - substitute the real path once his PR lands. Pin every action by SHA, not `@v4`.

```yaml
name: CI
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

jobs:
  server-lint-test:
    runs-on: ubuntu-22.04
    services:
      mongodb:
        image: mongo:6.0.13
        ports: ['27017:27017']
      redis:
        image: redis:7.2.4
        ports: ['6379:6379']
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683   # v4.2.2
      - uses: actions/setup-node@1e60f620b9541d16bece96c5465dc8ee9832be0b   # v4.0.3
        with:
          node-version: '20.18.0'
          cache: 'npm'
          cache-dependency-path: server/package-lock.json
      - name: Install
        working-directory: server
        run: npm ci --no-audit --no-fund
      - name: Existing unit tests
        working-directory: server
        run: npm test
        env:
          MONGO_URI: mongodb://localhost:27017/cvs-test
          REDIS_URL: redis://localhost:6379
          JWT_SECRET: 0000000000000000000000000000000000000000000000000000000000000000
          JWT_REFRESH_SECRET: 1111111111111111111111111111111111111111111111111111111111111111
          PLATFORM_MASTER_KEY: 2222222222222222222222222222222222222222222222222222222222222222
          NODE_ENV: test
      - name: Supertest smoke (Randy)
        working-directory: server
        run: npm run test:smoke   # add this script once Randy's suite lands
        env:
          MONGO_URI: mongodb://localhost:27017/cvs-smoke
          REDIS_URL: redis://localhost:6379
          JWT_SECRET: 0000000000000000000000000000000000000000000000000000000000000000
          JWT_REFRESH_SECRET: 1111111111111111111111111111111111111111111111111111111111111111
          PLATFORM_MASTER_KEY: 2222222222222222222222222222222222222222222222222222222222222222
          PYTHON_SERVICE_TOKEN: 3333333333333333333333333333333333333333333333333333333333333333
          NODE_ENV: test

  audit:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
      - uses: actions/setup-node@1e60f620b9541d16bece96c5465dc8ee9832be0b
        with:
          node-version: '20.18.0'
      - name: npm audit (server)
        working-directory: server
        run: npm audit --production --audit-level=high
      - name: npm audit (client)
        working-directory: client
        run: npm audit --production --audit-level=high

  terraform-validate:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
      - uses: hashicorp/setup-terraform@b9cd54a3c349d3f38e8881555d616ced269862dd   # v3.1.2
        with:
          terraform_version: 1.9.8
      - working-directory: infra/terraform
        run: |
          terraform init -backend=false
          terraform validate
          terraform fmt -check -recursive
```

Notes:

- All action SHAs are examples. Look up the current SHA at `github.com/<owner>/<action>/commits/<tag>` before merging. Do not use `@v4` - it is a moving tag.
- `npm audit --production --audit-level=high` fails the job on any high or critical vuln. Tune down only with a per-CVE `--production --audit-level=critical` exemption and a written note in the PR.
- `terraform validate` catches syntax + basic type errors. It does NOT run against real cloud state. Do not confuse this with a plan gate.
- `terraform fmt -check` fails on unformatted files - stops "one file uses tabs" drift.

### 6.2 Branch protection

On the `main` branch in the GitHub repo settings:

- [ ] Require PR before merge
- [ ] Require status checks: `server-lint-test`, `audit`, `terraform-validate`
- [ ] Require branches up to date before merge
- [ ] Require conversation resolution
- [ ] Restrict who can push directly (nobody, including admins) - "Do not allow bypassing the above settings"

### 6.3 Deploy trigger

Do NOT auto-deploy on merge to main until section 8 smoke is codified into a staging-verify job. Recommended:

1. Merge to `main` -> deploy to staging (auto).
2. Staging deploy triggers a `staging-smoke` workflow that runs the section 8 curl suite against the staging URL.
3. Manual approval required to deploy to prod.
4. Prod deploy runs the same section 8 smoke against prod, gates on green.

This is the reason Vercel + preview-per-PR is the shop-standard - it avoids this whole hand-rolled pipeline. If CVS ever moves the frontend to Vercel, gain that back.

---

## 7. Rollback plan

### 7.1 The uncomfortable truth

The refresh-token bcrypt-hash migration is **one-way**. Once Matt's pre-save hook has run on a User document during the post-hardening deploy, that user's refresh token is bcrypt(plaintext) instead of plaintext. Rolling the code back to the pre-hardening branch does NOT restore the plaintext values - Mongo has been updated in place, and pre-hardening code doing `user.refreshToken === cookie` comparison will fail on the bcrypt hash.

**Rollback consequence:** every user is logged out AGAIN. Same as forward deploy. So rollback does not fix "everyone logged out" - it happens either way.

The other one-way item is `JWT_SECRET` rotation - if you rotated in step 2, rolling back the code without rolling back the secret means the old-code binary trying to verify a newly-issued token with the new secret will 401. Roll back the secret too, or you're stuck.

### 7.2 Rollback command (tested on staging before merge)

```bash
# 1. Set env back to pre-hardening state on both hosts:
#    - Restore old JWT_SECRET / JWT_REFRESH_SECRET values from secrets manager.
#    - Leave PYTHON_SERVICE_TOKEN and PLATFORM_MASTER_KEY as they are (both are safe additive/unchanged).
#    - Restore old CLIENT_URL / CORS config if you changed it.

# 2. Deploy previous release artifact.
#    Substitute for your platform (Vercel/Render/AWS ECS/systemd/etc.):

# Render (worker+web):
#   Dashboard -> service -> Manual Deploy -> pick the pre-hardening commit SHA -> Deploy.

# ECS:
#   aws ecs update-service --cluster cvs-prod --service cvs-node \
#     --task-definition cvs-node:<previous-revision-number> --force-new-deployment
#   aws ecs update-service --cluster cvs-prod --service cvs-python \
#     --task-definition cvs-python:<previous-revision-number> --force-new-deployment

# systemd (bare-metal):
#   git -C /opt/cvs fetch --tags
#   git -C /opt/cvs checkout <previous-tag>
#   ( cd /opt/cvs/server && npm ci --production )
#   ( cd /opt/cvs/python-service && source .venv/bin/activate && pip install -r requirements.txt )
#   systemctl restart cvs-node cvs-python

# 3. Wait for /health to return 200 with mongodb/redis connected.

# 4. Force-invalidate refresh tokens (one-way, users log out - accepted):
#    mongosh "$MONGO_URI" --eval "db.users.updateMany({}, { \$set: { refreshToken: null } })"

# 5. Verify: curl -s "$BASE/health" | jq .
```

**Test this on staging within 24h of the prod deploy.** Time the whole procedure. If it exceeds 10 minutes, prep is missing.

### 7.3 What rollback does NOT fix

- If the AWS creds in Mongo are corrupt because someone accidentally rotated `PLATFORM_MASTER_KEY`: rollback does not decrypt them. Section 2.5 restore-from-snapshot required.
- If the JWT log-aggregator retention window is the concern: rollback does not shrink retention. The mitigation is section 5, which stands regardless of code version.
- If Randy's smoke suite catches a regression AFTER prod deploy: rollback fixes the code but not the users who already got a bad experience.

**This is why the staging gate in step 3.5 is non-negotiable.** Do not skip staging.

---

## 8. Post-deploy verification - 10-item smoke checklist

Every step has a curl command and an "expected." Time budget: 15 minutes end to end. If any FAIL, treat as no-go and roll back.

Env for the shell:

```bash
export BASE="https://api.cvs.example.com"           # Node backend
export PY_BASE="http://python-service.internal:5500" # only reachable from the LAN in prod
export ADMIN_USER="admin"
export ADMIN_PASS="<from secrets manager>"
export TMP=/tmp/cvs-smoke-$$
mkdir -p "$TMP"
```

### 8.1 `/health` returns 200 with everything connected

```bash
curl -sS -o "$TMP/health.json" -w "%{http_code}\n" "$BASE/health"
# Expected: 200
cat "$TMP/health.json" | jq .
# Expected: {"status":"ok", "uptime":<n>, "timestamp":"...", "mongodb":"connected", "redis":"connected"}
```

FAIL if either mongodb or redis is `disconnected`, or if status is not `ok`, or if HTTP != 200.

### 8.2 helmet headers present

```bash
curl -sS -I "$BASE/health" | grep -iE "x-dns-prefetch-control|x-frame-options|strict-transport-security|x-content-type-options|content-security-policy"
```

Expected (subset - helmet defaults):

```
Strict-Transport-Security: max-age=15552000; includeSubDomains
X-Frame-Options: SAMEORIGIN
X-Content-Type-Options: nosniff
X-DNS-Prefetch-Control: off
Content-Security-Policy: default-src 'self';...
```

FAIL if none of these appear. FAIL if `Content-Security-Policy` is missing in production (`NODE_ENV=production` should enable CSP).

### 8.3 `/api/system/status` still pre-auth and reports setup complete

```bash
curl -sS "$BASE/api/system/status" | jq .
# Expected (post-setup): mongo.connected=true, redis.connected=true, needsConfiguration=false
```

### 8.4 `/api/system/connect` is refused once setup is complete

```bash
curl -sS -X POST -w "\n%{http_code}\n" -H "content-type: application/json" \
    -d '{"mongoUri":"mongodb://x:27017/y"}' "$BASE/api/system/connect"
# Expected: 403, body {"success":false,"message":"Setup is already complete. Bootstrap endpoints are disabled."}
```

FAIL if 200 - means bootstrap is still open in prod, which is a full account-takeover risk.

### 8.5 Register with `role: admin` returns dealer

Confirms the privilege-escalation vector is closed.

```bash
curl -sS -X POST -w "\n%{http_code}\n" -H "content-type: application/json" \
    -d '{"username":"smoketest-'$(date +%s)'","password":"CorrectHorseBatteryStaple9!","role":"admin"}' \
    "$BASE/api/auth/register" | tee "$TMP/reg.json"
# Expected: 403 (Matt's hardening) OR 201 with data.role === "dealer".
```

FAIL if `role: admin` in response body. If 201 with role=dealer, that is PASS - the endpoint silently downgrades to dealer per `auth.controller.js:185-194`. If 403, also PASS - stricter version.

### 8.6 `/api/system/connect` and `/auto-provision/*` gated by SetupState

```bash
for path in /api/system/auto-provision/mongo /api/system/auto-provision/redis; do
    echo "=== $path ==="
    curl -sS -X POST -w "\n%{http_code}\n" "$BASE$path"
done
# Expected: 403 for each, "Setup is already complete."
```

### 8.7 `/api/audit/upload` requires auth

```bash
curl -sS -X POST -w "\n%{http_code}\n" "$BASE/api/audit/upload?pipeline=claims"
# Expected: 401 "Not authorized, no token"
```

### 8.8 Python service refuses unauthenticated `/process`

**Run this from inside the private network / bastion where Python is reachable.**

```bash
curl -sS -X POST -w "\n%{http_code}\n" -F "pdf=@/dev/null" -F "chassis=SMOKE" \
    -F "engine=bedrock" -F "aws_access_key_id=x" -F "aws_secret_access_key=y" \
    "$PY_BASE/process"
# Expected: 401 "Missing bearer token."
```

FAIL if 200 or 400 - means the token gate is not enforcing. STOP and roll back.

### 8.9 Python service refuses wrong bearer

```bash
curl -sS -X POST -w "\n%{http_code}\n" -H "Authorization: Bearer wrong-token" \
    -F "pdf=@/dev/null" -F "chassis=SMOKE" -F "engine=bedrock" \
    -F "aws_access_key_id=x" -F "aws_secret_access_key=y" \
    "$PY_BASE/process"
# Expected: 401 "Invalid bearer token."
```

FAIL if 200. Constant-time compare in `_require_service_token` should return 401 fast.

### 8.10 Full auth loop + a real audit upload

```bash
# Login
curl -sS -X POST -c "$TMP/cookies.txt" -H "content-type: application/json" \
    -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\"}" \
    "$BASE/api/auth/login" | tee "$TMP/login.json"
TOKEN=$(jq -r '.data.token' < "$TMP/login.json")
[ "$TOKEN" != "null" ] || { echo "FAIL: no access token"; exit 1; }

# Refresh cookie present
grep -q refreshToken "$TMP/cookies.txt" || { echo "FAIL: refresh cookie not set"; exit 1; }

# Silent refresh works
curl -sS -X POST -b "$TMP/cookies.txt" -c "$TMP/cookies.txt" \
    "$BASE/api/auth/refresh" | jq .
# Expected: {"success":true,"token":"..."}

# Upload a canned PDF against a chassis that exists in staging (substitute real chassis)
curl -sS -X POST -H "Authorization: Bearer $TOKEN" \
    -F "pdf=@$TMP/../fixtures/sample.pdf" -F "chassis=STAGING_CHASSIS_1" \
    -F "lotType=first" \
    "$BASE/api/audit/upload?pipeline=claims" | jq .
# Expected: success:true with verification block populated.
```

FAIL if login returns 401 (JWT_SECRET rotation broken?), if refresh returns 403 (JWT_REFRESH_SECRET rotation broken?), or if upload returns 500 (Python token misconfigured, most likely - check both env vars are byte-identical).

### Timestamped receipt

Attach the raw output of every step to the release ticket. Format:

```
[2026-08-23T14:35:12Z] 8.1 /health => 200 ok
[2026-08-23T14:35:14Z] 8.2 helmet => present
[2026-08-23T14:35:16Z] 8.3 /system/status => needsConfiguration=false
...
```

---

## 9. Cost + budget alerts (not optional)

Terraform in `infra/terraform/main.tf` provisions:

- 2x `t3.medium` EC2 workers (~$60/mo each running 24/7)
- 2x SQS queues (negligible)
- 1x S3 bucket for artifacts (depends on volume)
- Bedrock `InvokeModel` calls per audit upload (variable, this is the real cost driver)

**None of this has a budget alert configured in the Terraform.** That is a straight-up refusal-to-ship item per my invariants. Before deploy:

1. In AWS Console -> Billing -> Budgets, create a monthly cost budget for the account. Set an anticipated cap (Asmit + Luke to agree on the number - Bedrock spend can spike hard).
2. Alerts at 50% / 80% / 100% of that cap, email + SNS.
3. Additionally: an anomaly-detection alert on Bedrock spend specifically. Any 3-sigma spike gets paged.
4. Add these as a `aws_budgets_budget` resource in Terraform, so budget-alert config is versioned alongside the fleet.

**Bedrock spend is separately Luke's territory** - if audit throughput drives cost per invoice above the target, hand back to the orchestrator for Luke to look at model tuning. Do not silently absorb Bedrock overages in the infra budget.

---

## 10. Handoffs

If any of the following appear during deploy, hand back to the orchestrator with the exact ask:

- **App-level bug found during section 8 smoke** -> Matt. Ask: "smoke step X.Y returned Z, spec says W, fix or explain."
- **Bedrock model behaving off or spend spiking during load** -> Luke. Ask: "Bedrock invocations at $N over expected in the last hour, model tuning needed."
- **Schema field missing or migration script needed** -> Matt. Do not run any `db.users.updateMany` or similar without his sign-off, except for the specific commands enumerated in this doc.
- **Terraform plan shows drift or wants to destroy the worker fleet** -> stop, escalate. Do not `-auto-approve` a destroy plan.

---

## 11. Sign-off

Before the release ticket is closed, the operator (Asmit) confirms:

- [ ] Section 0 gate all-green.
- [ ] Section 8 smoke suite ran clean against staging, then against prod.
- [ ] Rollback command tested on staging within the last 24h.
- [ ] Budget alerts configured and firing on a test threshold (bump to $1, wait for the email, then set back to the real cap).
- [ ] `docs/env.md` updated with the new / rotated secrets, owner, rotation date.
- [ ] Log-aggregator retention window noted with a calendar reminder to audit again after it rolls over.

Once signed off, this doc becomes historical. The next deploy gets its own copy.
