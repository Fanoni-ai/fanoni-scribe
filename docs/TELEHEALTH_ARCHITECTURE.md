# Telehealth Architecture

## Overview

fanoni-scribe provides the video room creation API for Fanoni EHR's telehealth feature. The EHR calls `/api/telemed/room`, receives Daily.co tokens, opens a floating video panel, and records call audio. When the call ends, the audio is uploaded to fanoni-scribe for transcription and SOAP note generation.

---

## Flow

```
EHR (EncounterChartV2)                 fanoni-scribe API              Daily.co
        │                                      │                          │
        │  POST /api/visits/from-ehr           │                          │
        │─────────────────────────────────────>│                          │
        │  { visitId, patientId }              │                          │
        │<─────────────────────────────────────│                          │
        │                                      │                          │
        │  POST /api/telemed/room              │                          │
        │─────────────────────────────────────>│  POST /v1/rooms          │
        │                                      │─────────────────────────>│
        │                                      │  POST /v1/meeting-tokens │
        │                                      │─────────────────────────>│
        │  { roomUrl, providerToken,           │                          │
        │    patientToken }                    │                          │
        │<─────────────────────────────────────│                          │
        │                                      │                          │
    [Call in progress — browser MediaRecorder captures doctor mic]       │
        │                                      │                          │
        │  POST /api/visits/{visitId}/audio    │                          │
        │─────────────────────────────────────>│  GCS write               │
        │                                      │──────────────────────── >│
        │  POST /api/visits/{visitId}/transcribe                          │
        │─────────────────────────────────────>│  BullMQ enqueue          │
        │                                      │─────────────────────────>Worker
        │                                      │                     [Gemini pipeline]
        │  GET /api/visits/{visitId} (poll)    │                          │
        │<─────────────────────────────────────│  status: 'draft'         │
        │  importFromScribe() → fills SOAP     │                          │
```

---

## Endpoint: `POST /api/telemed/room`

**Auth**: Bearer JWT (Scribe access token)

**Request body**:
```json
{ "encounterId": "enc-123" }
```

**Response**:
```json
{
  "roomUrl":       "https://fanoni.daily.co/enc-enc-123-1748000000",
  "providerToken": "<Daily.co JWT for provider, is_owner=true>",
  "patientToken":  "<Daily.co JWT for patient, is_owner=false>"
}
```

**Room properties**:
- `privacy: 'private'` — only token holders can join
- `exp`: 1 hour from creation
- `enable_chat: false`, `enable_screenshare: false`

**503 response** when `DAILY_API_KEY` is not set — callers should show a "Video not available" message and allow the doctor to continue the visit without video.

---

## Gemini Pipeline (audio → SOAP)

| Step | Model | Input | Output |
|---|---|---|---|
| 1. Transcription | `gemini-3.1-pro-preview` (multimodal) | raw audio (webm/opus) | transcript text |
| 2. Clinical extract | `gemini-3.1-pro-preview` (structured) | transcript | structured JSON (HPI, ROS, Exam, A&P) |
| 3. ICD-10 + E/M | `gemini-3.5-flash` or Claude | structured JSON | ICD-10 codes, E/M level |

BullMQ worker runs steps 1–3 in sequence. Results land in `visits.soap` (JSONB column). Visit status transitions: `in-progress` → `processing` → `draft`.

---

## Infrastructure

| Resource | Name |
|---|---|
| GCS bucket | `fanoni-scribe-audio` |
| Cloud Run service | `fanoni-scribe-api` |
| Cloud Run worker | `fanoni-scribe-worker` |
| Secret Manager | `fanoni-scribe-daily-api-key` |

---

## Adding the Daily.co key

```bash
# First time — create the secret
echo -n "your-key" | \
  gcloud secrets create fanoni-scribe-daily-api-key \
    --data-file=- --replication-policy=automatic --project=fanoni

# Grant the Cloud Run service account access
gcloud secrets add-iam-policy-binding fanoni-scribe-daily-api-key \
  --member="serviceAccount:github-deployer@fanoni.iam.gserviceaccount.com" \
  --role=roles/secretmanager.secretAccessor --project=fanoni

# Rotate existing secret
echo -n "new-key" | \
  gcloud secrets versions add fanoni-scribe-daily-api-key --data-file=- --project=fanoni
```

Or set `DAILY_API_KEY=your-key` before running `deploy/scripts/03-secrets.sh`.
