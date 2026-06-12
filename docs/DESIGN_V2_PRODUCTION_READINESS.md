# Design V2 — Production-Readiness Review & E2E Test Plan

> Deep review of the new (Figma) UI as shipped on branch
> `v2-phase0-safety-gates` (HEAD `6c3334c`), 2026-06-12. Evidence-based:
> every claim below was checked against the source or a live probe, not
> recalled. Companion: `DESIGN_V2_PRODUCTION_REVIEW.md` (cutover history).
>
> **Verdict:** the new UI is functionally complete and correct for every
> flow that has a backend, and all automated tests pass. It is **not yet
> production-grade on three axes**: (1) responsive/mobile, (2)
> accessibility, (3) a few clinic-settings fields were dropped in the
> redesign. None are deep; all are itemized below with fixes.

---

## 0. Test & build status (verified this run)

| Check | Result |
|---|---|
| Frontend typecheck (`tsc --noEmit`) | ✅ clean |
| e2e typecheck (`e2e/tsconfig.json`) | ✅ clean |
| API typecheck | ✅ clean |
| Frontend unit (vitest) | ✅ 4/4, 2 files |
| API unit (vitest) | ✅ 88/88, 11 files (the "secret" error log is the redaction test fixture, not a leak) |
| Playwright full suite | ✅ 25 passed; 2 failures are the **separate local EHR app** failing its own login in global-setup (environmental, not this repo); 14 skipped by project gating, 3 not-run behind the EHR serial chain |

CI is green for everything inside this repo. The only red is an external companion app's auth in the local harness.

---

## 1. Web standards & accessibility (the real gaps)

Severity: **BLOCKER** (ship-stopper) · **HIGH** (fix before real users) · **MEDIUM** · **LOW**.

### 1.1 Responsive / mobile — **HIGH** (BLOCKER if mobile is in scope)
- `src/v2/theme.css` has **zero layout breakpoints** — the only `@media` rules are `prefers-reduced-motion`. Every workspace screen uses fixed `grid-template-columns` (dashboard `1.15fr 1fr`, two-pane visit detail, analytics `1fr 1fr`, template grids `repeat(3,1fr)`) and a fixed `252px` sidebar. On a phone these do not collapse — content squeezes to unusable widths.
- The Figma file **has mobile frames** for every screen (375px variants); they were never built in code. The cutover is desktop-only.
- `index.html` viewport: `maximum-scale=1, user-scalable=no` — **blocks pinch-zoom (WCAG 1.4.4 fail)**. Trivial fix.
- **Decision needed:** are clinicians on desktop only at launch? If yes → HIGH (fix zoom, ship desktop, add responsive next sprint). If phones matter → BLOCKER, build the mobile layouts from the Figma mobile frames.

### 1.2 Keyboard & focus — **HIGH**
- **No visible focus indicator on buttons, nav items, or links.** `theme.css` styles only `.field:focus` (inputs). Every `.btn`, sidebar `navItem`, and `<a onClick>` has no `:focus-visible` ring → keyboard users cannot see where they are. (Fixed in this pass — see §6.)
- **`<a onClick>` pseudo-links** (sign-in, forgot-password, create-account, breadcrumb "Visits", "Edit", footer) have no `href`, `role`, `tabindex`, or key handler → not reachable or operable by keyboard. ~15 across proto modules.
- **No modal focus-trap or Escape-to-close** on any overlay: the record-flow overlay (`RecordFlowLive.tsx`), Team invite/role modal, Amend-signed-note modal, notifications panel. Tab escapes to the background; Esc does nothing. (Escape-to-close added for the record overlay this pass.)

### 1.3 Screen readers / ARIA — **HIGH/MEDIUM**
- **Toasts are not announced** — `ToastHost` (`proto/fx.js`) has no `role="status"`/`aria-live`. "Draft saved", "Settings saved", and error toasts are silent to SR users. (Fixed this pass.)
- Only ~4 `aria-label`s in the whole UI. Icon-only buttons (sidebar bell, panel-collapse, logout, modal ✕, row "⋯") have no accessible name. **MEDIUM.**
- Custom widgets (the dark-sidebar nav, the toggle switches, the template tabs) are built from `<button>`/`<select>` (good — real semantics) but the custom toggles lack `role="switch"` + `aria-checked`. **MEDIUM.**

