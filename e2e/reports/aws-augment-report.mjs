/* AWS Comprehend Medical augment report (issue #57 §4b).
 *
 * Aggregates ICD-10 provenance over the last N visits so we can VERIFY the
 * cross-vendor augment is running in an environment, not assume it.
 *
 *   E2E_BASE_URL=https://scribe.fanoni.ai \
 *   OWNER_EMAIL=... OWNER_PASSWORD=... LIMIT=20 \
 *   node e2e/reports/aws-augment-report.mjs
 *
 * Output: per-visit table (code · confidence · source) + summary
 * distribution (%verified / %aws-only / %llm-only) + the health flags.
 * Provenance semantics per CLAUDE.md gotcha 18.
 */
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8088';
const EMAIL = process.env.OWNER_EMAIL ?? 'admin@fanoni.local';
const PASS = process.env.OWNER_PASSWORD;
const LIMIT = Math.min(200, Number(process.env.LIMIT ?? 20));
if (!PASS) { console.error('Set OWNER_PASSWORD'); process.exit(2); }

const j = (r) => r.json();
const { accessToken } = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASS }),
}).then(j);
const H = { Authorization: `Bearer ${accessToken}` };
const health = await fetch(`${BASE}/api/health/details`, { headers: H }).then(j);
const aug = health.pipeline?.comprehendMedicalAugment ?? {};
console.log(`comprehendMedicalAugment: active=${aug.active} configured=${aug.configured} region=${aug.region} minScore=${aug.minScore}`);

const { visits } = await fetch(`${BASE}/api/visits?limit=${LIMIT}`, { headers: H }).then(j);
const withSoap = visits.filter((v) => (v.soap?.icd10 ?? []).length > 0);

/* `source` is stamped by the Comprehend augment path; absent means the
 * augment was off for that visit OR the row predates provenance. */
const SRC = { 'llm+aws-comprehend-medical': 'VERIFIED', 'aws-comprehend-medical': 'AWS-ONLY', llm: 'LLM-ONLY', undefined: 'UNSTAMPED' };
const tally = {};
console.log(`\n${'VISIT'.padEnd(18)} ${'CODE'.padEnd(9)} ${'CONF'.padEnd(7)} SOURCE`);
for (const v of withSoap) {
  for (const c of v.soap.icd10) {
    const label = SRC[c.source] ?? c.source;
    tally[label] = (tally[label] ?? 0) + 1;
    console.log(`${v.id.padEnd(18)} ${c.code.padEnd(9)} ${(c.confidence ?? '—').padEnd(7)} ${label}`);
  }
}

const total = Object.values(tally).reduce((a, b) => a + b, 0);
console.log(`\n— summary over ${withSoap.length} coded visits (of ${visits.length} fetched), ${total} codes —`);
for (const [label, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${label.padEnd(10)} ${String(n).padStart(4)}  (${((n / total) * 100).toFixed(1)}%)`);
}
if (aug.active && total > 0 && !tally['VERIFIED'] && !tally['AWS-ONLY']) {
  console.error('\nWARNING: augment is active but no AWS-sourced codes in window — check worker logs for "comprehend" failures.');
  process.exit(1);
}
