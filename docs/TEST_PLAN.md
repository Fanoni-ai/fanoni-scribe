# Fanoni Scribe — Test Plan

**Companion to:** [`FANONI_SCRIBE_PLAN.md`](./FANONI_SCRIBE_PLAN.md)
**Status:** Draft v1
**Last updated:** 2026-05-22

---

## 1. Testing philosophy

Three guarantees, in priority order:

1. **No silent data loss.** A recorded visit must never disappear. If any step (upload, transcribe, write FHIR) fails, the audio survives on the device and the user is told what happened.
2. **No fabricated clinical content.** The note must not contain findings the doctor didn't witness in the transcript. Hallucination is a patient-safety bug, not a polish item.
3. **No accidental signing.** A note can only become `final` through an explicit user action with a signature. No keyboard shortcut, no auto-promote, no race condition does it.

Every test below ties back to one of those three.

---

## 2. Test pyramid

| Layer | Tooling | What lives here |
|---|---|---|
| Unit | Vitest + jsdom | Pure functions: audio chunking, FHIR resource builders, prompt construction, schema validators, time formatters |
| Component | Vitest + React Testing Library | Each screen renders correctly in light + dark, with realistic mock data; interactions update state |
| Integration | Vitest + `MockClient` from `@fanoni/mock` | E2E inside the browser: tap record → mock audio blob → mock bot response → SOAP appears → sign updates Composition.status |
| Bot unit | Vitest, Gemini API mocked with `msw` | Bot receives input, calls Gemini with correct prompt, parses response, writes correct FHIR resources |
| Bot integration | Vitest + `@fanoni/mock` FHIR | Bot mounted in vmcontext sim → input → resources land in mock FHIR with right tags + provenance |
| E2E | Playwright | Real Vite dev server + real (test) Fanoni FHIR + **mocked Gemini** — golden-path recording flow on Chromium desktop and mobile emulation |
| Manual / device | Checklists | Real iPhone + Android, real microphone, real network |
| Load | k6 | Bot under concurrent visits; FHIR backend under burst writes |
| Security | manual + tooling | OWASP top-10 sweep before launch; HIPAA-checklist review |

**Coverage target:** 80% lines / 70% branches on `src/` and bots. CI fails below 75%.

---

## 3. Unit tests

Key suites:

- **`src/lib/audio.ts`** — start/stop, chunking, Safari fallback, error recovery
- **`src/lib/upload.ts`** — chunked retry with exponential backoff, resume from offset, SHA-256 verify
- **`src/lib/bots.ts`** — invoke + timeout + typed errors
- **`src/lib/fhir-builders.ts`** — Composition shape, attester semantics, source tag
- **Prompts** — snapshot tests so prompt changes are explicit

---

## 4. Component tests

For every screen in plan §6:

- Renders with realistic mock data
- Light + dark themes
- Loading / empty / error states
- Keyboard navigation; Axe a11y violations zero ≥ moderate

---

## 5. Bot tests

`ambient-scribe-bot`: fixture-driven Gemini responses (simple, complex, noisy, hallucination, rate-limit, bad-JSON). **Hallucination guard** — drop any Condition/Allergy/Medication whose display string is not in the transcript.

`coding-suggest-bot`: shape validation (ICD-10 regex, CPT regex, E/M one of 8 codes); NCCI conflicts reference only known codes; cost guardrail at 50k input tokens.

---

## 6. E2E (Playwright)

Golden paths on mobile viewport (iPhone 14) and desktop:

1. Login → Worklist → Briefing → Record → End → SOAP → Sign
2. Web Dashboard → Unsigned → Visit Detail → click transcript word → audio jumps; edit HPI → save version → audit event

Error paths: mic denied, network drops mid-upload, bot timeout, empty SOAP, signature with <3 strokes.

---

## 7. PWA tests

Manifest serves correct `Content-Type`; icons load at 192/512; SW caches assets; offline boot shows worklist + banner; offline recordings queue in IndexedDB and drain on reconnect; `skipWaiting` only after user accepts (no surprise reload mid-recording).

---

## 8. Manual / device checklist

iPhone (Safari + PWA install), Android (Chrome), Web portal (Chrome/Edge/Safari macOS), Nigerian network (`tc netem`: 256 kbps + 200ms + 5% loss). Run before each tagged release.

---

## 9. Security & compliance

- No PHI in console / Sentry / localStorage
- Gemini production calls use Vertex AI on Google Cloud with BAA — **not** the public `generativelanguage.googleapis.com`
- Audio Binary encrypted at rest
- AuditEvent on every read of audio/transcript
- Right-to-be-forgotten deletes Composition + DocumentReference + Binary + tagged resources
- No raw-HTML React escape hatches on LLM-produced content (XSS surface)
- CSP excludes `unsafe-inline` and `unsafe-eval`
- API key never logged, never in bot response

---

## 10. Load & perf targets

- 50 concurrent ambient-scribe invocations on FHIR server, no OOM
- p95 audio upload < 30s on 4 Mbps for 20-min visit
- p95 ambient-scribe-bot end-to-end < 90s
- Mobile bundle gzipped < 200 KB first load
- FCP < 2s on Moto G simulation
- CLS = 0 on Recording page

---

## 11. Regression baselines

Playwright `toHaveScreenshot()` for each screen in light + dark. Lighthouse in CI: Performance ≥ 90 (mobile), A11y ≥ 95, BP ≥ 95, PWA ≥ 95.

---

## 12. Per-PR test gates

