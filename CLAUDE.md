# CLAUDE.md — Fanoni Scribe agent guide

This file documents conventions, pre-push checks, and gotchas that have
each bitten us at least once. Read it before touching anything.

If you fix a real bug that took >30 minutes to find, **add it to the
gotchas section below** so future-you doesn't repeat it.

---

## What this app is

USA-first ambient AI scribe for clinics. Record a visit → 40 s pipeline →
signed SOAP note → FHIR R4 in chart. HIPAA-shaped, multi-tenant, RLS-isolated.

**Live**: https://scribe.fanoni.ai · **API health**: `/api/health`

---

## Pre-push checklist — RUN EVERY TIME

Never push without this passing locally. CI failures = lost minutes you
could have caught in seconds.

```sh
# 1. Typecheck both packages + e2e
npm run typecheck
(cd apps/api && npm run typecheck)
npx tsc --noEmit -p e2e/tsconfig.json

# 2. Unit tests
npm test
(cd apps/api && npm test)

# 3. Stack up + Playwright (only when touching frontend / e2e / api)
docker compose up -d --wait
docker compose exec -T api node dist/db/migrate.js
# Reset owner to a known password for the e2e:
docker compose exec -T api node -e "import('bcrypt').then(async b => { const { Pool } = await import('pg'); const pool = new Pool({ connectionString: process.env.DATABASE_URL }); const hash = await b.default.hash('test-admin-001', 12); await pool.query('UPDATE users SET password_hash=\$1 WHERE email=\$2', [hash, 'admin@fanoni.local']); process.exit(0); })"
OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=test-admin-001 \
  E2E_BASE_URL=http://localhost:8088 \
  npx playwright test --reporter=line
```

**Rebuild the scribe image when you change frontend code.** The Docker
image bakes the Vite bundle at build time — local `npm run dev` hot
reload doesn't apply to the docker compose stack. After any change to
`src/**` or `index.html`:

```sh
docker compose build scribe && docker compose up -d scribe
```

---

## Architecture quick-ref

```
Browser ↔ scribe.fanoni.ai (Cloud LB · TLS) ↔ Cloud Run · scribe (nginx + React)
                                              ↓ /api/* proxy via VPC connector
                                              Cloud Run · api (internal-only)
                                              ↓
                                              Cloud SQL · Postgres 16 (private IP, RLS)
                                              Memorystore · Redis 7 (BullMQ)
                                              Cloud Run · worker (BullMQ poller)
                                              GCS · audio bucket (30-day lifecycle)
                                              Vertex AI · Gemini 2.5 Pro + Flash
                                              Healthcare API · FHIR R4 store
```

- `src/` — Vite + React 18 + TS PWA frontend
- `apps/api/` — Express + TS backend (api entry: `src/index.ts`, worker: `src/worker.ts`)
- `apps/api/src/db/migrations/` — numbered SQL files; runner in `migrate.ts`
- `e2e/` — Playwright suite
- `deploy/scripts/` — gcloud bash scripts (`01-bootstrap.sh` … `15-…`)
- `.github/workflows/` — `ci.yml` (path-gated) + `deploy.yml` (WIF)
- `CLAUDE.md` — this file

---

## Gotchas — read these before changing the related code

