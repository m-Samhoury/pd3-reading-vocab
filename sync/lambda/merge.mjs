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
      if (!shape(ent[1])) continue;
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

// a = stored entry, b = incoming entry, both [stamp, value]
function mergeEntry(rule, a, b) {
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
      if (ea && eb) e[id] = mergeEntry(ruleFor(key, id), ea, eb);
      else if (ea || eb) e[id] = ea || eb;
    }
    applyCaps(key, e);
    keys[key] = { e: sortedObject(e), r: sortedObject(r) };
  }
  return { v: 1, keys };
}
