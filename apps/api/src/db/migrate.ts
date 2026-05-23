/* Migration runner. Idempotent — every run applies any pending migrations
 * in numeric order. Records applied versions in schema_migrations.
 *
 *   npm run migrate
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminPool as pool } from '../db.js';
import { log } from '../log.js';

// Migrations run on the admin pool — connections retain the bootstrap
// superuser role (BYPASSRLS) so DDL and policy bootstrap work end-to-end.

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(here, 'migrations');

interface Migration {
  version: number;
  name: string;
  sql: string;
}

function discover(): Migration[] {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  return files.map((f) => {
    const match = f.match(/^(\d+)_(.+)\.sql$/);
    if (!match) throw new Error(`Bad migration filename: ${f}`);
    return {
      version: Number(match[1]),
      name: match[2],
      sql: readFileSync(join(MIGRATIONS_DIR, f), 'utf8'),
    };
  });
}

async function ensureLedger() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function applied(): Promise<Set<number>> {
  const { rows } = await pool.query<{ version: number }>('SELECT version FROM schema_migrations');
  return new Set(rows.map((r) => r.version));
}

async function run() {
  await ensureLedger();
  const done = await applied();
  const all = discover();

  let count = 0;
  for (const m of all) {
    if (done.has(m.version)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // NOTE: do NOT set row_security = off here. The `scribe` user is not
      // BYPASSRLS, so PostgreSQL raises "query would be affected by row-level
      // security policy" instead of bypassing — the opposite of intended.
      // Migrations that need cross-tenant DML must structure it to avoid
      // touching FORCE RLS tables directly (or grant BYPASSRLS to the
      // migration user via ALTER ROLE scribe BYPASSRLS in Cloud SQL).
      await client.query(m.sql);
      await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [m.version, m.name]);
      await client.query('COMMIT');
      log.info('migration applied', { version: m.version, name: m.name });
      count++;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      log.error('migration failed', { version: m.version, name: m.name, err: (err as Error).message });
      process.exit(1);
    } finally {
      client.release();
    }
  }

  log.info(`migrations complete — ${count} applied, ${done.size + count} total`);
  await pool.end();
}

run().catch((err) => {
  log.error('migrate runner crashed', { err: (err as Error).message });
  process.exit(1);
});
