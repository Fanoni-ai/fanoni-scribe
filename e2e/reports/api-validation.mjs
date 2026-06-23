/* Full API-surface contract validation (issue #57 tooling).
 *
 * Exercises every primary endpoint against a RUNNING stack with positive
 * AND negative cases, asserting status codes + key response fields.
 * Read-write but self-contained: everything it creates is its own.
 *
 *   OWNER_PASSWORD=... node e2e/reports/api-validation.mjs
 *
 * Output: per-check PASS/FAIL matrix + summary; exit 1 on any FAIL.
 */
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8088';
const EMAIL = process.env.OWNER_EMAIL ?? 'admin@fanoni.local';
const PASS = process.env.OWNER_PASSWORD;
if (!PASS) { console.error('Set OWNER_PASSWORD'); process.exit(2); }

const results = [];
const check = (group, name, ok, detail = '') => {
  results.push({ group, name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${group}] ${name}${detail ? ` — ${detail}` : ''}`);
};
const j = (r) => r.json();
let TOKEN = '';
const req = (path, { method = 'GET', body, token = TOKEN, raw = false } = {}) =>
  fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(body && !raw ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });

const ts = Date.now().toString(36);

/* ── health ─────────────────────────────────────────────────────────── */
{
  const r = await req('/health', { token: '' });
  const h = await j(r);
  check('health', 'GET /health 200 ok+db', r.status === 200 && h.ok === true && h.db === true);
  check('health', 'public health is minimal', Object.keys(h).every((k) => ['ok', 'db', 'version'].includes(k)));
}

/* ── auth ───────────────────────────────────────────────────────────── */
{
  let r = await req('/auth/login', { method: 'POST', body: { email: EMAIL, password: 'wrong-password-123' }, token: '' });
  check('auth', 'login wrong password → 401', r.status === 401);
  r = await req('/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS }, token: '' });
  const login = await j(r);
  TOKEN = login.accessToken;
  check('auth', 'login → 200 + accessToken + user.role', r.status === 200 && !!TOKEN && !!login.user?.role);
  r = await req('/auth/me');
  const me = await j(r);
  check('auth', 'GET /auth/me → identity matches', r.status === 200 && me.email === EMAIL);
  r = await req('/patients', { token: '' });
  check('auth', 'no token → 401', r.status === 401);
  r = await req('/patients', { token: 'garbage.token.here' });
  check('auth', 'bad token → 401', r.status === 401);
  r = await req('/health/details');
  const details = await j(r);
  check('health', 'authenticated operational details present', r.status === 200 && !!details.pipeline?.gemini && !!details.pipeline?.comprehendMedicalAugment);
}

/* ── patients ───────────────────────────────────────────────────────── */
let patient, patient2;
{
  let r = await req('/patients', { method: 'POST', body: { mrn: `VAL-${ts}`, name: 'Val Idation', dob: '1980-01-15', sex: 'F', allergies: ['Penicillin'] } });
  patient = await j(r);
  check('patients', 'POST create → 201/200 + id', (r.status === 201 || r.status === 200) && !!patient.id);
  r = await req('/patients', { method: 'POST', body: { mrn: `VAL-${ts}`, name: 'Dup Mrn' } });
  check('patients', 'duplicate MRN → 409', r.status === 409, `got ${r.status}`);
  r = await req(`/patients/${patient.id}`);
  check('patients', 'GET by id → name+allergies', r.status === 200 && (await j(r)).allergies?.includes('Penicillin'));
  r = await req(`/patients?q=Val%20Idation`);
  check('patients', 'list ?q= name match', (await j(r)).patients?.some((p) => p.id === patient.id));
  r = await req(`/patients?q=VAL-${ts}`);
  check('patients', 'list ?q= MRN match', (await j(r)).patients?.some((p) => p.id === patient.id));
  r = await req(`/patients/${patient.id}`, { method: 'PATCH', body: { problems: ['Hypertension'] } });
  check('patients', 'PATCH problems persists', r.status === 200 && (await j(r)).problems?.includes('Hypertension'));
  r = await req('/patients/pat_doesnotexist');
  check('patients', 'GET unknown → 404', r.status === 404);
  patient2 = await req('/patients', { method: 'POST', body: { mrn: `VAL2-${ts}`, name: 'Second Subject' } }).then(j);
}

/* ── visits: lifecycle ──────────────────────────────────────────────── */
let visit;
{
  let r = await req('/visits', { method: 'POST', body: { patientId: patient.id, chiefComplaint: 'API validation visit', mode: 'dictate' } });
  visit = await j(r);
  check('visits', 'POST create (mode dictate) → 201 + in-progress', r.status === 201 && visit.status === 'in-progress' && visit.mode === 'dictate');
  r = await req('/visits', { method: 'POST', body: { patientId: 'pat_nope' } });
  check('visits', 'create w/ unknown patient → 404', r.status === 404);
  r = await req(`/visits/${visit.id}`);
  check('visits', 'GET by id → safetyAlerts array', Array.isArray((await j(r)).safetyAlerts));
  r = await req(`/visits/${visit.id}`, { method: 'PATCH', body: { mode: 'upload' } });
  check('visits', 'PATCH mode on in-progress → 200', r.status === 200 && (await j(r)).mode === 'upload');
  r = await req(`/visits?patientId=${patient.id}&limit=5`);
  check('visits', 'list ?patientId filter', (await j(r)).visits?.every((v) => v.patientId === patient.id));
  r = await req('/visits?status=signed&limit=3');
  check('visits', 'list ?status=signed filter', (await j(r)).visits?.every((v) => v.status === 'signed'));
  r = await req('/visits?limit=999');
  check('visits', 'limit over max → 400 (zod)', r.status === 400, `got ${r.status}`);
  r = await req(`/visits/${visit.id}/transcribe`, { method: 'POST' });
  check('visits', 'transcribe without audio → 4xx', r.status >= 400 && r.status < 500, `got ${r.status}`);
}

/* ── consent + participants ─────────────────────────────────────────── */
{
  let r = await req(`/visits/${visit.id}/consent`);
  check('consent', 'consentStatus before → signed=false', r.status === 200 && (await j(r)).signed === false);
  r = await req('/_test/sign-consent', { method: 'POST', body: { patientId: patient.id } });
  check('consent', '_test/sign-consent → ok', r.ok);
  r = await req(`/visits/${visit.id}/consent`);
  const cs = await j(r);
  check('consent', 'consentStatus after → signed=true + signers[]', cs.signed === true && Array.isArray(cs.signers));

  r = await req(`/visits/${visit.id}/participants`, { method: 'POST', body: { role: 'INTERPRETER', languageCode: 'es', displayName: 'Maria Interp' } });
  const part = r.ok ? await j(r) : null;
  check('participants', 'POST interpreter (es) → created', r.ok && (part?.id || part?.participant?.id), `status ${r.status}`);
  r = await req(`/visits/${visit.id}/participants`);
  const plist = await j(r);
  const parr = Array.isArray(plist) ? plist : plist.participants;
  check('participants', 'GET list includes interpreter', Array.isArray(parr) && parr.some((p) => p.role === 'INTERPRETER'));
}

/* ── visits: draft edit / sign / amend (seeded) ─────────────────────── */
let draft;
{
  let r = await req('/_test/visit-as-signed', { method: 'POST', body: {
    patientId: patient2.id, status: 'draft', chiefComplaint: 'Validation draft',
    soap: { chiefComplaint: 'Validation draft', hpi: 'HPI text.', ros: {}, exam: {}, assessment: ['A1'], plan: ['P1'], icd10: [{ code: 'I10', display: 'Essential hypertension', confidence: 'high', source: 'llm' }], cpt: [], em: '99212' },
  } });
  draft = await j(r);
  check('visits', 'seed draft helper → 201', r.status === 201 && !!draft.id);
  const soapPatch = { chiefComplaint: 'Validation draft', hpi: 'HPI text.', ros: {}, exam: {}, assessment: ['A1'], plan: ['P1'], icd10: [{ code: 'I10', display: 'Essential hypertension', confidence: 'high', source: 'llm', decision: 'accepted' }], cpt: [], em: '99212' };
  r = await req(`/visits/${draft.id}`, { method: 'PATCH', body: { soap: soapPatch } });
  const patched = await j(r);
  check('visits', 'PATCH soap decision persists + source intact', r.status === 200 && patched.soap.icd10[0].decision === 'accepted' && patched.soap.icd10[0].source === 'llm');
  r = await req(`/visits/${draft.id}/amend`, { method: 'POST', body: { soap: soapPatch, reason: 'no', changedSections: ['hpi'] } });
  check('visits', 'amend on DRAFT → 4xx (signed-only)', r.status >= 400, `got ${r.status}`);
  r = await req(`/visits/${draft.id}/sign`, { method: 'POST' });
  check('visits', 'sign draft → 200 + signedAt', r.status === 200 && !!(await j(r)).signedAt);
  r = await req(`/visits/${draft.id}/sign`, { method: 'POST' });
  check('visits', 'sign again → 409', r.status === 409);
  r = await req(`/visits/${draft.id}/amend`, { method: 'POST', body: { soap: soapPatch, reason: 'typo', changedSections: ['hpi'] } });
  check('visits', 'amend reason <5 chars → 400', r.status === 400, `got ${r.status}`);
  const amendedSoap = { ...soapPatch, hpi: 'HPI text, amended.' };
  r = await req(`/visits/${draft.id}/amend`, { method: 'POST', body: { soap: amendedSoap, reason: 'Corrected HPI wording', changedSections: ['hpi'] } });
  check('visits', 'amend valid → 200 + amendmentCount=1', r.status === 200 && (await j(r)).amendmentCount === 1);
  r = await req(`/visits/${draft.id}/amendments`);
  const am = await j(r);
  check('visits', 'amendments list → 1 entry w/ reason+priorSoap', am.amendments?.length === 1 && am.amendments[0].reason.includes('Corrected') && !!am.amendments[0].priorSoap);
}

/* ── safety block ───────────────────────────────────────────────────── */
{
  const r0 = await req('/_test/visit-as-signed', { method: 'POST', body: {
    patientId: patient.id, status: 'draft', chiefComplaint: 'Safety block check',
    soap: { chiefComplaint: 'Sore throat', hpi: 'x', ros: {}, exam: {}, assessment: ['Strep'], plan: ['Amoxicillin 500mg TID'], icd10: [], cpt: [], em: '' },
  } });
  const blocked = await j(r0);
  const r1 = await req(`/visits/${blocked.id}`);
  const bv = await j(r1);
  check('safety', 'allergy conflict → critical alert in payload', bv.safetyAlerts?.some((a) => a.severity === 'critical' && a.kind === 'allergy-conflict'));
  const r2 = await req(`/visits/${blocked.id}/sign`, { method: 'POST' });
  const body = await j(r2);
  check('safety', 'sign blocked → 409 safety-blocked + alerts', r2.status === 409 && body.error === 'safety-blocked', `got ${r2.status} ${body.error ?? ''}`);
  await req(`/visits/${blocked.id}/cancel`, { method: 'POST' });
}

/* ── visits: cancel ─────────────────────────────────────────────────── */
{
  const r = await req(`/visits/${visit.id}/cancel`, { method: 'POST' });
  check('visits', 'cancel in-progress → 200', r.status === 200);
  const r2 = await req(`/visits/${visit.id}`);
  check('visits', 'cancelled status reflected', (await j(r2)).status === 'cancelled');
}

/* ── team + invites ─────────────────────────────────────────────────── */
{
  let r = await req('/team');
  check('team', 'GET /team → members[] w/ roles', r.status === 200 && (await j(r)).team?.every((m) => !!m.role));
  r = await req('/team/invite', { method: 'POST', body: { email: `val-${ts}@example.com`, name: 'Val Invitee', role: 'Provider' } });
  const inv = r.ok ? await j(r) : {};
  check('team', 'POST invite → created', r.ok && !!(inv.invite?.id ?? inv.id), `status ${r.status}`);
  const invId = inv.invite?.id ?? inv.id;
  r = await req('/team/invite', { method: 'POST', body: { email: `val-${ts}@example.com`, name: 'Val Invitee', role: 'Provider' } });
  check('team', 'duplicate invite → 409', r.status === 409, `got ${r.status}`);
  r = await req('/team/invites');
  check('team', 'GET invites includes new', (await j(r)).invites?.some((i) => i.id === invId));
  r = await req(`/team/invites/${invId}/resend`, { method: 'POST' });
  check('team', 'resend invite → 200', r.status === 200);
  r = await req(`/team/invites/${invId}`, { method: 'DELETE' });
  check('team', 'cancel invite → 200', r.status === 200);
}

/* ── tenant settings ────────────────────────────────────────────────── */
{
  let r = await req('/tenant');
  const t = await j(r);
  check('tenant', 'GET /tenant → language + retention fields', r.status === 200 && !!t.documentationLanguage && typeof t.audioRetentionDays === 'number');
  r = await req('/tenant', { method: 'PATCH', body: { documentationLanguage: 'es' } });
  check('tenant', 'PATCH language=es → 200', r.status === 200 && (await j(r)).documentationLanguage === 'es');
  r = await req('/tenant', { method: 'PATCH', body: { documentationLanguage: 'xx' } });
  check('tenant', 'PATCH invalid language → 400', r.status === 400, `got ${r.status}`);
  r = await req('/tenant', { method: 'PATCH', body: { audioRetentionDays: 365 } });
  check('tenant', 'PATCH retention beyond bound → 400', r.status === 400, `got ${r.status}`);
  await req('/tenant', { method: 'PATCH', body: { documentationLanguage: t.documentationLanguage } }); // restore
}

/* ── audit ──────────────────────────────────────────────────────────── */
{
  let r = await req('/audit?limit=20');
  const a = await j(r);
  check('audit', 'GET /audit → events w/ actor+action', r.status === 200 && a.events?.length > 0 && !!a.events[0].action);
  check('audit', 'sign event recorded', a.events.some((e) => e.action === 'visit.signed'));
  check('audit', 'amend event recorded', a.events.some((e) => /amend/.test(e.action)));
  r = await req('/audit/export.csv');
  check('audit', 'export.csv → 200 text/csv', r.status === 200 && (r.headers.get('content-type') ?? '').includes('csv'));
}

/* ── templates ──────────────────────────────────────────────────────── */
{
  let r = await req('/templates');
  const list = await j(r);
  check('templates', 'GET /templates → list incl. community', r.status === 200 && list.templates?.length > 0);
  const community = list.templates.find((t) => !t.tenantId || t.scope === 'community' || t.isCommunity);
  r = await req('/templates', { method: 'POST', body: { name: `Val Template ${ts}`, category: 'custom', sections: [{ key: 'subjective', label: 'Subjective', type: 'text', prompt_hint: 'Patient-reported symptoms and history.' }] } });
  const created = r.ok ? await j(r) : {};
  check('templates', 'POST create → ok', r.ok && !!(created.template?.id ?? created.id), `status ${r.status}`);
  const tplId = created.template?.id ?? created.id;
  r = await req(`/templates/${tplId}`, { method: 'PATCH', body: { name: `Val Template ${ts} v2` } });
  check('templates', 'PATCH rename → 200', r.status === 200);
  r = await req(`/templates/${tplId}/duplicate`, { method: 'POST' });
  const dup = r.ok ? await j(r) : {};
  check('templates', 'duplicate → new id', r.ok && (dup.template?.id ?? dup.id) !== tplId, `status ${r.status}`);
  if (community) {
    r = await req(`/templates/${community.id}`, { method: 'PATCH', body: { name: 'hack' } });
    check('templates', 'PATCH community template → 403', r.status === 403, `got ${r.status}`);
  }
  r = await req('/templates/suggest', { method: 'POST', body: { chiefComplaint: 'Cough and fever', limit: 2 } });
  check('templates', 'suggest → suggestions[] (live Gemini)', r.status === 200 && Array.isArray((await j(r)).suggestions));
  r = await req(`/templates/${tplId}`, { method: 'DELETE' });
  check('templates', 'DELETE own template → 200', r.status === 200);
}

/* ── summary ────────────────────────────────────────────────────────── */
const fails = results.filter((x) => !x.ok);
const groups = [...new Set(results.map((x) => x.group))];
console.log(`\n${'═'.repeat(64)}`);
for (const g of groups) {
  const gr = results.filter((x) => x.group === g);
  console.log(`  ${g.padEnd(13)} ${gr.filter((x) => x.ok).length}/${gr.length}`);
}
console.log(`${'═'.repeat(64)}\n  ${fails.length === 0 ? 'ALL API CONTRACTS VALID' : `${fails.length} FAILURES`} — ${results.length} checks total`);
process.exit(fails.length === 0 ? 0 : 1);
