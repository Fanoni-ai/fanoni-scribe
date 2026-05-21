# Fanoni Scribe — Product Plan

**Last updated:** 2026-05-15  
**Status:** Architecture designed — not yet built  
**Repo:** `fanoni-scribe`

---

## What Is Fanoni Scribe

Fanoni Scribe is a standalone AI-powered ambient medical scribe product. A doctor opens the mobile app, taps Start Visit, and puts the phone in their coat pocket. The app records the entire patient conversation. When the visit ends, the doctor taps End Visit. Within 1–3 minutes, a complete, structured clinical note (SOAP format) appears on their phone for review. The doctor edits if needed, signs, and the note is sent directly to the patient's EHR.

The doctor never typed a word.

---

## The Problem It Solves

Physicians spend an average of **2 hours on documentation for every 1 hour of patient care**. This causes:
- Physician burnout (primary driver of attrition)
- Reduced patient face time — doctor looking at screen instead of patient
- Documentation errors from memory-based charting after hours
- Delayed chart completion → delayed billing → lost revenue

Research shows ambient AI scribes increase full physician attentiveness during visits from **57.9% to 93.0%** and reduce documentation time by **1–2 minutes per encounter**.

---

## What It Is NOT

- Not a real-time transcription service (audio streams to the cloud after the visit ends)
- Not a two-way conversation AI (does not respond or interact with doctor or patient)
- Not a diagnostic tool (does not make clinical decisions — doctor always reviews and signs)
- Not connected directly to AWS (hospitals never touch AWS — Fanoni owns that layer)

---

## End-to-End Clinical Flow

### Before the Visit
```
Doctor opens Fanoni Scribe app on phone
  ↓
Logs in with Fanoni credentials (their clinic's account)
  ↓
Selects today's patient from the worklist
  (pulled from their EHR or entered manually for walk-ins)
  ↓
Reviews patient summary: age, conditions, last visit, meds, allergies
  ↓
Selects note template: H&P / SOAP / GIRP / BIRP / DAP
  ↓
Taps "Start Visit"
```

### During the Visit
```
Red recording indicator appears
  ↓
Doctor pockets the phone — screen can turn off
  ↓
App records the full conversation (doctor + patient voices)
  ↓
Timer shows on lock screen
  ↓
Doctor is fully present with patient — no keyboard, no screen
  ↓
Doctor taps "End Visit" when patient leaves
```

### After the Visit (Processing — 1–3 minutes)
```
Audio uploaded to Fanoni Scribe API (your backend — hospital never touches AWS)
  ↓
Fanoni API uploads audio to YOUR S3 bucket (encrypted, private)
  ↓
Fanoni API starts AWS HealthScribe job (your AWS account)
  ↓
HealthScribe processes audio:
  - Separates DOCTOR vs PATIENT speech automatically
  - Transcribes every word with timestamps
  - Extracts: diagnoses, medications, procedures, symptoms
  - Generates structured clinical note sections
  ↓
Fanoni API retrieves results from S3
  ↓
Fanoni API runs AWS Comprehend Medical:
  - Maps diagnoses to ICD-10 codes
  - Maps medications to RxNorm codes
  - Maps procedures to SNOMED codes
  ↓
Doctor's phone shows: "Note ready — tap to review"
```

### Note Review
```
Doctor opens note on phone
  ↓
Sees structured SOAP note:
  - Chief Complaint
  - History of Present Illness (HPI)
  - Review of Systems (ROS)
  - Physical Examination
  - Assessment & Plan
  ↓
Every statement in the note links back to the transcript
  (doctor can tap any sentence → jumps to that moment in the recording)
  ↓
ICD-10 codes shown under Assessment & Plan
  ↓
Doctor edits inline if needed (AI makes mistakes — review is mandatory)
  ↓
Doctor taps "Sign Note"
```

### Send to EHR
```
Signed note sent as FHIR R4 Composition to hospital's EHR endpoint
  ↓
Confirmation: "Note sent to [Hospital Name] EHR"
  ↓
Audio deleted from S3 after 30 days (data retention policy)
  ↓
Note archived in Fanoni database (7-year retention)
```

---

## AWS HealthScribe — The Engine

Fanoni Scribe uses AWS HealthScribe as the processing engine. Hospitals never interact with AWS directly — Fanoni owns the AWS account and proxies all requests through the Fanoni Scribe API.

### Technical Requirements
- **Audio format:** WAV or FLAC recommended (lossless). Also accepts MP3, OGG, WebM, MP4
- **Encoding:** PCM 16-bit
- **Sample rate:** 16,000 Hz or higher
- **Language:** US English (en-US) only
- **Region:** Only available in `us-east-1`

### What HealthScribe Returns

