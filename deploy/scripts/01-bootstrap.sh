#!/usr/bin/env bash
# 01-bootstrap.sh — enable the GCP APIs we need and create the runtime SA.
#
# Idempotent. Safe to run multiple times.
#
# What it does:
#   • gcloud services enable …  (Cloud Run, SQL, Memorystore, Secret Manager,
#                                 VPC Access, Artifact Registry, Healthcare API)
#   • creates the runtime service account
#   • grants it the minimal roles for Vertex AI, Healthcare API, GCS, Cloud SQL
#     Client, Memorystore, Secret Manager

source "$(dirname "$0")/_env.sh"
require_gcloud

log "Enabling required GCP APIs on '$PROJECT_ID' …"
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  redis.googleapis.com \
  vpcaccess.googleapis.com \
  servicenetworking.googleapis.com \
  compute.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  healthcare.googleapis.com \
  aiplatform.googleapis.com \
  storage.googleapis.com \
  logging.googleapis.com \
  monitoring.googleapis.com \
  --quiet

ok "APIs enabled."

log "Ensuring runtime service account '$SA_EMAIL' exists …"
if ! gcloud iam service-accounts describe "$SA_EMAIL" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SERVICE_ACCOUNT" \
    --display-name "Fanoni Scribe runtime" \
    --description "Used by Cloud Run api + worker + scribe services"
else
  ok "Service account already exists."
fi

log "Granting roles to runtime SA …"
roles=(
  roles/cloudsql.client                  # connect to Cloud SQL
  roles/redis.viewer                     # discover Memorystore instances
  roles/secretmanager.secretAccessor     # read JWT + db secrets
  roles/storage.objectAdmin              # GCS audio bucket
  roles/healthcare.fhirResourceEditor    # FHIR Store read/write
  roles/aiplatform.user                  # Vertex AI Gemini
  roles/logging.logWriter
  roles/monitoring.metricWriter
)
for role in "${roles[@]}"; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:$SA_EMAIL" \
    --role="$role" \
    --condition=None \
    --quiet >/dev/null
done

ok "Runtime SA configured."
ok "Bootstrap complete. Next: ./02-artifact-registry.sh"
