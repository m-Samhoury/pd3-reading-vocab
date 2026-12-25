// Merges the stored PD3 progress snapshot with the one a device sent. Pure: no AWS import, no clock.
//
// Wire format: { v: 1, keys: { <localStorage key>: { e: { <entry id>: [stamp, value] }, r: { <prefix>: stamp } } } }.
// Only the keys in KEYS are ever kept; every other key a client sends (mbp.*, pd3.theme, ...) is dropped.
//
// Rules (per entry id, found through KEYS[key].rules: exact id, else the longest prefix ending in ":", else "*"):
//   log   (pd3.oral.v1)       ratings: multiset union per (d, r) pair, sorted by day, last 30; other fields from the newer stamp
//   most  (c:*, w:*)          the side with the larger `seen`; tie: larger stamp; tie: stored
//   lww   (everything else)   larger stamp; tie: a non-null value beats null, then stored
//   keep  (h:*, s:*, d:*)     stored's value, stamp = the larger
//   ord   (pd3-ord i:*)       the item with the later `last` day; same day: larger stamp (a stamp of 0 = just connected: larger `n`)
// Resets (r): per prefix the larger stamp wins; entries under that prefix with stamp <= the reset are dropped on both sides.
// Missing keys or entries mean "no news", never "deleted". Caps keep the N largest ids (h: by number, s:/d: by string).

