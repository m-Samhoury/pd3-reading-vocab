# Sync between devices: AWS setup (pd3-sync)

This sets up the small server behind the share/scan button in the top bar of the PD3 site. It is one Lambda function, `pd3-sync`, with a public function URL. It stores one JSON file per sync code in its **own private S3 bucket**. The site never sees an AWS key.

`mbp-sync` (Medborgerskabsprøven) is a separate function with its own bucket and role. Nothing here touches it, and nothing here may be run against it.

The steps are for the site owner (or the conductor of the delivery run) to run. The code is in `sync/lambda/` (`index.mjs` is the handler, `merge.mjs` the merge rules); `sync/mock-server.mjs` and `sync/test-merge.mjs` are for tests only and are not deployed. Region `eu-north-1` (Stockholm).

Set these once in your shell, so the commands below can be pasted as they are:

```bash
export AWS_REGION=eu-north-1
export FUNC=pd3-sync
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export BUCKET=pd3-sync-$ACCOUNT_ID      # globally unique; the account id is never written into the repo
```

## 1. Create the bucket (private)

```bash
aws s3api create-bucket --bucket "$BUCKET" --region "$AWS_REGION" \
  --create-bucket-configuration LocationConstraint="$AWS_REGION"

aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

## 2. Create the Lambda execution role

Trust policy (`trust.json`), so Lambda can use the role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Principal": { "Service": "lambda.amazonaws.com" }, "Action": "sts:AssumeRole" }
  ]
}
```

```bash
aws iam create-role --role-name pd3-sync-role --assume-role-policy-document file://trust.json

aws iam attach-role-policy --role-name pd3-sync-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
```

