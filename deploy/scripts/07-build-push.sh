#!/usr/bin/env bash
# 07-build-push.sh — build the api + scribe images and push to Artifact Registry.
#
# Uses Cloud Build (server-side) so we don't depend on the user's local Docker
# being able to push linux/amd64 images. Tags both with $IMAGE_TAG and 'latest'.

source "$(dirname "$0")/_env.sh"
require_gcloud

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

log "Building + pushing api image → $IMG_API:$IMAGE_TAG"
gcloud builds submit "$REPO_ROOT/apps/api" \
  --tag "$IMG_API:$IMAGE_TAG" \
  --region="$REGION" \
  --quiet

gcloud artifacts docker tags add "$IMG_API:$IMAGE_TAG" "$IMG_API:latest" --quiet

log "Building + pushing scribe image → $IMG_SCRIBE:$IMAGE_TAG"
gcloud builds submit "$REPO_ROOT" \
  --tag "$IMG_SCRIBE:$IMAGE_TAG" \
  --region="$REGION" \
  --quiet

gcloud artifacts docker tags add "$IMG_SCRIBE:$IMAGE_TAG" "$IMG_SCRIBE:latest" --quiet

ok "Images pushed:"
echo "    $IMG_API:$IMAGE_TAG"
echo "    $IMG_SCRIBE:$IMAGE_TAG"
echo
echo "    Export IMAGE_TAG=$IMAGE_TAG for the deploy scripts (or use :latest)."
