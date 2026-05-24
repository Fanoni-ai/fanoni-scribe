# Fanoni Scribe — Auth + Onboarding Design Plan

> Single design doc covering signup, login, SSO, forgot-password,
> welcome email, team invite, and the onboarding wizard that ties
> them together. Read this before writing any code in `routes/auth.ts`
> or `pages/web/SignupPage.tsx`.
>
> Audience: anyone who is going to build the standalone-clinic
> sales motion (see `docs/DEEP_REVIEW_AND_DEPLOYMENT.md` section 9
> for context on why this is the next step).

---

## 0. Why these flows together

Today Fanoni Scribe creates accounts via:
1. The seed script (one-time at install — only the first Owner)
2. SQL INSERT (manual, for new clinicians before PR #5)
3. PR #5's Team → Invite sheet (Owner / Admin creates account with a temp password they hand off out-of-band)
4. Fanoni EHR SSO (auto-provisions a Scribe account when an EHR user signs in for the first time — Stream B work)

What's missing for selling Scribe **standalone** to a clinic that doesn't already use Fanoni EHR:
- **Self-serve clinic signup** — "I'm a doctor, sign me up" → new tenant + Owner in one flow
- **Email-link verification + temp-password delivery** — needs working transactional email
- **Forgot password** — needs email
- **Google SSO** — most clinicians have a Google Workspace account; one-click sign-in beats password fatigue
- **Onboarding wizard** — after a clinic signs up, an admin with 10 doctors should be able to invite everyone in <5 minutes, set the docs language + retention, and start their first visit. Not "you're an Owner, now go read settings."

These flows are tightly coupled. Designing them in isolation produces silly mismatches (e.g., signup hands off to a static Settings page, or invite emails are HTML when receipts are plain text). Hence one doc.

---

## 1. Account-creation surfaces (all paths in)

```
                                  ┌──────────────┐
                                  │   Scribe DB  │
                                  │  users +     │
                                  │  tenants     │
                                  └──────┬───────┘
                                         ▲
                                         │ INSERT
        ┌────────────────────────────────┴───────────────────────────────┐
        │                                                                │
   ┌────┴──────┐  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐
   │ /signup   │  │ /signup     │  │ Team →       │  │ EHR SSO auto-    │
   │ (email +  │  │  with       │  │  Invite      │  │ provision        │
   │  password)│  │  Google     │  │              │  │  (Fanoni EHR)    │
   └───────────┘  └─────────────┘  └──────────────┘  └──────────────────┘
        │                │                 │                  │
   creates tenant    creates tenant    Owner/Admin            Practitioner
   + Owner           + Owner from      adds user to           authenticates
                     Google profile    EXISTING tenant        via EHR JWT
                                       (no new tenant)        (must already
                                                              have account)
```

### Decision table — when does a path create a new tenant?

| Path | Creates new tenant? | Creates user? | Auth method on first login |
|---|---|---|---|
| `/signup` (email/password) | ✅ Yes | ✅ Yes, as Owner | Password they just set |
| `/signup` (Google) | ✅ Yes | ✅ Yes, as Owner | Google SSO |
| Team → Invite | ❌ No — joins inviter's tenant | ✅ Yes, role chosen by inviter | Temp password (emailed) |
| EHR SSO auto-provision | ❌ No — joins tenant matched by EHR practitioner email's domain (Stream B logic) | ✅ Yes, as Provider | Subsequent EHR SSO |

### Email-as-identity rules
- One email can have **at most one Scribe account per tenant** (enforced by unique index on `(tenant_id, email)`)
- Different tenants can have the same email (a doctor moonlighting at two clinics has two accounts)
- Google SSO matches by exact email; if a user has a Scribe account in tenant A and a Google account at a personal Gmail, they're separate
- EHR SSO matches by email *and* tenant domain

---

## 2. Email infrastructure (the foundation)

Everything in this doc depends on outbound email working. Today the app has **zero email** — the existing Team → Invite returns the temp password in the API response for the admin to deliver out-of-band. That's a stopgap, not a product.

### Provider choice

| Provider | HIPAA BAA? | Notes |
|---|---|---|
| **AWS SES** ✅ recommended | Yes (BAA available) | $0.10 per 1K emails, lives in the same compliance perimeter as the rest of GCP/AWS work. Slight setup friction. |
| **SendGrid** | Yes (Pro+ plan) | Most polished templating UX; ~$15/mo for the BAA-eligible tier. |
| **Postmark** | Yes (with their HIPAA add-on) | Best transactional deliverability; ~$15/mo. |
| **Resend** | NO BAA today | Modern DX but blocked by compliance — do not use for PHI-adjacent flows |
| **Google Workspace SMTP** | No BAA for SMTP | Don't ship clinic emails via personal Gmail. |

**Recommendation**: AWS SES with a signed BAA. Costs almost nothing at our volume + already in the BAA-eligible cloud-vendor list. Wire via a small adapter so we can swap to SendGrid later if templating UX matters more than cost.

### Templates

All five templates fit on one screen of HTML each. Plain-text + HTML variants.

| Template | Trigger | What it includes |
|---|---|---|
| **Welcome / verify email** | Right after `/signup` | "Welcome to Fanoni Scribe. Click here to verify your email and complete setup." Link goes to `/verify?token=...` |
| **Forgot password** | Click "Forgot password" on `/login` | "Click here to set a new password. Link expires in 30 minutes." Goes to `/reset-password?token=...` |
| **Team invite** | Owner/Admin uses Team → Invite | "Dr. Smith invited you to MercyHealth Clinic on Fanoni Scribe. Click here to set your password and sign in." Goes to `/accept-invite?token=...` |
| **Password changed** | After any password reset | "Your Fanoni Scribe password was changed. If this wasn't you, click here." Audit trail. |
| **Account deactivated** | Owner/Admin deactivates a user | "Your access to MercyHealth Clinic on Fanoni Scribe has been removed. Contact your administrator if this was unexpected." |

### Branding

Logo + clinic name + brand-navy header + footer with org address (pulled from `tenants.address`) + unsubscribe link for any non-transactional message (transactional ones don't need unsubscribe per CAN-SPAM).

### Deliverability

- **DKIM + SPF** on `scribe.fanoni.ai` mailfrom domain (`noreply@scribe.fanoni.ai`)
- **DMARC** policy: `p=quarantine; pct=100`
- **Bounce + complaint webhook** from SES → suppression list table in Postgres
- **From address**: `Fanoni Scribe <noreply@scribe.fanoni.ai>` for transactional, `Fanoni Scribe Team <team@scribe.fanoni.ai>` for receipts later
- **Reply-To**: `support@fanoni.ai` so clinicians can reply to any email and reach support

### New backend pieces

```
apps/api/src/services/email/
  ├── index.ts             — public API: sendWelcomeEmail(), sendForgotEmail(), sendInviteEmail(), sendPasswordChangedEmail(), sendDeactivatedEmail()
  ├── ses.ts               — AWS SES adapter (drop-in replaceable)
  ├── templates.ts         — minimal templating helper (`{{name}}`, `{{link}}` interpolation)
  └── templates/
      ├── welcome.html
      ├── welcome.txt
      ├── forgot.html
      ├── forgot.txt
      ├── invite.html
      ├── invite.txt
      ├── password-changed.html
      ├── password-changed.txt
      ├── deactivated.html
      └── deactivated.txt
```

### Env vars added

```
EMAIL_ENABLED=true                          # When false, sendXxx() returns the dev-mode link in the API response (current behavior)
EMAIL_FROM=Fanoni Scribe <noreply@scribe.fanoni.ai>
EMAIL_REPLY_TO=support@fanoni.ai
AWS_REGION=us-east-1
AWS_SES_ACCESS_KEY_ID=...                   # IAM user with ses:SendEmail only
AWS_SES_SECRET_ACCESS_KEY=...
```

---

## 3. /signup — self-serve clinic creation

### URL
`/signup` — public, no auth required.

### Screen layout (single screen, mobile-first)

```
┌──────────────────────────────────────────────┐
│   F  Fanoni Scribe                            │
│                                               │
│   Start a free trial.                         │
│   14 days · no credit card · cancel anytime.  │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │  F  Continue with Google            │    │
│   └─────────────────────────────────────┘    │
│                                               │
│   ────────── or use email ──────────          │
│                                               │
│   Clinic name        [_______________________] │
│   Your name          [_______________________] │
│   Work email         [_______________________] │
│   Password           [_______________________] │
│                       Min 12 chars · mix case │
│                                               │
│   ☐ I agree to the BAA and Privacy Policy     │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │           Create my clinic           │    │
│   └─────────────────────────────────────┘    │
│                                               │
│   Already have an account? Sign in →          │
└──────────────────────────────────────────────┘
```

### Flow

1. Submit → POST `/api/auth/signup`
2. Backend:
   - Validates email format + password strength (min 12 chars, mix of case + digit)
   - Creates `tenants` row (status `trial`, plan `starter`, trial_ends_at = NOW + 14 days)
   - Creates `users` row as Owner with `email_verified_at = NULL`
   - Issues access + refresh tokens (same shape as `/login`)
   - Calls `sendWelcomeEmail()` → emails verify link with token
   - Returns `{ accessToken, user, tenant, verifyEmailLink }` (verifyEmailLink omitted in prod; included in dev/CI for testing)
3. Frontend stores session + navigates to `/onboard/team` (the wizard)
4. Background: user can verify email at any time within 7 days — gentle banner on the dashboard until verified. Hard block after 7 days unverified (login is fine, but actions like signing notes are blocked).

### Endpoint

```ts
// POST /api/auth/signup
const SignupInput = z.object({
  clinicName: z.string().min(2).max(120),
  name:       z.string().min(2).max(120),
  email:      z.string().email().max(254).transform(s => s.trim().toLowerCase()),
  password:   z.string().min(12).max(200),
  acceptedBaa: z.literal(true),
});

// Response shape (same as POST /api/auth/login + tenant context):
//   { accessToken, user: { id, email, name, role: 'Owner' }, tenant: { id, name, trialEndsAt } }
```

### Rate limit

10 signups per IP per hour (above the normal `/api/auth/login` 10/min cap — signups are rarer + costlier to spam).

### Validation messages

- Email taken (same tenant by clicking accidentally) → "An account with this email already exists. Sign in instead?"
- Clinic name unique not required (two clinics can both be "MercyHealth")
- BAA checkbox required before submit enables

---

## 4. /signup → Google SSO path

Same screen, "Continue with Google" button at the top.

### Flow

1. Click "Continue with Google" → Google Identity Services JS lib opens popup
2. User picks Google account, grants email + profile scopes
3. Frontend receives ID token (JWT signed by Google)
4. Frontend POSTs to `/api/auth/signup/google` with `{ idToken, clinicName }`
   - **Clinic name still required** — Google can't tell us what your clinic is called
   - The screen reveals an inline clinic-name input after Google auth completes, then submits
5. Backend:
   - Verifies ID token via `google-auth-library` against `GOOGLE_OAUTH_CLIENT_ID`
   - Extracts: `sub` (Google's user id), `email`, `name`, `email_verified`
   - **Rejects** if `email_verified=false` (no spoofing)
   - Creates tenant + Owner (same as email/password) — but stores `google_sub` on the users row, sets `email_verified_at = NOW()` (skips welcome-verify step)
   - Issues session
6. Frontend → `/onboard/team`

### Existing-account collision

If the Google email already exists as a Scribe user in some tenant:
- Display "This email is already on Fanoni Scribe — sign in instead?" — give them the Login screen with the Google button preselected.
- Do NOT auto-create another tenant under the same email.

---

## 5. /login — sign in (email/password + Google + EHR SSO)

### Updated screen layout

```
┌──────────────────────────────────────────────┐
│   F  Fanoni Scribe                            │
│                                               │
│   Welcome back.                               │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │  F  Continue with Fanoni EHR        │    │  ← shown only if VITE_EHR_LOGIN_URL is set
│   └─────────────────────────────────────┘    │
│   ● RECOMMENDED · DETECTED ON THIS NETWORK    │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │  G  Continue with Google            │    │  ← shown only if VITE_GOOGLE_OAUTH_CLIENT_ID is set
│   └─────────────────────────────────────┘    │
│                                               │
│   ────────── or use email ──────────          │
│                                               │
│   Work email      [_________________________] │
│   Password        [_________________________] │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │              Sign in                 │    │
│   └─────────────────────────────────────┘    │
│                                               │
│   Forgot password →                           │
│   New here? Create a clinic account →         │
│                                               │
│   🔒 Sign-in events are written to your       │
│   organization's audit log.                   │
└──────────────────────────────────────────────┘
```

### Already-have flow (Google sign-in)

1. Click "Continue with Google" → Google ID token
2. POST `/api/auth/sso/google` with the ID token
3. Backend verifies token, looks up user by `google_sub` (preferred) OR email
4. If found + active → issue session
5. If not found → 404 "No Scribe account for this Google email. Sign up for a clinic instead?" with a button → `/signup` (Google button preselected)

### Forgot password (link below the form)

→ navigates to `/forgot-password` (next section)

---

## 6. /forgot-password — reset

### Screen

```
┌──────────────────────────────────────────────┐
│   ← Back to sign in                           │
│                                               │
│   Forgot your password?                       │
│   We'll email you a link to set a new one.    │
│                                               │
│   Work email      [_________________________] │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │           Send reset link            │    │
│   └─────────────────────────────────────┘    │
└──────────────────────────────────────────────┘
```

### Flow

1. Submit email → POST `/api/auth/forgot-password` `{ email }`
2. Backend:
   - Looks up user by email (across all tenants — first match wins; this prevents tenant-existence enumeration)
   - **If found**: creates a row in `password_resets` table with `(id, user_id, token_hash, expires_at)`. Token is a random 32-byte url-safe string; we store the SHA-256 hash, never the raw token. Expires in 30 minutes. Sends `forgot.html` email with link `https://scribe.fanoni.ai/reset-password?token={raw_token}`.
   - **If not found**: NO-OP. Return 200 anyway. (Don't leak whether the email exists — enumeration defense.)
3. Frontend shows "If that email is on Fanoni Scribe, we sent a reset link. Check your inbox." — always the same message regardless of whether the email was found.

### /reset-password?token=... screen

```
┌──────────────────────────────────────────────┐
│   Set a new password                          │
│                                               │
│   New password       [______________________] │
│   Confirm password   [______________________] │
│                       Min 12 chars · mix case │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │         Update password              │    │
│   └─────────────────────────────────────┘    │
└──────────────────────────────────────────────┘
```

POST `/api/auth/reset-password` `{ token, password }`:
- Hashes `token`, looks up + locks the row, checks `expires_at > NOW()`
- Updates user's `password_hash`, invalidates all existing refresh tokens, deletes the reset row
- Sends `password-changed.html` audit email
- Returns new session

### Rate limiting

- POST `/forgot-password`: 5 per IP per hour
- POST `/reset-password`: 5 per token (single token = single use, but defends against guessing)

---

## 7. Team → Invite (upgrade existing PR #5 flow)

Today (PR #5) the invite sheet:
- Owner enters one (email + name + role)
- Backend creates user with temp password
- Modal shows temp password ONCE for the admin to deliver

### Upgrade: bulk invite + email delivery

```
┌────────────────────────────────────────────────────────┐
│ Invite team members                          ✕         │
├────────────────────────────────────────────────────────┤
│                                                         │
│ Add up to 25 clinicians. They'll get a welcome email   │
│ with a link to set their password.                      │
│                                                         │
│   Email                  Name              Role        │
│  [____________________] [_____________] [Provider ▼]   │
│  [____________________] [_____________] [Provider ▼]   │
│  [____________________] [_____________] [Provider ▼]   │
│                                                         │
│  + Add another row                                      │
│                                                         │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Or paste a list:                                 │  │
│  │ dr.smith@clinic.com, Dr. Smith, Provider         │  │
│  │ dr.jones@clinic.com, Dr. Jones, Admin            │  │
│  │ ...                                              │  │
│  └─────────────────────────────────────────────────┘  │
│                                                         │
│  WRITES TO AUDIT LOG                                    │
│                                                         │
│  [   Cancel   ]                  [ Invite 3 members ]  │
└────────────────────────────────────────────────────────┘
```

### Endpoint upgrade

```ts
// POST /api/team/invite — same URL, accepts ARRAY now
const InviteInput = z.object({
  invites: z.array(z.object({
    email: z.string().email(),
    name:  z.string().min(2),
    role:  z.enum(['Owner', 'Admin', 'Provider', 'Reviewer']),
  })).min(1).max(25),
});

// Response — per-row outcome:
//   {
//     created:  [{ id, email, name, role }],
//     skipped:  [{ email, reason }],   // already-exists, role-disallowed, etc
//     emailsSent: number,              // how many invite emails fired (0 if EMAIL_ENABLED=false)
//   }
```

### Two behaviors gated by EMAIL_ENABLED

- **EMAIL_ENABLED=true**: Each invitee gets `invite.html` with a one-time link. The temp password lives only in our DB as a hashed token tied to a row in `team_invites`. Admin sees the count "10 invites sent" — no temp passwords shown.
- **EMAIL_ENABLED=false**: Current PR #5 behavior — temp passwords returned in the response for the admin to deliver. Used in dev + CI.

### New table: `team_invites`

```sql
CREATE TABLE team_invites (
  id            text PRIMARY KEY,
  tenant_id     text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email         text NOT NULL,
  name          text NOT NULL,
  role          text NOT NULL,
  token_hash    text NOT NULL,                    -- SHA-256 of the raw token
  invited_by    text NOT NULL REFERENCES users(id),
  invited_at    timestamptz DEFAULT NOW(),
  accepted_at   timestamptz,
  expires_at    timestamptz NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  user_id       text REFERENCES users(id)         -- populated when accepted
);
```

### /accept-invite?token=... screen

```
┌──────────────────────────────────────────────┐
│   F  Fanoni Scribe                            │
│                                               │
│   You're invited to MercyHealth Clinic        │
│   as a Provider.                              │
│                                               │
│   Dr. Smith (smith@mercy.com) invited you.    │
│                                               │
│   Set your password to accept:                │
│                                               │
│   Password           [_____________________]  │
│   Confirm password   [_____________________]  │
│                                               │
│   Or use Google: [ G  Continue with Google ]  │
│                                               │
│   ┌─────────────────────────────────────┐    │
│   │      Accept invitation               │    │
│   └─────────────────────────────────────┘    │
└──────────────────────────────────────────────┘
```

POST `/api/auth/accept-invite` `{ token, password }` or `{ token, googleIdToken }`:
- Look up + lock invite row by token_hash, check `accepted_at IS NULL`, check `expires_at > NOW()`
- Create user with the email/name/role from the invite row
- Mark invite `accepted_at = NOW(), user_id = new_user_id`
- Issue session → land on `/web` dashboard

### Cancel / re-send

Team page row gets a "Pending invite — resend / cancel" submenu when there's an unaccepted invite for that email.

---

## 8. /onboard — the wizard after signup

A **single route** `/onboard` with internal step state. Skippable at any step (saved-as-draft semantics). Resumable on next sign-in until completed.

### Step 1 — Welcome (10 seconds)

```
┌──────────────────────────────────────────────┐
│   Welcome to Fanoni Scribe.                   │
│                                               │
│   Let's get MercyHealth Clinic set up.        │
│   This takes about 4 minutes.                 │
│                                               │
│   ● ── ○ ── ○ ── ○                            │  ← 4-step progress
│   Welcome  Team  Settings  Done               │
│                                               │
│                       [ Get started → ]       │
└──────────────────────────────────────────────┘
```

### Step 2 — Invite your team

Same bulk-invite UI as section 7. Optional — skip if Owner is solo.

### Step 3 — Settings

Three things, on one screen:

```
┌──────────────────────────────────────────────┐
│   Clinic settings                             │
│                                               │
│   ○ ── ● ── ● ── ○                            │
│   Welcome  Team  Settings  Done               │
│                                               │
│   Notes language                              │
│   [ English ▼ ]                                │
│   (Spanish / Chinese / Vietnamese / Tagalog / │
│    Arabic / French / Match patient)           │
│                                               │
│   Audio retention                             │
│   [ 30 days ▼ ]   (7 / 14 / 30)               │
│                                               │
│   Default consent template                    │
│   [ Use built-in default ▼ ]                  │
│   (Use default · Customize now · Customize    │
│    later from Settings)                       │
│                                               │
│   [ Skip ]                  [ Save & continue ] │
└──────────────────────────────────────────────┘
```

### Step 4 — Done

```
┌──────────────────────────────────────────────┐
│         You're ready to record.               │
│                                               │
│   ✓ Clinic created                            │
│   ✓ N team members invited                    │
│   ✓ Settings saved                            │
│                                               │
│   Next: record your first visit.              │
│                                               │
│  ┌─────────────────────────────────────┐     │
│  │       Start your first visit         │     │
│  └─────────────────────────────────────┘     │
│                                               │
│   Or explore the dashboard →                  │
└──────────────────────────────────────────────┘
```

"Start your first visit" → goes to `/web/patients` so they create their first patient → briefing → consent → record → review → sign.

The user's mention of "review sign" is satisfied automatically: the existing review-and-sign flow handles the post-recording experience. Once the wizard hands off, every clinic does the same flow as today's pilot.

### Tenant flag `tenants.onboarding_completed_at`

- NULL after signup
- Set by Step 4 "I'm done" click
- Dashboard shows a "Resume setup" banner until it's set

---

## 9. Database additions (migration 014)

```sql
-- Migration 014_auth_onboarding.sql

-- Email verification + login provider tracking
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_sub        text UNIQUE,        -- Google's sub claim
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,        -- NULL = unverified
  ADD COLUMN IF NOT EXISTS last_login_provider text;             -- 'password' | 'google' | 'ehr-sso'

-- Tenant lifecycle (trial → active → cancelled)
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS status     text NOT NULL DEFAULT 'active'
    CHECK (status IN ('trial', 'active', 'cancelled', 'suspended')),
  ADD COLUMN IF NOT EXISTS plan       text DEFAULT 'starter',
  ADD COLUMN IF NOT EXISTS trial_ends_at         timestamptz,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

-- Password reset tokens (single-use, 30-min expiry)
CREATE TABLE password_resets (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT NOW(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);
CREATE INDEX password_resets_token_hash_idx ON password_resets (token_hash) WHERE used_at IS NULL;

-- Team invite tokens (7-day expiry, single-use)
CREATE TABLE team_invites (
  id           text PRIMARY KEY,
  tenant_id    text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email        text NOT NULL,
  name         text NOT NULL,
  role         text NOT NULL CHECK (role IN ('Owner', 'Admin', 'Provider', 'Reviewer')),
  token_hash   text NOT NULL UNIQUE,
  invited_by   text NOT NULL REFERENCES users(id),
  invited_at   timestamptz NOT NULL DEFAULT NOW(),
  expires_at   timestamptz NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  accepted_at  timestamptz,
  user_id      text REFERENCES users(id)
);
CREATE INDEX team_invites_tenant_email_idx ON team_invites (tenant_id, email);

-- Email send log (deliverability tracking + suppression)
CREATE TABLE email_sends (
  id          text PRIMARY KEY,
  tenant_id   text REFERENCES tenants(id) ON DELETE CASCADE,
  to_email    text NOT NULL,
  template    text NOT NULL,                                     -- 'welcome' | 'forgot' | 'invite' | etc
  ses_message_id text,
  status      text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'delivered', 'bounced', 'complained')),
  error       text,
  sent_at     timestamptz NOT NULL DEFAULT NOW()
);
```

All new tables get RLS + tenant_isolation policies (matching the pattern from migration 003).

---

## 10. API endpoint changes (one route file)

### `apps/api/src/routes/auth.ts` — add 5 new endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/auth/signup` | `{ clinicName, name, email, password, acceptedBaa }` | `{ accessToken, user, tenant, verifyEmailLink? }` |
| POST | `/api/auth/signup/google` | `{ clinicName, googleIdToken, acceptedBaa }` | same |
| POST | `/api/auth/sso/google` | `{ googleIdToken }` | `{ accessToken, user }` or 404 |
| POST | `/api/auth/forgot-password` | `{ email }` | `{ ok: true }` (always — no leak) |
| POST | `/api/auth/reset-password` | `{ token, password }` | `{ accessToken, user }` |
| POST | `/api/auth/accept-invite` | `{ token, password }` or `{ token, googleIdToken }` | `{ accessToken, user, tenant }` |
| GET | `/api/auth/verify-email?token=...` | (query) | redirects to `/web` on success, `/login?verify=expired` on failure |

### `apps/api/src/routes/team.ts` — upgrade existing

| Method | Path | Body change | Returns change |
|---|---|---|---|
| POST | `/api/team/invite` | Now accepts `{ invites: [...] }` array (1–25) | `{ created: [], skipped: [], emailsSent: number }` |
| GET | `/api/team/invites` | (new — list pending invites) | `{ invites: [...] }` |
| DELETE | `/api/team/invites/:id` | (new — cancel pending invite) | `{ ok: true }` |
| POST | `/api/team/invites/:id/resend` | (new — re-fire the email) | `{ ok: true, sentAt }` |

### `apps/api/src/routes/tenant.ts` — onboarding completion

| Method | Path | Body | |
|---|---|---|---|
| POST | `/api/tenant/onboarding/complete` | `{}` | Sets `onboarding_completed_at = NOW()` |

---

## 11. UI changes — 5 pages, each its own URL, here's why

### Why 5 pages (not 3, not 2)

Earlier I argued for collapsing reset-into-forgot and accept-invite-into-signup via mode-switching query params. That's wrong for a clinical product. Each of these flows has a **distinct emotional context**, **distinct landing source**, and **distinct success criterion**. Conflating them produces forms that try to be three things and end up being none.

| Page | Lands from | Emotional state | Success = |
|---|---|---|---|
| `/signup` | Marketing site CTA, "Create account" link, demo request follow-up | "I'm evaluating." High intent, low patience. | Clinic + Owner created → enters wizard |
| `/onboard/*` | Post-signup (auto), "Resume setup" email reminder, dashboard banner | "I just bought this. Show me it works." | Wizard complete → first visit started |
| `/forgot-password` | "Forgot password?" link on `/login` | "I'm locked out and annoyed." | Reset link sent → can return to inbox |
| `/reset-password?token=…` | Click-through from `forgot.html` email | "I came back. Let me in fast." | New password set → signed in |
| `/accept-invite?token=…` | Click-through from `invite.html` email | "Someone invited me. Who? Why?" | Joined the inviter's tenant |

These five states need different headlines, different visual weight, different next-actions. A mode-switched single page can't honor "I came back from email to fix my password" vs "I'm starting fresh."

### File map

| Route | File | Surface area |
|---|---|---|
| `/signup` | `src/pages/web/SignupPage.tsx` | Full-screen, conversion-shaped |
| `/onboard/welcome` | `src/pages/web/OnboardWelcomePage.tsx` | Centered hero, big "Get started" |
| `/onboard/team` | `src/pages/web/OnboardTeamPage.tsx` | Bulk-invite table, paste-a-list affordance |
| `/onboard/preferences` | `src/pages/web/OnboardPreferencesPage.tsx` | 3 fields, smart defaults |
| `/onboard/done` | `src/pages/web/OnboardDonePage.tsx` | Celebration + hand-off to first visit |
| `/forgot-password` | `src/pages/web/ForgotPasswordPage.tsx` | Minimal: email + send |
| `/reset-password?token=…` | `src/pages/web/ResetPasswordPage.tsx` | Minimal: new password |
| `/accept-invite?token=…` | `src/pages/web/AcceptInvitePage.tsx` | Branded with inviter's clinic |

Wizard sub-routes share a thin parent layout (`OnboardShell`) for the progress indicator + nav guards. State persists in the DB (`tenants.onboarding_step`) so a tab close + return to `/onboard` resumes at the right step.

### Updated pages

| Route | Change |
|---|---|
| `/login` (`src/pages/mobile/LoginPage.tsx`) | Add "Continue with Google" button. Add "Don't have an account? **Start a free trial** →" footer link. Wire "Forgot password" link to `/forgot-password`. |
| `/web/team` (`src/pages/web/TeamPage.tsx`) | Upgrade invite sheet to bulk (add rows + paste-a-list). New "Pending invites (N)" subsection above active members with resend / cancel actions. |
| `/web` (Dashboard) | Show a dismissible "Resume setup — 2 of 4 steps done" banner until `tenants.onboarding_completed_at` is set. Click → `/onboard/team` or whichever step is next. |

### New shared frontend lib

| File | Purpose |
|---|---|
| `src/lib/google-oauth.ts` | Loads Google Identity Services JS lib, exposes `signInWithGoogle()` returning ID token + email. Single source of truth so the same call works from `/login`, `/signup`, and `/accept-invite`. |

### Build-time env var

```
VITE_GOOGLE_OAUTH_CLIENT_ID=<from-google-cloud-console>
```
- When unset: Google buttons hidden everywhere (graceful degrade)
- When set: rendered on Login + Signup + Accept-invite

---

## 11.5 What "good design" looks like per screen

Specs deep enough that a developer can build them without asking design follow-up questions.

### Global rules (apply to every auth screen)

- **One brand mark** (the navy "F" logo at top-left, monogram only, 32px). Never wordmark + monogram together on the same screen.
- **Single primary CTA per screen** — never two equally-weighted buttons. Secondary actions are text links or `.btn-ghost`.
- **Form-field stack vertical, full-width on mobile, max-width 380px on desktop** — clinical users on phones in poorly-lit exam rooms benefit from no horizontal scanning.
- **Inline validation only on blur** — never block submission with "live" red text while the user is still typing.
- **Loading state for primary CTA** — never a global spinner; the button itself shows "Signing in…" with a small inline spinner. The form stays visible so users can fix typos without losing their place.
- **44pt minimum tap target** (iOS HIG) on every button + link.
- **Audit-log footer micro-copy** on every authentication-related screen — clinicians trust software more when they see "this is logged." 11px, mono, fg-3.
- **Tone**: clinical-calm. No exclamation marks. No "Awesome!" No emoji. "Welcome back." not "Hey there!"
- **Hero copy uses serif `--font-serif`** for warmth; body copy uses `--font-sans`; numbers + IDs + monospace; technical strings (BCP-47 codes, etc) mono.

### Screen 1 — `/signup` (conversion-optimized)

**Headline** (`--font-serif`, 32px): *Start a free trial.*
**Subhead** (14px, fg-3): *14 days · no credit card · cancel anytime.*

**Visual structure (mobile-first, single column)**:

```
                  F  Fanoni Scribe
                  
              Start a free trial.
   14 days · no credit card · cancel anytime.

  ┌─────────────────────────────────────────┐
  │   G  Continue with Google                │  ← when VITE_GOOGLE_OAUTH_CLIENT_ID set
  └─────────────────────────────────────────┘

  ──────────── or use email ────────────

  Clinic name *
  ┌─────────────────────────────────────────┐
  │ MercyHealth Clinic                       │
  └─────────────────────────────────────────┘

  Your name *
  ┌─────────────────────────────────────────┐
  │ Dr. Jane Smith                           │
  └─────────────────────────────────────────┘

  Work email *
  ┌─────────────────────────────────────────┐
  │ jane@mercyhealth.com                     │
  └─────────────────────────────────────────┘

  Password *                          [show]
  ┌─────────────────────────────────────────┐
  │ ••••••••••••                            │
  └─────────────────────────────────────────┘
  Min 12 chars · mix of letter case + digit

  ☐ I agree to the BAA and Privacy Policy

  ┌─────────────────────────────────────────┐
  │           Create my clinic               │  ← .btn-primary .btn-lg
  └─────────────────────────────────────────┘

   Already have an account? Sign in →

   🔒  Setup writes to your organization's
       audit log.
```

**Key design choices**:
- **Google button above email** — most clinicians sign in with Google Workspace; surface the path of least resistance first
- **Password "show" toggle** in the field — not a separate "confirm password" field (NIST guidance: confirm fields cause more lockouts than they prevent)
- **BAA checkbox unchecked by default** — required for legal compliance, can't be pre-checked. Disable submit until checked.
- **"Create my clinic"** copy, not "Sign up" — clarifies what the action does (creates a tenant)
- **No social proof on screen** (no "10,000 clinicians use this" etc) — clinical sales doesn't trust that

**Microcopy for failure states**:
- Email already exists: *"That email is already on Fanoni Scribe.* **Sign in instead →**"
- Password too short: *"Needs 12+ characters with at least one number"* — inline below field, only after blur
- BAA not accepted: button stays disabled, no separate error message
- Network error: red banner above the button: *"Couldn't reach our server. Check your connection and try again."*

**Success transition**: button label changes to "Creating your clinic…" → soft 600ms fade → routes to `/onboard/welcome`. NO redirect loading spinner.

**Mobile**: pulls below the fold cleanly. Sticky CTA at bottom with safe-area-inset padding once the user scrolls past the form.

---

### Screen 2 — `/onboard/welcome` (10 seconds, set expectations)

**Goal**: tell them what's coming, get them to click.

```
              ✓  Welcome to Fanoni Scribe.

         Let's get MercyHealth Clinic set up.
              This takes about 4 minutes.

  ●─────○─────○─────○
  Welcome  Team  Settings  Done

                          ┌────────────────┐
                          │  Get started → │
                          └────────────────┘

      Skip for now and explore the dashboard
```

**Design choices**:
- **Progress dots at top** — give a sense of "this isn't endless"
- **"4 minutes" estimate** — credible time anchor
- **"Skip" is a small text link, not a button** — discourages but doesn't punish
- **Visited state for progress dots** — solid filled circle, current step is the brand-900 outlined ring

---

### Screen 3 — `/onboard/team` (the "10 doctors" screen)

**Goal**: a clinic admin with 10 clinicians should bulk-invite all of them in <90 seconds.

```
  ○─────●─────○─────○
  Welcome  Team  Settings  Done

         Invite your team.

  They'll get a welcome email with a link
  to set their password and join MercyHealth.

  ┌──────────────────────────────────────────────────────────┐
  │ Email                     Name             Role           │
  │ ┌──────────────────────┐ ┌──────────────┐ ┌────────────┐ │
  │ │ dr.smith@mercy.com   │ │ Dr. Smith    │ │ Provider ▾ │ │
  │ └──────────────────────┘ └──────────────┘ └────────────┘ │
  │ ┌──────────────────────┐ ┌──────────────┐ ┌────────────┐ │
  │ │ dr.jones@mercy.com   │ │ Dr. Jones    │ │ Admin ▾    │ │
  │ └──────────────────────┘ └──────────────┘ └────────────┘ │
  │ ┌──────────────────────┐ ┌──────────────┐ ┌────────────┐ │
  │ │                      │ │              │ │ Provider ▾ │ │
  │ └──────────────────────┘ └──────────────┘ └────────────┘ │
  │                                                            │
  │ + Add another row                                          │
  │                                                            │
  │ ╔════════════════════════════════════════════════════╗    │
  │ ║ Or paste a list — one per line:                    ║    │
  │ ║ dr.lee@mercy.com, Dr. Lee, Provider                ║    │
  │ ║ dr.kim@mercy.com, Dr. Kim, Admin                   ║    │
  │ ║ ...                                                 ║    │
  │ ╚════════════════════════════════════════════════════╝    │
  └──────────────────────────────────────────────────────────┘

   2 invites queued · 23 of 25 seats remaining

   [   Skip for now   ]            [ Send 2 invites → ]
   
   🔒 WRITES TO AUDIT LOG
```

**Design choices**:
- **Three input columns wide enough to read** — email is 280px (most US emails fit), name 160px, role select 120px
- **Auto-add empty row** when the user starts typing in the last visible row (so they never have to click "+ Add another row" mid-flow)
- **Paste-a-list takes priority** — for the "I have a spreadsheet of 30 doctors" admin. Detects `email, name, role` CSV-ish format + populates the table rows on paste. Shows toast: *"Added 8 rows from clipboard"*.
- **Live count of "X invites queued"** updates as they type
- **Seat-cap badge** ("23 of 25 remaining") soft-warns when approaching limit — prevents the disappointing "you hit your limit" error at submit
- **Empty rows ignored on submit** (no validation noise for half-filled trailing rows)
- **Two CTAs at the bottom** — "Skip for now" (ghost, left) and "Send N invites →" (primary, right). When 0 queued, primary is disabled with helper text *"Add at least one team member or skip"*.

**Microcopy for failure states**:
- Invalid email format: inline red underline + tooltip *"Doesn't look like an email"*
- Duplicate emails in the list: highlight both rows with *"Already in the list"*
- Email already a user in the tenant: row goes amber with *"Already on the team"* — auto-removed from submit batch
- Some succeed / some fail: success toast *"7 sent · 1 skipped — already on the team"* + table re-renders with skipped rows visible

**Submit transition**: primary CTA shows "Sending invites…" → success toast → auto-advance to `/onboard/preferences` after 1.5s

---

### Screen 4 — `/onboard/preferences` (3 fields, smart defaults)

**Goal**: get them through this in 30 seconds. Pre-pick the most-common option for each.

```
  ○─────○─────●─────○
  Welcome  Team  Settings  Done

         A few clinic preferences.

  These shape how Scribe handles every visit
  at MercyHealth. You can change them later.

  Documentation language
  [ English ▾ ]
  How your SOAP notes are written. Transcripts
  always stay in the spoken language.

  Audio retention
  [ 30 days (default) ▾ ]
  How long the original recording is kept
  before automatic deletion. Quoted in the
  patient consent screen.

  Patient consent template
  [ Use built-in default ▾ ]
  • Use built-in default
  • Customize now
  • I'll do this later from Settings

   [   Skip for now   ]            [ Save & continue ]
```

**Design choices**:
- **Each setting has a one-sentence "what this does"** caption — not jargon, plain English
- **"Use built-in default" is selected by default** for consent template — clinic admins shouldn't be forced to write legal copy on day 1
- **Customize now opens an inline editor** (the same `<textarea>` from Settings → Consent) rather than navigating away
- **"Skip for now"** sets all defaults + advances, doesn't punish
- **Both buttons same width** — even visual weight signals "either choice is fine"

---

### Screen 5 — `/onboard/done` (celebrate, then hand off)

**Goal**: feel-good moment + clearly point to next action.

```
  ○─────○─────○─────●
  Welcome  Team  Settings  Done

              ✓  You're ready to record.

         ✓  Clinic created
         ✓  2 team members invited
         ✓  Preferences saved

         Next: record your first visit.

  ┌─────────────────────────────────────────┐
  │      Start your first visit →           │  ← .btn-primary .btn-lg
  └─────────────────────────────────────────┘

         Or explore the dashboard.
         
         Need help? hello@fanoni.ai
```

**Design choices**:
- **Three check marks** mirror the wizard steps — sense of completion
- **"Start your first visit" is the only primary CTA** → routes to `/web/patients` (where they create their first patient, then briefing → record)
- **Skipped steps still show a check** with parenthetical *"(skipped)"* in fg-3 — honest but not nagging
- **Support email** at the bottom — first-day onboarders are the most likely to email support

---

### Screen 6 — `/login` (the only screen seen by recurring users)

Already specced in section 5. Two design additions:

- **SSO buttons stack ABOVE the email form** — not below. Path-of-least-resistance first.
- **"Continue with Fanoni EHR" and "Continue with Google" sit side-by-side on tablet+, stack on mobile** — same visual weight, clinic chooses
- **Tiny "● DETECTED ON THIS NETWORK" badge** under whichever SSO is recommended (based on `VITE_EHR_LOGIN_URL` being set per tenant)

---

### Screen 7 — `/forgot-password`

**Goal**: minimum friction. They've already had a bad moment.

```
        ← Back to sign in

        Forgot your password?

  No problem. Enter the email you signed up
  with and we'll send a reset link.

  Work email
  ┌─────────────────────────────────────────┐
  │                                          │
  └─────────────────────────────────────────┘

  ┌─────────────────────────────────────────┐
  │          Send reset link                 │
  └─────────────────────────────────────────┘
```

**Design choices**:
- **Empathetic micro-copy** — "No problem." not "Enter your email below."
- **Pre-fill the email field** if the user came from `/login` with an email already typed
- **NO "did you mean X?"** suggestions — they're guessing, you're guessing, it's a mess

**Success state (after click)** — same screen with form replaced:

```
        ✓  Check your inbox.

  If jane@mercyhealth.com is on Fanoni Scribe,
  we sent a reset link. It expires in 30 minutes.

  Didn't get it?
  • Check spam — sender is noreply@scribe.fanoni.ai
  • Wait 60 seconds and try again
  
                          ← Back to sign in
```

**Key**: the *"if X is on Fanoni Scribe"* phrasing avoids tenant enumeration ("we sent" would confirm the email exists).

---

### Screen 8 — `/reset-password?token=…`

**Goal**: get them signed in in 10 seconds. Token already validated; this is purely about the new password.

```
        ✓  Reset link valid.

        Set a new password.

  New password                        [show]
  ┌─────────────────────────────────────────┐
  │                                          │
  └─────────────────────────────────────────┘
  Min 12 chars · mix of letter case + digit
  
  Strength: ●●●○○  Weak — add a number

  ┌─────────────────────────────────────────┐
  │          Update password                 │
  └─────────────────────────────────────────┘
```

**Design choices**:
- **Live password strength meter** — colored dots + one-line advice ("Weak — add a number") — encouraging without blocking
- **NO confirm-password field** — NIST guidance + the "show" toggle lets users verify
- **Update password** copy, not "Reset" — they're SETTING a new one, not resetting
- **On success**: auto-sign-in + route to `/web` + toast *"Password updated"*
- **On expired/invalid token**: friendly empty state with "Send me a new link →" → back to `/forgot-password`

---

### Screen 9 — `/accept-invite?token=…`

**Goal**: contextualize the invitation, make accepting fast.

```
              F  Fanoni Scribe

   You're invited to join MercyHealth Clinic
                as a Provider.

   Dr. Smith (jane@mercyhealth.com) invited you.

  ┌─────────────────────────────────────────┐
  │   G  Continue with Google                │
  └─────────────────────────────────────────┘
  
  ────────── or set a password ──────────

  Email                                
  jane.invitee@mercyhealth.com  (locked)

  Password                            [show]
  ┌─────────────────────────────────────────┐
  │                                          │
  └─────────────────────────────────────────┘
  Min 12 chars · mix of letter case + digit

  ┌─────────────────────────────────────────┐
  │       Accept invitation                  │
  └─────────────────────────────────────────┘
```

**Design choices**:
- **Inviter's name + email visible** — context for the recipient. Sender accountability.
- **Email field is locked** (read-only display) — they were invited at this email; can't change it during accept
- **Role chip displayed** — they know what permissions they're getting before accepting
- **Google button preselected if their email looks like a Google Workspace** (has `@mercyhealth.com` and the inviter also uses Google — heuristic, not perfect)

**Failure states**:
- Token expired: *"This invite expired on May 30. Ask Dr. Smith to resend it."* + "Open Settings → Team" button if signed in elsewhere
- Token already used: *"This invitation was already accepted. Sign in instead →"*
- Email mismatch (Google auth with different email): *"The Google account you signed in with (jane.smith@gmail.com) doesn't match the invited email (jane.invitee@mercyhealth.com). Use the matching account or sign in with a password."*

---

### Page-load + transition motion

| | Duration | Use |
|---|---|---|
| Cross-page fade | 200ms ease-out | Routing between auth pages |
| Wizard step advance | 360ms cubic-bezier slide-left | `/onboard/welcome` → `/onboard/team` etc — direction implies progress |
| Wizard step back | 360ms slide-right | Back button feels different from forward |
| Form-field focus | 120ms border + ring | Standard focus state |
| Button press | 0ms (no transform) | Don't animate critical actions — adds perceived latency |
| Toast appear | 200ms slide + fade from top | Success / "Resume setup" reminder |
| Modal appear | 200ms scale 0.96 → 1.0 + fade | Invite sheet, confirmation modals |

All durations + easing pulled from `tokens.css` — never one-off.

---

## 12. Security model

### Threat → mitigation

| Threat | Mitigation |
|---|---|
| Password brute-force at `/login` | Existing 10/min IP rate limit + bcrypt 12 cost factor |
| Signup spam (mint many tenants) | 10/hr IP rate limit + email verification required to sign any note (verified accounts only) |
| Password reset token guessing | Hashed in DB, single-use, 30-min expiry, 5/hr per token rate limit |
| Tenant existence enumeration via forgot-password | Always return 200 regardless of whether email exists |
| Google token spoofing | Validated against Google's JWKS via `google-auth-library` + `email_verified` claim required |
| Invite token reuse | Single-use (mark `accepted_at`), 7-day expiry, hashed in DB |
| Email harvesting via team-invite endpoint | Only Owner/Admin can call — already protected by `requireRole` |
| Role escalation via invite | Admin can invite Provider/Reviewer; only Owner can invite Owner (existing check from PR #5) |
| Privilege escalation via signup | New signups are always Owner of THEIR tenant only — not the inviter's tenant. Tenant isolation by RLS prevents reading other tenants. |
| Bounce/complaint signals | SES webhook → `email_sends` table updated → if 2+ bounces for the same email, add to suppression list and refuse future sends |

### Email-content hardening

- Never include passwords or PHI in emails — only one-time tokenized links
- Token lives in URL — short expiry (30 min reset, 7 day invite)
- DKIM + SPF + DMARC to prevent spoofing of `noreply@scribe.fanoni.ai`
- Templates render with NO user-supplied HTML — all interpolation is escaped strings only

### Audit-log events added

All emit through existing `writeAudit()`:
- `auth.signup` — tenant + Owner created
- `auth.email-verified` — verify-email link clicked
- `auth.password-reset-requested`
- `auth.password-reset-completed`
- `team.invite-sent` (already exists as `team.invited` from PR #5 — alias)
- `team.invite-accepted`
- `team.invite-cancelled`
- `tenant.onboarding-completed`

---

## 13. Build order (3 PRs, ~5 days)

### PR 1 — Auth backend + Signup screen (2 days)
- Migration 014 (users + tenants columns, password_resets, team_invites, email_sends)
- Email service skeleton (AWS SES adapter; `EMAIL_ENABLED=false` returns mocked link)
- Routes: signup, signup/google, forgot-password, reset-password, accept-invite, verify-email
- Frontend: SignupPage, ForgotPasswordPage, ResetPasswordPage, AcceptInvitePage
- Update LoginPage with "Continue with Google" + "Forgot password" + "Create a clinic"
- TESTS: unit + Playwright for signup happy path, forgot-password reset round-trip, invite acceptance

### PR 2 — Onboarding wizard + team-invite upgrade (1.5 days)
- New OnboardPage (4 steps)
- TeamPage bulk-invite UI
- API: array-shaped POST /team/invite, GET /team/invites, DELETE + resend
- Dashboard "Resume setup" banner when `onboarding_completed_at IS NULL`
- TESTS: Playwright for full signup → onboard → first visit flow

### PR 3 — Email integration (1.5 days)
- AWS SES IAM setup (deploy script `15-aws-ses.sh` — creates IAM user, verifies sending domain, sets up bounce SNS topic)
- DKIM + SPF + DMARC DNS records (script prints what to add at GoDaddy)
- All 5 email templates (HTML + text)
- Bounce + complaint webhook handler at `/api/internal/ses-webhook`
- Suppression list enforcement
- Flip `EMAIL_ENABLED=true` in production after BAA-eligible AWS account is set up

---

## 14. What this unlocks (per `DEEP_REVIEW_AND_DEPLOYMENT.md` section 9)

| P0 blocker | Status after this work |
|---|---|
| **#3 SMTP integration** | ✅ Resolved by PR 3 above |
| **#1 Self-serve clinic signup** | ✅ Resolved by PR 1 above |

Plus a clean foundation for:
- Stripe billing (just adds a step between Step 3 "Settings" and Step 4 "Done")
- Patient CSV import (will live alongside Team invite as `/onboard/patients` step)

---

## 15. Decisions you still need to make

| # | Decision | Default if you don't pick |
|---|---|---|
| 1 | Trial length | 14 days (per industry norm) |
| 2 | Minimum password length | 12 chars (NIST 800-63B; bcrypt 12 cost) |
| 3 | Email verification grace period | 7 days — login works, but can't sign notes after 7d unverified |
| 4 | Email "from" domain | `noreply@scribe.fanoni.ai` — needs DKIM + SPF on subdomain (not @fanoni.ai) |
| 5 | Per-clinic seat limit during trial | 25 (matches existing TeamPage `${counts.total} / 25` UI) |
| 6 | "Continue with Google" workspace restriction | OPEN to any Google account; clinic admins can later restrict by domain via Settings |
| 7 | Bulk-invite max | 25 per call (avoids accidentally inviting 500 people at once) |
| 8 | Audit log retention for invite tokens | Keep `team_invites` rows forever (tombstone on accept); auto-delete unaccepted after 30 days |

If you have a different number for any of these, ship me the value before PR 1 starts.

---

## 16. What this doc does NOT cover

- **Billing / Stripe** — separate doc next time you want to charge
- **SSO with Microsoft / Apple / OneLogin / Okta SAML** — same code shape as Google; ship after Google works
- **Phone-number-based auth** — out of scope; clinicians are email-native
- **2FA / MFA** — separate compliance push; add as `users.totp_secret` later
- **Right-to-be-forgotten** — Tier 3.7 in PRODUCTION_PLAN, separate flow
- **Tenant deletion / merge** — admin tooling, not user-facing

---

## 17. Email design specs

Emails ARE the product surface for half these flows. The user sees the email FIRST, then your screens. If the email looks like spam, your beautiful screens never load.

### Global email rules

- **600px max-width** centered container, white background, brand-navy 32px logo at top-left, footer with tenant name + tenant address (pulled from `tenants.address`) + unsubscribe / support links
- **HTML + plain-text variants for every send** — accessibility + spam-filter score
- **NO images other than the brand logo + footer divider** — many clinical mail servers block images by default; rely on type + spacing for visual hierarchy
- **System font stack** (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`) — no web fonts (most clients block them)
- **Sender**: `Fanoni Scribe <noreply@scribe.fanoni.ai>`; **Reply-To**: `support@fanoni.ai` so replies actually reach a human
- **Subject lines = 50 chars max**, **preview text = 90 chars max** — both render in iOS Mail + Gmail without truncation
- **Body opens with the recipient's first name**, never "Hi there" — feels generic
- **Single primary button per email**, navy fill, white text, 16px padding, 8px radius
- **Footer**: 12px fg-3 — clinic name, clinic address, "You received this because…", support link, unsubscribe (for non-transactional only)
- **NO PHI ever** — emails contain tokens + names + clinic-display-name only; no patient data, never note content

### Template 1 — Welcome / verify email

**Send**: immediately after `/api/auth/signup` succeeds
**Subject**: `Verify your Fanoni Scribe account`
**Preview text**: `Click to verify jane@mercyhealth.com and finish setting up MercyHealth Clinic.`

**Body** (HTML version, simplified):
```
        F  FANONI SCRIBE

   Welcome to Fanoni Scribe, Dr. Smith.

  You created MercyHealth Clinic on Fanoni
  Scribe today. To complete setup, verify
  this email address.

  ┌─────────────────────────────┐
  │     Verify my email          │
  └─────────────────────────────┘

  Or paste this link into your browser:
  https://scribe.fanoni.ai/verify?token=…

  This link expires in 7 days. After that,
  you can request a new one from your
  account settings.

  ─────────────────────────────────────────

  MercyHealth Clinic · 123 Main St,
  San Francisco, CA 94105

  Questions? Reply to this email — we're here.
```

**Plain-text version**: same content, no buttons, link as plain URL.

### Template 2 — Forgot password

**Send**: response to `/api/auth/forgot-password`
**Subject**: `Reset your Fanoni Scribe password`
**Preview text**: `Click to set a new password. Expires in 30 minutes.`

**Body**:
```
        F  FANONI SCRIBE

   Reset your password, Dr. Smith.

  Someone requested a password reset for
  your Fanoni Scribe account at MercyHealth
  Clinic.

  ┌─────────────────────────────┐
  │     Set a new password       │
  └─────────────────────────────┘

  Or paste this link:
  https://scribe.fanoni.ai/reset-password?token=…

  This link expires in 30 MINUTES. If you
  didn't request a reset, ignore this email
  — your password is unchanged.

  ─────────────────────────────────────────

  Sent at 2026-05-30 14:32 UTC from IP 192.168.1.1
  
  If you didn't request this, contact your
  admin immediately. Reply to this email.
```

**Design note**: include sent-at + IP — security context that builds trust without leaking PHI.

### Template 3 — Team invite

**Send**: when Owner/Admin uses Team → Invite
**Subject**: `Dr. Smith invited you to MercyHealth Clinic`
**Preview text**: `Join MercyHealth on Fanoni Scribe — click to set your password.`

**Body**:
```
        F  FANONI SCRIBE

   You're invited to MercyHealth Clinic.

  Dr. Jane Smith (jane@mercyhealth.com)
  invited you to join MercyHealth Clinic on
  Fanoni Scribe as a Provider.

  Fanoni Scribe is the ambient AI scribe
  MercyHealth uses to draft visit notes.
  Your account will let you record visits,
  sign notes, and see your patients' charts.

  ┌─────────────────────────────┐
  │     Accept invitation        │
  └─────────────────────────────┘

  Or paste this link:
  https://scribe.fanoni.ai/accept-invite?token=…

  This invitation expires in 7 days. If
  Dr. Smith didn't actually invite you, you
  can ignore this email.

  ─────────────────────────────────────────

  MercyHealth Clinic · 123 Main St,
  San Francisco, CA 94105

  Want to learn more first? Reply with
  questions or visit fanoni.ai/scribe
```

**Design choices**:
- **Inviter's name + email upfront** — recipient should know who's vouching for them
- **2-sentence "what is Fanoni Scribe"** — most invitees have never heard of you
- **Role mentioned** — they know what they're signing up for before clicking
- **Soft escape hatch** — "if not actually you, ignore" reduces support tickets

### Template 4 — Password changed

**Send**: after `/api/auth/reset-password` succeeds OR after a manual password change in Settings
**Subject**: `Your Fanoni Scribe password was changed`
**Preview text**: `If this wasn't you, take action — your account may be compromised.`

**Body**:
```
        F  FANONI SCRIBE

   Your password was changed.

  The password for your Fanoni Scribe account
  at MercyHealth Clinic was updated on:

  May 30, 2026 at 2:32 PM Pacific
  from IP 192.168.1.1 (San Francisco, CA)

  If this WAS you, no action needed.

  If this WASN'T you:
  ┌─────────────────────────────┐
  │     Lock my account          │
  └─────────────────────────────┘

  Or contact your admin immediately at
  hello@fanoni.ai. We'll help.

  ─────────────────────────────────────────

  This email is sent to every password change
  for your safety. It can't be disabled.
```

**Design choices**:
- **"Lock my account" CTA** — leads to a confirmation screen that signs them out everywhere + opens a support ticket. NOT just a help-page link.
- **Footer notes "can't be disabled"** — preempts the "stop emailing me" complaint

### Template 5 — Account deactivated

**Send**: when Owner/Admin deactivates a user
**Subject**: `Your Fanoni Scribe access was removed`
**Preview text**: `Your account at MercyHealth Clinic was deactivated by an admin.`

**Body**:
```
        F  FANONI SCRIBE

   Your access was removed.

  An administrator at MercyHealth Clinic
  deactivated your Fanoni Scribe account
  today.

  Your account is preserved (your past notes
  remain in the audit log for compliance),
  but you can no longer sign in.

  If this was unexpected:
  Contact MercyHealth Clinic directly.

  Questions about Fanoni Scribe itself?
  Reply to this email and we'll help.

  ─────────────────────────────────────────

  MercyHealth Clinic · Owner: jane@mercyhealth.com
```

**Design choices**:
- **No CTA** — there's nothing for them to do in-app
- **Owner email visible** — gives them a direct contact
- **Clarifies that audit data is retained** — heads off "delete all my data" requests they can't actually make (separate Tier 3.7 right-to-be-forgotten flow)

### What does NOT get an email

- New visit recorded
- Note signed
- Patient added
- Audit log changes
- Routine activity

Clinicians get FAR too much email already. Auth + onboarding emails only — never product activity.

---

## 18. Accessibility + mobile + microinteractions

### Accessibility (every screen, no exceptions)

- **Every interactive element has an accessible name** — `<label htmlFor>`, `aria-label`, or visible text. Icon-only buttons get `aria-label`.
- **Form fields use `<label>` not placeholder-as-label** — placeholders disappear when typing, leaving screen-reader users without context
- **Errors associated with the field** via `aria-describedby` + `aria-invalid="true"` — screen readers announce the error when focus enters
- **Keyboard-first**: every action reachable via Tab + Enter; visible focus ring (`--ring`) on `:focus-visible`
- **Form submit on Enter** — every form, single primary action
- **Skip-to-main-content link** on every auth page (sidebar is absent, but `<main>` should still be the first stop)
- **Live region** for inline status (`role="status"` for non-critical, `role="alert"` for errors that need immediate attention)
- **Color-blind safe** — confidence meters, status chips never rely on color alone (use icons + text)
- **Contrast 4.5:1 minimum** for body text, 3:1 for chips/badges — verify in axe DevTools before merge
- **Reduced motion** — wrap wizard slide transitions in `@media (prefers-reduced-motion: no-preference)` so users with vestibular disorders aren't pushed around

### Mobile (every screen built mobile-first)

- **Single column at every viewport** for auth pages — no responsive shenanigans
- **Inputs are 16px** to avoid iOS auto-zoom-on-focus
- **`autocomplete` attributes correctly set** — `email`, `current-password`, `new-password`, `given-name`, `family-name`, `organization`
- **`inputmode="email"`** on email fields → numeric/email keyboard on mobile
- **Sticky CTA at bottom** with `padding-bottom: env(safe-area-inset-bottom)` once user scrolls past the form
- **Tap targets 44pt min** (iOS HIG)
- **No hover states required** — every action must be tap-reachable
- **Native HTML date pickers** for any date fields (e.g. DOB on Patient edit) — don't rebuild the wheel
- **PWA install prompt on Login** for return users after 3 sign-ins (banner: "Add to home screen — record a visit in two taps")

### Microinteractions (the difference between "works" and "good")

| Interaction | Detail |
|---|---|
| **Form submit** | Button label changes to verb-ing ("Creating your clinic…"), shows a small inline 12px spinner, ALL other form controls stay enabled (so a user can still fix a typo and retry) |
| **Field validation pass** | Subtle 200ms green check appears in the field's right side on blur — celebration without celebration overload |
| **Password strength meter** | Fills smoothly (200ms) as characters are added; color shifts red→amber→green via CSS color-mix |
| **"Copied" feedback** | When the user clicks "Copy email + password" on the invite modal, button text flips to "✓ Copied" for 1.8s then back |
| **Toast appear** | 200ms slide-in from top + fade; persists 4s for success, 8s for errors, 0 (sticky) for actions-required |
| **Wizard step advance** | 360ms slide-left between steps; progress dot fills with brand-900 |
| **Wizard back navigation** | 360ms slide-right; progress dot un-fills (returns to outline) |
| **Loading skeleton** | Pulsing gray boxes that match the actual content layout — NOT a generic spinner — for dashboard/team list while data loads |
| **Inline edit save** | Field background fades from blue-50 (dirty) back to surface (clean) over 360ms after successful save |
| **Email send confirmation** | After Forgot Password / Invite send, the form is replaced inline (NOT a modal, NOT a redirect) by the "Check your inbox" state — feels instant, no page flicker |

### Sound (none)

No notification chimes, no submit chirps. Clinical settings are noise-sensitive. The only audio in the entire product is the recording-active beep on RecordingPage.

---

## 19. Open design decisions for tomorrow

These came up while writing this doc — picking them up Monday:

1. **Logo lockup on auth pages** — monogram-only or monogram + "Fanoni Scribe" wordmark? Recommendation: monogram-only for auth flows (cleaner), wordmark in marketing site + dashboard
2. **Brand color for primary CTA on auth pages** — `--brand-900` (current) or `--blue-600`? Brand-900 is more clinical; blue-600 has higher click conversion in A/B tests across SaaS broadly. Recommendation: brand-900 stays — clinical-calm beats clickbait
3. **Empty states for /onboard/team** — when an Owner skips the step entirely, what does the dashboard show? Recommendation: a friendly "You're the only one here — invite your team →" card on the dashboard with the same bulk-invite modal

These are nice-to-have polish, not blockers for PR 1.

---

**Read this doc end-to-end before opening any of the 3 PRs.**
