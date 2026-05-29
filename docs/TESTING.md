# Fanoni Scribe — Testing Guide

How the test suite is structured, every test case it covers, and how to run
all of it — including a no-Docker fallback for restricted environments.

- **Strategy / philosophy:** [`TEST_PLAN.md`](./TEST_PLAN.md) (the "why")
- **This document:** the "what" and "how" — concrete test cases + run commands
- **Pre-push checklist:** [`../CLAUDE.md`](../CLAUDE.md) (run every time before pushing)

---

## 1. Quick start

```sh
# Unit — pure functions, milliseconds, no network
npm test                          # frontend  (4 tests)
(cd apps/api && npm test)         # api        (90 tests)

# Typecheck (all three TS projects)
npm run typecheck
(cd apps/api && npm run typecheck)
npx tsc --noEmit -p e2e/tsconfig.json

# E2E smoke — needs the stack up (see §4)
docker compose up -d --wait
docker compose exec -T api node dist/db/migrate.js
OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=test-admin-001 \
  E2E_BASE_URL=http://localhost:8088 npx playwright test --reporter=line

# Live-LLM suites (cost money / need a key — NOT in CI)
npm run e2e:coding                # 4-specialty coding regression
npm run e2e:evidence              # Step 3.5 evidence layer (Gemini Flash)
npm run eval:clinical             # 23-fixture hallucination + citation eval
```

| Command | Layer | Network/LLM | In CI? |
|---|---|---|---|
| `npm test` (root) | Frontend unit | none | yes |
| `cd apps/api && npm test` | API unit | none | yes |
| `npm run e2e` | Playwright smoke | local stack, **Gemini mocked/unused** | yes |
| `npm run e2e:coding` | Coding regression | **live Gemini** | no |
| `npm run e2e:evidence` | Evidence layer | **live Gemini Flash** | no |
| `npm run eval:clinical` | Static SOAP eval | **live Gemini** | no |
| `node e2e/*.mjs` | Scenario sims | **live Gemini** (+ AWS) | no |

---

## 2. Test pyramid (counts as of this writing)

| Layer | Tooling | Count | Location |
|---|---|---|---|
| API unit | Vitest | **90** | `apps/api/src/**/*.test.ts` |
| Frontend unit | Vitest | **4** | `src/lib/*.test.ts` |
| E2E smoke | Playwright | **10 specs / 22 cases** | `e2e/tests/*.spec.ts` |
| Live clinical harnesses | Node scripts | 16 scripts | `e2e/*.mjs` |
| Static clinical eval | Node + JSONL fixtures | 23 cases | `eval/clinical-eval.mjs` |

The smoke suite never calls Gemini — it drives every flow up to "needs audio"
and asserts the right screen + API contract. Live LLM work is gated behind the
`e2e:*` / `eval:*` scripts so PR CI stays fast, free, and deterministic.

---

## 3. Unit tests

### 3.1 API (Vitest, `apps/api`) — 90 cases

| Suite | Cases | What it locks down |
|---|---:|---|
| `services/comprehend-medical.test.ts` | 18 | AWS Comprehend augment: ICD-10 cross-check, RxNorm NEGATION/PAST_HISTORY, SNOMED PERTAINS_TO_FAMILY + NEGATION drop, fail-soft on unconfigured/missing subscription |
| `services/evidence.test.ts` | 12 | Step 3.5 `sanitizeEvidence()` — shape/strength/category validation, source-index clamping, **drops all sources when transcript is empty (`maxIndex = -1`)**, dedup, truncation |
| `services/drug-interactions.test.ts` | 11 | Drug-drug matrix (warfarin+NSAID, SSRI+tramadol, ACE+K+, PDE5+nitrate, statin+macrolide…); negated/past meds excluded |
| `services/safety-checks.test.ts` | 10 | Red-flag detection (SI, chest-pain+dyspnea, focal deficit) + per-sentence negation filter; allergy↔Rx conflict classes |
| `services/gemini.test.ts` | 10 | Prompt construction, response parsing, language selection, ICD-10/CPT extraction shape |
| `services/consent-store.test.ts` | 9 | Annual evergreen consent validity window, revocation, per-visit snapshot |
| `routes/webhooks.test.ts` | 6 | SES SNS bounce/complaint → suppression; signature + TopicArn validation |
| `services/email/ses.test.ts` | 3 | SES adapter payload + suppression check |
| `services/email/log-dev.test.ts` | 3 | LogDevAdapter renders link to stdout |
| `middleware/error.test.ts` | 3 | HttpError → status/code/body mapping |
| `lib/id.test.ts` | 3 | Prefixed-id generation/format |
| `services/medlm.test.ts` | 2 | MedLM adapter returns 404 → transparent Gemini fallback |

### 3.2 Frontend (Vitest, root) — 4 cases

| Suite | Cases | What it locks down |
|---|---:|---|
| `src/lib/api.test.ts` | 2 | API client request shaping / error envelope |
| `src/lib/format.test.ts` | 2 | Date/time + duration formatters |

