# Design V2 — Build & Test Tasks

> Execution checklist for `DESIGN_V2_PLAN.md`. One PR per task. Update
> the status column as tasks land. Every task ships only after its
> step-by-step test passes locally (docker stack) **and** in CI.

Status legend: `[ ]` todo · `[~]` in progress · `[x]` done

---

## Status reconciliation — 2026-06-14 (#81)

This tracker drifted from reality (it predates the Figma cutover and uses a
different vocabulary than the code's `W1–W5`). Authoritative status now lives in
**`DESIGN_V2_PRODUCTION_READINESS.md`** (per-screen matrix) + the GitHub issues
(#42–#56). What has actually shipped to the V2 UI as of this date:

- **Shipped & live-wired:** Auth + Landing (#42), Dashboard (#43), Visits list
  (#44 — total-count + date/provider filters), Visit detail incl. sign/amend/ICD
  provenance (#45), Patients roster + server search (#46 partial), Team list +
  invite + **role-change + deactivate** (#48), Analytics with a real
  `/api/analytics/summary` endpoint (#49), Settings round-trip incl. restored
  State/Timezone/Address (#50), Templates list/detail/duplicate + **favourites**
  (#52), Community templates (#53 partial), Audit log + filtered CSV export
  (#51), **Notifications + Profile + change-password** (#56), **My Forms CRUD**
  (#54 — patient-facing fill still TODO), **Billing/Stripe** gated until prod
  keys (#55), Google SSO wiring, full responsive layouts, modal a11y (Esc +
  focus-trap + focus-restore, #79).
- **Security hardening (same pass):** access revocation (#67), EHR-SSO
  domain-merge fix (#74), Reviewer read-only guards (#75), JWT alg pin +
  admin-queue tenant scoping + audio MIME sniff + CORS-null (#70), PHI-free
  pipeline logs (#69), auth rate-limits + telemed gating (#76), CSP + HSTS (#68),
  RLS-everywhere in tenant.ts (#82).
- **Still genuinely open (large / non-code):** patient-facing form fill (#54
  tail), proto→TS typed seam (#80), hallucination-guardrails architecture (#66),
  Ask-the-chart (#60), recording-flow consent-signature parity gate before any
  `/`-default cutover (#47), compliance packet (#61), desktop on-demand spikes
  (#58/#59), dev-tooling major bumps in #71 (vite/vitest/esbuild — breaking).

The per-task checkboxes below are retained for history but are **superseded** by
the readiness matrix. Don't trust a stale `[ ]` here over the running app.

---

## How to build & verify ANY task (standard loop)

```sh
# 1. Branch
git checkout -b claude/design-v2-<task>

# 2. Implement, then full preflight (CLAUDE.md)
npm run typecheck && (cd apps/api && npm run typecheck) && npx tsc --noEmit -p e2e/tsconfig.json
npm test && (cd apps/api && npm test)

# 3. Local deploy into the running docker stack
docker compose build scribe && docker compose up -d scribe   # frontend baked at image build (gotcha 1)
docker compose restart scribe                                # nginx stale-upstream guard (gotcha 12)
curl -fsS http://localhost:8088/api/health > /dev/null       # stack sanity

# 4. E2E
docker compose exec -T api node dist/db/migrate.js
# reset owner password (one-liner in CLAUDE.md), then:
OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=test-admin-001 \
  E2E_BASE_URL=http://localhost:8088 npx playwright test --reporter=line

# 5. Manual visual pass (see per-task tests below), light + dark + 375px viewport
```

Deploy targets:
- **Local docker stack** (default): steps above; app at `http://localhost:8088`.
- **VPS** (optional staging): same compose file; `docker compose -f docker-compose.yml up -d --build` on the VPS, or push the built `scribe` image and `docker compose pull && up -d`.
- **Production** (Cloud Run): merge to `main` → `deploy.yml` (WIF). Manual: `gh workflow run deploy.yml --ref main -f force=true`. Migrations: `gcloud run jobs execute fanoni-scribe-migrate --region=us-central1 --project=fanoni`.

---

## Phase 0 — Visual foundation

### [x] P0.1 Token swap (terracotta theme + self-hosted fonts)
Scope: `src/styles/tokens.css` re-tinted (all V1 var names kept),
`src/styles/fonts.css` + `public/fonts/*.woff2` (Hanken Grotesk,
IBM Plex Mono, Spectral — latin/latin-ext/vietnamese), Google Fonts
removed from `index.html`, theme-color metas, serif display/h1,
BrandMark gradient. Semantic green/amber/red KEPT (plan C1).

Step-by-step test:
1. `npm run dev` → login page renders Hanken Grotesk (devtools: computed font on body = "Hanken Grotesk").
2. Network tab: zero requests to `fonts.googleapis.com` / `gstatic.com`; `/fonts/*.woff2` served 200.
3. `/login` → sign in as owner → dashboard: bg is warm `#faf7f3`, primary buttons terracotta `#c2641c`, page h1 serif.
4. Toggle dark mode: bg `#181310`, text warm cream, buttons lighter terracotta; no unreadable text anywhere on dashboard/visits/patients/settings.
5. Status colors NOT orange: create/view a draft (Draft = neutral), signed visit (green), error visit (red), recording dot (red), safety alert (amber/red). Verify with the visit list status badges.
6. Visit detail: citation chips terracotta; `✓ VERIFIED` ICD badge still green; `AWS` badge still amber.
7. Mobile viewport (375px): splash, worklist, record screen — readable, record button red.
8. Playwright suite green (`npx playwright test`).
9. `docker compose build scribe && up -d scribe && restart scribe` → repeat checks 3–5 at `http://localhost:8088`.

### [ ] P0.2 Component restyle (shell + primitives)
Floating card sidebar (rounded, inset, ambient radial bg), pill-tab
component, V2 card/badge/field classes, accessible Toggle/Modal/Drawer/
Toast primitives, sidebar IA groups (WORKSPACE/ADMIN now; LIBRARY/
COMMUNITY appear with their features). Keep <1024px overlay collapse.

Test: keyboard-tab through sidebar → every item focusable with visible
ring; open/close a modal with Esc; axe DevTools on dashboard = 0
critical; sidebar collapses to hamburger at 1000px width.

---

## Phase 1 — Restyle shipped surfaces (zero feature loss)

For every P1 task: the feature-parity rule is **the V1 capability
checklist below must stay green** — run it after each PR.

Feature-parity checklist (run on local stack, owner account):
- [ ] Briefing → setup (add INTERPRETER + language) → consent (signature pad per signer, retention days shown matches Settings → Data retention) → record → processing → draft opens.
- [ ] Draft: safety alerts panel renders; critical alert blocks Sign; ICD codes show provenance badges; sign succeeds when clear.
- [ ] Signed visit: amend (reason required) → "Amended × 1" chip → history drawer shows before/after.
- [ ] Patient detail: all tabs (Overview/Visits/Medications/Family/Documents/Consent), edit sheet saves.
- [ ] Settings: every tab saves per-field with "✓ Saved"; language dropdown lists en/es/zh/vi/tl/ar/fr/patient; retention bounded.
- [ ] Audit log records the above; CSV export downloads.
- [ ] Mobile: worklist → start visit → full flow on 375px.
- [ ] Auth: signup (12-char policy), login, forgot/reset password, accept-invite, logout.

Tasks:
- [ ] P1.1 Dashboard (hero greeting card, stat cards w/ progress, schedule, activity)
- [ ] P1.2 Visits + Patients lists (tab-pills w/ counts, grid tables)
- [ ] P1.3 Visit detail (header band, waveform, transcript⇄SOAP, safety panel, ICD provenance, amendments — restyled)
- [ ] P1.4 Recording flow restyle + live transcript preview; consent + participants restyled
- [ ] P1.5 Settings: searchable 2-pane IA; languages/retention rules enforced; EHR vendor grid; per-field autosave kept
- [ ] P1.6 Patient detail tabs in V2 chrome
- [ ] P1.7 Audit log + Analytics restyle
- [ ] P1.8 Mobile/PWA restyle
- [ ] P1.9 Auth split-screen (all flows incl. forgot/reset/invite/verify)

Per-task test: targeted Playwright spec(s) for that page + the
feature-parity checklist rows it touches + light/dark screenshots.

---

## Phase 2 — V2 features, little/no backend

- [ ] P2.1 Role visibility: capability matrix, route guards, 403 page, read-only pills, role-aware CTAs.
      Test: as each role (owner/admin/provider-editor/reviewer-viewer): reviewer gets 403 on /web/audit + no New-visit CTA; provider can sign but not invite; admin can invite but not see billing. New e2e spec `roles.spec.ts`.
- [ ] P2.2 Team management: invite modal (role cards) wired to API, change role, resend, remove, pending invites, seat stats.
      Test: invite a user → email link (dev surface) → accept-invite → appears in roster with role; change role → audit event; remove → access revoked (login 403); resend regenerates link and old link dies.
- [ ] P2.3 Desktop landing page at `/` (mobile keeps splash).
      Test: 1440px shows landing w/ hero + 3 cards; CTAs route to /signup + /login; lighthouse a11y ≥ 95.
- [ ] P2.4 User profile page (details PATCH, password change, working prefs only).
      Test: rename self → sidebar + audit reflect; wrong current password rejected; prefs persist after reload.
- [ ] P2.5 ICD accept/dismiss persisted (additive `decision` field; `source`/`rationale` preserved — gotcha 18).
      Test: dismiss a code → reload → still dismissed; sign → signed note + FHIR claim excludes dismissed codes; audit events per decision; provenance badge still renders.
- [ ] P2.6 Error-visit retry (re-enqueue endpoint + UI + toast).
      Test: force a failed visit (kill worker mid-job) → Retry → status processing → completes.
- [ ] P2.7 Quick-record modal (patient select → participants → signature-grade consent → record → draft). Page flow kept for mobile.
      Test: full modal run on desktop creates identical DB rows (participants, consents, visit) as the page flow; Esc/cancel cleans up safely.

## Phase 3 — Backend-heavy (each gets its own mini-plan before build)
- [ ] P3.1 Notifications (table + RLS backfill-before-FORCE (gotcha 2), bell panel, mark-read; digests via `dispatch()` only — gotcha 14)
- [ ] P3.2 Billing (Stripe; feature-flagged; seat enforcement + seats-full banner)
- [ ] P3.3 Templates v1 (tenant CRUD + My Templates page + briefing picker)
- [ ] P3.4 Structured data: ROS / exam / social history extraction (fail-soft) + draft cards
- [ ] P3.5 Security settings, one at a time: session timeout → new-device alerts → 2FA (TOTP) → per-artifact retention → PII-redaction export → EHR sync toggles → SSO. No dead toggles ever.

## Phase 4 — New product lines (plan docs first)
- [ ] P4.1 Community Templates marketplace
- [ ] P4.2 My Forms (patient-facing fill links — HIPAA review required)
- [ ] P4.3 Multi-clinic switcher

---

## Production go/no-go (run before each prod deploy)
1. Full preflight green (typechecks, unit, Playwright incl. WebKit).
2. Feature-parity checklist green on local stack.
3. Colorblind pass: deuteranopia filter over visit detail + dashboard — status distinguishable without color (icon/label present).
4. Dark mode + reduced-motion pass on changed screens.
5. No third-party runtime fetches (fonts/scripts) — check network tab.
6. `gh run list` green on main after merge; `/api/health` OK in prod; smoke: login → record 30s visit → sign → FHIR write (prod-smoke script).
7. Rollback ready: previous Cloud Run revision retained (instant traffic shift).
