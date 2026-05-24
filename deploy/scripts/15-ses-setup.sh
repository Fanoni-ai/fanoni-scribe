#!/usr/bin/env bash
# 15-ses-setup.sh — one-time AWS SES production-email bootstrap.
#
# Provisions everything on the AWS side that the SesAdapter needs:
#   1. SES domain identity for fanoni.ai (or asserts it already exists)
#   2. SES configuration set "fanoni-scribe-events" with bounce/complaint
#      event publishing destination
#   3. SNS topic "fanoni-scribe-ses-events" for bounce/complaint fan-out
#   4. SNS HTTPS subscription pointing at our webhook URL
#   5. SES → SNS event destination on the configuration set
#   6. Minimal-scope IAM user "fanoni-scribe-ses" + access key (printed)
#
# After this runs, the IAM user can ses:SendEmail using the configuration
# set, and any bounce/complaint flows to /api/webhooks/ses for suppression.
#
# Idempotent. Run a second time to verify state without recreating things.
#
# Prerequisites:
#   • AWS CLI configured with admin creds (aws sts get-caller-identity works)
#   • Domain ownership of fanoni.ai (you'll add DNS CNAMEs at the end)
#   • The api is deployed at WEBHOOK_URL (HTTPS-reachable) — SNS won't
#     subscribe to plain HTTP, and the subscription confirm only succeeds
#     if the endpoint responds to the POST.
#
# Usage:
#   ./deploy/scripts/15-ses-setup.sh                                       # uses defaults
#   AWS_REGION=us-east-2 SES_DOMAIN=foo.ai ./deploy/scripts/15-ses-setup.sh  # overrides

set -euo pipefail

# ─── Config (override via env) ────────────────────────────────────────────
: "${AWS_REGION:=us-east-1}"
: "${SES_DOMAIN:=fanoni.ai}"
: "${SES_CONFIG_SET:=fanoni-scribe-events}"
: "${SNS_TOPIC_NAME:=fanoni-scribe-ses-events}"
: "${WEBHOOK_URL:=https://scribe.fanoni.ai/api/webhooks/ses}"
: "${IAM_USER:=fanoni-scribe-ses}"
# Whether to (re)create an access key for the runtime IAM user. Set to 0
# for a re-run that only checks state, since each rerun with =1 creates
# a NEW access key (and IAM allows max 2 per user).
: "${CREATE_ACCESS_KEY:=1}"

# ─── Helpers ──────────────────────────────────────────────────────────────
log()  { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

command -v aws >/dev/null || die "aws CLI not installed"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text 2>/dev/null) \
  || die "aws sts get-caller-identity failed — credentials invalid?"
ok "AWS account: $ACCOUNT_ID  region: $AWS_REGION"

# ─── 1. SES domain identity ──────────────────────────────────────────────
log "Ensuring SES domain identity exists for $SES_DOMAIN"
if aws sesv2 get-email-identity --region "$AWS_REGION" --email-identity "$SES_DOMAIN" >/dev/null 2>&1; then
  ok "Identity $SES_DOMAIN already created"
else
  aws sesv2 create-email-identity \
    --region "$AWS_REGION" \
    --email-identity "$SES_DOMAIN" \
    --dkim-signing-attributes NextSigningKeyLength=RSA_2048_BIT >/dev/null
  ok "Identity created"
fi

# Print DKIM tokens — operator must add these as CNAMEs to fanoni.ai DNS.
log "DKIM CNAMEs to add at your $SES_DOMAIN registrar"
aws sesv2 get-email-identity \
  --region "$AWS_REGION" \
  --email-identity "$SES_DOMAIN" \
  --query 'DkimAttributes.Tokens' \
  --output text | tr '\t' '\n' | while read -r token; do
    echo "  CNAME  ${token}._domainkey.${SES_DOMAIN}  →  ${token}.dkim.amazonses.com"
done
echo ""
echo "  TXT    @                       v=spf1 include:amazonses.com ~all   (merge into existing SPF if present)"
echo "  TXT    _dmarc.${SES_DOMAIN}    v=DMARC1; p=none; rua=mailto:dmarc-reports@${SES_DOMAIN}"
echo ""

