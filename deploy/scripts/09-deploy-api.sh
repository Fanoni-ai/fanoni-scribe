#!/usr/bin/env bash
# 09-deploy-api.sh — Cloud Run service: api.
#
# Internal-only ingress; only the scribe service (and later the LB) can reach
# it. Mounted into the VPC for Cloud SQL + Memorystore access.

source "$(dirname "$0")/_env.sh"
require_gcloud

PRIVATE_IP=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(ipAddresses[0].ipAddress)')
REDIS_HOST=$(gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" --format='value(host)')
REDIS_PORT=$(gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" --format='value(port)')

# Built at runtime: DATABASE_URL substitutes the postgres password from a
# secret-injected env var ($POSTGRES_PASSWORD).
ENTRY_CMD="sh -c 'export DATABASE_URL=\"postgres://${SQL_USER}:\${POSTGRES_PASSWORD}@${PRIVATE_IP}:5432/${SQL_DB}\" && node dist/index.js'"

log "Deploying api service '$SVC_API' …"
gcloud run deploy "$SVC_API" \
  --image="$IMG_API:latest" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --vpc-connector="$VPC_CONNECTOR" \
  --vpc-egress=private-ranges-only \
  --ingress=internal-and-cloud-load-balancing \
  --allow-unauthenticated \
  --min-instances=1 \
  --max-instances=10 \
  --concurrency=80 \
  --cpu=1 \
  --memory=512Mi \
  --port=8080 \
  --timeout=300 \
  --command="sh" \
  --args="-c,export DATABASE_URL=\"postgres://${SQL_USER}:\$POSTGRES_PASSWORD@${PRIVATE_IP}:5432/${SQL_DB}\" && node dist/index.js" \
  --set-env-vars="^|^NODE_ENV=production|GOOGLE_CLOUD_PROJECT=$PROJECT_ID|GOOGLE_CLOUD_LOCATION=$REGION|GOOGLE_GENAI_VERTEX=true|GCS_BUCKET=$GCS_BUCKET|STORAGE_DRIVER=gcs|GCP_FHIR_DATASET=$FHIR_DATASET|GCP_FHIR_STORE=$FHIR_STORE|FHIR_BACKEND=both|REDIS_URL=redis://${REDIS_HOST}:${REDIS_PORT}|EHR_FHIR_BASE_URL=$EHR_FHIR_BASE_URL|GOOGLE_OAUTH_CLIENT_ID=${GOOGLE_OAUTH_CLIENT_ID:-}|FRONTEND_ORIGIN=$FRONTEND_ORIGIN|BCRYPT_ROUNDS=12|MAX_AUDIO_MB=200|ICD10_PROVIDER=gemini|GEMINI_PRO_MODEL=gemini-3.1-pro-preview|GEMINI_FLASH_MODEL=gemini-3.5-flash|GEMINI_LOCATION=global|ICD10_AUGMENT_AWS=true|EMAIL_ADAPTER=ses|EMAIL_FROM=Fanoni Scribe <noreply@fanoni.ai>|AWS_REGION=us-east-2|AWS_SES_CONFIG_SET=fanoni-scribe-events|AWS_SNS_TOPIC_ARN=arn:aws:sns:us-east-2:567752769360:fanoni-scribe-ses-events" \
  --set-secrets="\
POSTGRES_PASSWORD=${APP_NAME}-db-password:latest,\
JWT_ACCESS_SECRET=${APP_NAME}-jwt-access:latest,\
JWT_REFRESH_SECRET=${APP_NAME}-jwt-refresh:latest,\
DAILY_API_KEY=${APP_NAME}-daily-api-key:latest,\
AWS_ACCESS_KEY_ID=ses-aws-access-key-id:latest,\
AWS_SECRET_ACCESS_KEY=ses-aws-secret-access-key:latest" \
  --labels="app=$APP_NAME,role=api" \
  --quiet

API_URL=$(gcloud run services describe "$SVC_API" --region="$REGION" --format='value(status.url)')

# The scribe service needs to invoke the api — grant run.invoker.
log "Granting run.invoker on api to runtime SA so scribe can call it…"
gcloud run services add-iam-policy-binding "$SVC_API" \
  --region="$REGION" \
  --member="serviceAccount:$SA_EMAIL" \
  --role=roles/run.invoker \
  --quiet >/dev/null

ok "api deployed:"
echo "    URL  : $API_URL (internal-only)"
echo "    Host : ${API_URL#https://}"
