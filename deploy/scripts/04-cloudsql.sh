#!/usr/bin/env bash
# 04-cloudsql.sh — provision Cloud SQL for Postgres 16.
#
# Configuration:
#   • Postgres 16
#   • Private IP (only reachable inside the VPC via Cloud Run's VPC connector)
#   • Daily automated backups + 7-day point-in-time recovery
#   • Region: $REGION
#   • Tier: $SQL_TIER (default db-custom-1-3840 = 1 vCPU, 3.75 GB)
#
# This script is the SLOWEST step in the pipeline — provisioning a new Cloud
# SQL instance takes ~10 minutes. We use --async then poll.

source "$(dirname "$0")/_env.sh"
require_gcloud

DB_PW=$(gcloud secrets versions access latest --secret="${APP_NAME}-db-password")

# Cloud SQL private IP requires Service Networking peering on the default VPC.
log "Reserving an IP range for Cloud SQL private services…"
if ! gcloud compute addresses describe google-managed-services-default \
        --global >/dev/null 2>&1; then
  gcloud compute addresses create google-managed-services-default \
    --global \
    --purpose=VPC_PEERING \
    --prefix-length=16 \
    --network=default \
    --description "Reserved range for Cloud SQL + Memorystore private services"
  gcloud services vpc-peerings connect \
    --service=servicenetworking.googleapis.com \
    --ranges=google-managed-services-default \
    --network=default
else
  ok "Private services range already reserved."
fi

if gcloud sql instances describe "$SQL_INSTANCE" >/dev/null 2>&1; then
  ok "Cloud SQL instance '$SQL_INSTANCE' already exists."
else
  log "Creating Cloud SQL instance '$SQL_INSTANCE' (this takes ~10 minutes)…"
  gcloud sql instances create "$SQL_INSTANCE" \
    --database-version=POSTGRES_16 \
    --edition=ENTERPRISE \
    --tier="$SQL_TIER" \
    --region="$REGION" \
    --storage-type="$SQL_DISK_TYPE" \
    --storage-size="$SQL_DISK_GB" \
    --storage-auto-increase \
    --network=default \
    --no-assign-ip \
    --enable-google-private-path \
    --backup-start-time=04:00 \
    --enable-point-in-time-recovery \
    --retained-backups-count=7 \
    --retained-transaction-log-days=7 \
    --maintenance-window-day=SUN \
    --maintenance-window-hour=5 \
    --maintenance-release-channel=production \
    --database-flags=cloudsql.iam_authentication=on \
    --quiet
fi

log "Ensuring database '$SQL_DB' exists…"
if ! gcloud sql databases describe "$SQL_DB" --instance="$SQL_INSTANCE" >/dev/null 2>&1; then
  gcloud sql databases create "$SQL_DB" --instance="$SQL_INSTANCE"
else
  ok "Database '$SQL_DB' already exists."
fi

log "Ensuring user '$SQL_USER' exists with the secret-managed password…"
if gcloud sql users list --instance="$SQL_INSTANCE" --format='value(name)' | grep -qx "$SQL_USER"; then
  # Rotate the password to match Secret Manager (idempotent + safe).
  gcloud sql users set-password "$SQL_USER" \
    --instance="$SQL_INSTANCE" \
    --password="$DB_PW" \
    --quiet
else
  gcloud sql users create "$SQL_USER" \
    --instance="$SQL_INSTANCE" \
    --password="$DB_PW" \
    --quiet
fi

CONNECTION_NAME=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(connectionName)')
PRIVATE_IP=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(ipAddresses[0].ipAddress)')

ok "Cloud SQL ready:"
echo "    instance       : $SQL_INSTANCE"
echo "    connection-name: $CONNECTION_NAME"
echo "    private IP     : $PRIVATE_IP"
echo "    DATABASE_URL   : postgres://${SQL_USER}:[secret]@${PRIVATE_IP}:5432/${SQL_DB}"
