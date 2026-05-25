/* Admin endpoints for managing the email_suppressions list.
 *
 * Owner-only — bounced/complained addresses are a security-adjacent signal
 * (someone marked us spam, or the address doesn't exist). Removing a row
 * means we'll attempt to email that address again, so only Owners should
 * be able to override it.
 *
 * Listing is NOT paginated for V1 — the list grows at the rate of bounce
 * events (a few per week for a healthy sender). If a clinic has more than
 * a few hundred suppressions, that's a deliverability red flag worth
 * looking at, not a UI problem to solve with pagination.
 *
 * Lives at /api/admin/suppressions/* — mounted before clinicalRouter so
 * the catch-all '/api' router doesn't 401-intercept admin paths.
 */
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

export const adminSuppressionsRouter = Router();
adminSuppressionsRouter.use(requireAuth);
adminSuppressionsRouter.use(requireRole('Owner'));

interface Row {
  id:                 string;
  email_lower:        string;
  reason:             'bounce' | 'complaint' | 'manual';
  bounce_type:        string | null;
  bounce_subtype:     string | null;
  noted_at:           string;
  removed_at:         string | null;
  removed_reason:     string | null;
}

function row2json(r: Row) {
  return {
    id:           r.id,
    email:        r.email_lower,
    reason:       r.reason,
    bounceType:   r.bounce_type,
    bounceSubtype: r.bounce_subtype,
    notedAt:      r.noted_at,
    removedAt:    r.removed_at,
    removedReason: r.removed_reason,
  };
}

/** GET /api/admin/suppressions — list ACTIVE (removed_at IS NULL) suppressions.
 *  Optional ?include=all to also see historical (removed) entries. */
adminSuppressionsRouter.get('/', async (req, res, next) => {
  try {
    const includeAll = req.query.include === 'all';
    const { rows } = await query<Row>(
      `SELECT id, email_lower, reason, bounce_type, bounce_subtype, noted_at, removed_at, removed_reason
         FROM email_suppressions
         ${includeAll ? '' : 'WHERE removed_at IS NULL'}
         ORDER BY noted_at DESC
         LIMIT 500`,
    );
    res.json({ suppressions: rows.map(row2json) });
  } catch (err) { next(err); }
});

/** DELETE /api/admin/suppressions/:id — un-suppress (soft delete).
 *  Sets removed_at + removed_by_user_id. Optionally accept a reason in body. */
const DeleteInput = z.object({ reason: z.string().max(200).optional() }).optional();

adminSuppressionsRouter.delete('/:id', async (req, res, next) => {
  try {
    const body = DeleteInput.parse(req.body ?? {});
    const { rows } = await query<Row>(
      `UPDATE email_suppressions
          SET removed_at = NOW(),
              removed_by_user_id = $2,
              removed_reason = $3
        WHERE id = $1 AND removed_at IS NULL
        RETURNING id, email_lower, reason, bounce_type, bounce_subtype, noted_at, removed_at, removed_reason`,
      [req.params.id, req.user!.sub, body?.reason ?? null],
    );
    if (!rows[0]) {
      throw new HttpError(404, 'not-found', 'Suppression not found or already removed');
    }
    res.json(row2json(rows[0]));
  } catch (err) { next(err); }
});

/** POST /api/admin/suppressions — manually add an entry.
 *  Used when an admin wants to pre-emptively block an address (e.g. a
 *  known spam-trap or a user who asked to be removed via support email).
 *  Idempotent: if the email is already suppressed, returns 200 with the
 *  existing row. */
const AddInput = z.object({
  email:  z.string().email().max(254),
  reason: z.string().max(200).optional(),   // free-text WHY admin added it
});

adminSuppressionsRouter.post('/', async (req, res, next) => {
  try {
    const body = AddInput.parse(req.body);
    const emailLower = body.email.toLowerCase();
    // Insert with reason='manual'. If an ACTIVE row exists (partial-unique
    // index), the conflict path bails to a follow-up SELECT.
    const insertResult = await query<Row>(
      `INSERT INTO email_suppressions (email_lower, reason, raw_payload, noted_by_user_id)
       VALUES ($1, 'manual', $2, $3)
       ON CONFLICT (email_lower) WHERE removed_at IS NULL
         DO NOTHING
       RETURNING id, email_lower, reason, bounce_type, bounce_subtype, noted_at, removed_at, removed_reason`,
      [emailLower, body.reason ? JSON.stringify({ reason: body.reason }) : null, req.user!.sub],
    );
    if (insertResult.rows[0]) {
      res.status(201).json(row2json(insertResult.rows[0]));
      return;
    }
    // Already suppressed — return the existing active row.
    const existing = await query<Row>(
      `SELECT id, email_lower, reason, bounce_type, bounce_subtype, noted_at, removed_at, removed_reason
         FROM email_suppressions
         WHERE email_lower = $1 AND removed_at IS NULL`,
      [emailLower],
    );
    res.json(row2json(existing.rows[0]));
  } catch (err) { next(err); }
});
