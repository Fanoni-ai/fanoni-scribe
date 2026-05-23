/* Vitest setup — runs once before any test module is imported.
 *
 * env.ts validates `process.env` at import time and `process.exit(1)`s
 * if anything is missing. Unit tests don't actually hit the database /
 * JWT secrets — they just import modules that transitively load env.ts.
 * Supplying placeholder values here lets those imports succeed without
 * the tests needing a real .env file.
 */
process.env.DATABASE_URL       ??= 'postgres://test:test@localhost:5432/test';
process.env.JWT_ACCESS_SECRET  ??= 'a'.repeat(48);
process.env.JWT_REFRESH_SECRET ??= 'b'.repeat(48);
process.env.FRONTEND_ORIGIN    ??= 'http://localhost:8088';
process.env.NODE_ENV           ??= 'test';
