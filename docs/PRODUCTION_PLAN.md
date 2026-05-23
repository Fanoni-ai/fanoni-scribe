# Fanoni Scribe — Production Plan

**Status:** v1 — sequenced for pilot-ready in 5–7 weeks
**Owner:** Engineering
**Last updated:** 2026-05-22

---

## What "production" means here

Three concrete bars:

1. **Compliance bar** — every byte of PHI flows through BAA-eligible services. We can sign a BAA with a clinic without lying.
2. **Reliability bar** — visits never get lost. Pipeline retries gracefully. Backups exist. Pager fires on real incidents, not on transient noise.
3. **Safety bar** — the note we sign never contains findings the doctor didn't witness. Red flags get surfaced. Conflicts get caught before the prescription is sent.

Everything below is sequenced so each tier is shippable on its own — we can run a small pilot at the end of Tier 2 and an unrestricted clinic launch at the end of Tier 4.

---

## What's already done (the foundation)

### Pipeline + clinical
- ✅ Vertex AI on `fanoni` GCP project (BAA-eligible Gemini Pro multimodal + Flash)
- ✅ 3-step pipeline: transcribe (Pro multimodal) → extract (Pro structured) → ICD-10 + E/M (Flash). End-to-end ~40 s.
- ✅ **Transcript-anchored citations** on every claim with click-to-jump highlight; `[unverified]` flag for ungrounded claims
- ✅ **Multi-language documentation** — English / Spanish / Chinese / Vietnamese / Tagalog / Arabic / French / patient-match (per-tenant). USA-first language set per US Census top non-English languages.
- ✅ Real Postgres with FHIR-shaped tables: conditions, allergies, medications, family_history, observations, document_references, questionnaire_responses
- ✅ **Postgres row-level security** via NOBYPASSRLS `app` role; every tenant query inside `withTenant()`
- ✅ **BullMQ + Memorystore Redis** async queue; api enqueues, separate worker drains
- ✅ **GCP Healthcare API FHIR R4 dual-write** to `fanoni-ehr/synthea-r4`
- ✅ Audio capture (browser MediaRecorder) + live preview (Web Speech API) → **GCS upload** with 30-day lifecycle

### Auth + multi-tenant
- ✅ JWT auth (rotating refresh cookie, bcrypt-12 passwords, rate limiting)
- ✅ Owner / Admin / Provider / Reviewer roles
- ✅ Per-tenant settings: org name, address, timezone, state of practice, documentation language, consent template
- ✅ Audit log on every mutation, CSV export. *(Intended 7-year retention policy; nightly enforcement Cron is Tier 2.5 pending work.)*

### UI
- ✅ Responsive web shell — sidebar collapses to hamburger at <1024 px
- ✅ Web dashboard with KPIs + today's schedule + activity feed
- ✅ Visits / Patients / Team / Analytics / Audit log / Settings (all wired)
- ✅ Visit detail (audio scrubber, two-pane transcript ↔ SOAP, structured data cards with citation chips)
- ✅ Recording flow: Briefing → Consent (signature pad) → Record → Review → Sign — runs inside the desktop shell
- ✅ Mobile worklist + history for phone users (auto-redirect to desktop equivalents on wide screens)
- ✅ Patient-facing consent screen uses tenant-defined template (interpolates `{provider}` + `{retention_days}`)
- ✅ Consent is **annual evergreen** (Tier 3.13 shipped): sign once → valid 365 days, recurring patients are NOT re-prompted on their next visit. Backed by `person_consents` (source of truth) + `visit_consents` (per-visit audit snapshot). Per-visit `DocumentReference(kind='consent')` mirror still written on fresh signatures for FHIR compatibility.

### Infrastructure
- ✅ Cloud Run (api + worker + scribe) live in `us-central1`
- ✅ Cloud SQL Postgres 16, private IP, daily backups + 7-day PITR
- ✅ Memorystore Redis 7, BASIC, 1 GB
- ✅ Serverless VPC Access connector
- ✅ Secret Manager (JWT × 2, DB password, owner password)
- ✅ Artifact Registry container images
- ✅ Docker Compose stack for local dev with healthchecks

