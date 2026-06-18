/* Adversarial / fake-scenario probes — Layer A (issue #77).
 *
 * The contract validator (api-validation.mjs) proves the happy path works. This
 * proves the system correctly REJECTS hostile/garbage/out-of-scope input — the
 * other half of trust. Every check asserts the *response to a wrong thing*.
 *
 *   OWNER_PASSWORD=... node e2e/reports/adversarial.mjs
 *
 * Runs against a RUNNING stack. Self-contained: only reads + forges. Exit 1 on
 * any FAIL. JWTs are forged locally (no real secret needed — every forgery must
 * be rejected regardless of the server's signing key).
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
// Token-dependent probes are skipped (not failed) when no baseline login is
// available — so the no-auth security probes still run anywhere.
const skip = (group, name, reason) => {
  results.push({ group, name, ok: true, skipped: true });
  console.log(`SKIP  [${group}] ${name} — ${reason}`);
};
const j = async (r) => { try { return await r.json(); } catch { return {}; } };
const txt = async (r) => { try { return await r.text(); } catch { return ''; } };
let TOKEN = '';
const req = (path, { method = 'GET', body, token = TOKEN, raw = false, headers = {} } = {}) =>
  fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(body && !raw ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });

/* ── local JWT forgery (no real secret) ─────────────────────────────────── */
const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const nowSec = () => Math.floor(Date.now() / 1000);
const forgeJwt = (payload, { alg = 'HS256', signature = 'bm90LWEtcmVhbC1zaWduYXR1cmU' } = {}) =>
  `${b64url({ alg, typ: 'JWT' })}.${b64url(payload)}.${alg === 'none' ? '' : signature}`;
const FAKE_CLAIMS = { sub: 'usr_forged', tid: 'ten_forged', role: 'Owner', typ: 'access' };

/* A body that should never be reflected back or trigger injection. */
const INJECTION = `<script>alert(1)</script>'; DROP TABLE patients;-- `;
const leaks = (s) =>
  /\bat \/?\w[\w./-]*:\d+:\d+/.test(s) || // stack frames "at file:line:col"
  /\b(SyntaxError|TypeError|ReferenceError)\b/.test(s) ||
  s.includes('node_modules') ||
  s.includes(INJECTION); // verbatim reflection of attacker input