export const KEYS = {
  "pd3.oral.v1":             { codec: "oral",  rules: { "*": ["log", "ratings"] }, resets: [], caps: {} },
  "pd3-oral-vocab:known:v1": { codec: "known", rules: { "*": ["lww", "bool"] }, resets: [], caps: {} },
  "pd3.oral.en":             { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-oral:lytforst:v1":    { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-oral-vocab:cloze:v1": { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3.oral.samtale.read":   { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-oral:lyt:v1":         { codec: "raw",   rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3.pres.v1":  { codec: "pres",  rules: { "doc": ["lww", "presdoc"], "round": ["lww", "objectOrNull"], "draft": ["lww", "stringOrNull"],
                                             "sec": ["lww", "number"], "m:": ["lww", "mark"], "d:": ["keep", "true"] }, resets: [], caps: { "d:": 60 } },
  "pd3.flash.v1": { codec: "flash", rules: { "c:": ["most", "object"], "settings": ["lww", "object"] }, resets: ["c:"], caps: {} },
  "pd3.test.v1":  { codec: "test",  rules: { "h:": ["keep", "history"], "w:": ["most", "object"] }, resets: ["h:", "w:"], caps: { "h:": 100 } },
  "pd3.idag.v1":  { codec: "idag",  rules: { "written": ["lww", "isoOrNull"], "oral": ["lww", "isoOrNull"], "s:": ["keep", "true"] }, resets: [], caps: { "s:": 100 } },
  // Ord & Fraser (PD3-19): one entry per word
  "pd3-ord:progress:v1": { codec: "ord", rules: { "i:": ["ord", "object"] }, resets: [], caps: {} },
  // Guidet læring (the page is built in the data project): its 14 keys
  "pd3-assisted-learning:progress:v1":     { codec: "gcards", rules: { "c:": ["srs", "object"] }, resets: [], caps: {} },
  "pd3-assisted-learning:groups":          { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-assisted-learning:homeview":        { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-assisted-learning:fcdir":           { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-assisted-learning:fcmode":          { codec: "raw",    rules: { "_": ["lww", "string"] }, resets: [], caps: {} },
  "pd3-assisted-learning:fcbatch:v1":      { codec: "gbatch", rules: { "s:": ["fcb", "object"] }, resets: [], caps: {} },
  "pd3-assisted-learning:mine:v1":         { codec: "gmine",  rules: { "g:": ["lww", "groupOrNull"] }, resets: [], caps: {} },
  "pd3-assisted-learning:mine-presets:v1": { codec: "known",  rules: { "*": ["lww", "bool"] }, resets: [], caps: {} },
  "pd3-assisted-learning:grammar:v2":      { codec: "gtally", rules: { "t:": ["tally", "tally"] }, resets: [], caps: {} },
  "pd3-assisted-learning:logic:v1":        { codec: "gtally", rules: { "t:": ["tally", "tally"] }, resets: [], caps: {} },
  "pd3-assisted-learning:sort:v1":         { codec: "gsort",  rules: { "set": ["lww", "string"], "w:": ["tally", "tally"] }, resets: [], caps: {} },
  "pd3-assisted-learning:mock:v1":         { codec: "gmock",  rules: { "rows:": ["rows", "rows"], "used:": ["union", "strings"] }, resets: [], caps: {} },
  "pd3-assisted-learning:l2b:v1":          { codec: "gl2b",   rules: { "rows:": ["rows", "rows"], "used:": ["union", "strings"], "miss:": ["lww", "bool"], "trap:": ["max", "number"],
                                                                      "set:": ["bydate", "setres"], "last": ["lww", "row"] }, resets: [], caps: {} },
  "pd3-assisted-learning:tr:v1":           { codec: "gtr",    rules: { "t:": ["lww", "string"] }, resets: [], caps: {} },
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const BAD_IDS = new Set(["__proto__", "constructor", "prototype"]);
const LOG_KEEP = 30;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const SHAPES = {
  string: (x) => typeof x === "string",
  bool: (x) => x === true || x === false,
  ratings: (x) => isObj(x) && Array.isArray(x.ratings),
  object: (x) => isObj(x),
  objectOrNull: (x) => x === null || isObj(x),
  stringOrNull: (x) => x === null || typeof x === "string",
  number: (x) => isNum(x),
  mark: (x) => x === "kan" || x === "ikke" || x === null,
  presdoc: (x) => isObj(x) && typeof x.text === "string" && Array.isArray(x.chunks) && x.chunks.every((c) => typeof c === "string"),
  true: (x) => x === true,
  history: (x) => isObj(x) && isNum(x.ts),
  isoOrNull: (x) => x === null || (typeof x === "string" && DAY_RE.test(x)),
  tally: (x) => Array.isArray(x) && x.length === 2 && x.every(isNum),
  rows: (x) => Array.isArray(x) && x.every((r) => Array.isArray(r) && typeof r[0] === "string"),
  row: (x) => Array.isArray(x) && typeof x[0] === "string",
  strings: (x) => Array.isArray(x) && x.every((s) => typeof s === "string"),
  setres: (x) => Array.isArray(x) && typeof x[2] === "string",
  groupOrNull: (x, id) => x === null || (isObj(x) && id === "g:" + x.id && typeof x.name === "string" && Array.isArray(x.ids)),
};

// The [rule, shape] of an entry id in a key: exact id, else the longest prefix ending in ":", else "*"; null = no rule.
export function ruleFor(key, id) {
  if (!has(KEYS, key)) return null;
  const rules = KEYS[key].rules;
  if (has(rules, id)) return rules[id];
  let best = "";
  for (const p of Object.keys(rules)) {
    if (p.endsWith(":") && id.startsWith(p) && p.length > best.length) best = p;
  }
  if (best) return rules[best];
  return has(rules, "*") ? rules["*"] : null;
}

function cleanRatings(value) {
  const ratings = value.ratings.filter((x) => isObj(x) && typeof x.d === "string" && typeof x.r === "string");
  return { ...value, ratings };
}

// An id is "under" a reset prefix when it starts with it.
function resetOf(r, id) {
  let best = -Infinity;
  for (const p of Object.keys(r)) if (id.startsWith(p) && r[p] > best) best = r[p];
  return best;
}

function capOrder(prefix) {
  return prefix === "h:"
    ? (a, b) => Number(a.slice(2)) - Number(b.slice(2)) || (a < b ? -1 : a > b ? 1 : 0)
    : (a, b) => (a < b ? -1 : a > b ? 1 : 0);
}

// Keeps the N largest ids of each capped prefix.
function applyCaps(key, e) {
  const caps = KEYS[key].caps;
  for (const prefix of Object.keys(caps)) {
    const ids = Object.keys(e).filter((id) => id.startsWith(prefix));
    if (ids.length <= caps[prefix]) continue;
    ids.sort(capOrder(prefix));
    for (const id of ids.slice(0, ids.length - caps[prefix])) delete e[id];
  }
}

function sortedObject(o) {
  const out = {};
  for (const k of Object.keys(o).sort()) out[k] = o[k];
  return out;
}

function sanitizeKey(key, rec) {
  const e = {};
  const r = {};
  const src = isObj(rec) ? rec : {};
  if (isObj(src.e)) {
    for (const id of Object.keys(src.e)) {
      if (BAD_IDS.has(id)) continue;
      const rule = ruleFor(key, id);
      if (!rule) continue;
      const ent = src.e[id];
      if (!Array.isArray(ent) || ent.length !== 2 || !isNum(ent[0]) || ent[0] < 0) continue;
      const shape = SHAPES[rule[1]];
      if (!shape(ent[1], id)) continue;
      if (rule[1] === "history" && !(id.slice(2) !== "" && Number(id.slice(2)) === ent[1].ts)) continue;
      e[id] = [ent[0], rule[1] === "ratings" ? cleanRatings(ent[1]) : ent[1]];
    }
  }
  if (isObj(src.r)) {
    for (const p of KEYS[key].resets) if (has(src.r, p) && isNum(src.r[p])) r[p] = src.r[p];
  }
  applyCaps(key, e);
  return { e: sortedObject(e), r: sortedObject(r) };
}

// Anything in, a valid snapshot out: { v: 1, keys }. Garbage, v != 1 and unknown keys become empty or are dropped.
export function sanitize(snapshot) {
  const keys = {};
  if (isObj(snapshot) && snapshot.v === 1 && isObj(snapshot.keys)) {
    for (const key of Object.keys(snapshot.keys).sort()) {
      if (has(KEYS, key) && isObj(snapshot.keys[key])) keys[key] = sanitizeKey(key, snapshot.keys[key]);
    }
  }
  return { v: 1, keys };
}

function mergeRatings(a, b) {
  const pair = (x) => x.d + "\u0000" + x.r;
  const stored = a.ratings;
  const count = new Map();
  for (const x of stored) count.set(pair(x), (count.get(pair(x)) || 0) + 1);
  const seen = new Map();
  const out = stored.slice();
  for (const x of b.ratings) {
    const k = pair(x);
    const n = seen.get(k) || 0;
    seen.set(k, n + 1);
    if (n >= (count.get(k) || 0)) out.push(x);
  }
  out.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
  return out.slice(-LOG_KEEP);
}

function seenOf(v) {
  return isNum(v.seen) ? v.seen : 0;
}

// Both lists, each row as often as the side that has it most, oldest day first.
function unionRows(a, b, keep) {
  const count = new Map();
  for (const x of a) { const k = JSON.stringify(x); count.set(k, (count.get(k) || 0) + 1); }
  const seen = new Map();
  const out = a.slice();
  for (const x of b) {
    const k = JSON.stringify(x);
    const n = seen.get(k) || 0;
    seen.set(k, n + 1);
    if (n >= (count.get(k) || 0)) out.push(x);
  }
  const day = (x) => (Array.isArray(x) ? String(x[0]) : "");
  out.sort((x, y) => (day(x) < day(y) ? -1 : day(x) > day(y) ? 1 : 0));
  return out.slice(-keep);
}
const unionStrings = (a, b, keep) => [...new Set([...a, ...b])].slice(-keep);

// A Guidet læring card: the reviews of both (the page keeps the last 10); the schedule from the side reviewed last.
function mergeCard(a, b) {
  const hist = (c) => (Array.isArray(c[1].history) ? c[1].history.filter((h) => Array.isArray(h)) : []);
  const last = (c) => { const h = hist(c); return h.length ? String(h[h.length - 1][0]) : ""; };
  let win;
  if (last(a) !== last(b)) win = last(b) > last(a) ? b : a;
  else if (hist(a).length !== hist(b).length) win = hist(b).length > hist(a).length ? b : a;
  else win = b[0] > a[0] ? b : a;
  const out = { ...win[1] };
  if (hist(a).length || hist(b).length) out.history = unionRows(hist(a), hist(b), 10);
  const first = [a[1].introduced, b[1].introduced].filter((d) => typeof d === "string").sort()[0];
  if (first) out.introduced = first;
  return out;
}

// Guidet læring flashcards: {order, done, score, cur, reset, redo}. A batch is FC_SIZE cards of the order (the page's size).
const FC_SIZE = 20;
const list = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const batchKey = (v, bi) => list(v.order).slice(bi * FC_SIZE, (bi + 1) * FC_SIZE).sort().join("\n");
// how far into its batch: cards answered in the first pass, then the wrong ones got right in the drill
function curFar(c) {
  const first = obj(c.first), n = Object.keys(first).length;
  return c.phase === "first" || !c.phase ? n : 1000 + Object.values(first).filter((x) => x === false).length - list(c.pile).length;
}

// a = stored, b = incoming entry. A reshuffle (later reset) replaces the selection. Otherwise every batch with the same
// cards keeps what either device finished; a repeated batch (later redo) is as that device left it; of two unfinished
// cards in one batch the further one stays. If one side has just connected (stamp 0),
// redo does not count, and the result keeps the stored side's reset and redo marks.
function mergeBatches(a, b) {
  const joining = b[0] === 0;
  const num = (x) => (isNum(x) ? x : 0);
  const reset = (x) => num(x[1].reset);
  if (!joining && reset(a) !== reset(b)) return reset(b) > reset(a) ? b[1] : a[1];
  const answered = (v) => (v.cur ? 1 + curFar(v.cur) : 0);   // any card in progress beats none
  const d = list(b[1].done).length - list(a[1].done).length || answered(b[1]) - answered(a[1]) || b[0] - a[0];
  const [win, lose] = d > 0 ? [b, a] : [a, b];
  const base = win[1], other = lose[1];
  const at = new Map();
  for (let i = 0; i * FC_SIZE < list(base.order).length; i++) at.set(batchKey(base, i), i);
  const redo = (side, bi) => (joining ? 0 : num(obj(side[1].redo)[bi]));
  const done = new Set(list(base.done));
  const score = { ...obj(base.score) };
  const marks = joining ? a[1].redo : base.redo;
  const redone = { ...obj(marks) };
  let cur = base.cur || null;
  let theirs = null;   // the other side's card in progress, under this order's batch number
  for (let j = 0; j * FC_SIZE < list(other.order).length; j++) {
    const i = at.get(batchKey(other, j));
    if (i === undefined) continue;
    const mine = redo(win, i), their = redo(lose, j);
    if (their < mine) continue;
    const has = list(other.done).includes(j);
    const c = other.cur && other.cur.bi === j ? { ...other.cur, bi: i } : null;
    if (their > mine) {   // repeated there since: take that batch as it is
      redone[i] = their;
      done.delete(i); delete score[i];
      if (cur && cur.bi === i) cur = null;
    }
    if (has && !done.has(i)) {
      done.add(i);
      if (obj(other.score)[j] !== undefined) score[i] = other.score[j];
    }
    if (c) theirs = c;
  }
  if (cur && done.has(cur.bi)) cur = null;
  if (theirs && done.has(theirs.bi)) theirs = null;
  if (theirs) {
    if (!cur) cur = theirs;
    else if (theirs.bi === cur.bi || joining ? curFar(theirs) > curFar(cur) : lose[0] > win[0]) cur = theirs;
  }
  const out = { ...base, done: [...done], cur };
  if (base.score !== undefined || Object.keys(score).length) out.score = score;
  if (marks !== undefined || Object.keys(redone).length) out.redo = redone;
  else delete out.redo;
  if (joining) {
    if (a[1].reset === undefined) delete out.reset;
    else out.reset = a[1].reset;
  }
  return out;
}

// a = stored entry, b = incoming entry, both [stamp, value]; stamp 0 = the value a device had when it connected
function mergeEntry(rule, a, b, id) {
  const at = Math.max(a[0], b[0]);
  const newer = () => (b[0] > a[0] ? b : a);
  switch (rule[0]) {
    case "log": {
      const winner = b[0] > a[0] ? b : a;
      return [Math.max(a[0], b[0]), { ...winner[1], ratings: mergeRatings(a[1], b[1]) }];
    }
    case "most": {
      const sa = seenOf(a[1]);
      const sb = seenOf(b[1]);
      if (sb !== sa) return sb > sa ? b : a;
      return b[0] > a[0] ? b : a;
    }
    case "keep":
      return [Math.max(a[0], b[0]), a[1]];
    case "srs":
      return [at, mergeCard(a, b)];
    case "ord": {       // an Ord & Fraser word, the whole item of one side: the later day of practice (as PD3-13's import)
      const day = (x) => (typeof x[1].last === "string" ? x[1].last : "");
      if (day(a) !== day(b)) return day(b) > day(a) ? b : a;
      if (a[0] && b[0] && a[0] !== b[0]) return b[0] > a[0] ? b : a;   // same day: the later answer
      const n = (x) => (isNum(x[1].n) ? x[1].n : 0);                   // one side only just connected: the more often practised
      if (n(a) !== n(b)) return n(b) > n(a) ? b : a;
      return b[0] > a[0] ? b : a;
    }
    case "rows":
      return [at, unionRows(a[1], b[1], 20)];
    case "union":
      return [at, unionStrings(a[1], b[1], id === "used:seen" ? 400 : 300)];
    case "max":
      return [at, Math.max(a[1], b[1])];
    case "tally": {
      const d = b[1][1] - a[1][1] || b[1][0] - a[1][0];
      return [at, d > 0 ? b[1] : d < 0 ? a[1] : newer()[1]];
    }
    case "bydate":
      return [at, a[1][2] === b[1][2] ? newer()[1] : b[1][2] > a[1][2] ? b[1] : a[1]];
    case "fcb":
      return [at, mergeBatches(a, b)];
    default: { // lww
      if (b[0] !== a[0]) return b[0] > a[0] ? b : a;
      if ((a[1] === null) !== (b[1] === null)) return a[1] === null ? b : a;
      return a;
    }
  }
}

// merge(stored, incoming): stored may be null (first write). Returns a valid snapshot; merge(x, x) equals sanitize(x).
export function merge(stored, incoming) {
  const st = sanitize(stored);
  const inc = sanitize(incoming);
  const keys = {};
  const names = [...new Set([...Object.keys(st.keys), ...Object.keys(inc.keys)])].sort();
  for (const key of names) {
    const a = st.keys[key] || { e: {}, r: {} };
    const b = inc.keys[key] || { e: {}, r: {} };
    const r = {};
    for (const p of new Set([...Object.keys(a.r), ...Object.keys(b.r)])) r[p] = Math.max(has(a.r, p) ? a.r[p] : -Infinity, has(b.r, p) ? b.r[p] : -Infinity);
    const live = (ent, id) => ent && ent[0] > resetOf(r, id);
    const e = {};
    for (const id of new Set([...Object.keys(a.e), ...Object.keys(b.e)])) {
      const ea = live(a.e[id], id) ? a.e[id] : null;
      const eb = live(b.e[id], id) ? b.e[id] : null;
      if (ea && eb) e[id] = mergeEntry(ruleFor(key, id), ea, eb, id);
      else if (ea || eb) e[id] = ea || eb;
    }
    applyCaps(key, e);
    keys[key] = { e: sortedObject(e), r: sortedObject(r) };
  }
  return { v: 1, keys };
}
