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
import { replaceAudioObject } from '../services/audio-object-lifecycle.js';
import type { PoolClient } from 'pg';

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

    const rawDur = (req.body as { durationSec?: unknown } | undefined)?.durationSec;
    const n = rawDur == null || rawDur === '' ? NaN : Number(rawDur);
    const clientDurationSec = Number.isFinite(n) && n > 0 && n < 24 * 3600 ? Math.round(n) : null;

    const result = await replaceAudioObject<PoolClient>({
      runTransaction: (work) => withTenant(req.user!.tid, work),
      lockCurrent: async (client) => {
        const { rows } = await client.query<{ status: string; audio_path: string | null }>(
          `SELECT status, audio_path FROM visits WHERE id = $1 FOR UPDATE`,
          [req.params.visitId],
        );
        const visit = rows[0];
        if (!visit) throw new HttpError(404, 'not-found', 'Visit not found');
        if (!['in-progress', 'error'].includes(visit.status)) {
          throw new HttpError(409, 'conflict', `Cannot upload audio for visit in status "${visit.status}"`);
        }
        return visit.audio_path;
      },
      writeObject: () => storage.put(
        req.user!.tid, req.params.visitId, req.file!.buffer, req.file!.mimetype),
      persistPointer: async (client, stored) => {
        await client.query(
          `UPDATE visits
              SET audio_path = $1, audio_mime = $2, audio_bytes = $3, audio_sha256 = $4,
                  ended_at = NOW(),
                  duration_sec = COALESCE($6::int, duration_sec, EXTRACT(EPOCH FROM (NOW() - started_at))::int),
                  updated_at = NOW()
            WHERE id = $5`,
          [stored.path, req.file!.mimetype, stored.bytes, stored.sha256, req.params.visitId, clientDurationSec],
        );
      },
      removeObject: (path) => storage.remove(path),
      onCleanupError: (phase, error) => log.error('audio object cleanup failed', {
        phase, visitId: req.params.visitId, err: (error as Error).message,
      }),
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

    const size = await storage.size(audio.audio_path);
    res.setHeader('Content-Type', audio.audio_mime ?? 'audio/webm');
    // #102 — advertise Range support. Without it, Chromium's <audio> element
    // frequently fails to play (or plays silent) a streamed MediaRecorder
    // WebM/Opus blob that has no seekable duration cue.
    res.setHeader('Accept-Ranges', 'bytes');

    // A Range request asks for a byte window — honor it with a 206 so the
    // browser can seek. Audit only the opening request (start === 0 or a
    // full GET) so seeking doesn't flood the audit log with 'audio.played'.
    const rangeHeader = req.headers.range;
    const m = rangeHeader ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim()) : null;
    if (m) {
      let start: number;
      let end: number;
      if (m[1] === '' && m[2] !== '') {
        // suffix range `bytes=-N` → the LAST N bytes (RFC 7233 §2.1)
        const n = parseInt(m[2], 10);
        start = Math.max(0, size - n);
        end = size - 1;
      } else {
        start = m[1] ? parseInt(m[1], 10) : 0;
        end = m[2] ? parseInt(m[2], 10) : size - 1;
      }
      if (Number.isNaN(start)) start = 0;
      if (Number.isNaN(end) || end >= size) end = size - 1;
      if (start > end || start >= size) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
        return;
      }
      if (start === 0) {
        await writeAudit({
          tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
          action: 'audio.played', targetKind: 'visit', targetId: req.params.visitId,
          outcome: 'success', req,
        });
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      storage.stream(audio.audio_path, { start, end }).pipe(res);
      return;
    }

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'audio.played', targetKind: 'visit', targetId: req.params.visitId,
      outcome: 'success', req,
    });
    res.setHeader('Content-Length', String(size));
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
