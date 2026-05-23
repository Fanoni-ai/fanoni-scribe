#!/usr/bin/env bash
# run-all.sh — sequential one-shot deploy from a clean slate.
#
# Safe to re-run: every step is idempotent. The slow steps (Cloud SQL,
# Memorystore, VPC connector) are skipped if resources already exist.
#
# Usage:
#   ./deploy/scripts/run-all.sh
#
# Or run individual scripts in order. Each prints what it did.

set -euo pipefail
cd "$(dirname "$0")"

# All scripts source _env.sh; PROJECT_ID + REGION can be overridden by env.
./01-bootstrap.sh
./02-artifact-registry.sh
./03-secrets.sh
./06-vpc-connector.sh           # provision-first (~3 min)
./04-cloudsql.sh                # then Cloud SQL  (~10 min)
./04b-gcs-bucket.sh             # audio bucket + 30-day lifecycle (~5 s)
./05-memorystore.sh             # Redis (~5 min, can run in parallel with SQL)
./07-build-push.sh              # build + push images via Cloud Build
./08-migrate-job.sh migrate
./08-migrate-job.sh seed
./09-deploy-api.sh
./10-deploy-worker.sh
./11-deploy-scribe.sh
./12-smoke-test.sh

printf '\n\033[1;32m✓ Tier 2.1 deploy complete.\033[0m\n'
printf '   Owner password: gcloud secrets versions access latest --secret=fanoni-scribe-owner-password\n'
