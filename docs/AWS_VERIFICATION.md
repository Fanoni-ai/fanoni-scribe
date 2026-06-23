# AWS verification runbook

> How to PROVE the AWS integrations (Comprehend Medical augment, SES email)
> are working in any environment — per-visit, per-service, and per-account.
> Companion to issue #57; provenance semantics in CLAUDE.md gotchas 17/18.

## 1. Comprehend Medical augment (ICD-10 / RxNorm / SNOMED)

### Per-environment flags (10 seconds)
```sh
curl -s -H "Authorization: Bearer $TOKEN" $BASE/api/health/details \
  | jq .pipeline.comprehendMedicalAugment
# expect: { active: true, configured: true, region: "us-east-2", minScore: 0.45, ... }
```
`configured` = AWS keys mounted. `active` = `ICD10_AUGMENT_AWS=true`. Both
must be true in prod (wired by `deploy/scripts/09-deploy-api.sh` /
`10-deploy-worker.sh` — the WORKER needs the keys; it runs the augment).

### Per-visit provenance (the ground truth)
Every code in `visits.soap.icd10[]` carries `source`:

| `source` | Meaning | UI badge |
|---|---|---|
| `llm+aws-comprehend-medical` | both vendors agreed | ✓ VERIFIED (green) |
| `aws-comprehend-medical` | Comprehend caught what the LLM missed | AWS (amber) |
| `llm` / absent | LLM only (augment off, failed, or legacy row) | none |

Aggregate report over the last N visits:
```sh
OWNER_PASSWORD=... LIMIT=20 node e2e/reports/aws-augment-report.mjs
```
Exits non-zero if the augment claims active but produced zero AWS-sourced
codes in the window.

### Worker logs (per-run evidence + failure diagnosis)
```sh
# local
docker compose logs worker | grep -E "comprehend|augmented"
# prod
gcloud logging read 'resource.labels.service_name="fanoni-worker"' \
  --project=fanoni --limit=200 --format='value(jsonPayload.msg)' | grep -i comprehend
```
Exact log lines emitted by `apps/api/src/services/pipeline.ts`:
- success: `pipeline: step 3 icd-10 augmented (aws-comprehend-medical)` with
  fields `llmCodes / agreed / addedByComprehend / droppedAsNegated`
- not enabled: `pipeline: comprehend augment skipped — unconfigured`
- op failure (fails soft, visit still completes): per-op
  `pipeline: comprehend ICD-10 augment failed — keeping LLM codes only`

Common failure: `SubscriptionRequiredException` = the AWS account hasn't
opted into Comprehend Medical (console → Comprehend Medical → run one
real-time analysis once — gotcha 17).

### Account level (AWS console)
- **CloudTrail → Event history**: event names `InferICD10CM`,
  `InferRxNorm`, `InferSNOMEDCT` (region us-east-2) — proves calls land,
  shows caller identity (the SES IAM user).
- **Cost Explorer**: filter service "Comprehend Medical" — ≈$0.06 per
  visit (3 ops). A flat $0 with `active:true` means calls aren't leaving.

## 2. SES email
- Suppression list (Owner-only API): `GET /api/admin/suppressions` — every
  send checks this table first (gotcha 14; never bypass `dispatch()`).
- Delivery events: SES → SNS → `POST /api/webhooks/ses`
  (signature-validated). Bounces/complaints appear as suppression rows.
- AWS console: SES → Account dashboard (reputation, sending stats),
  Configuration set `fanoni-scribe-events` → event destinations.

## 3. When the report and reality disagree
1. Health says active but report shows 0 AWS codes → worker logs (§1).
2. Logs show success but UI shows no badges → check the surface preserves
   `soap.icd10[].source` (gotcha 18 — never strip on transform).
3. CloudTrail empty → wrong region (us-east-2) or the env keys aren't the
   account you're looking at.
