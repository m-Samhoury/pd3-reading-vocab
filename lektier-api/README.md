# Lektier: the private server (pd3-lektier)

The server behind `lektier.html` (the learner) and `lektier-laerer.html` (the teacher): one Lambda function, `pd3-lektier`, with a public function URL and its **own private, versioned S3 bucket**. It is separate from `pd3-sync`; nothing here touches `pd3-sync` or `mbp-sync`. Region `eu-north-1`.

**Each sync code has its own homework**, stored under the SHA-256 of the code, never under the code itself. There is nothing to set: a code sees what was saved with it.

**Who can see what, in plain words:** anyone who has the sync code can see and change both sides, the learner's and the teacher's. The server does not check who is who. The two agree not to open each other's side. Anyone who visits the site can make a code and so store homework of their own in this AWS account (at most 200 lessons per code; no limit on the number of codes).

| File | What |
|---|---|
| `lambda/index.mjs` | the handler (the only file that is deployed) |
| `mock-server.mjs` | the same handler on an in-memory storage, for building and testing the pages |
| `test-handler.mjs`, `test-client.mjs` | tests, no AWS: `node lektier-api/test-handler.mjs && node lektier-api/test-client.mjs` |
| `admin-setup.sh`, `deploy-policy.json` | the one-time administrator step: the function's role and the deploying user's permissions |
| `move-code.sh` | moves homework to a new sync code |

Every deploy or change in AWS needs the site owner's yes at that moment. Invented texts only in tests and examples.

## Deploy the first time

### 0. Role and permissions (once, by an administrator, for example in CloudShell)

`<deploy user>` is the IAM user your command line uses (`aws sts get-caller-identity` shows it).

```bash
base=https://raw.githubusercontent.com/m-Samhoury/pd3-reading-vocab/main/lektier-api
curl -fsSO "$base/admin-setup.sh" && curl -fsSO "$base/deploy-policy.json" && bash admin-setup.sh <deploy user>
```

This makes `pd3-lektier-role` (logs, and `lektier/*` in the Lektier bucket only) and attaches `pd3-lektier-deploy` to the user. That policy cannot create or change a role.

The next steps run on your own machine, **from the repo root**, after:

```bash
export AWS_REGION=eu-north-1
export FUNC=pd3-lektier
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export BUCKET=pd3-lektier-${ACCOUNT_ID}       # the account id is never written into the repo
```

### 1. The bucket: private, with versions

```bash
aws s3api create-bucket --bucket "$BUCKET" --region "$AWS_REGION" \
  --create-bucket-configuration LocationConstraint="$AWS_REGION"
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
```

### 2. The function

```bash
(cd lektier-api/lambda && zip -j "$TMPDIR/pd3-lektier.zip" index.mjs)
aws lambda create-function --function-name "$FUNC" --region "$AWS_REGION" \
  --runtime nodejs24.x --handler index.handler --role arn:aws:iam::${ACCOUNT_ID}:role/pd3-lektier-role \
  --zip-file "fileb://$TMPDIR/pd3-lektier.zip" --environment "Variables={BUCKET=$BUCKET}" \
  --memory-size 128 --timeout 10
```

The runtime has `@aws-sdk/client-s3` built in: no bundling, no `package.json`.

### 3. The address, with CORS

Keep the `FunctionUrl` this prints. CORS is set here; the handler adds no headers. The origins are the live site and the local test ports.

```bash
ORIGINS='"https://m-samhoury.github.io"'
for p in 8371 8372 8373 8374 8401 8402 8403 8404 8431 8432 8433 8434; do
  ORIGINS="$ORIGINS,\"http://localhost:$p\",\"http://127.0.0.1:$p\""
done
aws lambda create-function-url-config --function-name "$FUNC" --region "$AWS_REGION" --auth-type NONE \
  --cors "{\"AllowOrigins\":[$ORIGINS],\"AllowMethods\":[\"POST\"],\"AllowHeaders\":[\"content-type\"],\"MaxAge\":86400}"
aws lambda add-permission --function-name "$FUNC" --region "$AWS_REGION" \
  --statement-id FunctionURLAllowPublic --action lambda:InvokeFunctionUrl --principal "*" --function-url-auth-type NONE
aws lambda add-permission --function-name "$FUNC" --region "$AWS_REGION" \
  --statement-id FunctionURLInvoke --action lambda:InvokeFunction --principal "*" --invoked-via-function-url
```

### 4. Cap the concurrency

```bash
aws lambda put-function-concurrency --function-name "$FUNC" --region "$AWS_REGION" --reserved-concurrent-executions 5
```

A small account quota refuses this (it did for `pd3-sync`). Then note it and go on. A request reads only the files under its own code. Request bodies are capped at 200 000 bytes.

### 5. Check it, then connect the site

```bash
curl -i -X POST "<url>" -H 'content-type: text/plain' -d '{"code":"ZZZZYYYYXXXXWWWW","as":"elev","op":"get"}'
```

Expected: `200` with `{"v":1,"lessons":[]}`: a code nobody has used has no homework. Then set `LEKTIER_URL` in `src/templates/lektier-client.js` to the function URL, run `python3 src/scripts/render.py` (with `PD3_EXAMS` set) and open a PR. With `LEKTIER_URL = ""` the site shows no link and sends no request.

## A new sync code

A new code starts with no homework. To take the homework along, sign in as administrator (`aws login --profile admin`), run this from the repo root, and sign out again:

```bash
AWS_PROFILE=admin ./lektier-api/move-code.sh
```

The old code then sees nothing. The teacher opens the new sync link once.

## Change the code later

```bash
node lektier-api/test-handler.mjs && node lektier-api/test-client.mjs
(cd lektier-api/lambda && zip -j "$TMPDIR/pd3-lektier.zip" index.mjs)
aws lambda update-function-code --function-name pd3-lektier --region eu-north-1 --zip-file "fileb://$TMPDIR/pd3-lektier.zip"
```

## Data, and undoing a bad save

Per code and lesson, so the two sides never write the same file: `lektier/<code hash>/<id>/homework.json` and `marks.json` (the teacher's), `work.json` (the learner's). The bucket keeps every version: to undo a save, download the earlier version of that one file in the S3 console, as administrator, and upload it again.

## The wire

`POST <url>`, body as `text/plain`: `{"code", "as": "elev"|"laerer", "op", ...}`. The code is never in the address and is never logged. Answers: 200; 400 bad input; 405 not POST; 409 `conflict` (with the current lesson) or `too-late`; 413 too large; 500.

## Known limit

*Open* (teacher) and *take back* (learner) at the very same moment can both succeed, because they write two different files. The text then counts as opened and unsent; the learner sends it again. The same small window exists between closing without a version 2 and sending one.
