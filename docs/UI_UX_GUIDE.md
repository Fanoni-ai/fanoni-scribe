# Fanoni Scribe — UI / UX Guide

> Design system + screen inventory + state matrices + accessibility +
> mobile considerations. Read before designing or building any screen.
> Update it when you ship new screens or change patterns.
>
> **Design system of record: Design V2 (terracotta).** The visual
> source of truth is the design pack served verbatim at `/design/`
> (also running natively at `/v2`), with the migration plan in
> [`DESIGN_V2_PLAN.md`](DESIGN_V2_PLAN.md) and the build checklist in
> [`DESIGN_V2_TASKS.md`](DESIGN_V2_TASKS.md). Tokens live in
> `src/styles/tokens.css` (terracotta `--o-50…950` scale, warm
> neutrals, Spectral serif display + Hanken Grotesk + IBM Plex Mono,
> self-hosted). Sections below that reference the retired slate-navy
> values describe *structure and states*, which still hold — read
> colors/typography through the V2 tokens.

---

## 0. Design principles

These rules drive every screen. They are not negotiable for clinical
software.

1. **Calm clinical, not consumer.** Warm terracotta brand over warm
   neutrals, generous spacing, monospace numerics. No emoji, no playful
   illustrations, no bright-color rewards. Clinicians are exhausted;
   the UI should feel like a tool, not an app store entry. One
   deliberate divergence from the design pack: status/safety colors
   stay semantic green/amber/red — never single-hue orange — so signed
   vs warning vs danger is unmistakable.
2. **Recording is the primary surface.** Every other screen exists to
   support a future "start visit" tap. The floating Record button (mobile)
   and the "New visit" CTA (desktop topbar) must be reachable from
   every screen in two taps or fewer.
3. **Glanceable during a visit.** Anything visible while audio is being
   captured must be readable in <1 second. No menus, no nested modals,
   no required scrolling.
4. **Show your work.** Every AI claim cites its source utterance(s).
   "[N]" superscripts on every SOAP claim. Hallucinations render in red
   as `[unverified]`. Never a confident-looking but unsourced number.
5. **Loading, empty, and error are first-class.** Every async surface
   has all four states designed (loading, empty, error, populated). No
   "spinning forever" pages.
6. **Audit trail is part of the UX.** Every signed action shows who
   signed it, when, and links to the Audit Log row. The UI sells trust;
   trust requires visible provenance.
7. **Two-tap rule for revocation.** Patients can revoke consent in two
   taps from anywhere in the app. Never bury withdrawal options in
   nested menus.

---

## 1. Design tokens

All tokens live in `src/styles/tokens.css`. The dark theme is opt-in
via `[data-theme="dark"]`. Use tokens — never hardcoded colors / pixel
values.

### Color palette

| Group | Token | Light | Dark | Usage |
|---|---|---|---|---|
| Brand | `--brand-900` | `#4a2511` (deep terracotta) | (same) | Deepest brand surfaces |
| Brand | `--brand-800` | `#6b3413` | (same) | Hover for brand-900 |
| Brand | `--brand-700`/`-600`/`-500` | terracotta scale (`--o-*`) | (same) | Brand accents, active nav, hero gradient |
| Surface | `--bg` | `#faf7f3` (warm cream) | `#181310` | Page background |
| Surface | `--surface` | `#ffffff` | `#221a14` | Cards, inputs, sidebar |
| Surface | `--surface-2` | `#f4efe8` | `#2b211a` | Subtle alt rows |
| Surface | `--surface-3` | `#ece4d9` | `#352a21` | Borders, dividers |
| Text | `--fg` / `-2` / `-3` / `-4` | warm ink → warm grey | warm cream → warm grey | Primary → tertiary text |
| Interactive | `--blue-600` (maps to terracotta `--o-600`) | `#a85316` | lighter terracotta | Links, doctor speaker, primary actions |
| Patient | `--sage-700` | `#2F6B50` | `--sage-500` | Patient speaker, calm positive |
| Semantic | `--success` | `#2E7D5B` | (same) | Signed, completed |
| Semantic | `--warning` | `#B36A1A` | (same) | Drafts, attention needed |
| Semantic | `--danger` | `#C6362C` | (same) | Errors, unverified claims |
| Semantic | `--record` | `#D7372E` | (same) | Recording indicator (saturated red) |
| Confidence | `--conf-high` / `-med` / `-low` | green / amber / red | (same) | ICD-10 confidence chips |

