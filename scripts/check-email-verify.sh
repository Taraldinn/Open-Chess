#!/usr/bin/env bash
# Checks the email service's /verify route with the EMAIL_API_SECRET from .env.local.
# Sends no mail: it only confirms the secret matches and the SMTP login works.
# Usage: bash scripts/check-email-verify.sh [path-to-env-file]
set -euo pipefail

ENV_FILE="${1:-.env.local}"
URL="${EMAIL_VERIFY_URL:-https://email-backend-llclzw-66a511-194-233-80-190.sslip.io/verify}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Env file not found: $ENV_FILE" >&2
  exit 1
fi

# Read the value without printing it. Strips surrounding quotes and CR characters.
SECRET="$(grep -E '^EMAIL_API_SECRET=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '\r' | sed -E 's/^["'\'']//; s/["'\'']$//')"

if [ -z "$SECRET" ]; then
  echo "EMAIL_API_SECRET is not set in $ENV_FILE" >&2
  exit 1
fi

TS="$(date +%s)"
BODY='{}'
SIG="$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $2}')"

curl -sS -i -X POST "$URL" \
  -H "Authorization: Bearer $SECRET" \
  -H "X-Timestamp: $TS" \
  -H "X-Signature: $SIG" \
  -H 'Content-Type: application/json' \
  -d "$BODY"
echo