**Transcript file (JSON in S3):**
```json
{
  "Conversation": {
    "TranscriptSegments": [
      {
        "SegmentId": "uuid",
        "ParticipantRole": "CLINICIAN",
        "Content": "How long have you been having chest pain?",
        "BeginAudioTime": 12.4,
        "EndAudioTime": 15.1,
        "WordTimings": [...]
      },
      {
        "SegmentId": "uuid",
        "ParticipantRole": "PATIENT",
        "Content": "About three days now, mostly when I walk.",
        "BeginAudioTime": 15.8,
        "EndAudioTime": 19.2
      }
    ]
  }
}
```

**Clinical Documentation file (JSON in S3):**
```json
{
  "ClinicalDocumentation": {
    "Sections": [
      {
        "SectionName": "CHIEF_COMPLAINT",
        "Summary": [{"SummarizedSegment": "Chest pain for 3 days, worse with exertion"}]
      },
      {
        "SectionName": "HISTORY_OF_PRESENT_ILLNESS",
        "Summary": [{"SummarizedSegment": "Patient reports substernal chest pain..."}]
      },
      {
        "SectionName": "REVIEW_OF_SYSTEMS",
        "Summary": [...]
      },
      {
        "SectionName": "PHYSICAL_EXAMINATION",
        "Summary": [...]
      },
      {
        "SectionName": "ASSESSMENT_AND_PLAN",
        "Summary": [...]
      }
    ]
  }
}
```

### Job Statuses
| Status | Meaning |
|---|---|
| `QUEUED` | Job waiting to start |
| `IN_PROGRESS` | Processing audio |
| `COMPLETED` | Results ready in S3 |
| `FAILED` | Error — check FailureReason |

### Supported Medical Specialties
Allergy Immunology, Cardiology, Dermatology, Endocrinology, Gastroenterology, Hematology/Oncology, Infectious Disease, Nephrology, Neurology, OBGYN, Oncology, Ophthalmology, Orthopedics, Otolaryngology, Pain Medicine, Pediatrics, Primary Care, Psychiatry, Pulmonology, Rheumatology, Surgery, Urology

### Note Templates
| Template | Use Case |
|---|---|
| `HISTORY_AND_PHYSICAL` | Standard H&P — inpatient or new patient |
| `SOAP` | General outpatient visit |
| `BEHAVIORAL_SOAP` | Psychiatry / behavioral health |
| `GIRP` | Goal, Intervention, Response, Plan |
| `BIRP` | Behavior, Intervention, Response, Plan |
| `DAP` | Data, Assessment, Plan |

---

## Known Accuracy Limitations

This is critical to understand before building. Research shows:

| Issue | Rate |
|---|---|
| **Omission errors** (critical info missing from note) | 86% of sessions have at least one |
| **Fabrications** (AI adds info not in conversation) | 10.5% of sessions |
| **Factual errors** (existing data recorded incorrectly) | 3.2% of sessions |
| **Consistency across identical transcripts** | Only 52.9% of data elements consistently correct |

**Implication:** Doctor review before signing is **non-negotiable and legally required**. The app must never auto-sign or auto-send. The note is a draft until the doctor approves.

**Specialty variation:** Primary care has the best results (85% satisfaction). Medical subspecialties score lower (36.4%) due to poor specialty-specific customization, especially in physical examination sections.

---

## System Architecture

```
┌──────────────────────────────────────────────────────┐
│                 DOCTOR'S DEVICE                       │
│                                                       │
│   📱 Fanoni Scribe Mobile App (Expo React Native)     │
│   🖥️  Fanoni Scribe Web Portal (React + Vite)         │
└──────────────────┬───────────────────────────────────┘
                   │ HTTPS + JWT
                   │ (hospital never touches AWS)
┌──────────────────▼───────────────────────────────────┐
│              FANONI SCRIBE API                         │
│           (Node.js / Express — your VPS)              │
│                                                       │
│  Auth    Sessions    Audio    Notes    EHR Send        │
│                                                       │
│  PostgreSQL (users, tenants, sessions, notes)         │
└────────┬──────────────────────────────────┬──────────┘
         │ AWS SDK                           │ FHIR R4
         │ (your keys, hidden from hospital) │
┌────────▼──────────────┐         ┌──────────▼─────────┐
│  YOUR AWS ACCOUNT      │         │  HOSPITAL EHR       │
│                        │         │                     │
│  S3 (audio + results)  │         │  Epic / Cerner /    │
│  HealthScribe          │         │  Fanoni FHIR /      │
│  Comprehend Medical    │         │  Any FHIR R4        │
└────────────────────────┘         └─────────────────────┘
```

---

## Multi-Tenant Model

Each clinic is a tenant. One Fanoni API serves all of them. Hospitals share the infrastructure but their data is completely isolated.

