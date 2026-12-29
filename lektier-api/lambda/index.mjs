// pd3-lektier endpoint: the homework loop behind lektier.html (elev) and lektier-laerer.html (laerer).
// One POST per request, the body is text/plain JSON {code, as, op, ...args}; the sync code is never in the URL and is never logged.
// Each sync code has its own homework, stored under the code's SHA-256 (never under the code itself). `as` picks what the answer shows; it is not checked (see the README).
// Separate files per lesson, so the two sides never write the same one:
//   lektier/<code hash>/<id>/homework.json (laerer)   work.json (elev)   marks.json (laerer)   checks.json (Tjek selv, private)
//   drills.json (laerer): the lesson's sets of drills; lektier/<code hash>/.drills/questions.json: the teacher's own questions
// Tjek selv (PD3-43, check.mjs) costs money, so only the one code set up for it may use it; a day counter lies in <code hash>/.check/.
// Every write is conditional (ETag). CORS is set on the function URL, so no CORS headers here.
// The AWS SDK is loaded on first use, so this file imports in plain Node (tests and the mock use a memory storage).
import { createHash, randomBytes } from "node:crypto";
import { awsChecker, locate, countByType, countChanged, DAY_LIMIT, MIN_CHECK_WORDS, MAX_CHECK_WORDS, MAX_CHECK_CHARS,
  SIG_DAY_LIMIT, MAX_SIG_CHARS } from "./check.mjs";

const MAX_BODY = 200000;
const MAX_HISTORY = 20;                  // sent versions kept per text
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{16}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const KINDS = ["read", "watch", "words", "write", "prepare", "other"];
const PREFIX = "lektier/";
const MIN_WORDS = 20;
const TRIES = 4;
const FORMS = ["gap", "pick", "order", "fix"];
const SOURCES = ["exam", "draft", "yours", "student"];
const PICKED = "lesson";               // the key of the set picked from the library; the other keys are task ids (from the marks)
const MAX_SET = 100;
const MAX_QUESTIONS = 500;             // his own, per code
const MAX_OWN = 60;                    // the learner's new words per homework (PD3-51)
const MAX_CARDS = 500;       // per lesson
const MAX_LESSONS = 200;              // per code: anyone can make a code

export const hashCode = code => createHash("sha256").update(code).digest("hex");

class Fail extends Error {
  constructor(status, error, extra) { super(error); this.status = status; this.body = { error, ...extra }; }
}
const bad = () => new Fail(400, "bad");

function reply(status, body) {
  return { statusCode: status, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(body) };
}

// Storage on S3: list(prefix) -> keys; get(key) -> {text, etag} | null; put(key, text, {ifMatch} | {ifNoneMatch: "*"}),
// a failed condition throws status 412.
export function s3Storage(bucket) {
  let sdk = null, client = null;
  async function load() {
    if (!sdk) {
      sdk = await import("@aws-sdk/client-s3");
      client = new sdk.S3Client({});
    }
  }
  return {
    async list(prefix) {
      await load();
      const keys = [];
      let token;
      do {
        const res = await client.send(new sdk.ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
        for (const o of res.Contents || []) keys.push(o.Key);
        token = res.IsTruncated ? res.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
    async get(key) {
      await load();
      try {
        const res = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }));
        return { text: await res.Body.transformToString(), etag: res.ETag };
      } catch (e) {
        if (e.name === "NoSuchKey") return null;
        throw e;
      }
    },
    async put(key, text, cond) {
      await load();
      try {
        await client.send(new sdk.PutObjectCommand({
          Bucket: bucket, Key: key, ContentType: "application/json", Body: text,
          ...(cond.ifMatch ? { IfMatch: cond.ifMatch } : { IfNoneMatch: "*" }),
        }));
      } catch (e) {
        const status = e.$metadata?.httpStatusCode;
        if (status === 412 || status === 409) throw Object.assign(new Error("Precondition failed"), { status: 412 });
        throw e;
      }
    },
  };
}

// ── input checks ────────────────────────────────────────────────────────────────────────
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
function str(v, max) { if (typeof v !== "string" || v.length > max) throw bad(); return v; }
function id(v) { if (typeof v !== "string" || !ID_RE.test(v) || v in Object.prototype) throw bad(); return v; }
function int(v, min, max) { if (!Number.isInteger(v) || v < min || v > max) throw bad(); return v; }
function bool(v) { if (typeof v !== "boolean") throw bad(); return v; }
export const countWords = s => s.split(/\s+/).filter(Boolean).length;