VERIFIED=$(aws sesv2 get-email-identity \
  --region "$AWS_REGION" \
  --email-identity "$SES_DOMAIN" \
  --query 'VerifiedForSendingStatus' \
  --output text)
if [ "$VERIFIED" = "True" ]; then
  ok "$SES_DOMAIN is verified for sending"
else
  warn "$SES_DOMAIN NOT yet verified — add the CNAMEs above and re-run after 5-30 min"
fi

# ─── 2. SES configuration set ────────────────────────────────────────────
log "Ensuring SES configuration set '$SES_CONFIG_SET'"
if aws sesv2 get-configuration-set \
      --region "$AWS_REGION" \
      --configuration-set-name "$SES_CONFIG_SET" >/dev/null 2>&1; then
  ok "Configuration set already exists"
else
  aws sesv2 create-configuration-set \
    --region "$AWS_REGION" \
    --configuration-set-name "$SES_CONFIG_SET" \
    --reputation-options "ReputationMetricsEnabled=true" \
    --sending-options "SendingEnabled=true" >/dev/null
  ok "Configuration set created"
fi

# ─── 3. SNS topic ────────────────────────────────────────────────────────
log "Ensuring SNS topic '$SNS_TOPIC_NAME'"
SNS_TOPIC_ARN=$(aws sns create-topic \
  --region "$AWS_REGION" \
  --name "$SNS_TOPIC_NAME" \
  --query 'TopicArn' --output text)
ok "Topic ARN: $SNS_TOPIC_ARN"

# Allow SES to publish to this topic — IAM policy doc + set-topic-attributes.
SES_PUBLISH_POLICY=$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowSESPublish",
      "Effect": "Allow",
      "Principal": { "Service": "ses.amazonaws.com" },
      "Action": "sns:Publish",
      "Resource": "$SNS_TOPIC_ARN",
      "Condition": {
        "StringEquals": { "AWS:SourceAccount": "$ACCOUNT_ID" }
      }
    }
  ]
}
EOF
)
aws sns set-topic-attributes \
  --region "$AWS_REGION" \
  --topic-arn "$SNS_TOPIC_ARN" \
  --attribute-name Policy \
  --attribute-value "$SES_PUBLISH_POLICY" >/dev/null
ok "Topic policy allows ses.amazonaws.com to publish"

# ─── 4. SNS HTTPS subscription → our webhook ─────────────────────────────
log "Ensuring SNS HTTPS subscription to $WEBHOOK_URL"
EXISTING_SUB=$(aws sns list-subscriptions-by-topic \
  --region "$AWS_REGION" \
  --topic-arn "$SNS_TOPIC_ARN" \
  --query "Subscriptions[?Endpoint=='$WEBHOOK_URL'].SubscriptionArn | [0]" \
  --output text 2>/dev/null || true)

if [ -n "$EXISTING_SUB" ] && [ "$EXISTING_SUB" != "None" ] && [ "$EXISTING_SUB" != "PendingConfirmation" ]; then
  ok "Subscription exists: $EXISTING_SUB"
else
  aws sns subscribe \
    --region "$AWS_REGION" \
    --topic-arn "$SNS_TOPIC_ARN" \
    --protocol https \
    --notification-endpoint "$WEBHOOK_URL" \
    --query 'SubscriptionArn' --output text >/dev/null
  ok "Subscription created — pending confirmation (the api will auto-confirm if reachable)"
fi

# ─── 5. SES → SNS event destination on configuration set ────────────────
log "Ensuring SES event destination publishes bounce/complaint to SNS"
if aws sesv2 get-configuration-set-event-destinations \
      --region "$AWS_REGION" \
      --configuration-set-name "$SES_CONFIG_SET" \
      --query 'EventDestinations[?Name==`sns-bounces-complaints`]' \
      --output text | grep -q "sns-bounces-complaints"; then
  ok "Event destination already configured"
else
  aws sesv2 create-configuration-set-event-destination \
    --region "$AWS_REGION" \
    --configuration-set-name "$SES_CONFIG_SET" \
    --event-destination-name sns-bounces-complaints \
    --event-destination "{
      \"Enabled\": true,
      \"MatchingEventTypes\": [\"BOUNCE\", \"COMPLAINT\", \"REJECT\", \"DELIVERY_DELAY\"],
      \"SnsDestination\": { \"TopicArn\": \"$SNS_TOPIC_ARN\" }
    }" >/dev/null
  ok "Event destination created — SES now publishes bounce/complaint to SNS"
