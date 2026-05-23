/* Team — list, invite, role-change, deactivate clinicians in the tenant.
 *
 * The `users` table is NOT under RLS (auth needs cross-tenant email lookup),
 * so every query here uses an explicit `WHERE tenant_id = $1` filter — the
 * tenant boundary is enforced in code, not in Postgres policy.
 *
 * Tier 4 gap-screen #06 (Team invite + role change + deactivate):
 * before this, new clinicians required a SQL INSERT and role changes
 * required hand-editing rows. Owner / Admin can now do everything from
 * the UI.
 *
 * Invite UX (best-effort): on POST /invite we create a Provider user with a
 * temporary random password + return that password in the response so the
 * admin can hand it to the invitee. A real email-link flow lands later
 * (Tier 4.x — needs an SMTP / SendGrid integration).
 */
import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { query } from '../db.js';
import { hashPassword } from '../auth.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

export const teamRouter = Router();
teamRouter.use(requireAuth);

interface TeamRow {
  id: string;
  email: string;
  name: string;
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  status: 'active' | 'deactivated';
  created_at: string;
  last_login_at: string | null;
}

function row2json(r: TeamRow) {
  return {
    id: r.id, email: r.email, name: r.name, role: r.role,
    status: r.status,
    createdAt: r.created_at,
    lastLoginAt: r.last_login_at,
  };
}

const ROLES = ['Owner', 'Admin', 'Provider', 'Reviewer'] as const;

/* ── GET /api/team — list ─────────────────────────────────────────────── */
teamRouter.get('/', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const { rows } = await query<TeamRow>(
      `SELECT id, email, name, role,
              COALESCE(status, 'active') AS status,
              created_at, last_login_at
         FROM users
        WHERE tenant_id = $1
        ORDER BY
          CASE COALESCE(status, 'active') WHEN 'active' THEN 0 ELSE 1 END,
          CASE role WHEN 'Owner' THEN 0 WHEN 'Admin' THEN 1 WHEN 'Provider' THEN 2 ELSE 3 END,
          name ASC`,
      [req.user!.tid],
    );
    res.json({ team: rows.map(row2json) });
  } catch (err) { next(err); }
});

/* ── POST /api/team/invite — create new user with a temp password ─────── */
const InviteInput = z.object({
  email: z.string().email().max(254).transform((s) => s.trim().toLowerCase()),
  name:  z.string().min(1).max(120),
  role:  z.enum(ROLES),
});

teamRouter.post('/invite', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = InviteInput.parse(req.body);

    // Owners can promote to any role. Admins cannot mint new Owners (privilege
    // escalation defence — the only way to add another Owner is via the seed
    // script or an existing Owner).
    if (input.role === 'Owner' && req.user!.role !== 'Owner') {
      throw new HttpError(403, 'forbidden', 'Only Owners can invite another Owner');
    }

    // Email uniqueness is per-tenant (different tenants can have the same
    // email today — the auth flow scopes by tenant during login lookup).
    const { rows: existing } = await query(
      'SELECT id FROM users WHERE tenant_id = $1 AND email = $2',
      [req.user!.tid, input.email],
    );
    if (existing.length > 0) {
      throw new HttpError(409, 'conflict', 'A user with that email already exists in this tenant');
    }

    // 18-byte base64url = ~24 char temp password — safe to ship to the admin
    // verbally / via a 1Password share. The invitee should rotate on first
    // login (the existing change-password flow handles that).
    const tempPassword = randomBytes(18).toString('base64url');
    const hash = await hashPassword(tempPassword);
    const id = newId('usr');

    const { rows } = await query<TeamRow>(
      `INSERT INTO users (id, tenant_id, email, name, role, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, name, role,
                 COALESCE(status, 'active') AS status,
                 created_at, last_login_at`,
      [id, req.user!.tid, input.email, input.name, input.role, hash],
    );

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.invited', targetKind: 'user', targetId: id, targetLabel: input.email,
      outcome: 'success', req, meta: { role: input.role },
    });

    // Temp password returned ONCE — never logged anywhere. The admin is
    // responsible for delivering it to the invitee out-of-band.
    res.status(201).json({
      user: row2json(rows[0]),
      tempPassword,
      mustRotateOnFirstLogin: true,
    });
  } catch (err) { next(err); }
});

/* ── PATCH /api/team/:id — change role / rename ───────────────────────── */
const PatchInput = z.object({
  role: z.enum(ROLES).optional(),
  name: z.string().min(1).max(120).optional(),
});

