/* Audit log read + CSV export. Tenant-scoped (RLS-enforced). */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const auditRouter = Router();
auditRouter.use(requireAuth, requireRole('Owner', 'Admin'));

interface AuditRow {
  id: string;
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  target_kind: string | null;
  target_id: string | null;
  target_label: string | null;
  ip: string | null;
  user_agent: string | null;
  outcome: 'success' | 'failure';
  meta: unknown;
}

function row2json(r: AuditRow) {
  return {
    id: r.id, at: r.at, actorId: r.actor_id, actorName: r.actor_name,
    action: r.action, targetKind: r.target_kind, targetId: r.target_id, targetLabel: r.target_label,
    ip: r.ip, userAgent: r.user_agent, outcome: r.outcome, meta: r.meta,
  };
}

auditRouter.get('/', async (req, res, next) => {
  try {
    const q = z.object({
      outcome: z.enum(['success', 'failure']).optional(),
      action:  z.string().optional(),
      limit:   z.coerce.number().int().min(1).max(500).default(100),
      offset:  z.coerce.number().int().min(0).default(0),
    }).parse(req.query);

    const rows = await withTenant(req.user!.tid, async (client) => {
      const params: unknown[] = [q.limit, q.offset];
      const filters: string[] = [];
      if (q.outcome) { params.push(q.outcome); filters.push(`outcome = $${params.length}`); }
      if (q.action)  { params.push(q.action);  filters.push(`action = $${params.length}`);  }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      const r = await client.query<AuditRow>(
        `SELECT * FROM audit_events ${where} ORDER BY at DESC LIMIT $1 OFFSET $2`,
        params,
      );
      return r.rows;
    });
    res.json({ events: rows.map(row2json) });
  } catch (err) { next(err); }
});

auditRouter.get('/export.csv', async (req, res, next) => {
  try {
    // #51 — the export must honor the SAME filters as the on-screen list, so a
    // user who filters to "failures" and clicks Export gets the failures, not
    // the entire (unfiltered) trail.
    const q = z.object({
      outcome: z.enum(['success', 'failure']).optional(),
      action:  z.string().optional(),
    }).parse(req.query);

    const rows = await withTenant(req.user!.tid, async (client) => {
      const params: unknown[] = [];
      const filters: string[] = [];
      if (q.outcome) { params.push(q.outcome); filters.push(`outcome = $${params.length}`); }
      if (q.action)  { params.push(q.action);  filters.push(`action = $${params.length}`);  }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      const r = await client.query<AuditRow>(
        `SELECT * FROM audit_events ${where} ORDER BY at DESC LIMIT 10000`,
        params,
      );
      return r.rows;
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'export.audit-log', outcome: 'success', req,
      meta: { count: rows.length, filters: { outcome: q.outcome ?? null, action: q.action ?? null } },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-${new Date().toISOString().slice(0,10)}.csv"`);
    const escape = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return `"${s.replaceAll('"', '""')}"`;
    };
    res.write('timestamp,actor,action,target_kind,target_id,target_label,ip,outcome\n');
    for (const r of rows) {
      const at = r.at as unknown as Date | string;
      const atIso = at instanceof Date ? at.toISOString() : new Date(at).toISOString();
      res.write([atIso, r.actor_name, r.action, r.target_kind, r.target_id, r.target_label, r.ip, r.outcome].map(escape).join(',') + '\n');
    }
    res.end();
  } catch (err) { next(err); }
});