---

## Tier 1 — Pilot blockers (Week 1)

Without these we cannot accept real PHI from a real clinic.

| # | Item | Effort | Status |
|---|---|---|---|
| 1.1 | **GCP FHIR Store adapter** — writes Patient / Encounter / Composition / Condition / AllergyIntolerance / MedicationStatement / FamilyMemberHistory / Observation / DocumentReference / QuestionnaireResponse to `fanoni-ehr/synthea-r4` | 1–2 days | ✅ done |
| 1.2 | **Consent screen + signature** (mobile, full-screen) — patient signs before any recording starts; audit event written | 1–2 days | ✅ done |
| 1.3 | **Audio on Google Cloud Storage** (not disk volume) — required for multi-host deploy + lifecycle deletion | 1 day | ✅ done |
| 1.4 | **Background job queue** (BullMQ + Redis) — `/transcribe` returns immediately, worker drains. Sync mode still works as a fallback. | 2 days | ✅ done |
| 1.5 | **Postgres row-level security** — true tenant isolation enforced in the DB. App connects as a NOBYPASSRLS `app` role; every tenant-scoped query runs inside `withTenant()` which sets `app.tenant_id`. Verified: cross-tenant SELECT returns 0 rows, cross-tenant INSERT fails the WITH CHECK, cross-tenant UPDATE affects 0 rows. | 1 day | ✅ done |
| 1.6 | **Signed BAA with Google Cloud** for Vertex AI + Healthcare API + GCS | paperwork | 🔴 (user action) |

**Exit criteria:** a synthetic visit recorded on the mobile app produces real FHIR R4 resources in your `fanoni-ehr/synthea-r4` store within 60 seconds of "End visit", with full audit trail, surviving an api-container restart.

---

## Tier 2 — Reliability (Week 2)

Once a clinic is using it daily.

