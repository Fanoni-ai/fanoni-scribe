/* Team — list members + send/list/cancel/resend invites.
 *
 * Members table: users (NOT under RLS — auth needs cross-tenant email
 * lookup, so every query here uses an explicit WHERE tenant_id filter).
 *
 * Invites table (PR 1b): team_invites IS under RLS. The accept-invite
 * flow lives in routes/auth.ts and runs WITHOUT RLS context (the
 * invitee is unauthenticated); the listing + management endpoints in
 * THIS file run inside withTenant() so RLS isolates them per clinic.
 */
import { Router } from 'express';
import { z } from 'zod';
import { randomBytes, createHash } from 'node:crypto';
import { query, withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { sendInviteEmail } from '../services/email/index.js';
import { env } from '../env.js';
import { log } from '../log.js';

export const teamRouter = Router();
teamRouter.use(requireAuth);

interface TeamRow {
  id: string;
  email: string;
  name: string;
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  created_at: string;
  last_login_at: string | null;
}

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

teamRouter.get('/', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const { rows } = await query<TeamRow>(
      `SELECT id, email, name, role, created_at, last_login_at
         FROM users
        WHERE tenant_id = $1
          AND COALESCE(status, 'active') = 'active'
        ORDER BY
          CASE role WHEN 'Owner' THEN 0 WHEN 'Admin' THEN 1 WHEN 'Provider' THEN 2 ELSE 3 END,
          name ASC`,
      [req.user!.tid],
    );
    res.json({
      team: rows.map((r) => ({
        id: r.id, email: r.email, name: r.name, role: r.role,
        createdAt: r.created_at, lastLoginAt: r.last_login_at,
      })),
    });
  } catch (err) { next(err); }
});

/* ─── PR 1b — Invite endpoints ─────────────────────────────────────── */

const InviteInput = z.object({
  email: z.string().email().max(254).transform((s) => s.trim().toLowerCase()),
  name:  z.string().trim().min(2).max(120),
  role:  z.enum(['Owner', 'Admin', 'Provider', 'Reviewer']),
});

/* Seat cap for clinics without a paid subscription (pilot). When a Stripe
 * subscription exists, tenant_billing.seats is the authoritative cap instead. */
const PILOT_SEAT_LIMIT = 25;

/* POST /api/team/invite — create a single invite token + email it.
 *
 * Single-invite shape for now; bulk (array) lands in PR 2 with the
 * TeamPage bulk-invite UI. Owner-promotion is Owner-only.
 *
 * Response includes `inviteLink` ONLY in non-production envs (the
 * SignupPage-style devLink pattern). Production redacts to keep the
 * link inbox-only.
 */