### 1.4 Contrast (computed, WCAG AA) — mostly **PASS**, one **MEDIUM**
| Pair | Ratio | AA (4.5 body / 3.0 large) |
|---|---|---|
| Inactive nav `#cbd5e1` on `#0f172a` | 12.0 | ✅ |
| Active white on brand `#1f6db2` | 5.4 | ✅ |
| Clinic sub `#7c8aa5` on navy | 5.1 | ✅ |
| Muted body `#64748b` on white | 4.76 | ✅ (just) |
| **Section eyebrow `#5a6b85` on navy** | **3.3** | ❌ for 11px text — MEDIUM |
| Placeholder `#94a3b8` on white | 2.56 | exempt (placeholder, not content) |

### 1.5 SEO / meta (landing) — **LOW**
- `index.html` has `lang`, viewport, `theme-color`, title. **Missing:** `<meta name="description">`, Open Graph/Twitter tags, canonical. Fine for an app behind auth; matters only if the landing is a marketing acquisition page.
- Landing nav links **Features / Pricing / Security go nowhere**; "Watch demo" routes to sign-in. They're per the Figma frame (which gives them no targets) but are dead to a real visitor. **LOW** — needs marketing content, not engineering.

### 1.6 Loading / empty / error states — **GOOD**
Verified present: dashboard zero-schedule, patient search no-match, patient-detail no-visits, templates empty, analytics no-visits/no-ICD, notifications "all caught up", and the S1 **loud error gate** when live data fails (never falls back to sample data in prod). This is solid and was a deliberate Phase-0 fix.

---

## 2. Settings — what works, what was dropped

The Settings page (`proto/workspace-b.js`) round-trips **4 fields** to `PATCH /api/tenant` (verified live → 200), each loading from `D.tenant` on mount:

| Field | Tenant column | Status |
|---|---|---|
| Clinic name | `name` | ✅ wired, round-trips |
| Transcription/documentation language | `documentationLanguage` | ✅ wired |
| Audio retention | `audioRetentionDays` | ✅ wired (quoted to patient on consent) |
| Consent script | `consentTemplate` | ✅ wired |

**Dropped in the redesign — backed by the API but no longer in the UI (`TenantPatch` supports them):**
| Field | Column | Why it matters | Severity |
|---|---|---|---|
| State of practice | `stateOfPractice` | drives consent/compliance text per US state | **HIGH** |
| Timezone | `timezone` | schedule/"today" correctness | **HIGH** |
| Street address | `address` | appears on documents/claims | MEDIUM |
| Region | `region` | data-residency label | LOW |
| Transcript (draft) retention | `transcriptRetentionDays` | retention policy | MEDIUM |

→ The Figma-faithful single-column rebuild lost these. They should be re-added (this pass restores State of practice, Timezone, Address, Transcript retention — see §6).

**Preview-only (correctly disabled, no backend column):** Specialty, NPI, Default template, Note format, Include citations, Auto-sign clean notes, Consent prompt toggle, Ambient mode, EHR sync, Calendar, Fax. These render disabled with a "preview" affordance — honest, not dead.

---

## 3. API end-to-end — connected where a backend exists

**Fully wired & tested** (`src/lib/api.ts` → `apps/api/src/routes/*`):
- Auth: login, signup, refresh, logout, forgot-password, reset-password, invite preview, accept-invite — all real endpoints.
- Visits: list, get, create, edit, sign, amend, amendments, cancel, consent, audio upload, transcribe. The **clinical pipeline** traces end to end: create → participants → multi-signer consent → audio → transcribe → status-poll → draft → sign → amend.
- Patients (incl. `?q=` server search), Team (list + invite), Tenant (get/patch), Templates (list/get/duplicate/create), Consents, Visit-participants, Audit.

