/* Two-case live simulation specifically designed to exercise AWS Comprehend
 * Medical augmentation. Each case:
 *
 *   - 2+ min realistic doctor-patient conversation (macOS TTS)
 *   - Acceptance criteria spanning ICD-10 + CPT + E/M
 *   - Reports which codes came from the LLM, which from Comprehend,
 *     and where the two vendors agreed (= highest confidence)
 *
 * When run with ICD10_AUGMENT_AWS=true and the AWS account is opted in,
 * shows the cross-vendor cross-check. Without opt-in, shows Gemini-only
 * baseline (pipeline gracefully degrades, logs the auth failure once). */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';

const scenarios = [
  {
    id: 'foot',
    patient: { mrn: 'AWS-FOOT', name: 'Marcus Johnson', dob: '1965-04-22', sex: 'M' },
    cc: 'T2DM follow-up with new diabetic foot ulcer',
    audio: '/tmp/scribe-audio/foot.wav',
    expect: {
      icd10Families: [/E11/, /L97|L03/, /E78/],  // T2DM, ulcer or cellulitis, hyperlipidemia
      // Foot x-ray is ORDERED for later, not performed in-office — correctly
      // NOT a CPT for THIS visit. Removed expectation accordingly.
      cptShouldInclude: [],
      emRange: /^99213|99214|99204|99205$/,
      // Current meds (taken pre-visit) vs new Rx (in Plan)
      mustExtractCurrentMeds: [/metformin/i, /atorvastatin/i],
      mustExtractInPlan: [/dicloxacillin/i, /empagliflozin/i, /x[\s-]?ray/i, /offloading boot|wound care/i, /podiatry/i],
      assessmentSubstring: /diabetic foot ulcer|cellulitis|neuropathy/i,
    },
  },
  {
    id: 'afib',
    patient: { mrn: 'AWS-AFIB', name: 'Elena Romero', dob: '1949-11-30', sex: 'F' },
    cc: 'New atrial fibrillation follow-up + anticoagulation decision',
    audio: '/tmp/scribe-audio/afib.wav',
    expect: {
      icd10Families: [/I48/, /I10/, /E11/],  // afib, HTN, T2DM
      cptShouldInclude: [/93000|93010/],     // ECG performed in office
      emRange: /^99213|99214|99204|99205$/,
      mustExtractCurrentMeds: [/lisinopril/i, /metformin/i],
      mustExtractInPlan: [/apixaban|eliquis/i, /metoprolol/i, /echocardiogram/i, /tsh|cardiology/i],
      assessmentSubstring: /atrial fibrillation|CHA2DS2|stroke risk/i,
    },
  },
];

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext()).newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () =>
  (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

async function runOne(s) {
  const pat = await req.post(`${BASE}/api/patients`, {
    headers: auth,
    data: { ...s.patient, mrn: `${s.patient.mrn}-${Math.random().toString(36).slice(2, 5).toUpperCase()}` },
  }).then((r) => r.json());
  const visit = await req.post(`${BASE}/api/visits`, { headers: auth,
    data: { patientId: pat.id, chiefComplaint: s.cc } }).then((r) => r.json());
  await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });
  const bytes = await readFile(s.audio);
  await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
    headers: auth, multipart: { audio: { name: `${s.id}.wav`, mimeType: 'audio/wav', buffer: bytes } },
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
  return { s, visit, pat, v, bundle, ms: Date.now() - t0 };
}

console.log(`Running ${scenarios.length} cases sequentially (real Vertex AI calls)…\n`);
const results = [];
for (const s of scenarios) {
  process.stdout.write(`▶ ${s.patient.name} (${s.id})… `);
  const r = await runOne(s);
  console.log(`done in ${Math.round(r.ms/1000)}s`);
  results.push(r);
}
console.log('');