teamRouter.post('/invite', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = InviteInput.parse(req.body);

    if (input.role === 'Owner' && req.user!.role !== 'Owner') {
      throw new HttpError(403, 'forbidden', 'Only Owners can invite another Owner');
    }

    // Reject if the email is already a user in THIS tenant.
    const { rows: existingUser } = await query<{ id: string }>(
      `SELECT id FROM users WHERE tenant_id = $1 AND email = $2 LIMIT 1`,
      [req.user!.tid, input.email],
    );
    if (existingUser.length > 0) {
      throw new HttpError(409, 'already-on-team',
        `${input.email} is already on your team.`);
    }

    // The partial-unique index in migration 016 enforces "one pending
    // invite per email per tenant" — fail before the INSERT for a
    // friendlier message.
    const pending = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `SELECT id FROM team_invites
          WHERE tenant_id = $1 AND lower(email) = lower($2)
            AND accepted_at IS NULL AND cancelled_at IS NULL`,
        [req.user!.tid, input.email],
      );
      return rows[0];
    });
    if (pending) {
      throw new HttpError(409, 'invite-pending',
        `A pending invite already exists for ${input.email}. Resend or cancel the existing one first.`);
    }

    // Mint the invite token up front so the seat-check and the INSERT can
    // share one transaction below.
    const inviteId  = newId('inv');
    const tokenRaw  = randomBytes(32).toString('base64url');
    const tokenHash = sha256(tokenRaw);

    // Seat-limit enforcement (#55): active members + outstanding invites must
    // stay under the tenant's seat cap (purchased subscription seats, else the
    // pilot default). Blocks at the limit with 402.
    //
    // Quota consumption MUST be atomic with the INSERT. Counting in one
    // transaction and inserting in a later one is a check-then-insert race:
    // two concurrent invites at cap-1 both read `used < cap` and both insert,
    // overfilling the plan. So we take a per-tenant, transaction-scoped
    // advisory lock, then count AND insert in the SAME transaction. Concurrent
    // inviters for the same tenant serialize on the lock; the waiter re-counts
    // only after the holder commits and sees the seat it just consumed. The
    // advisory lock is independent of RLS and always exists (unlike a
    // tenant_billing row, which is absent for pilot tenants), and being
    // xact-scoped it auto-releases on COMMIT/ROLLBACK.
    const seat = await withTenant(req.user!.tid, async (client) => {
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtext('team-seat'), hashtext($1))`,
        [req.user!.tid]);
      const { rows: [m] } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM users WHERE tenant_id = $1 AND COALESCE(status, 'active') = 'active'`,
        [req.user!.tid]);
      const { rows: [p] } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM team_invites
          WHERE tenant_id = $1 AND accepted_at IS NULL AND cancelled_at IS NULL`,
        [req.user!.tid]);
      const { rows: [b] } = await client.query<{ seats: number | null }>(
        `SELECT seats FROM tenant_billing WHERE tenant_id = $1`, [req.user!.tid]);
      const purchased = Number(b?.seats ?? 0);
      const cap  = purchased > 0 ? purchased : PILOT_SEAT_LIMIT;
      const used = Number(m.n) + Number(p.n);
      if (used >= cap) return { ok: false as const, cap };
      await client.query(
        `INSERT INTO team_invites
           (id, tenant_id, email, name, role, token_hash, invited_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [inviteId, req.user!.tid, input.email, input.name, input.role, tokenHash, req.user!.sub],
      );
      return { ok: true as const, cap };
    });
    if (!seat.ok) {
      throw new HttpError(402, 'seat-limit',
        `All ${seat.cap} seats are in use. Remove a member or upgrade your plan before inviting someone new.`);
    }

    const frontendBase = env.FRONTEND_ORIGIN[0]?.replace(/\/$/, '') ?? 'https://scribe.fanoni.ai';
    const acceptLink = `${frontendBase}/accept-invite?token=${tokenRaw}`;

    // Fetch the tenant name for the email body.
    const { rows: trows } = await query<{ name: string }>(
      `SELECT name FROM tenants WHERE id = $1`,
      [req.user!.tid],
    );
    const clinicName = trows[0]?.name ?? 'your clinic';

    const emailResult = await sendInviteEmail({
      to:           input.email,
      recipientName: input.name,
      inviterName:  req.user!.name,
      inviterEmail: '', // not in JWT — fetch lazily if we need it
      clinicName,
      role:         input.role,
      acceptLink,
    }).catch((e: Error) => {
      log.error('team-invite: email send failed', { err: e.message, inviteId });
      return { ok: false, error: e.message };
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.invite-sent', targetKind: 'invite', targetId: inviteId, targetLabel: input.email,
      outcome: 'success', req, meta: { role: input.role },
    });

    // Surface the dev link in non-prod so the admin can preview the
    // accept page without an inbox.
    const devLink = env.NODE_ENV !== 'production' && 'devLink' in emailResult ? emailResult.devLink : undefined;

    res.status(201).json({
      invite: {
        id: inviteId, email: input.email, name: input.name, role: input.role,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      emailSent: emailResult.ok,
      ...(devLink ? { devInviteLink: devLink } : {}),
    });
  } catch (err) { next(err); }
});

