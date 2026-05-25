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
                 'signed', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '50 minutes', 600,
                 $4, NOW())`,
        [
          id,
          req.user!.tid,
          input.patientId,
          req.user!.sub,
          input.chiefComplaint ?? null,
          input.soap ? JSON.stringify(input.soap) : null,
        ],
      );

      return { id };
    });

    res.status(201).json(visit);
  } catch (err) { next(err); }
});