function cleanLesson(l, old) {
  if (!isObj(l) || !Array.isArray(l.tasks) || l.tasks.length > 80 || l.tasks.filter(t => !t?.removed).length > 40) throw bad();
  if (typeof l.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(l.date) || Number.isNaN(Date.parse(l.date)) || new Date(l.date).toISOString().slice(0, 10) !== l.date) throw bad();
  const docUrl = str(l.docUrl ?? "", 1000);
  if (docUrl && !/^https?:\/\//i.test(docUrl)) throw bad();          // it becomes a link on the learner's page
  const seen = new Set();
  const tasks = l.tasks.map(t => {
    if (!isObj(t) || !KINDS.includes(t.kind)) throw bad();
    const tid = id(t.id);
    if (seen.has(tid) || tid === PICKED) throw bad();
    seen.add(tid);
    const goal = t.goal === null || t.goal === undefined ? null : int(t.goal, 1, 100000);
    return { id: tid, kind: t.kind, text: str(t.text, 1000), goal, removed: t.removed === true };
  });
  for (const t of old?.tasks || []) if (!seen.has(t.id)) tasks.push({ ...t, removed: true });   // work and marks keep their task
  if (tasks.length > 80) throw bad();
  return { date: l.date, topic: str(l.topic ?? "", 200), docUrl, tasks };
}

function cleanItems(items, text) {
  if (!Array.isArray(items) || items.length > 200) throw bad();
  const seen = new Set();
  return items.map(m => {
    if (!isObj(m) || (m.mode !== "type" && m.mode !== "answer")) throw bad();
    const mid = id(m.id);
    if (seen.has(mid)) throw bad();
    seen.add(mid);
    const start = int(m.start, 0, text.length), end = int(m.end, 0, text.length);
    if (end <= start || m.quote !== text.slice(start, end)) throw bad();   // marks made on another version of the text are refused
    // a note is a comment on a run of words (a sentence): it may have no type, and may hold marked words
    const note = m.note === true, type = note && (m.type === null || m.type === undefined) ? null : int(m.type, 1, 9);
    if (type === null && m.mode !== "type") throw bad();
    // "Good" is praise, not a mistake: it is a comment without a type, and needs no words of its own
    const good = m.good === true;
    if (good && !(note && type === null)) throw bad();
    return { id: mid, start, end, quote: str(m.quote, note ? 5000 : 1000), type, mode: m.mode,
      answer: type === null ? "" : str(m.answer ?? "", 1000), comment: str(m.comment ?? "", 2000), ...(note ? { note } : {}), ...(good ? { good } : {}) };
  });
}

/** a drill question in the library's shape; anything else is dropped */
function cleanQuestion(q) {
  if (!isObj(q) || !FORMS.includes(q.form) || !SOURCES.includes(q.src)) throw bad();
  const some = (v, max) => { if (!str(v, max).trim()) throw bad(); return v; };
  const list = (v, min, max, len) => { if (!Array.isArray(v) || v.length < min || v.length > max) throw bad(); return v.map(x => some(x, len)); };
  const out = { id: id(q.id), type: int(q.type, 1, 9), form: q.form, src: q.src, a: some(q.a, 600) };
  if (q.form === "order") {
    out.tiles = list(q.tiles, 2, 12, 100);
    out.pre = str(q.pre ?? "", 600);
    out.post = str(q.post ?? "", 600);
    if (!buildable(out)) throw bad();                    // a question nobody can get right
  } else {
    out.q = some(q.q, 600);
    if (q.form !== "fix" && !out.q.includes("___")) throw bad();
    if (q.form === "pick") {
      out.opts = list(q.opts, 2, 6, 100);
      if (!out.opts.includes(out.a)) throw bad();
    }
  }
  if (q.alt !== undefined) out.alt = list(q.alt, 0, 5, 600);
  for (const k of ["sub", "note", "ref"]) if (q[k] !== undefined) out[k] = str(q[k], 200);
  for (const k of ["base", "markId"]) if (q[k] !== undefined) out[k] = id(q[k]);
  return out;
}

const plain = s => s.normalize("NFC").trim().replace(/\s+/g, " ").replace(/\s*\.$/, "").toLocaleLowerCase("da");
const sentence = parts => parts.filter(Boolean).join(" ").replace(/\s+([.,;:!?])/g, "$1");     // as in lektier-client.js
/** can the tiles, in some order, make the answer? Dead ends are remembered: tiles that read alike would else take minutes */
function buildable(q) {
  const target = plain(q.a), dead = new Set();
  const from = (used, left) => {
    const so = plain(sentence(used));
    if (!left.length) return plain(sentence([...used, q.post])) === target;
    if (!target.startsWith(so)) return false;
    const state = JSON.stringify([so, [...left].sort()]);
    if (dead.has(state)) return false;
    const found = [...new Set(left)].some(t => from([...used, t], left.toSpliced(left.indexOf(t), 1)));
    if (!found) dead.add(state);
    return found;
  };
  return from([q.pre], q.tiles);
}

/** the learner's new words: [{da, en}], one word once */
function cleanWords(words) {
  if (!Array.isArray(words) || words.length > MAX_OWN) throw bad();
  const seen = new Set();
  return words.map(w => {
    if (!isObj(w)) throw bad();
    const da = str(w.da, 80).trim(), en = str(w.en ?? "", 200).trim(), k = plain(da);
    if (!da || seen.has(k)) throw bad();
    seen.add(k);
    return { da, en };
  });
}

function cleanSet(items) {
  if (!Array.isArray(items) || !items.length || items.length > MAX_SET) throw bad();
  const out = items.map(cleanQuestion);
  if (new Set(out.map(q => q.id)).size !== out.length) throw bad();
  return out;
}

// ── records ─────────────────────────────────────────────────────────────────────────────
const emptyWork = () => ({ ticks: {}, texts: {} });
// Every give gets a rev never used before in that lesson (drills.seq), and an answer is stamped with it. So an answer that
// crossed a take back or a change (two files, no common lock) is left over and counts for nothing.
/** the answers to the set as it is now */
function progressOf(rec, key) {
  const rev = rec.drills.sets[key]?.rev;
  return Object.fromEntries(Object.entries(rec.work.drills?.[key] || {}).filter(([, p]) => p.rev === rev));
}
const started = (rec, key) => Object.keys(progressOf(rec, key)).length > 0;
/** a set from the marks stays shut until the learner has sent version 2, or the task is closed without one */
const isLocked = (rec, key) => key !== PICKED && !rec.work.texts[key]?.v2?.sentAt && !rec.marks[key]?.v2?.closedAt && !started(rec, key);

/** the sets as one side may see them: the learner gets no question of a shut set, and no marks set before the marks */
function setsView(rec, as) {
  const out = {};
  for (const [key, s] of Object.entries(rec.drills?.sets || {})) {
    if (key !== PICKED) {
      if (!rec.homework.tasks.some(t => t.id === key && !t.removed)) continue;
      if (as !== "laerer" && !rec.marks[key]?.sentBackAt) continue;
    }
    const locked = isLocked(rec, key);
    out[key] = { rev: s.rev, givenAt: s.givenAt, locked, count: s.items.length, items: locked && as !== "laerer" ? [] : s.items };
  }
  return out;
}
const emptyMarks = () => ({ rev: 0, openedAt: null, sentBackAt: null, overall: "", items: [], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } });

