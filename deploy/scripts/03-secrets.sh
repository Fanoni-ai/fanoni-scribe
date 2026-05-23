#!/usr/bin/env bash
# 03-secrets.sh — generate + store JWT secrets and DB password in Secret Manager.
#
# Cloud Run pulls these by reference at deploy time, so the values never live
# in env files committed to the repo.
#
# Idempotent: if a secret already exists, the existing version is kept.
# Re-run with FORCE_ROTATE=1 to add a NEW version (old versions stay readable
# until you disable them).

source "$(dirname "$0")/_env.sh"
require_gcloud

upsert_secret() {
  local name="$1" value="$2"
  if gcloud secrets describe "$name" >/dev/null 2>&1; then
    if [ "${FORCE_ROTATE:-0}" = "1" ]; then
      log "Rotating $name (adding new version)…"
      printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=-
    else
      ok "$name already exists — keeping current version."
    fi
  else
    log "Creating $name …"
    gcloud secrets create "$name" --replication-policy=automatic --quiet
    printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=-
  fi
  # Grant the runtime SA access.
  gcloud secrets add-iam-policy-binding "$name" \
    --member="serviceAccount:$SA_EMAIL" \
    --role=roles/secretmanager.secretAccessor \
    --quiet >/dev/null
}

# --- Database password (Cloud SQL `scribe` user) ---
DB_PW="${SQL_PASSWORD:-$(openssl rand -base64 24 | tr -d '=+/' | head -c 24)}"
upsert_secret "${APP_NAME}-db-password" "$DB_PW"

# --- JWT secrets ---
JWT_ACCESS="${JWT_ACCESS_SECRET:-$(openssl rand -base64 48)}"
JWT_REFRESH="${JWT_REFRESH_SECRET:-$(openssl rand -base64 48)}"
upsert_secret "${APP_NAME}-jwt-access"  "$JWT_ACCESS"
upsert_secret "${APP_NAME}-jwt-refresh" "$JWT_REFRESH"

# --- Initial owner password (printed once on first run only) ---
OWNER_PW="${SEED_OWNER_PASSWORD:-$(openssl rand -base64 16 | tr -d '=+/' | head -c 16)}"
upsert_secret "${APP_NAME}-owner-password" "$OWNER_PW"

# --- LLM / Vertex (Gemini API key is optional — Vertex AI uses ADC, not keys) ---
# Only stored if you also want public-API Gemini fallback. Skip otherwise.
if [ -n "${GOOGLE_AI_API_KEY:-}" ]; then
  upsert_secret "${APP_NAME}-google-ai-key" "$GOOGLE_AI_API_KEY"
fi
if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
  upsert_secret "${APP_NAME}-anthropic-key" "$ANTHROPIC_API_KEY"
fi
# Daily.co REST API key — required for POST /api/telemed/room (video room creation).
# Set DAILY_API_KEY in environment before running, or add it manually after:
#   echo -n "your-key" | gcloud secrets versions add fanoni-scribe-daily-api-key --data-file=-
if [ -n "${DAILY_API_KEY:-}" ]; then
  upsert_secret "${APP_NAME}-daily-api-key" "$DAILY_API_KEY"
fi

ok "Secrets created/verified in Secret Manager."

# Surface owner password only if we just generated it (first run).
if [ -z "${SEED_OWNER_PASSWORD:-}" ] && [ "${FORCE_ROTATE:-0}" != "1" ]; then
  echo
  echo "─────────────────────────────────────────────────────────────────"
  echo " First-time owner password (save this — never printed again):"
  echo "    ${OWNER_PW}"
  echo " Email: admin@fanoni.local"
  echo "─────────────────────────────────────────────────────────────────"
fi