### Multi-party diarization colors (Tier 3.8)

Used in the transcript pane to color-code speaker roles. Defined in `src/styles/web.css`:

| Role | Light | Dark |
|---|---|---|
| DOCTOR | `--blue-600` | `--blue-600` |
| PATIENT | `--sage-700` | `--sage-500` |
| LEGAL_GUARDIAN | `#8a5a00` (amber) | `#f0c14a` |
| INTERPRETER | `#6f3aa6` (violet) | `#b08cf0` |
| NURSE | `#b1364c` (rose) | `#ff9bb1` |
| FAMILY_MEMBER | `#146a55` (green) | `#5ad9b5` |
| OTHER_PROVIDER | `#1d4ed8` (blue) | `#3b82f6` |
| OTHER | `--fg-3` (grey) | `--fg-4` |

### Radii

| Token | Value | Use |
|---|---|---|
| `--r-1` | 6px | Tags, small chips |
| `--r-2` | 10px | Inputs, buttons, small cards |
| `--r-3` | 14px | Larger cards |
| `--r-4` | 20px | Hero panels |
| `--r-5` | 28px | Avatar / signature pad |
| `--r-pill` | 999px | Pills, status chips |

### Type

| Token | Family |
|---|---|
| `--font-sans` | Hanken Grotesk (UI body) |
| `--font-mono` | IBM Plex Mono (utterance indices, kbd, ID codes) |
| `--font-serif` | Spectral (display headings, hero/marketing copy) |

### Spacing

Use `--s-1` (4px) through `--s-7` (40px) — defined in tokens.css. **Never** hardcode `margin: 12px` or similar; reach for the next token.

### Shadows

`--shadow-1` (raised), `--shadow-2` (modal), `--shadow-3` (drag preview). `--ring` is the focus ring — always present on `:focus-visible`.

### Motion

| Token | Value | Use |
|---|---|---|
| `--dur-fast` | 120ms | Buttons, hover states |
| `--dur` | 200ms | Toasts, panel transitions |
| `--dur-slow` | 360ms | Page transitions, citation flash |

Easing: `cubic-bezier(0.2, 0.8, 0.2, 1)` — defined as `--ease`.

---

## 2. Component inventory

Every component you reach for. If it's not here, build it once and add
it to this list — don't one-off it inside a page.

### Buttons (`tokens.css`)

| Class | Look | Use |
|---|---|---|
| `.btn` | Outlined, neutral | Secondary actions |
| `.btn-primary` | Solid terracotta (`--brand`) | One per screen — the primary action |
| `.btn-blue` | Solid `--blue-600` (terracotta-mapped) | Interactive CTA (alternate primary) |
| `.btn-ghost` | Transparent | Inline actions, "Cancel" |
| `.btn-lg` | 48px height | Mobile primary CTA |
| `.btn-sm` | 30px height | Inline / table actions |
| `.btn--block` | Full width | Mobile footers, single-action panels |

### Inputs

`.input` (single line) + `<textarea>` styled via `.admin-row .control-col`. Always pair with `<label className="field__label">`. Required fields: `required` attribute + visual cue via the `:invalid` state.

### Chips / tags

| Class | Use |
|---|---|
| `.wchip` | Generic pill (web) |
| `.tag` | Generic pill (mobile) |
| `.tag--draft` | Amber draft status |
| `.tag--signed` | Green signed status |
| `.tag--in-progress` | Blue in-progress |
| `.tag--processing` | Spinning, pipeline running |
| `.tag--error` | Red error |
| `.tag--cancelled` | Grey cancelled |

