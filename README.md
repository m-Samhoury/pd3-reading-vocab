# PD3 reading vocabulary

Study tool for the reading part (Læseforståelse 1–3) of Prøve i Dansk 3, built from the four
exam sittings Nov 2022 – May 2024. Standalone pages, no install needed, work offline:

- `index.html` – *I dag*: days to the written and the oral retake (set with *Ret datoer*, kept in the browser), a ticket with the *Kan udenad* ring and the *klippekort* (ten holes, one for each day practised), four doors (Mundtlig, Skriv, Læs, Ord) with what to do today and when each was last practised, a ring with the share of Ord & Fraser known by heart (*Kan udenad*, *I gang*, *Mangler*, today's new and due items; read only; `render.py` writes the item ids into the page from `ord/data.*.js`, so render after `build_ord.py`), then the vocabulary progress and word groups (test: `node src/scripts/test-index.mjs index.html <scratch> <port>`)
- `study-sheet.html` – every word with meanings, examples, collocations and word order; search, filter, print
- `flashcards.html` – spaced-repetition flashcards (`#learn`; the card front shows the word, the word in a real exam sentence, or its meaning) and a 10-question exam-style test (`#test`)
- `mundtlig.html` – oral Delprøve 2: every 2018–2024 question with picture, model answer, structure and a test with offline feedback
- `praesentation.html` – *Præsentation*, oral Delprøve 1: your text in pieces to learn by heart, the timer and the four follow-up question types (test: `node src/scripts/test-praesentation.mjs praesentation.html <scratch> <port>`)
- `ord-fraser.html` – *Ord & Fraser*, the Ord tab: the everyday Danish of Fraser Unit 1 (17 words and 27 phrases), the oral-topic words of Mundtlig (589, one topic at a time) and the reading words (408, connectors first) in Leitner boxes; *Øv nu* builds the day's session (due items, recent mistakes, then up to 15 new items a day in rounds of 5, half everyday Danish and half oral words, reading words from 4 Jan 2027; shuffled each round; a tap on *Mine ord*, *Svære ord* or a topic row starts a round of just those words); *Øv mere* gives 5 more new items when the day is done; each word gets the exercise of its level on the ladder (Mød ordet, Hør og vælg, Match par, then Hvilken betydning?, Byg sætningen, Udfyld, Hør og skriv, Sig det / skriv det), with progress, export and import ([open](https://m-samhoury.github.io/pd3-reading-vocab/ord-fraser.html); test: `node src/scripts/test-ord-fraser.mjs ord-fraser.html <scratch> <port>`)
- `assisted-learning.html` – guided teach → test → review for the PD3 coach deck ([open](https://m-samhoury.github.io/pd3-reading-vocab/assisted-learning.html)), plus *Find ord*, a word → group lookup ([open](https://m-samhoury.github.io/pd3-reading-vocab/assisted-learning.html#find))

Navigation on every page: *I dag · Mundtlig · Skriv · Læs · Ord* (Skriv and Læs open their door on I dag, Ord opens Ord & Fraser; the old Ord page is linked from it). Up to 640 px wide it is a bar fixed to the bottom of the phone (icon over label, the current area on a yellow plate, room kept by `--k-navh`, which includes the iPhone safe area); from 641 px the same links sit in the top bar with the tools (icons from 1100 px). The bar is hidden in Ord & Fraser's *Øv nu* focus mode. The study sheet and the flashcards are not in it: open them from *Flere sider* on I dag or by URL.

Progress is stored in the browser (localStorage). Use Export/Import on the flashcards page (and *Eksportér/Importér fremskridt* on Ord & Fraser, which has its own file) to move it, or link two devices with a sync code (see *Sync between devices*).

## Mundtlig (oral Delprøve 2)

**Open it: https://m-samhoury.github.io/pd3-reading-vocab/mundtlig.html**

Every examiner question from the 13 sittings 2018–2024 (maj 2022 is included, from the picture sheets and the learner notes).
The start screen shows your next question first (the first one that is not secure yet, newest sitting first), the
progress line, and then every sitting and topic. The "Vælg emne" switch (*Efter prøve* / *Efter emne*, English *By exam* / *By topic*) groups the topics by sitting (the default) or by topic family, with the sitting of each topic shown, and the choice is kept in the browser. In *Efter emne* each family starts collapsed: its header shows the sure count and the number of topics, tap it to open the topics (the open families are kept in the browser). A question is 4 steps: read it and say your answer, see the model
answer in coloured parts with a structure map, learn the keywords (with their prepositions), tips, follow-up and your
notes, and rate yourself. The picture sheet stays on the right on a wide screen. Test mode runs the exam format
(3 topics, 6 questions, by sitting or at random) and gives offline feedback in this order: word order (with why),
structure (with what to say for a missing part), keywords, spelling (not counted), then your answer next to the
model answer and a self-rating. Danish first, English under every line (switch: Skjul engelsk). Progress is kept in
the browser. No AI examiner and no speech: everything runs from the static files.
The start screen also has a link to the Præsentation page (*Delprøve 1: præsentation*), under the title.

Step 2 shows every answer part twice: **A**, the model answer, and **B**, the same content in the teacher's template
(fixed sentences marked yellow, from `teacher_templates` in `pd3-data/oral-answers.json`; each question's fillers are
in its `teacher` block, checked by `work/oral-topics/validate_teacher.py` in the PD3 project). *Vis* shows A + B,
only A or only B; *Skjul* hides the fixed sentences or the content (tap to reveal); fordele/ulemper questions have an
ending switch (open ending or *Min mening*). A part with only one version shows only that one.

Build (after `render.py`, which writes the shared CSS/JS this page loads):

```bash
python3 src/scripts/render.py && python3 src/scripts/build_oral.py
node src/scripts/test-oral.mjs
```

After a change to src/templates/mundtlig.html only: `python3 src/scripts/build_oral.py --no-pics`.

`build_oral.py` reads `pd3-data/oral-questions.json` and `pd3-data/oral-answers.json` in the PD3 project (or `--answers`
to use another file, e.g. `src/fixtures/oral-answers.sample.json`). It writes `mundtlig.html`, `oral/` (data, the
spelling lexicon and re-encoded picture sheets). The test needs Google Chrome.

**Recording audio** (clips from `PD3_cheat_sheet.mp3`, a Speechify recording that stays outside the repo; only the cut clips are published).
The pipeline runs in `work/oral-audio/` (git-ignored; venv with `mlx-whisper`, `rapidfuzz`, `mutagen`):
`audio_transcribe.py` (chapter by chapter, word times, cached) → `audio_align.py` (writes `pd3-data/oral-audio.json`;
the recording reads "Spørgsmål" + question, then "Svar" + its own answer, for each question and each follow-up, so the
clips are found by those markers and the text is only a check) → `audio_review.py` (local `work/oral-audio/review.html`
with ±0.1 s nudges, saves `overrides.json`, applied last by `audio_align.py`) → `audio_cut.py` (20 ms fades, AAC 48 kbps
mono, hashed names in `oral/audio/`). `build_oral.py` reads `oral-audio.json` (`--audio`) and fills `ORAL.audio`
(`{qid: {q, fu: [...], a}}`, `{}` without the file). The spoken answers are the recording's own, not the model answers on the page.
Run `python3 src/scripts/build_oral.py` with `PD3_EXAMS` set when you build from a worktree.

**Emneord** (the third tab, `#ord`, with `#ord/<topic key>` per topic): the topic words used in the model answers, each with
a small picture (tap it to enlarge, with its credit), the word and its construction with prepositions, the English, a
sentence from the model answer with the word highlighted (`<mark>`), a link to that question, a *Kan den* toggle (saved in the browser)
and *Skjul ordene*, a cloze switch that blanks the words in the sentences. The data comes from two PD3 files:
`--vocab` (default `pd3-data/oral-vocab.json`, the word lists) and `--vocab-images` (default
`pd3-data/oral-vocab-images.json`, a picture and credit per word id; its `file` paths are relative to that JSON's folder).
If the vocab file is missing the tab says it is coming; a word without an image entry simply shows a blank picture cell.
Pictures are copied to `oral/vocab/` (skipped with `--no-pics`). Fixtures for building without the real data:
`python3 src/scripts/build_oral.py --vocab src/fixtures/oral-vocab.sample.json --vocab-images src/fixtures/oral-vocab-images.sample.json`.

**Recordings** (the speaker buttons on a question, its follow-up and its model answer): `--audio-map <json>` (tests) fills `ORAL.audio` directly, a map
`{question id: {"q", "fu": [...], "a"}}` with clip paths relative to that JSON. The clips are copied to `oral/audio/`. Without it,
questions and follow-ups use the browser's Danish voice (no button without a Danish voice) and answers have no button.
Fixture: `--audio-map src/fixtures/oral-audio.sample.json` (placeholder tones in `src/fixtures/audio/`).

**Lyt først** (Lær step 1 and the follow-up in step 3, and every step of Fri samtale; on by default): the exam gives the question by
voice only, so the page plays it first with its text hidden, in three numbered steps (the current one is marked yellow): *1 Lyt til
spørgsmålet*, *2 Sig, hvad der blev spurgt om*, *3 Se spørgsmålet, og svar højt*. *Afspil spørgsmålet* plays the recording (or, with
none, the browser's Danish voice); the button then reads *Hør igen*, replays from the start and the line next to it counts the plays.
*Langsomt* plays the same clip at 0.75 speed (browser voice 0.7) and counts as a play. When the first
playback ends (or is stopped), *Hvad blev der spurgt om?* offers three questions of the same topic (for a follow-up: the topic's
follow-ups); say yours aloud, then pick. *Vis spørgsmålet* shows the text at any time without choosing (step 2 then reads *Sprunget
over*). A pick says *Rigtigt* or *Ikke helt*, lists the key words that tell the question apart (the Billeder words of the question that the other two
choices do not have, else up to four words that only this question has) and only then shows the question text with those words
marked, the question type, the order of the answer and *Vis modelsvar*. In Fri samtale the step button and Space/Enter wait for the
pick, and *Læs spørgsmål højt* counts as the first play. The switch *Lyt først* sits in Lær step 1 and on the Fri samtale start screen;
it is one setting, `pd3-oral:lytforst:v1` (`"0"` = off = the page as before; no key = on). With no recording and no Danish voice on
the device the text is shown at once with the note *Ingen lyd på denne enhed – læs spørgsmålet i stedet.* Picks are not saved. The test
(`test-oral.mjs`, block "lyt først") runs on the fixture build: render, then `build_oral.py --audio-map src/fixtures/oral-audio.sample.json
--vocab src/fixtures/oral-vocab.sample.json --vocab-images src/fixtures/oral-vocab-images.sample.json --qwords src/fixtures/oral-question-words.sample.json`
in a copy of the site (never commit that build), then `node src/scripts/test-oral.mjs <copy>/mundtlig.html <scratch> <port>`.

**Redningssætning (always in reach):** on every Lær step, on the Test question and feedback screens and in Fri samtale a bar above the
bottom bar shows the first rescue phrase with its speaker button (without a Danish voice the phrase stays, the button is hidden).

**Heard today:** the Lær start and question screens show a strip of six slots: main questions whose recording played to its natural end
today (from Lyt først, the plain speaker button or the next-question card; a stop or a tab change does not count). Key
`pd3-oral:heard:v1` = `{"v":1,"d":"YYYY-MM-DD","ids":[...]}`, not synced, reset each day.

**What counts as a finished session** (today gets its hole in `pd3.klip.v1`): rating a question in Lær step 4; the Test's *Se resultatet*
with at least one written answer; moving past the last Fri samtale step; three answers heard to the end in the Lyt playlist; a finished
round or a 30-second talk in Præsentation. Opening a page never counts.

**Hvis du ikke forstår spørgsmålet** (a card under the question in Lær step 1 and in the Lyt først follow-up of step 3, in the current step
of Fri samtale, and on the Test question screen, never in feedback or done steps): five phrases to say to the examiner (*Undskyld, vil du
gentage spørgsmålet?*, *Mener du, at …?*, *Jeg er ikke sikker på, at jeg forstår ordet …*, *Kan du sige det på en anden måde?*, *Må jeg lige
tænke et øjeblik?*), Danish first with small English, a one-line construction tip each (AI-written, so it carries the AI tag), and a speaker
button each that reads the phrase (for the two phrases ending in "…": the example sentence of their tip) with the browser's Danish voice, never
by itself; without a Danish voice the speakers are hidden and the phrases stay. In Lyt først, when a question has been played 3 times (the first
play plus two replays, counted as on the line *Afspillet 3 gange*), the card gets a highlight, opens and says *Nu kan du spørge*; the highlight
is not saved. The card is a `<details>`: a tap on its summary opens or closes it (Space/Enter on the focused summary in Fri samtale do the same
and do not advance the step), one setting for every card, `pd3-oral:rescue:v1` (`"1"` open, `"0"` closed, no key = open). The test (block
"rescue" in `test-oral.mjs`) runs on both builds, so the real build is its smoke test too.

**Lyt** (the second tab, `#lyt`; any `#lyt/<x>` goes back to `#lyt`): a listen playlist for the phone. One tap on *Afspil* plays each question's
recording, then a pause for your own answer (10, 20, 30, 45 or 60 s, default 20 s, a short soft tone at its start, the counter *{s} s tilbage*),
then the answer from the recording, then the next question by itself, until *Færdig – du har hørt alle {n} spørgsmål.* and *Start forfra*. Only
main questions with both a question and an answer recording are in it (follow-ups have no answer recordings), in Lær's order (newest sitting first,
topics A, B, C, then 1A, 1B, 2). *Hvad vil du høre?* offers *Alle*, *Efter prøve* (one chip per sitting) and *Efter emne* (per family an *Alle i
gruppen* chip and one chip per topic), each with its count. The choice, the pause length and the item he reached are one key,
`pd3-oral:lyt:v1` (`{sel, pause, id, done}`; a missing or broken value gives Alle, 20 s, item 1); resume is per item, from its question, and
nothing plays on opening or returning. The pause is a silent WAV of exactly that length made in the page (`blob:` URL) and played on the page's one
`<audio>` (`AU.own`): a hidden or locked page freezes timers but keeps playing audio, so the list goes on with the screen off. With Media Session the
lock screen shows the topic and slot, the phase and "PD3 Lyt · i af n" with the picture sheet, and play, pause, next and previous work there. Leaving
the view, a speaker button or a new choice stops it. The test (block "lyt" in `test-oral.mjs`) runs on both builds (one check needs the fixture);
the fixture `src/fixtures/oral-audio.sample.json` has four more entries with both clips (`2022v-A-1A`, `2022v-A-1B`, `2022v-A-2`, `2021v-A-1A`).

**Billeder** (the fourth tab, `#bil`, with `#bil/<topic key>` per topic): the December 2024 board, the same content as the
picture PDF. *Efter dag* (the default) lists the 10 exam days with their 3 topics, and an *Ekstra* card for the 2 extra
topics; *Efter emne* lists every topic once, grouped by family, with the days it was drawn. The choice is kept in the
browser. A topic opens with its picture sheet and the three questions (situation A, situation B, question 2), the key
words highlighted in each Danish question, the English under each question, and the word list (Danish, dictionary
form, English). Desktop: picture on the left, questions on the right; phone: picture first. The data is
`pd3-data/oral-question-words.json` (`--qwords`, the PD3 project); without it the tab says it is coming. A topic from a sitting
that is not built on the site is listed as *Kommer snart*. Fixture for building without the real file:
`--qwords src/fixtures/oral-question-words.sample.json`.

## Præsentation (oral Delprøve 1)

**Open it: https://m-samhoury.github.io/pd3-reading-vocab/praesentation.html**
(linked from the Mundtlig door on I dag, button *Delprøve 1: præsentation*; in the top bar Mundtlig is marked while it is open).

Delprøve 1 is the prepared presentation: about 2 minutes on your own topic, then about 2½ minutes of follow-up questions
from the examiner. The page has four tabs (`#tekst`, `#oev`, `#tid`, `#spm`):

- **Din tekst**: type or paste your presentation, press *Gem og del op*, and it is cut into short pieces. Each piece has a speaker and a tick *Kan sige den udenad* (the same mark as *Kan den*; unticking clears it). Above the field the days to the oral exam are shown when I dag has a date (read from `pd3.idag.v1`). Each piece can be split in two (*Del i to*) or joined with the next one (*Sæt sammen med næste*). Without a text there is a 3-step start guide and an AI-written example presentation (*Brug eksemplet*).
- **Øv udenad**: one piece at a time: read it aloud, hide it (only its first words show), say it from memory, show it again and mark *Kan den* or *Ikke endnu*. *Ny runde* starts the next round with the missed pieces first, then the rest.
- **Hele talen**: a countdown for the whole talk (1:30, 2:00, 2:30 or 3:00; 2:00 is the default), counting up as "+m:ss" in the error colour when time is over. It stays on screen while the text below scrolls. Leaving the tab pauses it.
- **Spørgsmål**: the four follow-up question types from the examiner's booklet (Opklarende, Uddybende, Forklaring og begrundelse, Stillingtagen og argumentation) with the booklet's template, two AI-written example questions each with a speaker button, a "Start dit svar" line, and an answer frame (årsag → fordi → fx → derfor) with a word-order note.

A text is cut into pieces by these rules: a paragraph break ends a piece; a piece has at most 2 sentences and 30 words; abbreviations
such as *f.eks.* and *kl.* do not end a sentence.

Everything is stored in the browser under the localStorage key `pd3.pres.v1` (text, unsaved draft, pieces with their marks, the round in
progress, the timer length, the days practised). Nothing is sent anywhere. The format comes from the examiner's booklet for the
oral part (`PD3 - Censor- og eksaminatorhæfte, mundtlig.pdf`, May–June 2024). The speaker button speaks the example question only
when tapped, with the browser's Danish voice; without a Danish voice there is no button.

The page is built by `python3 src/scripts/render.py` from `src/templates/praesentation.html` (the same shared CSS, JS and data
files as the other pages). Test (headless Chrome, port 9366 by default, never used if something already answers there):
`node src/scripts/test-praesentation.mjs praesentation.html <scratch-dir> <port>`.

## Sync between devices

A sync code links a phone and a Mac. The button in the top bar (*Flyt fremskridt*: right before the light/dark button, on `index.html`,
`mundtlig.html`, `praesentation.html`, `flashcards.html` and `study-sheet.html`; on Ord with its words written out) opens a popup that asks one
thing. *Hent hertil* shows three numbered steps, reads the QR code with the camera where the browser has `BarcodeDetector` (Chrome), otherwise
it says to use the phone's camera app, and always takes a typed code. *Send herfra* creates this device's code and shows it as text
(`XXXX-XXXX-XXXX-XXXX`) and as a QR code that encodes `<site folder>/index.html#sync=<code>`. A connected device opens straight on its code and
status. Opening a `#sync=<code>` link opens the popup on *Hent hertil* with the code filled in (the hash is removed from the address at once).

The pd3-sync Lambda (`sync/`, see `sync/README.md`) keeps one merged snapshot per code in its own private S3 bucket. The client is
`src/templates/sync.js` (what is synced, the entry codecs, the timers) and `src/templates/syncui.js` (button, popup, note); both are part of the shared
`assets/common.<hash>.js`. `SYNC_URL` in `sync.js` is empty until the function is deployed: then there is no button and no request.

- **Synced** (an allowlist, `KEYS` in `sync.js`): Mundtlig ratings (`pd3.oral.v1`), Emneord *Kan den* (`pd3-oral-vocab:known:v1`), the Mundtlig settings
  (`pd3.oral.en`, `pd3-oral:lytforst:v1`, `pd3-oral-vocab:cloze:v1`, `pd3.oral.samtale.read`, `pd3-oral:lyt:v1`), Præsentation (`pd3.pres.v1`),
  flashcards (`pd3.flash.v1`, `pd3.test.v1`) and I dag's dates (`pd3.idag.v1`).
- **Never synced:** theme and language (`pd3.theme`, `pd3.lang`), view state (`pd3-oral:rescue:v1`, `:group:v1`, `:famopen:v1`, `:bilgroup:v1`,
  `pd3.study.v1`), the Test session, Guidet læring (`pd3-assisted-learning:*`, a follow-up ticket) and every other key on the origin (`mbp.*`).
- **New keys:** `pd3.sync.v1` (`{code, last, doc}`, per device) and `pd3.sync.reloaded` (sessionStorage, the one-reload guard).
- New progress from the other device is picked up when a page opens: before any tap or key within 4 s the page reloads itself once (same hash);
  otherwise a note *Nyt fremskridt fra din anden enhed.* offers *Opdatér siden* or *Senere*, and nothing on screen changes until he taps.
- Vendored: `src/vendor/qrcode.js` = qrcode-generator by Kazuhiko Arase (MIT), copied unmodified from Medborgerskabsprøven (one comment line added at the top),
  served as `assets/qrcode.<hash>.js` and loaded only when *Send herfra* shows a code. No jsQR or other library.
- Tests: `node sync/test-merge.mjs` (server) and `node src/scripts/test-sync.mjs . <scratch> <cdp port> <http port>` (two browser contexts as two devices
  against the in-memory function); the page tests run with sync off.

## Lektier (homework)

`lektier.html` (the learner) and `lektier-laerer.html` (the teacher) keep homework on a small private server, separately for each sync code. Setup, deploy and moving to a new code: `lektier-api/README.md`. The pages are public and hold no homework.

The learner's screen (`lektier.html`) shows the newest homework as a checklist with the open task beside it, and I dag shows a homework ticket, both only with the owner's sync code. Drills the teacher gives are one more task there, done one question at a time, with every answer saved at once. Its test: `node src/scripts/test-lektier-elev.mjs . <scratch> <chrome port> <http port>` (after `render.py`; it starts the mock server itself).

## Klip look (PD3-26)

All pages built from `src/templates/` share the *Klip* design (colours and parts: `.claude/deliver/design/klip/` in the main checkout, `NOTES.md`; not in git). `assisted-learning.html` has its own template and carries a pasted copy of the marked block (see below).

- **Fonts:** Schibsted Grotesk for all text, Big Shoulders Display (`--num`) only for big numbers, the sync code and the PD3 mark. One link in each template: `Big+Shoulders+Display:wght@800;900` and `Schibsted+Grotesk:wght@400..800`.
- **`src/templates/common.css`:** the colour tokens (light, system dark, chosen dark; one area colour each: Ord kobolt, Mundtlig fuchsia, Skriv gul, Læs turkis) and the shared `k-` parts sit in one block marked `/* ==== Klip parts: copy as a block ==== */`. The site's old token names (`--paper --sheet --ink --soft --accent* ...`) point at it. `.btn` is the quiet outlined button, `.btn.solid` the kobolt primary, `.btn.quiet` the transparent one, `.btn.go` the yellow main action (one per view). The parts are shown in every state in `src/fixtures/klip-parts.html` (a test fixture, not a page).
- **Klippekort days, key `pd3.klip.v1`:** `klipDay()` saves today's local date once, `klipDays()` reads the saved days (both on `PD3` and as plain functions at the top of `common.js`; they never throw). Stored as `{"v":1,"days":["YYYY-MM-DD", ...]}`: unique, sorted, at most 20000 (far above daily use for years). A value with `v > 1` is read but never written. The key is not in the sync allowlist, so phone and Mac keep their own days. Mundtlig, Præsentation (see above for what counts), Ord & Fraser and the flashcards call it when a practice session ends; I dag saves the earlier days it finds in the other pages' histories with `klipDay()` (only dates before today and before 2027-01-01), so clearing or trimming a history never removes a hole. Guidet læring has a copy of the same functions: it saves the day when a session, round, batch, mock or Læsning 2B set ends by itself (never on ✕), and once a load adds the earlier days found in its own saved history (only dates before today and before its `KLIP_FILL_BEFORE`).
- **Test:** `node src/scripts/test-klip.mjs . <scratch> <cdp port> [<evidence dir>]` covers the palette and fonts, the bottom bar (with safe-area insets) and top bar, contrast, 44 px controls, keyboard focus, the fixture and `klipDay`.
- **Flashcards and Studieark (PD3-31):** a flashcard round shows a strip of punch slots (a window plus *+n* when long), the test shares the session bar (✕ asks before it drops answers) and the feedback block, and the study sheet prints black on white. `klipDay()` runs when a round with a graded card ends and when a test reaches its result. Test: `node src/scripts/test-flash-study.mjs . <scratch> <port>`.

## Assisted Learning

The page has the Klip look (PD3-30) and the site's five links (*Ord* opens Ord & Fraser and is marked). Its template cannot load `common.css`, so the block marked *Klip parts* is pasted into it unchanged, with the font link; change `common.css` and the paste together (`test-klip.mjs` compares them). A finished session punches the day's klippekort hole.

**Open it: https://m-samhoury.github.io/pd3-reading-vocab/assisted-learning.html**

It opens from the Ord door on I dag and from the *Den gamle Ord-side (Guidet læring)* link on Ord & Fraser (the *Ord* in the top bar opens Ord & Fraser).

A guided page in the same design (and the same Dansk/English switch) for the PD3 coach's 174-card deck (connectors first). New words come in batches of five from
one relation group and are taught before they're tested: word-order rule (SUB/ADV/KOO/PRÆP), example,
real sentences from the 2004–2024 reading texts, the Den Danske Ordbog entry and the confusable partner.
Then six rotating exercises (meaning, typing, relation, gap-fill, word-order tiles, L3 pair), a
confusables drill (*da/når*, *for/fordi* …), SM-2 spaced repetition and a group map.
Progress is saved in the browser on each device (localStorage) and survives closing the page.

**Grammatik** (button on the Guidet læring home screen, https://m-samhoury.github.io/pd3-reading-vocab/assisted-learning.html#grammatik)
has drills on real, unchanged sentences from the reading texts and writing tasks (2013–2024): past-tense forms, inversion
after a fronted adverb or clause, ikke/også/altid in subordinate vs main clauses (word tiles), adjective endings,
sin/sit/sine vs hans/hendes/deres, fixed prepositions, da/når and hvis/om, and *Find fejlen*. The answer is always what
the exam says; after each answer the page shows the rule and a translate button.

**Find ord** (in Guidet læring: the first link under *Mere* on its home screen, or https://m-samhoury.github.io/pd3-reading-vocab/assisted-learning.html#find) looks up a word
and shows its group in Guidet læring and on the study sheet (`data/words.json`). It accepts bent forms
(*medfører*), abbreviations (*bl.a.*, *pga*), English meanings, and suggests the closest word for a typo.

`assisted-learning.html` is a single self-contained file built by the pd3-coach skill in the
PD3 samples collection project (`python3 -I .claude/skills/pd3-coach/scripts/pd3.py page`); to update it,
copy the rebuilt file over this one. It also opens straight from disk, no server needed.

## Contents

| Tier | What | Words | Groups |
|---|---|---|---|
| 1 | Connectors (every connector in the exams + the Sokolova guide), grouped by logical relation, each with a word-order note | 111 | 11 |
| 2 | Words from questions, answer options and L3 gaps | 124 | 8 |
| 3 | Frequent words in the reading texts | 124 | 7 |

359 words, 569 senses, 26 groups. `python3 src/scripts/validate.py` checks the data.

### How words were chosen

- **Tier 2**: L3 answer option in ≥1 exam, *or* a question-side occurrence (L1/L2A question, L2A option,
  L2B sentence, L3 gap sentence) in ≥2 exams.
- **Tier 3**: occurs in the reading texts of ≥2 exams and ≥3 times in total.
- Candidates are every exam word clustered by stem (`src/scripts/candidates.py` →
  `reports/candidates_t23.md`: 302 Tier 2 + 537 Tier 3 before curation). Kept by hand:
  B1–B2 vocabulary. Dropped: A1–A2 basics (har, dag, mange, læse …), names, words already in Tier 1,
  topic-only words (vikingetid, flagermus …) and web fragments. The kept list is
  `src/lexicon/selection_t23.txt`; each word is then recounted with all its DDO forms and dropped
  if it no longer meets the rule.
- A word belongs only to the highest tier it qualifies for. Bookish words named in the Sokolova guide
  (afgøre, afgørende, vilkår, fremhæve, undlade, plus guide connectors in Tier 1) are tagged `source: guide`.

### Where the information comes from

Every entry, on all pages including Guidet læring, shows the same blocks: word class, en/et (nouns), bøjning,
construction, meanings, examples and a *Brug* list.

Text written by AI (Claude) for this tool carries a small dashed **AI** tag on every page: definitions, English
meanings, *Brug*, synonyms, word-order notes, construction notes that are not DDO patterns, Guidet læring's notes
and tips, and examples that are not copied word for word from an exam or DDO (`render.py` checks each example
against the exam text). Untagged text is from Den Danske Ordbog, the exams or Wiktionary; Guidet læring's English
under DDO's definitions is marked as Google Translate.

- **Word class, en/et, bøjning, forms** – Den Danske Ordbog (ordnet.dk), read from the cached pages.
  Participles and comparatives take their bøjning from their DDO headword (*kvalificeret* ← *kvalificere*).
- **Construction** – DDO's grammar patterns (*NOGEN forklarer NOGET/at+SÆTNING over_for NOGEN*) where DDO has
  them (164 words); otherwise a `con:` line in the lexicon, written from the exam sentences and the
  Guidet læring "Med:" lines.
- **Definitions** – written for this tool following DDO's senses (most frequent senses; DDO itself
  lists more). Every headword was matched to DDO (`reports/unverified.md`).
- **Examples** – the first sense uses a sentence taken or adapted from the exams where the word occurs;
  further senses (which the exams rarely use) and the 21 Tier 2 words that occur only as single-word
  L3 options have illustrative sentences.
- **English headword** – English Wiktionary (CC BY-SA 4.0); words without a Danish Wiktionary entry
  show no English headword rather than a made-up one.

### Deviations from the original brief

- *Formål* was merged into the Tier 1 group *Betingelse & formål*; an extra group *Forklaring / Uddybning* was added.
- `index.html` is a third page (overview) next to the study sheet and flashcards.
- Gap-fill questions for connectors without a real L3 item use distractors from other logical relations.
- Senses cover the meanings relevant at B2 level, not every specialist sense DDO lists.

## Ord & Fraser

**Open it: https://m-samhoury.github.io/pd3-reading-vocab/ord-fraser.html** (the *Ord* link in the top bar of every page; the old Ord page, Guidet læring, is one link away in *Mere*).

The page remembers every item it has taught (Fraser words and phrases, oral words, reading words) and says on the start screen what *Øv nu* will do (*{N} at gentage · {M} nye · ca. {X} min.*, X = max(1, round((15·N + 48·M) / 60))),
and *Mere* holds an *Ordliste* listing every word with its box and next review. *Øv nu* starts focus mode: the site's top bar is replaced by one row (✕, the strip, 🔥 in a row, mute).
✕ asks *Stop øvelsen?* first; the answers so far are already saved.

**Klip look (PD3-28).** *Øv nu* is in the *I dag* point of the start screen's line, and *Ordliste* is a table. The session strip has one slot per card of the session, wrong answers included (a retry adds a slot). A slot counts as finished when its card is answered: right (punched), *Mød ordet* (filled), *næsten* (almost icon) or wrong (again icon); when the slots do not fit, a window around the current card shows with *+n* for the rest, and the screen reader hears *Kort i af n*. The feedback sheet keeps one look for every card kind (icon and word, the answer, why, *Fortsæt*) and says *Kortet kommer igen* when a retry is queued. A finished session calls `klipDay()` once (I dag's week row). No card logic, key or stored value changed.

**Scheduler (Leitner).** Boxes 0–6 with the intervals `0, 1, 3, 7, 14, 30, 60` days (due = today + interval). Every graded answer is saved at once.
- Right on the first try (within 10 s on Hør og vælg and Match par, within 25 s on the new exercises): the word moves up one box (a new word goes to box 1), `run` + 1. Box 6 stays 6.
- Wrong at any time in the session: box 0, due tomorrow, the mistake is recorded (*Fejl*), `run` 0. A wrong answer comes back as a card marked *Igen* exactly two cards later (a Hør og vælg miss returns as a Match par with 3 pairs, a Match par miss as Hør og vælg).
- Right but slow (more than 10 s of visible time on Hør og vælg and Match par, 25 s on the other cards), or right on a later card of the same word in the same session: the box stays. Slow also sets due to today + max(1, interval). Match par pairs only change words that already have a grade in the session.
- *Kan udenad* = `run ≥ 3` and the last right answer was a typed one (step 5 or higher). Under every answer the sheet shows 3 dots (*{x} af 3 dage*); with 3 right but none typed yet it reads *2 af 3 dage – mangler en skriveøvelse*.
- **Session order:** due words and the *Fejl* pile (unfixed mistakes made 1–7 days ago) come before new words. When there are more than 20 the most overdue are taken (due words first, then *Fejl*), and the chosen ones are shuffled. A word graded today is not offered again today.
- **New words:** at most 15 a day, 5 per session (rounds 1–3); after round 3 the start screen shows *Godt gået – du er færdig for i dag.* and the next review day.
- **Safety valve:** when the day's reviews (still due + already reviewed today) are more than 60, at most 5 new words are offered; more than 100, none. A session has at most 20 reviews and about 20 questions (`ROUND_Q`), and new words are only added when all reviews fit. A word counts with every question it brings when all answers are right (a banked word: one per step it has left, plus *Mød ordet* when new or in box 0–1), so a round is about 3 banked words at step 0; the rest wait for *Næste runde*. Match par and cards marked *Igen* come on top. *Øv mere* follows the same limit; *Gentag* stays 8 words.
- **Exercises by box:** a review word in box 0–1 gets Mød ordet first, then the card of its step. A review chunk of 3+ words with a step ≤ 2 (up to 5 in the chunk, in session order) ends with a Match par of those words. A new round of 5 is the 11 cards: Mød ordet 1–3, Hør og vælg 1–3, Mød ordet 4–5, Hør og vælg 4–5, Match par.
- **Close choices in Hør og vælg (PD3-23).** Each card draws Danish choices (*Hvad hørte du?*: the sentence or word you heard among 3 that sound almost the same) or English choices (*Hvad betyder ordet?*: its meaning among 3 close meanings), 50/50; the test hook `window.__ordChoiceLang` ("da" / "en") pins it, and the page tests pin "en" unless a check says otherwise. Every Fraser and own word and phrase has its own 3 + 3 wrong choices in `src/ord-choices.json` (`{"v": 1, "items": {id: {"da": [3], "en": [3]}}}`, written by Claude and checked for giveaways: every word of the answer is in a wrong choice, similar length, none also right); `build_ord.py` puts them on the item as `alt` and stops on a bad entry. Items without an entry (the oral and reading words, a new own word) draw English meanings from their pool as before, or the 3 closest-looking Danish words. After a wrong pick the sheet says what you chose, with the words that differ in bold. `build_ord.py --choices <file>` reads another file (`--choices ''` for none); the "choices:" line of the build says how many items have their own and which Fraser / own items have none. **Adding own words:** write their entries in `src/ord-choices.json` too, then run `PD3_EXAMS=<PD3 project> python3 src/scripts/check_ord_choices.py --strict` (`--strict`: an item with no entry is an error too; exit 1 on a giveaway: an answer-only word, a word all 3 wrong choices share, a big length gap, too little overlap, or the answer as the hub, the choice most like the other three; one wrong choice that combines the changes of the other two balances that). Without an entry an item falls back to the pool. The pd3-coach skill's `egne-ord` mode (data project, `references/egne-ord.md`) does all of this for a new batch. **Lazy choices file (PD3-24).** The build does not put `alt` in `ord/data.<hash>.js`: it writes the choices to `ord/choices.<hash>.js` (`window.ORD_ALT = {id: {da, en}}`), and render puts its name into the page (`{{ORD_ALT_SRC}}`). The page adds that script after its `load` event and puts each entry back on its item as `alt`; `window.__ordAltState` goes `wait` → `loading` → `done` or `failed`, and the page tests wait for it. A card drawn before the file arrives, or when it fails, uses the pool. The data file was 819 KB with 190 own items (limit 900 KB in `test_build_ord.py`); a batch of about 38 own words adds about 45 KB.
- **The ladder (PD3-14).** Every word has a `step` 0–7: 0–2 Mød ordet, Hør og vælg, Match par (PD3-13); 3 *Hvilken betydning?* (a real sense sentence of the word with 3–4 meanings; only words with senses, in Unit 1 only *gentage*, others skip it); 4 *Byg sætningen* (tap the tiles of a 3–7 word sentence in order; 1–2 trap tiles; the sheet names the word-order rule, or the trap and why it does not belong); 5 *Udfyld* (type the missing word); 6 *Hør og skriv* (type the word you hear; without a recording it is Sig det / skriv det); 7 *Sig det / skriv det* (type the Danish for the English). A right answer (not slow) moves the step up one, skipping steps without content; a wrong one moves it down two (never below 0). *Næsten* (one typo, or æ/ae ø/oe å/aa) shows the right spelling and leaves the step and box where they are. After a wrong answer on step 3–7 a card of an easier kind comes back as the third card after it, marked *Igen*; a right answer on it stores nothing.
- **Vælg billedet (PD3-32).** 221 words have a drawing (PD3-38 added the health words). For them step 0 is *Vælg billedet* with the word shown and played, step 1 stays *Hør og vælg*, and step 2 is *Vælg billedet* by sound only (the word appears after the answer, or at once when there is no voice for it). Four pictures, lettered A–D, keys 1–4; one tap answers. Grading, retries and stored progress are exactly those of *Hør og vælg*. A wrong answer shows the word in a phrase with its construction, which picture you chose, and a reason (AI-tagged). Two sources: `src/ord-pics/` (one SVG per word, `viewBox="0 0 400 300"`, no script, text or link; the file name is the item id with `:` → `_`, æ → ae, ø → oe, å → aa) and `src/ord-pics.json` (`{"v":1, "groups", "pairs", "unsure", "clear", "items": {id: {"desc","phrase","why"}}}`, each text `{da, en}`; `*…*` in a phrase is underlined). Two words never meet on a card when they are in one `groups` list or in `pairs`, when one is `unsure` and the other not `clear`, or when a description names the other word. **To add a picture:** put the SVG in `src/ord-pics/`, add its entry (describe what is drawn, without the word itself in Danish or English) and its look-alikes to the json, then build and run `test_build_ord.py`; the build stops on a bad file or a word with too few allowed partners. `build_ord.py` writes `ord/pics.<hash>.js` (`window.ORD_PICS`; `--pics <file>` reads another list, `--pics ''` builds none), render puts its name into the page (`{{ORD_PICS_SRC}}`), and the page adds it after its `load` event (`window.__ordPicState`: `wait` → `loading` → `done` or `failed`). Until it is there, or if it fails, the word gets *Hør og vælg*. Test hooks: `window.__ordPics = false` keeps *Hør og vælg*, `window.__ordPicDraw(id)` draws one card's four ids.

**Shuffle.** Every round (*Øv nu*, *Øv mere*, *Gentag*) is drawn again. New words are shuffled inside the next block only: a Fraser unit, one oral topic, a `pri` group of reading words; units, topics, the 50/50 pattern and the caps stay. *Gentag* picks its 8 as before and shuffles them. A round does not open with the item the previous round opened with when it holds anything else, also after a reload; the key `pd3-ord:open:v1` = `{"v":1,"id":"…"}` remembers it. The start screen and the round use the same draw.

**Start screen (PD3-91).** One card holds a line of four points: *I dag* (what a round will do and *Øv nu*; it also says how many reviews wait beyond the round), *I morgen*, *Senere* and *Kan udenad*. Every started word is counted in at most one of the last three, and a known word only in *Kan udenad* (the number the I dag page ring shows). When the day is done, *I dag* holds the rest message, *Gentag* and *Øv mere*. Under the card: *Sådan virker det*, the topics of the 37 oral topics and *Hverdag og fraser* (words with no topic), *Mine ord* (the owner's own words), *Svære ord* (a mistake in the last 7 days, or wrong 3 times or more and not yet *Kan udenad*) and *Alle emner* (closed; it holds *Flere i gang*, *Ikke begyndt* and *Kan du*, and is open for a new visitor). Topic rows show a Danish name with a small English one: *I gang* (up to 5, the last practised first), then closed lines *Flere i gang*, *Ikke begyndt* and *Kan du*. A row shows its word count, or *Du kan N af M* with a thin bar. Until a topic has been practised, *I gang* holds the five with the most learnt words. A phrase of a word that has a sentence bank is not counted. A tap on a row always starts a round of those words: today's due and new ones, else a repeat of the learnt ones, else new ones past the day's limit. It feeds the same schedule and daily caps; the reading words and the 50/50 mix exist only in *Øv nu*. The choice is not stored: ✕ goes back and *Øv nu* is all words again. A graded answer in a topic round writes `tp: { <topic>: time }` on that word's saved item, which orders *I gang*; it syncs and exports with the item. The older `pd3-ord:choice:v1` key is no longer read.

**Introduction and Mere (PD3-91).** A visitor with no saved progress, no sync code and no sync link gets four slides first (why words come back, what a round holds, when a word is known, phone and computer), with *Spring over* and *Jeg har øvet før – hent mine ord* (opens *Hent hertil*). The key `pd3-ord:intro:v1` remembers it on this device only (not synced); *Sådan virker det* shows it again. On this page the top bar has two buttons with words: *Flyt fremskridt* and *Mere* (how it works, word list, light or dark, English, abbreviations, export, import, the old page, the about text). A word card shows three holes, *x af 3 dage*, and the feedback sheet says in one line whether the word moves on or starts over; the end screen lists the round's words with the day each comes back. After a miss on one word the holes and that line sit under the sheet's heading, and a fade shows when the sheet has more to scroll to. After a wrong picture on a phone only the chosen and the right tile stay, side by side. The first slide draws the review days as the same line of days as the start screen.

**Exam question under a word (PD3-68).** *Mød ordet* shows the oral exam question that uses the word, with the word underlined. The links are hand-picked in `src/ord-questions.json` (`{"v":1,"items":{id:{exam, da, en, hl}}}`, question and English copied from `oral-questions.json` / `oral-translations.json`); so far only the health topics (13 items). `build_ord.py` puts each on its item as `ask` (`--questions ''` for none).

**Egne ord (PD3-22).** The owner's own words. They are pasted in chat in batches (word, optional meaning); Claude writes the form and preposition, the English meaning, bullet tips and 4 phrases per word (2 *hverdag*, 2 news style), and the owner approves each phrase in chat before anything goes live. Approved chunks go through `python3 src/scripts/import_egne_ord.py CHUNK.json ...` into `pd3-data/egne-ord.json` of the data project (shape of `phrases.json` plus `own`, `topics`, `batch`; a word is `words{}`, its phrases are `phrases{}` linked by `words`). `build_ord.py` reads it (`--own`, optional) into `ORD.own`: each word is an item `e:<id>` (src `f`) and each phrase an item `e:<id>_n` (src `p`), all with `own: true`. Voices come from `build_tts.py` (own texts first, free model only; own phrases get the slow recording too). In the page own items climb the same ladder and Leitner boxes (same progress key), come first among the new items inside the day's cap, and show an *Eget ord* mark and their tips on *Mød ordet*. *Mine ord* on the start screen practises just them; an own word with topics also counts in those topic rows, one with none in *Hverdag og fraser*. The page tests drop `ORD.own` unless a check loads with `own: true` (E-1 … E-8).

**Progress key** `pd3-ord:progress:v1`: `{ "v": 1, "items": { "<word id>": { "box": 0..6, "due": "YYYY-MM-DD", "run": n, "seen": "YYYY-MM-DD", "last": "YYYY-MM-DD", "fejl": "YYYY-MM-DD" | null, "n": n, "w": n, "step": 0..7, "rs": 0..7 | null } } }`.
`step` is the ladder step and `rs` the effective step of the last right (not slow) first answer; PD3-13 progress without them loads (`step` from the box: 0→0, 1→1, 2→2, 3+→3; `rs` null), and the stored `v` stays 1 because the fields are additive.
Dates are local calendar days. The page reads the key fresh before every grade and every render, clamps old or broken values (box 0–6, a bad due date means due now), keeps unknown ids and fields,
and copies an unparsable value once to `pd3-ord:progress:v1.bak` before it first writes. The mute key `pd3-ord:mute:v1` is separate.

**Export and import** (in *Mere*): *Eksportér fremskridt* saves `ord-fraser-fremskridt-<date>.json` (`{"app":"pd3-ord-fraser","v":1,"exported":"<date>","progress":{…}}`); *Importér fremskridt* merges it word by word, the newer `last` wins,
and reports *Importeret: {n} ord opdateret.*; a file that cannot be read changes nothing. **Not synced yet:** the key is listed in `PAGE_KEYS` of `sync.js` only, so the sync code does not move Ord progress between devices
(that needs a new codec in `sync.js` and `sync/lambda/merge.mjs` and a redeploy of the Lambda); use export/import.

**Test hooks** (read at the moment of use, no effect for a real user): `window.__ordToday = "YYYY-MM-DD"` sets the page's today, `window.__ordSlowMs` replaces both slow limits (10 s and 25 s),
`window.__ordPlan(progress, day, ids?, {choice, seed}?)` returns the plan (`reviews`, `fresh`, `cap`, `newToday`, `rounds`, `round`, `minutes`, `nextDue`, `outside`; no seed = fixed order), and `__ordPlanMore(progress, day, {choice, seed}?)` and `__ordPlanRepeat(progress, day, state, ids?, {choice, seed}?)` take the same options; `window.__ordSeed = false` turns the shuffle and the opening rule off, a number fixes the seed; `window.__ordFx` logs the sound effects; PD3-14 adds the read-only `window.__ordEff(id, step)`, `window.__ordCardKind(id, item)` and `window.__ordJudge(id, kind, typed)`.

**Sound:** the words are played from recordings only, never the device's own voice, and only after a tap (the first one is inside the *Øv nu* tap).
The sound effects (tap, right, wrong, streak, done) are made with WebAudio, no audio files; they are ducked to 30 % while speech
plays. The mute button turns the effects off, not the speech; its state is kept in `localStorage` key `pd3-ord:mute:v1`
(`"1"` = muted, any other value = not muted).

**Voice files** (played by the page since PD3-15a): `audio/ord/` holds a natural Danish recording (mp3 64 kbps) of every text the page has or will get, in the
order of the plan's daily queue: the Unit 1 words and example sentences, the other phrases of `phrases.json`, the oral-topic words of `oral-vocab.json`
with their model-answer sentences (topic by topic), and the reading words of `data/words.json` (word only). Made with the fish.audio API (free model
`s2.1-pro-free`, voice *Klar Dansk Stemme*; `src/tts.json` names the current model, an older `s3-pro-free` file is kept as it is). Fraser Units 2–14 are not written yet: run the script again once they are in `phrases.json`.
`audio/ord/manifest.json` maps the exact Danish text to its file: `{"v": 2, "items": {"<text>": {"id", "kind": "word"|"sentence", "provider", "model", "voice", "file", "hash", "cost"}}}`
(`file` relative to the site root). `src/scripts/build_tts.py` makes them; settings in `src/tts.json`; spending per provider and month in `audio/ord/usage.json`.

```bash
PD3_EXAMS=... python3 src/scripts/build_tts.py --dry-run   # what would be sent, by which provider, budget left
PD3_EXAMS=... python3 src/scripts/build_tts.py             # voice new or changed texts only
```

- A text is sent again only when it, the provider, the model, the voice or the speed changes (the hash); files of texts that are gone are removed.
- Providers are tried in `order` (fish.audio, then Cartesia `sonic-3.6`); one whose monthly budget would be overdrawn is skipped (fish.audio's 100 000 bytes is our own fair-use cap for the free model; the web app's 8 000 credits cannot be spent through the API). `kinds` can give all words
  one provider and all sentences another, so one kind never mixes two voices. Cartesia has no voice set yet (`--list-voices cartesia`, `--samples cartesia:<id>`).
- Keys: `FISH_API_KEY` or `~/.config/fish-audio/key`, `CARTESIA_API_KEY` or `~/.config/cartesia/key` (never in the repo). The fish.audio API is billed
  apart from the web app's monthly credits; the `-free` models cost $0 under fair use, the paid ones need API credit.
- New requests use `s2.1-pro-free` (the `model` header; a request without it goes to the paid model). The script refuses a fish.audio model
  that does not end in `-free`, and stops on a 402 or any credit or billing error without retrying. Files made earlier with
  `s3-pro-free` (`keep_models`) are kept as they are.
- **Slow recordings** (`slow` in `tts.json`: every Fraser phrase of `phrases.json`, fish.audio's own slower speech at prosody speed 0.7,
  1.2–2.1 × the normal length): a second file per phrase, `audio/ord/<id>.slow.<hash>.mp3`, listed in the manifest's `slow` map
  (`{"<text>": {…, "speed": 0.7}}`). The normal files are untouched. `build_ord.py` copies them into the data as `ORD.slow`
  (texts of ORD only); 🐢 plays them, see below.
- **Check** (`check.takes` in `tts.json`, 4): each new recording is listened to with fish.audio's speech-to-text; while a word of the text
  is not heard, another take is made, and the take with the fewest missing words is kept (a near spelling such as *Tack* counts as heard).

How the page uses them (PD3-15a; `say(text, o)` in the Speech module of `src/templates/ord-fraser.html`):
1. `build_ord.py` puts the files of the texts the page speaks into the data file as `ORD.audio = {text: file}` (only texts of ORD, never the whole manifest;
   data stays v3, the key is optional) and prints `audio: N of M texts have a file` with the texts that have none. No fetch at speak time.
2. `say(text, o)`: when `ORD.audio[text]` exists it plays on one shared `<audio>` created on the first tap (`src` and `play()` in the tap's own call stack, so iOS
   allows it; Mød ordet's auto-speak counts because the card change comes from a tap). *Slow* (🐢) plays the text's slow recording from `ORD.slow = {text: file}`
   at rate 1 when it has one (the 27 Fraser phrases); otherwise the normal file with `playbackRate = 0.7` (`preservesPitch`). A slow file
   that does not load falls back to the normal file at 0.7. 🔊 always plays the normal file. `o.then` chains on `ended`. The example sentence has its own 🐢 next to its 🔊 (Mød ordet and Hvilken betydning?).
   Sound comes only from recordings: the page never uses the device's own voice (`speechSynthesis`). A text without a file gets no 🔊/🐢 button and no auto-play, a Hør og vælg card without one becomes Vælg billedet or Sig det / skriv det (Hør og skriv becomes Sig det / skriv det), and a file that will not play shows a short note.
   Hør og skriv says the bare word: if only "at forstå" has a file, that file is played.
3. `stop` pauses the element too; the effects duck while a file plays. Mute still mutes only the effects.
4. A file that will not load turns an unanswered Hør og vælg or Hør og skriv into Sig det / skriv det; a play the browser refuses outside a tap is ignored.
   The two sense examples of *gentage* (from `data/words.json`) have files too (PR #17).

**Build:** the page's data comes from `pd3-data/phrases.json` in the PD3 project (`PD3_EXAMS`, or `--phrases`):

```bash
python3 src/scripts/build_ord.py && python3 src/scripts/render.py
python3 src/scripts/test_build_ord.py
node src/scripts/test-ord-fraser.mjs ord-fraser.html <scratch> <port>
```

The test's R-1 replays a seeded session (fixed `Math.random`, date and data) and compares card order and stored values after every card with `src/fixtures/ord-replay.json`. Record it from the page *before* a change that must not alter the logic: `--record-replay <file>` writes it, `--replay <file>` checks only that.

The data also reads the site's own `data/words.json` (`--words`) for the senses, forms and constructions; it never reads DDO text.

`build_ord.py` writes `ord/data.<hash>.js` (`"v": 4`), one line, the same input giving the same file name and sha1; it is about 0.64 MB (about 0.15 MB gzipped), the build prints the size and `test_build_ord.py` fails above 900 KB. It holds, besides `unit` (Unit 1), `units` (every live unit), `pool` (the Unit 1 words the wrong meanings are drawn from) and `audio`:

| key | items | source | `src`, ids |
|---|---|---|---|
| `words` | 17 | Fraser Unit 1 words (the v 3 fields: lesson, example and highlight, `bare`, `build`, `senses`) | `f`, the v 3 ids (they are the stored progress keys) |
| `phrases` | 27 | the Unit 1 phrases of `phrases.json` (the first tip is the `forms` line, `accept` = the phrase's other answers) | `p`, `p:<key>` |
| `oral` | 589 | the unique words of `oral-vocab.json` (a word in two topics belongs to the first topic in the order below; `forms` = its `use`, `ex.hl` = its `span`) | `o`, `o:<id>` |
| `reading` | 408 | the cards of `vocab.json` (word, meaning, example; forms, construction and senses from the site's own `data/words.json`; the word class and construction from `wordinfo.json` when `data/words.json` has none, plus the card's own `(af)`-style preposition and, for connectors, our own Danish word-order hint; never DDO text. 380 of 408 have a form or Brug line; the build prints the other 28. The sentences have no English: `vocab.json` has none) | `r`, `r:<card key>` |
| `topics` | 37 | the oral topics in the order below, with `n` items each | |

Every item has `id, src, da, en, forms, chunk, bare, accept, ex {id, da, en, hl}, build, senses`. `accept` holds whole alternative answers for typing (for reading words with `/`, `(...)` or `…`: `at ansøge (om)` has `bare` *ansøge* and `accept` *ansøge om*). `build` holds only whole existing sentences of 3–7 words (25 of the 27 phrases, 58 oral words, some reading words); a sentence's English is `""` when there is none. Bad input (a missing `--oral`, `--answers` or `--vocab` file, an id clash, a bad or empty span, an empty or unknown unit list) stops with a message and exit 1 before the committed `ord/data.*.js` is touched. A unit of `phrases.json` with `status: "draft"` is skipped (Unit 1 must be live), so an approved unit goes live with a rebuild and needs no page change.

**The mix and the order.** The day's new items are half everyday Danish (Fraser words and phrases: units in file order, lessons in order, in each lesson its words then its phrases) and half oral words. Which words come first inside a unit, topic or reading `pri` group is shuffled each round (see *Shuffle* above); the order of the blocks is fixed. Oral topics come one topic at a time: by Mundtlig's family order (`arbejde, uddannelse, klima, sundhed, unge_born, medier, samfund`, the same list as `build_oral.FAMILIES`), inside a family in `oral-vocab.json` order (first topics: *frivilligt-arbejde*, *sygefravaer-paa-arbejdspladsen*, *arbejdsmiljoe*). Reading words (`priority` 1 first, the 89 connector cards, then 2–4, each in file order; the first is *ellers*) join from 4 Jan 2027 at 2 a day, inside the 15. Once no Fraser item is left, reading words fill the everyday half on any date. *Øv mere* (start screen in the rest state and the end screen) starts a round of up to 5 more new items in the same mix, past the cap; it is never automatic and is hidden when no new item is left. *Gentag* stays next to it (below). The page's test hooks: `window.__ordSrc` (an array of src letters, default all; the old checks use `["f"]`), `__ordPlan`, `__ordPlanMore`, `__ordPlanRepeat`.

**Gentag** (PD3-15a, cycle rotation from PD3-15 fix 1): `#ordRepeat` on the start screen and `#ordRepeatEnd` on the end screen start a repeat round of learnt items, never automatic and never blocked. In the rest state Gentag (first) and the new-words button `#ordMore` (*5 nye ord*, with the honest line under it) are equal in size; on the end screen `#ordRepeatEnd` comes first, then `#ordMoreEnd`. `planRepeat(P, T)` takes 8 learnt items per round over all active items (f, p, o, r): the items not yet met in the current cycle come first, weakest first (box ascending, wrong count descending, due ascending, source order); once every learnt item has been met a new cycle starts. Grading in repeat mode: a right answer leaves box, due, step and run unchanged; a wrong answer is graded as normal. The state is stored under `pd3-ord:repeat:v1` as `{v:1, last:[ids of the last round], cycle:[ids met in this cycle]}` (an older value with only `last`, or a plain array, still loads). Test hook: `window.__ordPlanRepeat(progress, day, recent, ids, {choice, seed}?)`. The 8 are shuffled after they are chosen; with a choice only its learnt items take part and the rest of the cycle is kept.

**Build flags:** `--phrases`, `--words`, `--oral` (default `PD3_EXAMS/pd3-data/oral-vocab.json`), `--answers` (`oral-answers.json`), `--vocab` (`vocab.json`), `--wordinfo` (`wordinfo.json`), `--manifest`; all inputs are read only. The build prints the voice coverage per source (`audio: f 46/46 · p 54/54 · o 1109/1110 · r 189/1256`, counting each text and its bare form; most reading words have no file), lists the texts without a file for f, p and o, and one count line per source.
`test_build_ord.py` checks the counts, the first ids in each order, the per-source fields, the reading answers, the audio coverage of every array, determinism, the size limit and the bad-input cases, besides the Unit 1 build table, `trap_why`, the senses and the rule classifier. `render.py` writes `ord-fraser.html` from
`src/templates/ord-fraser.html` with the current hashed common files and that data file (it prints a note and skips the page when
`ord/data.*.js` is missing). The test (Chrome, default port 9368) walks full sessions with real taps and keys, with faked voice
recordings; it covers the scheduler (seeded days through `__ordToday`), the plan, bad stored values, export/import, the ✕ confirm and the date edge cases. `assisted-learning.html` is unchanged.

### Forklar mere (PD3-18)

Mød ordet shows the item's English right under the word and its forms (every source), and a closed *Forklar mere* section under the card. It holds
*Betydning* (the senses in our own words, Danish with small English and the AI tag, plus a link *Se ordet i Den Danske Ordbog*), *Flere eksempler* (2–3 sentences with English, 🔊 and 🐢) and *Grammatik*
(*Ordklasse*, *Bøjning*, *Forbindelse*, *Brug*, *Tips*, each only when it has data). The same panel opens in a dialog from the answer sheet (*Forklar mere*) and from the Ordliste (*Forklar*).
Opening it only unfolds text: nothing plays, nothing is saved. Sentences come from the exams (*Fra en prøve*), the oral model answers (*Fra et modelsvar*) or are written by AI (AI tag on the Danish line); every English line of the panel carries the AI tag.

**Content files** (our own words, public; `{"v": 1, "items": {"<item id>": {...}}}`, 1-space indent, keys sorted): `src/lexicon/forklar/fraser.json` (the 17 words and 27 phrases), `reading.json` (the 408 reading words) and `oral.json` (the oral words).
An entry has `ddo` (the DDO query of the word, for the link and the sense check; `null` when DDO has no article), `pos` (`substantiv`, `verbum`, `adjektiv`, `adverbium`, `præposition`, `konjunktion`, `pronomen`, `udråbsord`, `talord`, `fast udtryk`, `præpositionsforbindelse`),
`forms` (up to 4 base forms, only when no other source has them), `senses` (1–4 of `{da, en, n}`; Danish up to 25 tokens, English up to 20; omitted when `data/words.json` has our own senses), `examples` (2–3 of `{da, en, src: exam|answer|ai, ref}`; exam sentences must be found word for word
in `data/words.json` or `exam-sentences.json`, model-answer sentences in `oral-answers.json` under their `ref`, with the English from `oral-translations.json` when `en` is empty; AI sentences have 3–14 tokens),
`tips` (up to 2 of `{da, en}`) and `ex_en` (the English of the item's main sentence when the source has none: all 408 reading sentences and the oral sentences without `sentence_en`; P-4).
Reading words with no form and no *Brug* line get their word class from `pos` on the card (P-9). Rules for the writers: Danish first at PD3 level; write each sense in your own words after reading the DDO senses (`python3 src/scripts/forklar_draft.py <id> …` or `--scope o:1-13`
prints them, with the words.json senses, exam-sentence and model-answer candidates; it writes nothing in the repo); never paste DDO text; the card's own sentence is never an example.

**The DDO guard** (`src/scripts/forklar.py`, run by `build_ord.py` and by `python3 src/scripts/forklar.py check <content file>`): the build loads every definition, example and citation of every page cached by `ddo.py` (`$PD3_EXAMS/work/ddo_cache`) and every value of `pd3-data/translations.json`
and stops (exit 1, naming the item and the DDO text) when a sense, an AI example, a tip or an `ex_en` equals a DDO text of 4+ tokens, contains a whole DDO definition of 5+ tokens, or shares a run of 7 tokens with one. An item whose `ddo` is not null needs its page in the cache (`forklar_draft.py` fetches it). Exam and model-answer sentences are exempt.
Texts that come from `data/words.json` or `phrases.json` and match DDO are only reported (`note: DDO match (words.json): …`); an item of phase 1 with such a text must carry its own `senses` in the content file, and a matching source sense or tip never shows in *Forklar mere*.

**Scope of this ticket** (owner answer 2026-12-18): phase 1 = all 44 Fraser items, the 227 oral words of the first 13 topics and the 167 reading words with priority 1–2 (438 items) have senses, examples and tips; the other 603 follow in PD3-20 (content only). The build prints
`forklar: f a/17 · p b/27 · o c/589 · r d/408 · examples voiced N/M`, the phase-1 items with `ddo: null` (*no DDO article*) and `more audio: N/M`.

**The sentence banks (PD3-87).** A word with a file `src/ord-sentences/<name>.json` (the item id without `e:`; about 14 sentences with their tasks) gets `ord/bank.<name>.<hash>.js` (`window.ORD_BANKS["e:<name>"]`: the file plus `audio` and `slow`, whole sentence → voice file from `audio/ord/manifest.json`), under 30 KB. The data file only has `banks` (`{item id: file}`), and the word's 4 phrase items get `bk: 1`. `--sentences <dir>` reads another folder (`''` or a missing folder: no bank). The build stops on a file it cannot read, without `v: 1`, or for an id that is not an own word; the sentences are checked by `check_ord_sentences.py`. `src/fixtures/ord-sentences/` is a copy of the first five words, for tests only.

**A new sentence at every review (PD3-82).** A round loads the bank files of its own words before it starts; a file that does not come leaves that word with its ordinary cards for the round. *Mød ordet* of a banked word shows the forms, the partner word, the family and the `home` sentence (never a task). Then each step picks a task not used before (`it.sx` in the stored item: the ids of the answered tasks, the last used at the end): 0 *Vælg billedet* when the word has a drawing, else a `sit` or other `kend` task; 1 `kend` (hear, mean); 2 `form`; 3 `makker`; 4 `brug` (mean, sense, pick); 5 `brug` type; 6 a `type` task from `brug` or `igen`; a step without an unused task moves to the next one. Step 7 is *Sig det / skriv det* until it has been answered right once (`rs` 7), then *Igen*: `igen` tasks first, then any unused one, then the one used longest ago (`it.sxr` counts those). `it.ig` marks a word that has been in *Igen*, so a mistake there does not send it back to writing from the English. The bank cards count as slow after 25 s, like *Hvilken betydning?*, since a sentence has to be read or heard. **Sig (PD3-83).** Step 7 of a banked word is a `tr` task: an English sentence and the word to use, answered in a text box (Enter sends). `ok` holds patterns of accepted answers, `(a|b)` = either. Capitals, punctuation, spaces and ae/oe/aa never count. Up to 2 wrong letters in the whole answer count as right (*Næsten, tjek stavningen*), but never in a word of up to 3 letters (en/et, af/på) or as another form of the word (`words`). The same words in another order say so. On *Ikke helt* the button *Mit svar er også rigtigt* puts the stored item back and grades the answer as right. A translation counts as slow after 60 s. A bank without `tr` tasks keeps *Sig det / skriv det*. A listening task is offered only when its whole sentence has a recording. A wrong answer comes back in the same round with another task of the lowered step. A typed answer follows *Udfyld*'s typo rule, but another form of the word is always wrong. The word's 4 phrases (`bk: 1`) are no cards any more: they are left out of rounds, counts, the list and both rings, and their stored progress is kept. Box, due and step follow the same rules as before; a choice at step 7 does not change `rs`. In the page tests the banks are off unless a check loads with `banks: true` (the B checks; `ONLY=B` runs them alone). **One sitting (PD3-88).** A banked word goes through every step it has left in one round, one question per named step (Mød, Kend, Form, Makker, Brug, Sig), with other words between. A right answer queues the next step a few cards on; a wrong one brings the same step back (another sentence, or the same one if there is no other), at most twice, then the word waits at that step. Box and due date are graded on the sitting's first answer (a later wrong answer still sets box 0); `step` follows every answer. Brug is a listening or meaning question while sound or meaning is not yet asked in the round, else typing. Each card shows three holes, *x af 3 dage* (PD3-91; the last 5 answers per skill are still stored as `it.kn`, additive). Gentag stays one card per word.

**The more file.** `build_ord.py` also writes `ord/more.<hash>.js` (`window.ORD_MORE = {"v": 1, "items": {<id>: {senses, ddo, ex, gram, tips}}, "audio": {text: file}, "slow": {}}`, under 1.5 MB). `ord/data.<hash>.js` stays `v: 4` with two new optional keys: `more` (the more file's path) and `xm: 1` on each item that has an entry
(a sense, an example, a tip, or a construction or *Brug* the card does not already show; the word class alone does not count). The page loads the more file with a `<script>` tag on the first opening of *Forklar mere* and never before; old files `ord/data.*.js` and `ord/more.*.js` are removed only after every check has passed.
New flags: `--forklar` (the content folder), `--exam-sentences`, `--translations` (`oral-translations.json`), `--ddo-translations` (`translations.json`); a missing file stops the build before anything is removed.

**Voice for the examples.** `build_tts.py` takes the example sentences from the more file named by `ORD.more` (never the newest `ord/more.*.js`; a missing file stops it) and voices them after all other texts, in ORD order. Only the free fish.audio model is used (`--only fish`; a model without `-free` is refused).
Before every request (a take and a speech-to-text check alike) the run re-reads `audio/ord/usage.json` under one lock and sends the request only when it still fits the month's budget; an error (an HTTP 402 or any credit or billing error too) cancels every queued request.
Run it in batches, with a dry run between them, then build again so that `ORD_MORE.audio` is filled:

```bash
python3 src/scripts/build_ord.py && python3 src/scripts/build_tts.py --only fish --dry-run
python3 src/scripts/build_tts.py --only fish --limit 50        # repeat with a dry run in between, until nothing is left or the budget is spent
python3 src/scripts/build_ord.py && python3 src/scripts/render.py
```

Texts without a file have no 🔊 or 🐢 and no auto-play; the month's run after 1 January voices the rest. The key (`~/.config/fish-audio/key`) is read by the script only and never printed.

**Test hooks of the page** (no effect for a real user): `window.__ordXm = [ids]` sets `xm` on those items of the real data, `window.ORD_MORE` set before the first opening is used instead of loading the file, `window.__ordMoreState()` returns `"idle" | "loading" | "ok" | "error"`, `window.__ordMoreTimeoutMs` replaces the 15 s load timeout.
`test_build_ord.py` checks the scope coverage, the sources of the examples, the guard (planted copies), the P-4 and P-9 counts, determinism and sizes, `xm` against the more file, the order of `build_tts.texts()` and the budget lock (a stub provider).

## Lektier: the teacher's screen (PD3-39 on)

`lektier-laerer.html` (from `src/templates/lektier-laerer.html`, English only) opens with the learner's sync code (open the sync link or scan the QR code once in his browser). Anyone who has that code can see both sides: the homework, the texts and the marks. The server is `lektier-api/`. Test, after `render.py`: `node src/scripts/test-lektier-laerer.mjs . <scratch> <chrome port> <http port>` (the mock runs on http port + 1).

Each address button is named by what is behind it: the title of a YouTube video or Spotify item (asked from that site by the browser, kept under `pd3-linktitles:v1`), words from the address elsewhere, the end of the file id for Google Docs and Drive. A web address in a task is never shown bare on this page: the task's kind tag (*Se Watch*, *Læs Read* …) becomes the button that opens it in a new tab, with the site's logo (YouTube, Google Docs, Google Drive, DR, Spotify; the kind's own icon for any other site), and *Show link* under the row shows the whole address to copy. A task with several addresses names each one in its text. The learner's page shows every address as the same named button with the logo, in the list and in the open task, and *Vis link* in the open task shows the whole address. Add a site in `SITES` and its drawing in `LOGOS`, both in `src/templates/lektier-client.js`. I dag still shows the next task's address as plain link text.

**Before the lesson (PD3-62).** With no item chosen the page opens on a brief, also the first row under *Lessons*: the texts and second versions that wait (one button each), what is late from earlier lessons, the next lesson's tasks, drill answers per mistake type and the self-check per text. The drill and self-check numbers cover today and the 13 days before. A drill question counts by its first try, on the day it was last answered; a self-check counts on the day the text was sent.

A saved lesson opens as its status (PD3-64): each task with where it stands, late days, a button to each sent text and the drills given. The form and its preview open on *Edit homework* and for a new lesson. An unsent text is never shown to him, so a writing task reads *Nothing sent yet* until it is sent.

*Mark as done* on a lesson's status view moves it to *Archive (n)* at the end of the list (PD3-67); it asks first when tasks are not done or a text waits. Nothing is deleted, the learner's page does not change, and what waits stays under *Waiting for you*.

When a text is sent, the learner can copy a link to it (*Kopiér link til din lærer*); after *Send back*, the teacher can copy a link to the task for the student. The link holds only the lesson and task ids and needs the sync code on the device; the page sends nothing itself (PD3-65).

He marks a sent text with nine mistake types and sends it back (PD3-46). Each mark has one answer field: with text in it the mark is *With answer*, without it *Only type* (*New marks are* only decides whether the mark’s card opens after a type). *Give drills* is a button under the lesson list. The marks are painted by Recogito Text Annotator 4.4.0 (BSD-3-Clause, `src/vendor/recogito.js` with its licence); the page loads it from `src/vendor/` and nowhere else.

The marking desk (PD3-63): the types, *Good*, *Comment* and *Whole sentence* open in a panel at the selected word, each with its key printed on it, and a mark’s card opens at its word. The side column lists the marks in the order of the text, one line each, with one *Undo* for the last mark, comment or deletion. Stored marks did not change.

He can also comment on a sentence or any run of words (*Whole sentence*, *Comment*). The comment needs no mistake type, can hold marked words, and is shown on both pages. A comment without a type needs no *Fixed* or *Not yet*. Stored as a mark with `note: true` (its `type` may be `null`).

When version 2 comes back it waits for him: both versions with only the marked places lit, *Fixed* or *Not yet* for each mark, an optional comment, and *Send back and close*. A new word equal to his answer starts as *Fixed*. After *Send back* he can also close a task without a version 2.

**Drill library (PD3-55).** `render.py` reads `pd3-data/drill-library.json` from the PD3 project, checks it (`src/scripts/check_drills.py`; a broken question stops the build and is named) and writes one `assets/drills-<type>.<hash>.js` per mistake type. The teacher's page loads a type's file only when the type is opened (`window.PD3Drills`). Only the library goes into these public files: never homework, marks, names or the teacher's own questions. Test of the check: `python3 src/scripts/test_check_drills.py`.

**Giving drills (PD3-56).** *Give drills* under the next lesson opens the library by mistake type: tick questions, edit one (saved as his own copy), write his own, then *Give N drills*. One picked set per lesson; he can change it or take it back until the learner has answered one question. Nothing about drills shows while the server does not answer `get` with `drills: true`. Ticks not yet given are kept in this browser tab only.

**Drills from his marks (PD3-58, teacher side).** With drills on, *Send back to student* opens one more step: a set made from his typed marks, grouped by type. It holds the learner's own sentence, shown with the answer in place and tagged *Check this sentence* when an article stands beside the gap (only when the teacher has written the answer) and one library question per type; he unticks, edits or adds, then sends back with or without drills. The set belongs to the writing task and stays locked until version 2 is sent or the task is closed.


**Lektier: new words (PD3-51).** Under the text of a writing task the learner keeps a list of new words for that homework. A word gets a tick when the text uses it or a common ending of it (`PD3Lektier.usedWord`; never a part of another word). *Kopiér til Egne ord* gives the list as `word = meaning` lines for the `egne-ord` batch in chat, with the words already in Ord & Fraser listed apart; the Ord data file is loaded only when that panel opens. Needs the `pd3-lektier` function with `words.save`.

**Lektier: Mine fejl (PD3-61).** The learner (`#stats`, Danish or English) and the teacher (same view, English) see the mistakes of the texts that were sent back: the words marked in more than one text, each mistake type per 100 words with the plain count, and how many the self-check caught. It is worked out in the page from the lessons (`src/templates/lektier-stats.js`, built as `assets/lektier-stats.<hash>.js`); nothing new is saved. The teacher's before-lesson brief also names what was written again. A right form shows only where the teacher gave it as the answer. The self-check numbers reach the learner only with the `pd3-lektier` function of PD3-61. `src/fixtures/lektier-stats.sample.json` holds invented texts for hand counting.

**Lektier: Øv mine fejl (PD3-49).** Every sentence with mistakes the teacher marked in a sent-back text becomes a card: tap the wrong words; a first miss gives the type, a second shows the place. A right form shows only where the teacher gave it. Cards met without a miss come back after 1, 3, 7, 16 and 35 days, missed ones the next day; a card can be hidden. Ways in: *Mine fejl* (the due cards, or one repeated word) and under the two versions (the places not fixed). The cards are worked out by `lektier.js` (`mistakeCards`); only where each card stands is saved, on the Lektier server. Needs the `pd3-lektier` function with `card.save`.

## Layout

| Path | What |
|---|---|
| `*.html` | Generated site (served by GitHub Pages) |
| `ord/` | `data.<hash>.js` – the data of `ord-fraser.html`, and `more.<hash>.js` – the *Forklar mere* texts, loaded on the first opening (`build_ord.py`) |
| `audio/ord/` | Voice files of the Ord & Fraser words, phrases, oral-topic words and sentences, reading words; `manifest.json`, `usage.json` (`build_tts.py`) |
| `data/` | `words.json`, `groups.json` – the generated vocabulary |
| `src/lexicon/` | Hand-written entries (senses, examples, word order), Tier 2/3 selection and groups; `forklar/*.json` – the Forklar mere content of Ord & Fraser |
| `sync/` | The pd3-sync Lambda (merge rules, handler, mock server, deploy README, unit test) |
| `src/vendor/` | `qrcode.js` (qrcode-generator, MIT) |
| `src/templates/` | Page templates, CSS, JS, UI strings (`i18n.js`) |
| `src/scripts/` | Extraction, segmentation, build, render and validation |
| `reports/` | Scope, candidate list, frequency report, unverified entries |

## Rebuild

The exam PDFs and intermediate exam text are not in this repo. Point `PD3_EXAMS` at the folder
with the PD3 PDFs (defaults to `../PD3 samples collection (2004-2024)`):

```bash
python3 src/scripts/01_extract.py   # PDFs → raw text (needs pdfminer.six)
python3 src/scripts/02_segment.py   # raw text → exam parts (needs pdfplumber)
python3 src/scripts/build.py        # lexicon + exams → data/*.json, reports/
python3 src/scripts/validate.py     # check the data
python3 src/scripts/render.py       # data + templates → *.html
```

After editing only templates or UI strings, `render.py` alone is enough.

Tier 2/3 working files and dictionary data (cached outside the repo, under `$PD3_EXAMS/work/`):

```bash
python3 src/scripts/candidates.py    # all candidates → reports/candidates_t23.md
python3 src/scripts/t23_facts.py     # DDO facts + exam contexts for the selection
python3 src/scripts/t23_lexicon.py   # fill class/forms/ddo lines in the Tier 2/3 lexicon files
python3 src/scripts/ddo_entries.py   # word class, en/et, bøjning (+ DDO senses for the private build)
python3 src/scripts/wiktionary.py    # English headword glosses from Wiktionary (CC BY-SA 4.0)
python3 src/scripts/render.py --private   # private/ – same pages plus DDO's definitions verbatim
python3 src/scripts/coach_info.py    # word class, en/et, bøjning, construction, Brug for Guidet læring's deck
                                     #   → $PD3_EXAMS/pd3-data/wordinfo.json (then `pd3.py page` there)
```

`private/` is git-ignored: Den Danske Ordbog's wording is copyrighted, so the study sheet and
flashcards only use it in the local copy; their public pages link to DDO, ordbogen.com and
Wiktionary for every word. Exception: `assisted-learning.html` is published with DDO definitions
and citations included.
