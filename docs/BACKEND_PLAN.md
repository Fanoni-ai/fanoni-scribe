# Fanoni Scribe — Backend Plan

**Last updated:** 2026-05-20
**Status:** Approved — replacing AWS HealthScribe with AssemblyAI + Claude

---

## Decision: Replace AWS HealthScribe

### Economics (per 2-minute visit, single user)

| Component | Provider | Unit cost | Cost per visit |
|---|---|---|---|
| ASR — transcription | AssemblyAI Universal-3 + Medical Mode | $0.30–$0.60/hr | **~$0.01** |
| Note generation | Claude API (SOAP note, ~2k tokens) | $3/M input + $15/M output | **~$0.002** |
| **Total COGS** | | | **~$0.012/visit** |

Compare to **AWS HealthScribe at $0.10/min = $0.20/visit** — AssemblyAI + Claude is **~17× cheaper**.

### Unit Economics at $50/provider/month

| Backend | Visits/day | Monthly COGS | Revenue | Gross Margin |
|---|---|---|---|---|
| AWS HealthScribe | 20 | $88 | $50 | **-76% (loss)** |
| AssemblyAI + Claude | 20 | $5.28 | $50 | **89%** |

At 20 visits/day, HealthScribe costs **$88/provider/month** before infrastructure — unprofitable at any price below $293 (for 70% GM). AssemblyAI + Claude delivers **89% gross margin at $50/month**.

---

## Target Architecture

```
Mobile App
  │
  │ HTTPS + JWT
  ▼
Fanoni Scribe API (Node.js / Express)
  │
  ├── POST /api/sessions              — create session
  ├── POST /api/sessions/:id/upload   — receive audio blob
  ├── GET  /api/sessions/:id/poll     — poll job status
  └── PUT  /api/sessions/:id/note     — save edited note
       │
       ├── AssemblyAI Universal-3 + Medical Mode
       │     STT → speaker-labeled transcript
       │     Built-in: PII redaction, HIPAA BAA
       │
       └── Claude API (Anthropic, Healthcare BAA)
             Transcript → structured SOAP note
             Zero data retention enabled
```

---

## Service Contracts

### AssemblyAI

- **Model:** Universal-3 + Medical Mode add-on
- **Pricing:** $0.30/hr (batch) · $0.60/hr (streaming)
- **HIPAA:** BAA available · PII redaction built-in
- **Diarization:** Speaker labels included
- **Endpoint:** `POST https://api.assemblyai.com/v2/transcript`
- **Env var:** `ASSEMBLYAI_API_KEY`

**Batch flow** (current — matches existing sessions API shape):
```
POST /v2/transcript  { audio_url, speaker_labels: true, speech_model: "best" }
  → { id: "abc123", status: "queued" }
GET  /v2/transcript/abc123
  → { status: "completed", utterances: [...], text: "..." }
```

**Streaming upgrade path** (future — real-time transcript during visit):
```
WebSocket wss://api.assemblyai.com/v2/realtime/ws?sample_rate=16000
  ← partial transcript events while visit is live
```

### Claude API (Anthropic)

- **Model:** `claude-sonnet-4-6` (or `claude-haiku-4-5-20251001` for cost)
- **Pricing:** Sonnet $3/M input · $15/M output · Haiku $0.25/$1.25
- **HIPAA:** Healthcare BAA · Zero Data Retention (ZDR) via signed agreement
- **Env var:** `ANTHROPIC_API_KEY`

**SOAP note prompt (system):**
```
You are a clinical documentation assistant. Given a speaker-labeled transcript
of a medical encounter, generate a structured SOAP note. Output JSON with keys:
chief_complaint, hpi, ros, physical_exam, assessment_plan.
Include only information explicitly stated in the transcript.
Do not infer or fabricate clinical details.
```

**Token budget per visit:**
- Input: ~1,500 tokens (2-min transcript) + 200 system prompt = 1,700
- Output: ~500–800 tokens (SOAP note)
- Cost: (1,700 × $0.000003) + (650 × $0.000015) = **$0.0051 + $0.0098 ≈ $0.015**

Total with Haiku instead: **(1,700 × $0.00000025) + (650 × $0.00000125) ≈ $0.001**

---

## Implementation Plan

### Phase 1 — Swap ASR backend (Week 1)

