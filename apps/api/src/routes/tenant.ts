/* Tenant settings — read + update the authenticated user's tenant.
 *
 * Tenants is NOT under RLS (it's global metadata + the auth lookup needs
 * cross-tenant access). We restrict writes to Owner/Admin via requireRole.
 */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AUDIO_RETENTION_BUCKET_CAP_DAYS } from '../lib/retention.js';
import { HttpError } from '../middleware/error.js';

export const tenantRouter = Router();
tenantRouter.use(requireAuth);

interface TenantRow {
  id: string;
  name: string;
  region: string;
  tz: string;
  documentation_language: 'en' | 'es' | 'zh' | 'vi' | 'tl' | 'ar' | 'fr' | 'patient';
  address: string | null;
  state_of_practice: string | null;
  consent_template: string | null;
  audio_retention_days: number;
  transcript_retention_days: number;
  include_citations: boolean;
  ambient_mode: boolean;
  created_at: string;
}

const TENANT_COLS = 'id, name, region, tz, documentation_language, address, state_of_practice, consent_template, audio_retention_days, transcript_retention_days, include_citations, ambient_mode, created_at';

function row2json(r: TenantRow) {
  return {
    id: r.id,
    name: r.name,
    region: r.region,
    timezone: r.tz,
    documentationLanguage: r.documentation_language,
    address: r.address,
    stateOfPractice: r.state_of_practice,
    consentTemplate: r.consent_template,
    audioRetentionDays:      r.audio_retention_days,
    transcriptRetentionDays: r.transcript_retention_days,
    /* #151 — formerly dead Settings toggles, now backed by real columns. */
    includeCitations:        r.include_citations,
    ambientMode:             r.ambient_mode,
    createdAt: r.created_at,
  };
}

tenantRouter.get('/', async (req, res, next) => {
  try {
    // #82 — all DB access goes through withTenant() (RLS-everywhere invariant),
    // even though `tenants` isn't itself RLS-protected. The explicit WHERE id is
    // kept as defense-in-depth so the row can only ever be the caller's tenant.
    const t = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<TenantRow>(
        `SELECT ${TENANT_COLS} FROM tenants WHERE id = $1`,
        [req.user!.tid],
      );
      return rows[0];
    });
    if (!t) throw new HttpError(404, 'not-found', 'Tenant not found');
    /* #150 — surface the runtime audio-retention cap so the UI dropdown
     * stays in lockstep with the GCS bucket lifecycle without duplicating
     * the constant. */
    res.json({ ...row2json(t), audioRetentionMaxDays: AUDIO_RETENTION_BUCKET_CAP_DAYS });
  } catch (err) { next(err); }
});

const UpdateInput = z.object({
  name:                    z.string().min(1).max(120).optional(),
  region:                  z.string().min(1).max(40).optional(),
  timezone:                z.string().min(1).max(40).optional(),
  documentationLanguage:   z.enum(['en','es','zh','vi','tl','ar','fr','patient']).optional(),
  address:                 z.string().max(500).nullable().optional(),
  stateOfPractice:         z.string().max(80).nullable().optional(),
  consentTemplate:         z.string().max(4000).nullable().optional(),
  // Bounded by the GCS bucket lifecycle floor. The cap lives in one place
  // (src/lib/retention.ts) so the API zod, the UI dropdown, and the bucket
  // lifecycle deploy script stay in lockstep — bumping it without also
  // raising the bucket lifecycle would make the consent text quote a
  // longer retention than GCS actually honors (gotcha #7). The CHECK
  // constraint in migration 010 allows up to 365 as future headroom for
  // per-tenant bucket lifecycles; the runtime contract is this cap.
  audioRetentionDays:      z.coerce.number().int().min(1).max(AUDIO_RETENTION_BUCKET_CAP_DAYS).optional(),
  transcriptRetentionDays: z.coerce.number().int().min(1).max(3650).optional(),
  /* #151 — formerly dead Settings toggles. */
  includeCitations:        z.boolean().optional(),
  ambientMode:             z.boolean().optional(),
});

tenantRouter.patch('/', requireRole('Owner','Admin'), async (req, res, next) => {
  try {
    const body = UpdateInput.parse(req.body);
    const fields: string[] = [];
    const params: unknown[] = [req.user!.tid];
    const push = (col: string, val: unknown) => { params.push(val); fields.push(`${col} = $${params.length}`); };
    if (body.name !== undefined)                  push('name', body.name);
    if (body.region !== undefined)                push('region', body.region);
    if (body.timezone !== undefined)              push('tz', body.timezone);
    if (body.documentationLanguage !== undefined) push('documentation_language', body.documentationLanguage);
    if (body.address !== undefined)               push('address', body.address);
    if (body.stateOfPractice !== undefined)       push('state_of_practice', body.stateOfPractice);
    if (body.consentTemplate !== undefined)       push('consent_template', body.consentTemplate);
    if (body.audioRetentionDays !== undefined)      push('audio_retention_days',      body.audioRetentionDays);
    if (body.transcriptRetentionDays !== undefined) push('transcript_retention_days', body.transcriptRetentionDays);
    if (body.includeCitations !== undefined)        push('include_citations',         body.includeCitations);
    if (body.ambientMode !== undefined)             push('ambient_mode',              body.ambientMode);

    if (fields.length === 0) {
      // No-op update — just return current row.
      const cur = await withTenant(req.user!.tid, async (client) => {
        const { rows } = await client.query<TenantRow>(
          `SELECT ${TENANT_COLS} FROM tenants WHERE id = $1`,
          [req.user!.tid],
        );
        return rows[0];
      });
      res.json(row2json(cur));
      return;
    }
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<TenantRow>(
        `UPDATE tenants SET ${fields.join(', ')} WHERE id = $1
         RETURNING ${TENANT_COLS}`,
        params,
      );
      return r.rows;
    });
    // HIPAA: clinic-config changes (retention, consent script, language)
    // must be in the audit trail. Log the field names changed, not values.
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'tenant.updated', targetKind: 'tenant', targetId: req.user!.tid,
      targetLabel: Object.keys(body).join(', '), outcome: 'success', req,
    });
    res.json(row2json(rows[0]));
  } catch (err) { next(err); }
});
