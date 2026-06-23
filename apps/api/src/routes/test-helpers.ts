/* Test-only helpers — DEV/TEST ONLY. Never mounted in production.
 *
 * Mounted by server.ts only when env.NODE_ENV !== 'production'. The
 * boot guard in env.ts already refuses production with the wrong email
 * adapter; this is the equivalent guard for test scaffolding. If you
 * see /api/_test/* responding in production, something is very wrong.
 *
 * Why this exists:
 *   The Playwright e2e for visit amendments needs a signed visit to
 *   click "Edit & re-sign" on. Going through the real audio + Gemini
 *   pipeline costs money and is non-deterministic; manually flipping
 *   status via psql from Playwright is brittle. This route gives the
 *   spec a single API call that seeds a fully-signed visit with known
 *   SOAP content, scoped to the caller's tenant via the auth context.
 */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { newId } from '../lib/id.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

export const testHelpersRouter = Router();
testHelpersRouter.use(requireAuth);

/* POST /api/_test/visit-as-signed
 *
 * Atomically: creates a visit for `patientId` (in caller's tenant), attaches
 * the provided SOAP + chiefComplaint, marks it signed by the caller. Returns
 * the new visit id.
 *
 * The whole thing runs inside withTenant() so RLS still enforces tenant
 * isolation — callers can't seed visits in tenants they don't own.
 */
const SeedSignedInput = z.object({
  patientId: z.string().min(1),
  chiefComplaint: z.string().optional(),
  /* Free-form SOAP shape — the schema is enforced by visit detail rendering,
   * not at write time. Tests pass whatever shape they want to drive the UI. */
  soap: z.record(z.string(), z.unknown()).optional(),
  /* 'draft' seeds an unsigned note (signed_by/signed_at NULL) so specs can
   * exercise the review-and-sign flow; default stays 'signed'. */
  status: z.enum(['signed', 'draft']).optional().default('signed'),
});

testHelpersRouter.post('/visit-as-signed', async (req, res, next) => {
  try {
    const input = SeedSignedInput.parse(req.body);
    const id = newId('vst');

    const visit = await withTenant(req.user!.tid, async (client) => {
      // verify the patient is in this tenant (RLS returns zero rows otherwise)
      const { rows: prows } = await client.query<{ id: string }>(
        'SELECT id FROM patients WHERE id = $1',
        [input.patientId],
      );
      if (prows.length === 0) throw new HttpError(404, 'not-found', 'Patient not found in tenant');

      // Insert the visit directly as signed — bypasses the in-progress →
      // processing → draft → signed state machine. Acceptable here because
      // this route is non-production only.
      await client.query(
        `INSERT INTO visits
           (id, tenant_id, patient_id, provider_id,
            chief_complaint, soap,
            status, started_at, ended_at, duration_sec,
            signed_by, signed_at)
         VALUES ($1, $2, $3, $4,
                 $5, $6::jsonb,
                 $7, NOW() - INTERVAL '1 hour', NOW() - INTERVAL '50 minutes', 600,
                 CASE WHEN $7 = 'signed' THEN $4 END,
                 CASE WHEN $7 = 'signed' THEN NOW() END)`,
        [
          id,
          req.user!.tid,
          input.patientId,
          req.user!.sub,
          input.chiefComplaint ?? null,
          input.soap ? JSON.stringify(input.soap) : null,
          input.status,
        ],
      );

      return { id };
    });

    res.status(201).json(visit);
  } catch (err) { next(err); }
});

/* POST /api/_test/sign-consent
 *
 * Records a patient consent (annual evergreen) for the given patientId so
 * the recording page's consent-gate passes. The real consent flow goes
 * through services/consent-store.ts with a base64 PNG signature; we bypass
 * that and seed person_consents directly. Tenant-scoped via withTenant().
 */
const SeedConsentInput = z.object({
  patientId: z.string().min(1),
});

testHelpersRouter.post('/sign-consent', async (req, res, next) => {
  try {
    const input = SeedConsentInput.parse(req.body);
    const id = 'pc_' + Math.random().toString(36).slice(2, 14);

    await withTenant(req.user!.tid, async (client) => {
      // Fetch the patient name — requiredSignersForVisit() builds the patient
      // slot with `signerName = patient.name`, and the active-consent lookup
      // does `signer_name IS NOT DISTINCT FROM <slot.signerName>`. The seeded
      // consent must use the same name or the gate stays closed.
      const p = await client.query<{ id: string; name: string }>(
        'SELECT id, name FROM patients WHERE id = $1',
        [input.patientId],
      );
      if (p.rows.length === 0) throw new HttpError(404, 'not-found', 'Patient not found in tenant');

      // Insert a person_consents row valid for 1 year. Columns per migration 009:
      //   signer_role / signer_name / signature_png_b64 / signature_bytes /
      //   template_text / signed_at / valid_until.
      await client.query(
        `INSERT INTO person_consents
           (id, tenant_id, patient_id,
            signer_role, signer_name,
            signature_png_b64, signature_bytes, template_text,
            signed_at, valid_until)
         VALUES ($1, $2, $3,
                 'PATIENT', $4,
                 'iVBORw0KGgo=', 8, 'Auto-signed by test helper.',
                 NOW(), NOW() + INTERVAL '365 days')`,
        [id, req.user!.tid, input.patientId, p.rows[0].name],
      );
    });

    res.status(201).json({ id });
  } catch (err) { next(err); }
});

/* POST /api/_test/seed-user
 *
 * Idempotently create (or update the password of) a user in the caller's
 * tenant with a given role. Used by e2e specs that need to log in as a
 * non-Owner role (e.g. Reviewer for #147). Production never mounts this
 * router (server.ts gates on NODE_ENV != production), so the obvious
 * "this is an account-takeover endpoint" concern is contained to dev/CI.
 */
import { hashPassword } from '../auth.js';

const SeedUserInput = z.object({
  email:    z.string().email().max(254),
  password: z.string().min(8).max(200),
  name:     z.string().min(2).max(120),
  role:     z.enum(['Owner', 'Admin', 'Provider', 'Reviewer']),
});

testHelpersRouter.post('/seed-user', async (req, res, next) => {
  try {
    const input = SeedUserInput.parse(req.body);
    const hash = await hashPassword(input.password);
    const newId = 'usr_' + Math.random().toString(36).slice(2, 14);

    const userId = await withTenant(req.user!.tid, async (client) => {
      /* ON CONFLICT (tenant_id, email) — the unique constraint from
       * migration 001 — updates the password hash + role so a spec can
       * reset the user between runs. Name is preserved when not provided. */
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO users (id, tenant_id, email, password_hash, name, role)
         VALUES ($1, $2, lower($3), $4, $5, $6)
         ON CONFLICT (tenant_id, email)
         DO UPDATE SET password_hash = EXCLUDED.password_hash,
                       role          = EXCLUDED.role,
                       name          = COALESCE(users.name, EXCLUDED.name)
         RETURNING id`,
        [newId, req.user!.tid, input.email, hash, input.name, input.role],
      );
      return rows[0]!.id;
    });

    res.status(201).json({ id: userId, email: input.email, role: input.role });
  } catch (err) { next(err); }
});
