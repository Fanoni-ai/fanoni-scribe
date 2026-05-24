# Fanoni Scribe

> Ambient AI scribe for clinics — record a doctor↔patient visit, get a draft SOAP note in 40 s, sign it, and have it land as FHIR R4 in a patient chart. Production-grade, HIPAA-shaped, multi-language.

**Live:** https://scribe.fanoni.ai · (Cloud Run direct: https://fanoni-scribe-7tcanprtja-uc.a.run.app)
**Default owner:** `admin@fanoni.local` (password printed by `deploy/scripts/03-secrets.sh` on first provisioning; or retrieve from Secret Manager `fanoni-scribe-owner-password`).

---

## What's shipped

### Pipeline
- 3-step Vertex AI Gemini pipeline (Pro multimodal transcribe → Pro structured extract → Flash ICD-10 + E/M)
- ~40 s end-to-end for a typical visit on Cloud Run
- BullMQ + Memorystore Redis queue (api enqueues, separate worker drains)
- All audio in Google Cloud Storage with **30-day delete lifecycle** (provisioned by `deploy/scripts/04b-gcs-bucket.sh`)
- Postgres source of truth + dual-write to Google Healthcare API FHIR R4 store

### Clinical safety
- **Transcript-anchored citations** — every claim in the SOAP note (HPI, A&P, plan items, ICD-10, meds, allergies, PMH, vitals) carries the utterance indices that ground it. Click `[N]` → transcript scrolls + flashes the spoken statement. Claims with no source render `[unverified]` in red.
- Audit log on every mutation (CSV export, intended 7-year retention policy — enforcement Cron is **still pending**, see PRODUCTION_PLAN Tier 2.5)
- **Annual evergreen consent (Tier 3.13)** — patient (and any declared non-staff participant) signs the recording-consent screen once; valid 365 days; revocable any time; recurring patients are not re-prompted on subsequent visits. Backed by `person_consents` + `visit_consents` snapshot for the per-visit audit trail. Clinic staff (interpreter/nurse/other-provider) are exempt under the tenant BAA.
- Row-level security in Postgres — `app` role is NOBYPASSRLS; every tenant-scoped query runs inside `withTenant()`

### Multi-tenant + multi-language + multi-party
- Owner/Admin/Provider/Reviewer roles, bcrypt-12 passwords, rotating refresh tokens
- Per-tenant **documentation language** (USA-first per US Census) — English / Spanish / Chinese / Vietnamese / Tagalog / Arabic / French / "match patient's language". Same English audio → Spanish SOAP if tenant prefers. ICD-10 codes stay international.
- Per-tenant **consent template** with `{provider}` + `{retention_days}` interpolation
- Per-tenant org name, address, timezone, state/region of practice
- **Multi-party visits (Tier 3.8)** — pre-visit setup screen declares everyone present beyond the doctor + patient: legal guardian, interpreter (with BCP-47 language), nurse, family member, other provider. Gemini diarizes by declared role; transcript shows colored role chips; SOAP attributes statements correctly ("Per guardian, the patient has had…", "Per nurse, BP 138/82").

