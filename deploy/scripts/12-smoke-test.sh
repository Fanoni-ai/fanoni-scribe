#!/usr/bin/env bash
# 12-smoke-test.sh — verify the live Cloud Run stack end-to-end.
#
# Checks:
#   1. scribe /healthz
#   2. scribe /api/health  (proxied to api)
#   3. /api/auth/login with the seeded owner
#   4. /api/patients listing
#   5. (optional) FHIR Store reachable
#
# Prints a final summary. Exits non-zero if anything fails.

source "$(dirname "$0")/_env.sh"
require_gcloud

SCRIBE_URL=$(gcloud run services describe "$SVC_SCRIBE" --region="$REGION" --format='value(status.url)')
[ -n "$SCRIBE_URL" ] || die "scribe service not deployed"

OWNER_PW=$(gcloud secrets versions access latest --secret="${APP_NAME}-owner-password")

pass=0
fail=0
check() {
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then
    ok "$label"
    pass=$((pass+1))
  else
    warn "FAIL: $label"
    fail=$((fail+1))
  fi
}

log "Smoke testing $SCRIBE_URL …"

# 1. SPA root (Cloud Run intercepts /healthz, so use /)
check "scribe / returns the SPA" \
  bash -c "curl -fsS '$SCRIBE_URL/' | grep -q '<title>'"

# 2. /api/health proxied
HEALTH_JSON=$(curl -fsS "$SCRIBE_URL/api/health" || true)
if echo "$HEALTH_JSON" | grep -q '"ok":true'; then
  ok "scribe → api /health is OK"
  pass=$((pass+1))
else
  warn "FAIL: scribe → api /health: $HEALTH_JSON"
  fail=$((fail+1))
fi

# 3. Login
LOGIN_JSON=$(curl -fsS -X POST "$SCRIBE_URL/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"admin@fanoni.local\",\"password\":\"$OWNER_PW\"}" || true)
TOKEN=$(echo "$LOGIN_JSON" | python3 -c 'import sys,json; print(json.loads(sys.stdin.read()).get("accessToken",""))' 2>/dev/null || true)
if [ -n "$TOKEN" ]; then
  ok "owner login succeeded"
  pass=$((pass+1))
else
  warn "FAIL: owner login: $LOGIN_JSON"
  fail=$((fail+1))
fi

# 4. Patients list
if [ -n "$TOKEN" ]; then
  PATIENT_LIST=$(curl -fsS -H "Authorization: Bearer $TOKEN" "$SCRIBE_URL/api/patients" || true)
  if echo "$PATIENT_LIST" | grep -q '"patients"'; then
    ok "patients endpoint returns a list"
    pass=$((pass+1))
  else
    warn "FAIL: patients endpoint: $PATIENT_LIST"
    fail=$((fail+1))
  fi
fi

echo
log "Smoke summary: $pass pass · $fail fail"
[ "$fail" = "0" ] || exit 1
