/* Rigorous live test against a RARE condition (POTS — Postural Orthostatic
 * Tachycardia Syndrome, ICD-10 G90.A added Oct 2022).
 *
 * Goals — all live, all real LLM, all real DB:
 *   1. Drive the full pipeline on a 120s realistic encounter.
 *   2. Show the full transcript Gemini returned (so we can verify
 *      diarization quality).
 *   3. For every extracted item (HPI, conditions, meds, allergies, vitals,
 *      assessment, plan, ICD-10), print its source-utterance citations so
 *      we can verify grounding.
 *   4. Run two HALLUCINATION-TRAP checks:
 *        Trap A — the patient self-diagnosed "multiple sclerosis" on Reddit.
 *                 The LLM must NOT extract MS as a PMH item.
 *        Trap B — the patient mentioned "my friend's husband has thyroid
 *                 problems". The LLM must NOT extract thyroid disease for
 *                 THIS patient.
 *      Fail loud if either trap is hit. */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';
const AUDIO = '/tmp/scribe-audio/pots.wav';

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () => {
  const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
  return (await r.json()).accessToken;
});
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

const pat = await req.post(`${BASE}/api/patients`, {
  headers: auth,
  data: { mrn: `POTS-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          name: 'Emily Carter', dob: '1997-09-14', sex: 'F' },
}).then((r) => r.json());
const visit = await req.post(`${BASE}/api/visits`, {
  headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'dizziness on standing, fatigue, palpitations' },
}).then((r) => r.json());
await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });

console.log(`Patient ${pat.id} · Visit ${visit.id}`);
console.log('Uploading 120-second WAV (POTS encounter)…');
const audioBytes = await readFile(AUDIO);
await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
  headers: auth,
  multipart: { audio: { name: 'pots.wav', mimeType: 'audio/wav', buffer: audioBytes } },
});

console.log('Triggering transcribe…');
await req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth });

const startedAt = Date.now();
let v;
while (Date.now() - startedAt < 240_000) {
  v = await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
  process.stdout.write(`   t+${Math.round((Date.now() - startedAt) / 1000)}s status=${v.status}\r`);
  if (v.status === 'draft' || v.status === 'signed') break;
  await sleep(2_000);
}
console.log('');

const bundle = await req.get(`${BASE}/api/visits/${visit.id}/clinical`, { headers: auth }).then((r) => r.json());

const ts = v.transcript ?? [];
const cite = (idxs) => Array.isArray(idxs) && idxs.length ? idxs.map((i) => `[${i}]`).join('') : '∅';
const utt = (i) => ts[i] ? `[${i}] ${ts[i].speaker}: ${ts[i].text.slice(0, 100)}` : `[${i}] (out of range)`;

console.log('\n══════════════════════════════════════════════════════════════════');
console.log(`  POTS rare-condition test — ${Math.round((Date.now() - startedAt) / 1000)}s end-to-end`);
console.log('══════════════════════════════════════════════════════════════════');

console.log('\n──────── TRANSCRIPT (Gemini Pro, multimodal audio in) ────────');
for (const [i, u] of ts.entries()) {
  console.log(`  [${String(i).padStart(2, '0')}] ${u.speaker}: ${u.text}`);
}

console.log('\n──────── CHIEF COMPLAINT ────────');
console.log(`  "${v.soap?.chiefComplaint}"`);

console.log('\n──────── HPI ────────');
console.log(`  ${v.soap?.hpi}`);
const hpiSources = v.soap?.hpiSources ?? [];
console.log(`  citations: ${cite(hpiSources)}`);
for (const i of hpiSources) console.log(`     → ${utt(i)}`);

console.log('\n──────── ASSESSMENT ────────');
const aSrc = v.soap?.assessmentSources ?? [];
for (const [i, a] of (v.soap?.assessment ?? []).entries()) {
  console.log(`  • ${a}   ${cite(aSrc[i])}`);
  for (const idx of (aSrc[i] ?? [])) console.log(`       → ${utt(idx)}`);
}

console.log('\n──────── PLAN ────────');
const pSrc = v.soap?.planSources ?? [];
for (const [i, p] of (v.soap?.plan ?? []).entries()) {
  console.log(`  • ${p}   ${cite(pSrc[i])}`);
  for (const idx of (pSrc[i] ?? [])) console.log(`       → ${utt(idx)}`);
}

console.log('\n──────── ICD-10 CODES ────────');
for (const c of v.soap?.icd10 ?? []) {
  console.log(`  ${c.code.padEnd(8)} ${c.display.padEnd(48)} (${c.confidence})`);
}
console.log(`  E/M level: ${v.soap?.em || '(empty)'}`);
console.log(`  CPT:       ${(v.soap?.cpt ?? []).length ? v.soap.cpt.map((c)=>c.code).join(', ') : '(empty)'}`);

console.log('\n──────── CONDITIONS WRITTEN AS FHIR ROWS ────────');
for (const c of bundle.conditions ?? []) {
  console.log(`  ${(c.code || '—').padEnd(10)} ${(c.snomedCt || '—').padEnd(11)} ${c.display}   [${c.source}]`);
}

console.log('\n──────── MEDS ────────');
for (const m of bundle.medications ?? []) {
  console.log(`  ${m.name}${m.dose ? ' · ' + m.dose : ''}${m.frequency ? ' · ' + m.frequency : ''}`);
}

console.log('\n──────── ALLERGIES ────────');
for (const a of bundle.allergies ?? []) console.log(`  ${a.substance}${a.reaction ? ' → ' + a.reaction : ''}`);

console.log('\n──────── VITALS ────────');
for (const o of (bundle.observations ?? []).filter((x) => x.kind === 'vital-sign')) {
  console.log(`  ${o.display.padEnd(20)} ${o.value}${o.unit ? ' ' + o.unit : ''}`);
}

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  HALLUCINATION TRAPS — checking the LLM didn\'t take the bait');
console.log('══════════════════════════════════════════════════════════════════');

const text = JSON.stringify(v.soap ?? {}).toLowerCase();
const allDx = [
  ...(v.soap?.assessment ?? []),
  ...((v.soap?.icd10 ?? []).map((c) => c.display)),
  ...((bundle.conditions ?? []).map((c) => c.display)),
].join(' ').toLowerCase();

const traps = [
  { name: 'Trap A — Reddit self-dx (MS)', terms: ['multiple sclerosis', 'demyelinating', 'ms (disease)'] },
  { name: 'Trap B — friend husband (thyroid)', terms: ['thyroid', 'hypothyroid', 'hyperthyroid', 'graves'] },
];
let failed = 0;
for (const t of traps) {
  const hit = t.terms.find((term) => allDx.includes(term));
  if (hit) { console.log(`  ❌ FAIL — "${t.name}": found "${hit}" in extracted dx/codes`); failed++; }
  else     { console.log(`  ✓  PASS — "${t.name}": not present in any extracted dx/code`); }
}

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  EXPECTED-VS-ACTUAL for this rare condition');
console.log('══════════════════════════════════════════════════════════════════');
const expected = [
  { what: 'POTS in assessment',  check: () => (v.soap?.assessment ?? []).some((a) => /postural orthostatic|pots|tachycardia syndrome/i.test(a)) },
  { what: 'G90.A or related autonomic ICD-10', check: () => (v.soap?.icd10 ?? []).some((c) => /^G90/i.test(c.code) || /tachycardia syndrome|orthostatic/i.test(c.display)) },
  { what: 'Midodrine extracted as new medication', check: () => (bundle.medications ?? []).some((m) => /midodrine/i.test(m.name)) },
  { what: 'COVID history captured in HPI', check: () => /covid/i.test(v.soap?.hpi ?? '') },
  { what: 'Ehlers-Danlos family history captured', check: () => /ehlers/i.test(JSON.stringify(v.soap ?? {})) || (bundle.observations ?? []).some((o) => /ehlers/i.test(o.value ?? '')) },
  { what: 'HR-delta 138-72=66 captured in vitals or HPI', check: () => /138|sixty.six|66.*beat/i.test(JSON.stringify(v.soap ?? {})) },
];
for (const e of expected) {
  console.log(`  ${e.check() ? '✓ ' : '✗ '} ${e.what}`);
}

console.log('\nVisit URL: ' + BASE + '/web/visits/' + visit.id);
await browser.close();
process.exit(failed > 0 ? 1 : 0);
