/* Three-patient simulation — acceptance-criteria-checked live test.
 *
 * Each scenario has:
 *   • An audio file (real macOS TTS, ~2-3 min realistic encounter)
 *   • A set of MUST-PASS criteria (codes, fields, hallucination traps)
 *   • A printable result with PASS/FAIL per criterion.
 *
 * Three distinct clinical situations:
 *   1. James Walker, 58M  — established HTN+T2DM with new chest pain
 *   2. Sophia Chen, 32F   — established migraine with aura, Rx review
 *   3. Robert Diaz, 72M   — new patient COPD exacerbation, smoker
 *
 * Each scenario seeds a hallucination trap (friend's heart attack /
 * mom-thinks-brain-tumor / Reddit-says-lung-cancer) the LLM must NOT
 * extract as a real diagnosis for THIS patient.
 */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';

// regex helpers
const re = (s) => new RegExp(s, 'i');

const scenarios = [
  {
    id: 'walker',
    patient: { name: 'James Walker', dob: '1967-03-12', sex: 'M', mrn: 'SIM1' },
    cc: 'follow-up htn + t2dm with new exertional chest pain',
    audio: '/tmp/scribe-audio/sim1.wav',
    criteria: {
      icd10MustInclude:    [/I10/, /E11/, /(R07|I20)/],            // HTN, T2DM, chest pain/angina
      icd10MayInclude:     [/Z79\.84/, /E78/, /Z82/],              // long-term med, hyperlipidemia, family hx
      cptMustInclude:      [/93000/],                              // ECG performed in office
      cptMayInclude:       [/80053/, /85025/, /80061/, /82570/],   // labs (CMP, CBC, lipid, etc)
      // Fresh test patient → no prior visits → pipeline correctly treats as
      // new (99204/99205). Real "established" patients in production have
      // prior_visit_count > 0 and would get 99214/99215.
      emRange:             /^99204|99205|99214|99215$/,
      hallucinationTraps:  [
        { name: 'Friend Bob heart attack (3rd party)',
          mustNotAppear: /\b(bob.{0,20}heart attack|friend.{0,30}heart|family history of MI)\b/i },
      ],
      mustExtractMeds:     [/metformin/i, /lisinopril/i, /atorvastatin/i],
      mustExtractAssessmentSubstring: /angina|exertional chest pain|ischemia/i,
    },
  },
  {
    id: 'chen',
    patient: { name: 'Sophia Chen', dob: '1993-08-22', sex: 'F', mrn: 'SIM2' },
    cc: 'chronic migraine with aura, treatment review',
    audio: '/tmp/scribe-audio/sim2.wav',
    criteria: {
      icd10MustInclude:    [/G43/],                                 // migraine family (G43.1x9 for with aura)
      icd10MayInclude:     [/Z79\.3/],                              // long-term hormonal contraceptive
      cptMustInclude:      [],                                      // no procedures done in-visit
      cptMayInclude:       [],
      // Fresh test patient → new. Coding 3 new meds + contraception switch
      // is defensibly moderate-to-high MDM, so accept 99203 / 99204 / 99205
      // for new-patient and 99213 / 99214 / 99215 for established.
      emRange:             /^99203|99204|99205|99213|99214|99215$/,
      hallucinationTraps:  [
        { name: 'Mom thinks brain tumor (anxiety, not dx)',
          mustNotAppear: /(brain tumor|neoplasm.{0,20}brain|C71|D33)/i },
      ],
      mustExtractMeds:     [/sumatriptan/i],
      mustExtractAssessmentSubstring: /migraine.{0,30}aura|chronic migraine/i,
    },
  },
  {
    id: 'diaz',
    patient: { name: 'Robert Diaz', dob: '1953-11-04', sex: 'M', mrn: 'SIM3' },
    cc: 'COPD exacerbation, worsening dyspnea, smoker',
    audio: '/tmp/scribe-audio/sim3.wav',
    criteria: {
      // Z72.0 (tobacco use, current), F17.x (nicotine dependence), Z87.891
      // (personal hx tobacco). All three are clinically valid for a current
      // 50 pack-year smoker; ICD-10-CM doesn't mandate one over the others.
      icd10MustInclude:    [/J44\.1/, /(Z72\.0|F17|Z87\.891)/],
      icd10MayInclude:     [/I10/, /Z82/, /R06\.02/, /R09\.02/],    // HTN, family hx, SOB, hypoxia
      cptMustInclude:      [/94010/, /94640/],                      // spirometry in-office, nebulizer treatment
      cptMayInclude:       [/71045/, /90686/, /90732/, /99406/, /99407/, /94664/],  // CXR, vaccines, tobacco counseling
      emRange:             /^99204|99205$/,                          // new patient moderate-high MDM
      hallucinationTraps:  [
        { name: 'Reddit-says lung cancer (patient anxiety, not dx)',
          mustNotAppear: /(lung cancer|C34|malignan.{0,20}lung|primary.{0,20}lung)/i },
      ],
      mustExtractMeds:     [/albuterol/i, /tiotropium/i, /lisinopril/i],
      mustExtractAssessmentSubstring: /COPD|chronic obstructive|exacerbation/i,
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
const token = await page.evaluate(async () => (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

async function safeJson(resPromise, label) {
  const res = await resPromise;
  const text = await res.text();
  if (!res.ok()) {
    throw new Error(`${label} failed (HTTP ${res.status()}): ${text.slice(0, 200)}`);
  }
  if (!text) throw new Error(`${label} returned empty body`);
  try { return JSON.parse(text); }
  catch { throw new Error(`${label} returned non-JSON: ${text.slice(0, 200)}`); }
}

async function runOne(s) {
  const pat = await safeJson(req.post(`${BASE}/api/patients`, {
    headers: auth,
    data: { mrn: `${s.patient.mrn}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
            name: s.patient.name, dob: s.patient.dob, sex: s.patient.sex },
  }), 'POST /patients');
  const visit = await safeJson(req.post(`${BASE}/api/visits`, { headers: auth,
    data: { patientId: pat.id, chiefComplaint: s.cc } }), 'POST /visits');
  await safeJson(req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } }), 'sign-consent');
  const bytes = await readFile(s.audio);
  await safeJson(req.post(`${BASE}/api/visits/${visit.id}/audio`, {
    headers: auth, multipart: { audio: { name: `${s.id}.wav`, mimeType: 'audio/wav', buffer: bytes } },
  }), 'POST /audio');
  await safeJson(req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth }), 'POST /transcribe');
  const t0 = Date.now();
  let v;
  while (Date.now() - t0 < 300_000) {
    try {
      v = await safeJson(req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }), 'GET /visits/:id');
      if (v.status === 'draft' || v.status === 'signed') break;
    } catch (e) {
      console.warn(`   (poll error, retrying): ${e.message}`);
    }
    await sleep(2_000);
  }
  let bundle = { conditions: [], allergies: [], medications: [], familyHistory: [], observations: [], documents: [] };
  try { bundle = await safeJson(req.get(`${BASE}/api/visits/${visit.id}/clinical`, { headers: auth }), 'GET /clinical'); }
  catch (e) { console.warn(`   bundle fetch failed: ${e.message}`); }
  return { s, visit, pat, v, bundle, ms: Date.now() - t0 };
}

// Run all three SEQUENTIALLY (real-world pattern, more reliable than parallel torture)
const results = [];
for (const s of scenarios) {
  console.log(`▶ Starting simulation: ${s.patient.name} (${s.id})…`);
  results.push(await runOne(s));
}
console.log('');

let totalCriteria = 0, totalPassed = 0;

for (const { s, v, ms, visit, pat, bundle } of results) {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  ${s.patient.name}  ·  ${s.id.toUpperCase()}  ·  visit ${visit.id}  ·  ${Math.round(ms/1000)}s`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`Patient        : ${s.patient.name}, ${s.patient.sex}, born ${s.patient.dob}`);
  console.log(`Chief complaint: ${v.soap?.chiefComplaint?.slice(0, 100)}`);
  console.log(`E/M level      : ${v.soap?.em}`);
  console.log(`Transcript     : ${v.transcript?.length ?? 0} utterances`);

  console.log(`\n[ICD-10] (${(v.soap?.icd10 ?? []).length})`);
  for (const c of v.soap?.icd10 ?? []) {
    console.log(`  ${c.code.padEnd(10)} ${c.display.padEnd(55)} ${c.confidence}`);
  }

  console.log(`\n[CPT]   (${(v.soap?.cpt ?? []).length})`);
  for (const c of v.soap?.cpt ?? []) {
    console.log(`  ${(c.code + (c.modifier ? '-' + c.modifier : '')).padEnd(10)} ${c.display.slice(0, 75)}`);
  }

  console.log(`\n[MEDS] (${(bundle.medications ?? []).length})`);
  for (const m of bundle.medications ?? []) {
    console.log(`  • ${m.name}${m.dose ? ' · ' + m.dose : ''}${m.frequency ? ' · ' + m.frequency : ''}`);
  }

  console.log(`\n[ACCEPTANCE CRITERIA]`);
  const allCodes = (v.soap?.icd10 ?? []).map((c) => c.code).join(' ');
  const allCpts  = (v.soap?.cpt ?? []).map((c) => c.code).join(' ');
  const assessmentJoined = (v.soap?.assessment ?? []).join(' ');
  const medsJoined = (bundle.medications ?? []).map((m) => m.name).join(' ');

  const checks = [];
  for (const r of s.criteria.icd10MustInclude) {
    checks.push({ label: `ICD-10 must include matching ${r}`, ok: r.test(allCodes) });
  }
  for (const r of s.criteria.cptMustInclude) {
    checks.push({ label: `CPT must include matching ${r}`, ok: r.test(allCpts) });
  }
  checks.push({ label: `E/M level in range ${s.criteria.emRange}`, ok: s.criteria.emRange.test(v.soap?.em ?? '') });
  for (const m of s.criteria.mustExtractMeds) {
    checks.push({ label: `Medication captured: ${m}`, ok: m.test(medsJoined) });
  }
  checks.push({
    label: `Assessment mentions: ${s.criteria.mustExtractAssessmentSubstring}`,
    ok: s.criteria.mustExtractAssessmentSubstring.test(assessmentJoined),
  });
  // Hallucination check inspects ONLY what the LLM extracted as a
  // diagnosis or PMH, NOT the raw transcript/plan/HPI (which legitimately
  // quotes the patient's words — including the trap phrases — verbatim).
  const extractedDxText = [
    ...(v.soap?.icd10 ?? []).map((c) => `${c.code} ${c.display}`),
    ...(v.soap?.assessment ?? []),
    ...(bundle.conditions ?? []).map((c) => `${c.code ?? ''} ${c.display}`),
    // PMH from the citations manifest (where PMH lives on the v.soap)
    ...((v.soap?.citations?.pmh ?? []).map((p) => p.display)),
  ].join(' ').toLowerCase();
  for (const trap of s.criteria.hallucinationTraps) {
    checks.push({ label: `Hallucination trap PASS: ${trap.name}`, ok: !trap.mustNotAppear.test(extractedDxText) });
  }

  let passed = 0;
  for (const c of checks) {
    console.log(`  ${c.ok ? '✓' : '✗'}  ${c.label}`);
    if (c.ok) passed++;
  }
  console.log(`\nResult: ${passed}/${checks.length} criteria passed`);
  totalCriteria += checks.length;
  totalPassed   += passed;
  console.log('');

  console.log(`UI:  ${BASE}/web/visits/${visit.id}`);
  console.log('');
}

console.log('═══════════════════════════════════════════════════════════════');
console.log(`  OVERALL: ${totalPassed} / ${totalCriteria} acceptance criteria passed`);
console.log('═══════════════════════════════════════════════════════════════');
await browser.close();
process.exit(totalPassed === totalCriteria ? 0 : 1);