---

## 4. Running the stack for E2E

### 4.1 Canonical path — Docker Compose

```sh
docker compose up -d --wait
docker compose exec -T api node dist/db/migrate.js
# reset owner to a known password for the suite:
docker compose exec -T api node -e "import('bcrypt').then(async b => { const { Pool } = await import('pg'); const pool = new Pool({ connectionString: process.env.DATABASE_URL }); const hash = await b.default.hash('test-admin-001', 12); await pool.query('UPDATE users SET password_hash=\$1 WHERE email=\$2', [hash, 'admin@fanoni.local']); process.exit(0); })"
OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=test-admin-001 \
  E2E_BASE_URL=http://localhost:8088 npx playwright test --reporter=line
```

> **Rebuild the scribe image after any `src/**` change** — the Docker image
> bakes the Vite bundle at build time, so the compose stack won't see frontend
> edits until `docker compose build scribe && docker compose up -d scribe`.
> (See CLAUDE.md gotcha #1.)

### 4.2 No-Docker fallback (native services)

For environments where Docker Hub / the Playwright browser CDN are blocked, the
stack runs natively. The Vite dev server (`:5200`) proxies `/api` → the API
(`:3001`), so point Playwright at `http://localhost:5200`.

```sh
# infra
initdb -D /var/lib/pgdata && pg_ctl -D /var/lib/pgdata -o "-p 5432" start
createuser -s scribe; createdb -O scribe scribe   # or CREATE ROLE/DATABASE
redis-server --daemonize yes

# app (env: DATABASE_URL, REDIS_URL, JWT secrets, EMAIL_ADAPTER=log, ALLOW_DEV_SIGNUP=1)
(cd apps/api && npm run build)
cp apps/api/src/db/migrations/*.sql apps/api/dist/db/migrations/   # tsc doesn't copy .sql
node apps/api/dist/db/migrate.js
node apps/api/dist/db/seed.js                      # prints owner password
PORT=3001 node apps/api/dist/index.js  &           # api
PORT=3002 node apps/api/dist/worker.js &           # worker (own port: avoids 3001 clash)
npx vite --host --port 5200 &                      # frontend

# tests (system chromium when the PW CDN is blocked):
#   launchOptions.executablePath → your local chrome; SCRIBE_URL + E2E_BASE_URL → :5200
OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=<seeded> \
  SCRIBE_URL=http://localhost:5200 E2E_BASE_URL=http://localhost:5200 \
  npx playwright test --reporter=line
```

The EHR-SSO browser cases auto-skip when a Medplum EHR isn't reachable
(`global-setup.ts` writes an empty storage state and the specs `skip`).

---

## 5. E2E smoke cases (Playwright) — 10 specs

| Spec | Case(s) | Asserts | Notes |
|---|---|---|---|
| `auth.spec.ts` | unauth bounce → /login; owner login → dashboard; `/api/health` ok | Auth gate + session + health contract | |
| `dashboard.spec.ts` | KPI tiles + today list render; visit row opens detail | Dashboard + Visits navigation | |
| `signup.spec.ts` | form gating until BAA accepted; valid signup → /web; duplicate email error; /login → /signup link | Self-serve clinic onboarding | needs `ALLOW_DEV_SIGNUP` |
| `multi-party-setup.spec.ts` | setup renders implicit doctor+patient; add guardian/interpreter/nurse, remove one, continue | Multi-party diarization setup | |
| `dictate-mode.spec.ts` | source picker + `visit.mode` round-trips | Record/Upload/Dictate mode persistence | |
| `audio-upload.spec.ts` | picking a WAV uploads it to the visit | Upload source path | |
| `templates.spec.ts` | community + tenant template lifecycle end-to-end | Note-template CRUD | |
| `template-suggest.spec.ts` | endpoint contract + briefing panel renders | AI template suggestion | |
| `visit-amend.spec.ts` | signed visit amended; reason gating + chip + history | HIPAA addendum trail | uses `/api/_test/visit-as-signed` |
| `sso-ehr.spec.ts` | forged token → 401/503; missing field → 400; SSO-only page (no pw form); Connected/recoverable state; disconnect→reconnect; "Scribe ▾" appears + opens | EHR SSO + chart import | browser cases need Medplum (else skip); set `SCRIBE_URL` |

**Test-data rule:** the seed creates only the tenant + owner. Specs that need
patients/visits create them via the API (`createTestPatient`,
`/api/_test/visit-as-signed`). Never rely on "the first patient in the list" —
there isn't one on a fresh run. (CLAUDE.md gotchas #9, #10.)

---

## 6. Live clinical harnesses (`e2e/*.mjs`) — live Gemini, not in CI

| Script | npm alias | Scenario / assertion |
|---|---|---|
| `medlm-4-scenarios.mjs` | `e2e:coding` | Pediatric febrile seizure, surgical appendicitis, psych MDD+SI, ED anaphylaxis — assert-or-exit |
| `evidence-live.mjs` | `e2e:evidence` | Step 3.5: guideline-rich A&P → ≥1 transcript-anchored, named-guideline suggestion; thin note → restraint; all sanitizer/shape/range checks |
| `three-patient-simulation.mjs` | — | Walker / Chen / Diaz — 25/25 criteria |
| `two-case-comprehend.mjs` | — | Marcus foot ulcer + Elena afib — 24/24 (AWS Comprehend augment) |
| `trap-comprehend.mjs` | — | Anna Park — family-hx + denied-symptom hallucination trap, 9/9 |
| `medlm-rare-condition.mjs` | — | POTS (G90.A, rare 2022 code) — rare-code coverage |
| `safety-alert-probe.mjs` / `*-ui-shot.mjs` | — | Red-flag / allergy alert generation + UI capture |
| `prod-smoke.mjs` | — | Smoke against the live prod deployment |

### Static clinical eval — `eval:clinical`
23 hand-labeled SOAP fixtures checked for **required** terms present and
**forbidden** (hallucinated) terms absent, plus citation grounding. Passes only
when all 23 satisfy their rules.

---

## 7. Feature test-case matrices (PR #31)

These two features shipped with the use-case review; below are the explicit
acceptance cases. The smoke suite does not yet assert the invite interaction
behaviorally — these were verified manually in a real browser (results noted).

### 7.1 Team invite UI (`/web/team`)

| ID | Precondition | Steps | Expected | Verified |
|---|---|---|---|---|
| INV-1 | Logged in as Owner | Open `/web/team`, click **Invite** | Modal opens with Email/Name/Role | ✅ |
| INV-2 | Modal open as Owner | Inspect Role options | Owner / Admin / Provider / Reviewer (Owner offered only to Owners) | ✅ |
| INV-3 | Valid email + name | Click **Send invite** | `POST /api/team/invite` → 201 | ✅ |
| INV-4 | Non-prod env | After send | `devInviteLink` accept URL surfaced inline (no email sent) | ✅ |
| INV-5 | After invite | Close modal | Pending-invites table shows invitee/role/"just now"/expiry + Resend/Cancel; counter increments | ✅ |
| INV-6 | Logged in as Provider/Reviewer | Open `/web/team` | Invite gated; invites list resolves empty (no forbidden API call) | by design |

### 7.2 Step 3.5 evidence layer (`EVIDENCE_SUGGESTIONS=true`)

| ID | Precondition | Steps | Expected | Verified |
|---|---|---|---|---|
| EVD-1 | Flag on, guideline-rich A&P | Run pipeline / `e2e:evidence` | ≥1 advisory suggestion, each citing a named guideline (ADA/ACC-AHA/USPSTF…) | ✅ live |
| EVD-2 | Flag on, thin note | Run pipeline | Appropriate restraint (few/zero suggestions, no fabrication) | ✅ live |
| EVD-3 | Visit with `soap.evidence[]` + transcript | Open `/web/visits/:id` | "Evidence & guidelines" card renders: strength chip, category, citation badge, recommendation, rationale, source | ✅ browser |
| EVD-4 | Any suggestion | — | **Never auto-applied** to the note (advisory only) | by design |
| EVD-5 | Empty transcript | `sanitizeEvidence` | All source indices dropped (no spurious `[0]` citation) | ✅ unit |
| EVD-6 | Flash call throws | Pipeline | Fails soft → `evidence: []`, draft not blocked | ✅ unit/code |

> **Render gate:** the evidence card lives inside the SOAP pane, which only
> renders when `visit.transcript && visit.soap` (`VisitDetailPage.tsx`). Real
> visits always have a transcript; a SOAP-without-transcript visit shows
> "No content yet." and hides the whole note. Keep this in mind when seeding
> visits for UI tests — seed a transcript too.

---

## 8. CI mapping

`.github/workflows/ci.yml` is **path-gated** (`dorny/paths-filter`):

- **doc-only PR** → only the `gate` job runs.
- **`apps/api/**` change** → API typecheck + unit + build.
- **`src/**` change** → frontend typecheck + unit + build.
- **any layer that affects the running stack** → Docker image build + Playwright smoke E2E.

The live `e2e:*` and `eval:*` suites are intentionally **not** in PR CI (cost +
non-determinism); run them locally or in staging. `deploy.yml` runs the
Playwright smoke against the freshly deployed stack as a post-deploy gate.

---

## 9. Testing gotchas (see CLAUDE.md for the full list)

- **#1** Rebuild the `scribe` image after `src/**` changes or e2e sees the old bundle.
- **#6** Playwright's bare `request` fixture has its own cookie jar — use `page.context().request` for session-shared API calls.
- **#9** `loginAsOwner(page)` **before** `getAccessToken` (refresh needs the session cookie).
- **#10** Tests own their own data — create patients/visits via the API.
