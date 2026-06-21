#!/usr/bin/env bash
# 10-deploy-worker.sh — Cloud Run service: BullMQ worker.
#
# Same image as api, different entrypoint (node dist/worker.js, which now
# binds an HTTP health endpoint on $PORT so Cloud Run's startup probe passes).
# Internal-only ingress; receives no external traffic.

source "$(dirname "$0")/_env.sh"
require_gcloud

PRIVATE_IP=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(ipAddresses[0].ipAddress)')
REDIS_HOST=$(gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" --format='value(host)')
REDIS_PORT=$(gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" --format='value(port)')

log "Deploying worker service '$SVC_WORKER' …"
gcloud run deploy "$SVC_WORKER" \
  --image="$IMG_API:latest" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --vpc-connector="$VPC_CONNECTOR" \
  --vpc-egress=private-ranges-only \
  --ingress=internal \
  --no-allow-unauthenticated \
  --min-instances=1 \
  --max-instances=5 \
  --concurrency=1 \
  --cpu=1 \
  --memory=1Gi \
  --port=8080 \
  --timeout=600 \
  --no-cpu-throttling \
  --command="sh" \
  --args="-c,export DATABASE_URL=\"postgres://${SQL_USER}:\$POSTGRES_PASSWORD@${PRIVATE_IP}:5432/${SQL_DB}\" && node dist/worker.js" \
  --set-env-vars="^@^NODE_ENV=production@GOOGLE_CLOUD_PROJECT=$PROJECT_ID@GOOGLE_CLOUD_LOCATION=$REGION@GOOGLE_GENAI_VERTEX=true@GCS_BUCKET=$GCS_BUCKET@STORAGE_DRIVER=gcs@GCP_FHIR_DATASET=$FHIR_DATASET@GCP_FHIR_STORE=$FHIR_STORE@FHIR_BACKEND=both@REDIS_URL=redis://${REDIS_HOST}:${REDIS_PORT}@WORKER_CONCURRENCY=2@FRONTEND_ORIGIN=*@ICD10_PROVIDER=gemini@GEMINI_PRO_MODEL=gemini-3.1-pro-preview@GEMINI_FLASH_MODEL=gemini-3.5-flash@GEMINI_LOCATION=global@AWS_REGION=us-east-2@ICD10_AUGMENT_AWS=true" \
  --set-secrets="\
POSTGRES_PASSWORD=${APP_NAME}-db-password:latest,\
JWT_ACCESS_SECRET=${APP_NAME}-jwt-access:latest,\
JWT_REFRESH_SECRET=${APP_NAME}-jwt-refresh:latest,\
AWS_ACCESS_KEY_ID=ses-aws-access-key-id:latest,\
AWS_SECRET_ACCESS_KEY=ses-aws-secret-access-key:latest" \
  --labels="app=$APP_NAME,role=worker" \
  --quiet

ok "worker deployed (always-on, min=1, no CPU throttling)."
