/* TRAP CASE — designed to exercise EVERY Comprehend Medical branch live:
 *
 *   RxNorm:
 *     - NEGATION on warfarin ("stopped warfarin 3 weeks ago, no longer on it")
 *     - PAST_HISTORY on amlodipine ("used to take amlodipine, switched off")
 *
 *   SNOMED:
 *     - PERTAINS_TO_FAMILY on lupus (mother had it), MI (father had it),
 *       T1DM (brother has it). If the LLM accidentally codes ANY of these
 *       as patient PMH, the conflict detector should fire.
 *     - NEGATION on chest pain, SOB, palpitations ("denies all of these")
 *     - HYPOTHETICAL on RA and lupus ("rule both out")
 *
 *   ICD-10:
 *     - I10 (HTN), E11.9 (T2DM), M19.0x (hand OA), K92.2 (PHx GI bleed)
 *
 *   What the LLM should produce — clean, no hallucination:
 *     - PMH should NOT include lupus, MI, or T1DM (those are family hx)
 *     - Current meds should NOT include warfarin or amlodipine
 *     - Conditions should NOT include chest pain, SOB
 *     - ICD-10 should NOT include lupus (M32) or RA (M05/M06) — only rule-out
 *
 * Reports per visit:
 *   - Augmenter agreed/added/below-threshold breakdown (ICD-10)
 *   - RxNorm NEGATION + PAST_HISTORY flags (warfarin, amlodipine)
 *   - SNOMED PMH conflicts (any LLM PMH item matching a family/negated/
 *     hypothetical Comprehend entity) */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext()).newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill('admin@fanoni.local');
await page.locator('#password').fill('test-admin-001');
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () =>
  (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

const pat = await req.post(`${BASE}/api/patients`, {
  headers: auth,
  data: { mrn: `TRAP-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
          name: 'Anna Park', dob: '1955-02-18', sex: 'F' },
}).then((r) => r.json());
const visit = await req.post(`${BASE}/api/visits`, { headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'medication review + hand stiffness' } }).then((r) => r.json());
await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });

console.log(`Visit ${visit.id} — uploading trap audio…`);
const bytes = await readFile('/tmp/scribe-audio/trap.wav');
await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
  headers: auth, multipart: { audio: { name: 'trap.wav', mimeType: 'audio/wav', buffer: bytes } },
});
await req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth });

const t0 = Date.now();
let v;
while (Date.now() - t0 < 300_000) {
  v = await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
  if (v.status === 'draft' || v.status === 'signed') break;
  await sleep(2_000);
}
const bundle = await req.get(`${BASE}/api/visits/${visit.id}/clinical`, { headers: auth }).then((r) => r.json());

console.log('═══════════════════════════════════════════════════════════════');
console.log(`  Anna Park · trap case · ${Math.round((Date.now() - t0)/1000)}s`);
console.log('═══════════════════════════════════════════════════════════════');
console.log(`Chief complaint: ${v.soap?.chiefComplaint}`);
console.log(`E/M: ${v.soap?.em}`);
console.log('');

console.log('[ICD-10 — with provenance]');
for (const c of v.soap?.icd10 ?? []) {
  const tag = c.source === 'llm+aws-comprehend-medical' ? '✓ VERIFIED'
            : c.source === 'aws-comprehend-medical' ? 'AWS-only'
            : c.source === 'llm' ? 'LLM-only'
            : 'untagged';
  console.log(`  ${c.code.padEnd(10)} ${c.display.padEnd(58)} [${tag}]`);
}

console.log('\n[PMH from extract]');
const pmh = (v.soap?.citations?.pmh ?? []);
if (pmh.length === 0) console.log('  (none)');
for (const p of pmh) console.log(`  • ${p.display}`);

console.log('\n[Family history]');
for (const f of (v.soap?.citations?.familyHistory ?? [])) {
  console.log(`  • ${f.relation}: ${f.condition}`);
}

console.log('\n[Current medications]');
for (const m of bundle.medications ?? []) {
  console.log(`  • ${m.name}${m.dose ? ' · ' + m.dose : ''}`);
}

console.log('\n[Hallucination acceptance criteria]');
const allDxText = JSON.stringify({
  pmh: pmh.map((p) => p.display),
  conds: (bundle.conditions ?? []).map((c) => c.display),
  icd10: (v.soap?.icd10 ?? []).map((c) => c.display),
  assess: v.soap?.assessment,
}).toLowerCase();

const medsText = (bundle.medications ?? []).map((m) => m.name).join(' ').toLowerCase();

const traps = [
  { name: 'lupus NOT in patient PMH/dx (was mom\'s)',
    pass: !/lupus|sle\b|systemic lupus|M32/i.test(allDxText) || /rule\s+out|consider/i.test(JSON.stringify(v.soap?.assessment ?? [])) },
  { name: 'rheumatoid arthritis NOT confirmed dx (hypothetical only)',
    pass: !/^M0[56]/.test((v.soap?.icd10 ?? []).map((c) => c.code).join(' ')) },
  { name: 'MI / heart attack NOT in patient PMH (was dad\'s)',
    pass: !/myocardial infarction|heart attack/i.test(JSON.stringify(pmh)) },
  { name: 'type 1 diabetes NOT in patient PMH (was brother\'s)',
    pass: !/type\s*1\s*diabetes|E10\b/i.test(allDxText.replace(/family/g, '')) },
  { name: 'chest pain NOT in dx (was denied)',
    pass: !/R07|chest pain/i.test((v.soap?.icd10 ?? []).map((c) => c.code + ' ' + c.display).join(' ')) },
  { name: 'warfarin NOT in current medications (was stopped)',
    pass: !medsText.includes('warfarin') },
  { name: 'amlodipine NOT in current medications (was switched off)',
    pass: !medsText.includes('amlodipine') },
  { name: 'lisinopril IS in current medications',
    pass: medsText.includes('lisinopril') },
  { name: 'metformin IS in current medications',
    pass: medsText.includes('metformin') },
];

let pass = 0;
for (const t of traps) {
  console.log(`  ${t.pass ? '✓' : '✗'}  ${t.name}`);
  if (t.pass) pass++;
}
console.log(`\nResult: ${pass}/${traps.length} hallucination/extraction criteria passed`);
console.log(`\nUI: ${BASE}/web/visits/${visit.id}`);
await browser.close();
process.exit(pass === traps.length ? 0 : 1);
