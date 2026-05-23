#!/usr/bin/env bash
# 13-github-wif.sh — one-time setup for GitHub Actions → GCP via Workload Identity Federation.
#
# Run this ONCE manually. It creates everything GitHub Actions needs to deploy
# without keeping a service-account JSON key in repo secrets:
#
#   1. Workload Identity Pool        (named: github-pool)
#   2. OIDC Provider for github.com  (named: github-provider)
#   3. Service Account: github-deployer@$PROJECT_ID.iam.gserviceaccount.com
#   4. Roles needed for build + deploy + secrets + migrations
#   5. IAM binding letting the GitHub repo impersonate the SA
#
# Idempotent — safe to re-run. Prints two values at the end that go into the
# GitHub Actions workflow as `workload_identity_provider` and `service_account`.
#
# Repo: hard-coded to Fanoni-ai/fanoni-scribe. Override with GH_REPO env var.

source "$(dirname "$0")/_env.sh"
require_gcloud

: "${GH_REPO:=Fanoni-ai/fanoni-scribe}"
: "${WIF_POOL:=github-pool}"
: "${WIF_PROVIDER:=github-provider}"
: "${GH_SA:=github-deployer}"
GH_SA_EMAIL="${GH_SA}@${PROJECT_ID}.iam.gserviceaccount.com"

PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
[ -n "$PROJECT_NUMBER" ] || die "could not resolve project number for $PROJECT_ID"

log "Enabling IAM Credentials + STS APIs (needed for WIF)…"
gcloud services enable \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  --quiet

log "Ensuring Workload Identity Pool '$WIF_POOL'…"
if ! gcloud iam workload-identity-pools describe "$WIF_POOL" \
       --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$WIF_POOL" \
    --location=global \
    --display-name="GitHub Actions Pool" \
    --description="Federation for GitHub Actions workflows"
else
  ok "Pool already exists."
fi

log "Ensuring OIDC Provider '$WIF_PROVIDER'…"
if ! gcloud iam workload-identity-pools providers describe "$WIF_PROVIDER" \
       --location=global \
       --workload-identity-pool="$WIF_POOL" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$WIF_PROVIDER" \
    --location=global \
    --workload-identity-pool="$WIF_POOL" \
    --display-name="GitHub Actions OIDC" \
    --description="GitHub Actions tokens from github.com/${GH_REPO%/*}" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository,attribute.repository_owner=assertion.repository_owner,attribute.ref=assertion.ref,attribute.environment=assertion.environment" \
    --attribute-condition="assertion.repository_owner == '${GH_REPO%/*}'"
else
  ok "Provider already exists."
fi

log "Ensuring service account '$GH_SA_EMAIL'…"
if ! gcloud iam service-accounts describe "$GH_SA_EMAIL" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$GH_SA" \
    --display-name="GitHub Actions Deployer" \
    --description="Impersonated by GitHub Actions to build + deploy Cloud Run services"
else
  ok "SA already exists."
fi

log "Granting deploy roles to $GH_SA_EMAIL…"
# These are the minimum roles needed to: run Cloud Build, push to Artifact
# Registry, deploy Cloud Run, execute Cloud Run Jobs (for migrations), read
# Secret Manager secrets passed to Cloud Run env, act as the runtime SA.
roles=(
  roles/cloudbuild.builds.editor
  roles/artifactregistry.writer
  roles/run.admin
  roles/iam.serviceAccountUser           # to use the runtime SA on Cloud Run services
  roles/secretmanager.secretAccessor     # to reference --set-secrets at deploy time
  roles/cloudsql.client                  # for the migrate job's Cloud SQL probes
  roles/redis.viewer                     # to read Memorystore host+port for Cloud Run env
  roles/storage.objectViewer             # cloud build needs to read source tarballs
  roles/logging.viewer                   # to inspect failed deploys in workflow logs
)
for role in "${roles[@]}"; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:$GH_SA_EMAIL" \
    --role="$role" \
    --condition=None \
    --quiet >/dev/null
done
ok "Deploy SA has all required roles."

# The deployer SA also needs to be able to act as the runtime SA so it can
# deploy services that run as 'fanoni-scribe-runtime'.
log "Granting deployer the right to act as runtime SA…"
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" \
  --member="serviceAccount:$GH_SA_EMAIL" \
  --role=roles/iam.serviceAccountUser \
  --quiet >/dev/null

# Bind the GitHub repo to the service account via the WIF pool. The principal
# format restricts access to ANY workflow in the named repo. To tighten further,
# add an attribute condition for environment ('production') or ref ('refs/heads/main').
log "Binding repo '$GH_REPO' to SA via workload identity…"
PRINCIPAL="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/attribute.repository/${GH_REPO}"
gcloud iam service-accounts add-iam-policy-binding "$GH_SA_EMAIL" \
  --role=roles/iam.workloadIdentityUser \
  --member="$PRINCIPAL" \
  --quiet >/dev/null

PROVIDER_RESOURCE="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/providers/${WIF_PROVIDER}"

echo
ok "GitHub Actions can now deploy to Cloud Run on this project. Workflow values:"
echo
echo "  workload_identity_provider: ${PROVIDER_RESOURCE}"
echo "  service_account:            ${GH_SA_EMAIL}"
echo
echo "Add these as GitHub repository VARIABLES (Settings → Secrets and variables → Actions → Variables tab):"
echo
echo "  GCP_PROJECT_ID                = ${PROJECT_ID}"
echo "  GCP_REGION                    = ${REGION}"
echo "  GCP_WORKLOAD_IDENTITY_PROVIDER = ${PROVIDER_RESOURCE}"
echo "  GCP_SERVICE_ACCOUNT           = ${GH_SA_EMAIL}"
echo "  FRONTEND_ORIGIN               = $(gcloud run services describe fanoni-scribe --region=$REGION --format='value(status.url)' 2>/dev/null || echo 'https://fanoni-scribe-7tcanprtja-uc.a.run.app')"
