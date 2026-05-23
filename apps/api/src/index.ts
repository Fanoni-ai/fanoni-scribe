/* Entry point. */
import { env } from './env.js';
import { createApp } from './server.js';
import { log } from './log.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  log.info('api listening', { port: env.PORT, env: env.NODE_ENV });
});

function shutdown(signal: string) {
  log.info('shutting down', { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
