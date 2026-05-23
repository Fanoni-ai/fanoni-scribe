/* Idempotent seed.
 *
 *   - Creates the default tenant if absent.
 *   - Creates an Owner user if absent. Random password printed to stdout
 *     on first creation, never afterwards.
 *
 * Safe to run multiple times. Never overwrites existing data.
 */
import { randomBytes } from 'node:crypto';
import { adminPool as pool } from '../db.js';
// Seed runs as the bootstrap superuser so it can insert the very first
// tenant + owner without needing tenant context. The adminPool keeps
// BYPASSRLS so users/tenants writes go through cleanly even with RLS on.
import { hashPassword } from '../auth.js';
import { log } from '../log.js';

const DEFAULT_TENANT_ID = process.env.SEED_TENANT_ID ?? 'org-default';
const DEFAULT_TENANT_NAME = process.env.SEED_TENANT_NAME ?? 'Fanoni Health';
// Default seed tenant is a single-clinic US deployment. Region + timezone
// match a real Google Cloud Run + Eastern Time setup; states-of-practice
// is set later from the UI dropdown.
const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL ?? 'admin@fanoni.local';
const OWNER_NAME  = process.env.SEED_OWNER_NAME  ?? 'Site Administrator';

async function main() {
  await pool.query(
    `INSERT INTO tenants (id, name, region, tz)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO NOTHING`,
    [DEFAULT_TENANT_ID, DEFAULT_TENANT_NAME, 'us-central1', 'America/New_York'],
  );

  const existing = await pool.query<{ id: string }>(
    'SELECT id FROM users WHERE tenant_id = $1 AND email = $2',
    [DEFAULT_TENANT_ID, OWNER_EMAIL],
  );

  if (existing.rows.length > 0) {
    log.info('seed: owner already exists; nothing to do', { email: OWNER_EMAIL });
    await pool.end();
    return;
  }

  const password = process.env.SEED_OWNER_PASSWORD ?? randomBytes(12).toString('base64url');
  const hash = await hashPassword(password);
  const userId = 'usr_' + randomBytes(6).toString('hex');

  await pool.query(
    `INSERT INTO users (id, tenant_id, email, password_hash, name, role)
     VALUES ($1, $2, $3, $4, $5, 'Owner')`,
    [userId, DEFAULT_TENANT_ID, OWNER_EMAIL, hash, OWNER_NAME],
  );

  // Print credentials in a clear, easy-to-grep block. Production deploys
  // should set SEED_OWNER_PASSWORD via secrets manager so this never
  // prints a fresh random.
  process.stdout.write('\n');
  process.stdout.write('═══════════════════════════════════════════════════════════════\n');
  process.stdout.write(' Fanoni Scribe — initial owner created\n');
  process.stdout.write('───────────────────────────────────────────────────────────────\n');
  process.stdout.write(` Tenant:   ${DEFAULT_TENANT_NAME} (${DEFAULT_TENANT_ID})\n`);
  process.stdout.write(` Email:    ${OWNER_EMAIL}\n`);
  process.stdout.write(` Password: ${password}\n`);
  process.stdout.write('───────────────────────────────────────────────────────────────\n');
  process.stdout.write(' Save this password — it will not be printed again.\n');
  process.stdout.write(' Change it via /api/auth (password rotation lands PR 7).\n');
  process.stdout.write('═══════════════════════════════════════════════════════════════\n\n');

  log.info('seed: owner created', { email: OWNER_EMAIL, userId });
  await pool.end();
}

main().catch((err) => {
  log.error('seed failed', { err: (err as Error).message });
  process.exit(1);
});