| PR | Required to merge |
|---|---|
| PR 1 | Lint + tsc + Vitest unit (>80% on touched files); Lighthouse PWA ≥ 90 |
| PR 2 | Above + audio-capture unit + RecordingPage component |
| PR 3 | Above + both bot suites + Gemini-mocked integration |
| PR 4 | Above + Playwright golden-path mobile E2E green |
| PR 5 | Above + Playwright web review E2E green |
| PR 6 | Above + audit log export verified |
| PR 7 | Above + manual device checklist + Lighthouse thresholds + security checklist |

---

## 13. Test data and fixtures

Three personas — Maria Reyes (45F, productive cough), James Okafor (62M, T2DM follow-up), Priya Subramanian (31F, knee pain) — matched to design pack. Synthetic 30-sec WebM/Opus audio fixtures. Hand-curated "good" SOAP outputs. NCCI 2026 bundling table.

---

## 14. Out of scope for v1 testing

- Real Gemini API in CI (mocked via msw; one manual smoke before release)
- Multi-language transcription (v1.5)
- Native iOS/Android (PWA only)
- Hospital-grade Epic / Cerner integration (v1.5)

## 15. E2E conventions + simulation harness (issue #57)

### E2E spec conventions (enforced for all `e2e/tests/v2-*.spec.ts`)
- **One spec per module**, named `v2-<module>.spec.ts`; green on BOTH
  Playwright projects (desktop-chrome + mobile-safari) before merge.
- **Seed via API only** — `createTestPatient(request, token)`,
  `POST /api/_test/visit-as-signed` (`status: 'signed' | 'draft'`),
  `POST /api/_test/sign-consent`. Never rely on pre-existing rows
  (CLAUDE.md gotcha 10). Helper order: `loginAsOwner(page)` →
  `page.context().request` → `getAccessToken` (gotcha 9).
- Assert **UI and API readback** (e.g. after Sign: badge flips AND
  `GET /visits/:id` shows `signedAt`).
- **Rate-limit discipline**: login is limited 10/min (prod) / 200/min
  (dev), global `/api` 300/min. Repeated local runs trip it — failures
  surface as 429s that look like WebKit navigation timeouts. Remedy:
  reset the owner password (CLAUDE.md one-liner) and
  `docker compose restart api worker && docker compose restart scribe`
  (the scribe restart also clears stale nginx upstreams, gotcha 12).
- Frontend changes need `docker compose build scribe && up -d scribe`
  before the suite sees them (gotcha 1).
- Failure artifacts (screenshot + error-context.md) land in
  `e2e/.artifacts/` — attach to the PR when a fix claims to address one.

### Patient↔doctor simulation harness (`e2e/sim/`)
Runs scripted clinical encounters through the REAL pipeline (Gemini +
optional Comprehend augment). Costs tokens — run on demand, never in
default CI.

```sh
# 1. stack up + owner password known (CLAUDE.md preflight)
# 2. run a scenario end-to-end (synthesizes audio via macOS `say`):
OWNER_PASSWORD=test-admin-001 node e2e/sim/run.mjs \
  e2e/sim/scenarios/htn-t2dm-chest-pain.scenario.mjs
```

- **Scenario files** (`e2e/sim/scenarios/*.scenario.mjs`): patient,
  chiefComplaint, `mode: record|dictate`, two-voice `dialogue`
  (doctor=Samantha, patient=Fred — distinct voices help diarization),
  and `criteria`: `requiredIcd[]` (prefix match), `forbiddenTerms[]`
  (hallucination traps over the flattened SOAP), `expectedAlerts[]`
  (safety-alert kinds; empty asserts no criticals), `medList[]`,
  `hpiMustInclude[]`, `expectGuardrails[]` / `forbidGuardrails[]`
  (over `soap.guardrails.findings[].kind`), `expectBlocked` (boolean).
- **Runner** (`run.mjs`): login → seed patient/visit/consent → synth +
  upload → transcribe → poll (3s × 300s) → evaluate → JSON report in
  `e2e/sim/.reports/<id>.json` + exit code. Assertion logic is factored
  into `assert.mjs` and unit-tested by `assert.test.mjs` (TC-3) — the
  runner owns no assertion semantics.
- **All-scenarios runner** (`run-all.mjs`, `npm run e2e:sim:all`):
  iterates `scenarios/*.scenario.mjs` sequentially, returns non-zero on
  any failure. Prefix filter: `node e2e/sim/run-all.mjs adversarial`.
  List only: `--list`.
- **Synthesizer** (`synth.mjs`): per-line `say` → 16 kHz mono PCM WAV →
  in-process RIFF concat (no ffmpeg dependency). macOS-only by design.
- **Failure is loud** (AC-3): every criterion produces a `{name, pass,
  detail?}` row. Any FAIL → exit 1 + the JSON report flags exactly that
  row.
- Legacy probe scripts (`three-patient-simulation`, `trap-comprehend`,
  `two-case-comprehend`, `coding-4-scenarios`, `rare-condition`,
  `psych-only`, `anaph-only`) are being ported into scenario files;
  delete each original after a parity run (tracked in #57).

### AWS verification
`node e2e/reports/aws-augment-report.mjs` prints the ICD-10 provenance
distribution (VERIFIED / AWS-ONLY / LLM-ONLY / UNSTAMPED) for the last
N visits. Flags:

- `--json` — print the machine-readable aggregate instead of the table.
- `--out path` — additionally write the aggregate JSON to disk.

Exit codes: `0` on success (including empty-state — "no visits found"
prints and exits clean, AC-7); `1` on drift (augment claims active but
no AWS-touched codes in the window); `2` on missing creds. The pure
aggregate function lives in `aws-augment-aggregate.mjs` and is unit-
tested (TC-5). Full runbook: `docs/AWS_VERIFICATION.md`.