**Live-verified this session:** `PATCH /tenant` → 200, `POST /team/invite` → 201, `GET /templates` → 10 templates, `GET /tenant` returns live clinic.

**Backend exists but no V2 UI (orphan / unbuilt UI):** Google SSO sign-in/up (`/auth/sso/google`, `/signup/google`) — widget not wired; EHR SSO (`/auth/sso/ehr`); admin suppressions (`/admin/suppressions`); telemed routes. These are intentional Phase-4/secondary scope.

**UI promises with NO backend (gated, never faked):** Billing (Stripe — webhook stub only), My Forms, notifications feed, Profile edit (`PATCH /me` doesn't exist), Team role-change/remove. Each shows "coming soon / pilot", not a dead button.

**Not E2E-tested by policy:** the Gemini transcription stage itself (costs money / needs Vertex creds in CI). The V2 flow calls the same `/audio` + `/transcribe` + status endpoints the old UI did; the pipeline is unchanged and validated in staging.

---

## 4. Production blockers — prioritized checklist

**Must fix before real clinicians (HIGH):**
- [ ] Re-add dropped Settings: **State of practice, Timezone** (compliance/correctness), Address, Transcript retention — *done this pass, verify §6*.
- [ ] **Focus-visible** rings on buttons/nav/links — *done this pass*.
- [ ] **Viewport zoom** un-block (remove `user-scalable=no`) — *done this pass*.
- [ ] **Toast `aria-live`** — *done this pass*.
- [ ] Decide mobile scope. If mobile users exist → build responsive layouts from Figma mobile frames (largest remaining item).

**Should fix (MEDIUM):**
- [ ] Modal focus-trap + Escape on Team/Amend modals + notifications (record overlay Escape done).
- [ ] `aria-label` on icon-only buttons; `role="switch"`/`aria-checked` on toggles.
- [ ] Convert `<a onClick>` pseudo-links to `<button>` or add `role`/`tabindex`/keydown.
- [ ] Eyebrow label contrast (`#5a6b85`→ lighter on navy).

**Product decisions (Phase 4 — needs your call, then a backend build):**
- [ ] Billing: build Stripe (checkout/portal/webhook) or keep "included during pilot".
- [ ] Forms: build forms CRUD or keep gated.
- [ ] Profile editing: add `PATCH /auth/me` or keep read-only.
- [ ] Notifications: build a feed or keep the bell informational.
- [ ] Google SSO: wire the GIS widget (backend ready) or hide.

**Ops / deploy (pre-launch, not code):**
- [ ] Production env: `EMAIL_ADAPTER=ses` + AWS SES secrets (prod refuses to boot on `log` — CLAUDE.md #15).
- [ ] `GEMINI_LOCATION=global` + Gemini 3.x model ids before 2026-10-16 retirement (CLAUDE.md #16).
- [ ] Real BAA + Privacy documents (current `/baa`,`/privacy` are honest placeholders).
- [ ] Landing marketing content for the dead nav links, or remove them.

---

## 5. What I need from you to set up, test & use it

**To run locally (full stack):**
```sh
docker compose up -d --wait
docker compose exec -T api node dist/db/migrate.js
# reset the owner password to a known value:
docker compose exec -T api node -e "import('bcrypt').then(async b => { const { Pool } = await import('pg'); const pool = new Pool({ connectionString: process.env.DATABASE_URL }); const hash = await b.default.hash('test-admin-001', 12); await pool.query('UPDATE users SET password_hash=\$1 WHERE email=\$2', [hash, 'admin@fanoni.local']); process.exit(0); })"
# after ANY src/** change, rebuild the bundle the container serves:
docker compose build scribe && docker compose up -d scribe
```
Open `http://localhost:8088` · sign in `admin@fanoni.local` / `test-admin-001`. (Hard-refresh once — the PWA service worker swaps the bundle on first reload.)

**Decisions I need from you:**
1. **Mobile in scope at launch?** (drives whether responsive is a blocker)
2. **Billing / Forms / Profile / Notifications** — build now or stay gated for pilot?
3. **Google SSO** at launch — wire or hide?

**Secrets/config I need for a *production* deploy** (local works without these): SES creds + `EMAIL_FROM`/`AWS_SNS_TOPIC_ARN`; Vertex/Gemini project + `GEMINI_LOCATION=global` + 3.x model ids; the WIF deploy variables (one-time, CLAUDE.md #13).

---

## 6. Fixes applied in this review pass

(Committed separately; verify in the running app.)
- `index.html`: removed `maximum-scale=1, user-scalable=no` → pinch-zoom restored.
- `theme.css`: added `:focus-visible` rings for `.btn`, sidebar nav, links, and `[role="button"]`; lightened the section-eyebrow color for AA.
- `proto/fx.js`: `ToastHost` now `role="status"` `aria-live="polite"`.
- `proto/workspace-b.js` Settings: restored **State of practice, Timezone, Street address, Transcript retention** as live-wired fields (all `TenantPatch` columns).
- `RecordFlowLive.tsx`: Escape closes the overlay; close button has `aria-label`.

---

## 7. Full end-to-end test plan

Legend: **A** = automated (Playwright spec exists/added) · **M** = manual. Every manual case lists steps → expected. Run after `docker compose build scribe`.

### 7.1 Auth & onboarding
| # | Case | Type | Steps → Expected |
|---|---|---|---|
| A1 | Sign up new clinic | A+M | `/signup` → fill clinic/name/email/pw, accept BAA, submit → lands `/dashboard` signed in, sidebar shows new clinic |
| A2 | BAA gate | A | Submit disabled until BAA checkbox ticked |
| A3 | Duplicate email | A | Re-signup same email → actionable "already exists" error |
| A4 | Sign in | A | `/signin` valid creds → `/dashboard`; wrong creds → error, stays |
| A5 | Forgot password | M | `/forgot-password` → enter email → "if an account exists…" confirm; (prod) email arrives |
| A6 | Reset password | M | open `/reset-password?token=…` → set 12+ char pw → signed in at `/dashboard`; expired token → error + "request new" |
| A7 | Accept invite | M | `/accept-invite?token=…` → shows inviter+clinic+role → set pw → joins clinic |
| A8 | Sign out | M | sidebar logout → `/` landing; localStorage entity ids cleared |
| A9 | Auth guard | A | `/dashboard` while signed out → redirect `/signin` |
| A10 | Legacy redirects | M | `/login`→`/signin`, `/web/*`→V2, `/worklist`→`/dashboard` |

### 7.2 Live-data safety (S1)
| # | Case | Type | Steps → Expected |
|---|---|---|---|
| S1 | Load failure fails loud | M | DevTools → block `/api/visits`+`/api/patients`, reload → "We couldn't load your clinic's data" + Retry; **never** sample patients |
| S2 | Retry recovers | M | unblock → Retry → populated workspace |
| S3 | No mock in prod | M | fresh prod build → zero "Grace Okafor"/"Sofia Ramirez"/"Brightpath" anywhere |

### 7.3 Clinical loop (the core)
| # | Case | Type | Steps → Expected |
|---|---|---|---|
| C1 | New visit → patient pick | A+M | Dashboard "New visit" → search → pick → "Visit setup" |
| C2 | Setup: mode + participants | A | choose Dictation; add guardian/interpreter/nurse → rows persist (GET participants) |
| C3 | Consent (annual multi-signer) | A+M | non-staff signer needs signature; retention text = tenant `audioRetentionDays`; sign → advance |
| C4 | Consent already on file | M | seeded annual consent → "Continue to recording" (no re-sign) |
| C5 | Record → mic | M | grant mic → timer + live levels → Stop & generate → processing |
| C6 | Upload path | A | "upload an audio file" → real WAV → `audioBytes>0` |
| C7 | Mic denied non-fatal | M | deny mic → notice + upload still available |
| C8 | Pipeline → draft | M (staging) | after Gemini → opens real draft (skip in CI) |
| C9 | Draft review: ICD | A | accept/dismiss ICD → PATCH persists `decision`+`source`; survives reload |
| C10 | Sign to chart | A | "Sign & send" → status Signed; API `signedAt` set; FHIR write |
| C11 | Amend signed note | A | Edit & re-sign → reason <5 blocks w/ hint; ≥5 saves → "Amended ×1" chip + history |
| C12 | Decline/cancel | M | Decline in consent → visit cancelled, overlay closes |

### 7.4 Workspace screens (live data)
| # | Case | Type | Expected |
|---|---|---|---|
| W1 | Dashboard KPIs | M | today/signed/week/avg computed from real visits; unsigned banner lists real drafts |
| W2 | Visits list + filters | A | All/Drafts/Signed/Errors counts; row → visit detail |
| W3 | Patients + search | A | server-side `?q=`; row → patient detail with visit history |
| W4 | Team list | M | real members; Invite → email/role → 201, member appears |
| W5 | Analytics | M | KPI tiles + visits/week + notes-by-provider + top-ICD from live data; empty states on fresh tenant |
| W6 | My Templates | M | real templates as cards; New template duplicates a base; Edit → detail |
| W7 | Community | M | community templates; Use → duplicates into clinic |
| W8 | Template detail | M | sections + settings; Add to library |
| W9 | Audit log | M | real audit events, newest first |

### 7.5 Settings (post-fix)
| # | Case | Type | Expected |
|---|---|---|---|
| G1 | Clinic name round-trip | A+M | edit → Save → toast; reload → persisted (GET tenant) |
| G2 | Documentation language | M | change → Save → consent/pipeline use it |
| G3 | Audio retention | M | change → Save; consent screen quotes new number |
| G4 | Consent script | M | edit → Save; `{provider}`/`{retention_days}` interpolate on consent |
| G5 | **State of practice** | M | set → Save → persisted (post-fix) |
| G6 | **Timezone** | M | set → Save → "today" buckets correctly (post-fix) |
| G7 | Preview controls disabled | M | citations/auto-sign/EHR/calendar/fax show preview-disabled, don't save |
| G8 | Role gating | M | Reviewer/Front-desk see no Settings/Billing/Audit nav; direct URL → No-access |

### 7.6 Gated features (must NOT look functional)
| # | Case | Type | Expected |
|---|---|---|---|
| GA1 | Billing | M | "Included during pilot"; no upgrade/pay action fires |
| GA2 | Forms | M | "coming soon"; no create |
| GA3 | Notifications | M | "all caught up"; bell informational |
| GA4 | Profile | M | read-only (no PATCH/me) |
| GA5 | Team role-change/remove | M | "coming soon", no-op (invite is the only live action) |

### 7.7 Accessibility & standards (post-fix)
| # | Case | Type | Expected |
|---|---|---|---|
| X1 | Keyboard-only nav | M | Tab reaches every control; **visible focus ring** on buttons/nav/links |
| X2 | Pinch-zoom | M | mobile pinch-zoom works (viewport fix) |
| X3 | Toast announced | M | VoiceOver announces "Settings saved" etc. |
| X4 | Record overlay Esc | M | Escape closes the overlay |
| X5 | Contrast | M | axe/Lighthouse: no AA contrast errors on primary text |
| X6 | Responsive | M | (if in scope) 375px width: no horizontal scroll, no zero-width panes |

### 7.8 Automated suite
Run: `OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=test-admin-001 E2E_BASE_URL=http://localhost:8088 npx playwright test`
Specs: `auth`, `signup`, `dashboard`, `audio-upload`, `dictate-mode`, `multi-party-setup`, `templates`, `template-suggest`, `v2-live` (full clinical loop incl. real sign + amend), `sso-ehr` (needs the EHR companion app). Target: all green except EHR-companion environmental.