### UI
- Responsive web shell — same routes, adapts at <1024 px (sidebar collapses to hamburger)
- Web dashboard (KPIs, today's schedule, activity)
- Visits / Patients / Team / Analytics / Audit log / Settings
- Visit detail with audio waveform player + two-pane transcript ↔ SOAP + structured-data cards
- Recording flow: Briefing → Consent → Record (live preview via Web Speech API) → Review → Sign

### Infrastructure (live on GCP, us-central1)
- Cloud Run · scribe (frontend + nginx reverse proxy, public)
- Cloud Run · api (`--ingress=internal-and-cloud-load-balancing` — reachable only from inside the VPC or a Cloud LB; JWT auth at the app layer; min=1)
- Cloud Run · worker (BullMQ poller, min=1, no CPU throttling)
- Cloud SQL Postgres 16 (private IP, daily backups + 7-day PITR)
- Memorystore Redis (BASIC, 1 GB, BAA-eligible)
- Serverless VPC Access connector
- Secret Manager (JWT × 2, DB password, owner password)
- Artifact Registry for container images
- All BAA-eligible Google services

---

## Run it locally

```bash
# One-time
cp .env.example .env   # fill in JWT secrets + GOOGLE_AI_API_KEY for dev mode
docker compose up -d

# Then:
docker compose exec api node dist/db/migrate.js
docker compose exec api node dist/db/seed.js   # prints initial owner password
```

Visit http://localhost:8088, log in with the printed owner credentials.

## Running Scribe + Fanoni EHR together (full integration)

To develop or test the complete recording workflow — pre-visit FHIR sync, SSO, post-visit note import — run both apps at the same time.

### 1. Boot Fanoni Scribe

```bash
cd /path/to/fanoni-scribe
cp .env.example .env   # then fill in the values below
docker compose up -d
docker compose exec api node dist/db/migrate.js
docker compose exec api node dist/db/seed.js   # prints owner credentials
```

Key values in Scribe's `.env` for EHR integration:

```env
EHR_FHIR_BASE_URL=http://host.docker.internal:8103   # EHR FHIR server (inside docker)
FRONTEND_ORIGIN=http://localhost:5174                 # allow EHR origin through CORS
```

### 2. Boot Fanoni EHR

```bash
cd /path/to/fanoni-ehr/docker
docker compose up -d       # FHIR backend: postgres + redis + medplum-server

cd ..
VITE_SCRIBE_BASE_URL=http://localhost:8088 npm run dev   # http://localhost:5174
```

Or add `VITE_SCRIBE_BASE_URL=http://localhost:8088` to the EHR's `.env` file so you don't have to prefix every `npm run dev`.

### 3. Create a matching provider account

Each doctor needs an account in **both systems with the same email address**.

**In the EHR:** create a Practitioner with email `dr@example.com` (or use one from the Synthea import).

**In Scribe:** go to `http://localhost:8088/web/team` → Invite member → enter the same email. Or via SQL:

```bash
docker compose exec postgres psql -U fanoni -d fanoni_scribe -c "
INSERT INTO users (id, tenant_id, email, name, role)
VALUES ('usr_dev1', 'org-default', 'dr@example.com', 'Dr. Dev', 'Provider')
ON CONFLICT (tenant_id, email) DO NOTHING;"
```

### 4. Verify end-to-end

1. Open EHR at `http://localhost:5174`, sign in as the provider.
2. Go to `/dashboard` → the **Scribe panel** (top of the right column) should show **"Ready"** (green) — SSO runs automatically on load, no second password needed.
3. Open any encounter chart → click **Record** → Scribe opens in a new tab with the patient's problems, meds, and allergies already loaded.
4. Record the visit → Gemini generates SOAP (~40 s) → sign the note in Scribe.
5. Back in the EHR encounter chart → click **"Scribe ▾"** → select the visit → SOAP sections pre-fill → sign in EHR → FHIR Composition created.

### Environment variable summary (integration)

| Variable | Set in | Value |
|---|---|---|
| `EHR_FHIR_BASE_URL` | Scribe `.env` | `http://host.docker.internal:8103` (local) |
| `FRONTEND_ORIGIN` | Scribe `.env` | `http://localhost:5174` (EHR origin) |
| `VITE_SCRIBE_BASE_URL` | EHR `.env` | `http://localhost:8088` (Scribe base URL) |

---

## Test

```sh
# Unit (Vitest, both packages — pure functions, milliseconds)
npm test                       # frontend  (4 tests: format, api wire contract)
cd apps/api && npm test        # api       (8 tests: ids, error handler, multi-party contract)

# E2E (Playwright, smoke — auth, dashboard, multi-party setup, SSO)
docker compose up -d --wait    # boots api + worker + scribe + postgres + redis
npm run e2e:install            # one-time: pull chromium
npm run e2e                    # ~30 s on a warm cache

# SSO + EHR integration tests (requires Fanoni EHR also running)
# Start EHR dev server first: cd fanoni-ehr && npm run dev
EHR_URL=http://localhost:5174 \
EHR_ADMIN_EMAIL=admin@example.com \
EHR_ADMIN_PASSWORD=medplum_admin \
npx playwright test e2e/tests/sso-ehr.spec.ts --reporter=list
```

CI mirrors this exactly — see `.github/workflows/ci.yml`. The SSO integration tests run only when `EHR_URL` is set (not in the standard CI path, which only boots the scribe stack). **Path-gated** so a README-only PR runs only the `gate` job; an `apps/api/` change skips the frontend bundle; an `src/` change skips the api typecheck. The full pipeline (frontend + api + docker + Playwright) only runs when something in every layer changes.

## EHR Integration (Fanoni EHR SSO)

Fanoni Scribe integrates with [Fanoni EHR](https://github.com/fanoni/fanoni-ehr) so doctors sign in once and are automatically authenticated into Scribe — no second password, no navigation required.

SSO now runs **automatically when the EHR dashboard loads**. The `ScribePanel` component (top of the right column) connects silently and shows a **"Start recording"** button once ready. `/scribe` redirects to `/dashboard`.

### How SSO works

```
EHR dashboard loads → ScribePanel mounts
  │
  │  1. Try sessionStorage token → GET /api/auth/me  (warm session)
  │  2. Try httpOnly cookie     → POST /api/auth/refresh
  │  3. EHR JWT                → POST /api/auth/sso/ehr   { ehrToken, projectId, tenantName }
  │
  ├─► GET ${EHR_FHIR_BASE_URL}/oauth2/userinfo          validates token → { sub: PractitionerID }
  ├─► GET ${EHR_FHIR_BASE_URL}/fhir/R4/Practitioner/{sub}  reads email from telecom
  ├─► SELECT * FROM users WHERE tenant_id=$1 AND email=$2  looks up scribe account
  └─► signAccess() + signRefresh() + httpOnly cookie     issues session
  │
  ▼
{ accessToken, user }   ←  stored in sessionStorage('fanoni_scribe_token')
                            panel shows "Ready" (green) · "Start recording" button live
```

The doctor's EHR session token is only used to validate their identity — it is **never stored**. No PHI crosses the boundary during SSO.

### Setup

1. **Create a scribe account** for each doctor with the **same email address** as their EHR Practitioner resource:
   ```sql
   INSERT INTO users (id, tenant_id, email, name, role)
   VALUES ('usr_...', 'org-default', 'dr.smith@clinic.com', 'Dr. Smith', 'Provider');
   ```
   Or use the admin UI at `/web/team` → Invite member.

2. **Set `EHR_FHIR_BASE_URL`** in the scribe API's environment:
   - Local dev (docker compose): `EHR_FHIR_BASE_URL=http://host.docker.internal:8103`
   - Production: `EHR_FHIR_BASE_URL=https://fhir.yourehr.example.com`

3. **Add the EHR origin** to `FRONTEND_ORIGIN` so the SSO fetch isn't blocked by CORS:
   - Example: `FRONTEND_ORIGIN=https://scribe.fanoni.ai,https://ehr.fanoni.ai`

4. **Set `VITE_SCRIBE_BASE_URL`** in the EHR's environment:
   - Local dev: `VITE_SCRIBE_BASE_URL=http://localhost:8088`
   - Production: `VITE_SCRIBE_BASE_URL=https://scribe.fanoni.ai`

### Privacy & security considerations

- **No shared secret**: SSO uses the EHR's standard OIDC `/oauth2/userinfo` endpoint — the scribe server never holds the EHR's signing key.
- **Email matching only**: No patient data (PHI) is involved in the SSO flow.
- **Practitioner must be pre-provisioned**: An admin must explicitly create the scribe account with the matching email. Automatic account creation on first SSO login is intentionally not supported — it would allow any EHR user to gain scribe access without admin approval.
- **Short-lived tokens**: Scribe access tokens expire in 15 minutes; refresh tokens rotate on every use and expire in 14 days.
- **HIPAA posture**: The SSO handshake travels over TLS (required in production). No ePHI is exchanged — only the practitioner's identity (email/name/role).

### Full visit workflow

#### Before the visit — start recording from the EHR

From any encounter chart, click **"Record"** in the header. The EHR reads the patient's live FHIR chart (active Conditions, MedicationRequests, AllergyIntolerances) and pushes it to Scribe:

```
POST /api/visits/from-ehr  { ehrPatientId, mrn, patientName, chiefComplaint,
                              problems, meds, allergies }
```

Scribe upserts the patient (linking `fhir_patient_id` and refreshing the chart snapshot), creates a new visit, and opens the Scribe briefing page in a new tab pre-loaded with the patient's real EHR data. The Gemini pipeline receives problems, meds, and allergies as context — so the AI has accurate background before transcription starts.

#### After the visit — import the note into the EHR

1. Open the patient's encounter chart in the EHR.
2. Click **"Scribe ▾"** in the Visit note card header.
3. Select the matching visit → all four SOAP sections (Subjective/Objective/Assessment/Plan) pre-fill.
4. Review, edit, and sign → note saved as a FHIR Composition.

The import uses `GET /api/visits?limit=10` with the stored scribe access token — no additional auth step.

---

## Deploy to GCP

See [`deploy/README.md`](deploy/README.md). One-shot for a fresh project:

```sh
./deploy/scripts/run-all.sh
```

~20 minutes for a clean stand-up (Cloud SQL is the long pole at ~10 min). All scripts are idempotent.

Day-2 deploys are automatic on push to `main` via `.github/workflows/deploy.yml`. Bootstrap once with `./deploy/scripts/13-github-wif.sh` — it provisions the Workload Identity pool + deployer service account + IAM bindings, then prints the four repo Variables you paste into GitHub. After that, every PR that lands on main only rebuilds + redeploys the services whose source actually changed; migrations only run if `apps/api/src/db/migrations/**` changed.

### Production email (AWS SES)

Email (signup-verify, password-reset, team-invite, password-changed-notification) is sent via AWS SES — BAA-eligible, sub-cent per send.

**One-time setup** (per AWS account):

```sh
# 1. Provision SES identity, configuration set, SNS topic, runtime IAM user.
#    Prints DKIM CNAMEs you must add to fanoni.ai DNS + an access key (once).
./deploy/scripts/15-ses-setup.sh

# 2. Push the printed access key into GCP Secret Manager + grant the api SA access.
./deploy/scripts/16-ses-secrets.sh

# 3. Redeploy the api so it picks up EMAIL_ADAPTER=ses + the new secret mounts.
./deploy/scripts/09-deploy-api.sh
```

**DNS records to add at your fanoni.ai registrar** (Namecheap / GoDaddy / other):

| Type | Name | Value |
|---|---|---|
| CNAME | `<dkim-token-1>._domainkey.fanoni.ai` | `<dkim-token-1>.dkim.amazonses.com` |
| CNAME | `<dkim-token-2>._domainkey.fanoni.ai` | `<dkim-token-2>.dkim.amazonses.com` |
| CNAME | `<dkim-token-3>._domainkey.fanoni.ai` | `<dkim-token-3>.dkim.amazonses.com` |
| TXT   | `fanoni.ai` (apex) | `v=spf1 include:amazonses.com ~all` (merge with existing SPF) |
| TXT   | `_dmarc.fanoni.ai` | `v=DMARC1; p=none; rua=mailto:dmarc-reports@fanoni.ai` |

The 3 DKIM tokens are printed by `15-ses-setup.sh` — copy them from there. Wait 5-30 min after adding for AWS to verify; re-run the script and `VerifiedForSendingStatus=True` confirms.

> **SPF gotcha:** you can have at most ONE SPF record per domain. If you already have a `v=spf1 …` TXT record, merge `include:amazonses.com` into it — don't add a second.

**SES sandbox → production:** new AWS accounts start in sandbox (200/day, can only send to verified addresses). After DKIM is green, file a production-access request at AWS Console → SES → Account dashboard → Request production access. Approval usually 24-48h. Until then, you can only send to addresses you've verified via `aws sesv2 create-email-identity --email-identity <addr>` + the click-link.

**Bounce/complaint handling:** SES publishes events to SNS, which POSTs to `/api/webhooks/ses` (the api endpoint). Bounces (permanent only) and complaints add the address to `email_suppressions`, and every future send checks this table first. AWS-side suppression also enabled as a second layer.

**Local dev:** keep `EMAIL_ADAPTER=log` (the default). The `LogDevAdapter` prints the rendered email + clickable link to stdout — `docker compose logs -f api | grep email`. Production refuses to boot with `EMAIL_ADAPTER=log` to prevent accidentally leaking reset tokens into Cloud Run logs.

## Architecture

```
                       Internet (HTTPS · Cloud Run-managed cert)
                                  │
                                  ▼
                  ┌──────────────────────────────┐
                  │  Cloud Run · scribe          │  public, scale 0→N
                  │  (nginx + static React PWA)  │  reverse-proxies /api/*
                  │  ┌───────────────────────┐   │
                  │  │ VPC connector egress  │───┼──► Cloud Run · api  (internal-only)
                  │  └───────────────────────┘   │
                  └──────────────────────────────┘
                                                          │
                                                          ├──► Cloud SQL · Postgres (private IP, RLS, PITR)
                                                          ├──► Memorystore · Redis (BullMQ broker)
                                                          ├──► Cloud Storage · audio bucket (30-day lifecycle)
                                                          ├──► Vertex AI · Gemini Pro + Flash (BAA-eligible)
                                                          └──► Healthcare API · FHIR R4 store (fanoni-ehr/synthea-r4)

                  ┌──────────────────────────────┐
                  │  Cloud Run · worker          │  internal, always-on
                  │  (BullMQ poller, min=1)      │  3-step pipeline runs here
                  └──────────────────────────────┘
```

Mobile devices use the same `/web/*` routes — the shell adapts.

## Repo layout

```
fanoni-scribe/
├── README.md                   ← this file
├── Dockerfile                  ← scribe (nginx + static PWA) production image
├── docker-compose.yml          ← local stack (api + worker + scribe + postgres + redis)
├── index.html · vite.config.ts ← Vite + PWA bundling
├── public/                     ← PWA icons, manifest, splash
├── src/                        ← React + TypeScript frontend
│   ├── App.tsx                 ← single responsive router (no more dual mobile/web shells)
│   ├── components/             ← AppShell, CitationBadge, SignaturePad, Topbar, …
│   ├── pages/web/              ← Dashboard, Visits, VisitDetail (rich), Patients, Team, …
│   ├── pages/mobile/           ← Worklist / Briefing / Consent / Record / Review / History
│   │                              (mobile-shaped; redirect to /web equivalents on desktop)
│   ├── lib/                    ← api client, auth context, recorder, live preview (Web Speech)
│   └── styles/                 ← tokens.css, mobile.css, web.css (responsive)
├── apps/api/                   ← Express + TypeScript backend
│   ├── Dockerfile              ← api / worker production image
│   ├── src/
│   │   ├── server.ts           ← express app, CORS, rate limit, router mount
│   │   ├── index.ts            ← api entry (`node dist/index.js`)
│   │   ├── worker.ts           ← BullMQ worker entry (`node dist/worker.js`)
│   │   ├── db.ts               ← runtime pool (SET ROLE app) + admin pool; withTenant()/withRlsOff()
│   │   ├── db/migrations/      ← 001…007 SQL migrations
│   │   ├── routes/             ← auth, patients, visits, audio, clinical, team, tenant, audit
│   │   ├── services/
│   │   │   ├── gemini.ts       ← 3-step Vertex AI pipeline (transcribe → extract → suggestIcd10)
│   │   │   ├── pipeline.ts     ← orchestrates the 3 steps + persists + mirrors to FHIR
│   │   │   ├── clinical-writer.ts  ← FHIR-shaped DB writes
│   │   │   ├── fhir-store.ts   ← GCP Healthcare API REST adapter
│   │   │   ├── storage.ts      ← local + GCS drivers
│   │   │   └── anthropic.ts    ← optional Claude ICD-10 fallback (env-gated)
│   │   └── …
│   └── package.json
├── docker/                     ← nginx config template + scribe entrypoint + security snippet
├── deploy/                     ← gcloud bash scripts (01…12) + PLAN.md + README.md
├── docs/
│   ├── PRODUCTION_PLAN.md      ← tier-by-tier roadmap with status
│   ├── FANONI_SCRIBE_PLAN.md   ← original implementation plan (historical)
│   └── TEST_PLAN.md
├── legacy/                     ← original design-pack prototype (kept for reference)
└── .github/workflows/
    └── ci.yml                  ← typecheck + production image build on PRs
```

## What's pending (from PRODUCTION_PLAN.md)

| Tier | Status |
|---|---|
| 1.1–1.5 Pilot blockers (FHIR Store, consent, GCS audio, BullMQ, RLS) | ✅ all done |
| 1.6 Signed BAA with Google Cloud | 🟡 paperwork — your action |
| 2.1/2.2 Cloud Run + Cloud SQL deployment | ✅ live |
| 2.3 Cloud LB + custom domain + TLS | ✅ live — https://scribe.fanoni.ai (Google managed cert, valid through Aug 2026) |
| 2.6 Cloud Monitoring alerts | 🔴 pending |
| 2.7 GitHub Actions CI/CD with Workload Identity Federation | ✅ shipped — path-gated CI (`ci.yml`) skips full pipeline on doc-only PRs; deploy workflow (`deploy.yml`) only rebuilds + redeploys the Cloud Run services whose source changed; Vitest unit + Playwright smoke E2E; bootstrap via `deploy/scripts/13-github-wif.sh` |
| 3.1 Hallucination eval harness | 🔴 |
| 3.2 Red-flag detection (chest pain / SI / focal weakness) | 🔴 |
| 3.3 Allergy ↔ prescription conflict (RxNav) | 🔴 |
| 3.4 Drug interaction check (OpenFDA / DrugBank) | 🔴 |
| 3.5 Note revision history (versioned PATCH) | 🔴 |
| 3.6 Co-signing for residents | 🔴 |
| 3.7 Right-to-be-forgotten | 🔴 |
| 3.x **Citations (transcript-anchored claims)** | ✅ shipped early — unlocks eval harness scoring |

See [`docs/PRODUCTION_PLAN.md`](docs/PRODUCTION_PLAN.md) for the full plan.

## License

Proprietary. Do not redistribute outside the team.
