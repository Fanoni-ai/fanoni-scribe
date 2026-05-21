import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { soapRouter } from './soap.js';
import { handleTranscribe } from './transcribe.js';

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/api', soapRouter);

app.get('/api/health', (_req, res) => { res.json({ ok: true }); });

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/api/ws/transcribe' });
wss.on('connection', handleTranscribe);

const PORT = Number(process.env.PORT ?? 3001);
server.listen(PORT, () => {
  console.log(`Scribe server  http://localhost:${PORT}`);
});
