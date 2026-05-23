/* BullMQ worker entry point.
 *
 * Run as a separate container (see docker-compose 'worker' service / Cloud
 * Run worker service) so we can scale workers independently of the api.
 *
 *   node dist/worker.js
 *
 * Cloud Run startup probe expects the container to listen on $PORT within
 * a few seconds, so we open a tiny HTTP server that serves /health alongside
 * the BullMQ worker. The HTTP server is not exposed to user traffic — the
 * worker service runs with --ingress=internal in Cloud Run.
 */
import http from 'node:http';
import { env } from './env.js';
import { log } from './log.js';
import { startWorker } from './queue.js';

if (!env.REDIS_URL) {
  log.error('worker: REDIS_URL is required to run the worker');
  process.exit(1);
}

const w = startWorker();
log.info('worker: started', { concurrency: env.WORKER_CONCURRENCY });

/* Minimal HTTP server for Cloud Run health probes + BullMQ status surface.
 * Binds to $PORT (default 3001) on 0.0.0.0. */
const httpServer = http.createServer(async (req, res) => {
  if (req.url === '/health' || req.url === '/') {
    // Best-effort report on the worker. If startWorker() crashed, this still
    // returns 200 because the process is alive — the BullMQ worker handles
    // its own retries via job.attemptsMade.
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, role: 'worker' }));
    return;
  }
  res.writeHead(404).end();
});

httpServer.listen(env.PORT, () => {
  log.info('worker: http listening', { port: env.PORT });
});

function shutdown(signal: string) {
  log.info('worker: shutting down', { signal });
  httpServer.close();
  w.close()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