/* GET /api/team/invites — list pending invites for the current tenant. */
teamRouter.get('/invites', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{
        id: string; email: string; name: string; role: string;
        invited_at: string; expires_at: string;
        inviter_name: string;
      }>(
        `SELECT ti.id, ti.email, ti.name, ti.role,
                ti.invited_at, ti.expires_at,
                u.name AS inviter_name
           FROM team_invites ti
           JOIN users u ON u.id = ti.invited_by
          WHERE ti.tenant_id = $1
            AND ti.accepted_at IS NULL
            AND ti.cancelled_at IS NULL
          ORDER BY ti.invited_at DESC`,
        [req.user!.tid],
      );
      return rows;
    });

    res.json({
      invites: rows.map((r) => ({
        id: r.id, email: r.email, name: r.name, role: r.role,
        invitedAt: r.invited_at, expiresAt: r.expires_at,
        inviterName: r.inviter_name,
      })),
    });
  } catch (err) { next(err); }
});

/* DELETE /api/team/invites/:id — cancel a pending invite. */
teamRouter.delete('/invites/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const cancelled = await withTenant(req.user!.tid, async (client) => {
      const { rowCount, rows } = await client.query<{ email: string }>(
        `UPDATE team_invites
            SET cancelled_at = NOW()
          WHERE id = $1
            AND tenant_id = $2
            AND accepted_at IS NULL
            AND cancelled_at IS NULL
          RETURNING email`,
        [req.params.id, req.user!.tid],
      );
      return { rowCount, email: rows[0]?.email };
    });

    if (cancelled.rowCount === 0) {
      throw new HttpError(404, 'invite-not-found',
        'Invite not found, already accepted, or already cancelled.');
    }

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.invite-cancelled', targetKind: 'invite', targetId: req.params.id,
      targetLabel: cancelled.email, outcome: 'success', req,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

/* POST /api/team/invites/:id/resend — re-fire the email + rotate token.
 *
 * Resets expiry to 7 days from now. Rotates the token_hash so the OLD
 * link in any previously-sent email becomes invalid (defense against
 * "old link leaked, new one issued" confusion). */
teamRouter.post('/invites/:id/resend', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const tokenRaw = randomBytes(32).toString('base64url');
    const tokenHash = sha256(tokenRaw);

    const updated = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ email: string; name: string; role: string }>(
        `UPDATE team_invites
            SET token_hash = $3,
                expires_at = NOW() + INTERVAL '7 days'
          WHERE id = $1
            AND tenant_id = $2
            AND accepted_at IS NULL
            AND cancelled_at IS NULL
          RETURNING email, name, role`,
        [req.params.id, req.user!.tid, tokenHash],
      );
      return rows[0];
    });

    if (!updated) {
      throw new HttpError(404, 'invite-not-found',
        'Invite not found, already accepted, or already cancelled.');
    }

    const frontendBase = env.FRONTEND_ORIGIN[0]?.replace(/\/$/, '') ?? 'https://scribe.fanoni.ai';
    const acceptLink = `${frontendBase}/accept-invite?token=${tokenRaw}`;
    const { rows: trows } = await query<{ name: string }>(
      `SELECT name FROM tenants WHERE id = $1`,
      [req.user!.tid],
    );

    const emailResult = await sendInviteEmail({
      to:            updated.email,
      recipientName:  updated.name,
      inviterName:   req.user!.name,
      inviterEmail:  '',
      clinicName:    trows[0]?.name ?? 'your clinic',
      role:          updated.role,
      acceptLink,
    }).catch((e: Error) => {
      log.error('team-invite-resend: email send failed', { err: e.message, inviteId: req.params.id });
      return { ok: false, error: e.message };
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.invite-resent', targetKind: 'invite', targetId: req.params.id,
      targetLabel: updated.email, outcome: 'success', req,
    });

    const devLink = env.NODE_ENV !== 'production' && 'devLink' in emailResult ? emailResult.devLink : undefined;
    res.json({
      ok: true,
      emailSent: emailResult.ok,
      ...(devLink ? { devInviteLink: devLink } : {}),
    });
  } catch (err) { next(err); }
});

/* ─── #48 — Member lifecycle: role change + deactivate ───────────────── */