### Cards

`.card` (web) — full-width responsive card with `.hairline` borders.
`.wcard` — design-pack alias, used on AdminPage.
`.mobile-card` — mobile-only card with bigger padding.

### Status indicators

| Component | Use |
|---|---|
| `<Icon.*>` | All SVG icons live in `src/components/Icon.tsx`. Add new ones there, never inline `<svg>`. |
| `<Loading>` | Full-pane spinner with optional `what?: string` |
| `<ErrorView>` | Red banner with retry CTA |
| `<Empty>` | Grey empty-state with optional `hint` |

All three live in `src/components/AsyncState.tsx` — use them, don't reinvent.

### Specialized

| Component | Where | Use |
|---|---|---|
| `<SignaturePad>` | `src/components/SignaturePad.tsx` | Consent screen + future co-sign |
| `<CitationBadge sources={[]} onJump={...}>` | `src/components/CitationBadge.tsx` | `[N]` superscript on every SOAP claim |
| `<ThemeToggle>` | top-right of every page | Light ↔ dark |
| `<WebShell>` + `<Topbar>` | `src/components/WebShell.tsx` | Sidebar + main layout for `/web/*` |

---

## 3. Screen inventory

Every route + every state. ✅ = built, 🟡 = partial, 🔴 = missing/needs design.

### Public

| Route | File | States built | Missing |
|---|---|---|---|
| `/` | `pages/mobile/SplashPage.tsx` | ✅ Splash redirect | — |
| `/login` | `pages/mobile/LoginPage.tsx` | ✅ form · ✅ error · ✅ submitting · ✅ auto-redirect when already signed in | 🔴 SSO button (Fanoni EHR SSO landed but no visible button on LoginPage — currently triggered by query param only) · 🔴 Forgot password · 🔴 Account locked state |

### Authenticated — desktop (web shell)

