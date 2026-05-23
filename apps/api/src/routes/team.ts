/* Team — list members in the current tenant.
 *
 * The `users` table is NOT under RLS (auth needs cross-tenant email lookup),
 * so we keep the explicit WHERE tenant_id filter here. */
import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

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

teamRouter.get('/', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const { rows } = await query<TeamRow>(
      `SELECT id, email, name, role, created_at, last_login_at
         FROM users
        WHERE tenant_id = $1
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