fi

# ─── 6. Runtime IAM user (send + read perms only — narrower than admin) ──
log "Ensuring runtime IAM user '$IAM_USER'"
if aws iam get-user --user-name "$IAM_USER" >/dev/null 2>&1; then
  ok "IAM user already exists"
else
  aws iam create-user --user-name "$IAM_USER" >/dev/null
  ok "IAM user created"
fi

# Inline policy: ses:SendEmail / ses:SendRawEmail on our identity + read.
# Narrower than AdministratorAccess; broader than send-only because the
# operator (you) chose 'Send + full SES read' for ops visibility.
RUNTIME_POLICY=$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SendOnly",
      "Effect": "Allow",
      "Action": ["ses:SendEmail", "ses:SendRawEmail"],
      "Resource": [
        "arn:aws:ses:$AWS_REGION:$ACCOUNT_ID:identity/$SES_DOMAIN",
        "arn:aws:ses:$AWS_REGION:$ACCOUNT_ID:configuration-set/$SES_CONFIG_SET"
      ]
    },
    {
      "Sid": "ReadOnly",
      "Effect": "Allow",
      "Action": [
        "ses:Get*",
        "ses:List*",
        "ses:Describe*"
      ],
      "Resource": "*"
    }
  ]
}
EOF
)
aws iam put-user-policy \
  --user-name "$IAM_USER" \
  --policy-name "fanoni-ses-send-and-read" \
  --policy-document "$RUNTIME_POLICY"
ok "IAM policy attached"

if [ "$CREATE_ACCESS_KEY" = "1" ]; then
  EXISTING_KEYS=$(aws iam list-access-keys --user-name "$IAM_USER" \
    --query 'length(AccessKeyMetadata)' --output text)
  if [ "$EXISTING_KEYS" = "2" ]; then
    warn "IAM user already has 2 access keys (the maximum). Skipping key creation."
    warn "  Delete one in the IAM console + rerun with CREATE_ACCESS_KEY=1, or"
    warn "  set CREATE_ACCESS_KEY=0 to use an existing key."
  else
    log "Creating access key for runtime IAM user"
    KEY_JSON=$(aws iam create-access-key --user-name "$IAM_USER")
    AK=$(echo "$KEY_JSON" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["AccessKey"]["AccessKeyId"])')
    SK=$(echo "$KEY_JSON" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["AccessKey"]["SecretAccessKey"])')
    echo ""
    echo "────────────────────────────────────────────────────────────────"
    echo "  RUNTIME IAM ACCESS KEY (paste into Secret Manager — see 16-ses-secrets.sh)"
    echo "    AWS_ACCESS_KEY_ID=$AK"
    echo "    AWS_SECRET_ACCESS_KEY=$SK"
    echo "────────────────────────────────────────────────────────────────"
    echo ""
    warn "These print to your terminal ONCE. Save them now to a password manager"
    warn "or pipe directly to ./deploy/scripts/16-ses-secrets.sh."
  fi
fi

# ─── Print env vars to set on the api Cloud Run service ─────────────────
log "Cloud Run env vars to set on fanoni-api"
echo "  EMAIL_ADAPTER=ses"
echo "  EMAIL_FROM='Fanoni Scribe <noreply@$SES_DOMAIN>'"
echo "  AWS_REGION=$AWS_REGION"
echo "  AWS_SES_CONFIG_SET=$SES_CONFIG_SET"
echo "  AWS_SNS_TOPIC_ARN=$SNS_TOPIC_ARN"
echo ""
echo "  (AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY mount from Secret Manager — see next script)"
echo ""

ok "SES bootstrap complete. Next steps:"
echo "  1. Add the DKIM CNAMEs above to your $SES_DOMAIN DNS (registrar UI)"
echo "  2. Wait 5-30 min, re-run this script to verify VerifiedForSendingStatus=True"
echo "  3. Run ./deploy/scripts/16-ses-secrets.sh to push creds into Secret Manager"
echo "  4. Redeploy api with the env vars above"
echo "  5. Request SES sandbox→production access in AWS console (24-48h review)"