| Route | File | Loading | Empty | Error | Populated | Missing |
|---|---|---|---|---|---|---|
| `/web` | `pages/web/DashboardPage.tsx` | ✅ | ✅ "No visits today" | ✅ | ✅ KPI tiles · today's schedule · activity feed | 🔴 KPIs are mock-aggregated — needs real `/api/dashboard/stats` endpoint. Activity feed pulls from audit log but doesn't paginate. |
| `/web/visits` | `pages/web/VisitsPage.tsx` | ✅ | ✅ "No visits match" | ✅ | ✅ filterable table | 🔴 No bulk actions (cancel-many, export selected) · 🔴 No saved views |
| `/web/visits/:id` | `pages/web/VisitDetailPage.tsx` | ✅ | n/a | ✅ | ✅ waveform · two-pane transcript ↔ SOAP · clinical-data cards with citations · sign/cancel CTAs | 🟡 Audio scrubber is design-only (real `<audio>` element wired but no time-scrub interaction yet) · 🔴 No "compare to previous visit" view |
| `/web/visits/:id/setup` | `pages/web/VisitSetupPage.tsx` | ✅ | ✅ "None added yet" | ✅ | ✅ implicit DOCTOR/PATIENT · add form · participant list · Continue CTA | 🟡 No drag-to-reorder · 🔴 No save-as-template for recurring multi-party setups |
| `/web/visits/:id/consent` | `pages/mobile/ConsentPage.tsx` (renders in desktop too) | ✅ | n/a | ✅ | ✅ multi-signer carousel · live template · signature pad · annual notice | 🔴 Multi-signer on desktop is stacked vertically — could be a horizontal stepper |
| `/web/visits/:id/record` | `pages/mobile/RecordingPage.tsx` | ✅ | n/a | ✅ | ✅ live transcript · mic level · timer · stop CTA | 🟡 Web Speech API only — true streaming Gemini is Tier 4.1 · 🔴 No pause/resume |
| `/web/visits/:id/review` | `pages/mobile/ReviewPage.tsx` | redirects to `/web/visits/:id` on desktop | n/a | n/a | n/a | — |
| `/web/patients` | `pages/web/PatientsPage.tsx` | ✅ | ✅ "No patients" | ✅ | ✅ table + filter | 🔴 No CSV import · 🔴 "Add patient" CTA disabled — relies on API only |
| `/web/patients/:id` | `pages/web/PatientDetailPage.tsx` | ✅ | per-tab | ✅ | ✅ Hero · 6 tabs (Overview / Visits / Medications / Family / Documents / Consent) | 🔴 No edit-patient inline · 🔴 No merge-duplicate-patient flow |
| `/web/patients/:id/start` | `pages/mobile/BriefingPage.tsx` | ✅ | n/a | ✅ | ✅ briefing · reason-for-visit input · Start recording CTA | 🟡 "Last visit" preview shows raw chief complaint — could surface the SOAP summary |
| `/web/team` | `pages/web/TeamPage.tsx` | ✅ | ✅ | ✅ | ✅ member list · roles · last-login | 🔴 No invite-by-email flow · 🔴 No role-change (read-only today) · 🔴 No deactivate / remove |
| `/web/analytics` | `pages/web/AnalyticsPage.tsx` | 🟡 design-only | — | — | 🟡 KPIs are placeholder | 🔴 ENTIRE page is mock data — needs Tier 4.x analytics endpoint |
| `/web/admin` | `pages/web/AdminPage.tsx` | ✅ | n/a | ✅ | ✅ 6 pill-tabs (Tenant · EHR integration · Templates · Consent · Data retention · Security) | 🟡 Templates tab is design-only (real custom note templates Tier 4.5) · 🔴 Security tab shows BAA status but no audit-log export schedule |
| `/web/audit` | `pages/web/AuditLogPage.tsx` | ✅ | ✅ "No events" | ✅ | ✅ filterable table · CSV export | 🔴 No date-range picker · 🔴 No saved filters |
| `/web/history` | `pages/mobile/HistoryPage.tsx` | ✅ | ✅ | ✅ | ✅ list of drafts, resume-aware routing | (mobile-shaped; renders inside web shell on desktop too) |
| `/web/today` | `pages/mobile/WorklistPage.tsx` | ✅ | ✅ | ✅ | ✅ today's visits, quick start | (mobile-shaped) |

### Authenticated — mobile-only (PWA + Capacitor)

Same routes as desktop, redirected via the responsive shell. Specific mobile-shaped surfaces:

- `mobile-shell` class wrapper — full-height portrait layout
- `mobile-header` — top bar with back chevron + title (hidden on desktop via `.main .mobile-header { display: none; }`)
- `mobile-footer` — sticky bottom with primary action
- `mobile-content` — scrollable middle pane with safe-area-inset padding

---

## 4. State patterns

Every async surface needs all four states designed BEFORE shipping.

### Loading

```tsx
if (q.loading) return <Loading what="Loading patient…" />;
```

Renders a centered spinner + label. Never block the entire shell — only
the affected pane. Topbar + sidebar stay interactive so users can navigate
away.

### Empty

```tsx
if (q.data?.length === 0) {
  return <Empty title="No visits today." hint="You're caught up." />;
}
```

Empty IS NOT an error. Always describe the state + suggest a next action.
"No patients yet — Add patient" not "No data."

### Error

```tsx
if (q.error) return <ErrorView error={q.error} onRetry={q.refetch} />;
```

Renders a red banner with:
- The actual error message (not "Something went wrong")
- A retry button
- Link to support / docs if it's a config issue

Backend `HttpError` messages are safe to display — they're authored for users.

### Populated

The "happy path." Should be the smallest amount of code in the file —
loading/empty/error guards come FIRST, then the populated layout.

---

