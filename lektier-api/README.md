# Lektier: the private server (pd3-lektier)

The server behind `lektier.html` (the learner) and `lektier-laerer.html` (the teacher): one Lambda function, `pd3-lektier`, with a public function URL and its **own private, versioned S3 bucket**. It is separate from `pd3-sync`; nothing here touches `pd3-sync` or `mbp-sync`. Region `eu-north-1`.

**Each sync code has its own homework**, stored under the SHA-256 of the code, never under the code itself. There is nothing to set: a code sees what was saved with it.

**Who can see what, in plain words:** anyone who has the sync code can see and change both sides, the learner's and the teacher's. The server does not check who is who. The two agree not to open each other's side. Anyone who visits the site can make a code and so store homework of their own in this AWS account (at most 200 lessons per code; no limit on the number of codes).

| File | What |
|---|---|
| `lambda/index.mjs`, `lambda/check.mjs` | the handler, and Tjek selv (deployed with the Anthropic SDK) |
| `check-setup.sh`, `build-zip.sh`, `measure.mjs` | Tjek selv: the key, the zip, and the measurement |
| `mock-server.mjs` | the same handler on an in-memory storage, for building and testing the pages |
| `test-handler.mjs`, `test-client.mjs` | tests, no AWS: `node lektier-api/test-handler.mjs && node lektier-api/test-check.mjs && node lektier-api/test-client.mjs` |
| `admin-setup.sh`, `deploy-policy.json` | the one-time administrator step: the function's role and the deploying user's permissions |
| `move-code.sh` | moves homework to a new sync code |

Every deploy or change in AWS needs the site owner's yes at that moment. Invented texts only in tests and examples.

## New words (PD3-51)

The learner keeps a small list of new words on each homework, up to 60 (a word up to 80 characters, a meaning up to 200). It lies in `work.json` as `words: {rev, items: [{da, en}]}` and only `as: "elev"` can change it (op `words.save`, `lessonId`, `words`, `rev`; a stale `rev` is a 409 with the current lesson). `get` answers `words: true`, so the page shows the list only where the server keeps it.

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
ZIP=$(bash lektier-api/build-zip.sh)
aws lambda create-function --function-name "$FUNC" --region "$AWS_REGION" \
  --runtime nodejs24.x --handler index.handler --role arn:aws:iam::${ACCOUNT_ID}:role/pd3-lektier-role \
  --zip-file "fileb://$ZIP" --environment "Variables={BUCKET=$BUCKET}" \
  --memory-size 128 --timeout 10
```

The runtime has the AWS SDK built in; `build-zip.sh` adds the Anthropic SDK.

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
node lektier-api/test-handler.mjs && node lektier-api/test-check.mjs && node lektier-api/test-client.mjs
aws lambda update-function-code --function-name pd3-lektier --region eu-north-1 --zip-file "fileb://$(bash lektier-api/build-zip.sh)"
```

## Sig (Ord & Fraser)

`sig.check` (learner only): `{en, word, ok, answer}`, asked only when the page's own list of accepted answers refuses a translation. It answers `{correct, corrected, why: {da, en}, left}`. The English sentence, the word, the list and the answer go to the Claude API (same model and key as Tjek selv); nothing of it is stored, only how many calls a code made that day (`.sig/<day>.json`, 60 a day). It shares Tjek selv's monthly spend limit. Without a sync code, on an error or past a limit, the page keeps the list's verdict.

## Tjek selv

Under the learner's text: how many mistakes of each of the nine types, and, one type at a time, where. Never a correction: the model returns only `{type, quote, occurrence}`, and every place is looked up in the learner's own text.

- **The text goes to the Claude API** (nothing else: no task, comment or name). The teacher sees, after the text is sent, only how often it was checked, the total of the first check and how many of those places were changed.
- **Who may:** every sync code. Anyone who visits the site can make a code, so a stranger can use checks too; the monthly spend limit is what caps the cost, and when it is reached the check is off for everyone until the next month.
- **Limits:** 5 checks a day per code (Copenhagen), 600 words, and a monthly spend limit of 10 dollars set in the Claude Console. A check the API never accepted is not counted.
- **On the pages:** the learner sees *Tjek selv* under the text only when `get` answers `check: {left, limit}`. The teacher's page shows one self-check line when a check was made, or when `get` answers `selfCheck: true`.
- **Kept:** each check (time, text, places) in `checks.json` beside the lesson, private like the rest.

Set up once, each step with the owner's yes:

