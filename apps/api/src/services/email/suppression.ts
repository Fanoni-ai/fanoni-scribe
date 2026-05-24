/* Email suppression check — the gate before every outbound send.
 *
 * Workflow:
 *   1. send*Email() (in index.ts) lowercases the recipient + asks here
 *      "is this address suppressed?"
 *   2. If YES → return { ok: true, suppressed: true } WITHOUT sending.
 *      Caller treats this as a successful "send" from a UX standpoint —
 *      we never tell the user "your address is suppressed" (enumeration
 *      + we don't want to confirm the bounce/complaint state).
 *   3. If NO → proceed to adapter.send().
 *
 * The suppression list is populated by:
 *   • SES bounce/complaint webhooks (routes/webhooks/ses.ts)
 *   • Manual admin entries (future admin UI)
 *
 * Schema: see migrations/017_email_suppressions.sql
 */
import { query } from '../../db.js';
import { log } from '../../log.js';

export interface SuppressionRecord {
  reason:    'bounce' | 'complaint' | 'manual';
  bounceType?: string;
  notedAt:   Date;
}

/** Returns the active suppression record for `email`, or null if not suppressed.
 *  Case-insensitive on the address (we store lowercase). */
export async function getSuppression(email: string): Promise<SuppressionRecord | null> {
  const { rows } = await query<{
    reason: 'bounce' | 'complaint' | 'manual';
    bounce_type: string | null;
    noted_at: Date;
  }>(
    `SELECT reason, bounce_type, noted_at
       FROM email_suppressions
      WHERE email_lower = $1 AND removed_at IS NULL
      LIMIT 1`,
    [email.toLowerCase()],
  );
  if (!rows[0]) return null;
  return {
    reason: rows[0].reason,
    bounceType: rows[0].bounce_type ?? undefined,
    notedAt: rows[0].noted_at,
  };
}

/** Cheap boolean check; uses getSuppression under the hood. */
export async function isSuppressed(email: string): Promise<boolean> {
  return (await getSuppression(email)) !== null;
}

/** Insert a suppression row from a bounce/complaint webhook event.
 *  Idempotent on feedback_id (SNS retries are safe).
 *  Returns true if a NEW row was inserted, false if it was a duplicate. */
export async function recordSuppression(args: {
  email:         string;
  reason:        'bounce' | 'complaint';
  bounceType?:   string;
  bounceSubtype?: string;
  feedbackId?:   string;
  sourceMessageId?: string;
  rawPayload?:   unknown;
}): Promise<boolean> {
  const { rows } = await query<{ id: string }>(
    `INSERT INTO email_suppressions
       (email_lower, reason, bounce_type, bounce_subtype,
        feedback_id, source_message_id, raw_payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (feedback_id) WHERE feedback_id IS NOT NULL
       DO NOTHING
     RETURNING id`,
    [
      args.email.toLowerCase(),
      args.reason,
      args.bounceType ?? null,
      args.bounceSubtype ?? null,
      args.feedbackId ?? null,
      args.sourceMessageId ?? null,
      args.rawPayload ? JSON.stringify(args.rawPayload) : null,
    ],
  );
  // If the feedback_id collision was hit, no row returned. Also handle
  // the case where there's no feedback_id but the email_lower unique
  // active index would collide — there we'd want a second insert that
  // gracefully handles the active-suppression dup. ON CONFLICT clauses
  // for partial-unique indexes can only target one constraint at a
  // time in Postgres; we accept that two webhooks for the same address
  // arriving simultaneously without feedback_ids might race. The first
  // wins; second gets a unique violation. We retry-on-conflict by
  // doing an existence check + insert pattern only if needed in the
  // future. For now, the SES SNS pipe always provides feedbackId.
  const inserted = rows.length > 0;
  if (inserted) {
    log.info('email: suppression recorded', {
      email: args.email.toLowerCase(),
      reason: args.reason,
      bounceType: args.bounceType,
    });
  } else {
    log.info('email: duplicate suppression event ignored', {
      email: args.email.toLowerCase(),
      feedbackId: args.feedbackId,
    });
  }
  return inserted;
}