/** A learner may take a text back at any time, and only writes work.json. So what the teacher had on it is fitted here:
 *  his review of a version 2 that was taken back since counts for nothing, and unsent marks on version 1 follow their
 *  words into the new text (a mark whose words are gone is dropped; it lies in the history). */
function fit(rec) {
  for (const [tid, m] of Object.entries(rec.marks)) {
    const t = rec.work.texts[tid];
    if ((t?.v2?.takes || 0) > (m.v2.takes || 0)) m.v2 = emptyMarks().v2;
    if (!m.sentBackAt && t?.v1?.sentAt && t.v1.takes) m.items = m.items.flatMap(x => follow(x, t.v1.text));
  }
  return rec;
}
function follow(x, text) {
  let best = -1;
  for (let i = text.indexOf(x.quote); i >= 0; i = text.indexOf(x.quote, i + 1))
    if (best < 0 || Math.abs(i - x.start) < Math.abs(best - x.start)) best = i;
  return best < 0 ? [] : [{ ...x, start: best, end: best + x.quote.length }];
}
/** what a new draft keeps of the record before it */
const past = x => (x?.history ? { history: x.history, takes: x.takes } : {});
/** the text is the learner's again; what was sent (and what the teacher had on it, never shown) is kept */
function takenBack(x, review, at) {
  const entry = { text: x.text, words: x.words, sentAt: x.sentAt, takenBackAt: at, review };
  return { ...x, sentAt: null, takes: (x.takes || 0) + 1, history: [...(x.history || []), entry].slice(-MAX_HISTORY) };
}

