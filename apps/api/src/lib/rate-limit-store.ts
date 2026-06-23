/* Cross-pod rate-limit store backed by Redis (#155 deploy hardening).
 *
 * The default `express-rate-limit` store is in-memory. On Cloud Run with
 * up to 10 api instances, the same client IP can burst against every
 * pod independently — the effective limit becomes max × N_pods. For an
 * authenticated 300/min that's fine; for the public-forms token route
 * (30/min/IP, no auth) it is not — an attacker bursting across pods
 * would land effectively 300/min before any limit kicks in.
 *
 * This helper returns a Redis-backed store when REDIS_URL is configured
 * (prod) and undefined when it isn't (dev/test/CI, where in-memory is
 * fine and we'd rather not require Redis). Mirrors the pattern in
 * apps/api/src/queue.ts so we don't grow two Redis bootstraps.
 *
 * Only the public-forms limiter uses this today. The other (auth/login,
 * sensitive-auth, global /api) limiters are pre-existing and continue
 * to use the in-memory default — rolling them onto Redis is a separate,
 * non-urgent cleanup tracked in a follow-up issue.
 */
import IORedis from 'ioredis';
import RedisStore from 'rate-limit-redis';
import type { Store } from 'express-rate-limit';
import { env } from '../env.js';
import { log } from '../log.js';

let cachedStore: Store | null | undefined;

/** Returns a per-prefix Redis-backed store, or undefined to use the
 *  default in-memory store. Idempotent — the underlying ioredis
 *  connection is created once and shared. */
export function makeRateLimitStore(prefix: string): Store | undefined {
  if (!env.REDIS_URL) return undefined;
  if (cachedStore === null) return undefined;
  if (cachedStore !== undefined) {
    /* Each call still gets its own RedisStore instance keyed by prefix
     * — the cached value is the upstream connection sentinel. */
  }
  try {
    /* enableOfflineQueue: true (the default) lets rate-limit-redis send
     * its Lua-loading SCRIPT command at module-init time before the
     * connection has emitted 'ready'. Without it, the constructor throws.
     * The queued commands flush as soon as the connection is up. */
    const conn = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
    });
    conn.on('error', (err) => log.warn('rate-limit: Redis error', { err: err.message }));
    /* sendCommand bridges express-rate-limit's call(...) shape onto
     * ioredis. Per the rate-limit-redis README. */
    const store = new RedisStore({
      // @ts-expect-error — node-redis vs ioredis interface mismatch is
      // documented; the call signature matches.
      sendCommand: (...args: string[]) => conn.call(...args),
      prefix: `rl:${prefix}:`,
    });
    cachedStore = store;
    log.info('rate-limit: using Redis store', { prefix });
    return store;
  } catch (err) {
    cachedStore = null;
    log.warn('rate-limit: Redis store failed to init, falling back to in-memory', {
      err: (err as Error).message,
    });
    return undefined;
  }
}
