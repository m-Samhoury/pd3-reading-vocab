#!/bin/bash
# Set the one sync code that pd3-lektier accepts. The code is typed at a hidden prompt; only its SHA-256 leaves this machine.
# The homework is not stored under the code, so it stays when the code changes.
set -euo pipefail
REGION=eu-north-1
FUNC=pd3-lektier
read -rsp "Sync code: " CODE; echo
CODE=$(printf '%s' "$CODE" | tr -d ' -' | tr '[:lower:]' '[:upper:]')
[[ "$CODE" =~ ^[A-HJ-NP-Z2-9]{16}$ ]] || { echo "That is not a sync code (16 letters and numbers)."; exit 1; }
HASH=$(printf '%s' "$CODE" | shasum -a 256 | cut -d' ' -f1)
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
# this replaces all the function's variables, so BUCKET is given again
aws lambda update-function-configuration --function-name "$FUNC" --region "$REGION" \
  --environment "Variables={BUCKET=pd3-lektier-$ACCOUNT_ID,CODE_HASH=$HASH}" \
  --query LastUpdateStatus --output text
echo "Done. The old code now gets nothing."
