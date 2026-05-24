#!/usr/bin/env bash
# 16-ses-secrets.sh — stash SES runtime IAM creds into GCP Secret Manager,
# grant the api Cloud Run service account access.
#
# Run AFTER 15-ses-setup.sh prints the AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY.
#
# Usage (interactive, pasted values never echo back):
#   ./deploy/scripts/16-ses-secrets.sh
#
# Or pipe in for automation:
#   echo "AKIA...:secret..." | ./deploy/scripts/16-ses-secrets.sh

set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/_env.sh"
require_gcloud

: "${SECRET_AWS_KEY_ID:=ses-aws-access-key-id}"
: "${SECRET_AWS_SECRET:=ses-aws-secret-access-key}"

log "Granting api service account access to existing SES secrets (or creating them)"

# Read keys from env OR prompt interactively (silent)
if [ -n "${AWS_ACCESS_KEY_ID:-}" ] && [ -n "${AWS_SECRET_ACCESS_KEY:-}" ]; then
  AK="$AWS_ACCESS_KEY_ID"
  SK="$AWS_SECRET_ACCESS_KEY"
else
  printf "AWS_ACCESS_KEY_ID (paste): "
  read -r AK
  printf "AWS_SECRET_ACCESS_KEY (paste, hidden): "
  stty -echo; read -r SK; stty echo; echo ""
fi

[ -z "$AK" ] && die "AWS_ACCESS_KEY_ID required"
[ -z "$SK" ] && die "AWS_SECRET_ACCESS_KEY required"

# Helper — create the secret if missing, else add a new version
upsert_secret() {
  local name="$1" value="$2"
  if gcloud secrets describe "$name" --project="$PROJECT_ID" >/dev/null 2>&1; then
    printf '%s' "$value" | gcloud secrets versions add "$name" \
      --project="$PROJECT_ID" --data-file=- >/dev/null
    ok "Updated secret $name (new version)"
  else
    printf '%s' "$value" | gcloud secrets create "$name" \
      --project="$PROJECT_ID" --data-file=- \
      --replication-policy=automatic >/dev/null
    ok "Created secret $name"
  fi
  gcloud secrets add-iam-policy-binding "$name" \
    --project="$PROJECT_ID" \
    --member="serviceAccount:$SA_EMAIL" \
    --role=roles/secretmanager.secretAccessor >/dev/null
}

upsert_secret "$SECRET_AWS_KEY_ID" "$AK"
upsert_secret "$SECRET_AWS_SECRET" "$SK"

ok "Secrets in Secret Manager + api SA granted access"
echo ""
echo "To wire onto Cloud Run (re-run 09-deploy-api.sh after this), the deploy script"
echo "will mount these env vars:"
echo "  AWS_ACCESS_KEY_ID     = projects/$PROJECT_ID/secrets/$SECRET_AWS_KEY_ID:latest"
echo "  AWS_SECRET_ACCESS_KEY = projects/$PROJECT_ID/secrets/$SECRET_AWS_SECRET:latest"