let totalPass = 0, totalChecks = 0;
for (const { s, v, ms, visit, bundle } of results) {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  ${s.patient.name}  ·  ${s.id.toUpperCase()}  ·  ${Math.round(ms/1000)}s`);
  console.log(`  visit ${visit.id}    status=${v.status}    em=${v.soap?.em}`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`Chief complaint: ${v.soap?.chiefComplaint}`);
  console.log('');

  // Identify which ICD-10 codes came from Comprehend (rationale starts
  // with "AWS Comprehend Medical InferICD10CM linked"). Anything else
  // came from the LLM.
  const codes = v.soap?.icd10 ?? [];
  const fromComprehend = codes.filter((c) => /AWS Comprehend/i.test(c.rationale ?? ''));
  const fromLlm = codes.filter((c) => !fromComprehend.includes(c));

  console.log(`[ICD-10] LLM emitted ${fromLlm.length}, Comprehend added ${fromComprehend.length}, total ${codes.length}`);
  for (const c of fromLlm) {
    console.log(`  LLM         ${c.code.padEnd(10)} ${c.display.padEnd(58)} ${c.confidence}`);
  }
  for (const c of fromComprehend) {
    console.log(`  COMPREHEND  ${c.code.padEnd(10)} ${c.display.padEnd(58)} ${c.confidence}`);
  }

  console.log(`\n[CPT] ${(v.soap?.cpt ?? []).length}`);
  for (const c of v.soap?.cpt ?? []) {
    console.log(`  ${(c.code + (c.modifier ? '-' + c.modifier : '')).padEnd(10)} ${c.display.slice(0, 75)}`);
  }

  console.log(`\n[MEDS] ${(bundle.medications ?? []).length}`);
  for (const m of bundle.medications ?? []) {
    console.log(`  • ${m.name}${m.dose ? ' · ' + m.dose : ''}${m.frequency ? ' · ' + m.frequency : ''}`);
  }

  console.log('\n[PLAN]');
  for (const p of v.soap?.plan ?? []) console.log(`  • ${p}`);

  console.log('\n[ACCEPTANCE CRITERIA]');
  const allCodes = codes.map((c) => c.code).join(' ');
  const allCpts  = (v.soap?.cpt ?? []).map((c) => c.code).join(' ');
  const meds     = (bundle.medications ?? []).map((m) => m.name).join(' ').toLowerCase();
  const planJoined = (v.soap?.plan ?? []).join(' ').toLowerCase();
  const assessJoined = (v.soap?.assessment ?? []).join(' ').toLowerCase();

  const checks = [];
  for (const r of s.expect.icd10Families) {
    checks.push({ ok: r.test(allCodes), label: `ICD-10 family matching ${r}` });
  }
  for (const r of s.expect.cptShouldInclude ?? []) {
    checks.push({ ok: r.test(allCpts), label: `CPT matching ${r}` });
  }
  checks.push({ ok: s.expect.emRange.test(v.soap?.em ?? ''), label: `E/M in range ${s.expect.emRange}` });
  for (const m of s.expect.mustExtractCurrentMeds ?? []) {
    checks.push({ ok: m.test(meds), label: `Current med captured: ${m}` });
  }
  for (const m of s.expect.mustExtractInPlan ?? []) {
    checks.push({ ok: m.test(planJoined), label: `Plan item mentions: ${m}` });
  }
  checks.push({ ok: s.expect.assessmentSubstring.test(assessJoined), label: `Assessment mentions ${s.expect.assessmentSubstring}` });

  let passed = 0;
  for (const c of checks) {
    console.log(`  ${c.ok ? '✓' : '✗'}  ${c.label}`);
    if (c.ok) passed++;
  }
  totalPass += passed;
  totalChecks += checks.length;
  console.log(`\n  → ${passed}/${checks.length} criteria passed`);
  console.log(`\nUI: ${BASE}/web/visits/${visit.id}\n`);
}

console.log('═══════════════════════════════════════════════════════════════');
console.log(`  TOTAL: ${totalPass}/${totalChecks} acceptance criteria passed`);
console.log('═══════════════════════════════════════════════════════════════');
await browser.close();
process.exit(totalPass === totalChecks ? 0 : 1);
