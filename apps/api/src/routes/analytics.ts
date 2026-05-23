/* Analytics — per-tenant KPIs for the "Your week" / Analytics page.
 *
 * Tier 4 gap #05. The page used to show hardcoded mock numbers.
 * GET /api/analytics/dashboard returns the metrics aggregated from
 * the visits table, scoped to the current tenant via RLS.
 *
 * Everything here is a count / average over fixed time windows. No
 * PHI is included — only counts, durations, chief-complaint strings,
 * and grouped buckets. Safe to render to non-clinical roles.
 */
import { Router } from 'express';
import { withTenant } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

interface DashboardResponse {
  // Today
  todayCount: number;
  todaySigned: number;
  todayInProgress: number;

  // This week (last 7 days inc. today)
  weekCount: number;
  weekSigned: number;
  weekDrafts: number;
  weekErrors: number;

  // Performance
  avgDurationSecMonth: number | null;     // avg visit length, past 30 days, signed only
  avgNoteTimeSecMonth: number | null;     // avg pipeline time from end → sign, past 30 days

  // Patient mix (past 30 days)
  uniquePatientsMonth: number;
  newPatientsMonth: number;

  // Top chief complaints (past 30 days)
  topReasons: { reason: string; count: number }[];

  // Visits per day-of-week (past 30 days, 0=Sun)
  byDayOfWeek: { dow: number; count: number }[];
}

analyticsRouter.get('/dashboard', async (req, res, next) => {
  try {
    const out = await withTenant(req.user!.tid, async (client) => {
      // Today (tenant's effective timezone is in the tenants.tz column; the
      // SQL below uses Postgres `CURRENT_DATE AT TIME ZONE 'UTC'` for the
      // boundary. A tenant-tz-aware version lands when we wire the user's
      // local clock — for now UTC day boundary is fine and matches the
      // dashboard's "Today" semantics elsewhere.)
      const { rows: today } = await client.query<{
        total: string; signed: string; in_prog: string;
      }>(
        `SELECT
            COUNT(*)::text                                       AS total,
            COUNT(*) FILTER (WHERE status = 'signed')::text      AS signed,
            COUNT(*) FILTER (WHERE status = 'in-progress')::text AS in_prog
           FROM visits
          WHERE started_at >= date_trunc('day', NOW())`
      );
      const { rows: week } = await client.query<{
        total: string; signed: string; drafts: string; errs: string;
      }>(
        `SELECT
            COUNT(*)::text                                       AS total,
            COUNT(*) FILTER (WHERE status = 'signed')::text      AS signed,
            COUNT(*) FILTER (WHERE status = 'draft')::text       AS drafts,
            COUNT(*) FILTER (WHERE status = 'error')::text       AS errs
           FROM visits
          WHERE started_at >= NOW() - INTERVAL '7 days'`
      );
      const { rows: perf } = await client.query<{
        avg_dur: string | null; avg_note: string | null;
      }>(
        `SELECT
            AVG(duration_sec)::text                              AS avg_dur,
            AVG(EXTRACT(EPOCH FROM (signed_at - ended_at)))::text AS avg_note
           FROM visits
          WHERE status = 'signed'
            AND started_at >= NOW() - INTERVAL '30 days'`
      );
      const { rows: patientMix } = await client.query<{
        unique_patients: string; new_patients: string;
      }>(
        `WITH visits_30 AS (
            SELECT DISTINCT patient_id FROM visits
             WHERE started_at >= NOW() - INTERVAL '30 days'
          ),
          new_30 AS (
            SELECT id FROM patients
             WHERE created_at >= NOW() - INTERVAL '30 days'
          )
         SELECT
            (SELECT COUNT(*) FROM visits_30)::text       AS unique_patients,
            (SELECT COUNT(*) FROM new_30)::text          AS new_patients`
      );
      const { rows: reasons } = await client.query<{ reason: string; c: string }>(
        `SELECT chief_complaint AS reason, COUNT(*)::text AS c
           FROM visits
          WHERE chief_complaint IS NOT NULL
            AND TRIM(chief_complaint) <> ''
            AND started_at >= NOW() - INTERVAL '30 days'
          GROUP BY chief_complaint
          ORDER BY COUNT(*) DESC
          LIMIT 5`
      );
      const { rows: dow } = await client.query<{ dow: string; c: string }>(
        `SELECT EXTRACT(DOW FROM started_at)::int::text AS dow,
                COUNT(*)::text AS c
           FROM visits
          WHERE started_at >= NOW() - INTERVAL '30 days'
          GROUP BY EXTRACT(DOW FROM started_at)
          ORDER BY EXTRACT(DOW FROM started_at)`
      );

      const t = today[0] ?? { total: '0', signed: '0', in_prog: '0' };
      const w = week[0]  ?? { total: '0', signed: '0', drafts: '0', errs: '0' };
      const p = perf[0]  ?? { avg_dur: null, avg_note: null };
      const pm = patientMix[0] ?? { unique_patients: '0', new_patients: '0' };

      const result: DashboardResponse = {
        todayCount:      Number(t.total),
        todaySigned:     Number(t.signed),
        todayInProgress: Number(t.in_prog),

        weekCount:  Number(w.total),
        weekSigned: Number(w.signed),
        weekDrafts: Number(w.drafts),
        weekErrors: Number(w.errs),

        avgDurationSecMonth: p.avg_dur ? Math.round(Number(p.avg_dur)) : null,
        avgNoteTimeSecMonth: p.avg_note ? Math.round(Number(p.avg_note)) : null,

        uniquePatientsMonth: Number(pm.unique_patients),
        newPatientsMonth:    Number(pm.new_patients),

        topReasons: reasons.map((r) => ({ reason: r.reason, count: Number(r.c) })),
        byDayOfWeek: dow.map((d) => ({ dow: Number(d.dow), count: Number(d.c) })),
      };
      return result;
    });
    res.json(out);
  } catch (err) { next(err); }
});
