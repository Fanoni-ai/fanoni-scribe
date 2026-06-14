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
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { env } from '../env.js';
import { log } from '../log.js';

export const audioRouter = Router();
audioRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_AUDIO_MB * 1024 * 1024 },
});

/* #70 — the client-supplied Content-Type is not trustworthy. Sniff the file's
 * magic bytes and accept only real audio/video-audio containers. Prevents a
 * caller from smuggling, e.g., an HTML/SVG/script payload past the pipeline +
 * storage by mislabelling it as audio/wav. */
function isAudioBuffer(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const ascii = (start: number, len: number) => buf.toString('latin1', start, start + len);
  // WAV / AVI (RIFF container) — bytes 8..12 must be 'WAVE'.
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return true;
  // OGG / Opus.
  if (ascii(0, 4) === 'OggS') return true;
  // FLAC.
  if (ascii(0, 4) === 'fLaC') return true;
  // MP3: ID3 tag, or a frame sync (0xFF 0xEn/0xFn).
  if (ascii(0, 3) === 'ID3') return true;
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // MP4 / M4A / 3GP: 'ftyp' box at offset 4.
  if (ascii(4, 4) === 'ftyp') return true;
  // WebM / Matroska (EBML header).
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  // AIFF (FORM....AIFF).
  if (ascii(0, 4) === 'FORM' && ascii(8, 4).startsWith('AIF')) return true;
  // AMR.
  if (ascii(0, 5) === '#!AMR') return true;
  return false;
}

audioRouter.post('/:visitId/audio', requireRole('Owner', 'Admin', 'Provider'), upload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, 'validation', 'No audio file');
    // #70 — validate the actual bytes, not the client-claimed Content-Type.
    if (!isAudioBuffer(req.file.buffer)) {
      throw new HttpError(415, 'unsupported-media-type', 'Uploaded file is not a recognized audio format');
    }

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

audioRouter.post('/:visitId/transcribe', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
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
