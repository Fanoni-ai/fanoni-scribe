# Fanoni Scribe — TODO

**Last updated:** 2026-05-20

---

## 🔴 P0 — Backend swap (do first)

- [ ] Replace `apps/api/src/services/healthscribe.ts` with AssemblyAI + Claude
  - Install `assemblyai` and `@anthropic-ai/sdk` in `apps/api/`
  - Write `apps/api/src/services/assemblyai.ts` per `docs/BACKEND_PLAN.md`
  - Update `sessions.ts` to call new service (drop HealthScribe role ARN requirement)
  - Add `ASSEMBLYAI_API_KEY` + `ANTHROPIC_API_KEY` to `.env.example`
- [ ] End-to-end smoke test: record 2-min audio → upload → AssemblyAI transcript → Claude SOAP note → poll returns `completed`
- [ ] Benchmark note quality: run 5 de-identified visits through both HealthScribe and AssemblyAI + Claude, have a clinician rate both blindly

---

## 🟠 P1 — Pre-visit conversational intake (AMIE-style)

Google's AMIE study (Beth Israel Deaconess, 2026) showed a text-chat AI conducting pre-visit history collection is safe (zero safety interventions, 100 patients) and produces diagnostic quality comparable to PCPs. Interface: **secure web link** — no app install.

**Goal:** Patient receives a link before their appointment → chats with Claude → HPI summary appears in doctor's Briefing screen before visit starts.

### Flow
```
Cal.com appointment confirmed
  → calcom-webhook-bot fires (already exists in fanoni-bots/)
  → generate signed one-time JWT link (exp: appointment time)
  → send link to patient via SMS (Sinch) or email
  → patient opens link in phone browser — no login, no app
  → text chat with Claude (streaming, conversational)
  → on chat end: Claude structures HPI JSON
  → HPI written to FHIR QuestionnaireResponse or Composition
  → doctor's Briefing screen shows HPI summary before visit
```

### Tasks
- [ ] `fanoni-bots/intake-bot/` — new bot
  - Generates signed JWT pre-visit link on appointment confirmation
  - Sends via Sinch SMS (reuse `rx-fax-bot` Sinch credentials)
- [ ] `apps/api/src/routes/intake.ts` — chat endpoint
  - `GET /intake/:token` — validate JWT, return patient first name + reason for visit
  - `POST /intake/:token/chat` — stream Claude response (SSE)
  - `POST /intake/:token/complete` — Claude structures transcript → HPI JSON → write to FHIR
- [ ] `src/pages/intake/` — patient-facing chat UI (no auth, link-only)
  - Simple mobile-first chat bubbles
  - "Done" button triggers `/complete`
  - Confirmation screen: "Your doctor will review this before your visit"
- [ ] Update `Briefing` screen in `src/mobile/Screens1.tsx`
  - Show AI-generated HPI summary if available
  - Show "No pre-visit intake" if patient didn't complete it
- [ ] Claude system prompt for intake
  - Persona: warm, clear, non-alarming
  - Collect: chief complaint, symptom onset, severity, location, associated symptoms, relevant history
  - Stop when sufficient HPI gathered (max 10 turns)
  - Output structured JSON: `{ chief_complaint, hpi, onset, severity, relevant_history }`

### Safety requirements (per AMIE study)
- Physician supervisor can view any chat in real time (admin panel)
- Hard stops: any mention of chest pain + shortness of breath → "Please call 911 or go to the ER"
- Hard stops: suicidal ideation → crisis line number + end chat
- Disclaimer on first message: "This is an AI. Your responses will be shared with your doctor. This is not emergency care."
- All chats logged and auditable (HIPAA audit trail)

---

## 🟡 P2 — Streaming ASR (live transcript during visit)

- [ ] Replace batch audio upload with WebSocket streaming to AssemblyAI real-time endpoint
  - `wss://api.assemblyai.com/v2/realtime/ws?sample_rate=16000`
  - Doctor sees live rolling transcript on screen during visit
  - Transcript stored server-side for post-visit SOAP generation
- [ ] Add transcript panel to `RecordingActive` screen (collapsible)
- [ ] Cost: streaming AssemblyAI is $0.60/hr vs $0.30/hr batch — evaluate when visit volume justifies it

---

## 🟡 P2 — SOAP note review improvements

- [ ] Pass real note data from `poll` response through nav context to `SoapReview` screen
  - Currently shows hardcoded demo data
  - Wire: `complete` stage → `nav('review', { note, transcript })` → `SoapReview` renders real sections
- [ ] Tap-to-transcript: each sentence in SOAP note links to the transcript moment it came from
  - AssemblyAI returns word-level timestamps — store these alongside the note
- [ ] Inline editing: doctor can tap any section and edit before signing
- [ ] ICD-10 code suggestions under Assessment & Plan (call Claude with the A&P text)

---

## 🟡 P2 — EHR send

- [ ] `POST /api/sessions/:id/sign` — sign note + push to EHR
  - Build FHIR `Composition` from SOAP note fields
  - POST to configured FHIR endpoint (tenant's EHR or `fhir.fanoni.ai`)
  - Mark session `sent_to_ehr_at`
- [ ] `SignSend` and `Confirm` screens in mobile app need to call this endpoint

---

## 🔵 P3 — Infrastructure

- [ ] Replace in-memory session store (`Map`) with PostgreSQL
  - Schema: `docs/BACKEND_PLAN.md` → Database Schema section
- [ ] Auth: JWT login for providers (email + Google SSO)
- [ ] Tenant isolation middleware (each clinic = separate data scope)
- [ ] S3 lifecycle rule: delete audio after 30 days
- [ ] Audit log table: every API call logged with user, action, timestamp
- [ ] Deploy `apps/api/` to VPS alongside Fanoni EHR

---

## 🔵 P3 — Self-hosted ASR upgrade (at ~50 customers)

- [ ] Evaluate Google MedASR (105M params, 5.2% WER, free)
  - Deploy on Vertex AI or Lambda Labs A10G
  - Compare accuracy vs AssemblyAI on internal test set
- [ ] At 50 customers (~22,000 visits/month): AssemblyAI cost = ~$110/mo, A10G = ~$360/mo
  - Break-even ~130 customers — switch then

---

## ✅ Done

- [x] Design prototype — all mobile screens (iOS + Android), web portal, recording explorations
- [x] `Recording` component wired to real `MediaRecorder` + API calls (demo fallback if no mic/API)
- [x] Vite proxy `/api` → `localhost:3001`; dev server locked to port 5200
- [x] `docs/BACKEND_PLAN.md` — AssemblyAI + Claude migration plan with unit economics
- [x] Repo created: `Fanoni-ai/fanoni-scribe` (private)
