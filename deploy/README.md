# Fanoni Scribe — Cloud Run deployment

Production deployment to **Google Cloud Run + Cloud SQL + Memorystore**.
Region: **us-central1**. Project: **fanoni**.

See [`PLAN.md`](./PLAN.md) for the architecture diagram, cost projection, and
design decisions.

---

## One-shot deploy

```sh
# Authenticate to the right account once.
gcloud auth login
gcloud auth application-default login
gcloud config set project fanoni

# Then:
./deploy/scripts/run-all.sh
```

The whole thing takes **~20 minutes** end-to-end (Cloud SQL provisioning is
the long pole at ~10 min). Every step is idempotent — safe to re-run.

When `run-all.sh` finishes it prints the scribe service URL. Visit it in a
browser. The first-time owner password is shown by `03-secrets.sh` on first
run; retrieve later with:

```sh
gcloud secrets versions access latest --secret=fanoni-scribe-owner-password
```

---

## Step-by-step (when something breaks)

| # | Script | What it does | Slow? |
|---|---|---|---|
| 01 | `01-bootstrap.sh` | Enable GCP APIs, create runtime service account, grant roles | 30 s |
| 02 | `02-artifact-registry.sh` | Create Docker registry, configure local auth | 10 s |
| 03 | `03-secrets.sh` | Generate + store JWT / DB / owner secrets in Secret Manager | 10 s |
| 04 | `04-cloudsql.sh` | Provision Cloud SQL Postgres 16, private IP, daily backups, PITR | **~10 min** |
| 05 | `05-memorystore.sh` | Provision Memorystore Redis 7 (BASIC, 1 GB) | **~5 min** |
| 06 | `06-vpc-connector.sh` | Serverless VPC Access connector (Cloud Run → private IPs) | ~3 min |
| 07 | `07-build-push.sh` | Build api + scribe images via Cloud Build, push to Artifact Registry | ~3 min |
| 08 | `08-migrate-job.sh migrate` | Run DB migrations via Cloud Run Job | ~1 min |
| 08 | `08-migrate-job.sh seed` | Seed default tenant + Owner user | ~1 min |
| 09 | `09-deploy-api.sh` | Deploy api service (internal-only, min=1) | ~1 min |
| 10 | `10-deploy-worker.sh` | Deploy BullMQ worker service (internal-only, always-on, no CPU throttling) | ~1 min |
| 11 | `11-deploy-scribe.sh` | Deploy scribe (frontend + nginx reverse proxy, public) | ~1 min |
| 12 | `12-smoke-test.sh` | Curl `/healthz`, `/api/health`, login, list patients | 5 s |

Each script sources `_env.sh`. Override any variable by exporting it first:

```sh
PROJECT_ID=my-other-project REGION=europe-west4 ./run-all.sh
```

---

## Re-deploying after a code change

```sh
./deploy/scripts/07-build-push.sh        # build + push images
./deploy/scripts/09-deploy-api.sh         # rolling-update api
./deploy/scripts/10-deploy-worker.sh      # rolling-update worker
./deploy/scripts/11-deploy-scribe.sh      # rolling-update scribe
```

Cloud Run runs the new revision alongside the old, then shifts traffic — no
downtime. Roll back instantly via the Cloud Run console (revisions tab).

DB migrations:

```sh
./deploy/scripts/08-migrate-job.sh migrate
```

---

## What lives where

| | Where |
|---|---|
| Source of truth (Postgres) | Cloud SQL `fanoni-pg` (private IP, daily backups + 7-day PITR) |
| Audio blobs (PHI) | GCS `fanoni-scribe-audio`, 30-day lifecycle, SSE-KMS |
| FHIR resources (PHI) | Healthcare API `fanoni-ehr/synthea-r4` (live) |
| BullMQ broker | Memorystore Redis `fanoni-redis` |
| Container images | Artifact Registry `us-central1-docker.pkg.dev/fanoni/fanoni-scribe` |
| Secrets (DB pw, JWT, owner pw) | Secret Manager (`fanoni-scribe-*`) |
| Logs | Cloud Logging (auto-shipped from Cloud Run stdout) |
| Telemetry / alerts | Cloud Monitoring (Tier 2.6) |

---

## What's NOT in this tier

These come next. Each is a separate, independently shippable change.

| Tier | Item | Why later |
|---|---|---|
| 2.3 | Cloud Load Balancer + `app.fanoni.health` TLS | Adds ~$18/mo + 1 day. Defer until smoke tests on `*.run.app` pass. |
| 2.4 | Log-based metrics + Cloud Logging exports | Cloud Run auto-ships stdout — usable but raw |
| 2.5 | GCS backup of Postgres dump (defense in depth on top of Cloud SQL's own backups) | Cloud SQL daily backups already cover us |
| 2.6 | Cloud Monitoring alerts on 500-rate, p95, queue depth | Want real traffic first |
| 2.7 | GitHub Actions → Cloud Build trigger | Manual `07-build-push.sh` works until we have a team |

---

## Tearing it down

Free all billable resources (audio + FHIR data are NOT deleted):

```sh
gcloud run services delete fanoni-scribe fanoni-api fanoni-worker --region us-central1 --quiet
gcloud sql instances delete fanoni-pg --quiet
gcloud redis instances delete fanoni-redis --region us-central1 --quiet
gcloud compute networks vpc-access connectors delete fanoni-vpc-conn --region us-central1 --quiet
# Artifact Registry images, Secret Manager secrets, and the IAM bindings
# don't cost anything meaningful — leave them.
```

Or comprehensively (also deletes audio + FHIR data — use with care):

```sh
gsutil rm -r gs://fanoni-scribe-audio/**     # PHI! confirm first
gcloud healthcare fhir-stores delete synthea-r4 --dataset=fanoni-ehr --location=us-central1
```
