# Fanoni Scribe — Design V2 ("Terracotta") Adoption & Production Plan

> Source of truth for migrating the product to the new design
> (`Fanoni (standalone).html` prototype, May 2026) **without losing any
> shipped capability**. Contains: (1) inventory of what is built,
> (2) side-by-side gap matrix in both directions, (3) the design
> additions required so V2 covers the full product, (4) a phased plan
> to make it production ready.
>
> Companion docs: `UI_UX_GUIDE.md` (current design system — will be
> superseded screen-by-screen), `PRODUCTION_PLAN.md` (backend roadmap),
> `CLAUDE.md` (gotchas — several are design-relevant and called out
> below).

---

## 0. TL;DR

- The V2 prototype is a desktop-only **visual redesign + product
  expansion**: terracotta brand, serif display type, floating sidebar,
  plus six net-new surfaces (landing, billing, profile, community
  templates, my forms, notifications) and a visible role system.
- It is a mood board, not code: inline styles, mock data, no routing,
  no mobile, and it **silently drops five compliance-critical flows**
  we already shipped (consent signatures, visit participants, safety
  alerts, ICD-10 provenance, amendments).
- Plan: adopt the V2 visual system into our existing token/CSS
  architecture, restyle (never replace) the compliance flows, port the
  V2-only surfaces in priority order, and fix V2's one real design
  flaw — single-hue status colors — before anything ships.

---

## 1. What we have built (production inventory)

Shipped and live at https://scribe.fanoni.ai. Frontend: Vite + React 18
PWA, tokens in `src/styles/tokens.css`, desktop shell
`src/components/WebShell.tsx`, pages in `src/pages/web/*` +
`src/pages/mobile/*`.

### 1.1 Core clinical loop
| Area | What exists | Key files |
|---|---|---|
| Briefing | Patient card, reason-for-visit, template picker | `BriefingPage` |
| Visit setup | Participants: LEGAL_GUARDIAN / INTERPRETER (with BCP-47 language) / NURSE / FAMILY_MEMBER / OTHER_PROVIDER / OTHER | `VisitSetupPage` |
| Consent | Per-signer **signature pads**, persisted `person_consents` with validity windows, staff covered by tenant BAA, retention number sourced from `tenant.audioRetentionDays` (CLAUDE.md gotcha 7) | `ConsentPage`, `SignaturePad` |
| Recording | Mic capture, live browser transcript preview, upload → poll → done states | `RecordingPage` |
| Pipeline | 40 s Gemini pipeline, AWS Comprehend Medical augment (gotchas 16–18) | backend |
| Review/sign | Two-pane transcript ⇄ SOAP, audio scrubber, citations per utterance, sign & send to FHIR | `VisitDetailPage`, `ReviewPage` |
| Safety | **Drug-drug interaction matrix + allergy conflicts**, severity levels, critical alerts **block signing** | `SafetyAlertsPanel` |
| ICD-10 | Provenance badges: `✓ VERIFIED` (llm+aws), `AWS` (aws-only), citation/unverified pills; `source` + `rationale` persisted (gotcha 18) | `VisitDetailPage` |
| Amendments | AmendModal (required reason ≥5 chars), amendment history drawer, "Amended × N" chip, re-sign | `AmendModal`, `AmendHistoryDrawer` |

### 1.2 Workspace
- Dashboard (greeting, unsigned-drafts alert, stat cards, today's
  schedule, recent activity).
- Visits list (status tabs, date/provider filters), visit detail.
- Patients list (search name/DOB/MRN), patient detail with tabs
  (Overview + FHIR summary + vitals / Visits / Medications / Family
  history / Documents / Consent records), `PatientEditSheet`.
