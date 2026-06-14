/* /api/analytics — documentation KPIs computed over ALL visits in a date
 * range (not the 50-row list page). RLS-scoped via withTenant.
 *
 *   GET /api/analytics/summary?from&to   → KPIs + series + top ICD + by-provider
 *   GET /api/analytics/export.csv?from&to → the same, flattened to CSV
 *
 * #49. Owner/Admin only — analytics aggregates cross-provider data.
 */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth, requireRole('Owner', 'Admin'));

const RangeInput = z.object({
  from: z.string().datetime().optional(),
  to:   z.string().datetime().optional(),
});

interface VisitAggRow {
  id: string;
  status: string;
  duration_sec: number | null;
  started_at: string;
  signed_at: string | null;
  amendment_count: number | null;
  provider_name: string | null;
  soap: { icd10?: Array<{ code: string; display?: string }> } | null;
}

async function loadRange(tenantId: string, from?: string, to?: string): Promise<VisitAggRow[]> {
  return withTenant(tenantId, async (client) => {
    const params: unknown[] = [];
    const filters = [`v.status <> 'cancelled'`];
    if (from) { params.push(from); filters.push(`v.started_at >= $${params.length}`); }
    if (to)   { params.push(to);   filters.push(`v.started_at <= $${params.length}`); }
    const { rows } = await client.query<VisitAggRow>(
      `SELECT v.id, v.status, v.duration_sec, v.started_at, v.signed_at,
              v.amendment_count, v.soap,
              pr.name AS provider_name
         FROM visits v
         JOIN users pr ON pr.id = v.provider_id
        WHERE ${filters.join(' AND ')}
        ORDER BY v.started_at ASC`,
      params,
    );
    return rows;
  });
}

function summarize(rows: VisitAggRow[]) {
  const total = rows.length;
  const signed = rows.filter((r) => r.status === 'signed');
  const notesSigned = signed.length;

  // Average note time: mean duration of signed visits with a duration.
  const durations = signed.map((r) => r.duration_sec).filter((d): d is number => typeof d === 'number' && d > 0);
  const avgNoteTimeSec = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  // First-pass rate: signed with zero amendments / signed.
  const firstPass = signed.filter((r) => (r.amendment_count ?? 0) === 0).length;
  const firstPassRate = notesSigned ? Math.round((firstPass / notesSigned) * 100) : 0;

  // Visits per ISO week (YYYY-Www).
  const weekMap = new Map<string, number>();
  for (const r of rows) {
    const d = new Date(r.started_at);
    const y = d.getUTCFullYear();
    const jan1 = Date.UTC(y, 0, 1);
    const week = Math.floor((d.getTime() - jan1) / (7 * 24 * 3600 * 1000)) + 1;
    const key = `${y}-W${String(week).padStart(2, '0')}`;
    weekMap.set(key, (weekMap.get(key) ?? 0) + 1);
  }
  const visitsPerWeek = [...weekMap.entries()].map(([week, count]) => ({ week, count }));

  // Notes by provider (signed only).
  const provMap = new Map<string, number>();
  for (const r of signed) {
    const name = r.provider_name ?? 'Unknown';
    provMap.set(name, (provMap.get(name) ?? 0) + 1);
  }
  const notesByProvider = [...provMap.entries()]
    .map(([provider, count]) => ({ provider, count }))
    .sort((a, b) => b.count - a.count);

  // Top ICD codes across all visits.
  const icdMap = new Map<string, { n: number; display: string }>();
  for (const r of rows) {
    for (const c of r.soap?.icd10 ?? []) {
      if (!c?.code) continue;
      const e = icdMap.get(c.code) ?? { n: 0, display: c.display ?? c.code };
      e.n++;
      icdMap.set(c.code, e);
    }
  }
  const topIcd = [...icdMap.entries()]
    .map(([code, e]) => ({ code, display: e.display, count: e.n }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return { total, notesSigned, avgNoteTimeSec, firstPassRate, visitsPerWeek, notesByProvider, topIcd };
}

analyticsRouter.get('/summary', async (req, res, next) => {
  try {
    const { from, to } = RangeInput.parse(req.query);
    const rows = await loadRange(req.user!.tid, from, to);
    res.json(summarize(rows));
  } catch (err) { next(err); }
});

analyticsRouter.get('/export.csv', async (req, res, next) => {
  try {
    const { from, to } = RangeInput.parse(req.query);
    const rows = await loadRange(req.user!.tid, from, to);
    const s = summarize(rows);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="analytics-${new Date().toISOString().slice(0, 10)}.csv"`);
    const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    res.write('metric,value\n');
    res.write(`${esc('visits')},${esc(s.total)}\n`);
    res.write(`${esc('notes_signed')},${esc(s.notesSigned)}\n`);
    res.write(`${esc('avg_note_time_sec')},${esc(s.avgNoteTimeSec)}\n`);
    res.write(`${esc('first_pass_signed_pct')},${esc(s.firstPassRate)}\n`);
    res.write('\nprovider,notes_signed\n');
    for (const p of s.notesByProvider) res.write(`${esc(p.provider)},${esc(p.count)}\n`);
    res.write('\nicd_code,display,count\n');
    for (const c of s.topIcd) res.write(`${esc(c.code)},${esc(c.display)},${esc(c.count)}\n`);
    res.end();
  } catch (err) { next(err); }
});
