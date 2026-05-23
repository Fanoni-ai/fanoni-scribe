#!/usr/bin/env bash
# 08-migrate-job.sh — run Postgres migrations + seed via a Cloud Run Job.
#
# Cloud Run Jobs run a container to completion, then exit. They share the same
# VPC connector + service-account setup as Cloud Run services, so they can
# reach the Cloud SQL private IP and pull Secret Manager values.
#
# We use ONE job, parameterized by an arg: 'migrate' or 'seed'.

source "$(dirname "$0")/_env.sh"
require_gcloud

PRIVATE_IP=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(ipAddresses[0].ipAddress)')
DATABASE_URL="postgres://${SQL_USER}:%PASSWORD%@${PRIVATE_IP}:5432/${SQL_DB}"

JOB_NAME="${APP_NAME}-migrate"
ENTRY_CMD="${1:-migrate}"   # 'migrate' or 'seed'

case "$ENTRY_CMD" in
  migrate) NODE_CMD="node dist/db/migrate.js" ;;
  seed)    NODE_CMD="node dist/db/seed.js"    ;;
  *)       die "usage: $0 [migrate|seed]" ;;
esac

log "Creating/updating Cloud Run Job '$JOB_NAME' ($ENTRY_CMD)…"

# We pass DATABASE_URL with a placeholder, then Cloud Run substitutes the
# password from Secret Manager at runtime via --update-secrets.
gcloud run jobs deploy "$JOB_NAME" \
  --image="$IMG_API:latest" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --vpc-connector="$VPC_CONNECTOR" \
  --vpc-egress=private-ranges-only \
  --set-env-vars="NODE_ENV=production,DATABASE_URL=${DATABASE_URL/\%PASSWORD\%/__PW__},GOOGLE_CLOUD_PROJECT=$PROJECT_ID,GOOGLE_CLOUD_LOCATION=$REGION,GOOGLE_GENAI_VERTEX=true,GCS_BUCKET=$GCS_BUCKET,STORAGE_DRIVER=gcs,GCP_FHIR_DATASET=$FHIR_DATASET,GCP_FHIR_STORE=$FHIR_STORE,FHIR_BACKEND=both,FRONTEND_ORIGIN=*" \
  --set-secrets="POSTGRES_PASSWORD=${APP_NAME}-db-password:latest,JWT_ACCESS_SECRET=${APP_NAME}-jwt-access:latest,JWT_REFRESH_SECRET=${APP_NAME}-jwt-refresh:latest,SEED_OWNER_PASSWORD=${APP_NAME}-owner-password:latest" \
  --command="sh" \
  --args="-c,export DATABASE_URL=\"postgres://${SQL_USER}:\$POSTGRES_PASSWORD@${PRIVATE_IP}:5432/${SQL_DB}\" && ${NODE_CMD}" \
  --max-retries=1 \
  --task-timeout=10m \
  --quiet

log "Executing job…"
gcloud run jobs execute "$JOB_NAME" --region="$REGION" --wait

ok "Job '$JOB_NAME' ($ENTRY_CMD) finished."