/** the Lesson as one side may see it */
export function view(rec, as) {
  const work = { ticks: rec.work.ticks, texts: {}, drills: {}, ...(rec.work.words ? { words: rec.work.words } : {}),
    ...(rec.work.cards && as === "elev" ? { cards: rec.work.cards } : {}) };
  for (const key of Object.keys(rec.drills?.sets || {})) if (started(rec, key)) work.drills[key] = progressOf(rec, key);
  for (const [tid, t] of Object.entries(rec.work.texts)) {
    const show = x => {
      if (!x || !(as === "elev" || x.sentAt)) return null;
      return x.history ? { ...x, history: x.history.map(({ review, ...h }) => h) } : x;
    };
    work.texts[tid] = { v1: show(t.v1), v2: show(t.v2) };
  }
  const marks = {};
  for (const [tid, m] of Object.entries(rec.marks)) {
    if (as === "laerer") marks[tid] = m;
    else if (m.sentBackAt) {
      const items = m.items.map(x => (x.mode === "answer" ? x : { ...x, answer: "" }));
      marks[tid] = { ...m, items, v2: m.v2.closedAt ? m.v2 : { ...m.v2, decisions: {}, comment: "" } };
    }
  }
  const drills = setsView(rec, as);
  const checks = {};        // only how often, how many and how many changed; only for a text he has received
  for (const [tid, list] of Object.entries(rec.checks?.tasks || {})) {
    const v1 = rec.work.texts[tid]?.v1;
    if (v1?.sentAt && list.length) checks[tid] = { used: list.length, total: list[0].places.length, changed: countChanged(list[0].text, v1.text, list[0].places) };
  }
  return { ...rec.homework, work, marks, drills, ...(Object.keys(checks).length ? { checks } : {}) };   // both sides: how many, never where
}

const copenhagenDay = iso => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date(iso));

