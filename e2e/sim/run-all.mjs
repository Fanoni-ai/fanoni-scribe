/* Run EVERY *.scenario.mjs through the real pipeline (issue #57 AC-4).
 *
 * On-demand — needs a running stack, Gemini, and macOS `say`. Each
 * scenario is a child run.mjs invocation; per-scenario exit codes are
 * collected and surfaced as PASS/FAIL.
 *
 *   OWNER_PASSWORD=... node e2e/sim/run-all.mjs           # every scenario
 *   OWNER_PASSWORD=... node e2e/sim/run-all.mjs adv       # prefix-filter
 *   node e2e/sim/run-all.mjs --list                       # just list ids
 *
 * Cost: each scenario burns one full pipeline run (+3 Comprehend ops if
 * ICD10_AUGMENT_AWS=true). Serialized to respect the 300/min /api limiter
 * and Vertex quota.
 */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const scenariosDir = join(here, 'scenarios');

const args = process.argv.slice(2);
const wantList = args.includes('--list');
const filter = args.find((a) => !a.startsWith('--'));

const all = readdirSync(scenariosDir).filter((f) => f.endsWith('.scenario.mjs')).sort();
const scenarios = filter ? all.filter((f) => f.startsWith(filter)) : all;

if (scenarios.length === 0) {
  console.error(`no scenarios matched${filter ? ` prefix "${filter}"` : ''}`);
  process.exit(2);
}

if (wantList) {
  for (const f of scenarios) console.log(f);
  process.exit(0);
}

console.log(`Running ${scenarios.length} scenario${scenarios.length === 1 ? '' : 's'}${filter ? ` (filter: ${filter})` : ''}:\n`);
const failures = [];
for (const f of scenarios) {
  console.log(`\n${'─'.repeat(60)}\n▶ ${f}\n${'─'.repeat(60)}`);
  const res = spawnSync('node', [join(here, 'run.mjs'), join(scenariosDir, f)], { stdio: 'inherit', env: process.env });
  if (res.status !== 0) failures.push(f);
}

console.log(`\n${'═'.repeat(60)}`);
console.log(`  ${failures.length === 0 ? 'ALL SCENARIOS PASSED' : `${failures.length} FAILED: ${failures.join(', ')}`} — ${scenarios.length} total`);
process.exit(failures.length === 0 ? 0 : 1);
