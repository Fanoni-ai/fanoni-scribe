/* Audio upload + transcribe-job endpoints. Every DB read/write is wrapped
 * in withTenant() so RLS enforces isolation.
 */
import { Router } from 'express';
import multer from 'multer';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { storage } from '../services/storage.js';
import { runTranscribePipeline } from '../services/pipeline.js';
import { enqueueTranscribe, isQueueEnabled } from '../queue.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { env } from '../env.js';
import { log } from '../log.js';

export const audioRouter = Router();
audioRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_AUDIO_MB * 1024 * 1024 },
});

audioRouter.post('/:visitId/audio', upload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, 'validation', 'No audio file');

    const result = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ status: string }>(
        `SELECT status FROM visits WHERE id = $1`,
        [req.params.visitId],
      );
      const v = rows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (!['in-progress', 'error'].includes(v.status)) {
        throw new HttpError(409, 'conflict', `Cannot upload audio for visit in status "${v.status}"`);
      }

      const stored = await storage.put(req.user!.tid, req.params.visitId, req.file!.buffer, req.file!.mimetype);

      await client.query(
        `UPDATE visits
            SET audio_path = $1, audio_mime = $2, audio_bytes = $3, audio_sha256 = $4,
                ended_at = NOW(),
                duration_sec = COALESCE(duration_sec, EXTRACT(EPOCH FROM (NOW() - started_at))::int),
                updated_at = NOW()
          WHERE id = $5`,
        [stored.path, req.file!.mimetype, stored.bytes, stored.sha256, req.params.visitId],
      );
      return stored;
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'audio.uploaded', targetKind: 'visit', targetId: req.params.visitId,
      outcome: 'success', req, meta: { bytes: result.bytes, sha256: result.sha256 },
    });

    res.status(201).json({ bytes: result.bytes, sha256: result.sha256 });
  } catch (err) { next(err); }
});

audioRouter.get('/:visitId/audio', async (req, res, next) => {
  try {
    const audio = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ audio_path: string | null; audio_mime: string | null }>(
        `SELECT audio_path, audio_mime FROM visits WHERE id = $1`,
        [req.params.visitId],
      );
      return rows[0] ?? null;
    });
    if (!audio) throw new HttpError(404, 'not-found', 'Visit not found');
    if (!audio.audio_path) throw new HttpError(404, 'not-found', 'No audio for this visit');

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'audio.played', targetKind: 'visit', targetId: req.params.visitId,
      outcome: 'success', req,
    });

    res.setHeader('Content-Type', audio.audio_mime ?? 'audio/webm');
    storage.stream(audio.audio_path).pipe(res);
  } catch (err) { next(err); }
});

audioRouter.post('/:visitId/transcribe', async (req, res, next) => {
  try {
    const visit = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ status: string; audio_path: string | null }>(
        `SELECT status, audio_path FROM visits WHERE id = $1`,
        [req.params.visitId],
      );
      return rows[0] ?? null;
    });
    if (!visit) throw new HttpError(404, 'not-found', 'Visit not found');
    if (!visit.audio_path) throw new HttpError(409, 'conflict', 'No audio uploaded yet');

    const actor = {
      visitId:   req.params.visitId,
      tenantId:  req.user!.tid,
      actorId:   req.user!.sub,
      actorName: req.user!.name,
    };

    if (isQueueEnabled()) {
      const jobId = await enqueueTranscribe(actor);
      log.info('transcribe: job enqueued', { visitId: actor.visitId, jobId });
      res.status(202).json({ status: 'processing', queued: true, jobId });
      return;
    }

    res.status(202).json({ status: 'processing', queued: false });
    runTranscribePipeline(actor)
      .catch((err) => log.error('pipeline (inline) crashed', { visitId: actor.visitId, err: (err as Error).message }));
  } catch (err) { next(err); }
});