```
Tenant A (City Hospital)
  └── Their doctors, their patients, their notes
  └── Their EHR endpoint configured
  └── Audio stored at s3://fanoni-audio/tenant-a/...

Tenant B (Family Clinic)
  └── Their doctors, their patients, their notes
  └── Their EHR endpoint configured
  └── Audio stored at s3://fanoni-audio/tenant-b/...
```

Adding a new clinic = one configuration file. No code change.

---

## API Surface

### Auth
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | New clinic signup |
| POST | `/auth/login` | Email + password → JWT |
| POST | `/auth/google` | Google OAuth → JWT |
| POST | `/auth/refresh` | Refresh access token |
| POST | `/auth/logout` | Invalidate session |

### Sessions (core product loop)
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/sessions` | Create visit session |
| GET | `/sessions` | List sessions |
| GET | `/sessions/:id` | Get session + status |
| POST | `/sessions/:id/upload` | Upload audio → S3 → HealthScribe |
| GET | `/sessions/:id/poll` | Poll job status + get note |
| PUT | `/sessions/:id/note` | Save doctor's edits |
| POST | `/sessions/:id/sign` | Sign + send to EHR |
| POST | `/sessions/:id/addendum` | Add addendum to signed note |

### Audio
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/sessions/:id/audio/upload-url` | Presigned S3 URL (large files upload direct) |
| POST | `/sessions/:id/audio/confirm` | Tell API direct upload is done, start job |
| DELETE | `/sessions/:id/audio` | Delete audio (retention policy) |

### Notes
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/sessions/:id/note` | Get full SOAP note |
| GET | `/sessions/:id/transcript` | Speaker-labeled transcript |
| GET | `/sessions/:id/entities` | ICD-10 / SNOMED extracted codes |
| POST | `/sessions/:id/note/export` | Export note as PDF |

### Patients
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/patients` | List / search patients |
| GET | `/patients/:id` | Patient detail |
| POST | `/patients` | Create patient (walk-in) |
| GET | `/patients/:id/sessions` | All sessions for patient |

### Tenants & Users
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/tenants/me` | Clinic settings |
| PUT | `/tenants/me` | Update clinic settings |
| PUT | `/tenants/me/ehr` | Configure EHR FHIR endpoint |
| GET | `/tenants/me/members` | List clinic users |
| POST | `/tenants/me/invite` | Invite new doctor |
| GET | `/users/me` | Current user profile |
| GET | `/sessions/:id/events` | SSE stream — real-time status updates |

---

## Database Schema

```sql
-- Tenants (clinics)
tenants (id, name, fhir_endpoint, fhir_auth_type, fhir_auth_token, 
         note_template, created_at)

-- Users (doctors)
users (id, tenant_id, email, password_hash, name, role, 
       google_id, created_at)

-- Patients
patients (id, tenant_id, fhir_id, name, dob, mrn, created_at)

-- Sessions (visits)
sessions (id, tenant_id, patient_id, provider_id, status,
          job_name, audio_key, note_template, visit_reason,
          created_at, signed_at, sent_to_ehr_at)

-- Notes (SOAP)
notes (id, session_id, chief_complaint, hpi, ros, 
       physical_exam, assessment_plan, raw_json,
       edited_by, version, created_at)

-- Transcripts
transcripts (id, session_id, content_json, created_at)

-- Audit log
audit_log (id, tenant_id, user_id, action, resource_type,
           resource_id, timestamp, ip_address)
