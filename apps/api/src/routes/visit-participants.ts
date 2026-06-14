/* Visit participants — declare every voice expected on the recording.
 *
 * Doctor + Patient are implicit: the pipeline falls back to them when no
 * participants are declared. The pre-visit setup screen adds the rest
 * (legal guardian, interpreter, nurse, family member, other provider) so
 * the transcribe step can label utterances correctly and the extract step
 * can attribute statements ("Per guardian, …" / "Per nurse, …").
 *
 * RLS-scoped — every read/write goes through withTenant().
 * Allowed before the visit is signed; we don't let providers edit the
 * roster after the note is locked.
 */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { ALL_SPEAKER_ROLES } from '../services/gemini.js';

export const visitParticipantsRouter = Router();
visitParticipantsRouter.use(requireAuth);

interface ParticipantRow {
  id: string;
  visit_id: string;
  role: string;
  name: string | null;
  relationship: string | null;
  lang: string | null;
  voice_sample_path: string | null;
  created_at: string;
}

function row2json(r: ParticipantRow) {
  return {
    id: r.id,
    visitId: r.visit_id,
    role: r.role,
    name: r.name,
    relationship: r.relationship,
    lang: r.lang,
    voiceSamplePath: r.voice_sample_path,
    createdAt: r.created_at,
  };
}

const RoleEnum = z.enum(ALL_SPEAKER_ROLES as [string, ...string[]]);

const CreateInput = z.object({
  role:         RoleEnum,
  name:         z.string().min(1).max(120).nullable().optional(),
  relationship: z.string().min(1).max(80).nullable().optional(),
  lang:         z.string().min(2).max(12).nullable().optional(), // BCP-47
});

/* GET /api/visits/:visitId/participants */
visitParticipantsRouter.get('/:visitId/participants', async (req, res, next) => {
  try {
    const list = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<ParticipantRow>(
        `SELECT id, visit_id, role, name, relationship, lang, voice_sample_path, created_at
           FROM visit_participants
          WHERE visit_id = $1
          ORDER BY
            CASE role
              WHEN 'DOCTOR'         THEN 1
              WHEN 'PATIENT'        THEN 2
              WHEN 'LEGAL_GUARDIAN' THEN 3
              WHEN 'INTERPRETER'    THEN 4
              WHEN 'NURSE'          THEN 5
              WHEN 'FAMILY_MEMBER'  THEN 6
              WHEN 'OTHER_PROVIDER' THEN 7
              ELSE 8
            END,
            created_at`,
        [req.params.visitId],
      );
      return rows;
    });
    res.json({ participants: list.map(row2json) });
  } catch (err) { next(err); }
});

/* POST /api/visits/:visitId/participants — add one. */
visitParticipantsRouter.post('/:visitId/participants', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = CreateInput.parse(req.body);
    const id = newId('vp');

    const result = await withTenant(req.user!.tid, async (client) => {
      // Verify the visit exists in this tenant + isn't signed.
      const { rows: vrows } = await client.query<{ status: string }>(
        'SELECT status FROM visits WHERE id = $1',
        [req.params.visitId],
      );
      const v = vrows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status === 'signed' || v.status === 'cancelled') {
        throw new HttpError(409, 'conflict', `Cannot edit participants on a ${v.status} visit`);
      }

      try {
        const { rows } = await client.query<ParticipantRow>(
          `INSERT INTO visit_participants
             (id, tenant_id, visit_id, role, name, relationship, lang)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, visit_id, role, name, relationship, lang, voice_sample_path, created_at`,
          [id, req.user!.tid, req.params.visitId, input.role,
           input.name ?? null, input.relationship ?? null, input.lang ?? null],
        );
        return rows[0];
      } catch (err) {
        // EXCLUDE constraint = duplicate DOCTOR or PATIENT for this visit.
        const msg = (err as Error).message || '';
        if (msg.includes('visit_participants_one_doctor_per_visit')) {
          throw new HttpError(409, 'conflict', 'This visit already has a DOCTOR. Remove the existing one first.');
        }
        if (msg.includes('visit_participants_one_patient_per_visit')) {
          throw new HttpError(409, 'conflict', 'This visit already has a PATIENT. Remove the existing one first.');
        }
        throw err;
      }
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.participant-added', targetKind: 'visit', targetId: req.params.visitId,
      outcome: 'success', req, meta: { role: input.role, participantId: id },
    });

    res.status(201).json(row2json(result));
  } catch (err) { next(err); }
});

/* DELETE /api/visits/:visitId/participants/:id */
visitParticipantsRouter.delete('/:visitId/participants/:id', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const deletedRole = await withTenant(req.user!.tid, async (client) => {
      const { rows: vrows } = await client.query<{ status: string }>(
        'SELECT status FROM visits WHERE id = $1',
        [req.params.visitId],
      );
      const v = vrows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status === 'signed' || v.status === 'cancelled') {
        throw new HttpError(409, 'conflict', `Cannot edit participants on a ${v.status} visit`);
      }

      const { rows } = await client.query<{ role: string }>(
        'DELETE FROM visit_participants WHERE id = $1 AND visit_id = $2 RETURNING role',
        [req.params.id, req.params.visitId],
      );
      if (rows.length === 0) throw new HttpError(404, 'not-found', 'Participant not found');
      return rows[0].role;
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.participant-removed', targetKind: 'visit', targetId: req.params.visitId,
      outcome: 'success', req, meta: { role: deletedRole, participantId: req.params.id },
    });

    res.json({ ok: true });
  } catch (err) { next(err); }
});
