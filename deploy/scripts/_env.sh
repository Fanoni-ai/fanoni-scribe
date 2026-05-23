#!/usr/bin/env bash
# Shared environment for every deploy script.
#
# All scripts source this file. Override any variable by exporting it before
# running, e.g.:
#
#   PROJECT_ID=my-project ./deploy/scripts/01-bootstrap.sh
#
# Secrets (Cloud SQL password, JWT secrets) are NEVER stored here — they
# live in Secret Manager and are referenced by name. See 03-secrets.sh.

set -euo pipefail

# ─── Project + region ──────────────────────────────────────────────────────
: "${PROJECT_ID:=fanoni}"
: "${REGION:=us-central1}"
: "${ZONE:=${REGION}-a}"

# ─── Naming ────────────────────────────────────────────────────────────────
: "${APP_NAME:=fanoni-scribe}"
: "${AR_REPO:=fanoni-scribe}"          # Artifact Registry repo
: "${SVC_API:=fanoni-api}"             # Cloud Run service: api
: "${SVC_WORKER:=fanoni-worker}"       # Cloud Run service: worker
: "${SVC_SCRIBE:=fanoni-scribe}"       # Cloud Run service: scribe (frontend)
: "${SQL_INSTANCE:=fanoni-pg}"
: "${SQL_DB:=scribe}"
: "${SQL_USER:=scribe}"
: "${REDIS_INSTANCE:=fanoni-redis}"
: "${VPC_CONNECTOR:=fanoni-vpc-conn}"
: "${SERVICE_ACCOUNT:=fanoni-scribe-runtime}"

# ─── Cloud SQL sizing ──────────────────────────────────────────────────────
: "${SQL_TIER:=db-custom-1-3840}"      # 1 vCPU, 3.75 GB — ~$35/mo
: "${SQL_DISK_GB:=10}"
: "${SQL_DISK_TYPE:=SSD}"

# ─── Memorystore (Redis) sizing ────────────────────────────────────────────
: "${REDIS_SIZE_GB:=1}"
: "${REDIS_TIER:=BASIC}"               # BASIC = single node. STANDARD_HA = $2x.
: "${REDIS_VERSION:=redis_7_0}"

# ─── Reuse existing buckets/stores ─────────────────────────────────────────
: "${GCS_BUCKET:=fanoni-scribe-audio}"
: "${FHIR_DATASET:=fanoni-ehr}"
: "${FHIR_STORE:=synthea-r4}"

# ─── EHR integration ───────────────────────────────────────────────────────
# Fanoni EHR FHIR server base URL — used by the SSO endpoint to validate
# doctor tokens via OIDC /oauth2/userinfo.
: "${EHR_FHIR_BASE_URL:=https://fhir.fanoni.ai}"

# ─── Image tag (overridden by build script) ────────────────────────────────
: "${IMAGE_TAG:=$(date -u +%Y%m%d-%H%M%S)}"

# Derived paths.
AR_REGION_HOST="${REGION}-docker.pkg.dev"
AR_BASE="${AR_REGION_HOST}/${PROJECT_ID}/${AR_REPO}"
IMG_API="${AR_BASE}/api"
IMG_SCRIBE="${AR_BASE}/scribe"

# Service-account email (created in 01-bootstrap.sh).
SA_EMAIL="${SERVICE_ACCOUNT}@${PROJECT_ID}.iam.gserviceaccount.com"

# Helper.
log() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()  { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
warn(){ printf '\033[1;33m! %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

# Verify gcloud is authenticated to the right project.
require_gcloud() {
  command -v gcloud >/dev/null || die "gcloud CLI not installed"
  local active
  active=$(gcloud config get-value project 2>/dev/null || true)
  if [ "$active" != "$PROJECT_ID" ]; then
    warn "gcloud project is '$active' — switching to '$PROJECT_ID'"
    gcloud config set project "$PROJECT_ID" >/dev/null
  fi
}
