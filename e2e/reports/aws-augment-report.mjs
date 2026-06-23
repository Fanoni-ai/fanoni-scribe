/* AWS Comprehend Medical augment report (issue #57 §4b, AC-5/6/7).
 *
 * Aggregates ICD-10 provenance over the last N visits so we can VERIFY the
 * cross-vendor augment is running in an environment, not assume it.
 *
 *   E2E_BASE_URL=https://scribe.fanoni.ai \
 *   OWNER_EMAIL=... OWNER_PASSWORD=... LIMIT=20 \
 *   node e2e/reports/aws-augment-report.mjs [--json] [--out path]
 *
 * Output: per-visit table (visit · code · confidence · source) + summary
 * distribution (%verified / %aws-only / %llm-only / %unstamped) + the
 * health flags. With --json, prints the aggregate JSON instead of the
 * table. With --out path, writes the JSON aggregate to disk.
 *
 * Provenance semantics per CLAUDE.md gotcha 18. Aggregation logic is in
 * aws-augment-aggregate.mjs (unit-tested separately, TC-5).
 *
 * Exit codes:
 *   0 — report printed successfully (including empty-state, AC-7)
 *   1 — drift: augment.active && >0 coded visits && 0 AWS-touched codes
 *   2 — usage error (missing creds)
 */
import { writeFileSync } from 'node:fs';
import { aggregate, isDrift } from './aws-augment-aggregate.mjs';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8088';
const EMAIL = process.env.OWNER_EMAIL ?? 'admin@fanoni.local';
const PASS = process.env.OWNER_PASSWORD;
const LIMIT = Math.min(200, Number(process.env.LIMIT ?? 20));
if (!PASS) { console.error('Set OWNER_PASSWORD'); process.exit(2); }

const argv = process.argv.slice(2);
const wantJson = argv.includes('--json');
const outIdx = argv.indexOf('--out');
const outPath = outIdx >= 0 ? argv[outIdx + 1] : null;

const j = (r) => r.json();
const health = await fetch(`${BASE}/api/health`).then(j);
const aug = health.pipeline?.comprehendMedicalAugment ?? {};

const { accessToken } = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASS }),
}).then(j);
const H = { Authorization: `Bearer ${accessToken}` };

const { visits } = await fetch(`${BASE}/api/visits?limit=${LIMIT}`, { headers: H }).then(j);
const agg = aggregate(visits);

const reportJson = {
  base: BASE,
  augment: aug,
  ...agg,
  drift: isDrift(aug, agg),
  at: new Date().toISOString(),
};

if (outPath) writeFileSync(outPath, JSON.stringify(reportJson, null, 2));

if (wantJson) {
  console.log(JSON.stringify(reportJson, null, 2));
} else {
  console.log(`comprehendMedicalAugment: active=${aug.active} configured=${aug.configured} region=${aug.region} minScore=${aug.minScore}`);

  // AC-7 — explicit empty-state, not a silent zero-line dump.
  if (agg.visitsFetched === 0) {
    console.log('\nno visits found — nothing to report (exit 0).');
  } else if (agg.visitsWithCodes === 0) {
    console.log(`\nfetched ${agg.visitsFetched} visit(s) but none carry soap.icd10[] yet.`);
  } else {
    console.log(`\n${'VISIT'.padEnd(18)} ${'CODE'.padEnd(9)} ${'CONF'.padEnd(7)} SOURCE`);
    for (const r of agg.rows) {
      console.log(`${r.visitId.padEnd(18)} ${r.code.padEnd(9)} ${String(r.confidence ?? '—').padEnd(7)} ${r.label}`);
    }
    console.log(`\n— summary over ${agg.visitsWithCodes} coded visits (of ${agg.visitsFetched} fetched), ${agg.total} codes —`);
    for (const [label, n] of Object.entries(agg.tally).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${label.padEnd(10)} ${String(n).padStart(4)}  (${(agg.pct[label]).toFixed(1)}%)`);
    }
  }
}

if (isDrift(aug, agg)) {
  console.error('\nDRIFT: augment is active but no AWS-sourced codes in window — check worker logs for "comprehend" failures.');
  process.exit(1);
}