Access policy (`access.json`). Only the `progress/` prefix of this bucket:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"], "Resource": "arn:aws:s3:::CHANGE-ME-BUCKET/progress/*" },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::CHANGE-ME-BUCKET" }
  ]
}
```

Replace `CHANGE-ME-BUCKET` with the bucket name, then:

```bash
sed "s/CHANGE-ME-BUCKET/$BUCKET/g" access.json > access-filled.json
aws iam put-role-policy --role-name pd3-sync-role --policy-name pd3-sync-s3 --policy-document file://access-filled.json
```

`s3:ListBucket` is needed. Without it, a missing object returns AccessDenied instead of NoSuchKey, and a new sync code cannot be created.

Wait about 10 seconds for IAM to propagate before the next step.

## 3. Zip the code and create the function

Zip into `$TMPDIR`, never into the repo:

```bash
(cd sync/lambda && zip -j "$TMPDIR/pd3-sync.zip" index.mjs merge.mjs)

aws lambda create-function --function-name "$FUNC" --region "$AWS_REGION" \
  --runtime nodejs24.x --handler index.handler \
  --role arn:aws:iam::$ACCOUNT_ID:role/pd3-sync-role \
  --zip-file fileb://$TMPDIR/pd3-sync.zip \
  --environment "Variables={BUCKET=$BUCKET}" \
  --memory-size 128 --timeout 10
```

The runtime has `@aws-sdk/client-s3` built in. Do not bundle it, and do not add a `package.json`.

## 4. Create the function URL, with CORS

The CORS settings live on the function URL. The function itself adds no CORS headers. The origins are the live site, plus the local test servers (`http://localhost` and `http://127.0.0.1`, ports 8371 to 8374 for the first lane and 8401 to 8404 for the second):

```bash
aws lambda create-function-url-config --function-name "$FUNC" --region "$AWS_REGION" \
  --auth-type NONE \
  --cors '{"AllowOrigins": ["https://m-samhoury.github.io", "http://localhost:8371", "http://localhost:8372", "http://localhost:8373", "http://localhost:8374", "http://localhost:8401", "http://localhost:8402", "http://localhost:8403", "http://localhost:8404", "http://127.0.0.1:8371", "http://127.0.0.1:8372", "http://127.0.0.1:8373", "http://127.0.0.1:8374", "http://127.0.0.1:8401", "http://127.0.0.1:8402", "http://127.0.0.1:8403", "http://127.0.0.1:8404"], "AllowMethods": ["POST"], "MaxAge": 86400}'
```

The command prints `FunctionUrl`. Keep it.

Allow anyone to call the URL. Newer accounts need both permissions, so add both (if the second one is refused as a duplicate on an older account, that's fine):

```bash
aws lambda add-permission --function-name "$FUNC" --region "$AWS_REGION" \
  --statement-id FunctionURLAllowPublic --action lambda:InvokeFunctionUrl \
  --principal "*" --function-url-auth-type NONE

aws lambda add-permission --function-name "$FUNC" --region "$AWS_REGION" \
  --statement-id FunctionURLInvoke --action lambda:InvokeFunction \
  --principal "*" --invoked-via-function-url
```

## 5. Cap the concurrency (required)

The function URL is public: it will be written into `src/templates/sync.js`, and anyone who reads it can POST up to 1 MB under new random codes. A reserved concurrency of 5 limits how many requests run at once, so a runaway client cannot run up a bill:

```bash
aws lambda put-function-concurrency --function-name "$FUNC" --region "$AWS_REGION" \
  --reserved-concurrent-executions 5
```

This step is required. New accounts often have a low concurrency quota (the account must keep at least 10 unreserved), and the command then fails. If the account quota refuses it, record that in the delivery notes and go on.

Optional, left to the owner and not set up here: an AWS budget alert (AWS Budgets, a small monthly cost budget with an email at 80 %), which would catch a bill that grows for any reason.

## 6. Test

Use your function URL in place of `<url>`:

```bash
curl -X POST "<url>?code=AAAABBBBCCCCDDDD" -H 'content-type: text/plain' -d '{"v":1,"keys":{}}'
```

Expected: a 200 with `{"v":1,"keys":{}}`. Then check that joining an unknown code fails:

```bash
curl -i -X POST "<url>?code=ZZZZYYYYXXXXWWWW&join=1" -H 'content-type: text/plain' -d '{"v":1,"keys":{}}'
```

Expected: `404`. When you are done testing, delete the test objects (the second one was never created, so only the first exists):

```bash
aws s3 rm "s3://$BUCKET/progress/AAAABBBBCCCCDDDD.json"
```

## 7. Connect the site

Set `SYNC_URL` in `src/templates/sync.js` to the function URL:

```js
const SYNC_URL = "https://<id>.lambda-url.eu-north-1.on.aws/";
```

Then run `python3 src/scripts/render.py` and `python3 src/scripts/build_oral.py --no-pics` (with `PD3_EXAMS` set), and open a PR as for any site change (merging deploys the site to GitHub Pages). With `SYNC_URL = ""` the button is not shown and no request is made.

## 8. Update the code later

After changing `sync/lambda/index.mjs` or `merge.mjs`, run `node sync/test-merge.mjs`, zip them again and upload:

```bash
(cd sync/lambda && zip -j "$TMPDIR/pd3-sync.zip" index.mjs merge.mjs)
aws lambda update-function-code --function-name "$FUNC" --region "$AWS_REGION" --zip-file fileb://$TMPDIR/pd3-sync.zip
```

`KEYS` in `sync/lambda/merge.mjs` and in `src/templates/sync.js` must stay identical (the page test `src/scripts/test-sync.mjs` checks it).

## What is synced

Only these `localStorage` keys. The page script (`src/templates/sync.js`) and `merge.mjs` both hold the same allowlist; the server drops every other key a client sends.

| Key | What | Entries and merge rule |
|---|---|---|
| `pd3.oral.v1` | Mundtlig ratings | one entry per question id; `log`: ratings are unioned, sorted by day, last 30 |
| `pd3-oral-vocab:known:v1` | Emneord *Kan den* | one entry per word id (`true`/`false`); newest change wins |
| `pd3.oral.en`, `pd3-oral:lytforst:v1`, `pd3-oral-vocab:cloze:v1`, `pd3.oral.samtale.read`, `pd3-oral:lyt:v1` | Mundtlig settings (Skjul engelsk, Lyt først, Skjul ordene, Læs højt, Lyt playlist and position) | the raw string; newest change wins |
| `pd3.pres.v1` | Præsentation | `doc` (text and cut), `round`, `draft`, `sec`, marks `m:<piece>`: newest wins; practice days `d:<date>`: union, last 60 |
| `pd3.flash.v1` | Flashcards | cards `c:<id>`: the one with more reviews wins; `settings`: newest wins; reset prefix `c:` |
| `pd3.test.v1` | Flashcard tests | runs `h:<ts>`: union, last 100; per-word stats `w:<id>`: more tests wins; reset prefixes `h:`, `w:` |
| `pd3.idag.v1` | I dag | exam dates `written`, `oral`: newest wins; Skriv dates `s:<date>`: union, last 100 |
| `pd3-ord:progress:v1` | Ord & Fraser | one entry per word `i:<id>`: the whole item with the later practice day (`last`); same day: the later answer (a device that has just connected: the one practised more times, `n`) |
| `pd3-assisted-learning:progress:v1` | Guidet læring cards | `c:<id>`: the reviews of both (last 10); the schedule from the side reviewed last |
| `…:mine:v1`, `…:mine-presets:v1` | Mine ord groups | `g:<id>`: newest wins, a deleted group is `null`; ready-made lists done: union |
| `…:grammar:v2`, `…:logic:v1`, `…:sort:v1` | drill scores | the side with more answers wins, per item |
| `…:mock:v1`, `…:l2b:v1` | Læsning 3 and 2B | score lists and seen lists: union; trap counts: the larger; 2B misses: per word, last change wins; sets, last: newest |
| `…:fcbatch:v1` | flashcard batches | per selection: a later reshuffle replaces it; else finished batches with the same cards from both, a repeated batch as last repeated, and of one half-done batch the further one |
| `…:groups`, `…:homeview`, `…:fcdir`, `…:fcmode`, `…:tr:v1` | picked topics, view settings, cached translations | newest wins |

Guidet læring is built in the data project and loads the button from `assets/guidet-sync.js`, which `render.py` writes.

Never synced: `pd3.theme`, `pd3.lang`, view state (`pd3-oral:rescue:v1`, `pd3-oral:group:v1`, `pd3-oral:famopen:v1`, `pd3-oral:bilgroup:v1`, `pd3.study.v1`), the Mundtlig test session (`sessionStorage`), `pd3.klip.v1`, the Ord & Fraser settings (`pd3-ord:mute:v1`, its word choice and Gentag rotation) and every other key on the origin (`mbp.*` and so on).

## Merge rules in short

The wire format is `{"v": 1, "keys": {"<key>": {"e": {"<entry id>": [stamp, value]}, "r": {"<prefix>": stamp}}}}`. A request may carry only some keys and entries (a delta); a missing entry means "no news", never "deleted". The answer is always the whole merged snapshot.

- `log`: ratings of a question are unioned per distinct (day, rating) pair, sorted by day, the last 30 kept.
- `most`: the side with the larger `seen` wins; on a tie the larger stamp; then the stored side.
- `lww`: the larger stamp wins; on a tie a non-null value beats null, then the stored side.
- `keep`: the stored value stays, the stamp is the larger one (dates and test runs only exist or not).
- Resets (`r`): the larger reset per prefix wins; entries under that prefix with a stamp at or below the reset are dropped on both sides. This is how *Nulstil* and *Slet historik* reach the other device.
- Everything is sanitised first: unknown keys, ids (`__proto__`, ...), bad stamps and wrong value shapes are dropped. The output has sorted keys, and `merge(x, x)` equals `x`.

Run the unit test with `node sync/test-merge.mjs` (merge rules and the handler on an in-memory storage, no AWS).

## Known limits

- The same flashcard reviewed on both devices while offline keeps the state with more reviews: its spaced-repetition state cannot be added up.
- The same setting changed on both devices keeps the later one by each device's clock (a device's own later edit always beats the value it replaced).
- The whole Præsentation text and its cut (`doc`) is one value, so the newest wins; the round, the marks per piece and the practice days are separate entries.
- The same Mundtlig question given the same rating on the same day on both devices while offline becomes one rating, because a stored `{d, r}` cannot tell the two apart. This is harmless: the question status counts distinct days with a good rating.

## Security

- The sync code is the only secret. It is 16 characters from a 32-symbol alphabet, which is about 80 bits. Anyone who has the code can read that progress and overwrite it.
- Anyone can create a new code, because the URL is public. That is why the function caps request bodies at 1 000 000 characters and why the concurrency cap in step 5 is required.
- The progress is stored in the `pd3-sync-<account id>` bucket, so keep the bucket private (step 1, Block Public Access on). The role can only read and write `progress/*` in that bucket.
- To remove one person's data, delete `progress/<CODE>.json` from the bucket.

## Endpoint

`POST <function URL>?code=<16 chars>[&join=1]`, body the snapshot as `text/plain` (so the browser sends no CORS preflight). Answers: 200 merged snapshot; 400 bad code or bad JSON; 404 join with no stored snapshot; 405 not POST; 409 busy after 3 tries; 413 body over 1 000 000 characters; 500 server error.
