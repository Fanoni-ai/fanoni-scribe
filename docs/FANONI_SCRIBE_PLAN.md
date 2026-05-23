# Fanoni Scribe — Implementation Plan

**Status:** Draft v1
**Owner:** Engineering
**Target branch:** `claude/nigerian-his-requirements-P4EV7`
**Last updated:** 2026-05-22

---

## 1. What we are building

**Fanoni Scribe** — an ambient AI scribe product. Doctor records a visit on a phone, an LLM produces a structured SOAP note, the doctor reviews + signs, the note lands in an EHR (Fanoni or any other FHIR R4 backend).

It is a **separate product** from Fanoni EHR. Different domain, different aesthetic, different surface (mobile-primary). Source of truth: the design pack at `claude.ai/design/h/ZEGu-Hgk4JX7B5Lr40Bnqw`.

### Why it stands alone

- The phone is the recorder. The EHR is desktop-first. They are not the same product.
- Wedge play: Scribe can sell into clinics that already use Epic, Cerner, OpenMRS, Bahmni — and **deliver the note into their existing system**. Loses the dependency on selling our whole EHR.
- Pricing model is cleaner: per-provider per-month, regardless of what EHR they bought from us.

---

## 2. Positioning vs Fanoni EHR

| | Fanoni EHR | Fanoni Scribe |
|---|---|---|
| Domain | `ehr.fanoni.ai` | `app.fanoni.health` |
| Primary surface | Desktop | **Mobile** (PWA) |
| Aesthetic | Mantine dense | Calm clinical (Geist + Newsreader) |
| Audience | Full clinic workflow | Single feature — record + sign |
| Integrates with | Itself | **Any FHIR R4 EHR** (Fanoni, Epic via HL7, Bahmni, OpenMRS) |
| Repo | `fanoni-ai/fanoni-ehr` | New: `fanoni-ai/fanoni-scribe` |
| Bots | `fanoni-bots/` | Shared with EHR — bots live in this repo |

---

## 3. Architecture


```
┌──────────────────────────────────────────────────────────────────┐
│                          User devices                            │
│                                                                  │
│   ┌─────────────────┐         ┌───────────────────────┐          │
│   │   Mobile PWA    │         │     Web Portal        │          │
│   │ app.fanoni.health │       │ app.fanoni.health/web │          │
│   │  (record, sign) │         │   (review, admin)     │          │
│   └────────┬────────┘         └──────────┬────────────┘          │
└────────────┼─────────────────────────────┼───────────────────────┘
             │                             │
             │  HTTPS (Bearer JWT)         │
             ▼                             ▼
┌──────────────────────────────────────────────────────────────────┐
│              Fanoni FHIR server (fhir.fanoni.ai)                 │
│                                                                  │
│   Binary (audio)   Encounter   Composition   DocumentReference   │
│   QuestionnaireResponse  Condition  Observation                  │
│                                                                  │
│   Bots (vmcontext, externally-callable):                         │
│     • ambient-scribe-bot   — audio → transcript + SOAP → FHIR    │
│     • coding-suggest-bot   — note → ICD-10/CPT/E&M/NCCI/meds     │
└──────────┬───────────────────────────────────────────────────────┘
           │
           │  HTTPS (API key)
           ▼
┌──────────────────────────────────────────────────────────────────┐
│   Google Generative AI                                           │
│     • gemini-2.5-pro   (multimodal — accepts audio directly)     │
│     • gemini-2.5-flash (structured JSON outputs, fast)           │
│     • MedGemma 27B IT  (optional — medical-tuned helper, future) │
└──────────────────────────────────────────────────────────────────┘
```


### Data flow — one ambient visit

1. Provider opens PWA, picks patient from worklist.
2. Tap **Start recording**. Browser `MediaRecorder` captures audio (WebM/Opus).
3. Tap **End visit**. Audio uploads to FHIR `Binary` (chunked, encrypted at rest).
4. Frontend creates `Encounter` (status `in-progress` → `finished`) referencing the `Binary`.
5. Frontend calls `ambient-scribe-bot` with `{ encounterId, binaryId, patientId }`.
6. Bot calls **gemini-2.5-pro** with audio + system prompt → returns speaker-labeled transcript + structured SOAP JSON.
7. Bot writes: `Composition` (the SOAP note), `DocumentReference` (transcript), updates `Encounter`.
8. Bot calls `coding-suggest-bot` with the note text → returns ICD-10 + CPT + E/M + NCCI + meds.
9. Frontend polls / subscribes; loads SOAP review screen when ready (~30-90 seconds).
10. Provider edits inline if needed, taps **Sign**. Composition status flips to `final`. Audit event written.
11. (Optional) outbound bot pushes signed note to external EHR (Epic, Bahmni, etc.) via configured channel.

