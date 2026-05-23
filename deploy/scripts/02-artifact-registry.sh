#!/usr/bin/env bash
# 02-artifact-registry.sh — create the Docker repo that holds our images.
#
# Idempotent.

source "$(dirname "$0")/_env.sh"
require_gcloud

log "Ensuring Artifact Registry repo '$AR_REPO' in '$REGION' …"
if ! gcloud artifacts repositories describe "$AR_REPO" --location="$REGION" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$AR_REPO" \
    --repository-format=docker \
    --location="$REGION" \
    --description "Fanoni Scribe container images"
else
  ok "Repo already exists."
fi

log "Configuring local docker auth for $AR_REGION_HOST …"
gcloud auth configure-docker "$AR_REGION_HOST" --quiet

ok "Artifact Registry ready at $AR_BASE"