**File:** `apps/api/src/services/assemblyai.ts` (replaces `healthscribe.ts`)

```typescript
import Anthropic from '@anthropic-ai/sdk';
import { AssemblyAI } from 'assemblyai';
import type { SoapNote } from '../types/index.js';

const aai = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY! });
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

export async function startTranscriptJob(audioUrl: string): Promise<string> {
  const transcript = await aai.transcripts.submit({
    audio_url: audioUrl,
    speaker_labels: true,
    speech_model: 'best',
  });
  return transcript.id;
}

export async function pollTranscriptJob(jobId: string) {
  const transcript = await aai.transcripts.get(jobId);
  return { status: transcript.status, transcript };
}

export async function generateSoapNote(utterances: Utterance[]): Promise<SoapNote> {
  const lines = utterances.map(u =>
    `${u.speaker === 'A' ? 'CLINICIAN' : 'PATIENT'}: ${u.text}`
  ).join('\n');

  const msg = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: `You are a clinical documentation assistant. Given a speaker-labeled
transcript of a medical encounter, output a JSON object with keys:
chief_complaint, hpi, ros, physical_exam, assessment_plan.
Include only information explicitly stated. Never fabricate clinical details.`,
    messages: [{ role: 'user', content: `TRANSCRIPT:\n${lines}\n\nGenerate the SOAP note JSON.` }],
  });

  const text = msg.content[0].type === 'text' ? msg.content[0].text : '';
  const json = text.match(/\{[\s\S]*\}/)?.[0] ?? '{}';
  return JSON.parse(json) as SoapNote;
}
```

**Changes to `sessions.ts`:**
- `startScribeJob` → `startTranscriptJob` (returns AssemblyAI job ID)
- `getJobStatus` → `pollTranscriptJob` (polls AssemblyAI)
- `parseClinicalDocument` + `parseTranscript` → `generateSoapNote` (single Claude call)

### Phase 2 — Add streaming ASR (Week 2–3)

Replace MediaRecorder batch upload with WebSocket streaming to AssemblyAI real-time endpoint. Doctor sees live transcript on-screen during visit. Transcript is also stored for post-visit SOAP generation.

### Phase 3 — Upgrade to MedGemma for note generation (Month 2)

At ~50 customers, deploy **MedGemma 1.5 4B** on a single A10G ($0.50/hr). COGS per visit drops to near zero. Claude API stays as fallback/quality baseline.

---

## Environment Variables

```bash
# .env (apps/api/)
ASSEMBLYAI_API_KEY=...
ANTHROPIC_API_KEY=...
AWS_REGION=us-east-1           # kept for S3 audio storage
S3_AUDIO_BUCKET=fanoni-scribe-audio
PORT=3001
```

AWS credentials for HealthScribe (`AWS_HEALTHSCRIBE_ROLE_ARN`) are no longer required. S3 is kept for audio storage only.

---

## HIPAA Compliance Checklist

| Requirement | AssemblyAI | Claude API |
|---|---|---|
| BAA signed | ✅ available | ✅ Healthcare BAA |
| Zero data retention | ✅ no training on data | ✅ ZDR agreement |
| PII redaction | ✅ built-in | ✅ ZDR removes from logs |
| Encryption in transit | ✅ TLS | ✅ TLS |
| Encryption at rest | ✅ | ✅ |
| Audit logging | via our API | via our API |

Audio files: stored in S3 (SSE-KMS), deleted after 30 days via lifecycle rule.
Notes: stored in PostgreSQL (encrypted volume), retained 7 years.

---

## Open Questions

1. **Streaming vs batch:** Streaming gives live transcript (better UX) but doubles ASR cost ($0.60/hr). Start with batch; add streaming when unit economics justify it.
2. **Note quality benchmarking:** Run 20 real de-identified visits through both HealthScribe and AssemblyAI + Claude Sonnet. Compare physician ratings before committing fully.
3. **Model selection:** Claude Haiku cuts note generation cost 10× with acceptable quality for most visit types. Benchmark on internal test set.
4. **Speaker diarization accuracy:** AssemblyAI labels speakers A/B — CLINICIAN vs PATIENT mapping depends on which speaker talks first or more. Add a prompt hint: "Speaker A is the clinician."