1. In the Claude Console: a workspace only for Lektier, its monthly spend limit at 10 dollars, auto-reload off, and an API key made in that workspace. The key goes only into step 2's hidden prompt.
2. An administrator, for example in CloudShell:
   ```bash
   curl -fsSO https://raw.githubusercontent.com/m-Samhoury/pd3-reading-vocab/main/lektier-api/check-setup.sh && bash check-setup.sh
   ```
3. The new code (above), and more time and memory for the function:
   ```bash
   aws lambda update-function-configuration --function-name pd3-lektier --region eu-north-1 --timeout 60 --memory-size 256
   ```

The function reads the key once per cold start: after changing it, deploy the code again.

### Measure before go-live (AC-9)

The test set is private and lies outside this repo: a folder of `*.json`, each `{"text": "...", "marks": [{"type": 8, "quote": "en", "occurrence": 1}]}` with the teacher's marks (at least three corrected texts, and one without mistakes with `"marks": []`). From the repo root, with your own API key (it costs about half a dollar):

```bash
npm install --prefix ~/lektier-test @anthropic-ai/sdk@1.25.0
read -rs ANTHROPIC_API_KEY; export ANTHROPIC_API_KEY
node lektier-api/measure.mjs ~/lektier-test
```

It prints only numbers: found, missed and false alarms per type, and the cost of one check, for Opus 5.6, Sonnet 5.6 and Haiku 5.5. The cheapest model that is good enough (suggested: 70 % of the marks found, at most 3 false alarms per 100 words) goes into `MODEL` in `lambda/check.mjs`.

## Data, and undoing a bad save

Per code and lesson, so the two sides never write the same file (Tjek selv adds `checks.json`, and a day counter in `<code hash>/.check/`): `lektier/<code hash>/<id>/homework.json` and `marks.json` (the teacher's), `work.json` (the learner's), and the drill files below. The bucket keeps every version: to undo a save, download the earlier version of that one file in the S3 console, as administrator, and upload it again.

A mark is a mistake (`type` 1 to 9), a comment on a sentence (`note: true`, `type` may be `null`, and then it needs words) or praise (`note: true`, `type: null`, `good: true`; no words needed). The function drops fields it does not know and refuses an empty comment, so **deploy it before pages that send `good`**.

## The wire

`POST <url>`, body as `text/plain`: `{"code", "as": "elev"|"laerer", "op", ...}`. The code is never in the address and is never logged. Answers: 200; 400 bad input; 403 `no-check`; 405 not POST; 409 `conflict` or `gone` (with the current lesson) or `too-late`; 400 also `full`, `not-sent` and the text ops' codes; 413 too large; 429 `day-limit` or `month-cap`; 500; 503 `down` (the check failed).

Since PD3-61 a lesson sent to the learner also carries `checks`, the same self-check counts per text that the teacher gets (never the places).

## Cards (PD3-49)

`card.save` (learner only): `{lessonId, taskId, offset, box, due, hidden, at}` keeps `work.cards["<taskId>:<offset of the sentence>"]`. A save older than the one kept (`at`) is dropped. Only for a text that was sent back; 500 cards a lesson. `get` says `cards: true`; the teacher's answer has no `cards`.

## The archive (PD3-67)

`lesson.archive` (`lessonId`, `archived: true|false`, teacher only) sets or removes `archived: true` in the lesson's `homework.json`. Nothing else changes: `rev` stays, `lesson.save` keeps the mark whatever the page sends, and the learner's page ignores it.

## Drills (PD3-56 to 58)

`get` answers `drills: true`; the pages show drills only then. The teacher gives **sets** of questions per lesson (`drills.give`, `drills.takeback`; refused once one question is answered), the learner sends one answer at a time (`drill.answer`), and the teacher keeps his own questions per sync code (`questions.save`, `questions.delete`). A set keyed `lesson` was picked from the library; a set keyed by a task id comes from the marks of that text, and the server gives the learner none of its questions until version 2 is sent or the task is closed without one. The page judges an answer (`judge` in `lektier-client.js`); the server records right or wrong. Stored beside the lesson in `drills.json` (sets) and `work.json` (answers), and in `<code hash>/.drills/questions.json` (his questions).

## Known limit

The learner can take a sent text back at any time (`takeback`), also after it was opened or the task closed. Every version taken back is kept in `work.json` under `history` (the last 20). Unsent marks on version 1 follow their words into the edited text; a review of a version 2 that was taken back is reset (and kept in the history, never shown). A version 1 whose marks are sent back is edited as version 2. **Deploy the function before pages that offer this.**