---

## 4. Tech stack

| Layer | Choice | Reason |
|---|---|---|
| Frontend framework | React 18 + TypeScript | Match EHR; share `@fanoni/*` shim packages |
| Build | Vite 5 + vite-plugin-pwa | Same as EHR; PWA out of the box |
| Routing | React Router v7 | Match EHR |
| Styling | CSS Modules + design tokens (`tokens.css`) | Stay clear of Mantine — Scribe is its own visual system |
| Fonts | Geist, Geist Mono, Newsreader (Google Fonts) | From design pack |
| State | React state + URL — no Redux/Zustand for v1 | Keep simple |
| FHIR client | `@fanoni/core` (the existing Medplum shim) | Reuse |
| Audio capture | Browser `MediaRecorder` (Opus codec) | Standard; works on iOS Safari 14.5+, Android Chrome |
| Auth | OAuth2 client credentials → FHIR session token | Same as EHR |
| LLM | Google `gemini-2.5-pro` + `gemini-2.5-flash` | Per user choice; one API key; gemini-2.5-pro takes audio directly (no Whisper step) |
| Bots | Node TS in `fanoni-bots/` (existing pattern) | Same dual-source rule (`index.ts` + `deploy.mjs`) |
| Bot runtime | Fanoni FHIR server vmcontext | Existing infra |
| PWA install | Apple/Android prompts via Vite PWA plugin | Phone-first |
| Hosting | Static build → nginx at `app.fanoni.health` on VPS | Same CI pattern as EHR |

---

## 5. Repository layout

(See repo root.)

### Bots — live in `fanoni-ai/fanoni-ehr` (existing repo)


```
fanoni-bots/
├── ambient-scribe-bot/
│   ├── index.ts                ← canonical
│   └── deploy.mjs              ← inline-JS deploy
└── coding-suggest-bot/
    ├── index.ts
    └── deploy.mjs
```


---

## 6. Surfaces — screen inventory

**Mobile** (primary — PWA) — 14 screens. **Web portal** — 8 screens.
**Total: 22 screens.** Critical-path MVP subset: **5 mobile + 1 web = 6 screens** (after PR 4).

See PR sequencing for what lands when.

---

## 7. Design system

Ported per design pack into `src/styles/tokens.css`. Single CSS file, no JS framework.

**Brand:** Slate navy `#0B1220` primary; interactive blue `#2E62F5` for CTAs/links/doctor speaker; sage `#2F6B50` for patient speaker / success.

**Fonts:** Geist (sans, UI) · Geist Mono (mono, timer/IDs) · Newsreader italic (serif accent).

**Spacing:** 4px grid. `--s-1` (4px) through `--s-10` (64px).
**Radii:** `--r-1` (6px) → `--r-5` (28px) + `--r-pill`.
**Themes:** Light + dark toggle via `[data-theme="dark"]`, persisted in localStorage.

**Type scale:** `t-display` (56) · `t-h1` (40) · `t-h2` (28) · `t-h3` (20) · `t-body` (15) · `t-small` (13) · `t-micro` (11, uppercase).

---

## 8. APIs and bots

### Bot 1 — `ambient-scribe-bot`

Audio in → SOAP-structured FHIR resources out. Model: **`gemini-2.5-pro`** (multimodal, accepts audio via `inlineData`). Writes: `Composition`, `DocumentReference`, `Observation`, `Condition`, `AllergyIntolerance`, `MedicationStatement`, `AuditEvent`.

### Bot 2 — `coding-suggest-bot`

Note text in → ICD-10/CPT/E&M/NCCI/meds out. Model: **`gemini-2.5-flash`** (structured JSON via `responseSchema`). 10× cheaper than Pro, fast enough.

### Why not MedGemma today?
MedGemma 27B is excellent but **not multimodal for audio** and can't yet match Gemini Flash's `responseSchema`. Future: a third bot for second-opinion reasoning.

### One API key
`GOOGLE_AI_API_KEY` stored in FHIR server `.env`. Both bots read it from vmcontext `secrets`.

---

## 9. FHIR data model


```
Patient ── Encounter (status: in-progress → finished)
              │
              ├── Composition         (status: preliminary → final on sign)
              │     └── sections: [chiefComplaint, hpi, ros, exam, assessment, plan]
              │
              ├── DocumentReference   (transcript, base64 text/plain)
              │
              ├── Binary              (audio/webm, encrypted at rest)
              │
              ├── Observation[]       (vitals)
              ├── Condition[]         (new dx)
              ├── AllergyIntolerance[]
              ├── MedicationStatement[]
              │
              ├── Provenance         (who recorded, who signed, when)
              └── AuditEvent[]       (every access to the transcript/audio)
```

