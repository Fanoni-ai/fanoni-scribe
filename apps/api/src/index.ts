import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { sessionsRouter } from './routes/sessions.js';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'fanoni-scribe-api' }));
app.use('/api/sessions', sessionsRouter);

const PORT = Number(process.env.PORT ?? 3001);
app.listen(PORT, () => console.log(`Fanoni Scribe API  http://localhost:${PORT}`));
