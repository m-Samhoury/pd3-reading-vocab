#!/bin/bash
# Move the homework from an old sync code to a new one. Both are typed at hidden prompts; only their SHA-256 leaves this machine.
# Needs rights on the bucket's files, so run it as an administrator: AWS_PROFILE=admin ./lektier-api/move-code.sh
# Afterwards the old code sees nothing.
set -euo pipefail
REGION=eu-north-1
hash_of() {
  local code
  read -rsp "$1 sync code: " code; echo >&2
  code=$(printf '%s' "$code" | tr -d ' -' | tr '[:lower:]' '[:upper:]')
  [[ "$code" =~ ^[A-HJ-NP-Z2-9]{16}$ ]] || { echo "That is not a sync code (16 letters and numbers)." >&2; exit 1; }
  printf '%s' "$code" | shasum -a 256 | cut -d' ' -f1
}
OLD=$(hash_of "Old")
NEW=$(hash_of "New")
[ "$OLD" != "$NEW" ] || { echo "The two codes are the same."; exit 1; }
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
BUCKET="pd3-lektier-${ACCOUNT_ID}"
[ "$(aws s3api list-objects-v2 --bucket "$BUCKET" --prefix "lektier/${OLD}/" --max-keys 1 --region "$REGION" --query 'length(Contents || `[]`)' --output text)" != "0" ] ||
  { echo "The old code has no homework. Nothing was moved: check the old code."; exit 1; }
aws s3 mv "s3://${BUCKET}/lektier/${OLD}/" "s3://${BUCKET}/lektier/${NEW}/" --recursive --region "$REGION" --only-show-errors
echo "Done."
