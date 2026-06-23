# Public Forms — production test plan (#155)

Tokenized public access to a clinic form: a clinician generates a link,
hands it to the patient (email, SMS, paper), the patient opens it on
their phone WITHOUT an account, fills it out, submits. The clinician
sees the response back in /forms.

This document is the production-readiness gate for the feature. Land
the feature behind these checks or do not deploy.

---

## 1. Threat model — what we're defending against

| # | Threat | Mitigation in code |
|---|---|---|
| T1 | **Token guessing** — attacker brute-forces tokens to read forms / inject responses | 256-bit random token (~43-char base64url); SHA-256 hashed in DB so a DB dump never exposes live tokens; rate-limited 30/min/IP on `/api/p/*` |
| T2 | **Token leakage via logs** — token in URL ends up in access logs | Server access logger emits `req.path` only (`server.ts` line ~124); query strings never logged. Token NOT in path (we use `?token=…`). Submission path moves the token off the URL into the POST body. |
| T3 | **Token leakage via Referer** — patient clicks an off-site link, browser sends the token in Referer | Patient page renders only inline content — no anchors to external hosts. We do not load third-party JS. (Browser still sends Referer to `/api/p/*`, which is same-origin.) |
| T4 | **Replay after submit** | `single_use` flag defaults true; once `used_count > 0` the GET surfaces `alreadySubmitted: true` and the POST is rejected with 410. |
| T5 | **Replay after expiry / revocation** | `expires_at` + `revoked_at` checked by `checkShareLink()` on every request. 410 on either. |
| T6 | **IDOR / cross-tenant** — token from tenant A used to read a form in tenant B | Token hash is globally unique (UNIQUE constraint); the resolve query joins through `clinic_forms` so a token only ever maps to its own form. Post-resolution, every write goes through `withTenant(row.tenant_id)` so RLS engages. |
| T7 | **Stale published flag** — clinic archives a form; the link still works | GET + POST both check `f.status === 'published'` AND `f.archived_at IS NULL`. 410 otherwise. |
| T8 | **Unauthenticated access to authed surfaces** — attacker tries to POST `/api/forms` without auth | `requireAuth` is wired to the entire `formsRouter` (Phase 4 router pattern). Public surface is a SEPARATE router (`publicFormsRouter`) under `/api/p`. |
| T9 | **DoS via token-validation cost** | The route fetches one row by indexed hash lookup. No iteration over the share-links table. |
| T10 | **PII leakage in error messages** | All 404/410 messages are generic ("This link is no longer valid."). Never echoes the form name, patient name, clinic name, or token. |

---

## 2. Test cases by layer

### 2.1 Unit (`vitest`, runs in CI on every PR)

