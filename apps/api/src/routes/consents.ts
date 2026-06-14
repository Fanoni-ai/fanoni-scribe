/* Tier 3.13 — annual evergreen consent.
 *
 *   GET    /api/visits/:visitId/consents       → required-signer status list
 *   POST   /api/visits/:visitId/consents       → record signature for ONE signer
 *   GET    /api/patients/:patientId/consents   → consent history for chart
 *   DELETE /api/patients/:patientId/consents/:id → revoke
 *
 * The legacy POST /api/visits/:visitId/consent (singular, in routes/visits.ts)
 * keeps working as a backward-compat shim that records the PATIENT slot
 * via this same store. Everything new should hit the plural endpoints. */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import {
  listConsentsForPatient,
  recordConsent,
  requiredSignersForVisit,
  revokeConsent,
  SIGNER_ROLES,
  type SignerRole,
} from '../services/consent-store.js';

export const consentsRouter = Router();
consentsRouter.use(requireAuth);

/* ── Visit-scoped endpoints ─────────────────────────────────────────────── */

consentsRouter.get('/visits/:visitId/consents', async (req, res, next) => {
  try {
    const result = await withTenant(req.user!.tid, async (client) => {
      const signers = await requiredSignersForVisit(client, req.params.visitId);
      const allSigned = signers.every((s) => s.status === 'active');
      return { signers, allSigned };
    });
    res.json(result);
  } catch (err) { next(err); }
});

const PostInput = z.object({
  /** 'patient' or a visit_participants.id. Tells the server which slot
   *  this signature is for. */
  signerKey:    z.string().min(1),
  signaturePng: z.string().regex(/^data:image\/png;base64,/),
  templateText: z.string().max(8000).optional(),
});

consentsRouter.post('/visits/:visitId/consents', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = PostInput.parse(req.body);
    const base64 = input.signaturePng.replace(/^data:image\/png;base64,/, '');
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.byteLength < 200) {
      throw new HttpError(400, 'validation', 'Signature appears empty');
    }

    const result = await withTenant(req.user!.tid, async (client) => {
      // Resolve signerKey → (patient_id, signer_role, signer_name)
      const { rows: vrows } = await client.query<{
        patient_id: string; patient_name: string; status: string;
      }>(
        `SELECT v.patient_id, p.name AS patient_name, v.status
           FROM visits v JOIN patients p ON p.id = v.patient_id
          WHERE v.id = $1`,
        [req.params.visitId],
      );
      const v = vrows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status === 'signed' || v.status === 'cancelled') {
        throw new HttpError(409, 'conflict', `Cannot record consent on a ${v.status} visit`);
      }

      let signerRole: SignerRole;
      let signerName: string | null;
      if (input.signerKey === 'patient') {
        signerRole = 'PATIENT';
        signerName = v.patient_name;
      } else {
        // Must be a visit_participants.id for THIS visit.
        const { rows: prows } = await client.query<{ role: string; name: string | null }>(
          `SELECT role, name FROM visit_participants
            WHERE id = $1 AND visit_id = $2`,
          [input.signerKey, req.params.visitId],
        );
        const p = prows[0];
        if (!p) throw new HttpError(404, 'not-found', 'Signer not found on this visit');
        if (!(SIGNER_ROLES as string[]).includes(p.role)) {
          // INTERPRETER/NURSE/OTHER_PROVIDER are exempt — refuse cleanly.
          throw new HttpError(400, 'validation', `Role ${p.role} is exempt from per-visit consent`);
        }
        signerRole = p.role as SignerRole;
        signerName = p.name ?? `${p.role.toLowerCase().replace('_', ' ')}`;
      }

      const rec = await recordConsent(client, req.user!.tid, {
        visitId:         req.params.visitId,
        patientId:       v.patient_id,
        signerRole,
        signerName,
        signaturePngB64: base64,
        signatureBytes:  bytes.byteLength,
        templateText:    input.templateText ?? null,
      });

      // Mirror to document_references so the FHIR / per-visit chart audit
      // story keeps working unchanged. Only on a fresh signature — when
      // re-using an existing annual consent we don't write a duplicate.
      if (!rec.fromExisting) {
        await client.query(
          `INSERT INTO document_references
             (id, tenant_id, patient_id, visit_id, kind, title, content, mime, bytes, source)
           VALUES ($1, $2, $3, $4, 'consent', $5, $6, 'image/png', $7, 'manual')`,
          [
            newId('doc'), req.user!.tid, v.patient_id, req.params.visitId,
            `Consent signature — ${signerRole}`,
            base64, bytes.byteLength,
          ],
        );
      }

      const refreshedSigners = await requiredSignersForVisit(client, req.params.visitId);
      return { consent: rec, signers: refreshedSigners, allSigned: refreshedSigners.every((s) => s.status === 'active') };
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: result.consent.fromExisting ? 'consent.reused-active' : 'visit.consent-signed',
      targetKind: 'visit', targetId: req.params.visitId,
      outcome: 'success', req,
      meta: { signerKey: input.signerKey, consentId: result.consent.consentId, validUntil: result.consent.validUntil },
    });

    res.status(201).json(result);
  } catch (err) { next(err); }
});

