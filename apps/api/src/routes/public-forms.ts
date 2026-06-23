/* /api/p/forms — UNAUTHENTICATED patient-facing form access (#155).
 *
 * What's different from /api/forms:
 *   * No requireAuth middleware — these routes are mounted BEFORE the
 *     authed router so they bypass the auth chain entirely.
 *   * Inputs accept a `token` (in query for GET, in body for POST);
 *     never a cookie or Authorization header.
 *   * The token lookup is done with the adminPool (BYPASSRLS) because
 *     we don't know the tenant until we resolve the token. Once we
 *     have the tenant_id, every subsequent DB call goes through
 *     withTenant() so RLS re-engages for the rest of the request.
 *   * Rate-limited tighter than the global /api limit — token guesses
 *     are an attack class we want to throttle aggressively.
 *
 * The shape of the public response is INTENTIONALLY THIN: form name,
 * field definitions, the patient's current responses if multi-use. We
 * never expose any tenant identifiers, clinician names, or other
 * patients' data through this surface.
 */
import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { adminPool, withTenant } from '../db.js';
import { HttpError } from '../middleware/error.js';
import { writeAudit } from '../audit.js';
import { makeRateLimitStore } from '../lib/rate-limit-store.js';
import {
  hashShareToken, looksLikeShareToken, checkShareLink,
  type ShareLinkRow,
} from '../lib/share-tokens.js';

export const publicFormsRouter = Router();

/* 30 attempts / minute / IP. A real patient hits this twice (GET then POST);
 * a token-guessing attacker is locked out fast.
 *
 * Backed by Redis in prod so the limit is per-IP-globally, not per-pod —
 * with Cloud Run's max 10 api instances, an in-memory store would let an
 * attacker burst across pods for an effective 300/min. See
 * apps/api/src/lib/rate-limit-store.ts.
 *
 * We deliberately key by IP only — no token, no user identifier — so
 * legitimate patients sharing a corporate egress IP can't lock each
 * other out via single-use semantics. */
const publicLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  store: makeRateLimitStore('public-forms'),
});
publicFormsRouter.use(publicLimiter);