## 5. Mobile (Capacitor) screen overrides

When running inside the Capacitor shell (`Capacitor.isNativePlatform()` is true), the UI should differ from the PWA in specific ways. These are tracked here so we apply them consistently as we wrap the app for iOS + Android in Week 1 of MOBILE_APP_PLAN.md.

| Surface | Web / PWA | Native (Capacitor) |
|---|---|---|
| Login | Email + password form | Email + password + biometric (Face ID / Touch ID) toggle |
| Recording timer | Web timer | Native lock-screen widget |
| Recording audio | MediaRecorder | Native AVAudioRecorder / MediaRecorder (via plugin) — survives screen-lock |
| Live transcript | Web Speech API | (deferred — Web Speech doesn't work in WKWebView; show "Live preview not available" or use server-side preview) |
| Notifications | None (Apple blocks PWA push) | APNs / FCM via `@capacitor/push-notifications` — "draft ready", "co-sign requested" |
| App icon | Web favicon + manifest | Native icon + adaptive (Android) |
| App Switcher preview | (none) | Blurred or icon-only — never show patient screen |
| File upload | `<input type="file">` | `@capacitor/filesystem` + native picker |
| Pull-to-refresh | (none) | Native overscroll bounce + refresh |

Detection helper:
```ts
import { Capacitor } from '@capacitor/core';
const isNative = Capacitor.isNativePlatform();
```

---

## 6. Accessibility checklist

Every page must pass these:

- [ ] **Labels on every interactive element** — `<label htmlFor>`, `aria-label`, or visible text
- [ ] **Keyboard navigable** — tab through every action; visible `:focus-visible` ring
- [ ] **44pt minimum hit target** (iOS HIG) — buttons, links, chips
- [ ] **Color contrast ≥ 4.5:1** for body text · ≥ 3:1 for chips/badges. Verify with axe DevTools.
- [ ] **VoiceOver / TalkBack labels** — `aria-label` on icon-only buttons, role attributes on custom controls
- [ ] **Reduced motion** — wrap animations in `@media (prefers-reduced-motion: no-preference)` when they're decorative
- [ ] **No information conveyed by color alone** — confidence chips have icons too, error states have text not just red
- [ ] **Dynamic type / font scale** respected — use `clamp()` for body sizes, never fixed `font-size: 14px` for prose
- [ ] **Form errors associated** with `aria-describedby` pointing to the error message
- [ ] **Skip-to-main-content link** on every page (sidebar can be a lot to tab through)

---

## 7. Interaction patterns

### Recording flow

```
Patient detail → New visit (CTA in topbar)
  ↓
Briefing (reason-for-visit input + active problems / meds / allergies preview)
  ↓
Visit Setup (multi-party participants — guardian / interpreter / nurse / family)
  ↓
Consent (per-signer carousel — active consent skips signature)
  ↓
Recording (mic + live preview + timer)
  ↓
Processing (BullMQ pipeline status — auto-advances)
  ↓
Review (transcript ↔ SOAP with citations)
  ↓
Sign (signature in topbar)
  ↓
Signed visit (read-only, audit logged)
```

Each step must:
- Show the current step (1/6 …) in the topbar OR via tab indicator
- Allow back-navigation without losing data (cached in state until POST)
- Auto-save drafts every 5 seconds while editing
- Surface validation errors inline, not in a modal

### Citation interaction

```
SOAP claim with [N] superscript
  ↓ click
Transcript pane scrolls to utterance N
  ↓
Utterance flashes yellow for 1.5s (`citation-flash` class)
```

Implemented via `jumpToUtterance(n)` in `VisitDetailPage.tsx`. When extending citations to a new claim type, pass `sources={item.sources}` + `onJump={jumpToUtterance}` to `<CitationBadge>`.

### Auth-required redirect

Unauthenticated request to `/web/anything` → `<RequireAuth>` redirects to `/login?next=/web/anything` → LoginPage reads `next` param and routes there post-login.

### Toasts / inline status

Use the `useTenantSettings()` hook's `status` element pattern — inline "Saving… / ✓ Saved / Error" next to the input, NOT a global toast. Global toasts get dismissed too quickly to be reliable for clinical workflows.

---

## 8. Screens that still need design work

The table at section 3 lists everything missing. The five highest-value gaps:

| Screen | Priority | Effort | Why |
|---|---|---|---|
| **Patient — Edit inline** (name, MRN, DOB, allergies) | P0 | 1 day | Today only the API can update a patient — clinic admins can't fix typos |
| **Team — Invite by email** + role change + deactivate | P0 | 2 days | Today new clinicians require a SQL INSERT |
| **Patients — CSV import** | P0 | 2 days | First-day onboarding of an existing clinic needs bulk import |
| **Login — visible SSO button** for Fanoni EHR (the backend exists, the button doesn't) | P1 | 0.5 day | Currently triggered only via query param |
| **Analytics — real data** | P2 | 1 week | Page exists but every number is hardcoded |

---

## 9. When designing a new screen

Process:

1. **Sketch in markdown first.** What's the page title, the primary action, the empty state? Write this as a comment in the page file before any JSX.
2. **Pick the route under the right shell.** Internal clinician pages → `/web/*`. Patient-facing future surface → `/p/*` (not yet introduced). Public marketing → root level.
3. **Wire all four states from day one** (loading, empty, error, populated). Use `<Loading>`, `<Empty>`, `<ErrorView>` from `AsyncState.tsx`. Don't ship a screen with only the happy path.
4. **Build on tokens + existing components.** If you reach for a new color or hardcoded pixel value, stop and add it to `tokens.css` first.
5. **Cite real data.** Mock data is fine in PR description screenshots but must be wired to a real API endpoint before merge. Mock-only pages rot.
6. **Run the accessibility checklist** (section 6) before opening a PR.
7. **Add the screen to section 3** of this guide. Update the missing-states column.
8. **Update CLAUDE.md if you introduced a new pattern** so the next developer doesn't reinvent it.

---

## 10. Quick visual reference — the existing screens

Run the local stack + walk through these URLs to see every screen in context:

```sh
docker compose up -d --wait
open http://localhost:8088
```

Logged-in URLs to visit (after `/login`):

| URL | What you see |
|---|---|
| `/web` | Dashboard with KPI tiles |
| `/web/visits` | Visits table |
| `/web/visits/<id>` | Detail with transcript ↔ SOAP |
| `/web/visits/<id>/setup` | Multi-party participants screen |
| `/web/visits/<id>/consent` | Consent screen with multi-signer carousel |
| `/web/patients` | Patients table |
| `/web/patients/<id>` | Patient profile with 6 tabs |
| `/web/patients/<id>/start` | Briefing → new visit |
| `/web/team` | Team list |
| `/web/admin` | Settings (6 tabs) |
| `/web/audit` | Audit log + CSV export |
| `/web/analytics` | (mock for now) |
| `/web/history` | Drafts list |
| `/web/today` | Today's schedule |

For Playwright screenshots of every state (use as a regression baseline):
```sh
OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=<seed> \
  E2E_BASE_URL=http://localhost:8088 \
  npx playwright test e2e/tests/visual-sweep.spec.ts  # ← write this spec
```

---

## 11. Related docs

- **`CLAUDE.md`** — pre-push checklist + 14 known gotchas
- **`docs/PRODUCTION_PLAN.md`** — tier-by-tier roadmap of features
- **`docs/MOBILE_APP_PLAN.md`** — Capacitor strategy + Week 1/2/3 build plan
- **`docs/FANONI_SCRIBE_PLAN.md`** — original product spec (historical)
- **`docs/TEST_PLAN.md`** — QA scenarios

---

**Last updated**: Week of merge that introduced the USA-first language pivot + Tier 3.13 annual consent.