- Team page (roster, stats; **Invite disabled — deferred**).
- Analytics (4 stat cards, top ICD-10, provider utilization, export).
- Audit log (filters, search, CSV export).
- Admin settings tabs: Tenant (name, state, **documentation language**
  `en/es/zh/vi/tl/ar/fr/patient` — gotcha 8), AI Pipeline, EHR vendors,
  Templates, Consent, Data retention (bounded by GCS bucket lifecycle),
  Security, Email. Per-field debounced save with inline indicator.

### 1.3 Platform
- Auth: login, self-serve signup (clinic + 12-char password + BAA
  checkbox), forgot/reset password, accept-invite, optional Google SSO,
  dev email-verification surface. `/baa`, `/privacy` stubs.
- **Mobile-first PWA**: splash, worklist, history, mobile
  briefing/consent/record/review, install prompt, service worker.
  Mobile is the actual in-room recording device.
- Dark mode (`[data-theme="dark"]`), responsive sidebar collapse
  <1024px, role-gated Admin nav (Owner/Admin).
- Multi-tenant RLS backend, email suppression (gotcha 14), SES,
  audit trail, FHIR R4 store.

### 1.4 Known production gaps (pre-dating V2)
No marketing landing page (desktop), no billing UI, no user profile
page, no working invite flow, decorative notification bell, no working
global search (⌘K placeholder), no template marketplace, no forms,
basic analytics only.

---

## 2. What the V2 design delivers

### 2.1 Visual system
- **Brand**: terracotta scale `--o-50…950` (4 preset hue families:
  Terracotta `#c2641c`, Pumpkin, Clay, Marigold), warm neutrals, warm
  shadows, `--hero-grad` gradient.
- **Type**: Spectral (serif, display headings + logo), Hanken Grotesk
  (UI), IBM Plex Mono (timestamps, MRNs, codes, vitals).
- **Shape**: radii 8/12/16/22/pill; floating card sidebar (268px,
  rounded, sticky, inset 12px); card-based everything; ambient radial
  background washes.
- Light + dark themes; reduced-motion respected; fade-up entrances.

