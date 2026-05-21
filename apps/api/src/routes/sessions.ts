import { Router, Request, Response } from 'express';
import multer from 'multer';
import { v4 as uuid } from 'uuid';
import { uploadAudio, AUDIO_BUCKET } from '../services/s3.js';
import { startScribeJob, getJobStatus, parseClinicalDocument, parseTranscript } from '../services/healthscribe.js';
import type { Session, SoapNote } from '../types/index.js';

export const sessionsRouter = Router();

// In-memory store — swap for DB when ready
const sessions = new Map<string, Session>();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 500 * 1024 * 1024 } });

// POST /api/sessions — create session
sessionsRouter.post('/', (req: Request, res: Response) => {
  const { patientName, visitReason } = req.body as { patientName: string; visitReason?: string };
  if (!patientName?.trim()) {
    res.status(400).json({ error: 'patientName is required' });
    return;
  }
  const session: Session = {
    id: uuid(),
    patientName: patientName.trim(),
    visitReason: visitReason?.trim(),
    createdAt: new Date().toISOString(),
    status: 'recording',
  };
  sessions.set(session.id, session);
  res.status(201).json(session);
});

// GET /api/sessions/:id — get session status
sessionsRouter.get('/:id', (req: Request, res: Response) => {
  const session = sessions.get(req.params.id);
  if (!session) { res.status(404).json({ error: 'not found' }); return; }
  res.json(session);
});

// POST /api/sessions/:id/upload — upload audio, kick off HealthScribe
sessionsRouter.post('/:id/upload', upload.single('audio'), async (req: Request, res: Response) => {
  const session = sessions.get(req.params.id);
  if (!session) { res.status(404).json({ error: 'not found' }); return; }
  if (!req.file) { res.status(400).json({ error: 'audio file required' }); return; }

  session.status = 'uploading';

  try {
    const ext = req.file.mimetype.includes('webm') ? 'webm'
      : req.file.mimetype.includes('mp4') ? 'mp4'
      : req.file.mimetype.includes('ogg') ? 'ogg'
      : 'wav';
    const audioKey = `sessions/${session.id}/audio.${ext}`;
    const audioUri = await uploadAudio(audioKey, req.file.buffer, req.file.mimetype);
    session.audioKey = audioKey;
    session.status = 'processing';

    const jobName = `fanoni-${session.id}`;
    session.jobName = jobName;
    await startScribeJob(jobName, audioUri);

    res.json({ sessionId: session.id, jobName, status: 'processing' });
  } catch (err) {
    session.status = 'failed';
    session.error = String(err);
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/sessions/:id/poll — poll HealthScribe job, fetch results when done
sessionsRouter.get('/:id/poll', async (req: Request, res: Response) => {
  const session = sessions.get(req.params.id);
  if (!session) { res.status(404).json({ error: 'not found' }); return; }
  if (!session.jobName) { res.status(400).json({ error: 'no job started' }); return; }

  try {
    const { status, transcriptUri, clinicalDocUri, failureReason } = await getJobStatus(session.jobName);

    if (status === 'COMPLETED' && transcriptUri && clinicalDocUri) {
      const [transcript, note] = await Promise.all([
        parseTranscript(transcriptUri),
        parseClinicalDocument(clinicalDocUri),
      ]);
      session.transcript = transcript;
      session.note = note;
      session.status = 'completed';
    } else if (status === 'FAILED') {
      session.status = 'failed';
      session.error = failureReason ?? 'HealthScribe job failed';
    }

    res.json({ status: session.status, healthscribeStatus: status, note: session.note, transcript: session.transcript });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// PUT /api/sessions/:id/note — save edited note
sessionsRouter.put('/:id/note', (req: Request, res: Response) => {
  const session = sessions.get(req.params.id);
  if (!session) { res.status(404).json({ error: 'not found' }); return; }
  session.note = req.body as SoapNote;
  res.json({ ok: true });
});