teamRouter.patch('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = PatchInput.parse(req.body);
    if (input.role === undefined && input.name === undefined) {
      throw new HttpError(400, 'validation', 'Provide role and/or name');
    }
    if (req.params.id === req.user!.sub && input.role) {
      throw new HttpError(400, 'validation', 'You cannot change your own role — ask another Owner');
    }
    if (input.role === 'Owner' && req.user!.role !== 'Owner') {
      throw new HttpError(403, 'forbidden', 'Only Owners can promote another user to Owner');
    }

    const { rows: cur } = await query<{ role: string; name: string }>(
      'SELECT role, name FROM users WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.user!.tid],
    );
    const u = cur[0];
    if (!u) throw new HttpError(404, 'not-found', 'User not found in tenant');

    if (input.role && u.role === 'Owner' && input.role !== 'Owner') {
      // Prevent demoting the last Owner — leaves the tenant ownerless.
      const { rows: owners } = await query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM users
          WHERE tenant_id = $1 AND role = 'Owner'
            AND COALESCE(status, 'active') = 'active'`,
        [req.user!.tid],
      );
      if (Number(owners[0]?.c ?? 0) <= 1) {
        throw new HttpError(409, 'conflict', 'Cannot demote the last Owner');
      }
    }

    const fields: string[] = [];
    const params: unknown[] = [req.params.id, req.user!.tid];
    const push = (col: string, val: unknown) => { params.push(val); fields.push(`${col} = $${params.length}`); };
    if (input.role !== undefined) push('role', input.role);
    if (input.name !== undefined) push('name', input.name);

    const { rows } = await query<TeamRow>(
      `UPDATE users SET ${fields.join(', ')}
        WHERE id = $1 AND tenant_id = $2
        RETURNING id, email, name, role,
                  COALESCE(status, 'active') AS status,
                  created_at, last_login_at`,
      params,
    );

    if (input.role !== undefined && input.role !== u.role) {
      await writeAudit({
        tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
        action: 'team.role-changed', targetKind: 'user', targetId: req.params.id, targetLabel: u.name,
        outcome: 'success', req, meta: { from: u.role, to: input.role },
      });
    }
    res.json(row2json(rows[0]));
  } catch (err) { next(err); }
});

/* ── DELETE /api/team/:id — deactivate (soft; preserves audit history) ── */
teamRouter.delete('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    if (req.params.id === req.user!.sub) {
      throw new HttpError(400, 'validation', 'You cannot deactivate yourself');
    }
    const { rows: cur } = await query<{ role: string; name: string; status: string }>(
      `SELECT role, name, COALESCE(status, 'active') AS status
         FROM users WHERE id = $1 AND tenant_id = $2`,
      [req.params.id, req.user!.tid],
    );
    const u = cur[0];
    if (!u) throw new HttpError(404, 'not-found', 'User not found in tenant');
    if (u.status === 'deactivated') {
      res.json({ ok: true, alreadyDeactivated: true });
      return;
    }
    if (u.role === 'Owner') {
      const { rows: owners } = await query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM users
          WHERE tenant_id = $1 AND role = 'Owner'
            AND COALESCE(status, 'active') = 'active'`,
        [req.user!.tid],
      );
      if (Number(owners[0]?.c ?? 0) <= 1) {
        throw new HttpError(409, 'conflict', 'Cannot deactivate the last Owner');
      }
    }
    await query(
      `UPDATE users SET status = 'deactivated' WHERE id = $1 AND tenant_id = $2`,
      [req.params.id, req.user!.tid],
    );
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.deactivated', targetKind: 'user', targetId: req.params.id, targetLabel: u.name,
      outcome: 'success', req,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

/* ── POST /api/team/:id/reactivate ─────────────────────────────────────── */
teamRouter.post('/:id/reactivate', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const { rows } = await query<{ name: string }>(
      `UPDATE users SET status = 'active'
        WHERE id = $1 AND tenant_id = $2
          AND COALESCE(status, 'active') = 'deactivated'
        RETURNING name`,
      [req.params.id, req.user!.tid],
    );
    if (rows.length === 0) {
      throw new HttpError(404, 'not-found', 'User not found or already active');
    }
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'team.reactivated', targetKind: 'user', targetId: req.params.id, targetLabel: rows[0].name,
      outcome: 'success', req,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
