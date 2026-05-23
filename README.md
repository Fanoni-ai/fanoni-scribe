# Fanoni Scribe

> Ambient AI scribe for clinics — record a doctor↔patient visit, get a draft SOAP note in 40 s, sign it, and have it land as FHIR R4 in a patient chart. Production-grade, HIPAA-shaped, multi-language.

**Live on Cloud Run:** https://fanoni-scribe-7tcanprtja-uc.a.run.app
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
- Patient consent flow with signature pad → stored as DocumentReference + audit event
- Row-level security in Postgres — `app` role is NOBYPASSRLS; every tenant-scoped query runs inside `withTenant()`

### Multi-tenant + multi-language
- Owner/Admin/Provider/Reviewer roles, bcrypt-12 passwords, rotating refresh tokens
- Per-tenant **documentation language** — English / French / Yoruba / Hausa / Igbo / "match patient's language". Same English audio → Yoruba SOAP if tenant prefers. ICD-10 codes stay international.
- Per-tenant **consent template** with `{provider}` + `{retention_days}` interpolation
- Per-tenant org name, address, timezone, state/region of practice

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

## Deploy to GCP

See [`deploy/README.md`](deploy/README.md). One-shot:

```sh
./deploy/scripts/run-all.sh
```

~20 minutes for a clean stand-up (Cloud SQL is the long pole at ~10 min). All scripts are idempotent.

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
| 2.3 Cloud LB + custom domain + TLS | 🔴 pending — currently on *.run.app |
| 2.6 Cloud Monitoring alerts | 🔴 pending |
| 2.7 GitHub Actions CI/CD with Workload Identity Federation | 🔴 partial — CI workflow shipped, deploy workflow pending |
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