```

---

## Mobile App Screens

### Auth Flow
- Splash screen
- Login (email + password + Google SSO)
- Forgot password

### Core Visit Flow
1. **Home / Worklist** — today's patients, pending unsigned notes, quick stats
2. **Patient Select** — search by name / MRN, recent patients list
3. **Pre-Visit Briefing** — patient snapshot (age, conditions, meds, allergies, last visit)
4. **Consent Prompt** — "Patient consent confirmed?" before recording starts
5. **Recording Screen** — THE key screen:
   - IDLE: large mic button, patient name shown
   - RECORDING: pulsing red dot, live timer, waveform, "End Visit" button
   - UPLOADING: progress bar
   - PROCESSING: spinner, "Analyzing visit… (~1–3 min)"
   - COMPLETE: "Note ready"
6. **Note Review** — SOAP sections, editable inline, ICD-10 codes shown, "View Transcript" toggle
7. **Sign & Send** — confirm details, sign, send to EHR
8. **Success** — confirmation, back to worklist

### Secondary Screens
- Visit History list
- Past Note detail (read-only)
- Profile / Settings
- Notification settings

---

## Web Portal Screens

- Dashboard: today's visits, unsigned notes alert, recent activity
- Visit list + visit detail (transcript left, SOAP note right, audio playback bar)
- Patient list + patient profile
- Team management (invite, roles)
- Admin: EHR integration config, note templates, consent text
- Audit log (HIPAA required)
- Usage analytics

---

## Compliance Requirements

### HIPAA (mandatory)
- BAA signed with AWS (covers S3, HealthScribe, Comprehend Medical)
- BAA signed with VPS host (DigitalOcean / Vultr / Linode)
- BAA signed with each clinic customer
- Encryption at rest: S3 SSE-KMS, PostgreSQL encrypted volume
- Encryption in transit: TLS on all connections
- Audit log on every API call
- Audio auto-deleted after 30 days (S3 lifecycle rule)
- Notes retained 7 years

### Recording Consent (by state)
| Type | States | Rule |
|---|---|---|
| One-party | 37 states | Doctor alone can consent |
| All-party | CA, FL, IL, MD, MA, MT, NH, OR, PA, WA + others | ALL people must consent |

**In the app:** Consent screen before every recording. Doctor confirms patient consent obtained. Responsibility placed on clinic via BAA.

### FDA Classification
Doctor reviews and signs every note → **NOT a medical device** under 21st Century Cures Act. Note is advisory. If the product ever auto-signs or makes autonomous clinical decisions it becomes a Class II medical device requiring 510(k) clearance. **Never auto-sign.**

### SOC 2 Type II
Required by hospital procurement. Start process within 6 months of launch. Takes 6–12 months, ~$20–50k.

---

## What Still Needs to Be Built

| Component | Status |
|---|---|
| Database schema + migrations | ❌ Not built |
| Auth API (JWT, Google OAuth) | ❌ Not built |
| Tenant isolation middleware | ❌ Not built |
| Sessions API (full CRUD) | ⚠️ Skeleton only |
| Audio upload + S3 + HealthScribe | ⚠️ Skeleton only |
| Note parsing from HealthScribe output | ⚠️ Skeleton only |
| Comprehend Medical entity extraction | ❌ Not built |
| EHR FHIR send (Composition) | ❌ Not built |
| SSE real-time status stream | ❌ Not built |
| Expo mobile app (all screens) | ❌ Not built |
| Web portal | ❌ Not built |
| PDF export | ❌ Not built |
| Audio deletion lifecycle | ❌ Not built |
| Audit logging | ❌ Not built |

---

## AWS Setup Required (One Time)

1. Create S3 bucket: `fanoni-scribe-audio` (private, versioning on, SSE-KMS)
2. Create S3 bucket: `fanoni-scribe-output` (private, SSE-KMS)
3. Create IAM role: `FanoniHealthScribeRole`
   - Trust policy: `transcribe.amazonaws.com` can assume this role
   - Permissions: `s3:GetObject` on audio bucket, `s3:PutObject` on output bucket
4. Accept AWS HIPAA BAA in the AWS console
5. Confirm HealthScribe is available in `us-east-1` on your account
6. Set S3 lifecycle rule: delete audio objects after 30 days

---

## Open Questions

1. **Real-time vs batch:** HealthScribe now supports streaming (`StartMedicalScribeStream`). Should we stream audio live during the visit for real-time transcript, or batch upload at end? Streaming is better UX but more complex. Batch is simpler and works for most use cases.

2. **Offline mode:** What happens if the doctor is in a room with no connectivity? Should audio be recorded locally and uploaded when connection returns?

3. **Multi-doctor visit:** Some visits have 2 doctors (resident + attending). HealthScribe supports up to 2 speakers. How do we handle this?

4. **Audio quality on mobile:** Phone mic quality varies. Should we require an external Bluetooth mic for best results? Industry standard products (Suki, Ambience) recommend dedicated mic hardware.

5. **Fax fallback:** If the hospital EHR doesn't accept FHIR, we need to fax the note. This is already supported in Fanoni EHR — can we reuse the Sinch fax bot here?

---

## References

- [AWS HealthScribe — Official Docs](https://docs.aws.amazon.com/transcribe/latest/dg/health-scribe.html)
- [AWS HealthScribe Features](https://aws.amazon.com/healthscribe/features/)
- [AWS HealthScribe FAQs](https://aws.amazon.com/healthscribe/faqs/)
- [Ambient AI Scribes: Clinical Workflow Review — PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC12973079/)
- [What is an Ambient AI Scribe — AssemblyAI](https://www.assemblyai.com/blog/ambient-ai-scribe)
- [AI Medical Scribe Guide — Commure](https://www.commure.com/blog-scribe/ai-medical-scribe)
- [AWS HealthScribe Demo (reference implementation)](https://github.com/aws-samples/aws-healthscribe-demo)
- [Google Appoint-Ready (pre-visit intake reference)](https://huggingface.co/spaces/google/appoint-ready)
