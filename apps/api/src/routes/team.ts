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

    // Mint the invite.
    const inviteId  = newId('inv');
    const tokenRaw  = randomBytes(32).toString('base64url');
    const tokenHash = sha256(tokenRaw);

    await withTenant(req.user!.tid, async (client) => {
      await client.query(
        `INSERT INTO team_invites
           (id, tenant_id, email, name, role, token_hash, invited_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [inviteId, req.user!.tid, input.email, input.name, input.role, tokenHash, req.user!.sub],
      );
    });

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
