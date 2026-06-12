# Design V2 — Figma source of truth, deep code review, and production-readiness plan

> Status snapshot as of **2026-06-12**. This doc supersedes the gap
> analysis in `DESIGN_V2_PLAN.md` (written against the May HTML
> prototype): the design now lives in Figma, is end-to-end complete
> (every V2 route has a frame, every flow has a designed destination),
> and the V2 code at `src/v2/` is partially live-wired. What follows is
> (1) the Figma inventory, (2) a per-screen status matrix, (3) a deep
> code review of `src/v2` with file:line findings — every finding below
> was verified against the source, and (4) the gated plan to ship the
> new design as 100 % of the UI.
>
> Companion docs: `DESIGN_V2_PLAN.md` (visual-system adoption strategy,
> still valid), `PRODUCTION_PLAN.md` (backend roadmap), `CLAUDE.md`
> (gotchas #1, #7, #8, #10 are load-bearing here).

---

## 1. Figma — the design source of truth

**File**: [Dreams EMR → "Fanoni — Scribe" canvas](https://www.figma.com/design/uWH811NrGrqlmAILS4MwQW/?node-id=12832-2007)
(fileKey `uWH811NrGrqlmAILS4MwQW`, page `12832:2007`). 60 frames; every
screen has desktop **and** mobile variants unless noted. Canvas is
audited clean: no frame overlaps, no missing fonts, all clipping
correct.

Tokens (extracted from the file — the V2 prototype's terracotta theme
is applied at runtime via `--o-*` scales, the Figma file itself uses
the blue preview brand):

| Token | Value |
|---|---|
| Canvas bg | `#f4f7fb` |
| Card | `#ffffff`, radius 18, stroke `#e2e8f0` |
| Input | radius 10, stroke `#d7dee7` |
| Brand (file preview) | `#1f6db2` — product ships terracotta `#c2641c` via `--o-*` |
| Ink / ink-2 / muted / placeholder | `#0f172a` / `#334155` / `#64748b` / `#94a3b8` |
| Type | Inter — Bold 24 (titles), Regular 14 (body), Semi Bold 12.5 (labels), Semi Bold 14 (buttons) |

### 1.1 Original frames (design pack, 12832–12895)

Dashboard · Record flow (Consent → Recording → Processing → Draft
ready) · Visits · Visit detail (Signed) · Patients · Patient detail ·
Team · Analytics · My Templates · Community Templates · My Forms ·
Settings · Billing · Profile · Audit log · Auth (Landing, Sign in,
Sign up).

### 1.2 Frames added 2026-06-12 (gap-fill, node ids for deep links)

| Screen | Desktop | Mobile |
|---|---|---|
| **Visit detail (Draft — Review & Sign)** — amber Draft badge, Edit + Sign note actions, ICD-10 card with `✓ VERIFIED`/`AWS` provenance badges and Accept/Dismiss/Accepted states, sign bar | `13058:2357` | `13058:2734` |
| Record · 0 Setup — documentation language + interpreter, before consent | `13057:2357` | `13057:2400` |
| Auth · Forgot password | `13056:2357` | `13056:2389` |
| Auth · Reset password | `13056:2427` | `13056:2459` |
| Auth · Accept invite ("Brightpath Family Clinic") | `13056:2497` | `13056:2529` |
| Template detail — S/O/A/P section editor + settings column | `13059:2357` | `13059:2636` |
| No access (role-gated empty state) | `13060:2357` | `13060:2600` |
| Legal · Privacy | `13060:2703` | `13060:2724` |
| Modal · Amend signed note | `13060:2739` | — (dialog) |

Two legacy product screens are intentionally **absent** from the
design: Worklist/Today and History — superseded by Dashboard + Visits
in the V2 IA. Their routes must redirect (see §4, Phase 5).

---

## 2. Per-screen status matrix

Layers: **Figma** (designed) → **Code** (`src/v2/proto/*`) → **Wired**
(reads/writes the real API) → **Backend** (API exists).

| Screen | Figma | Code | Wired | Backend | Gap |
|---|---|---|---|---|---|
| Landing / Sign in / Sign up | ✅ | ✅ | ✅ live (`fanoniAuth`) | ✅ full incl. Google SSO | — |
| Dashboard / Visits / Patients / Team list / Analytics / Audit | ✅ | ✅ | ✅ live (W1 `live-data.ts`) | ✅ | minor stubs (§3.3) |
| Visit detail — signed + draft | ✅ (draft added) | ✅ | ✅ live (sign/amend/edit/transcribe/audio) | ✅ | 2 mock-id bugs (§3.1) |
| Recording flow | ✅ (+Setup added) | ✅ | ❌ **100 % mock** | ✅ audio/consents/pipeline | the big one (§4 P2) |
| Visit setup (step 0) | ✅ new | ❌ | ❌ | ✅ | build screen |
| Patient detail | ✅ | ✅ | ⚠️ partial | ✅ | hardcoded meds (§3.1) |
| Team invite / role modals | ✅ | ✅ | ❌ no submit | ✅ full invite API | wire modals |
| Settings | ✅ | ✅ | ❌ Save is a no-op | ✅ tenant GET/PATCH | wire form |
| My Templates / Community / Template detail | ✅ (+detail added) | ✅ | ❌ mock | ✅ **full CRUD + community + duplicate + suggest** | wiring only |
| Forgot / Reset password | ✅ new | ❌ | ❌ | ✅ | build 2 screens |
| Accept invite | ✅ new | ❌ | ❌ | ✅ (`GET /invite/:token`, `POST /accept-invite`) | build 1 screen |
| Billing | ✅ | ✅ | ❌ mock | ❌ **no backend** | decide: build Stripe or gate |
| My Forms | ✅ | ✅ | ❌ mock | ❌ **no backend** | decide: build or gate |
| Profile | ✅ | ✅ | ❌ mock | ⚠️ `GET /me` only | needs `PATCH /me` or read-only |
| Notifications panel | ✅ | ✅ | ❌ hardcoded list | ❌ | gate or build |
| Legal (Privacy/BAA) | ✅ new | (exists outside V2) | static | n/a | restyle |
| No access | ✅ new | ✅ (`NoAccess`) | n/a | server enforces `requireRole` | — |

**≈70 % of the surface is live-wired.** The two engineering chunks are
URL routing (§4 P1) and the real recording flow (§4 P2);
templates/settings/team-modals are pure wiring; Billing and Forms are
the only places the design promises something the backend doesn't have.

---

## 3. Deep code review — `src/v2/` (all findings verified)

Architecture recap: the proto modules are the designer's JS verbatim,
attached to `window.*`; `V2App.tsx` recreates the router/state glue;
`live-data.ts` fills the `window.DATA` contract from the real API by
**mutating** the mock object (screens captured the reference at module
load — replacing it would strand them; see `live-data.ts:237`).

### 3.1 Bugs (fix before flip)

| # | Where | Issue |
|---|---|---|
| B1 | `proto/workspace-a.js:125` | Dashboard schedule rows fall back to **hardcoded mock visit ids**: `openVisit(s.visitId \|\| (s.status === 'signed' ? 'v4' : 'v3'))`. Live schedule entries always carry `visitId`, but if absent the user lands on a non-existent visit. Remove the fallback; require `visitId`. |
| B2 | `proto/visit.js:318` | Chief-complaint fallback keys on **mock patient ids**: `p.id === 'sofia' ? D.soap.chiefSofia : D.soap.chiefGrace` — every live patient gets Grace's sample text when `lm.soap` is missing. Must render an explicit "no note yet" state instead. |
| B3 | `proto/patient-detail.js:15` | Medication list is a literal keyed by mock ids (`sofia/grace/david/henry`) — silently empty for all real patients. Needs a live meds source or removal of the card until one exists. |
| B4 | `proto/workspace-b.js` (Analytics) | "Signed today" comparison builds dates from `v._live.signedAt` without a null guard — unsigned visits produce `Invalid Date` and are silently miscounted. |
| B5 | `V2App.tsx:66-68` | `visitId`/`templateId`/`patientId` persist to localStorage with **mock defaults** (`'v4'`, `'t1'`, `'sofia'`); after sign-out/in on a real tenant a stale id can point at another session's entity. Guards in `visit.js` prevent a crash, but defaults must be empty. |

### 3.2 Security / PHI / clinical safety

| # | Where | Issue |
|---|---|---|
| S1 | `V2App.tsx:88-89` | **`loadLiveData` failure is swallowed** (`catch(() => {})`) and the screens silently fall back to the pack's sample roster. A real clinician on a flaky network sees **fake patients (Grace Okafor, Sofia Ramirez) presented as real data**, full mock SOAP notes included. This is the most dangerous single line in V2: in production a live-data failure must fail loud (error screen + retry), never render sample clinical data. |
| S2 | `V2App.tsx:50-53` | localStorage persists `fanoniV2.patient` / `visit` ids. Opaque UUIDs, low direct risk, but identifiers tied to PHI on shared terminals — clear on logout. |
| S3 | `live-data.ts` / proto | No tokens in URLs, no `console.log` of PHI, no `dangerouslySetInnerHTML` anywhere. ✅ |
| S4 | `proto/ui.js:176` | Clinic name renders as React text nodes — React escapes, no XSS. ✅ (flagged during review; verified safe) |
| S5 | Role gating | `routeAllowed` (`proto/roles.js`) is client-side only — fine, because every mutating API enforces `requireRole` server-side; Billing/Forms have no server data to protect yet. ✅ |

### 3.3 Production blockers (demo constructs that cannot ship)

| # | Where | Issue |
|---|---|---|
| P1 | `proto/recording.js` + `V2App.tsx:170` | Recording flow is a **simulation**: `setTimeout(…, 2600)` fakes the pipeline, no `getUserMedia`/`MediaRecorder`, no upload, no consent persisted, and `onComplete` opens hardcoded visit **`'v3'`**. |
| P2 | `V2App.tsx:60,104` | **Routing is localStorage state** (`fanoniV2.route`) — no URL paths, no deep links, no back button, no bookmarkable `/visits/:id`, legacy redirects can't target it. |
| P3 | `V2App.tsx:175` + `PreviewBar` | Demo controls (role preview, brand picker, seats-full toggle) always render. Gate behind `import.meta.env.DEV` or remove. |
| P4 | `proto/workspace-b.js:218-269` | Settings `SaveBar` button has **no onClick** — nothing persists (backend `PATCH /api/tenant` exists and is already used by the old AdminPage). |
| P5 | `proto/workspace-b.js:101-113` | Team invite / role-change modals **dismiss without submitting** (backend `POST /api/team/invite` etc. exists). |
| P6 | `proto/templates.js`, `proto/extras.js` | All template/form create-edit actions dead-end in `fx.toast()` stubs, while `routes/templates.ts` already serves list/get/create/patch/delete/duplicate/suggest incl. community (`tenant_id IS NULL`). |
| P7 | `proto/ui.js:148-161` | Notifications panel is a hardcoded array; "Mark all read" is a stub. Hide the bell or wire a source. |
| P8 | various | Visual-only buttons: Visits "Export" (`workspace-a.js:178`), Patients "Add patient" (`workspace-a.js:234`), Billing upgrade/change (`billing.js:44`). ~12 total stub actions. |
| P9 | screens generally | No loading/empty states: a fresh tenant (zero patients/visits) renders the design's populated layouts against empty arrays; before `loadLiveData` resolves, mock data flashes. Each wired screen needs loading + empty + error states (also a CI prerequisite — gotcha #10: tests own their data). |

### 3.4 Code quality (non-blocking, worth tracking)

- **Window-global coupling** — components and data flow through
  `window.*`; references captured at import time. Workable (the
  mutation contract in `live-data.ts` exists precisely for this) but
  every new wiring must follow the same discipline. Long-term: migrate
  modules to TS imports screen-by-screen as they're wired.
- `V2App.tsx:93` — effect dependency is a computed ternary; legal but
  obscure. Replace with a named `onMarketing` boolean.
- `live-data.ts:141` — `visits.list({ limit: 200 })` with no
  pagination; `byId` is a linear scan (O(n·m) across rendered rows).
  Fine at clinic scale; revisit before multi-hundred-visit tenants.
- Hygiene verified clean: intervals/listeners are cleaned up,
  `key` props present, `theme.css` fully scoped under `.fanoni-v2`
  (incl. dark mode), interactive elements are real `<button>`s.
  Hover-only affordances lack keyboard parity — accessibility
  follow-up, not a blocker.

---

## 4. Production-readiness plan (gated phases)

Workflow rules apply throughout: one PR per phase-task, full pre-push
checklist (typecheck ×3, unit tests ×2, stack + Playwright), and
**`docker compose build scribe`** after any `src/**` change before e2e
(gotcha #1).

### Phase 0 — safety gates (before anything else ships at /v2) — ✅ DONE 2026-06-12
- [x] **S1**: live-data failure → full-screen error + retry
      (`LiveGate` in `V2App.tsx`); workspace routes render only once
      live data is in (also kills the mock flash). Mock fallback only
      when `import.meta.env.DEV`.
- [x] **B1, B2, B5**: mock-id fallbacks gated behind `!D.live`
      (`workspace-a.js`, `visit.js`); localStorage entity defaults
      emptied; persisted ids cleared on logout (S2).
- [x] **P3**: PreviewBar renders only in dev builds.

> **Cutover status 2026-06-12 (PM): Phases 1–3 shipped** on branch
> `v2-phase0-safety-gates`. V2 serves every route (`/`, `/signin`,
> `/dashboard`, `/visits/:id`, …); legacy paths redirect; `/web/*` is
> unlinked e2e scaffolding only. Real record flow (visit create → mode
> → annual multi-signer consent w/ signature + tenant retention →
> MediaRecorder capture → upload → pipeline poll → real draft).
> Settings (clinic/consent/retention), Team invite, and Templates
> (list/detail/duplicate/create-via-duplicate) are live-wired; Billing/
> Forms/Notifications/role-change honestly gated. Playwright: 30 passed;
> only failures are the local EHR app's own sign-in (environmental).
> **Phase 5 complete (same day, PM):** old design DELETED — `src/pages`,
> WebShell, old auth/theme chrome, mobile+web CSS all removed; /baa +
> /privacy reborn as V2 pages; specs migrated (V2 record-flow upload,
> dictate, multi-party participants, dashboard); patient picker does
> server-side search. Brand pinned to the Figma blue `#1f6db2`, theme
> light-only (dark variant + brand presets remain DEV PreviewBar toys).
> Remaining tail: GIS Google button on V2 signin, template section
> editing, suggest-panel in the V2 flow, per-screen empty states,
> Phase 4 product decisions (Stripe/Forms/PATCH-me/notifications).

### Phase 1 — flip-ready shell
- [ ] **P2**: URL routing. Mount V2 under react-router paths
      (`/`, `/signin`, `/visits/:id`, `/patients/:id`, `/templates/:id`,
      …), keep `go()`'s signature as an adapter so proto markup is
      untouched. Legacy `/web/*` paths 301 to V2 equivalents.
- [ ] Auth extras (designed, backend done): Forgot password, Reset
      password, Accept invite as V2 screens.
- [ ] **P9**: loading / empty / error states for all W1 screens.
- [ ] Exit criteria: a signed-out user can complete
      land → sign up → dashboard → deep-link a visit URL → refresh —
      with zero mock data anywhere.

### Phase 2 — the clinical loop (record → sign)
- [ ] Visit setup screen (Figma `13057:2357`): documentation language
      (the 8-language USA-first list — gotcha #8) + interpreter.
- [ ] Consent step: per-state script with retention read from
      `tenant.audioRetentionDays` — **never hardcode 30** (gotcha #7);
      persist via `POST /api/visits/:id/consents`.
- [ ] Real capture: `getUserMedia` + `MediaRecorder` → audio upload →
      pipeline status polling → open the **real** draft (kills P1).
- [ ] Draft review per Figma `13058:2357` — ICD accept/dismiss already
      wired via `fanoniVisits.edit`; preserve `source`/`rationale`
      provenance fields (gotcha #18).
- [ ] **B4** null-guard `signedAt` in Analytics.
- [ ] Exit criteria: record a real dictation locally end-to-end and
      sign it to FHIR through the V2 UI only.

### Phase 3 — library & admin wiring (backend already done)
- [ ] Templates: list/detail/create/edit/duplicate + community browse
      against `routes/templates.ts` (kills P6).
- [ ] Settings: bind fields + Save to `GET/PATCH /api/tenant`
      (kills P4); retention bounded by bucket-lifecycle floor.
- [ ] Team: wire invite + role modals (kills P5); resend/revoke.
- [ ] Patient detail: drop or live-source the meds card (B3);
      "Add patient" action (P8).

### Phase 4 — product decisions (needs PM call, then build or gate)
- [ ] **Billing**: no backend exists (webhook stub only). Either build
      Stripe (checkout + portal + webhook) or ship the screen as
      read-only "included during pilot" and hide upgrade CTAs.
- [ ] **My Forms**: no backend. Build forms CRUD or gate the nav item
      behind a feature flag.
- [ ] **Profile**: add `PATCH /api/auth/me` (name) or render
      read-only + "reset password" link.
- [ ] **Notifications**: wire to audit/visit events or hide the bell
      (P7).

### Phase 5 — cutover & cleanup
- [ ] Default routes to V2; `/web/*`, `/worklist`, `/history`,
      `/today` redirect into the V2 IA.
- [ ] Rewrite the Playwright suite against V2 routes/selectors
      (helpers: `loginAsOwner` → `getAccessToken` ordering, gotcha #9;
      `createTestPatient` for data, gotcha #10).
- [ ] Delete `src/pages/web` + `src/pages/mobile` once e2e is green;
      update README + this doc.
- [ ] PWA: verify `public/sw.js` caching against the new bundle and
      offline behavior of the recording screen.

---

## 5. Backend gap summary

| Capability | Status | Needed for |
|---|---|---|
| Auth (login/signup/SSO/forgot/reset/invite/refresh) | ✅ complete | Phase 1 |
| Visits (list/sign/amend/edit/transcribe/audio) | ✅ complete | shipped |
| Consents (visit + patient) | ✅ complete | Phase 2 |
| Templates (CRUD + community + duplicate + suggest) | ✅ complete | Phase 3 |
| Tenant settings | ✅ complete | Phase 3 |
| Team invites | ✅ complete | Phase 3 |
| Billing | ❌ none (Stripe webhook stub comment only) | Phase 4 |
| Forms | ❌ none | Phase 4 |
| Profile update (`PATCH /me`) | ❌ `GET /me` only | Phase 4 |
| Notifications feed | ❌ none | Phase 4 |

---

## 6. Definition of done — "Figma only, 100 %"

1. Every route renders a V2 screen matching its Figma frame (§1 table
   is the checklist).
2. Zero reads of `proto/data.js` in production builds; live-data
   failure is loud (S1).
3. URL deep links for every entity; legacy paths redirect.
4. Record → consent → sign works against the real pipeline with
   retention/language sourced from tenant settings.
5. PreviewBar and all `fx.toast()` stub actions removed or wired.
6. Playwright suite green against the V2 UI in CI (fresh-tenant safe).
7. `src/pages/{web,mobile}` deleted; README and this doc updated.
