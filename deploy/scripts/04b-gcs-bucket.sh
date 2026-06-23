#!/usr/bin/env bash
# 04b-gcs-bucket.sh — provision the GCS audio bucket + 30-day lifecycle.
#
# This MUST run before deploying the api / worker — the storage driver
# expects the bucket to exist at boot time.
#
# Retention lockstep (#150): the 30-day lifecycle here is the floor for
# what the runtime can offer. Bumping this number REQUIRES bumping
# AUDIO_RETENTION_BUCKET_CAP_DAYS in apps/api/src/lib/retention.ts to
# match, in this order:
#   1. update retention.ts (deploy goes out — UI still offers only
#      the OLD lower values, which is safe)
#   2. re-run THIS script against prod (storage now keeps audio longer)
#   3. UI auto-picks up the new cap from GET /api/tenant on next load
# Reversing that order would have the UI offer a number the bucket
# does not yet honor — i.e. the consent text would lie.
#
# Configuration:
#   • Bucket name : $GCS_BUCKET (default fanoni-scribe-audio)
#   • Region      : $REGION    (default us-central1)
#   • Storage class: STANDARD (low-latency reads for audio playback)
#   • Encryption  : Google-managed key by default
#   • Lifecycle   : DELETE objects older than 30 days
#   • Versioning  : OFF (audio is write-once; no need to keep prior versions)
#   • Uniform bucket-level access : ON (IAM, not ACLs)
#
# Idempotent. Safe to re-run. Lifecycle rule is upserted each time.

source "$(dirname "$0")/_env.sh"
require_gcloud

log "Ensuring GCS bucket gs://$GCS_BUCKET in $REGION …"
if ! gcloud storage buckets describe "gs://$GCS_BUCKET" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://$GCS_BUCKET" \
    --location="$REGION" \
    --default-storage-class=STANDARD \
    --uniform-bucket-level-access \
    --no-public-access-prevention \
    --quiet
  ok "Bucket created."
else
  ok "Bucket already exists."
fi

log "Applying 30-day delete lifecycle rule …"
LIFECYCLE_JSON="$(mktemp)"
cat > "$LIFECYCLE_JSON" <<'JSON'
{
  "lifecycle": {
    "rule": [
      {
        "action": { "type": "Delete" },
        "condition": {
          "age": 30,
          "matchesPrefix": [""]
        }
      }
    ]
  }
}
JSON
gcloud storage buckets update "gs://$GCS_BUCKET" \
  --lifecycle-file="$LIFECYCLE_JSON" \
  --quiet
rm -f "$LIFECYCLE_JSON"
ok "Lifecycle: delete objects > 30 days."

log "Granting runtime SA storage.objectAdmin on the bucket …"
gcloud storage buckets add-iam-policy-binding "gs://$GCS_BUCKET" \
  --member="serviceAccount:$SA_EMAIL" \
  --role=roles/storage.objectAdmin \
  --quiet >/dev/null
ok "SA permissions granted."

ok "GCS bucket ready: gs://$GCS_BUCKET (30-day lifecycle, uniform IAM)."
