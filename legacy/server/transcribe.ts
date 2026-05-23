import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';
import type WebSocket from 'ws';

const deepgram = createClient(process.env.DEEPGRAM_API_KEY ?? '');

export function handleTranscribe(ws: WebSocket): void {
  const dg = deepgram.listen.live({
    model: 'nova-2-medical',
    language: 'en-US',
    smart_format: true,
    interim_results: true,
    diarize: true,
    utterance_end_ms: 1200,
    vad_events: true,
  });

  dg.on(LiveTranscriptionEvents.Open, () => {
    ws.send(JSON.stringify({ type: 'ready' }));
  });

  dg.on(LiveTranscriptionEvents.Transcript, (data: any) => {
    const alt = data.channel?.alternatives?.[0];
    if (!alt) return;
    ws.send(JSON.stringify({
      type: 'transcript',
      isFinal: data.is_final,
      text: alt.transcript,
      speaker: alt.words?.[0]?.speaker ?? 0,
      start: data.start,
    }));
  });

  dg.on(LiveTranscriptionEvents.Error, (err: unknown) => {
    ws.send(JSON.stringify({ type: 'error', message: String(err) }));
  });

  dg.on(LiveTranscriptionEvents.Close, () => {
    ws.close();
  });

  ws.on('message', (chunk: Buffer) => {
    if (dg.getReadyState() === 1) {
      dg.send(chunk);
    }
  });

  ws.on('close', () => {
    try { dg.requestClose(); } catch { /* already closed */ }
  });
}
