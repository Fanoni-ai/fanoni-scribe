#!/usr/bin/env bash
# 11-deploy-scribe.sh — Cloud Run service: scribe (frontend + nginx reverse proxy).
#
# Public-facing. Forwards /api/* to the api service's Cloud Run URL.
# nginx config is templated — API_BACKEND + API_HOST are env-substituted at
# container boot.

source "$(dirname "$0")/_env.sh"
require_gcloud

API_URL=$(gcloud run services describe "$SVC_API" --region="$REGION" --format='value(status.url)' 2>/dev/null || true)
[ -n "$API_URL" ] || die "api service not deployed yet — run 09-deploy-api.sh first"
API_HOST="${API_URL#https://}"

log "Deploying scribe service '$SVC_SCRIBE' →  /api/* proxies to $API_URL"
# Attach the VPC connector with --vpc-egress=all-traffic so the proxy_pass to
# the api's *.run.app URL routes via the VPC. That makes scribe→api count as
# 'internal' traffic, which is what api's --ingress=internal-and-cloud-load-balancing
# allows. (Public traffic to scribe still works — ingress=all on scribe.)
gcloud run deploy "$SVC_SCRIBE" \
  --image="$IMG_SCRIBE:latest" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --vpc-connector="$VPC_CONNECTOR" \
  --vpc-egress=all-traffic \
  --ingress=all \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=10 \
  --concurrency=80 \
  --cpu=1 \
  --memory=256Mi \
  --port=8080 \
  --timeout=300 \
  --set-env-vars="API_BACKEND=$API_URL,API_HOST=$API_HOST" \
  --labels="app=$APP_NAME,role=scribe" \
  --quiet

# Allow the runtime SA to invoke api (scribe runs as the same SA).
log "Granting run.invoker on api to scribe…"
gcloud run services add-iam-policy-binding "$SVC_API" \
  --region="$REGION" \
  --member="serviceAccount:$SA_EMAIL" \
  --role=roles/run.invoker \
  --quiet >/dev/null

SCRIBE_URL=$(gcloud run services describe "$SVC_SCRIBE" --region="$REGION" --format='value(status.url)')

ok "scribe deployed:"
echo "    URL : $SCRIBE_URL"
echo
echo "    Visit it in your browser to log in. The first owner password was"
echo "    printed by ./03-secrets.sh on first run — pull it back with:"
echo "      gcloud secrets versions access latest --secret=${APP_NAME}-owner-password"
