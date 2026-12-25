/* Sync progress between devices (PD3-11). A sync code links a phone and a Mac; the pd3-sync Lambda keeps one merged snapshot per code.
   Design: every synced key is split into entries id → [stamp, value]; the server merges entry by entry (see sync/README.md).

   ALLOWLIST RULE: this file only calls localStorage.getItem / setItem with a key from KEYS or STATE_KEY. It never calls
   localStorage.key(), .length, .clear() or removeItem on a progress key, and never iterates storage. Theme, language, the site's
   view state and every other key (mbp.* of Medborgerskabsprøven) are never read or changed.
   Every storage access is in try/catch. With SYNC_URL empty (or a file:// page) this file defines PD3Sync.enabled() = false and does nothing else. */
(() => {
  "use strict";
  // The Lambda function URL (see sync/README.md, "Connect the site"). Empty = sync is off and its UI is hidden.
  const SYNC_URL = "https://qrjy4yndrawnhkkxt7xsn2v5oq0qnosc.lambda-url.eu-north-1.on.aws/";
  const hook = window.PD3_SYNC_URL;       // test hook: only a local http address replaces SYNC_URL
  const URL_ = typeof hook === "string" && (hook.startsWith("http://127.0.0.1:") || hook.startsWith("http://localhost:")) ? hook : SYNC_URL;
  const STATE_KEY = "pd3.sync.v1", RELOAD_KEY = "pd3.sync.reloaded";
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/;

  const storageOk = () => { try { localStorage.getItem(STATE_KEY); return true; } catch (e) { return false; } };
  if (URL_ === "" || !/^https?:$/.test(location.protocol) || !storageOk()) { window.PD3Sync = { enabled: () => false }; return; }

  const KEYS = {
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
  const ORAL = ["pd3.oral.v1", "pd3-oral-vocab:known:v1", "pd3.oral.en", "pd3-oral:lytforst:v1", "pd3-oral-vocab:cloze:v1", "pd3.oral.samtale.read", "pd3-oral:lyt:v1"];
  const GUIDET = Object.keys(KEYS).filter(k => k.startsWith("pd3-assisted-learning:"));
  // keys each page reads into memory at load: a change to one of them needs a reload (or the note) before it shows
  const PAGE_KEYS = {
    "index.html": ["pd3.oral.v1", "pd3.flash.v1", "pd3.test.v1", "pd3.idag.v1", "pd3-ord:progress:v1", ...["progress:v1", "l2b:v1", "mock:v1"].map(k => "pd3-assisted-learning:" + k)], "mundtlig.html": ORAL,
    "praesentation.html": ["pd3.pres.v1"], "flashcards.html": ["pd3.flash.v1", "pd3.test.v1"], "study-sheet.html": [],
    // ord-fraser reads pd3-ord:progress:v1 from storage for every plan and answer, so a sync answer writes it straight in,
    // never reloads and never shows the note; the page repaints its start screen itself (PD3-19)
    "ord-fraser.html": [],
    "lektier.html": [], "lektier-laerer.html": [],     // they show no synced key
    "assisted-learning.html": GUIDET,
  };
  const PAGE = (location.pathname.split("/").pop() || "index.html").replace(/^([^.]+)$/, "$1.html");   // /assisted-learning is served too
  const PAGE_SET = new Set(PAGE_KEYS[PAGE] || Object.keys(KEYS));

  // ── small helpers ─────────────────────────────────────────────────────────────────────
  const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const BADID = new Set(["__proto__", "constructor", "prototype"]);
  const isIso = s => {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split("-").map(Number), dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const parse = raw => { try { return JSON.parse(raw); } catch (e) { return undefined; } };
  function stable(v) {
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
    return JSON.stringify(v);
  }
  function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
  const hash = v => fnv(stable(v));
  const HNULL = fnv("null"), HTRUE = fnv("true"), HFALSE = fnv("false");
  const clean = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const format = c => c.replace(/(.{4})(?=.)/g, "$1-");
  const getRaw = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const putRaw = (key, str) => { try { localStorage.setItem(key, str); return true; } catch (e) { return false; } };
  const nul = () => Object.create(null);

  const SHAPES = {
    string: v => typeof v === "string", bool: v => typeof v === "boolean",
    ratings: v => isObj(v) && Array.isArray(v.ratings), object: isObj, objectOrNull: v => v === null || isObj(v),
    stringOrNull: v => v === null || typeof v === "string", number: v => typeof v === "number" && isFinite(v),
    mark: v => v === null || v === "kan" || v === "ikke",
    presdoc: v => isObj(v) && typeof v.text === "string" && Array.isArray(v.chunks) && v.chunks.every(c => typeof c === "string"),
    true: v => v === true, history: (v, id) => isObj(v) && typeof v.ts === "number" && isFinite(v.ts) && id === "h:" + v.ts,
    isoOrNull: v => v === null || isIso(v),
    tally: v => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === "number" && isFinite(n)),
    rows: v => Array.isArray(v) && v.every(r => Array.isArray(r) && typeof r[0] === "string"),
    row: v => Array.isArray(v) && typeof v[0] === "string",
    strings: v => Array.isArray(v) && v.every(x => typeof x === "string"),
    setres: v => Array.isArray(v) && typeof v[2] === "string",
    groupOrNull: (v, id) => v === null || (isObj(v) && id === "g:" + v.id && typeof v.name === "string" && Array.isArray(v.ids)),
  };
  /** the rule entry [rule, shape] of an id: exact, else the longest prefix ending in ":", else "*" */
  function ruleOf(key, id) {
    const rules = KEYS[key].rules;
    if (Object.prototype.hasOwnProperty.call(rules, id)) return rules[id];
    let best = "";
    for (const p of Object.keys(rules)) if (p.endsWith(":") && id.startsWith(p) && p.length > best.length) best = p;
    return best ? rules[best] : (rules["*"] || null);
  }
  const shapeOk = (key, id, v) => { const r = ruleOf(key, id); return !!r && SHAPES[r[1]](v, id); };

  // ── codecs: stored value ↔ entries ──────────────────────────────────────────────────────
  /** raw string → {id: value}, or null when the stored value does not parse or has the wrong shape (then the key is skipped) */
  function decode(key, raw) {
    const c = KEYS[key].codec, out = nul();
    if (raw === null) return out;
    if (c === "raw") { out._ = raw; return out; }
    const o = parse(raw);
    if (c[0] === "g") return decodeGuidet(key, c, o, out);
    if (c === "oral") {
      if (!isObj(o)) return null;
      for (const [id, v] of Object.entries(o)) {
        if (BADID.has(id) || !isObj(v) || !Array.isArray(v.ratings)) continue;
        out[id] = { ...v, ratings: v.ratings.filter(r => isObj(r) && typeof r.d === "string" && typeof r.r === "string").map(r => ({ d: r.d, r: r.r })) };
      }
    } else if (c === "ord") {
      if (!isObj(o) || (o.items !== undefined && !isObj(o.items))) return null;
      for (const [id, v] of Object.entries(o.items || {})) if (!BADID.has(id) && isObj(v)) out["i:" + id] = v;
    } else if (c === "known") {
      if (!Array.isArray(o)) return null;
      for (const id of o) if (typeof id === "string" && !BADID.has(id)) out[id] = true;
    } else if (c === "pres") {
      if (!isObj(o)) return null;
      if (typeof o.text === "string" && Array.isArray(o.chunks) && o.chunks.every(x => isObj(x) && typeof x.t === "string")) {
        out.doc = { text: o.text, chunks: o.chunks.map(x => x.t) };
        for (const x of o.chunks) out["m:" + x.t] = x.m === "kan" || x.m === "ikke" ? x.m : null;
      }
      out.round = isObj(o.round) ? o.round : null;
      out.draft = typeof o.draft === "string" ? o.draft : null;
      if (typeof o.sec === "number" && isFinite(o.sec)) out.sec = o.sec;
      if (Array.isArray(o.days)) for (const d of [...new Set(o.days.filter(isIso))].sort().slice(-60)) out["d:" + d] = true;
    } else if (c === "flash") {
      if (!isObj(o) || (o.cards !== undefined && !isObj(o.cards))) return null;
      for (const [id, v] of Object.entries(o.cards || {})) if (!BADID.has(id) && isObj(v)) out["c:" + id] = v;
      if (isObj(o.settings)) out.settings = o.settings;
    } else if (c === "test") {
      if (!isObj(o) || (o.history !== undefined && !Array.isArray(o.history)) || (o.words !== undefined && !isObj(o.words))) return null;
      const h = o.history || [];
      if (!h.every(x => isObj(x) && typeof x.ts === "number" && isFinite(x.ts))) return null;
      for (const x of h) out["h:" + x.ts] = x;
      for (const [id, v] of Object.entries(o.words || {})) if (!BADID.has(id) && isObj(v)) out["w:" + id] = v;
    } else if (c === "idag") {
      if (!isObj(o)) return null;
      out.written = isIso(o.written) ? o.written : null;
      out.oral = isIso(o.oral) ? o.oral : null;
      if (Array.isArray(o.skriv)) for (const d of [...new Set(o.skriv.filter(isIso))].sort().slice(-100)) out["s:" + d] = true;
    }
    return out;
  }
  // Guidet læring: one entry per card, group, score list and so on. Only well-formed parts become entries.
  function decodeGuidet(key, c, o, out) {
    if (!isObj(o)) return null;
    const put = (id, v) => { if (!BADID.has(id) && v !== undefined && shapeOk(key, id, v)) out[id] = v; };
    const each = (p, obj) => { if (isObj(obj)) for (const [k, v] of Object.entries(obj)) if (!BADID.has(k)) put(p + k, v); };
    if (c === "gcards") each("c:", o.cards);
    else if (c === "gbatch") each("s:", o);
    else if (c === "gmine") { if (Array.isArray(o.groups)) for (const g of o.groups) if (isObj(g) && typeof g.id === "string") put("g:" + g.id, g); }
    else if (c === "gtally") each("t:", o);
    else if (c === "gtr") each("t:", o);
    else if (c === "gsort") { put("set", o.set); each("w:", o.words); }
    else if (c === "gmock") { put("rows:scores", o.scores); each("rows:mine:", o.mine); put("used:used", o.used); put("used:mineUsed", o.mineUsed); }
    else if (c === "gl2b") { each("rows:", o.scores); put("used:seen", o.seen); if (Array.isArray(o.miss)) for (const m of o.miss) if (typeof m === "string") put("miss:" + m, true); each("trap:", o.traps); each("set:", o.sets); put("last", o.last); }
    return out;
  }
  /** the merged entries laid over what is stored: nothing local is removed, except a Mine ord group deleted on either device */
  function encodeGuidet(c, cur, ents) {
    if (!isObj(cur)) return null;
    const out = { ...cur };
    const sub = f => (out[f] = isObj(out[f]) ? { ...out[f] } : {});
    if (c === "gmine") {
      let groups = Array.isArray(cur.groups) ? cur.groups.slice() : [];
      for (const [id, v] of Object.entries(ents)) {
        const at = groups.findIndex(g => isObj(g) && "g:" + g.id === id);
        if (v === null) { if (at >= 0) groups.splice(at, 1); }
        else if (at >= 0) groups[at] = { ...groups[at], ...v };
        else groups.push(v);
      }
      // a ready-made word list (id mine_<time>_<n>) is made on each device by itself: same name, fold into one with the words of both
      const preset = g => isObj(g) && Array.isArray(g.ids) && /^mine_[a-z0-9]+_\d+$/.test(g.id) ? String(g.name).trim().toLowerCase() : null;
      const first = new Map();
      for (const g of groups.filter(preset).sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const kept = first.get(preset(g));
        if (!kept) { first.set(preset(g), { ...g }); continue; }
        kept.ids = [...new Set([...kept.ids, ...g.ids])];
        for (const f of ["avoid", "level"]) if (!kept[f] && g[f]) kept[f] = g[f];
      }
      groups = groups.flatMap(g => !preset(g) ? [g] : first.get(preset(g)).id === g.id ? [first.get(preset(g))] : []);
      out.groups = groups;
      return JSON.stringify(out);
    }
    let cards, scores, mine, words, traps, sets;
    for (const [id, v] of Object.entries(ents)) {
      const rest = id.slice(id.indexOf(":") + 1);
      if (c === "gcards") { cards = cards || sub("cards"); cards[rest] = { ...(isObj(cards[rest]) ? cards[rest] : {}), ...v }; }
      else if (c === "gbatch" || c === "gtally" || c === "gtr") out[rest] = v;
      else if (id === "set" || id === "last") out[id] = v;
      else if (id.startsWith("miss:")) {
        const had = Array.isArray(out.miss) ? out.miss : [];
        out.miss = v ? (had.includes(rest) ? had : [...had, rest]) : had.filter(m => m !== rest);
      }
      else if (id.startsWith("w:")) (words = words || sub("words"))[rest] = v;
      else if (id.startsWith("trap:")) (traps = traps || sub("traps"))[rest] = v;
      else if (id.startsWith("set:")) (sets = sets || sub("sets"))[rest] = v;
      else if (id.startsWith("used:")) out[rest] = v;
      else if (c === "gmock" && id === "rows:scores") out.scores = v;
      else if (c === "gmock") (mine = mine || sub("mine"))[rest.slice("mine:".length)] = v;
      else (scores = scores || sub("scores"))[rest] = v;
    }
    return JSON.stringify(out);
  }
  const idsWith = (ents, p) => Object.keys(ents).filter(i => i.startsWith(p));
  /** merged entries {id: value} over the current stored value → new raw string, or null when there is nothing to write */
  function encode(key, raw, ents) {
    const c = KEYS[key].codec;
    if (!Object.keys(ents).length) return null;
    if (c === "raw") return typeof ents._ === "string" ? ents._ : null;
    let cur = raw === null ? (c === "known" ? [] : {}) : parse(raw);
    if (cur === undefined) return null;
    if (c[0] === "g") return encodeGuidet(c, cur, ents);
    let out;
    if (c === "oral") {
      if (!isObj(cur)) return null;
      out = { ...cur };
      for (const id of Object.keys(ents)) out[id] = ents[id];
    } else if (c === "ord") {
      if (!isObj(cur) || (cur.items !== undefined && !isObj(cur.items))) return null;
      const items = { ...(cur.items || {}) };
      for (const id of idsWith(ents, "i:")) items[id.slice(2)] = { ...(isObj(items[id.slice(2)]) ? items[id.slice(2)] : {}), ...ents[id] };
      out = { ...cur, v: 1, items };
    } else if (c === "known") {
      if (!Array.isArray(cur)) return null;
      out = Object.keys(ents).filter(i => ents[i] === true).sort();
    } else if (c === "pres") {
      if (!isObj(cur)) return null;
      out = { ...cur, v: 1 };
      if (ents.doc) { out.text = ents.doc.text; out.chunks = ents.doc.chunks.map(t => ({ t, m: ents["m:" + t] ?? null })); }
      for (const f of ["round", "draft", "sec"]) if (f in ents) out[f] = ents[f];
      const ds = idsWith(ents, "d:").map(i => i.slice(2)).sort().slice(-60);
      if (ds.length || "days" in cur) out.days = ds;
    } else if (c === "flash") {
      if (!isObj(cur)) return null;
      const cards = {};
      for (const id of idsWith(ents, "c:")) cards[id.slice(2)] = ents[id];
      out = { ...cur, cards };
      if (ents.settings) out.settings = ents.settings;
    } else if (c === "test") {
      if (!isObj(cur)) return null;
      const words = {};
      for (const id of idsWith(ents, "w:")) words[id.slice(2)] = ents[id];
      out = { ...cur, history: idsWith(ents, "h:").map(i => ents[i]).sort((a, b) => b.ts - a.ts).slice(0, 100), words };
    } else if (c === "idag") {
      if (!isObj(cur)) return null;
      out = { ...cur };
      for (const f of ["written", "oral"]) if (f in ents) out[f] = ents[f];
      const ds = idsWith(ents, "s:").map(i => i.slice(2)).sort().slice(-100);
      if (ds.length || "skriv" in cur) out.skriv = ds;
    }
    return JSON.stringify(out);
  }
  /** is the encoded value the same as what is stored (by content, not by key order)? */
  function same(key, raw, enc) {
    if (raw === null) return false;
    if (KEYS[key].codec === "raw") return raw === enc;
    const a = parse(raw), b = parse(enc);
    return a !== undefined && stable(a) === stable(b);
  }

  // ── state: pd3.sync.v1 = {code, last, doc}; shared by every tab, so always read fresh and written back at once ──
  function readSt() { try { const o = JSON.parse(localStorage.getItem(STATE_KEY)); return isObj(o) ? o : {}; } catch (e) { return {}; } }
  function writeSt(s) { try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
  const connected = () => CODE_RE.test(readSt().code || "");
  function recOf(s, key) {
    const d = (s.doc = isObj(s.doc) ? s.doc : {});
    const r = (d[key] = isObj(d[key]) ? d[key] : {});
    if (!isObj(r.e)) r.e = {};
    if (!isObj(r.r)) r.r = {};
    return r;
  }
  const resetFor = (rec, id) => { let m = 0; for (const [p, t] of Object.entries(rec.r)) if (id.startsWith(p) && t > m) m = t; return m; };

  const scanned = new Map();           // key → raw string at this tab's last scan
  /** compare a key's stored value with the doc; stamp what changed. base = the baseline scan of create()/join() */
  function scanKey(s, key, base) {
    const raw = getRaw(key), had = !!(s.doc && s.doc[key]);
    if (!base && had && scanned.has(key) && scanned.get(key) === raw) return false;
    scanned.set(key, raw);
    const dec = decode(key, raw), rec = recOf(s, key);
    if (dec === null) return !had;
    const now = Date.now(), codec = KEYS[key].codec;
    // a device that was connected before Guidet læring or Ord & Fraser synced meets the key for the first time: a baseline, not a change
    if (!had && (GUIDET.includes(key) || codec === "ord")) base = true;
    let changed = !had;
    const take = (id, val) => {
      const h = hash(val), cur = rec.e[id];
      if (base) {
        if (val === null || (cur && cur[1] === h) || !shapeOk(key, id, val)) return;
        rec.e[id] = [["lww", "fcb", "ord"].includes(ruleOf(key, id)[0]) ? 0 : now, h, 1]; changed = true; return;
      }
      if (val === null && (!cur || cur[1] === HNULL)) return;
      if (cur && cur[1] === h) return;
      if (!shapeOk(key, id, val)) return;
      rec.e[id] = [Math.max(now, (cur ? cur[0] : 0) + 1, resetFor(rec, id) + 1), h, 1]; changed = true;
    };
    for (const id of Object.keys(dec)) take(id, dec[id]);
    if (codec === "known" && !base) for (const id of Object.keys(rec.e)) if (rec.e[id][1] === HTRUE && !(id in dec)) take(id, false);
    if (codec === "gl2b" && !base && raw !== null) for (const id of Object.keys(rec.e)) if (id.startsWith("miss:") && rec.e[id][1] === HTRUE && !(id in dec)) take(id, false);
    if (codec === "gmine" && !base && raw !== null) for (const id of Object.keys(rec.e)) if (rec.e[id][1] !== HNULL && !(id in dec)) take(id, null);
    return changed;
  }
  function scanAll(s) { let ch = false; for (const key of Object.keys(KEYS)) if (scanKey(s, key, false)) ch = true; return ch; }
  function baseline(s) { s.doc = {}; for (const key of Object.keys(KEYS)) scanKey(s, key, true); }

  /** the request body: unsent entries (all with full) plus every key's resets; values come from the stored values now */
  function buildBody(s, full) {
    const keys = {}, sent = {};
    for (const key of Object.keys(KEYS)) {
      const rec = s.doc && s.doc[key];
      if (!rec) continue;
      const dec = decode(key, getRaw(key)) || nul(), e = {}, sk = (sent[key] = {});
      for (const [id, ent] of Object.entries(rec.e)) {
        if (!full && !ent[2]) continue;
        let val;
        if (id in dec) val = hash(dec[id]) === ent[1] ? dec[id] : undefined;
        else if (ent[1] === HNULL) val = null;
        else if (ent[1] === HFALSE && (KEYS[key].codec === "known" || id.startsWith("miss:"))) val = false;
        if (val === undefined) { if (!(id in dec) && !full) ent[2] = 0; continue; }
        if (!shapeOk(key, id, val)) continue;
        e[id] = [ent[0], val]; sk[id] = ent[1];
      }
      keys[key] = { e, r: { ...rec.r } };
    }
    return { body: { v: 1, keys }, sent };
  }
  const countEntries = body => Object.values(body.keys).reduce((n, k) => n + Object.keys(k.e).length, 0);

  async function post(code, body, join, keepalive) {
    try {
      const res = await fetch(URL_ + (URL_.includes("?") ? "&" : "?") + "code=" + encodeURIComponent(code) + (join ? "&join=1" : ""),
        { method: "POST", body: JSON.stringify(body), keepalive: !!keepalive });
      if (res.status !== 200) return { status: res.status, data: null };
      const data = await res.json();
      if (!isObj(data) || data.v !== 1 || !isObj(data.keys)) return { status: 0, data: null };
      return { status: 200, data };
    } catch (e) { return null; }
  }

  // ── applying an answer ──────────────────────────────────────────────────────────────────
  let pending = nul();       // key → {raw, enc, ents, rs, src}: new values held back until he taps "Opdatér siden"
  let failed = false, interacted = false, dclAt = 0;
  const listeners = [];
  const notify = () => { for (const f of listeners) { try { f(); } catch (e) { /* a listener must not break sync */ } } };
  const recentReload = () => { try { return Date.now() - Number(sessionStorage.getItem(RELOAD_KEY)) < 15000; } catch (e) { return false; } };

  function cleanAnswer(key, node) {
    const ents = nul(), stamps = nul(), rs = {};
    if (isObj(node.e)) for (const [id, en] of Object.entries(node.e)) {
      if (BADID.has(id) || !Array.isArray(en) || typeof en[0] !== "number" || !isFinite(en[0]) || !shapeOk(key, id, en[1])) continue;
      ents[id] = en[1]; stamps[id] = en[0];
    }
    if (isObj(node.r)) for (const [p, t] of Object.entries(node.r)) if (KEYS[key].resets.includes(p) && typeof t === "number" && isFinite(t)) rs[p] = t;
    return { ents, stamps, rs };
  }
  function setDoc(rec, a) {
    rec.e = {};
    for (const id of Object.keys(a.ents)) rec.e[id] = [a.stamps[id], hash(a.ents[id]), 0];
    rec.r = { ...a.rs };
  }
  /** mode "force" (join, Opdatér siden): write every changed key now. Returns {reload, again}. */
  function applyAnswer(s, data, ctx) {
    const out = { reload: false, again: false }, held = {};
    for (const key of Object.keys(KEYS)) {
      const node = data.keys[key];
      if (!isObj(node)) continue;
      const rec = recOf(s, key), a = cleanAnswer(key, node);
      for (const [id, h] of Object.entries(ctx.sent[key] || {})) if (rec.e[id] && rec.e[id][1] === h) rec.e[id][2] = 0;
      const raw = getRaw(key);
      if (raw !== ctx.rawBefore[key]) { out.again = true; continue; }          // changed during the request: next round
      const enc = encode(key, raw, a.ents), changed = enc !== null && !same(key, raw, enc);
      if (!changed) { setDoc(rec, a); continue; }
      if (ctx.mode === "force" || !PAGE_SET.has(key)) { if (putRaw(key, enc)) setDoc(rec, a); continue; }
      held[key] = { raw, enc, a, rec };
    }
    for (const k of Object.keys(pending)) if (pending[k].src === "sync") delete pending[k];
    const hk = Object.keys(held);
    if (!hk.length) return out;
    const quick = ctx.open && performance.now() - dclAt < 4000 && !interacted && !recentReload();
    if (quick) {
      for (const k of hk) if (putRaw(k, held[k].enc)) setDoc(held[k].rec, held[k].a);
      try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (e) { /* ignore */ }
      out.reload = true;
    } else {
      for (const k of hk) pending[k] = { raw: held[k].raw, enc: held[k].enc, a: held[k].a, src: "sync" };
    }
    return out;
  }

  // ── running a sync, one request at a time ───────────────────────────────────────────────
  let tail = Promise.resolve(), soon = null, timer = null;
  const exclusive = fn => { const p = tail.then(fn, fn); tail = p.then(() => {}, () => {}); return p; };
  const syncSoon = () => soon || (soon = exclusive(() => { soon = null; return doSync({}); }));
  const startTimer = () => { clearTimeout(timer); timer = setTimeout(() => { timer = null; syncSoon(); }, 10000); };

  async function doSync(opts) {
    try {
      if (!connected()) return false;
      let s = readSt();
      if (scanAll(s)) writeSt(s);
      const { body, sent } = buildBody(s, !!opts.full);
      writeSt(s);
      const rawBefore = {};
      for (const key of Object.keys(KEYS)) rawBefore[key] = getRaw(key);
      const code = s.code, res = await post(code, body, false, false);
      if (!res || res.status !== 200) { failed = true; notify(); return false; }
      s = readSt();
      if (s.code !== code) return false;
      const out = applyAnswer(s, res.data, { sent, rawBefore, mode: opts.mode, open: !!opts.open });
      s.last = Date.now();
      writeSt(s);
      failed = false;
      if (out.reload) { location.reload(); return true; }
      if (out.again) setTimeout(syncSoon, 2000);
      notify();
      return true;
    } catch (e) { failed = true; notify(); return false; }
  }
  const syncNow = () => exclusive(() => doSync({}));

  async function create() {
    return exclusive(async () => {
      if (!enabled()) return false;
      const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
      let code = ""; for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
      const s = { code, last: 0, doc: {} };
      baseline(s);
      if (!writeSt(s)) return false;
      return doSync({ full: true });
    });
  }
  async function join(input) {
    const code = clean(input);
    if (!enabled()) return "error";
    if (!CODE_RE.test(code)) return "notfound";
    return exclusive(async () => {
      try {
        const s = { code, last: 0, doc: {} };
        baseline(s);
        const { body, sent } = buildBody(s, true), rawBefore = {};
        for (const key of Object.keys(KEYS)) rawBefore[key] = getRaw(key);
        const res = await post(code, body, true, false);
        if (!res) return "error";
        if (res.status === 404 || res.status === 400) return "notfound";
        if (res.status !== 200) return "error";
        applyAnswer(s, res.data, { sent, rawBefore, mode: "force", open: false });
        s.last = Date.now();
        if (!writeSt(s)) return "error";
        pending = nul(); failed = false; notify();
        return "ok";
      } catch (e) { return "error"; }
    });
  }
  function disconnect() {
    clearTimeout(timer);
    const s = readSt(); delete s.code; delete s.last; writeSt(s);
    pending = nul(); notify();
  }
  /** a reset of entries (Nulstil, Slet historik, Importér): older entries under the prefixes disappear everywhere */
  function reset(key, prefixes) {
    try {
      if (!KEYS[key] || !connected()) return;
      const s = readSt(), rec = recOf(s, key), now = Date.now();
      for (const p of prefixes) {
        if (!KEYS[key].resets.includes(p)) continue;
        rec.r[p] = now;
        for (const id of Object.keys(rec.e)) if (id.startsWith(p)) delete rec.e[id];
      }
      writeSt(s); scanned.delete(key); startTimer();
    } catch (e) { /* ignore */ }
  }

  // ── "Opdatér siden" ────────────────────────────────────────────────────────────────────
  async function applyPending() {
    const held = pending; pending = nul(); notify();
    const keys = Object.keys(held);
    if (keys.some(k => getRaw(k) !== held[k].raw)) {                // he practised since the note appeared: never write the stale values
      await exclusive(() => doSync({ mode: "force" }));
    } else {
      const s = readSt();
      for (const k of keys) if (held[k].enc !== null && held[k].enc !== undefined && putRaw(k, held[k].enc)) setDoc(recOf(s, k), held[k].a);
      writeSt(s);
    }
    location.reload();
  }
  const dismissPending = () => { pending = nul(); notify(); };

  // ── when it runs ─────────────────────────────────────────────────────────────────────
  function flush() {
    try {
      if (!connected()) return;
      const s = readSt();
      if (scanAll(s)) writeSt(s);
      const { body } = buildBody(s, false);
      writeSt(s);
      if (!countEntries(body)) return;
      const text = JSON.stringify(body);
      if (text.length > 60000) return;
      fetch(URL_ + (URL_.includes("?") ? "&" : "?") + "code=" + encodeURIComponent(s.code), { method: "POST", body: text, keepalive: true }).catch(() => {});
    } catch (e) { /* ignore */ }
  }
  let resolveOpen; const opened_ = new Promise(r => { resolveOpen = r; });
  function onReady() {
    dclAt = performance.now();
    if (!connected()) { resolveOpen(); return; }
    exclusive(() => doSync({ open: true })).then(() => resolveOpen());
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady); else setTimeout(onReady, 0);
  for (const ev of ["pointerdown", "keydown", "input"]) addEventListener(ev, () => { interacted = true; }, true);
  setInterval(() => {
    if (document.visibilityState !== "visible" || !connected()) return;
    const s = readSt();
    if (scanAll(s)) { writeSt(s); startTimer(); }
  }, 5000);
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    else if (connected() && Date.now() - (Number(readSt().last) || 0) > 60000) syncSoon();
  });
  addEventListener("storage", e => {
    if (e.key === STATE_KEY) { notify(); return; }
    if (e.key && PAGE_SET.has(e.key) && KEYS[e.key] && connected()) { pending[e.key] = { raw: e.newValue, enc: null, a: null, src: "storage" }; notify(); }
  });

  // Guidet læring holds the Mine ord groups in memory and writes them all back: a stale page would delete a group that
  // arrived through another tab, and the deletion would sync. So it reloads when the stored groups change under it.
  if (PAGE === "assisted-learning.html") {
    const MINE = "pd3-assisted-learning:mine:v1";
    let left = null;
    addEventListener("storage", e => { if (e.key === MINE && connected()) location.reload(); });
    addEventListener("pagehide", () => { left = getRaw(MINE); });
    addEventListener("pageshow", e => { if (e.persisted && connected() && getRaw(MINE) !== left) location.reload(); });
  }

  // ── #sync=<code> link: removed from the address at once ────────────────────────────────
  let link = null;
  if (location.hash.startsWith("#sync=")) {
    const c = clean(location.hash.slice(6));
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    if (CODE_RE.test(c) && clean(readSt().code) !== c) link = c;
  }

  function enabled() { return true; }
  const deep = o => JSON.parse(JSON.stringify(o));
  window.PD3Sync = {
    enabled, connected, code: () => format(clean(readSt().code)), lastSync: () => Number(readSt().last) || 0,
    create, join, disconnect, syncNow, reset, pendingLink: () => link, onState: fn => { listeners.push(fn); },
    failed: () => failed, pending: () => Object.keys(pending).length > 0, applyPending, dismissPending,
    _keys: Object.freeze(deep(KEYS)), _open: opened_,
  };
})();
