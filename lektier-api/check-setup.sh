#!/bin/bash
# Tjek selv, run by an AWS administrator (for example in CloudShell), and again to change the key:
#   bash check-setup.sh
# It asks for the Claude API key at a hidden prompt, stores it (encrypted) in Parameter Store, and lets the
# function's role read it. Tjek selv then works for every sync code.
set -euo pipefail
REGION=eu-north-1
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
read -rsp "Claude API key (from the Lektier workspace): " KEY; echo >&2
[[ "$KEY" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]] || { echo "That is not an API key." >&2; exit 1; }
TMP=$(mktemp)                     # only this user can read it; removed when the script ends, also after an error
trap 'rm -f "$TMP"' EXIT
put() {   # name type value; through a file, so the value is in no process list (the AWS CLI cannot read this from stdin)
  printf '{"Name":"%s","Type":"%s","Value":"%s","Overwrite":true}' "$1" "$2" "$3" > "$TMP"
  aws ssm put-parameter --region "$REGION" --cli-input-json "file://$TMP" --query Version --output text >/dev/null
}
put /pd3-lektier/anthropic-key SecureString "$KEY"
aws iam put-role-policy --role-name pd3-lektier-role --policy-name pd3-lektier-check --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ssm:GetParameter\",\"Resource\":[\"arn:aws:ssm:${REGION}:${ACCOUNT_ID}:parameter/pd3-lektier/anthropic-key\"]}]}"
echo "Done."