**Sign action** = Composition.status `preliminary → final` + attester populated + Encounter.status `finished` + AuditEvent written.

---

## 10. PR sequencing

| PR | Branch | Scope | Effort |
|---|---|---|---|
| **PR 1** | `scribe/scaffold` | Vite + React + PWA + tokens + design system. Splash + Login + Worklist. No bots; mock data. | 3 days |
| **PR 2** | `scribe/recording` | Recording page (idle → recording → uploading → processing → complete). MediaRecorder + chunked Binary upload. SoapReviewPage with mock data. | 5 days |
| **PR 3** | `scribe/bots` (in fanoni-ehr) | `ambient-scribe-bot` + `coding-suggest-bot` with Gemini. Unit tests with mocked responses. | 5 days |
| **PR 4** | `scribe/end-to-end` | Wire Recording → bot → SOAP review → Sign. First E2E visit. Consent + Sign & Send. | 4 days |
| **PR 5** | `scribe/web-mvp` | Web Dashboard + Visits + Visit Detail (transcript + SOAP + audio scrubber). | 5 days |
| **PR 6** | `scribe/admin` | Patient list/detail, Team, Admin settings, Audit log. Edit + re-sign. | 5 days |
| **PR 7** | `scribe/polish` | History, Profile, Settings, Biometric lock, Forgot password, error states, analytics. | 4 days |

**MVP demoable after PR 4.** Production-ready after PR 7.

---

## 11. Hosting & deploy

- **Domain:** `app.fanoni.health` (Cloudflare DNS).
- **VPS path:** `/var/www/app.fanoni.health/` (static, nginx).
- **nginx:** SPA fallback, gzip + brotli, immutable cache on hashed assets.
- **TLS:** Let's Encrypt via existing certbot.
- **CI/CD:** `.github/workflows/deploy.yml` — same as EHR: `push to main → npm ci → tsc + vite build → rsync dist/ → VPS`.

PWA caveats: iOS Safari `MediaRecorder` since 14.5 with quirks; test on real device. A2HS requires HTTPS + service worker + manifest (all present via vite-plugin-pwa).

---

## 12. Cost model

| Step | Model | Cost/visit |
|---|---|---|
| Transcribe + SOAP | gemini-2.5-pro | ~$0.05 |
| Coding | gemini-2.5-flash | ~$0.002 |
| **Total** | | **~$0.052** |

At $99/provider × 10 providers = $990/mo revenue; pilot LLM cost ≈ $5/mo → **97% gross margin**.

---

## 13. Risks

| Risk | Mitigation |
|---|---|
| iOS PWA audio quirks | Real-device testing in PR 2 |
| Gemini accuracy on Nigerian / accented English / Yoruba / Hausa | Language hint in prompt; Whisper as backup behind same bot interface |
| Consent UX across jurisdictions (HIPAA / NDPR) | Customizable consent template per tenant |
| **HIPAA BAA with Google AI** | Public `generativelanguage.googleapis.com` may not be BAA-eligible; switch to Vertex AI before prod launch. **Open question — confirm before PR 3 ships.** |
| Audio file size on slow networks (Nigeria) | Opus 16 kbps mono ≈ 120 KB/min; resumable chunked upload with retry |
| Note hallucination | Conservative prompt + transcript shown alongside + "review every section" gate before sign + audit trail + post-hoc filter (drop conditions not present in transcript) |
| Multi-tenant data isolation | Same `Project` boundary as EHR; AccessPolicy per role |
| Integration into Epic/Cerner | MVP: manual copy/paste / PDF; HL7 v2 in v1.5 |

---

## 14. Success metrics

**v1 (post-PR 4):** 5 active providers; 100 E2E visits; <2 min "end visit" → "note ready"; <5% require >30s edits.
**v2 (post-PR 7):** 25 providers; 1,000 visits/mo; >85% signed without edits; Vertex AI BAA in place.

---

## 15. Out of scope for v1

Native iOS/Android · real-time streaming transcription · multi-language (Yoruba/Hausa/Igbo/French v1.5) · HL7 v2 / DICOM / Epic FHIR push (v1.5) · offline-first recording (v2) · co-signing flow (v2) · voice-controlled SOAP editing (v3) · red-flag triage (v2).

---

## 16. References

- Design pack: `claude.ai/design/h/ZEGu-Hgk4JX7B5Lr40Bnqw`
- Ottehr ambient scribe ref: `packages/zambdas/src/ehr/create-resources-from-audio-recording/`
- MedGemma docs: `https://developers.google.com/health-ai-developer-foundations/medgemma`
- Gemini API: `https://ai.google.dev/gemini-api/docs`
- Existing bot pattern: `fanoni-bots/clinical-mcp-proxy/`