### 1. Frontend changes need a scribe image rebuild
The docker-compose `scribe` service bakes Vite output at image build time.
After editing `src/**`, you MUST `docker compose build scribe && docker compose up -d scribe` before e2e will see the change. Symptom: page.goto goes to `/` instead of your new route (old bundle's catch-all `<Route path="*" element={<Navigate to="/" replace />} />` matched).

### 2. Migrations + Cloud SQL: backfill BEFORE FORCE RLS
`SET LOCAL row_security = off` does NOT bypass `ALTER TABLE … FORCE ROW LEVEL SECURITY`. Per Postgres docs, FORCE RLS applies even to the table owner. Locally the Postgres user is BYPASSRLS by attribute (works either way), but Cloud SQL's migrate role isn't. **Order rule**: create table → backfill (cross-tenant data) → THEN `ENABLE + FORCE` RLS + policies. Migration 009 was rewritten for exactly this.

### 3. Worker container needs its OWN healthcheck in docker-compose
The worker inherits the api Dockerfile's `HEALTHCHECK ... /api/health`, but the worker only serves `/health` (singular). Without the override in docker-compose, `docker compose up --wait` fails. Don't remove the worker healthcheck override.

### 4. WIF deploy: use access_token + docker/login-action
`gcloud auth configure-docker` registers a credential-helper that does SA self-impersonation → needs `iam.serviceAccounts.getAccessToken` permission → 403 in CI. **Pattern**: set `token_format: access_token` on `google-github-actions/auth@v2`, feed `steps.auth.outputs.access_token` to `docker/login-action@v3`. See `deploy.yml`.

### 5. Seed script prints `Password: <value>`, NOT `OWNER_PASSWORD=...`
Don't grep for `OWNER_PASSWORD=`. Use `awk '/^[[:space:]]*Password:/ {print $NF; exit}'`. And **call `::add-mask::` before echoing the seed output** so the password doesn't end up in plaintext workflow logs.

### 6. Playwright `request` fixture has a separate cookie jar
`@playwright/test`'s built-in `request` fixture is NOT cookie-shared with `page`. If you need API access in a test that uses the page's session: `page.context().request`. The bare `request` fixture is for purely-API tests.

### 7. ConsentPage retention number must come from tenant settings
Never hardcode `30` in `{retention_days}` interpolation. The number that gets read aloud to the patient on the consent screen MUST match what the GCS bucket lifecycle actually does. Source of truth: `tenant.audioRetentionDays` (column added in migration 010). UI in Settings → Data retention is bounded by the bucket lifecycle floor.

### 8. Documentation languages are USA-first
`'en' | 'es' | 'zh' | 'vi' | 'tl' | 'ar' | 'fr' | 'patient'` — US Census top non-English languages. Migration 011 dropped `yo/ha/ig` (Nigerian). When adding a new language, update **all** of: `gemini.ts` (`LANGUAGE_NAMES` + `DocumentationLanguage` type), `pipeline.ts` cast, `routes/tenant.ts` schema + interface, `src/lib/api.ts` `DocumentationLanguage`, `src/pages/web/AdminPage.tsx` (`LANGUAGE_DISPLAY` + dropdown), `VisitSetupPage.tsx` interpreter `LANG_OPTIONS`, README + PRODUCTION_PLAN. Plus a migration to extend the CHECK constraint.

### 9. Auth: `loginAsOwner` before `getAccessToken`
The e2e helper `getAccessToken` does `/api/auth/refresh` using the page's existing session. If you call it BEFORE `loginAsOwner`, refresh fails 401 ("No refresh token"). Sequence: `loginAsOwner(page)` → `page.context().request` → `getAccessToken(page, ctxRequest)` → `createTestPatient(ctxRequest, token)`.

### 10. Tests own their own data
The seed script creates the tenant + owner. Nothing else. Specs that need patients must create them via the API. Use `createTestPatient(request, token)` from `e2e/helpers.ts`. **Never** rely on "the first patient in the list" — there isn't one on a fresh CI run.

### 11. Action versions must declare `using: node24`
Don't use action versions that still declare `using: node20` in their `action.yml` — GitHub emits a deprecation warning today and the Node 20 runtime is removed Sept 16, 2026. Avoid the `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24` env-var escape hatch; it papers over the warning rather than fixing it. Before bumping an action, verify the target tag declares `using: node24` via:

```sh
gh api 'repos/<owner>/<repo>/contents/action.yml?ref=<tag>' --jq '.content' | base64 -d | grep using
```

Current pins (Node 24 native): `actions/checkout@v6`, `actions/setup-node@v6`, `actions/upload-artifact@v7`, `actions/cache@v5`, `dorny/paths-filter@v4`, `docker/setup-buildx-action@v4`, `docker/build-push-action@v7`, `docker/login-action@v4`, `google-github-actions/auth@v3`, `google-github-actions/setup-gcloud@v3`. When bumping in the future, run the `gh api` check above first.

### 12. nginx upstream resolution gets stale after api restarts
After rebuilding the api image + `docker compose up -d api`, scribe's nginx may keep resolving the OLD api container IP and return 404 on `/api/*`. Fix: `docker compose restart scribe`. Symptom: api responds 200 to direct `wget http://api:3001/api/health` from inside scribe container, but `curl http://localhost:8088/api/health` from host returns 404.

### 13. CI/CD secrets bootstrap is a ONE-TIME setup
`deploy/scripts/13-github-wif.sh` provisions the WIF pool + deployer SA + IAM bindings. Run it ONCE. Then paste the 4 printed Variables into GitHub Settings → Variables. Without these, `deploy.yml` fails on empty `workload_identity_provider`. Document in PR descriptions when this is a prerequisite.

### 14. Email suppression list MUST be checked before every send
`services/email/index.ts`'s `dispatch()` wrapper checks `email_suppressions` BEFORE calling the adapter, then logs + silently no-ops if the address is suppressed. Bypassing this wrapper (calling `LogDevAdapter.send()` / `SesAdapter.send()` directly) is a HIPAA-shaped foot-gun — re-emailing someone who complained gets us shut off by AWS reputation systems. Always use `sendXxxEmail(payload)`. If you add a new email template, add it via a `sendXxxEmail` function in `services/email/index.ts` that calls `dispatch()`. Never import adapters directly. Webhook at `/api/webhooks/ses` populates the suppression table from SES SNS bounce/complaint events — signature-validated via `sns-validator` and TopicArn-checked against `AWS_SNS_TOPIC_ARN`.

### 15. Production refuses to boot with `EMAIL_ADAPTER=log`
`env.ts` `process.exit(1)`s if `NODE_ENV=production` and `EMAIL_ADAPTER=log` (which is the default). Deploy must set `EMAIL_ADAPTER=ses` + `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` from Secret Manager + `EMAIL_FROM` + `AWS_REGION` + `AWS_SES_CONFIG_SET` + `AWS_SNS_TOPIC_ARN`. `09-deploy-api.sh` already wires these. If you see `EMAIL_ADAPTER=log is REFUSED in production` in Cloud Run logs, the secret mount or env var didn't take — re-run `16-ses-secrets.sh` + `09-deploy-api.sh`.

### 16. MedLM is REMOVED (2026-06); pipeline runs Gemini 3.x (migrated 2026-06-21)
Google sunset MedLM on 2025-09-29; the dead adapter (`services/medlm.ts`), `MED_PROVIDER`, and `MEDLM_MODEL` were removed entirely in June 2026. Steps 2+3 are Gemini (with `ICD10_PROVIDER=claude` as the only override). **Gemini 2.5 retires from Vertex AI on 2026-10-16** — we migrated ahead of it. The pipeline now runs `GEMINI_PRO_MODEL=gemini-3.1-pro-preview` (transcribe + extract) and `GEMINI_FLASH_MODEL=gemini-3.5-flash` (ICD-10). These 3.x models are served **ONLY from the `global` endpoint** — they 404 in `us-central1` (verified by probe 2026-06-09) — so deploy scripts 09/10 also set `GEMINI_LOCATION=global` (model endpoint only; FHIR/GCS/Cloud Run stay regional). `env.ts` defaults match. NOTE: `gemini-3.5-pro` was NOT yet exposed on the public/dev endpoint at migration time (pending GA), so we use `gemini-3.1-pro-preview` for the pro tier — it's the most capable pro 3.x that we can validate through the local pipeline (which uses the public `GOOGLE_AI_API_KEY` endpoint). When `gemini-3.5-pro` GAs, re-validate with a real dictation before swapping `GEMINI_PRO_MODEL`. Validated 2026-06-21: full pipeline (TTS-generated 2-speaker WAV → transcribe → SOAP → ICD-10) + `npm run eval:gold -- --live` (10/10, all thresholds met). Per gotcha #19, run `eval:gold --live` BEFORE any future `GEMINI_*_MODEL` swap. Note: the global endpoint may process inference in any region — confirm the data-residency posture before flipping prod.

### 17. `ICD10_AUGMENT_AWS=true` requires AWS Comprehend Medical account opt-in
Setting `ICD10_AUGMENT_AWS=true` enables a parallel-3-op AWS Comprehend Medical augment after step 3 — InferICD10CM (cross-checks ICD-10), InferRxNorm (NEGATION/PAST_HISTORY traits on meds), InferSNOMEDCT (PERTAINS_TO_FAMILY hallucination guard + NEGATION-aware filter that drops AWS ICD-10 additions for denied symptoms). **Comprehend Medical is gated per-AWS-account** — the first call returns `SubscriptionRequiredException: The AWS Access Key Id needs a subscription for the service`. To opt in: AWS Console → Comprehend Medical → Real-time analysis → analyze any text once → done. Requires the runtime IAM user/role to have access — we use the SES keys (`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`) since they're already wired. Verify via `/api/health` → `pipeline.comprehendMedicalAugment.{active,configured}`. The pipeline fails soft on every Comprehend op (allSettled), so a missed opt-in degrades to LLM-only without breaking anything — visible in worker logs as `pipeline: comprehend augment skipped — unconfigured` or each op's specific failure log. Empirically validated in dev (us-east-2, May 2026 — opt-in via console took 30s, augment fires in 1.5–2.0s per visit).

### 18. ICD-10 source/provenance is stamped in `soap.icd10[].source`
After the Comprehend augment, every code in `soap.icd10[]` carries `source: 'llm' | 'llm+aws-comprehend-medical' | 'aws-comprehend-medical'`. The UI renders a `✓ VERIFIED` green badge on cross-verified codes and an `AWS` amber badge on Comprehend-only codes. **Don't strip this field when transforming SOAP** — `pipeline.ts` preserves it through to the persisted `visits.soap` JSONB; the AmendModal + ReviewPage should likewise preserve it on edit. If you add a new code-mutation flow, propagate `source` + `rationale` (also persisted, used as the tooltip).

### 19. Hallucination guardrails gate signing — they are DETERMINISTIC by design (#66)
`services/guardrails.ts` runs four detectors over the SOAP + transcript:
span-grounding (cited claims must lexically support; catches wrong-but-non-empty
citation indices the old "unverified" pill missed), dose fidelity (every SOAP
dose must appear in the transcript — with spoken-number normalization so "one
thousand milligrams" matches "1000 mg"), red-flag omission recall (red-flags
SAID but not CHARTED), and PMH-conflict findings (family-hx/negated/hypothetical).
Findings persist to `soap.guardrails` (pipeline stamps them; the UI surfaces them
pre-sign). **The sign endpoint RE-RUNS `evaluateGuardrails` deterministically** —
it does NOT trust persisted findings — so it gates old visits too and never costs
model tokens. Blocking policy is deliberately NARROW (only hallucinated
family-hx-as-PMH and unsupported CRITICAL claims block; everything else is a
review warning) so notes stay signable. The pipeline also DROPS family-hx-as-PMH
from `extract.pmh` before persisting (was logged-but-kept before). If you change
the SOAP shape, keep `hpi/hpiSources`, `assessment/assessmentSources`,
`plan/planSources`, and `citations.medications[].dose` intact — the detectors key
off those. Regression gate: `npm run eval:gold` (in CI, replay mode); run
`npm run eval:gold -- --live` BEFORE any `GEMINI_*_MODEL` swap. The
clinician-dual-rated >=150-case gold set is still a TODO (needs real clinicians);
the seed corpus is `src/eval/fixtures/gold-redteam.jsonl`.

### 20. The proto→live seam is typed via `src/v2/bridge.ts` (#80)
The /v2 screens are designer-authored `.js` in `src/v2/proto/**` that read
`window.DATA` and call `window.fanoni*` action bridges. These were assigned via
`(window as unknown as {…}).x = …` casts, so a typo in a bridge method or a DATA
key compiled silently. `src/v2/bridge.ts` now `declare global`-augments `Window`
with every bridge + `DATA` + flags, so `live-data.ts` assigns them type-checked.
**When you add a new `window.fanoni*` bridge or a new DATA surface, add it to
`bridge.ts` first**, then assign in `live-data.ts`. Use `isLiveData()` /
`liveOrMock(live, mock)` from `bridge.ts` instead of re-inventing `!!D.live`.
`loadLiveData()` calls `freezeDataReference()` after the first load: `window.DATA`
keys stay mutable (so `fanoniReload` re-`Object.assign`s) but the *reference* is
locked — a stray `window.DATA = {…}` now throws instead of silently reverting
every screen to mock data. STILL DEFERRED (own PRs): extracting the 16 inline
live-wiring edits out of `proto/visit.js` into a typed adapter (a designer
re-import still wipes them), and self-hosting real fonts for `public/design/`
(its Google-Fonts preconnect beacons were removed; that export is not bundled).

---

## Workflow / commit hygiene

- **One PR per logical change.** Don't pile unrelated fixes into one PR — makes bisecting impossible.
- **Always run the full preflight (top of this file) before pushing.** Don't `git push` and let CI find what `npm test` would have found in 2 seconds.
- **Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>** in every commit you author.
- **No emojis in commit messages or code** unless the user explicitly asks for them. They explicitly asked NOT to use them.

---

## Useful one-liners

```sh
# Reset local owner password (after seed + when forgotten):
docker compose exec -T api node -e "import('bcrypt').then(async b => { const { Pool } = await import('pg'); const pool = new Pool({ connectionString: process.env.DATABASE_URL }); const hash = await b.default.hash('test-admin-001', 12); await pool.query('UPDATE users SET password_hash=\$1 WHERE email=\$2', [hash, 'admin@fanoni.local']); process.exit(0); })"

# Tail recent CI runs
gh run list --limit 5

# See why a run failed
gh run view <id> --log-failed | tail -40

# Re-trigger deploy with force=true (rebuilds all services)
gh workflow run deploy.yml --ref main -f force=true

# Trigger a manual migrate on prod
gcloud run jobs execute fanoni-scribe-migrate --region=us-central1 --project=fanoni
```