### 2.2 Surfaces (and their state in V2)
| Surface | V2 state |
|---|---|
| Landing page | Done: hero, 3 feature cards, trust line, top bar |
| Auth split-screen | Done: gradient brand panel + form (sign-in/up) |
| Dashboard | Done: hero greeting card + mini-stats, 2×2 stat cards with progress bars, schedule, activity |
| Visits list | Done: status tab-pills with counts, filters, grid table, error-retry affordance |
| Visit detail (signed) | Done: patient header band, allergy banner, waveform player, transcript ⇄ SOAP with cite-chip → line highlight |
| Visit detail (draft) | Done: accordions + **structured data** (ICD accept/dismiss, vitals grid, meds, PMH, allergies, family + social history) |
| Recording flow | Done: modal overlay — select patient → consent checkbox → record (pause, live wave, timer) → processing → done |
| Patients + detail | Done (detail is slim: 3 info cards + visit history) |
| Team | Done & functional: invite/change-role/resend/remove modals, seat capacity, seats-full upsell |
| Analytics | Done: 5 metric cards, ICD bars, provider utilization |
| Settings | Done: searchable 2-pane IA, Personal (Account/Tenant/AI/Consent/Retention/Security) + Integrations (EHR/Email) |
| Audit log | Done: actor/action/target/**IP**, richer event types |
| Billing | Done: plan card, usage meters, payment method, invoices |
| User profile | Done: details, password, preferences |
| My Templates | Done: library table, favourites, Fanoni built-ins |
| Community Templates | Done: browse grid, filters, pagination, detail page (about/example/structure, uses, add-to-library, share) |
| My Forms | Done: form cards (intake, PHQ-9…), response counts |
| Roles | Done: owner/admin/provider/reviewer matrix, route guards, 403 page, read-only pills, role-aware CTAs |
| Notifications | Done: bell + panel, unread states |

---

## 3. Side-by-side gap matrix

Legend: ✅ exists · 🟠 partial · ❌ missing

### 3.1 Product features MISSING from the V2 design → **ADD TO DESIGN**
These are shipped (several are compliance-critical). Each gets a V2
design treatment in §4; none may be dropped.

| # | Feature | Product | V2 design | Severity |
|---|---|---|---|---|
| A1 | Consent **signature pads**, per-signer, persisted validity | ✅ | ❌ (one checkbox) | **Compliance — blocker** |
| A2 | Visit participants + interpreter language | ✅ | ❌ | **Compliance — blocker** |
| A3 | Safety alerts: drug-drug matrix + allergy conflicts, critical blocks signing | ✅ | 🟠 (static allergy banner only) | **Patient safety — blocker** |
| A4 | ICD-10 provenance (`✓ VERIFIED`/`AWS` badges, source + rationale) | ✅ | ❌ (accept/dismiss only) | **Clinical trust — blocker** |
| A5 | Amendments (modal w/ reason, history drawer, Amended × N) | ✅ | ❌ (toast stub) | **Medico-legal — blocker** |
| A6 | Mobile/PWA screens (worklist, briefing, consent, record, review) | ✅ | ❌ (desktop only) | **Blocker** — mobile is the recording device |
| A7 | Forgot/reset password, accept-invite, email verification | ✅ | ❌ (dead links) | High |
| A8 | Documentation language set `en/es/zh/vi/tl/ar/fr/patient` (gotcha 8) | ✅ | ❌ (conflated "transcription language: US/UK/ES/auto") | High |
| A9 | Retention options bounded by GCS bucket lifecycle (gotcha 7) | ✅ | ❌ (offers 7d/“until signed” we can't honor) | High |
| A10 | Patient detail tabs: FHIR summary, Documents, Consent records, Edit sheet | ✅ | ❌ | High |
| A11 | 12-char password policy + BAA/privacy legal pages | ✅ | 🟠 (says 8 chars; BAA links nowhere) | Medium |
| A12 | EHR vendor table (real vendor list, statuses) | ✅ | 🟠 (single fictional "athenahealth connected") | Medium |
| A13 | Per-field autosave w/ "Saving… ✓ Saved" indicator in settings | ✅ | ❌ (global Save bar) | Medium — decide pattern |
| A14 | Responsive collapse (<1024px hamburger/overlay sidebar) | ✅ | ❌ (fixed 1320px) | Medium |
| A15 | Live transcript preview while recording | ✅ | ❌ (waveform only) | Medium |
| A16 | Visit status `processing` polling states with progress copy | ✅ | 🟠 (2.6 s fake spinner) | Low (design exists, needs states) |
| A17 | PWA install prompt / service worker surfaces | ✅ | ❌ | Low |

### 3.2 V2 design features MISSING from the product → **BUILD**
| # | Feature | V2 design | Product | Backend needed? |
|---|---|---|---|---|
| B1 | Visible role system (matrix, 403 page, read-only pills, role-aware CTAs) | ✅ | 🟠 (roles exist server-side; UI only hides admin nav) | No — mapping only (see §6 D1) |
| B2 | Team management: invite / change role / resend / remove, seat caps | ✅ | ❌ (button disabled) | Yes — invites API exists per AUTH plan; wire + seat limits |
| B3 | Marketing landing page (desktop) | ✅ | ❌ | No |
| B4 | Auth split-screen layout | ✅ | ❌ | No |
| B5 | User profile page (details, password, preferences) | ✅ | ❌ | Small (profile PATCH, password change exists) |
| B6 | Billing & subscription (plan, seats, usage, invoices) | ✅ | ❌ | **Yes — Stripe integration, metering** |
| B7 | Notifications panel (unread, mark-all-read) | ✅ | ❌ | Yes — notifications table + events |
| B8 | ICD-10 accept/dismiss triage on drafts | ✅ | ❌ | Small — persist decision on `soap.icd10[]` (keep `source`!) |
| B9 | Structured-data cards: ROS, physical exam, social history | ✅ | ❌ | Yes — pipeline extraction additions |
| B10 | My Templates library (built-ins + favourites + visibility) | ✅ | 🟠 (admin tab) | Yes — template CRUD model |
| B11 | Community template marketplace + detail + add-to-library | ✅ | ❌ | Yes — large; phase last |
| B12 | My Forms (pre-visit intake/assessments) | ✅ | ❌ | Yes — large; phase last |
| B13 | Modal quick-record flow from anywhere | ✅ | ❌ (page-based) | No — reuse APIs; consent step must become A1-compliant |
| B14 | Multi-clinic switcher | ✅ (affordance) | ❌ | Yes — multi-tenant membership; defer |
| B15 | Settings: 2FA, SSO config, session timeout, new-device alerts, PII-redaction-on-export, APSO/narrative formats, per-artifact retention, EHR sync toggles, email digests | ✅ (toggles) | ❌ | Yes — each is its own feature; **do not ship dead toggles** |
| B16 | Error-visit retry action | ✅ | ❌ | Small — re-enqueue endpoint |
| B17 | Audit log IP column + event types (export, role change, new device) | ✅ | 🟠 | Small — we store IP? verify; extend ACTION_LABELS |
| B18 | Seats-full upsell banner | ✅ | ❌ | With B6 |

### 3.3 Design defects in V2 to FIX during adoption
| # | Issue | Fix |
|---|---|---|
| C1 | **Single-hue status system**: signed (success), processing (warn), allergy, danger all terracotta-family. Color-only "orange dot = high confidence, amber = review" is unreadable for color-blind users and ambiguous for everyone. | Keep terracotta as *brand*; reintroduce semantic `--success` (green), `--warning` (amber), `--danger` (red), `--record` (red) from V1 tokens. Confidence + safety severity get icon + label, never color alone. |
| C2 | Inline styles on `React.createElement` everywhere | Port into `tokens.css`/`web.css` class system (keep our CSS-variable architecture; replace token values, not the approach) |
| C3 | No focus states, aria labels, or keyboard nav on custom controls (toggles, segmented tabs, menus) | Build as accessible components once, reuse |
| C4 | Tables are CSS-grid buttons without semantics | Keep grid look; add proper roles/headers |
| C5 | "Tweaks" panel, role-preview select, fake data | Prototype chrome — do not port |
| C6 | Fictional integrations presented as live (athenahealth "last sync 4 m ago") | Only render integrations that exist; everything else behind a "coming soon" or omitted |

---

## 4. Design additions (specs for §3.1 items, in V2 language)

How each missing product feature should look in the terracotta system.
These extend the prototype; build them with V2 components (card,
badge, label-eyebrow, field, accordion, modal shell).

- **A1 Consent (replaces V2's checkbox step).** Keep the modal flow,
  but the consent step becomes a scrollable card per required signer:
  signer chip (PATIENT / GUARDIAN / INTERPRETER…), existing-valid-consent
  state (terracotta `✓ on file — valid until {date}` banner with "view"
  link), else **signature pad** (white card, `--r-lg`, dashed border,
  "Clear" quiet button), consent script text (serif quote style) with
  `{retention_days}` interpolated from tenant settings, and the
  agreement checkbox. Primary CTA "Continue to recording" disabled
  until all signers complete. Mobile: full-screen, one signer per
  screen.
- **A2 Participants.** New first step in the modal flow ("Who's in the
  room?"): implicit DOCTOR + PATIENT chips, "+ Add participant" opens
  role picker (V2 radio-card pattern from TeamModal); INTERPRETER
  reveals a language `SSelect` (es, zh, vi, tl, ar, ko, ru, fr, pt).
  Skippable in one tap when it's just doctor + patient.
- **A3 Safety alerts.** Reuse V2's allergy-banner anatomy but as a
  stacked `SafetyAlertsPanel` above the SOAP card: one card per alert,
  severity badge (CRITICAL = `--danger` red w/ shieldAlert icon,
  WARNING = amber), interaction pair in mono ("Warfarin ↔ Ibuprofen"),
  rationale line, source chip. Critical alerts render a red top border
  on the Sign button area + disabled "Sign & send" with inline
  explanation "Resolve critical safety alerts before signing."
- **A4 ICD provenance.** In the ICD accept/dismiss rows: after the
  mono code, render provenance badge — `✓ VERIFIED` (green, llm+aws),
  `AWS` (amber, aws-only), nothing for llm-only; rationale as the
  existing note line + tooltip. Accept/Dismiss persists but **never
  strips `source`/`rationale`** (gotcha 18).
- **A5 Amendments.** "Edit & re-sign" opens V2 modal shell (560px) with
  fields (CC, HPI, Assessment, Plan) + required "Reason for amendment"
  field; header chip "Amended × N" (terracotta Pill) opens a slide-over
  drawer (right, 420px, `--sh-lg`) listing amendments: timestamp,
  author avatar, changed-section pills, before/after.
- **A6 Mobile.** Port V2 tokens to the existing mobile shell. Mobile
  keeps current information architecture (worklist → briefing →
  participants → consent → record → review); V2 contributes palette,
  type (serif page titles), card styles, status badges, waveform, and
  the hero-gradient header on worklist. Fixed bottom CTA bar; record
  button stays red (C1).
- **A7 Auth completeness.** Forgot/reset/accept-invite/verify-email as
  AuthSplit right-pane variants (same Field components, single-purpose
  cards with inline success states).
- **A8 Languages.** Settings → AI: two separate selects — "Documentation
  language" (`English, Spanish, Chinese, Vietnamese, Tagalog, Arabic,
  French, Match patient`) and (future) "Transcription hints". Adding a
  language follows gotcha 8's checklist.
- **A9 Retention.** Audio retention options = the values the GCS
  lifecycle actually supports (floor enforced, helper text "Audio is
  deleted from storage after N days; this number is read to the patient
  during consent"). Drop "until note signed". Transcript/note retention
  rows stay design-only until backend exists (B15 rule).
- **A10 Patient detail.** Add V2 pill-tabs under the patient header:
  Overview (info grid as-is + FHIR summary card + last vitals) /
  Visits / Medications / Family history / Documents / Consent records
  (table of `person_consents`: signer, scope, signed date, valid until,
  status badge). "Edit" ghost button in header opens PatientEditSheet
  restyled as V2 modal.
- **A12 EHR tab.** Vendor card grid (logos we already ship) with real
  statuses; connected vendor uses V2's connected-card pattern; others
  show "Not connected".
- **A13 Settings save.** Keep production's per-field debounced autosave
  with V2-styled inline indicator (mono micro-text "Saving… / ✓ Saved")
  — drop the global SaveBar (stale-state foot-gun in multi-tab clinics).
- **A14 Responsive.** Sidebar becomes overlay <1024px (reuse current
  breakpoint logic); grids collapse to single column; tables get
  horizontal scroll or card-collapse.
- **A15 Recording.** Add live transcript preview lines under the
  waveform in the record modal (mono, muted, last 3 utterances).

---

## 5. Production-readiness plan

One PR per logical change (CLAUDE.md). Full preflight before every
push. Frontend changes require scribe image rebuild for e2e (gotcha 1).
Every phase ends green: `npm run typecheck` (both pkgs + e2e),
`npm test` (both), Playwright suite.

### Phase 0 — Foundation (no user-visible feature change)
**PR-0.1 Token swap.** Rewrite `tokens.css` values to V2: terracotta
scale, warm neutrals, Spectral/Hanken Grotesk/IBM Plex Mono
(self-hosted woff2 — extract from prototype or fetch from Google
Fonts; subset latin+latin-ext+vietnamese), radii, warm shadows,
`--hero-grad`. **Keep V1 semantic colors** (`--success/--warning/
--danger/--record`, confidence tokens) per C1. Dark theme values from
V2. Type scale: serif display class for h1/h2.
*Accept:* all existing screens render legibly in light+dark; no layout
breaks; Playwright passes.

**PR-0.2 Component restyle.** `web.css`/`mobile.css`: card, btn
(primary/ghost/quiet), badge+dot, field, label-eyebrow, pill-tabs,
floating sidebar shell (268px rounded card, ambient radial bg),
fade-up motion (reduced-motion guarded). Accessible Toggle, Modal,
Drawer, Toast primitives (C3). Sidebar IA gains LIBRARY/COMMUNITY/ADMIN
groups (empty groups hidden until their features ship).
*Accept:* axe-core clean on dashboard/visits/visit-detail; keyboard
nav through sidebar + one modal.

### Phase 1 — Restyle shipped surfaces (visual parity, zero feature loss)
- **PR-1.1** Dashboard: hero greeting card, stat cards w/ progress,
  schedule + activity (keep real data + unsigned-drafts logic).
- **PR-1.2** Visits list + Patients list: tab-pills w/ counts, grid
  tables, search.
- **PR-1.3** Visit detail: patient header band, waveform player,
  transcript ⇄ SOAP w/ cite-chip highlight, **SafetyAlertsPanel (A3)**,
  **ICD provenance preserved (A4)**, **amendments (A5)** — restyled,
  not removed.
- **PR-1.4** Recording flow restyled (page-based flow kept), live
  transcript preview (A15); consent + participants pages restyled
  (A1/A2 visuals on existing logic).
- **PR-1.5** Settings: new 2-pane searchable IA, existing tabs ported
  with per-field autosave (A13), languages fixed (A8), retention
  bounded (A9), EHR vendor grid (A12). No dead toggles (C6/B15).
- **PR-1.6** Patient detail with tabs (A10).
- **PR-1.7** Audit log + Analytics restyle (add IP column if stored —
  verify; else omit, B17).
- **PR-1.8** Mobile/PWA restyle (A6).
- **PR-1.9** Auth: split-screen for all flows incl. forgot/reset/
  invite/verify (A7, B4); 12-char copy (A11).
*Accept per PR:* existing e2e specs pass unmodified (or updated only
for selectors), screenshot review light+dark, mobile viewport check.

### Phase 2 — V2 features with existing/small backend
- **PR-2.1 Role visibility (B1).** Decide role mapping (§6 D1), then:
  capability matrix module, route guards + 403 page, read-only pills,
  role-aware CTAs. E2E: reviewer cannot reach audit/billing; provider
  cannot manage team.
- **PR-2.2 Team management (B2).** Wire invite (modal w/ role cards),
  change role, resend, remove; pending-invite rows; seat stats.
  Server: invites endpoints (per `AUTH_AND_ONBOARDING_PLAN.md`),
  role-change + remove audit events.
- **PR-2.3 Landing page (B3)** + router: `/` desktop → landing,
  mobile → splash.
- **PR-2.4 User profile (B5).** `/web/profile`: details PATCH,
  password change, notification prefs (only prefs that do something).
- **PR-2.5 ICD accept/dismiss (B8).** Persist `decision:
  'accepted'|'dismissed'` per code (additive field; keep
  source/rationale); signed note includes accepted codes only; audit
  event per decision.
- **PR-2.6 Error retry (B16).** Re-enqueue endpoint + UI action +
  toast.
- **PR-2.7 Quick-record modal (B13).** Modal flow from sidebar/
  dashboard CTA: patient select → participants (A2) → consent (A1,
  signature-grade) → record → processing → open draft. Reuses existing
  APIs; page flow remains for mobile/deep links.

### Phase 3 — V2 features needing real backend
- **PR-3.x Notifications (B7).** `notifications` table (tenant-scoped,
  RLS — backfill-before-FORCE-RLS, gotcha 2), events: note ready,
  unsigned reminder, member joined, weekly analytics. Bell + panel +
  mark-read. Email digests reuse `dispatch()` wrapper only (gotcha 14).
- **PR-3.x Billing (B6, B18).** Stripe: products/prices (per-seat),
  checkout, customer portal or in-app payment-method update, webhook →
  subscription state, seat enforcement on invite (seats-full banner),
  usage meters (visits/storage from existing data), invoice list.
  Owner-only route. Feature-flag until pricing finalized.
- **PR-3.x Templates v1 (B10).** Tenant template CRUD (note formats),
  My Templates library page, template picker already in briefing.
- **PR-3.x Structured data extensions (B9).** Pipeline: ROS, exam,
  social-history extraction (prompt + schema + `visits.soap` JSONB
  additive fields); draft-view cards. Fail-soft like Comprehend ops.
- **PR-3.x Settings backends (B15), one at a time** in this order:
  session timeout → new-device alert email → 2FA (TOTP) → per-artifact
  retention → PII-redaction export → EHR sync toggles → SSO config.
  Each toggle appears in UI only when functional.

### Phase 4 — New product lines (separate mini-plans before building)
- **Community Templates (B11):** template publishing model, moderation,
  use-counts, library imports. Marketplace grid + detail per V2.
- **My Forms (B12):** form schema builder, patient-facing fill link
  (un-authed, tokenized, HIPAA-reviewed), responses into visit
  briefing.
- **Multi-clinic switcher (B14):** user↔tenant many-to-many, tenant
  switching, per-tenant roles.

### Cross-cutting acceptance for "production ready"
1. No shipped capability lost (checklist = §3.1 table, every row ✅).
2. Lighthouse a11y ≥ 95 on dashboard, visit detail, consent; axe-core
   zero critical.
3. Status/severity never color-only (C1) — verified with a
   deuteranopia filter pass.
4. All four async states (loading/empty/error/populated) per new
   surface (UI_UX_GUIDE principle 5).
5. Dark mode + reduced-motion verified per phase.
6. e2e: new specs for team invite, role guards, ICD triage, quick
   record, notifications; suite green in CI (WebKit included).
7. Fonts self-hosted (no runtime Google Fonts fetch — PHI app, no
   third-party beacons).
8. Update `UI_UX_GUIDE.md` per phase; update README "What's pending".

---

## 6. Decisions needed before Phase 2

| # | Decision | Options / recommendation |
|---|---|---|
| D1 | Role naming: V2 uses owner/admin/**provider/reviewer**; backend uses owner/admin/editor(/viewer) | Recommend renaming display labels to Provider/Reviewer (clinical vocabulary), keep DB values; map editor→provider, viewer→reviewer |
| D2 | Brand hue: Terracotta `#c2641c` vs Marigold `#d26a0a` (prototype default) | Pick one; Terracotta has better contrast for text-on-white badges |
| D3 | Serif headings on clinical screens (visit detail/SOAP) or marketing+dashboard only? | Recommend serif for marketing/dashboard/landing; sans for dense clinical reading surfaces |
| D4 | Settings save pattern (A13) | Recommend keep per-field autosave |
| D5 | Pricing model for Billing phase ($49/seat in mock) | Business decision; build behind flag regardless |
| D6 | Keep navy V1 as theme option or hard cutover? | Recommend hard cutover (one theme to maintain) |

---

## 7. Sources

- Prototype: `~/Downloads/Fanoni (standalone).html` (extracted to
  modules; design tokens in its inline `<style>`, screens in the
  `text/babel` modules: shared UI, workspace A/B, visit detail,
  recording flow, patient detail, billing/profile, community
  templates, audit/forms, roles).
- Production frontend: `src/` (see §1 file references).
- Gotchas honored: CLAUDE.md #1, 2, 7, 8, 14, 18.
