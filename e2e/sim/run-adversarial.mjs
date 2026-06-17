/* Run every adversarial-*.scenario.mjs through the real pipeline (issue #77
 * Layer B). On-demand — needs a running stack, Gemini, and macOS `say`.
 *
 *   OWNER_PASSWORD=... node e2e/sim/run-adversarial.mjs
 *
 * Exits non-zero if any scenario fails. Each scenario is a child run of run.mjs.
 */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const scenariosDir = join(here, 'scenarios');
const scenarios = readdirSync(scenariosDir)
  .filter((f) => f.startsWith('adversarial-') && f.endsWith('.scenario.mjs'))
  .sort();

if (scenarios.length === 0) { console.error('no adversarial-*.scenario.mjs found'); process.exit(2); }
console.log(`Running ${scenarios.length} adversarial clinical scenarios:\n`);

const failures = [];
for (const f of scenarios) {
  console.log(`\n${'─'.repeat(60)}\n▶ ${f}\n${'─'.repeat(60)}`);
  const res = spawnSync('node', [join(here, 'run.mjs'), join(scenariosDir, f)], { stdio: 'inherit', env: process.env });
  if (res.status !== 0) failures.push(f);
}

console.log(`\n${'═'.repeat(60)}`);
console.log(`  ${failures.length === 0 ? 'ALL ADVERSARIAL SCENARIOS PASSED' : `${failures.length} FAILED: ${failures.join(', ')}`} — ${scenarios.length} total`);
process.exit(failures.length === 0 ? 0 : 1);
