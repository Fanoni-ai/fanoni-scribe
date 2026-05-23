#!/usr/bin/env bash
# 05-memorystore.sh — provision Memorystore for Redis (BullMQ broker).
#
# Configuration:
#   • Redis 7
#   • BASIC tier (single node — STANDARD_HA doubles cost; we don't need HA
#     yet because BullMQ retries on the api side handle redis hiccups)
#   • 1 GB capacity
#   • Private IP on the default VPC

source "$(dirname "$0")/_env.sh"
require_gcloud

if gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" >/dev/null 2>&1; then
  ok "Memorystore instance '$REDIS_INSTANCE' already exists."
else
  log "Creating Memorystore Redis '$REDIS_INSTANCE' (~5 minutes)…"
  gcloud redis instances create "$REDIS_INSTANCE" \
    --size="$REDIS_SIZE_GB" \
    --region="$REGION" \
    --redis-version="$REDIS_VERSION" \
    --tier="$REDIS_TIER" \
    --network=default \
    --connect-mode=PRIVATE_SERVICE_ACCESS \
    --quiet
fi

REDIS_HOST=$(gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" --format='value(host)')
REDIS_PORT=$(gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" --format='value(port)')

ok "Memorystore ready:"
echo "    host : $REDIS_HOST"
echo "    port : $REDIS_PORT"
echo "    REDIS_URL: redis://${REDIS_HOST}:${REDIS_PORT}"
