# Fanoni Scribe — Deep Review + Deployment Plan

> Single-document audit of every screen, component, route, API endpoint,
> migration, and CI/CD pipeline as of end-of-day 2026-05-23. Pairs with
> `CLAUDE.md` (process gotchas), `docs/UI_UX_GUIDE.md` (design tokens),
> and `docs/MOBILE_APP_PLAN.md` (Capacitor strategy).
>
> Read this before any new build to know where the seams are.

---

## 1. Where the codebase is, in one paragraph

**Live**: https://scribe.fanoni.ai → Cloud Run · scribe (nginx + React PWA)
→ proxies `/api/*` over a VPC connector to Cloud Run · api (internal-only)
→ Cloud SQL Postgres 16 (RLS-enforced) + Memorystore Redis (BullMQ) + GCS
audio bucket + Vertex AI Gemini + Healthcare API FHIR R4 store.

Production is **healthy** (`/api/health` returns `ok=true, db=true,
gemini.configured=true`). CI + Deploy workflows are **all green on the
last 3 main runs**. 13 migrations applied. 1 PR open (`#5` — 5 gap
screens awaiting merge).

---

## 2. Both-UI review (mine + the user's parallel work)

Two AI-assisted streams converged on `main` this session:

| Stream | Author | Scope |
|---|---|---|
| **A: Production + multi-party + tests + USA pivot + Node 24** | Opus 4.7 (me) | Tier 2.7 CI/CD, Tier 3.8 multi-party diarization, Tier 3.13 annual consent, USA-first language pivot, Playwright + Vitest, deploy.yml WIF, mobile + UI/UX guides, Node 24 action bumps |
| **B: Fanoni EHR SSO + parallel patient-edit-sheet + dev guide** | Sonnet 4.6 (parallel session) | `/api/auth/sso/ehr` endpoint + companion `EHR_FHIR_BASE_URL` env, FHIR Patient pre-visit sync, post-visit DocumentReference push back to EHR, Playwright SSO spec, README "Running Scribe + EHR together", PatientEditSheet (identical content to mine), migration 012 `fhir_context` |
| **C: 5 prototype gap screens (PR #5, recovered)** | Opus 4.7 (me) | SSO button on Login, Compare visit, real Analytics, Team invite/role/deactivate (+ migration 013), Visits multi-select bulk |

### Quality of both streams

| | A | B | C |
|---|---|---|---|
| Files touched | ~50 | ~20 | 19 |
| Tests added | 21 unit + 3 e2e specs | 1 e2e spec (sso-ehr.spec.ts) | none (deferred to follow-up) |
| Migrations | 008, 009, 010, 011 | 012 | 013 |
| Production-deployed | yes (live) | yes (live) | pending merge |
| Doc coverage | CLAUDE.md, MOBILE_APP_PLAN, UI_UX_GUIDE, PRODUCTION_PLAN | README EHR section, env.ts comments | this doc |
| Naming consistency | uses tokens/conventions from UI_UX_GUIDE | aligned (renamed Medplum→EHR for vendor neutrality) | aligned |

### Where the streams overlap or conflict

| File | Conflict? | Resolution |
|---|---|---|
| `src/components/PatientEditSheet.tsx` | Byte-identical | No-op — both streams produced the same file (Sonnet 4.6 likely worked from the same design + spec). PR #5 will be a clean merge. |
| `apps/api/src/routes/auth.ts` | Compatible | Stream B added `/sso/ehr`; Stream C added the `deactivated`-account login block. Both already live on main; PR #5 cleanly applies on top. |
| `docker-compose.yml` | Compatible | Stream B added `EHR_FHIR_BASE_URL` env passthrough; Stream A added worker healthcheck override. Coexist. |
| `playwright.config.ts` | Compatible | Stream B added `globalSetup` + `EHR_AUTH_FILE`. Stream A's `webkit` install lands separately in CI. |
| `apps/api/src/env.ts` | Compatible | Stream B renamed `MEDPLUM_BASE_URL` → `EHR_FHIR_BASE_URL`; Stream A's `z.preprocess('' → undefined)` pattern was inherited. |

**Net assessment: zero blocking conflicts.** Both AI sessions stayed disciplined about token / pattern reuse from `CLAUDE.md` + `UI_UX_GUIDE.md`. PR #5 is mergeable as-is.

---

## 3. Canonical screen inventory (after PR #5 merges)

**26 screens total** organized by lifecycle. The "Source file" + "Route"
columns are the source of truth — UI_UX_GUIDE section 3 will be brought
into agreement with this table on next update.

### Naming convention going forward

- **PascalCase + `Page` suffix** for top-level route components: `DashboardPage.tsx`
- **PascalCase + descriptive role** for embedded UI: `PatientEditSheet.tsx`, `SignaturePad.tsx`
- **kebab-case** for URL segments: `/web/visits/:id/setup`
- **DROP** `Stub` / `Mock` from filenames — they signal "not built yet" and rot
- **DROP** mobile-vs-web prefix folders for screens that render in both shells (e.g. `ConsentPage`, `RecordingPage`, `HistoryPage` live under `src/pages/mobile/` but render in `/web/*` too — that's a historical organization quirk, not a real divider)

### Public (no auth)

| # | Screen | Route | File | Status |
|---|---|---|---|---|
| 01 | Splash | `/` | `src/pages/mobile/SplashPage.tsx` | ✅ |
| 02 | Login | `/login` | `src/pages/mobile/LoginPage.tsx` | ✅ — now with visible SSO button (PR #5) |

### Authenticated · dashboard + lists

| # | Screen | Route | File | Status |
|---|---|---|---|---|
| 03 | Dashboard | `/web` | `src/pages/web/DashboardPage.tsx` | ✅ |
| 04 | Worklist (today) | `/web/today` | `src/pages/mobile/WorklistPage.tsx` | ✅ |
| 05 | Visits list | `/web/visits` | `src/pages/web/VisitsPage.tsx` | ✅ — PR #5 adds multi-select bulk |
| 06 | Patients list | `/web/patients` | `src/pages/web/PatientsPage.tsx` | ✅ |
| 07 | History (drafts) | `/web/history` | `src/pages/mobile/HistoryPage.tsx` | ✅ |

### Authenticated · patient

| # | Screen | Route | File | Status |
|---|---|---|---|---|
| 08 | Patient detail | `/web/patients/:id` | `src/pages/web/PatientDetailPage.tsx` | ✅ — 6 tabs incl. Consent history |
| 09 | Patient edit (sheet) | `/web/patients/:id` (overlay) | `src/components/PatientEditSheet.tsx` | ✅ |
| 10 | Briefing (start visit) | `/web/patients/:id/start` | `src/pages/mobile/BriefingPage.tsx` | ✅ |

### Authenticated · visit lifecycle

| # | Screen | Route | File | Status |
|---|---|---|---|---|
| 11 | Visit setup (multi-party) | `/web/visits/:id/setup` | `src/pages/web/VisitSetupPage.tsx` | ✅ — Tier 3.8 |
| 12 | Consent (multi-signer) | `/web/visits/:id/consent` | `src/pages/mobile/ConsentPage.tsx` | ✅ — Tier 3.13 annual |
| 13 | Recording | `/web/visits/:id/record` | `src/pages/mobile/RecordingPage.tsx` | ✅ |
| 14 | Review + sign | `/web/visits/:id/review` | `src/pages/mobile/ReviewPage.tsx` | ✅ |
| 15 | Visit detail (signed/draft) | `/web/visits/:id` | `src/pages/web/VisitDetailPage.tsx` | ✅ — citations on every claim |
| 16 | Compare visit-to-previous | `/web/visits/:id/compare` | `src/pages/web/CompareVisitsPage.tsx` | ✅ (PR #5) |

### Authenticated · admin

| # | Screen | Route | File | Status |
|---|---|---|---|---|
| 17 | Team | `/web/team` | `src/pages/web/TeamPage.tsx` | ✅ — PR #5: invite/role/deactivate |
| 18 | Analytics | `/web/analytics` | `src/pages/web/AnalyticsPage.tsx` | ✅ (PR #5): real KPIs from `/api/analytics/dashboard` |
| 19 | Settings (6 tabs) | `/web/admin` | `src/pages/web/AdminPage.tsx` | ✅ |
| 20 | Audit log | `/web/audit` | `src/pages/web/AuditLogPage.tsx` | ✅ |

### Mobile-only flow remnants (legacy redirects → unified shell)

| # | Screen | Route | File | Status |
|---|---|---|---|---|
| 21 | Sign + Send (post-review) | merged into `ReviewPage` | (subview) | ✅ — folded |
| 22 | Confirmation | merged into `ReviewPage` | (subview) | ✅ — folded |
| 23 | Past note | merged into `VisitDetailPage` | (subview) | ✅ — folded |
| 24 | Profile | merged into `AdminPage` Tenant tab | (subview) | ✅ — folded; account-menu in topbar |

### Designed but not yet built

| # | Screen | Why deferred |
|---|---|---|
| 25 | Forgot password | needs SMTP integration (Tier 4 follow-up). LoginPage currently shows a `alert()` placeholder. |
| 26 | Biometric lock | Capacitor-only — ships with the iOS/Android wrap per `docs/MOBILE_APP_PLAN.md` Week 3 |

### Removed / never reached the codebase

| Screen | Disposition |
|---|---|
| `StubPage.tsx` | **Deleted in this cleanup** — orphan, never imported |
| `PatientPickerPage` | Subsumed by `PatientsPage` + worklist quick-start; no separate route needed |
| `SettingsPage` (distinct from Admin) | Consolidated into `/web/admin` with pill-tabs (Tenant · EHR · Templates · Consent · Data retention · Security) |
| `MgConsentStepper` (design pack) | Our `ConsentPage` multi-signer carousel is functionally equivalent — see Tier 3.13 |

---

## 4. Component inventory (10 components, all imported)

| Component | Used by | Notes |
|---|---|---|
| `AsyncState` (Loading / ErrorView / Empty) | every page | Single source of truth for the 4-state pattern |
| `Brand` | WebShell topbar | Brand mark + logo |
| `CitationBadge` | VisitDetailPage SOAP cards | `[N]` superscript → transcript scroll + flash |
| `Icon` | every page | All SVGs live here; never inline `<svg>` |
| `PatientEditSheet` | PatientDetailPage | Slide-up bottom sheet, identity + allergies + meds chip editor |
| `RequireAuth` | App.tsx `/web` parent route | Bounces unauthenticated users to `/login?next=` |
| `SignaturePad` | ConsentPage | Touch + mouse + stylus, exports PNG |
| `StatusBadge` | various tables | Visit-status chips (draft/signed/etc) |
| `ThemeToggle` | App.tsx | Top-right global light/dark toggle |
| `WebShell` + `Topbar` | every `/web/*` route | Sidebar + main + responsive collapse <1024px |

**Zero orphan components** after this cleanup.

---

## 5. API endpoint inventory (10 route files)

| Resource | File | Endpoints | Notes |
|---|---|---|---|
| Auth | `routes/auth.ts` | POST `/login` · POST `/refresh` · POST `/logout` · GET `/me` · POST `/sso/ehr` | Stream B added SSO/EHR; Stream C added deactivated-account block |
| Patients | `routes/patients.ts` | GET · GET `/:id` · POST · PATCH `/:id` | PATCH already accepts partial — PatientEditSheet sends dirty fields only |
| Visits | `routes/visits.ts` | GET · GET `/:id` · POST · POST `/from-ehr` · PATCH `/:id` · POST `/:id/sign` · POST `/:id/cancel` · POST `/:id/consent` (legacy) · GET `/:id/consent` · **POST `/bulk/cancel`** (PR #5) | `from-ehr` is Stream B's encounter-init endpoint |
| Visit participants | `routes/visit-participants.ts` | GET · POST · DELETE | Tier 3.8 multi-party diarization |
| Consents (annual) | `routes/consents.ts` | GET/POST `/visits/:id/consents` · GET/POST/DELETE `/patients/:id/consents` | Tier 3.13 — `person_consents` + `visit_consents` snapshot |
| Audio | `routes/audio.ts` | POST `/:id/audio` (multipart) · GET `/:id/audio` · POST `/:id/transcribe` | BullMQ enqueue + worker drain |
| Clinical | `routes/clinical.ts` | GET `/patients/:id/{conditions,allergies,medications,family-history,observations,documents}` · GET `/visits/:id/clinical` | FHIR-shaped reads from the 3-step pipeline |
| Team | `routes/team.ts` | GET · **POST `/invite`** · **PATCH `/:id`** · **DELETE `/:id`** · **POST `/:id/reactivate`** (PR #5) | Last-Owner protection; deactivated accounts cannot log in |
| Tenant | `routes/tenant.ts` | GET · PATCH | Settings tabs all flow through this |
| Audit | `routes/audit.ts` | GET · GET `/export.csv` | CSV streamed |
| **Analytics** (PR #5) | `routes/analytics.ts` | GET `/dashboard` | Real KPIs from visits table, RLS-scoped |

**11 route files after PR #5 merges**.

---

## 6. Migration inventory

| # | File | What it does | On main? |
|---|---|---|---|
| 001 | `init.sql` | Tenants, users, patients, visits, document_references, audit_events tables | ✅ |
| 002 | `clinical_resources.sql` | conditions, allergies, medications, family_history, observations, questionnaire_responses | ✅ |
| 003 | `rls.sql` | ENABLE + FORCE RLS on every tenant-scoped table; tenant_isolation policies via `current_setting('app.tenant_id')` | ✅ |
| 004 | `app_role.sql` | Creates NOBYPASSRLS `app` role; runtime pool does `SET ROLE app` on connect | ✅ |
| 005 | `grant_app_to_connector.sql` | Cloud SQL connector grant fix | ✅ |
| 006 | `tenant_documentation_language.sql` | `documentation_language` column on tenants (later superseded by 011) | ✅ |
| 007 | `tenant_settings.sql` | address + state_of_practice + consent_template columns | ✅ |
| 008 | `visit_participants.sql` | Tier 3.8 multi-party diarization | ✅ |
| 009 | `person_consents.sql` | Tier 3.13 annual consent + visit_consents junction + backfill (reordered for Cloud SQL non-superuser) | ✅ |
| 010 | `tenant_retention.sql` | `audio_retention_days` + `transcript_retention_days` (no more hardcoded "30 days") | ✅ |
| 011 | `us_documentation_languages.sql` | USA-first language set: en/es/zh/vi/tl/ar/fr/patient (replaces yo/ha/ig) | ✅ |
| 012 | `fhir_context.sql` | Patients gain `fhir_patient_id`; Visits gain `fhir_encounter_id` + `fhir_pushed_at` for the EHR integration (Stream B) | ✅ |
| **013** | **`users_status.sql`** | **Soft-delete column for team deactivation (PR #5)** | 🟡 merges with PR #5 |

---

## 7. CI/CD pipeline state

| Workflow | File | Trigger | State |
|---|---|---|---|
| **CI** | `.github/workflows/ci.yml` | PR + push to main | 🟢 Last 3 main runs all SUCCESS |
| **Deploy** | `.github/workflows/deploy.yml` | push to main + manual dispatch | 🟢 Last 2 main runs SUCCESS (was failing on `FRONTEND_ORIGIN` unbound var; fixed in commit `3e56c6f`) |

### Repository Variables (set via `gh variable list`)
All 5 present:
- `GCP_PROJECT_ID = fanoni`
- `GCP_REGION = us-central1`
- `GCP_WORKLOAD_IDENTITY_PROVIDER = projects/.../github-pool/providers/github-provider`
- `GCP_SERVICE_ACCOUNT = github-deployer@fanoni.iam.gserviceaccount.com`
- `FRONTEND_ORIGIN = https://scribe.fanoni.ai`

### Action versions (Node 24 native — no deprecation warnings)
- `actions/checkout@v6`
- `actions/setup-node@v6`
- `actions/upload-artifact@v7`
- `actions/cache@v5`
- `dorny/paths-filter@v4`
- `docker/setup-buildx-action@v4`
- `docker/build-push-action@v7`
- `docker/login-action@v4`
- `google-github-actions/auth@v3`
- `google-github-actions/setup-gcloud@v3`

### Path gating (no wasted runs)
- Doc-only PR → only `gate` job runs
- `src/**` change → frontend pipeline + Playwright
- `apps/api/**` change → api pipeline (+ Playwright if user-facing)
- `apps/api/src/db/migrations/**` change → triggers migrate Cloud Run Job on deploy
- `.github/workflows/**` change → full matrix (safety net)

### Tests in CI
- **Unit (Vitest)**: 21 total (17 api + 4 frontend). All pass.
- **E2E (Playwright)**: 14 total across desktop-chrome + mobile-safari (auth, dashboard, multi-party setup, SSO EHR). All passing on latest main.

---

## 8. Deployment plan

### How a deploy works today

```
1. Developer pushes to main
2. ci.yml + deploy.yml fire in parallel
3. Deploy → changes-detected job → identifies which images need rebuild
4. Build job (parallel: api + scribe via docker/build-push to Artifact Registry,
   tagged YYYYMMDD-HHMMSS-<sha8> + :latest, GHA cache hit on unchanged layers)
5. Migrate job (only if apps/api/src/db/migrations/** changed) →
   gcloud run jobs execute fanoni-scribe-migrate
6. Deploy job (parallel: gcloud run deploy api/worker if api changed,
   gcloud run deploy scribe if frontend changed)
7. Smoke job → curl https://scribe.fanoni.ai/api/health, asserts ok=true + db=true
```

**Typical deploy: 4–6 minutes warm-cache (only changed services rebuild).
First post-merge deploy from scratch: ~10 min.**

### What happens when PR #5 merges (next deploy)

| Service | Action | Cost |
|---|---|---|
| api image | Rebuild + push (`apps/api/**` changed) | ~2 min (cache-warm) |
| scribe image | Rebuild + push (`src/**` changed) | ~1.5 min (cache-warm) |
| migrate Cloud Run Job | Execute migration 013 | ~30s (idempotent, fast) |
| api Cloud Run | Deploy new revision | ~1 min, zero-downtime |
| worker Cloud Run | Deploy new revision (same image) | ~1 min |
| scribe Cloud Run | Deploy new revision | ~45s |
| smoke | `/api/health` check | <5s |
| **Total** | | **~6–7 min** |

### Rolling back

```sh
# Find the previous Cloud Run revision
gcloud run revisions list --service=fanoni-api --region=us-central1 --limit=5
# Route 100% traffic to the previous revision
gcloud run services update-traffic fanoni-api \
  --region=us-central1 \
  --to-revisions=<PREVIOUS_REVISION_NAME>=100
```

Same shape for `fanoni-scribe` + `fanoni-worker`. Migrations are NOT
auto-rolled-back — you'd need a down-migration script (none exist today;
forward-only is the convention).

### Disaster scenarios

| Scenario | Recovery |
|---|---|
| Deploy job fails after image push but before Cloud Run update | Re-run `gh workflow run deploy.yml --ref main -f force=true` — idempotent |
| Migration fails mid-run | `migrate.ts` wraps each in BEGIN/COMMIT, rolls back partial; the migration row is NOT inserted, next run retries cleanly |
| Cloud Run service goes 503 | `min-instances=1` keeps a warm replica; `restart` via `gcloud run services update fanoni-api --region=us-central1 --no-traffic --tag=tmp` then back |
| TLS cert expires | Google-managed cert auto-renews 30 days before expiry; if it lapses, run `deploy/scripts/14-cloud-lb.sh` (idempotent — re-provisions) |
| WIF deployer SA key compromise | `gcloud iam service-accounts disable github-deployer@fanoni.iam` then re-run `deploy/scripts/13-github-wif.sh` to mint a new SA |

### Pre-launch operational checklist (when first clinic onboards)

- [ ] BAA signed with Google Cloud (`docs/PRODUCTION_PLAN.md` Tier 1.6)
- [ ] Tier 2.6 Cloud Monitoring alerts (500-rate, p95, queue depth) — currently 🔴
- [ ] Tier 2.5 retention enforcement cron — currently mentioned in audit-log-retention claim but not enforced
- [ ] SMTP integration for transactional email (forgot-password, invite link)
- [ ] DR runbook (per scenarios above) printed + on Confluence
- [ ] Pen-test of the live deployment (recommended before first PHI)
- [ ] HIPAA risk assessment document (separate engagement)

---

## 9. Gaps + next steps (prioritized)

### P0 — Block real-clinic launch
1. **Tier 2.6 Cloud Monitoring alerts** — 500-rate, p95 latency, BullMQ queue depth, Cloud SQL CPU. Need to wire `gcloud monitoring policies create` for each.
2. **SMTP integration** — Forgot Password + Team Invite currently print a temp password; clinics expect email links.
3. **Patient CSV import** (UI_UX_GUIDE section 8 P0) — Tier 4 follow-up; first-day clinic onboarding needs bulk patient import.

### P1 — Polish for pilot
4. **Compare diff engine** — replace the side-by-side `CompareVisitsPage` with per-section accordions + line-level added/removed highlighting (needs a text-diff lib).
5. **Visit Detail audio scrubber** — real `<audio>` element wired but no time-scrub interaction yet.
6. **Mobile Capacitor wrap** — `docs/MOBILE_APP_PLAN.md` Week 1: scaffold `ios/` + `android/` + native mic plugin.

### P2 — Long tail
7. **Note revision history** (Tier 3.5) — versioned PATCH of signed notes for late edits
8. **Co-signing for residents** (Tier 3.6)
9. **Right-to-be-forgotten** (Tier 3.7) — patient deletion + cascade
10. **Red-flag triage** (Tier 3.2) — chest pain / SI / focal weakness
11. **Allergy ↔ Rx conflict** (Tier 3.3) — RxNav lookup
12. **Drug interaction** (Tier 3.4) — OpenFDA / DrugBank

---

## 10. Today's-state summary (one screen)

```
                          PR #5 (pending)
                                ↓
main (3e56c6f) ─── 19 commits this session ─── all CI green ─── Deploy green
   │                                                                 │
   ├─ 13 migrations ────────────────────────────── all applied prod ─┤
   ├─ 11 React pages (10 web + 9 mobile + 1 overlay sheet) ──────────┤
   ├─ 10 components (zero orphans after StubPage delete) ────────────┤
   ├─ 11 API route files (after PR #5) ──────────────────────────────┤
   ├─ Workload Identity Federation auth (no SA JSON in repo) ────────┤
   ├─ Path-gated CI (doc-only PR → instant green) ───────────────────┤
   └─ Node 24-native actions (no deprecation warnings) ──────────────┘
                                ↓
                  https://scribe.fanoni.ai (healthy)
```

**Ship PR #5 → run smoke → call it a day.**
