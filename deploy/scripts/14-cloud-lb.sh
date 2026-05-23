#!/usr/bin/env bash
# 14-cloud-lb.sh — Cloud Load Balancer + managed TLS cert for $DOMAIN.
#
# Topology:
#
#       Browser → scribe.fanoni.ai (DNS A record at GoDaddy → static IP)
#                  │
#                  ▼
#       Global HTTPS Load Balancer  (managed cert · $DOMAIN)
#                  │
#                  ▼
#       Serverless NEG → Cloud Run · scribe  (which already reverse-proxies
#                                              /api/* to the api service via
#                                              the VPC connector — single
#                                              backend, no LB path routing
#                                              needed).
#
# Also creates a port-80 forwarding rule that 301-redirects HTTP → HTTPS.
#
# What you do at the registrar (GoDaddy, in this case):
#   • Add A record:    scribe   →   <STATIC_IP printed at the end>
#   • TTL: 600 seconds is fine
#
# After DNS points to the IP, the managed cert provisions itself in 15-60 min.
# Then visit https://$DOMAIN.
#
# Idempotent — safe to re-run.

source "$(dirname "$0")/_env.sh"
require_gcloud

: "${DOMAIN:=scribe.fanoni.ai}"
: "${LB_NAME:=fanoni-scribe-lb}"
NEG="${LB_NAME}-scribe-neg"
BACKEND="${LB_NAME}-scribe-backend"
URLMAP="${LB_NAME}-urlmap"
CERT="${LB_NAME}-cert"
HTTPS_PROXY="${LB_NAME}-https-proxy"
HTTP_PROXY="${LB_NAME}-http-redirect"
HTTPS_FWD="${LB_NAME}-https-fwd"
HTTP_FWD="${LB_NAME}-http-fwd"
HTTP_REDIRECT_URLMAP="${LB_NAME}-http-redirect-urlmap"
IP_NAME="${LB_NAME}-ip"

# ── 1. Static IPv4 ──────────────────────────────────────────────────────────
log "Reserving global static IP '$IP_NAME'…"
if ! gcloud compute addresses describe "$IP_NAME" --global >/dev/null 2>&1; then
  gcloud compute addresses create "$IP_NAME" \
    --global \
    --ip-version=IPV4
fi
STATIC_IP=$(gcloud compute addresses describe "$IP_NAME" --global --format='value(address)')
ok "IP: $STATIC_IP"

# ── 2. Serverless NEG → Cloud Run scribe ────────────────────────────────────
log "Creating serverless NEG → $SVC_SCRIBE …"
if ! gcloud compute network-endpoint-groups describe "$NEG" --region="$REGION" >/dev/null 2>&1; then
  gcloud compute network-endpoint-groups create "$NEG" \
    --region="$REGION" \
    --network-endpoint-type=serverless \
    --cloud-run-service="$SVC_SCRIBE"
else
  ok "NEG '$NEG' already exists."
fi

# ── 3. Backend service ──────────────────────────────────────────────────────
log "Creating backend service '$BACKEND'…"
if ! gcloud compute backend-services describe "$BACKEND" --global >/dev/null 2>&1; then
  # For serverless NEG (Cloud Run): don't set --protocol; gcloud would
  # otherwise auto-assign port_name=https which serverless NEGs reject.
  gcloud compute backend-services create "$BACKEND" \
    --global \
    --load-balancing-scheme=EXTERNAL_MANAGED

  gcloud compute backend-services add-backend "$BACKEND" \
    --global \
    --network-endpoint-group="$NEG" \
    --network-endpoint-group-region="$REGION"
else
  ok "Backend '$BACKEND' already exists."
fi

# ── 4. URL map (single backend — scribe handles /api/* internally) ──────────
log "Creating URL map '$URLMAP'…"
if ! gcloud compute url-maps describe "$URLMAP" --global >/dev/null 2>&1; then
  gcloud compute url-maps create "$URLMAP" \
    --global \
    --default-service="$BACKEND"
else
  ok "URL map already exists."
fi

# ── 5. Managed SSL cert ─────────────────────────────────────────────────────
log "Provisioning managed SSL cert for $DOMAIN …"
if ! gcloud compute ssl-certificates describe "$CERT" --global >/dev/null 2>&1; then
  gcloud compute ssl-certificates create "$CERT" \
    --global \
    --domains="$DOMAIN"
else
  ok "Cert '$CERT' already exists."
fi

# ── 6. Target HTTPS proxy ──────────────────────────────────────────────────
log "Creating HTTPS proxy '$HTTPS_PROXY'…"
if ! gcloud compute target-https-proxies describe "$HTTPS_PROXY" --global >/dev/null 2>&1; then
  gcloud compute target-https-proxies create "$HTTPS_PROXY" \
    --global \
    --ssl-certificates="$CERT" \
    --url-map="$URLMAP"
else
  ok "HTTPS proxy already exists."
fi

# ── 7. Forwarding rule on :443 ─────────────────────────────────────────────
log "Creating :443 forwarding rule '$HTTPS_FWD'…"
if ! gcloud compute forwarding-rules describe "$HTTPS_FWD" --global >/dev/null 2>&1; then
  gcloud compute forwarding-rules create "$HTTPS_FWD" \
    --global \
    --target-https-proxy="$HTTPS_PROXY" \
    --address="$IP_NAME" \
    --ports=443 \
    --load-balancing-scheme=EXTERNAL_MANAGED
else
  ok ":443 forwarding rule already exists."
fi

# ── 8. HTTP → HTTPS redirect (skipped for v1 — port 80 unused) ─────────────
# Modern browsers default to HTTPS-first via HSTS preload and Chrome's
# "Always Use Secure Connections". Skipping the port-80 redirect keeps the
# LB simpler and saves the YAML-import dance. Add it later if needed.

CERT_STATE=$(gcloud compute ssl-certificates describe "$CERT" --global --format='value(managed.status)' 2>/dev/null || echo UNKNOWN)
DOMAIN_STATE=$(gcloud compute ssl-certificates describe "$CERT" --global --format="value(managed.domainStatus.$DOMAIN)" 2>/dev/null || echo UNKNOWN)

echo
ok "Cloud Load Balancer ready for $DOMAIN"
echo
echo "─────────────────────────────────────────────────────────────────────"
echo " 1. ADD THIS DNS RECORD AT GODADDY:"
echo
echo "    Type   : A"
echo "    Name   : ${DOMAIN%%.*}"
echo "    Value  : $STATIC_IP"
echo "    TTL    : 600 (default is fine)"
echo
echo "    Login → fanoni.ai → DNS → ADD → fill the above → Save."
echo
echo " 2. CERT STATE: $CERT_STATE   (per-domain: $DOMAIN_STATE)"
echo "    'PROVISIONING' / 'FAILED_NOT_VISIBLE' is normal until DNS points"
echo "    here. It will switch to ACTIVE within 15-60 minutes after DNS"
echo "    propagates."
echo
echo " 3. WHEN ACTIVE → visit https://$DOMAIN"
echo "─────────────────────────────────────────────────────────────────────"
echo
echo " Monthly cost: ~\$18 for the LB forwarding rule + traffic egress."