const RoleChangeInput = z.object({
  role: z.enum(['Owner', 'Admin', 'Provider', 'Reviewer']),
});

/* PATCH /api/team/:id/role — change a member's role. Owner/Admin only; only an
 * Owner may grant or revoke the Owner role; you cannot change your own role
 * (prevents an Owner locking themselves out); the last active Owner cannot be
 * demoted. users is NOT under RLS, so every query carries an explicit
 * tenant_id filter. */
teamRouter.patch('/:id/role', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const { role } = RoleChangeInput.parse(req.body);
    if (req.params.id === req.user!.sub) {
      throw new HttpError(400, 'self-role', 'You cannot change your own role.');
    }

    const { rows: targetRows } = await query<{ role: string; email: string; name: string }>(
      `SELECT role, email, name FROM users WHERE id = $1 AND tenant_id = $2 AND COALESCE(status,'active') = 'active'`,
      [req.params.id, req.user!.tid],
    );
    const target = targetRows[0];
    if (!target) throw new HttpError(404, 'not-found', 'Member not found');

    // Only an Owner can grant or revoke the Owner role.
    if ((role === 'Owner' || target.role === 'Owner') && req.user!.role !== 'Owner') {
      throw new HttpError(403, 'forbidden', 'Only an Owner can grant or revoke the Owner role.');
    }

    // Don't allow demoting the last active Owner.
    if (target.role === 'Owner' && role !== 'Owner') {
      const { rows: owners } = await query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM users WHERE tenant_id = $1 AND role = 'Owner' AND COALESCE(status,'active') = 'active'`,
        [req.user!.tid],
      );
      if (parseInt(owners[0]?.n ?? '0', 10) <= 1) {
        throw new HttpError(409, 'last-owner', 'This is the only Owner — promote another member first.');
      }
    }

    await query(
      `UPDATE users SET role = $3 WHERE id = $1 AND tenant_id = $2`,
      [req.params.id, req.user!.tid, role],
    );
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.role-changed', targetKind: 'user', targetId: req.params.id,
      targetLabel: target.email, outcome: 'success', req, meta: { from: target.role, to: role },
    });
    res.json({ ok: true, id: req.params.id, role });
  } catch (err) { next(err); }
});

/* DELETE /api/team/:id — deactivate a member (soft). Owner/Admin only; you
 * cannot deactivate yourself or the last active Owner. Deactivation flips
 * users.status (login/SSO/refresh are gated on it — #67) and revokes the
 * member's refresh tokens so any live session dies immediately. */
teamRouter.delete('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    if (req.params.id === req.user!.sub) {
      throw new HttpError(400, 'self-remove', 'You cannot deactivate your own account.');
    }
    const { rows: targetRows } = await query<{ role: string; email: string }>(
      `SELECT role, email FROM users WHERE id = $1 AND tenant_id = $2 AND COALESCE(status,'active') = 'active'`,
      [req.params.id, req.user!.tid],
    );
    const target = targetRows[0];
    if (!target) throw new HttpError(404, 'not-found', 'Member not found or already deactivated');

    if (target.role === 'Owner' && req.user!.role !== 'Owner') {
      throw new HttpError(403, 'forbidden', 'Only an Owner can deactivate another Owner.');
    }
    if (target.role === 'Owner') {
      const { rows: owners } = await query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM users WHERE tenant_id = $1 AND role = 'Owner' AND COALESCE(status,'active') = 'active'`,
        [req.user!.tid],
      );
      if (parseInt(owners[0]?.n ?? '0', 10) <= 1) {
        throw new HttpError(409, 'last-owner', 'This is the only Owner — promote another member first.');
      }
    }

    await query(
      `UPDATE users SET status = 'deactivated' WHERE id = $1 AND tenant_id = $2`,
      [req.params.id, req.user!.tid],
    );
    await withTenant(req.user!.tid, async (client) => {
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [req.params.id],
      );
    });
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.member-deactivated', targetKind: 'user', targetId: req.params.id,
      targetLabel: target.email, outcome: 'success', req,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