/** checker: {ready() -> is it set up, ask(text) -> {marks}}; without one there is no Tjek selv. Every sync code may use it */
export function createHandler(storage, { now = () => new Date().toISOString(), checker = null } = {}) {
  /** everything one request may touch lies under its own code's prefix */
  function space(prefix) {
  const key = (lid, part) => `${prefix}${lid}/${part}.json`;
  const lessonIds = async () => (await storage.list(prefix)).filter(k => k.endsWith("/homework.json")).map(k => k.slice(prefix.length).split("/")[0]);

  async function read(k) {
    const f = await storage.get(k);
    return f ? { data: JSON.parse(f.text), etag: f.etag } : null;    // a broken file is a 500, never overwritten by accident
  }

  async function load(lid) {
    const [h, w, m, c, d] = await Promise.all(["homework", "work", "marks", "checks", "drills"].map(p => read(key(lid, p))));
    if (!h) return null;
    return { rec: fit({ homework: h.data, work: w?.data || emptyWork(), marks: m?.data || {}, checks: c?.data || { tasks: {} }, drills: d?.data || { sets: {} } }),
      etags: { homework: h.etag, work: w?.etag, marks: m?.etag, checks: c?.etag, drills: d?.etag } };
  }

  /** read the lesson, let fn change one of its files, write it if nobody else did in between, else try again */
  async function change(lid, part, fn) {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const got = await load(lid);
      if (!got) throw bad();
      if (fn(got.rec) === false) return got.rec;                     // nothing to write
      try {
        await storage.put(key(lid, part), JSON.stringify(got.rec[part]), got.etags[part] ? { ifMatch: got.etags[part] } : { ifNoneMatch: "*" });
        return got.rec;
      } catch (e) {
        if (e.status !== 412) throw e;
      }
    }
    throw new Fail(500, "busy");
  }

  function task(rec, tid) {
    const t = rec.homework.tasks.find(x => x.id === tid && !x.removed);
    if (!t) throw bad();
    return t;
  }
  const textsOf = (rec, tid) => rec.work.texts[tid] || (rec.work.texts[tid] = { v1: null, v2: null });
  const marksOf = (rec, tid) => rec.marks[tid] || emptyMarks();
  const version = v => { if (v !== 1 && v !== 2) throw bad(); return "v" + v; };
  const conflict = (rec, as) => new Fail(409, "conflict", { current: view(rec, as) });
  const tooLate = () => new Fail(409, "too-late");
  const gone = (rec, as) => new Fail(409, "gone", { current: view(rec, as) });
  const setKey = v => (v === PICKED ? v : id(v));
  const setOf = (rec, key) => (Object.hasOwn(rec.drills.sets, key) ? rec.drills.sets[key] : null);

  const elev = {
    tick(a) {
      const tid = id(a.taskId), done = bool(a.done);
      return ["work", rec => { task(rec, tid); rec.work.ticks[tid] = done; }];
    },
    draft(a) {
      const tid = id(a.taskId), v = version(a.version), text = str(a.text, 20000), rev = int(a.rev, 0, 1e9);
      return ["work", (rec, as) => {
        task(rec, tid);
        const m = marksOf(rec, tid), t = textsOf(rec, tid), old = t[v];
        if (old?.sentAt) throw tooLate();
        if (v === "v2" && m.v2.closedAt) throw tooLate();
        if (v === "v2" && !m.sentBackAt) throw new Fail(400, "not-sent");
        if (rev !== (old?.rev || 0)) throw conflict(rec, as);
        t[v] = { rev: rev + 1, text, words: countWords(text), updatedAt: now(), sentAt: null, ...past(old) };
      }];
    },
    send(a) {
      const tid = id(a.taskId), v = version(a.version), rev = int(a.rev, 0, 1e9);
      return ["work", (rec, as) => {
        task(rec, tid);
        const t = textsOf(rec, tid), old = t[v];
        if (old?.sentAt) return false;
        if (v === "v2" && marksOf(rec, tid).v2.closedAt) throw tooLate();
        if (rev !== (old?.rev || 0)) throw conflict(rec, as);
        if (!old || (v === "v1" && old.words < MIN_WORDS) || !old.words) throw new Fail(400, "too-short");
        t[v] = { ...old, sentAt: now() };
      }];
    },
    "drill.answer"(a) {
      const key = setKey(a.set), rev = int(a.rev, 0, 1e9), qid = id(a.qid), right = bool(a.right);
      return ["work", (rec, as) => {
        const s = setOf(rec, key);
        if (!s || !Object.hasOwn(setsView(rec, as), key) || isLocked(rec, key) || s.rev !== rev || !s.items.some(q => q.id === qid)) throw gone(rec, as);
        const done = ((rec.work.drills ||= {})[key] ||= {});
        const was = Object.hasOwn(done, qid) && done[qid].rev === rev ? done[qid] : null;
        done[qid] = { rev, first: was ? was.first : right, right: right || !!was?.right, at: now() };
      }];
    },
    // PD3-49: where one card of the learner's own mistakes stands; `at` is the device's time, an older one is dropped
    "card.save"(a) {
      const tid = id(a.taskId), off = int(a.offset, 0, 100000), box = int(a.box, 0, 5), hidden = bool(a.hidden);
      const due = str(a.due, 10);
      let at = str(a.at, 30);
      if (!/^\d{4}-\d\d-\d\d$/.test(due) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(at)) throw bad();
      if (Date.parse(at) > Date.parse(now()) + 5 * 60000) at = new Date(now()).toISOString();      // a clock set ahead must not freeze a card
      return ["work", rec => {
        task(rec, tid);
        if (!rec.marks[tid]?.sentBackAt) throw bad();
        const cards = (rec.work.cards ||= {}), k = `${tid}:${off}`;
        if (Object.hasOwn(cards, k) && cards[k].at >= at) return false;
        if (!Object.hasOwn(cards, k) && Object.keys(cards).length >= MAX_CARDS) throw bad();
        cards[k] = { box, due, hidden, at };
      }];
    },
    "words.save"(a) {
      const rev = int(a.rev, 0, 1e9), items = cleanWords(a.words);
      return ["work", (rec, as) => {
        if (rev !== (rec.work.words?.rev || 0)) throw conflict(rec, as);
        rec.work.words = { rev: rev + 1, items };
      }];
    },
    takeback(a) {
      const tid = id(a.taskId);
      return ["work", rec => {
        task(rec, tid);
        const m = marksOf(rec, tid), t = textsOf(rec, tid);
        if (t.v2?.sentAt) {
          const { decisions, comment, closedAt } = m.v2;
          t.v2 = takenBack(t.v2, { decisions, comment, closedAt }, now());
        } else if (t.v1?.sentAt) {
          if (m.sentBackAt) throw tooLate();                 // marked: the edit is version 2, the marks stay on version 1
          t.v1 = takenBack(t.v1, { items: m.items, overall: m.overall }, now());
        } else return false;
      }];
    },
  };

  // every laerer text op works on a sent v1
  function marking(a, fn) {
    const tid = id(a.taskId);
    return ["marks", (rec, as) => {
      task(rec, tid);
      const v1 = rec.work.texts[tid]?.v1;
      if (!v1?.sentAt) throw new Fail(400, "not-sent");
      const m = marksOf(rec, tid);
      if (fn(m, rec, as, tid, v1) === false) return false;
      rec.marks[tid] = m;
    }];
  }
  function checkSendable(m) {
    if (m.items.some(x => x.mode === "answer" && !x.answer.trim())) throw new Fail(400, "no-answer");
    if (m.items.some(x => x.type === null && !x.good && !x.comment.trim())) throw new Fail(400, "no-comment");
    if (!m.items.length && !m.overall.trim()) throw new Fail(400, "empty");
  }
  const checkRev = (m, rev, rec, as) => { if (rev !== m.rev) throw conflict(rec, as); };

  // a set is his to change until the first answer
  function setChange(a, fn) {
    const key = setKey(a.set), rev = int(a.rev, 0, 1e9);
    return ["drills", (rec, as) => {
      if (started(rec, key)) throw tooLate();
      return fn(key, rev, setOf(rec, key), rec, as);
    }];
  }

  const laerer = {
    "drills.give"(a) {
      const items = cleanSet(a.questions);
      return setChange(a, (key, rev, old, rec, as) => {
        if (key !== PICKED) {
          task(rec, key);
          if (!rec.work.texts[key]?.v1?.sentAt) throw new Fail(400, "not-sent");
        }
        if (rev !== (old?.rev || 0)) throw conflict(rec, as);
        rec.drills.seq = (rec.drills.seq || 0) + 1;
        rec.drills.sets[key] = { rev: rec.drills.seq, givenAt: now(), items };
      });
    },
    "drills.takeback"(a) {
      return setChange(a, (key, rev, old, rec, as) => {
        if (!old) return false;
        if (rev !== old.rev) throw conflict(rec, as);
        delete rec.drills.sets[key];
      });
    },
    open(a) {
      return marking(a, (m, rec, as, tid) => {
        const v2Sent = !!rec.work.texts[tid].v2?.sentAt;
        if (m.openedAt && (!v2Sent || m.v2.openedAt)) return false;
        m.openedAt ||= now();
        if (v2Sent) Object.assign(m.v2, { openedAt: m.v2.openedAt || now(), takes: rec.work.texts[tid].v2.takes });
      });
    },
    "marks.save"(a) {
      const rev = int(a.rev, 0, 1e9), overall = str(a.overall ?? "", 5000);
      return marking(a, (m, rec, as, tid, v1) => {
        if (m.v2.closedAt) throw tooLate();
        checkRev(m, rev, rec, as);
        m.items = cleanItems(a.items, v1.text);
        m.overall = overall;
        if (m.sentBackAt) checkSendable(m);             // the learner sees this at once
        m.v2.decisions = Object.fromEntries(Object.entries(m.v2.decisions).filter(([mid]) => m.items.some(x => x.id === mid)));
        m.openedAt ||= now();
        m.rev++;
      });
    },
    "marks.sendback"(a) {
      const rev = int(a.rev, 0, 1e9);
      return marking(a, (m, rec, as) => {
        if (m.sentBackAt) return false;
        checkRev(m, rev, rec, as);
        checkSendable(m);
        m.openedAt ||= now();
        m.sentBackAt = now();
        m.rev++;
      });
    },
    // the lesson list's archive: nothing is deleted, and `rev` stays, so an open homework form can still be saved
    "lesson.archive"(a) {
      const on = bool(a.archived);
      return ["homework", rec => {
        if (!!rec.homework.archived === on) return false;
        if (on) rec.homework.archived = true; else delete rec.homework.archived;
      }];
    },
    "v2.save"(a) {
      const rev = int(a.rev, 0, 1e9), comment = str(a.comment ?? "", 5000), close = bool(a.close);
      if (!isObj(a.decisions)) throw bad();
      const seen = a.v2SentAt === null ? null : str(a.v2SentAt, 40);     // the version 2 he was looking at; null: none had come
      return marking(a, (m, rec, as, tid) => {
        if (!m.sentBackAt) throw new Fail(400, "not-sent");
        if (m.v2.closedAt) throw tooLate();
        checkRev(m, rev, rec, as);
        if ((rec.work.texts[tid].v2?.sentAt || null) !== seen) throw conflict(rec, as);   // never save his decisions on another text
        const decisions = {};
        for (const [mid, d] of Object.entries(a.decisions)) {
          if (!m.items.some(x => x.id === mid) || (d !== "fixed" && d !== "notyet")) throw bad();
          decisions[mid] = d;
        }
        if (close && rec.work.texts[tid].v2?.sentAt && m.items.some(x => x.type !== null && !Object.hasOwn(decisions, x.id))) throw new Fail(400, "open-marks");
        if (rec.work.texts[tid].v2?.sentAt) m.v2.openedAt ||= now();
        m.v2 = { ...m.v2, decisions, comment, closedAt: close ? now() : null, takes: rec.work.texts[tid].v2?.takes };
        m.rev++;
      });
    },
  };

  async function lessonSave(a, as) {
    const l = a.lesson;
    if (!isObj(l)) throw bad();
    const rev = int(l.rev, 0, 1e9);
    const lid = l.id === undefined || l.id === null || l.id === "" ? (rev === 0 ? "l" + randomBytes(8).toString("hex") : null) : l.id;
    id(lid);
    const got = await load(lid);
    if ((got?.rec.homework.rev || 0) !== rev) {
      if (!got) throw bad();
      throw conflict(got.rec, as);
    }
    if (!got && (await lessonIds()).length >= MAX_LESSONS) throw new Fail(400, "full");
    // "done" (the archive) is set by lesson.archive alone: a save keeps it, whatever the page sends
    const homework = { id: lid, rev: rev + 1, ...cleanLesson(l, got?.rec.homework), ...(got?.rec.homework.archived ? { archived: true } : {}) };
    try {
      await storage.put(key(lid, "homework"), JSON.stringify(homework), got ? { ifMatch: got.etags.homework } : { ifNoneMatch: "*" });
    } catch (e) {
      if (e.status !== 412) throw e;
      throw conflict((await load(lid)).rec, as);
    }
    return { ...(got?.rec || { work: emptyWork(), marks: {}, drills: { sets: {} } }), homework };
  }

  async function getAll(as) {
    const lessons = (await Promise.all((await lessonIds()).map(load))).filter(Boolean).map(g => view(g.rec, as));
    lessons.sort((x, y) => (x.date + x.id < y.date + y.id ? -1 : 1));
    return { v: 1, lessons };
  }

  // ── his own questions ──
  const bankKey = `${prefix}.drills/questions.json`;    // "." is in no lesson id
  const questions = async () => (await read(bankKey))?.data.items || [];
  async function changeQuestions(fn) {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const got = await read(bankKey), items = got?.data.items || [], next = fn(items);
      if (next === items) return items;
      try {
        await storage.put(bankKey, JSON.stringify({ items: next }), got ? { ifMatch: got.etag } : { ifNoneMatch: "*" });
        return next;
      } catch (e) {
        if (e.status !== 412) throw e;
      }
    }
    throw new Fail(500, "busy");
  }
  function questionOp(op, a) {
    if (op === "questions.delete") {
      const qid = id(a.questionId);
      return changeQuestions(items => (items.some(q => q.id === qid) ? items.filter(q => q.id !== qid) : items));
    }
    const q = cleanQuestion(a.question);
    if (q.src !== "yours") throw bad();
    return changeQuestions(items => {
      if (items.some(x => x.id === q.id)) return items.map(x => (x.id === q.id ? q : x));
      if (items.length >= MAX_QUESTIONS) throw new Fail(400, "full");
      return [...items, q];
    });
  }

  // ── Tjek selv ──
  const dayKey = () => `${prefix}.check/${copenhagenDay(now())}.json`;    // "." is in no lesson id
  const usedToday = async (k = dayKey()) => (await read(k))?.data.n || 0;

  /** add by (+1 before a check, -1 to give it back); false when the day is full */
  async function count(by, k = dayKey(), limit = DAY_LIMIT) {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const got = await read(k), n = (got?.data.n || 0) + by;
      if (n > limit) return false;
      try {
        await storage.put(k, JSON.stringify({ n: Math.max(0, n) }), got ? { ifMatch: got.etag } : { ifNoneMatch: "*" });
        return Math.max(0, limit - n);
      } catch (e) {
        if (e.status !== 412) throw e;
      }
    }
    throw new Fail(500, "busy");
  }

  async function checkRun(a) {
    const lid = id(a.lessonId), tid = id(a.taskId), rev = int(a.rev, 0, 1e9);
    const got = await load(lid);
    if (!got) throw bad();
    task(got.rec, tid);
    const v1 = got.rec.work.texts[tid]?.v1;
    if (v1?.sentAt) throw tooLate();
    if (rev !== (v1?.rev || 0)) throw conflict(got.rec, "elev");
    const text = v1?.text || "";
    if (countWords(text) < MIN_CHECK_WORDS) throw new Fail(400, "too-short");
    if (countWords(text) > MAX_CHECK_WORDS || text.length > MAX_CHECK_CHARS) throw new Fail(400, "too-long", { max: MAX_CHECK_WORDS });

    const day = dayKey();                            // the same day for taking and giving back
    let left = await count(1, day);                  // taken before the call, so parallel taps cannot pass the limit
    if (left === false) throw new Fail(429, "day-limit", { left: 0 });
    let answer;
    try { answer = await checker.ask(text); }
    catch (e) {
      console.error("pd3-lektier check failed", e?.kind || "", e?.reason || e?.name || "");   // never the text
      if (e?.refund) left = await count(-1, day);
      if (e?.kind === "month-cap") throw new Fail(429, "month-cap");
      throw new Fail(503, "down", { left });
    }
    const places = locate(text, answer.marks);
    const check = { id: "c" + randomBytes(8).toString("hex"), at: now(), rev, text, places };
    await change(lid, "checks", rec => { (rec.checks.tasks[tid] ||= []).push(check); });
    return { v: 1, check: { id: check.id, rev, total: places.length, counts: countByType(places) }, left };
  }

  // Sig: the learner's translation against Claude; nothing of it is stored, only how many calls the day has had
  async function sigCheck(a) {
    const some = (v, max) => { if (!str(v, max).trim()) throw bad(); return v; };
    const en = some(a.en, MAX_SIG_CHARS), word = some(a.word, 100), answer = some(a.answer, MAX_SIG_CHARS);
    if (!Array.isArray(a.ok) || !a.ok.length || a.ok.length > 20) throw bad();
    const ok = a.ok.map(x => some(x, MAX_SIG_CHARS));
    const k = `${prefix}.sig/${copenhagenDay(now())}.json`;
    let left = await count(1, k, SIG_DAY_LIMIT);
    if (left === false) throw new Fail(429, "day-limit", { left: 0 });
    try { return { v: 1, ...(await checker.judge({ en, word, ok, answer })), left }; }
    catch (e) {
      console.error("pd3-lektier sig failed", e?.kind || "", e?.reason || e?.name || "");   // never the text
      if (e?.refund) left = await count(-1, k, SIG_DAY_LIMIT);
      if (e?.kind === "month-cap") throw new Fail(429, "month-cap");
      throw new Fail(503, "down", { left });
    }
  }

  async function checkPlaces(a) {
    const lid = id(a.lessonId), tid = id(a.taskId), checkId = id(a.checkId), type = int(a.type, 1, 9);
    const got = await load(lid);
    const check = got?.rec.checks.tasks[tid]?.find(c => c.id === checkId);
    if (!check) throw bad();
    return { v: 1, checkId, type, places: check.places.filter(p => p.type === type).map(({ start, end, quote }) => ({ start, end, quote })) };
  }

  return { elev, laerer, change, lessonSave, getAll, usedToday, checkRun, checkPlaces, sigCheck, questions, questionOp };
  }

  return async function handler(event) {
    let op = "";
    try {
      if (event.requestContext?.http?.method !== "POST") return reply(405, { error: "bad" });
      let raw = event.body || "";
      if (event.isBase64Encoded) raw = Buffer.from(raw, "base64").toString("utf8");
      if (Buffer.byteLength(raw) > MAX_BODY) throw new Fail(413, "too-large");
      let a;
      try { a = JSON.parse(raw); } catch (e) { throw bad(); }
      if (!isObj(a)) throw bad();
      const code = String(a.code || "").toUpperCase().replace(/-/g, "");
      if (!CODE_RE.test(code)) throw bad();
      const as = a.as;
      if (as !== "elev" && as !== "laerer") throw bad();
      op = String(a.op);
      const { elev, laerer, change, lessonSave, getAll, usedToday, checkRun, checkPlaces, sigCheck, questions, questionOp } = space(`${PREFIX}${hashCode(code)}/`);
      const mayCheck = async () => !!checker && as === "elev" && (await checker.ready());

      if (op === "get") {
        const all = await getAll(as);
        // the teacher's page says "not used" only where there is a Tjek selv at all
        if (as !== "elev") return reply(200, { ...all, drills: true, questions: await questions(), selfCheck: !!checker && (await checker.ready()) });
        return reply(200, { ...all, drills: true, words: true, cards: true, check: (await mayCheck()) ? { left: Math.max(0, DAY_LIMIT - (await usedToday())), limit: DAY_LIMIT } : null });
      }
      if (op === "sig.check") {
        if (!(await mayCheck())) throw new Fail(403, "no-check");
        return reply(200, await sigCheck(a));
      }
      if (op === "check.run" || op === "check.places") {
        if (!(await mayCheck())) throw new Fail(403, "no-check");
        return reply(200, await (op === "check.run" ? checkRun(a) : checkPlaces(a)));
      }
      if (op === "questions.save" || op === "questions.delete") {
        if (as !== "laerer") throw bad();
        return reply(200, { v: 1, questions: await questionOp(op, a) });
      }
      if (op === "lesson.save") {
        if (as !== "laerer") throw bad();
        return reply(200, { v: 1, lesson: view(await lessonSave(a, as), as) });
      }
      const side = as === "elev" ? elev : laerer;
      if (!Object.hasOwn(side, op)) throw bad();
      const lid = id(a.lessonId);
      const [part, fn] = side[op](a);
      return reply(200, { v: 1, lesson: view(await change(lid, part, rec => fn(rec, as)), as) });
    } catch (e) {
      if (e instanceof Fail) return reply(e.status, e.body);
      console.error("pd3-lektier error", /^[a-z0-9.]{1,20}$/i.test(op) ? op : "", e?.name);   // never the body: it holds the code and the texts
      return reply(500, { error: "server" });
    }
  };
}

export const handler = createHandler(s3Storage(process.env.BUCKET), { checker: awsChecker() });