| # | Item | Status |
|---|---|---|
| 2.1 | **Deploy to Cloud Run** (api + worker + scribe). Internal-only api ingress; scribe routes /api/* via VPC connector. Min=1 on api & worker. | ✅ done |
| 2.2 | **Cloud SQL for Postgres** — `fanoni-pg`, db-custom-1-3840, PITR, daily backups, private IP. | ✅ done |
| 2.3 | **TLS via Cloud Load Balancer** — `scribe.fanoni.ai` DNS A record + Google-managed cert | ✅ live — static IP 8.232.63.235, global HTTPS LB → serverless NEG → Cloud Run scribe, managed cert ACTIVE (issuer Google Trust Services WR3, valid through Aug 2026) |
| 2.4 | **Cloud Logging** ship — structured logs from api container → log-based metrics + alerts (Cloud Run auto-ships stdout; log-based metrics still pending) | 🟡 partial |
| 2.5 | **Postgres backups** — Cloud SQL daily snapshots + 7-day PITR (built in). Off-account GCS dump still pending. | 🟡 partial |
| 2.6 | **Healthchecks + alerting** — Cloud Monitoring on api 500-rate, p95 latency, queue depth | 🔴 |
| 2.7 | **CI/CD pipeline** — GitHub Actions, Workload Identity Federation, path-gated build + deploy | ✅ shipped — `.github/workflows/ci.yml` (paths-filter splits frontend/api/docker/playwright; doc-only PR → only the `gate` job runs), `.github/workflows/deploy.yml` (push to main; WIF auth; rebuilds + redeploys ONLY the Cloud Run services whose source actually changed; runs migrations only if `apps/api/src/db/migrations/**` changed; concurrency-locked so two deploys can't race; smoke-tests `/api/health` after rollout). Unit tests via Vitest (12 tests, ~2 s total). E2E via Playwright (3 specs: auth, dashboard, multi-party setup) booted against `docker compose up -d --wait`. Bootstrap: `deploy/scripts/13-github-wif.sh` (one-shot) prints the four repo Variables to set. |

**Live URLs (Tier 2.1):**
- Frontend: https://fanoni-scribe-7tcanprtja-uc.a.run.app (public)
- API: https://fanoni-api-7tcanprtja-uc.a.run.app (internal-only)
- Cloud SQL: `fanoni:us-central1:fanoni-pg` (private IP `172.20.1.3`)
- Memorystore: `172.20.0.3:6379`
- Owner: `admin@fanoni.local` (password in Secret Manager `fanoni-scribe-owner-password`)

**Exit criteria:** stack runs on Cloud Run with zero local-only state. A `docker compose down` on your laptop has no effect on production.

---

## Tier 3 — Clinical safety (Week 3)

This is what stops the product from causing patient harm.

| # | Item | Status |
|---|---|---|
| 3.0 | **Transcript-anchored citations** *(shipped ahead of plan)* — Gemini emits source utterance indices per claim; UI renders blue `[N]` chips on HPI, A&P, plan items, ICD-10, vitals, meds, allergies, PMH; clicking jumps to + flashes the source utterance; claims without sources render `[unverified]` in red. Foundation for the eval harness. | ✅ done |
| 3.1 | **Hallucination eval harness** — 20+ labeled visits, automated regression suite measuring precision/recall on extracted findings. Uses citation coverage as leading hallucination metric. | 🔴 |
| 3.2 | **Red-flag detection** — chest pain + dyspnea, suicidal ideation, focal weakness → banner "this patient needs immediate evaluation" | 🔴 |
| 3.3 | **Allergy-vs-prescription conflict check** — before sign, run the proposed meds against the patient's allergy list (Penicillin + amoxicillin etc.) — uses free NIH RxNav API | 🔴 |
| 3.4 | **Drug interaction check** — OpenFDA labels + curated high-severity pair list; flag duplicate-class prescribing. DrugBank upgrade path documented. | 🔴 |
| 3.5 | **Note revision history** — every PATCH to a Composition creates a versioned row; sign records the version | 🔴 |
| 3.6 | **Co-signing for residents** — note can require attending sign-off before it leaves draft | 🔴 |
| 3.7 | **Right-to-be-forgotten flow** — deletes patient + every linked resource + audio file; audit log retained per HIPAA | 🔴 |

**Exit criteria:** an MD reviewer cannot find a safety-critical false positive in 100 consecutive auto-generated notes from synthetic audio.

### Multi-party + virtual visits

Today's pipeline supports a 2-person in-office visit (`DOCTOR` ↔ `PATIENT`).
Real visits often have more: a parent attending a paediatric visit, a legal
guardian for a cognitively-impaired patient, an interpreter, a nurse, family
members. And many visits are virtual (Zoom, Google Meet, Microsoft Teams) —
where the mic captures only the doctor's voice unless we tap into the
meeting's audio.

Three orthogonal problems, broken into shippable phases:

| # | Item | Effort | Status |
|---|---|---|---|
| 3.8 | **Multi-role diarization** — pre-visit setup screen where the doctor adds participants (role + name). Gemini gets the roster as context and diarizes among declared roles: DOCTOR, PATIENT, LEGAL_GUARDIAN, INTERPRETER, NURSE, FAMILY_MEMBER, OTHER_PROVIDER. Transcript shows colored role chips per speaker. Citations carry speaker role. SOAP attribution: "Per guardian…", "Per nurse, BP 138/82…" | 5 days | ✅ Phase 3a shipped — migration 008 + `visit_participants` table (RLS-enabled, EXCLUDE-constrained for one-doctor-one-patient), `/api/visits/:id/participants` CRUD, Gemini transcribe + extract take the roster as context, dynamic enum on the response schema scopes speaker labels to declared roles, pipeline loads participants and threads them through both steps, frontend `VisitSetupPage` between Briefing → Consent, colored role chips on the transcript pane |
| 3.9 | **System-audio capture for any meeting app** — recording screen gets a "I'm on a virtual call" toggle that switches mic capture to `getDisplayMedia({ audio: true })`. Works on Zoom, Meet, Teams, WhatsApp, anything that plays through the system mixer. Provider clicks "Share system audio" once at start. | 2 days | 🔴 |
| 3.10 | **Zoom Meeting SDK bot** — provider pastes a Zoom meeting URL; our backend bot joins as a participant; receives per-participant audio streams + speaker names from Zoom's SDK. No reliance on the doctor's mic. Cleanest data: Gemini sees the speakers already separated. | 7 days | 🔴 |
| 3.11 | **Google Meet + MS Teams bots** — same shape as 3.10, different SDKs | ~5 days each | 🔴 |
| 3.12 | **Voice enrollment** — at visit start, each participant says one sentence for ID. Speaker embedding used as a tiebreaker when diarization confidence drops below threshold. Only worth it if 3.8 alone misses voices in practice. | 3 days | 🔴 |
| 3.13 | **Per-participant annual consent** — each adult participant (patient + guardian + family + other) signs the recording-consent screen **once per 365 days**, NOT per visit. | 3 days | ✅ shipped — migration 009 (`person_consents` + `visit_consents` junction + automatic backfill of existing per-visit consents into the annual table). New service `services/consent-store.ts` with pure `classifyConsent()` policy (active/expired/revoked/missing). New routes `GET/POST /api/visits/:id/consents` (multi-signer status + per-slot signing), `GET/POST/DELETE /api/patients/:id/consents` (chart history + front-desk sign-out-of-visit + revoke). Legacy `POST /api/visits/:id/consent` rewired through the store as backwards-compat shim — returns `fromExisting: true` when an active annual consent already covers the patient (skips fresh signature, returns existing `validUntil`). Frontend ConsentPage rewritten as a multi-signer carousel: per-signer status strip with green/active or pending dots; signers with `status === 'active'` show "Active · valid until {date}" instead of the pad; signers with `expired`/`revoked`/`missing` are walked through one signature pad at a time; clinic staff (INTERPRETER/NURSE/OTHER_PROVIDER) never appear in the signers list — they're covered by the tenant BAA. PatientDetailPage gained a `Consent · N active` tab with full history + revoke (prompts reason → next visit re-prompts). 9 new unit tests pin the policy (boundary >, ISO string, revoked-trumps-valid, exemption set). |

**Recommended sequencing for multi-party:** 3.8 first (unlocks in-office multi-role TODAY; foundation for everything else). Then 3.9 (any-meeting-app virtual visits, ships in days). Then 3.10 (proper Zoom integration) only if a clinic prioritises Zoom workflow. 3.11–3.13 deferred until a clinic asks.

---

## Tier 4 — Usability + polish (Week 4)

What makes a clinic actually want to use it instead of typing their notes.

| # | Item | Status |
|---|---|---|
| 4.1 | **Streaming ASR** — live transcript appears on screen during the visit | 🟡 partial — Web Speech API live preview ships; true streaming via Gemini still pending |
| 4.2 | **Offline-first recording** — IndexedDB queue + retry; finishes upload when network returns | 🔴 |
| 4.3 | **Unified responsive shell** — one routing tree, sidebar collapses at <1024 px | ✅ done — Phase 1 shipped; Phase 2 (pixel-perfect responsive layouts) still pending |
| 4.4 | **Inline section editing + edit & re-sign** flow on the web | 🔴 |
| 4.5 | **EHR push** (external Bahmni / OpenMRS / Epic) — FHIR Store mirror already exists; needs per-tenant endpoint config | 🟡 partial |
| 4.6 | **⌘K command palette** + keyboard shortcuts | 🔴 |
| 4.7 | **Toast notifications + skeleton loaders** | 🔴 |
| 4.8 | **Consent template editor** | ✅ done — tenant-level template with `{provider}` + `{retention_days}` interpolation, rendered on the mobile consent screen |
| 4.9 | **Tenant Settings persistence** (org name, address, timezone, state, documentation language) | ✅ done |
| 4.10 | **Multi-language documentation** — English / Spanish / Chinese / Vietnamese / Tagalog / Arabic / French / patient — Gemini emits SOAP in the chosen language regardless of spoken language. USA-first per US Census. | ✅ done |
| 4.11 | **Account menu on Worklist** — sign-out moved behind a confirm dialog; quick switch to /web | ✅ done |
| 4.12 | **Smart resume from Worklist/History** — single-draft cases jump straight to /review; in-progress visits resume at consent/record | ✅ done |
| 4.13 | **Templates editor** (currently single hard-coded SOAP) | 🔴 |

**Exit criteria:** a provider can record a 15-minute visit, watch the transcript stream live, edit the SOAP inline, sign with a single tap, and the signed note lands in the clinic's existing EHR within 30 seconds.

---

## Tier 5 — Scale + business (post first pilot)

Goes alongside Week 5+ once the first clinic is live.

| | Items |
|---|---|
| Tenant scale | Email-based invites · SSO (Google Workspace / Microsoft) · sub-organizations (hospital with N clinics) · per-tenant data residency |
| Billing | Stripe subscription · per-provider/month metering · usage caps · LLM cost monitoring per tenant |
| Multi-language | Spanish + Chinese + Vietnamese + Tagalog + Arabic + French ✅ shipped Tier 4 · per-tenant config |
| Native apps | iOS + Android wrapper (Capacitor or React Native) — PWA covers 95% of needs but App Store presence matters for procurement |
| Advanced AI | MedGemma for second-opinion on tricky differentials · model A/B testing harness · prompt versioning |
| Compliance | SOC 2 Type 1 → Type 2 · HITRUST · pen test by external firm |

---

## Production deployment architecture

### Current (live, Tier 2.1)

```
                  Public Internet (HTTPS · Cloud Run-managed cert)
                                 │
                                 ▼
                  Cloud Run · scribe  (public, ingress=all)
                  (nginx + static React PWA)
                  ┌────────────────────────────────────┐
                  │  VPC connector (all-traffic egress)│──► Cloud Run · api
                  └────────────────────────────────────┘    (ingress=internal-and-LB,
                                                             allow-unauth at L7;
                                                             JWT at app layer; min=1)
                                                                    │
                                ┌───────────────────────────────────┼────────────────────────────┐
                                ▼                                   ▼                            ▼
                       Cloud SQL · Postgres 16        Cloud Storage · audio         Healthcare API · FHIR
                       (private IP, RLS, PITR,        (uniform IAM, 30d delete       (fanoni-ehr/synthea-r4)
                        daily backups, 7-day)         lifecycle)
                                ▲                            ▲                            ▲
                                │                            │                            │
                                └────── Memorystore ─── Cloud Run · worker ───── Vertex AI · Gemini Pro + Flash
                                        Redis 7         (always-on, no CPU      (BAA-eligible)
                                        (BullMQ broker) throttling, min=1)
```

### Target (Tier 2.3 — adds Cloud LB + custom domain)

```
                       app.fanoni.health  (custom domain)
                                 │
                                 ▼
                  Google Cloud Load Balancer  (TLS, Cloud Armor, single origin)
                  ├─────  /api/*  ─────────────────► Cloud Run · api
                  └─────  /*      ─────────────────► Cloud Run · scribe
```

All persistent storage stays in BAA-eligible Google services. Cloud Run pods are stateless. ADC auth means no service-account keys to manage.

---

## What's next

In priority order, the un-shipped work that unblocks a clinical pilot:

1. **Retention enforcement Cron** (Tier 2.5) — Cloud Scheduler job that nightly deletes expired audio + draft transcripts per tenant policy. Without it, PHI sits forever. **~3 days.**
2. **Right-to-be-forgotten** (Tier 3.7) — patient deletion cascade through Postgres + GCS + FHIR Store, with audit retention. HIPAA + NDPR requirement. **~3 days.**
3. **Red-flag detection banner** (Tier 3.2) — scan transcript + HPI for chest pain, suicidal ideation, focal weakness → red banner with cited utterances. **~2 days.**
4. **Allergy ↔ prescription conflict** (Tier 3.3) — uses free NIH RxNav API, blocks sign with override. **~2-3 days.**
5. **CI/CD via GitHub Actions** (Tier 2.7) — deploy script lands; needs Workload Identity Federation wiring + manual approval gate. **~1 day.**
6. **Custom domain + Cloud LB + TLS** (Tier 2.3) — once you own a domain. **~1 day.**

Beyond that, Tier 3 safety (revision history, drug interactions, co-signing) and Tier 4 polish (offline-first recording, inline editing, templates editor) are sequenced as a clinic pilot reveals priorities.
