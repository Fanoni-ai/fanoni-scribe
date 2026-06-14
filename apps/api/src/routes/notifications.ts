/* /api/notifications — the V2 bell feed.
 *
 * Rows are tenant-scoped (RLS). A notification with user_id = NULL is
 * clinic-wide (visible to every member); a row with a user_id is targeted.
 * The list returns clinic-wide + the caller's own; mark-read flips read_at.
 *
 * Producers: the app writes notifications when visits change state, members
 * are invited, billing changes, etc. (see notify() helper, called from those
 * routes). This router is read + mark-read only — never a create endpoint
 * (notifications are system-generated, not user-authored).
 */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

interface NotificationRow {
  id: string;
  tenant_id: string;
  user_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

function row2json(r: NotificationRow) {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    link: r.link,
    read: r.read_at !== null,
    readAt: r.read_at,
    createdAt: r.created_at,
  };
}

const COLS = 'id, tenant_id, user_id, kind, title, body, link, read_at, created_at';

/* GET /api/notifications — clinic-wide + own, newest first. ?unread=true to
 * filter; ?limit (default 30, max 100). Also returns the unread count. */
notificationsRouter.get('/', async (req, res, next) => {
  try {
    const unreadOnly = req.query.unread === 'true';
    const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '30'), 10) || 30, 1), 100);
    const { rows, unread } = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<NotificationRow>(
        `SELECT ${COLS} FROM notifications
          WHERE (user_id IS NULL OR user_id = $1)
            ${unreadOnly ? 'AND read_at IS NULL' : ''}
          ORDER BY created_at DESC
          LIMIT $2`,
        [req.user!.sub, limit],
      );
      const c = await client.query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM notifications
          WHERE (user_id IS NULL OR user_id = $1) AND read_at IS NULL`,
        [req.user!.sub],
      );
      return { rows: r.rows, unread: parseInt(c.rows[0]?.n ?? '0', 10) };
    });
    res.json({ notifications: rows.map(row2json), unread });
  } catch (err) { next(err); }
});

/* POST /api/notifications/:id/read — mark one read (idempotent). */
notificationsRouter.post('/:id/read', async (req, res, next) => {
  try {
    const row = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<NotificationRow>(
        `UPDATE notifications SET read_at = COALESCE(read_at, NOW())
          WHERE id = $1 AND (user_id IS NULL OR user_id = $2)
          RETURNING ${COLS}`,
        [req.params.id, req.user!.sub],
      );
      return r.rows[0];
    });
    if (!row) throw new HttpError(404, 'not-found', 'Notification not found');
    res.json(row2json(row));
  } catch (err) { next(err); }
});

/* POST /api/notifications/read-all — mark every visible notification read. */
notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    const n = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query(
        `UPDATE notifications SET read_at = NOW()
          WHERE read_at IS NULL AND (user_id IS NULL OR user_id = $1)`,
        [req.user!.sub],
      );
      return r.rowCount ?? 0;
    });
    res.json({ ok: true, marked: n });
  } catch (err) { next(err); }
});

/* Input schema kept for the producer helper below. */
const NotifyInput = z.object({
  tenantId: z.string(),
  userId: z.string().nullable().optional(),
  kind: z.enum(['info', 'visit', 'draft', 'signed', 'error', 'invite', 'billing', 'system']).default('info'),
  title: z.string().min(1).max(200),
  body: z.string().max(1000).nullable().optional(),
  link: z.string().max(400).nullable().optional(),
});

/* notify() — the producer the rest of the app calls. Best-effort: a feed
 * write must never break the primary action, so callers `.catch(() => {})`.
 * Runs under the target tenant's RLS context. */
export async function notify(input: z.input<typeof NotifyInput>): Promise<void> {
  const v = NotifyInput.parse(input);
  await withTenant(v.tenantId, async (client) => {
    await client.query(
      `INSERT INTO notifications (tenant_id, user_id, kind, title, body, link)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [v.tenantId, v.userId ?? null, v.kind, v.title, v.body ?? null, v.link ?? null],
    );
  });
}

/* Convenience for non-request producers that already hold a tenant id but no
 * request context (e.g. the worker). Identical to notify() — separate name
 * keeps call sites self-documenting. Currently unused by the worker but kept
 * for parity with services/email's dispatch pattern. */
export async function notifyTenant(tenantId: string, n: Omit<z.input<typeof NotifyInput>, 'tenantId'>): Promise<void> {
  await notify({ ...n, tenantId });
}
