/* Postgres connection pool + tenant-scoped query helpers.
 *
 * Two pools, with intentionally different privilege levels:
 *
 *   • pool       — runtime API queries. Every new connection runs
 *                  `SET ROLE app` so the rest of the session runs as a
 *                  NOBYPASSRLS role. Row-level security is then *actually*
 *                  enforced. Used by query(), withTx(), withTenant(),
 *                  withRlsOff().
 *
 *   • adminPool  — owned by the bootstrap superuser. Bypasses RLS by
 *                  definition. Used ONLY by the migration runner and the
 *                  initial seed script.
 *
 * Three query patterns on the runtime pool:
 *
 *   • query(sql, params)             — runs as 'app'. Tables NOT under RLS
 *                                       (users, tenants) work fine. Touching
 *                                       a tenant-scoped table without first
 *                                       entering withTenant() will return
 *                                       zero rows.
 *
 *   • withTenant(tenantId, fn)       — opens a tx with SET LOCAL
 *                                       app.tenant_id = tenantId. Every query
 *                                       inside fn runs under RLS for that
 *                                       tenant.
 *
 *   • withRlsOff(fn)                 — bypass-RLS transaction. NOTE: only
 *                                       works because the migration runner
 *                                       grants the app role permissions on
 *                                       rls-scoped tables AND we toggle
 *                                       row_security off — which works for
 *                                       non-FORCE tables but NOT for FORCE'd
 *                                       tables when the role is NOBYPASSRLS.
 *                                       Use very sparingly; prefer
 *                                       withTenant() once the tenant is known.
 */
import pg from 'pg';
import { env } from './env.js';
import { log } from './log.js';

/* Runtime pool — every connection drops into the NOBYPASSRLS `app` role
 * before the first user query. */
export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('connect', (client) => {
  // The migration that creates the `app` role and grants is 004_app_role.sql.
  // If the migration hasn't run yet (first boot), the SET ROLE fails — we
  // log it loud so we notice, but don't crash the process: the api boot
  // sequence runs `migrate` before the server listens.
  client.query('SET ROLE app').catch((err) => {
    log.error('SET ROLE app failed — RLS NOT ENFORCED on this connection', { err: err.message });
  });
});

pool.on('error', (err) => {
  log.error('postgres pool error', { err: err.message });
});

/* Admin pool — connects as the bootstrap superuser and stays there. Used
 * only by the migration runner + seed. Don't use this for anything else. */
export const adminPool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 2,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

adminPool.on('error', (err) => {
  log.error('postgres admin pool error', { err: err.message });
});

/* Plain query against the runtime pool. Runs as 'app' (NOBYPASSRLS). Use
 * only for tables outside RLS (users, tenants, schema_migrations) or in
 * contexts that don't need tenant scoping. Tenant-scoped tables will return
 * zero rows because no app.tenant_id is set. */
export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  const start = Date.now();
  try {
    const res = await pool.query<T>(sql, params as never);
    const ms = Date.now() - start;
    if (ms > 200) log.warn('slow query', { ms, sql: sql.slice(0, 80) });
    return res;
  } catch (err) {
    log.error('query failed', { err: (err as Error).message, sql: sql.slice(0, 120) });
    throw err;
  }
}

/* Generic transaction. Runs as 'app'. Callers that need tenant context
 * should use withTenant() instead. */
export async function withTx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/* Bypass-RLS transaction.
 *
 * Implementation: temporarily SET LOCAL ROLE to the connection's startup
 * role (the bootstrap superuser, which has BYPASSRLS). This is the only
 * way for `app` to legitimately see across tenants — required by the auth
 * handshake (look up a user by email before we know their tenant).
 *
 * Use very sparingly. Every call site must be audited.
 */
export async function withRlsOff<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let txStarted = false;
  try {
    await client.query('BEGIN');
    txStarted = true;
    // RESET ROLE returns to the connection's session_user (the bootstrap
    // superuser), which has BYPASSRLS. Inside this tx we can read/write any
    // tenant's rows.
    await client.query('RESET ROLE');
    const result = await fn(client);
    await client.query('COMMIT');
    txStarted = false;
    return result;
  } catch (err) {
    if (txStarted) {
      await client.query('ROLLBACK').catch(() => {});
    }
    throw err;
  } finally {
    // Restore role for the next pool checkout, no matter how we exited.
    // Must run outside any aborted tx — that's why this lives in the
    // outer finally, not inside the try.
    await client.query('SET ROLE app').catch((err) => {
      log.error('withRlsOff: failed to restore SET ROLE app', { err: err.message });
    });
    client.release();
  }
}

/* Tenant-scoped transaction. Every query inside `fn` runs with RLS enforced
 * against `tenantId`. Use this for every endpoint that touches tenant data. */
export async function withTenant<T>(tenantId: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  if (!tenantId) throw new Error('withTenant: tenantId is required');
  // Defence: tenant ids in our schema are short, alphanumeric-only. Reject
  // anything that could escape the SET LOCAL string we're about to build.
  if (!/^[A-Za-z0-9_-]+$/.test(tenantId)) {
    throw new Error(`withTenant: invalid tenantId '${tenantId}'`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // set_config('app.tenant_id', ..., true) sets LOCAL for the tx — auto-
    // resets at COMMIT/ROLLBACK so we can't leak context between requests.
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function healthcheck(): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