interface PublicFieldOut {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

interface PublicFormOut {
  /* No tenant id, no clinic name. The patient only needs to know
   * what to fill in. */
  name: string;
  description: string | null;
  fields: PublicFieldOut[];
  expiresAt: string;
  singleUse: boolean;
  alreadySubmitted: boolean;
}

/* Internal helper: resolve a token to the share-link + form rows.
 * Returns null when the token is malformed OR the row doesn't exist —
 * both indistinguishable to the caller. */
async function resolveToken(rawToken: unknown) {
  if (!looksLikeShareToken(rawToken)) return null;
  const hash = hashShareToken(rawToken);
  const { rows } = await adminPool.query<ShareLinkRow & {
    form_name: string; form_description: string | null;
    form_fields: PublicFieldOut[]; form_status: string;
    form_archived_at: string | null;
  }>(
    `SELECT l.id, l.tenant_id, l.form_id, l.patient_id,
            l.expires_at, l.single_use, l.used_count, l.revoked_at,
            f.name        AS form_name,
            f.description AS form_description,
            f.fields      AS form_fields,
            f.status      AS form_status,
            f.archived_at AS form_archived_at
       FROM form_share_links l
       JOIN clinic_forms     f ON f.id = l.form_id
      WHERE l.token_hash = $1`,
    [hash],
  );
  return rows[0] ?? null;
}

/* GET /api/p/forms?token=… — fetch form definition.
 * Status codes:
 *   200  form ready (or already submitted on a single-use)
 *   400  malformed token (or missing)
 *   404  unknown token — same shape as expired so we don't leak
 *   410  expired / revoked / consumed / archived
 */
publicFormsRouter.get('/forms', async (req, res, next) => {
  try {
    const row = await resolveToken(req.query.token);
    if (!row) {
      /* Distinguish only "missing" from "we looked but it's not in
       * the DB" — the latter looks identical to expired/used. */
      if (req.query.token === undefined) throw new HttpError(400, 'missing-token', 'A token is required.');
      throw new HttpError(404, 'not-found', 'This link is no longer valid.');
    }
    if (row.form_status !== 'published' || row.form_archived_at) {
      throw new HttpError(410, 'form-unavailable', 'This form is not currently published.');
    }
    /* checkShareLink throws on expired/revoked/not-found. The 'consumed'
     * case on a single-use link gets returned as a normal 200 with
     * alreadySubmitted=true — the patient UI shows the already-submitted
     * page rather than a "link broken" error. Multi-use links never
     * return 'consumed' so the only path that reaches this is single-use
     * with used_count > 0; we let it fall through to the response below. */
    const rej = checkShareLink(row);
    if (rej && rej.kind !== 'consumed') {
      throw new HttpError(410, rej.kind, 'This link is no longer valid.');
    }
    const out: PublicFormOut = {
      name: row.form_name,
      description: row.form_description,
      fields: Array.isArray(row.form_fields) ? row.form_fields : [],
      expiresAt: row.expires_at,
      singleUse: row.single_use,
      alreadySubmitted: row.used_count > 0,
    };
    res.json(out);
  } catch (err) { next(err); }
});

/* POST /api/p/forms/responses — patient submits.
 * Body: { token, answers: { fieldKey: value, ... } }
 */
const SubmitInput = z.object({
  token:   z.string().min(40).max(60),
  answers: z.record(z.string(), z.unknown()),
});

publicFormsRouter.post('/forms/responses', async (req, res, next) => {
  try {
    const input = SubmitInput.parse(req.body);
    const row = await resolveToken(input.token);
    if (!row) throw new HttpError(404, 'not-found', 'This link is no longer valid.');
    if (row.form_status !== 'published' || row.form_archived_at) {
      throw new HttpError(410, 'form-unavailable', 'This form is not currently published.');
    }
    const rej = checkShareLink(row);
    if (rej) throw new HttpError(410, rej.kind, 'This link is no longer valid.');

    /* Validate answer keys against the field definitions. Unknown keys
     * are dropped (don't 400 — patients can't recover from that). */
    const fields = Array.isArray(row.form_fields) ? row.form_fields : [];
    const knownKeys = new Set(fields.map((f) => f.key));
    const filtered: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input.answers)) {
      if (knownKeys.has(k)) filtered[k] = v;
    }
    /* Enforce required fields. */
    for (const f of fields) {
      if (f.required && (filtered[f.key] === undefined || filtered[f.key] === '' || filtered[f.key] === null)) {
        throw new HttpError(400, 'missing-required', `Please answer: ${f.label}`);
      }
    }

    /* Atomically CLAIM the share-link before inserting the response.
     *
     * The conditional UPDATE re-asserts every invalidator the route
     * checked above (revoked / expired / single-use consumed) inside
     * the transaction, in one round trip. If the RETURNING set is
     * empty, another concurrent submission won the race and we must
     * NOT insert a response — return 410 instead. This closes the
     * race a code reviewer flagged on the original implementation:
     * two concurrent POSTs could both observe used_count = 0 between
     * checkShareLink() and the unconditional UPDATE, both insert,
     * both increment — silently breaking the single-use guarantee.
     *
     * RLS re-engages via withTenant once we know the tenant id. */
    const responseId = await withTenant(row.tenant_id, async (client) => {
      const claim = await client.query<{ id: string }>(
        `UPDATE form_share_links
            SET used_count = used_count + 1, last_used_at = NOW()
          WHERE id = $1
            AND revoked_at IS NULL
            AND expires_at > NOW()
            AND (NOT single_use OR used_count = 0)
          RETURNING id`,
        [row.id],
      );
      if (claim.rows.length === 0) return null;
      const ins = await client.query<{ id: string }>(
        `INSERT INTO form_responses (tenant_id, form_id, patient_id, answers, created_by)
         VALUES ($1, $2, $3, $4, NULL)
         RETURNING id`,
        [row.tenant_id, row.form_id, row.patient_id, JSON.stringify(filtered)],
      );
      return ins.rows[0]!.id;
    });
    if (responseId === null) {
      throw new HttpError(410, 'consumed', 'This link is no longer valid.');
    }

    writeAudit({
      tenantId: row.tenant_id, actorId: null, actorName: 'public-form',
      action: 'form.response.created',
      targetId: responseId, targetLabel: row.form_id, outcome: 'success',
    }).catch(() => {});

    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
});