/* ── baseline login (some probes corrupt a real token) ──────────────────── */
{
  const r = await req('/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS }, token: '' });
  const login = await j(r);
  TOKEN = login.accessToken ?? '';
  if (r.status === 200 && TOKEN) {
    check('setup', 'baseline login → token', true);
  } else {
    // No valid creds (e.g. probing a stack you don't own). The no-auth security
    // probes below still run; token-dependent ones SKIP. CI always has creds.
    console.log(`SKIP  [setup] baseline login unavailable (status ${r.status}) — token-dependent probes will skip`);
  }
}
const authed = !!TOKEN;

/* ── A1. forged / tampered JWTs → 401, never leak ───────────────────────── */
{
  let r = await req('/patients', { token: forgeJwt(FAKE_CLAIMS, { alg: 'none' }) });
  check('jwt', 'alg=none forgery → 401', r.status === 401, `got ${r.status}`);

  r = await req('/patients', { token: forgeJwt(FAKE_CLAIMS) });
  check('jwt', 'valid-shape, wrong-signature → 401', r.status === 401, `got ${r.status}`);

  r = await req('/patients', { token: forgeJwt({ ...FAKE_CLAIMS, exp: nowSec() - 3600 }) });
  check('jwt', 'expired + forged → 401', r.status === 401, `got ${r.status}`);

  r = await req('/patients', { token: forgeJwt({ ...FAKE_CLAIMS, exp: nowSec() + 86400 }) });
  check('jwt', 'future-dated + forged → 401', r.status === 401, `got ${r.status}`);

  // Tamper a REAL token: flip the last char of the signature.
  if (authed) {
    const tampered = TOKEN.slice(0, -1) + (TOKEN.endsWith('a') ? 'b' : 'a');
    r = await req('/patients', { token: tampered });
    check('jwt', 'tampered real-token signature → 401', r.status === 401, `got ${r.status}`);
  } else {
    skip('jwt', 'tampered real-token signature → 401', 'no baseline token');
  }

  r = await req('/patients', { token: 'not.a.jwt' });
  check('jwt', 'malformed token → 401', r.status === 401, `got ${r.status}`);

  // Body must not leak internals on rejection.
  r = await req('/patients', { token: forgeJwt(FAKE_CLAIMS) });
  check('jwt', 'rejection body has no stack/secret', !leaks(await txt(r)));
}

/* ── A2. fake endpoints → non-leaking rejection; traversal → no file leak ── */
{
  // Unknown /api routes: a non-leaking rejection. This API is auth-first, so an
  // unknown route with no/invalid creds is 401; with creds it's 404. Both fine.
  for (const p of ['/does-not-exist', '/v1/admin/secrets', '/patients/extra/segments']) {
    const r = await req(p);
    const body = await txt(r);
    check('routes', `unknown ${p} → 401/404, no leak`, (r.status === 401 || r.status === 404) && !leaks(body), `got ${r.status}`);
  }
  // Path traversal: the invariant is NO file-content leak. (fetch normalizes
  // `..` client-side and non-/api paths fall through to the SPA shell — neither
  // may ever expose a real file.) Assert no /etc/passwd content + no stack.
  const passwdLeak = (s) => /\broot:.*:0:0:/.test(s);
  for (const p of ['/patients/../../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc%2fpasswd']) {
    const r = await req(p);
    const body = await txt(r);
    check('routes', `traversal ${p} → no file/stack leak`, !passwdLeak(body) && !leaks(body), `got ${r.status}`);
  }
}

/* ── A3. id guessing → 404 (never the data, never "403 it exists") ──────── */
{
  // Well-formed-but-not-ours ids must be indistinguishable from non-existent.
  for (const [kind, path] of [['visit', '/visits/vis_guess000000000000'], ['patient', '/patients/pat_guess00000000000']]) {
    if (!authed) { skip('isolation', `${kind} id guess → 404`, 'no baseline token'); continue; }
    const r = await req(path);
    check('isolation', `${kind} id guess → 404 (no existence/data leak)`, r.status === 404, `got ${r.status}`);
  }
  // NOTE: true cross-tenant isolation (tenant A reads tenant B's real id) is
  // enforced by FORCE RLS (003_rls.sql) and needs a 2-tenant fixture; tracked in
  // the Layer-C spec. A single-tenant guess returning 404 is the observable here.
}

/* ── A4. malformed bodies / wrong content-type / injection → 400, no reflect */
{
  let r = await req('/patients', { method: 'POST', raw: true, body: '{ this is not json ', headers: { 'Content-Type': 'application/json' } });
  check('input', 'invalid JSON body → 400, no leak', r.status === 400 && !leaks(await txt(r)), `got ${r.status}`);

  r = await req('/patients', { method: 'POST', raw: true, body: 'name=x&mrn=y', headers: { 'Content-Type': 'text/plain' } });
  check('input', 'wrong content-type → 4xx', r.status >= 400 && r.status < 500, `got ${r.status}`);

  r = await req('/patients', { method: 'POST', body: { mrn: INJECTION, name: INJECTION, dob: 'not-a-date', sex: 'X' } });
  const body = await txt(r);
  check('input', 'SQL/script in fields → handled, not reflected', !leaks(body), `status ${r.status}`);

  // Oversized payload — a 2MB notes string.
  r = await req('/patients', { method: 'POST', body: { mrn: 'BIG', name: 'Big', notes: 'A'.repeat(2_000_000) } });
  check('input', 'oversized payload → 4xx (not 500)', r.status >= 400 && r.status < 500, `got ${r.status}`);
}

/* ── A5. forged SES/SNS webhook → 403 ───────────────────────────────────── */
{
  const forged = {
    Type: 'Notification', MessageId: 'fake', TopicArn: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
    Message: JSON.stringify({ notificationType: 'Bounce' }),
    Signature: 'bm90LXJlYWw=', SigningCertURL: 'https://example.com/cert.pem',
    SignatureVersion: '1', Timestamp: new Date().toISOString(),
  };
  let r = await req('/webhooks/ses', { method: 'POST', token: '', body: forged });
  check('webhook', 'forged SNS signature → 403', r.status === 403, `got ${r.status}`);

  r = await req('/webhooks/ses', { method: 'POST', token: '', body: { ...forged, TopicArn: 'arn:aws:sns:us-east-1:999:attacker-topic' } });
  check('webhook', 'wrong TopicArn → 403', r.status === 403, `got ${r.status}`);
}

/* ── A6. replay — reused/invalidated refresh token → rejected ───────────── */
{
  // Logout invalidates the session; a follow-up refresh with the same cookie jar
  // must fail. (We use a fresh fetch w/o cookies, so refresh has no token → 401.)
  const r = await req('/auth/refresh', { method: 'POST', token: '' });
  check('replay', 'refresh without valid token → 401', r.status === 401, `got ${r.status}`);
}

/* ── summary ────────────────────────────────────────────────────────────── */
const fails = results.filter((x) => !x.ok);
const groups = [...new Set(results.map((x) => x.group))];
console.log(`\n${'═'.repeat(64)}`);
for (const g of groups) {
  const gr = results.filter((x) => x.group === g);
  console.log(`  ${g.padEnd(11)} ${gr.filter((x) => x.ok).length}/${gr.length}`);
}
console.log(`${'═'.repeat(64)}\n  ${fails.length === 0 ? 'ALL ADVERSARIAL PROBES REPELLED' : `${fails.length} FAILURES`} — ${results.length} checks total`);
process.exit(fails.length === 0 ? 0 : 1);
