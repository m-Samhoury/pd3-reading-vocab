#!/bin/bash
# Tjek selv, run by an AWS administrator (for example in CloudShell), and again to change the key or the code:
#   bash check-setup.sh
# It asks for the Claude API key and the one sync code that may use Tjek selv at hidden prompts, stores the key
# (encrypted) and the code's SHA-256 in Parameter Store, and lets the function's role read those two.
set -euo pipefail
REGION=eu-north-1
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
read -rsp "Claude API key (from the Lektier workspace): " KEY; echo >&2
[[ "$KEY" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]] || { echo "That is not an API key." >&2; exit 1; }
read -rsp "The sync code that may use Tjek selv: " CODE; echo >&2
CODE=$(printf '%s' "$CODE" | tr -d ' -' | tr '[:lower:]' '[:upper:]')
[[ "$CODE" =~ ^[A-HJ-NP-Z2-9]{16}$ ]] || { echo "That is not a sync code (16 letters and numbers)." >&2; exit 1; }
HASH=$(printf '%s' "$CODE" | { command -v sha256sum >/dev/null && sha256sum || shasum -a 256; } | cut -d' ' -f1)
put() {   # name type value; the value goes in on stdin, so it is in no process list
  aws ssm put-parameter --region "$REGION" --cli-input-json file:///dev/stdin --query Version --output text >/dev/null <<JSON
{"Name":"$1","Type":"$2","Value":"$3","Overwrite":true}
JSON
}
put /pd3-lektier/anthropic-key SecureString "$KEY"
put /pd3-lektier/check-owner String "$HASH"
aws iam put-role-policy --role-name pd3-lektier-role --policy-name pd3-lektier-check --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ssm:GetParameter\",\"Resource\":[\"arn:aws:ssm:${REGION}:${ACCOUNT_ID}:parameter/pd3-lektier/anthropic-key\",\"arn:aws:ssm:${REGION}:${ACCOUNT_ID}:parameter/pd3-lektier/check-owner\"]}]}"
echo "Done."
