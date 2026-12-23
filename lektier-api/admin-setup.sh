#!/bin/bash
# Run ONCE by an AWS administrator (for example in CloudShell), before the first deploy:
#   bash admin-setup.sh <IAM user that deploys>      (deploy-policy.json must lie in the same folder)
# It makes the function's role and gives the deploying user the rights to do the rest. Those rights cannot
# create or change a role.
set -euo pipefail
DEPLOY_USER=${1:?"give the IAM user name that deploys"}
HERE=$(cd "$(dirname "$0")" && pwd)
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
BUCKET="pd3-lektier-${ACCOUNT_ID}"
aws iam get-user --user-name "$DEPLOY_USER" --query User.UserName --output text >/dev/null   # stop here if the name is wrong

aws iam create-role --role-name pd3-lektier-role --query Role.RoleName --output text --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
aws iam attach-role-policy --role-name pd3-lektier-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam put-role-policy --role-name pd3-lektier-role --policy-name pd3-lektier-s3 --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"s3:GetObject\",\"s3:PutObject\"],\"Resource\":\"arn:aws:s3:::${BUCKET}/lektier/*\"},{\"Effect\":\"Allow\",\"Action\":\"s3:ListBucket\",\"Resource\":\"arn:aws:s3:::${BUCKET}\"}]}"
POLICY_ARN=$(aws iam create-policy --policy-name pd3-lektier-deploy --policy-document "file://${HERE}/deploy-policy.json" --query Policy.Arn --output text)
aws iam attach-user-policy --user-name "$DEPLOY_USER" --policy-arn "$POLICY_ARN"
echo "Done: role pd3-lektier-role, and pd3-lektier-deploy attached to ${DEPLOY_USER}."