/* ── Patient-scoped endpoints (chart history + revoke + front-desk sign) ─ */

consentsRouter.get('/patients/:patientId/consents', async (req, res, next) => {
  try {
    const consents = await withTenant(req.user!.tid, async (client) => {
      return listConsentsForPatient(client, req.params.patientId);
    });
    res.json({ consents });
  } catch (err) { next(err); }
});

const PatientSignInput = z.object({
  signerRole:   z.enum(SIGNER_ROLES as [SignerRole, ...SignerRole[]]),
  signerName:   z.string().min(1).max(120),
  signaturePng: z.string().regex(/^data:image\/png;base64,/),
  templateText: z.string().max(8000).optional(),
});

consentsRouter.post('/patients/:patientId/consents', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = PatientSignInput.parse(req.body);
    const base64 = input.signaturePng.replace(/^data:image\/png;base64,/, '');
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.byteLength < 200) throw new HttpError(400, 'validation', 'Signature appears empty');

    const result = await withTenant(req.user!.tid, async (client) => {
      // Verify patient exists in this tenant.
      const { rows } = await client.query('SELECT id FROM patients WHERE id = $1', [req.params.patientId]);
      if (rows.length === 0) throw new HttpError(404, 'not-found', 'Patient not found');
      return recordConsent(client, req.user!.tid, {
        visitId:         null,
        patientId:       req.params.patientId,
        signerRole:      input.signerRole,
        signerName:      input.signerName,
        signaturePngB64: base64,
        signatureBytes:  bytes.byteLength,
        templateText:    input.templateText ?? null,
      });
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: result.fromExisting ? 'consent.reused-active' : 'consent.signed-out-of-visit',
      targetKind: 'patient', targetId: req.params.patientId,
      outcome: 'success', req,
      meta: { signerRole: input.signerRole, consentId: result.consentId, validUntil: result.validUntil },
    });

    res.status(201).json(result);
  } catch (err) { next(err); }
});

const RevokeInput = z.object({
  reason: z.string().max(500).optional(),
});

consentsRouter.delete('/patients/:patientId/consents/:id', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = RevokeInput.parse(req.body ?? {});
    const result = await withTenant(req.user!.tid, async (client) => {
      // Confirm the consent belongs to this patient inside this tenant.
      const { rows } = await client.query<{ patient_id: string }>(
        'SELECT patient_id FROM person_consents WHERE id = $1',
        [req.params.id],
      );
      const c = rows[0];
      if (!c) throw new HttpError(404, 'not-found', 'Consent not found');
      if (c.patient_id !== req.params.patientId) {
        throw new HttpError(404, 'not-found', 'Consent does not belong to this patient');
      }
      return revokeConsent(client, req.params.id, input.reason ?? null);
    });
    if (!result) throw new HttpError(409, 'conflict', 'Consent was already revoked');

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'consent.revoked', targetKind: 'patient', targetId: req.params.patientId,
      outcome: 'success', req,
      meta: { consentId: req.params.id, reason: input.reason ?? null },
    });

    res.json({ ok: true, revokedAt: result.revokedAt });
  } catch (err) { next(err); }
});