| ID | File | Asserts |
|---|---|---|
| U-1 | `src/lib/share-tokens.test.ts` | `generateShareToken()` shape + uniqueness over 200 draws |
| U-2 | same | `hashShareToken()` is 32 bytes, deterministic, collision-free for different inputs |
| U-3 | same | `looksLikeShareToken()` accepts real tokens, rejects junk + non-strings |
| U-4 | same | `checkShareLink()` rejects null/missing/revoked/expired/consumed correctly |
| U-5 | same | `checkShareLink()` lets multi-use links pass when `used_count > 0` |
| U-6 | same | revoke wins over expire when both conditions apply |
| U-7 | `src/lib/retention.test.ts` (delivered with #150) | the audio cap constant is what the API + UI both check against |

**Today**: 17 cases U-1..U-6 ship in this PR. `npm test` from `apps/api/`.

### 2.2 API integration (vitest + Postgres, manual locally for now)

| ID | Path | Asserts |
|---|---|---|
| A-1 | Owner creates form → POST `/api/forms/:id/share-links` returns `{token, url, expiresAt, singleUse}` | url contains `?token=`, plaintext token shape valid |
| A-2 | A-1's token → GET `/api/p/forms?token=…` 200 with `{name, fields, alreadySubmitted: false}` | no tenant id, no clinician name, no patient name in payload |
| A-3 | POST `/api/p/forms/responses` with valid `{token, answers}` 201; `used_count++` | the response row appears under `GET /api/forms/:id/responses` (authed) |
| A-4 | A-3 second time with same single-use token → 410 | message generic |
| A-5 | Owner POST `/api/forms/:id/share-links/:linkId/revoke` 204; GET `/p/forms?token=…` 410 | revoke is final, audit row written |
| A-6 | Forge a token (wrong base64url) GET 400 | "A token is required." path only fires when truly absent |
| A-7 | Real-shape but unknown token GET 404 | response shape identical to expired (T2 — no info leak) |
| A-8 | Single-use, GET twice (no submit between) → both 200 with `alreadySubmitted: false` | GET does NOT increment the counter |
| A-9 | Form in `draft` status, token GET 410 | T7 |
| A-10 | Form archived after link issued, token GET 410 | T7 |
| A-11 | Multi-tenant: tenant A's token cannot be used to submit a response into tenant B's form | T6 |
| A-12 | Rate limit: 31st request from same IP in same minute → 429 | T9, headers present |
| A-13 | POST without `Content-Type: application/json` → 400 / 415 | normal Express behavior |
| A-14 | POST without `token` in body → 400 (zod) | T8 |
| A-15 | Required field missing in `answers` → 400 with field label | error message is generic "Please answer: <label>" — patient can recover |

**Status**: A-1..A-5 + A-8 + A-9 manually verified live this session (see `live-155/*.png` artifacts on PR #145). Automated vitest coverage is a follow-up.

### 2.3 E2E (Playwright)

| ID | Spec | Steps |
|---|---|---|
| E-1 | `v2-public-form.spec.ts` (new) | Owner login → create+publish form → generate link → open URL in `browser.newContext()` (NO auth cookie inherited) → fill, submit → re-login as Owner, fetch responses, assert ours is there |
| E-2 | same | Same with `singleUse: true` → replay shows "already submitted" page |
| E-3 | same | Revoke the link → patient reload shows "Link unavailable" |
| E-4 | same | Mobile 414×896 viewport — fields stack vertically, button is tappable |
| E-5 | same | Dark mode (carry `colorScheme: 'dark'` into the patient context) | the page does NOT render with the SPA app chrome — it should be plain (no sidebar / nav) regardless of theme |

**Status**: E-1, E-2, E-3 manually run live this session. Promoting to a committed `v2-public-form.spec.ts` is the next slice.

### 2.4 Security review (one-time per release branch)

| ID | Check |
|---|---|
| S-1 | grep the server logs for the `token=…` value from a known link; **MUST be absent** |
| S-2 | confirm `req.url` (which DOES include query string) is never passed to `log.info(...)` — the current logger uses `req.path` |
| S-3 | confirm `pg-pool` slow-query logging (`DEBUG=pg-pool*`) is OFF in prod — would dump the SHA-256 of the token but not the plaintext (still: defense in depth) |
| S-4 | confirm `/api/p/*` is NOT behind the same JWT cookie path the authed routes use; cookies should not be sent on cross-route requests |
| S-5 | grep audit events for `form.share_link.created` — should fire once per `POST /api/forms/:id/share-links` |
| S-6 | grep audit events for `form.response.created` with `actor_name='public-form'` — should fire on every public submission |
| S-7 | confirm a redacted version of inbound tokens appears in error logs (we currently DO NOT log them; verify a thrown error in `resolveToken()` doesn't print the inbound) |

---

## 3. Operational checklist (pre-deploy)

- [ ] `apps/api/src/db/migrations/025_form_share_links.sql` applied via `node dist/db/migrate.js`
- [ ] `FRONTEND_ORIGIN` env var includes the public-facing host the patient will reach (e.g. `https://scribe.fanoni.ai`) — the generated URL uses the FIRST origin in the list
- [ ] Cloud Run `concurrency` accounts for the public surface's rate limit budget
- [ ] `express-rate-limit` is using Redis store in prod (configured in `server.ts`) — single-process in-memory works in dev only
- [ ] CORS allowlist on `/api/p/*` allows the patient's browser origin; the public route is `same-origin` because the patient page is served from the same FRONTEND_ORIGIN, so the default CORS doesn't matter — but document the assumption
- [ ] Server access logger does NOT log `req.url` — only `req.path` (current state)
- [ ] No `console.log(req.body)` anywhere in the chain (would dump the token)
- [ ] Audit log review: filter for `form.share_link.created` over a sample week, confirm clinicians who issue links are who you expect

## 4. Known gaps tracked separately

- **No "send by email"** — clinician copies the URL manually today. Email integration would write through `services/email/index.ts` with template `form-link` and a per-tenant rate limit. Separate ticket.
- **No "send by SMS"** — same story, needs an SMS adapter. Separate ticket.
- **No scoring engine** — PHQ-9, GAD-7, PCL-5 etc. need a `scoring_rule` JSONB column on `clinic_forms` and a server-side computer. The patient endpoint already stores answers; computing the score is additive. Separate ticket.
- **No visit-briefing integration** — completed forms don't yet appear on the visit detail. Separate ticket; depends on a new `visits.form_responses` relation table.
- **No per-tenant token-issuance rate limit** — a runaway script in a single tenant can issue infinite links. Today they expire in 30 days, so the blast radius is bounded but worth tightening.

## 5. Reversibility

If the public surface needs to be killed in prod:

```sh
# Hot kill — disable the router without redeploy:
gcloud run services update fanoni-scribe-api \
  --update-env-vars=PUBLIC_FORMS_DISABLED=true
```
(The env-flag check is a TODO; today the only kill switch is taking `publicFormsRouter` off the mount in `server.ts` and redeploying. Add the flag in the next slice.)

All issued links remain valid until expiry; revocation must be done per-link via the admin endpoint.
