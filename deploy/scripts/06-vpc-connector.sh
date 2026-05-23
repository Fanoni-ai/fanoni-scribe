#!/usr/bin/env bash
# 06-vpc-connector.sh — Serverless VPC Access connector.
#
# Cloud Run services need this to reach Cloud SQL's + Memorystore's private IPs.

source "$(dirname "$0")/_env.sh"
require_gcloud

if gcloud compute networks vpc-access connectors describe "$VPC_CONNECTOR" --region="$REGION" >/dev/null 2>&1; then
  ok "VPC connector '$VPC_CONNECTOR' already exists."
else
  log "Creating VPC connector '$VPC_CONNECTOR' (~3 minutes)…"
  gcloud compute networks vpc-access connectors create "$VPC_CONNECTOR" \
    --region="$REGION" \
    --network=default \
    --range=10.8.0.0/28 \
    --min-instances=2 \
    --max-instances=3 \
    --machine-type=e2-micro
fi

ok "VPC connector ready: projects/$PROJECT_ID/locations/$REGION/connectors/$VPC_CONNECTOR"
