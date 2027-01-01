/* Guidet læring (built in the data project) does not load the site's bundle: this gives sync.js and syncui.js what they
   need from it. render.py joins this file, the popup's rules from common.css, sync.js and syncui.js into assets/guidet-sync.js.
   The page already has I18N, t() and the light/dark button. */
(() => {
  "use strict";
  const PD3 = (window.PD3 = window.PD3 || {});
  PD3.el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v; else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  };
  const style = document.createElement("style");
  style.textContent = ".pick { display: inline-flex; gap: 4px; flex-wrap: wrap; padding: 4px; border-radius: 14px; background: var(--sunk); }\n.pick button { min-height: 44px; min-width: 44px; padding: 6px 14px; border: 0; background: transparent; cursor: pointer;\n  font-weight: 700; font-size: .9rem; color: var(--soft); border-radius: 10px; }\n.pick button:hover { color: var(--ink); }\n.pick button[aria-pressed=\"true\"], .pick button[aria-selected=\"true\"] { color: var(--ink); background: var(--sheet); box-shadow: var(--shadow-1); }\n/* sync popup (syncui.js): share and scan from the top bar; the note when the other device brought new progress */\n.syncbtn { position: relative; }\n/* synced: a small yellow klip on the button */\n.syncbtn.on::after { content: \"\"; position: absolute; top: 6px; right: 6px; width: 12px; height: 12px; border-radius: 50%; background: var(--gul); box-shadow: 0 0 0 2px var(--paper), inset 0 0 0 2px color-mix(in srgb, var(--on-gul) 35%, transparent); }\n.syncbtn.news::after { content: \"\"; position: absolute; top: 4px; right: 4px; width: 14px; height: 14px; border-radius: 50%; background: var(--bad); box-shadow: 0 0 0 2px var(--paper); }   /* new progress waits: wins over the synced dot */\n.syncpop { position: fixed; z-index: 60; top: 72px; right: 16px; width: 360px; max-height: calc(100vh - 88px - var(--k-navh)); padding: 16px; overflow-y: auto; border-radius: 24px; box-shadow: var(--shadow-2); }\n@media (max-width: 640px) { .syncpop { top: 68px; left: var(--gutter); right: var(--gutter) !important; width: auto; max-height: calc(100vh - 84px - var(--k-navh)) !important; } }   /* !important: syncui.js sets an inline max-height from the screen height only */\n.synchead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }\n.synchead h2 { font-size: 1.2rem; min-width: 0; overflow-wrap: anywhere; }\n.synchead .btn { flex: 0 0 auto; margin-left: auto; }\n.syncpop .pick { display: flex; width: 100%; margin-bottom: 14px; }\n.syncpop .pick button { flex: 1 1 0; }\n.syncview { display: grid; justify-items: center; gap: 12px; text-align: center; }\n.syncview p { margin: 0; }\n.syncpop .bi, .syncnote .bi { display: inline; }\n.syncpop .bi > .da, .syncnote .bi > .da { display: block; }\n.syncpop .bi > .en, .syncnote .bi > .en { display: block; margin-top: 1px; color: var(--soft); font-size: .8em; font-weight: 450; line-height: 1.35; }\n.syncpop .btn .bi, .syncnote .btn .bi, .syncpop .pick .bi { text-align: center; }\n.syncpop .btn .bi > .en, .syncnote .btn .bi > .en, .syncpop .pick .bi > .en { color: inherit; opacity: .8; font-weight: 450; }\n.hide-en .syncpop .bi > .en, .hide-en .syncnote .bi > .en { display: block !important; }   /* app messages, not practice answers */\n.syncsmall { color: var(--soft); font-size: .9rem; }\n.syncqr { background: #fff; padding: 12px; border-radius: 12px; line-height: 0; max-width: 100%; min-height: 224px; min-width: 224px; }\n.syncqr svg { display: block; width: 200px; max-width: 100%; height: auto; }\n.synccode { font: 800 1.75rem/1.1 var(--num); letter-spacing: .12em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }\n.syncinput { width: 100%; text-align: center; font-family: ui-monospace, \"SF Mono\", Menlo, Consolas, monospace; letter-spacing: .06em; }\n.syncmsg { min-height: 1.3em; font-size: .92rem; }\n.syncrow { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }\n.syncfoot, .syncconfirm { width: 100%; display: grid; justify-items: center; gap: 8px; }\n.syncvideo { width: 100%; border-radius: 12px; aspect-ratio: 4 / 3; object-fit: cover; background: #000; display: block; }\n.scanslot { width: 100%; }\n.scanslot:empty { display: none; }\n.syncnote { position: relative; width: calc(100% - 2 * var(--gutter)); max-width: 1088px; margin: 8px auto; padding: 12px 16px;\n  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }\n.syncnote p { margin: 0; }\n.syncbtn .syncbtn-t { display: none; }\n.syncpop .syncback { justify-self: start; }\n.syncpop [hidden] { display: none; }\n.syncsteps { margin: 0 0 10px; padding-left: 1.3em; display: grid; gap: 6px; }\n@media print { .syncpop, .syncnote { display: none; } }";
  document.head.append(style);
})();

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

/* Move the progress from the top bar (PD3-11, PD3-91): a button right before the light/dark button opens a popup that asks one
   thing, which way: "Hent hertil" (camera or a typed code) or "Send herfra" (this device's code and QR code). Also the note
   "Nyt fremskridt fra din anden enhed." Sync logic is in sync.js; this file only builds the interface. Mounts only when PD3Sync.enabled(). */
(() => {
  "use strict";
  if (!window.PD3Sync || !PD3Sync.enabled()) return;
  const themeBtn = document.querySelector(".themebtn");
  if (!themeBtn) return;
  const el = PD3.el;
  const QR_SRC = "assets/qrcode.4da2e4c3a6.js";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const bi = (da, en, tag = "span") => el(tag, { class: "bi" }, el("span", { class: "da", lang: "da" }, da), el("span", { class: "en", lang: "en" }, en));
  Object.assign(I18N, {
    "sync.btn": ["Flyt fremskridt", "Move progress"],
    "sync.btn.on": ["Flyt fremskridt (synkroniseret)", "Move progress (synced)"],
    "sync.btn.new": ["Flyt fremskridt (nyt fremskridt venter)", "Move progress (new progress waiting)"],
  });

  // With a code connected, "only in this browser" is no longer true for the synced pages.
  // The sentence is swapped inside I18N, so a later language switch or repaint keeps the right wording.
  const synced = (da, en) => ({ da: [da, "Fremskridt gemmes i denne browser og synkroniseres med din kode."], en: [en, "Progress is stored in this browser and synced with your code."] });
  const WHERE = {
    "footer": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),
    "or.footer": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),
    "pr.footer": { da: ["Din tekst gemmes kun i denne browser.", "Din tekst gemmes i denne browser og synkroniseres med din kode."],
                   en: ["Your text is stored only in this browser.", "Your text is stored in this browser and synced with your code."] },
    "foot": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),        // Guidet læring
    "of.footer": { da: ["Dit fremskridt og lydindstillingen gemmes kun i denne browser – brug Eksportér for at flytte dem.", "Dit fremskridt gemmes i denne browser og synkroniseres med din kode. Lydindstillingen gemmes kun her."],
                   en: ["Your progress and the sound setting are stored only in this browser – use Export to move them.", "Your progress is stored in this browser and synced with your code. The sound setting is stored only here."] },
    "info.p3": { da: ["Fremskridt gemmes kun i denne browser på denne enhed.", "Fremskridt gemmes i denne browser og synkroniseres med din kode."],
                 en: ["Progress is stored only in this browser on this device.", "Progress is stored in this browser and synced with your code."] },
    "idx.cd.hint": { da: ["Gemmes kun i denne browser.", "Gemmes i denne browser og synkroniseres med din kode."],
                     en: ["Saved only in this browser.", "Saved in this browser and synced with your code."] },
  };
  const plain = {};   // key → the page's own [da, en]
  function footers() {
    const on = PD3Sync.connected();
    for (const [key, w] of Object.entries(WHERE)) {
      if (!I18N[key]) continue;                 // another page's string
      const own = plain[key] || (plain[key] = I18N[key]);
      const next = on ? [own[0].replace(...w.da), own[1].replace(...w.en)] : own;
      const was = t(key);
      I18N[key] = next;
      const now = t(key);
      if (was === now) continue;
      document.querySelectorAll(`[data-i18n="${key}"]`).forEach(n => { n.textContent = now; });
      // texts a page wrote itself (the footer, the help dialog)
      document.querySelectorAll("#foot, dialog p").forEach(n => { if (n.textContent === was) n.textContent = now; });
    }
  }

  let btn, pop, tab = "menu", scanner = null, qrLoading = null, noteEl = null, copyTimer = null;
  const tabs = {}, panels = {};
  let menuEl, backBtn;
  let delPanel, scanSlot, scanInput, scanConnect, scanRetry, scanMsg, switchLine, delStatus, linkMsg = false;

  const format = c => c.replace(/(.{4})(?=.)/g, "$1-");
  const clock = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const folder = p => p.replace(/[^/]*$/, "");
  const syncLink = c => location.origin + folder(location.pathname) + "index.html#sync=" + c.replace(/-/g, "");

  // ── camera: BarcodeDetector only (no library); other browsers use the phone's camera app ──
  const camOk = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.BarcodeDetector);
  /** a decoded text counts when it is a bare code, or a link into this site's folder with #sync=<code> */
  function codeFrom(text) {
    const s = String(text || "").trim(), RE = /^[A-Z2-9]{16}$/;
    const bare = s.toUpperCase().replace(/-/g, "");
    if (/^[A-Za-z0-9-]+$/.test(s) && RE.test(bare)) return bare;
    try {
      const u = new URL(s), m = /^#sync=([A-Za-z0-9-]+)$/.exec(u.hash);
      if (m && folder(u.pathname) === folder(location.pathname) && RE.test(m[1].toUpperCase().replace(/-/g, ""))) return m[1].toUpperCase().replace(/-/g, "");
    } catch (e) { /* not a link */ }
    return null;
  }
  function errKind(e) {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "denied";
    if (n === "NotFoundError" || n === "OverconstrainedError" || n === "DevicesNotFoundError") return "nocamera";
    if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "busy";
    return "other";
  }
  function startCamera(slot, onCode, onError) {
    const video = el("video", { class: "syncvideo", playsinline: "", muted: "", autoplay: "" });
    video.muted = true;
    slot.replaceChildren(video);
    let stopped = false, stream = null, iv = null;
    const stop = () => {
      stopped = true; clearInterval(iv);
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null; video.srcObject = null; slot.replaceChildren();
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(s => {
      if (stopped) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; video.srcObject = s;
      const p = video.play(); if (p && p.catch) p.catch(() => {});
      let det; try { det = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { stop(); onError("other"); return; }
      let busy = false;
      iv = setInterval(async () => {
        if (busy || stopped) return;
        busy = true;
        try {
          for (const b of await det.detect(video)) { const c = codeFrom(b.rawValue); if (c && !stopped) { stop(); onCode(c); break; } }
        } catch (e) { /* a frame that cannot be read: try the next */ }
        busy = false;
      }, 150);
    }, e => { if (!stopped) { stop(); onError(errKind(e)); } });
    return { stop };
  }
  function stopScan() { if (scanner) { const s = scanner; scanner = null; s.stop(); } }

  // ── QR code ──────────────────────────────────────────────────────────────────────────
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    if (!qrLoading) qrLoading = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = QR_SRC;
      s.onload = () => (window.qrcode ? ok() : no(new Error("qrcode")));
      s.onerror = () => { qrLoading = null; no(new Error("qrcode")); };
      document.head.appendChild(s);
    });
    return qrLoading;
  }
  function qrSvg(text) {
    const qr = qrcode(0, "M"); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, size = n + quiet * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    const svg = document.createElementNS(SVG_NS, "svg");
    for (const [k, v] of [["viewBox", `0 0 ${size} ${size}`], ["width", "200"], ["height", "200"], ["role", "img"], ["aria-label", "QR-kode til synkronisering"]]) svg.setAttribute(k, v);
    const bg = document.createElementNS(SVG_NS, "rect");
    bg.setAttribute("width", String(size)); bg.setAttribute("height", String(size)); bg.setAttribute("fill", "#ffffff");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "#000000"); path.setAttribute("shape-rendering", "crispEdges");
    svg.append(bg, path);
    return svg;
  }

  // ── button ────────────────────────────────────────────────────────────────────────────
  // "synced" = the last attempt succeeded and this code has been synced at least once (a code alone is not enough)
  const syncedOk = () => PD3Sync.connected() && PD3Sync.lastSync() > 0 && !PD3Sync.failed();
  function updateButton() {
    const on = syncedOk(), news = PD3Sync.pending(), label = t(news ? "sync.btn.new" : on ? "sync.btn.on" : "sync.btn");
    btn.title = label; btn.setAttribute("aria-label", label);
    const txt = btn.querySelector(".syncbtn-t"); if (txt) txt.textContent = t("sync.btn");
    btn.classList.toggle("on", on);
    btn.classList.toggle("news", news);
  }
  function statusNode() {
    const last = PD3Sync.lastSync();
    if (PD3Sync.failed()) return bi("Ingen forbindelse. Prøv igen.", "No connection. Try again.");
    return last ? bi("Synkroniseret · sidst " + clock(last), "Synced · last " + clock(last)) : bi("Ikke synkroniseret endnu", "Not synced yet");
  }
  let retryBtn = null, shownSynced = false;
  function refreshStatus() {
    if (delStatus && delStatus.isConnected) delStatus.replaceChildren(statusNode());
    if (retryBtn && retryBtn.isConnected) retryBtn.hidden = !(PD3Sync.failed() || !PD3Sync.lastSync());
  }

  // ── Del ──────────────────────────────────────────────────────────────────────────────
  function createView() {
    const make = el("button", { type: "button", class: "btn solid" }, bi("Opret kode", "Create code"));
    make.addEventListener("click", () => { make.disabled = true; PD3Sync.create().then(() => { updateButton(); renderDel(); }); });
    return el("div", { class: "syncview" },
      bi("Del dit fremskridt med din anden enhed. Den anden enhed scanner QR-koden.", "Share your progress with your other device. The other device scans the QR code.", "p"),
      make,
      el("p", { class: "syncsmall" }, bi("Fremskridtet gemmes også på en server under koden. Kun den, der har koden, kan hente det.", "Your progress is also stored on a server under the code. Only someone with the code can fetch it.")));
  }
  function connectedView() {
    const code = PD3Sync.code();
    shownSynced = PD3Sync.lastSync() > 0;
    delStatus = el("p", { class: "syncmsg", role: "status" }, statusNode());
    retryBtn = el("button", { type: "button", class: "btn", hidden: !(PD3Sync.failed() || !shownSynced) }, bi("Prøv igen", "Try again"));
    retryBtn.addEventListener("click", () => { retryBtn.disabled = true; PD3Sync.syncNow().then(() => { retryBtn.disabled = false; updateButton(); refreshStatus(); }); });
    if (!shownSynced) {   // the code is shown only after the first sync for it succeeded
      return el("div", { class: "syncview" }, bi("Koden er oprettet, men er ikke synkroniseret endnu.", "The code is created, but not synced yet.", "p"), delStatus, el("div", { class: "syncrow" }, retryBtn),
        el("div", { class: "syncfoot" }, disconnectButton()));
    }
    const card = el("div", { class: "syncqr" });
    loadQr().then(() => card.append(qrSvg(syncLink(code))), () => {});
    const copy = el("button", { type: "button", class: "btn" }, bi("Kopiér kode", "Copy code"));
    copy.addEventListener("click", () => {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(PD3Sync.code()).then(() => {
        delStatus.replaceChildren(bi("Koden er kopieret.", "Code copied."));
        clearTimeout(copyTimer); copyTimer = setTimeout(refreshStatus, 2500);
      }, () => {});
    });
    return el("div", { class: "syncview" },
      bi("Scan QR-koden med kameraet på din anden enhed.", "Scan the QR code with the camera on your other device.", "p"),
      card, el("code", { class: "synccode" }, code), delStatus, el("div", { class: "syncrow" }, copy, retryBtn), el("div", { class: "syncfoot" }, disconnectButton()));
  }
  function disconnectButton() {
    const dis = el("button", { type: "button", class: "btn quiet" }, bi("Afbryd", "Disconnect"));
    dis.addEventListener("click", () => {
      const yes = el("button", { type: "button", class: "btn solid" }, bi("Afbryd", "Disconnect"));
      const no = el("button", { type: "button", class: "btn quiet" }, bi("Annullér", "Cancel"));
      const box = el("div", { class: "syncconfirm", role: "group" },
        bi("Afbryd synkronisering på denne enhed? Dit fremskridt bliver her.", "Disconnect sync on this device? Your progress stays here.", "p"),
        el("div", { class: "syncrow" }, yes, no));
      const back = () => { box.replaceWith(dis); dis.focus(); };
      no.addEventListener("click", back);
      yes.addEventListener("click", () => { PD3Sync.disconnect(); updateButton(); renderDel(); });
      box.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); back(); } });
      dis.replaceWith(box); no.focus();
    });
    return dis;
  }
  function renderDel() { delPanel.replaceChildren(PD3Sync.connected() ? connectedView() : createView()); }

  // ── Scan ─────────────────────────────────────────────────────────────────────────────
  const joinMsg = r => r === "notfound" ? bi("Koden findes ikke.", "That code doesn't exist.") : bi("Ingen forbindelse. Prøv igen.", "No connection. Try again.");
  function camMsg(kind) {
    if (kind === "denied") return bi("Kameraet er blokeret. Giv adgang i browserens indstillinger, eller skriv koden.", "The camera is blocked. Allow it in the browser settings, or type the code.");
    if (kind === "nocamera") return bi("Der er intet kamera. Skriv koden.", "No camera found. Type the code.");
    if (kind === "busy") return bi("Kameraet bruges af en anden app.", "Another app is using the camera.");
    return bi("Kameraet kunne ikke startes. Skriv koden.", "The camera couldn't start. Type the code.");
  }
  const setMsg = node => { scanMsg.replaceChildren(...(node ? [node] : [])); };
  function buildScan() {
    scanSlot = el("div", { class: "scanslot" });
    switchLine = el("p", { class: "syncsmall", hidden: true }, bi("Denne enhed skifter fra sin nuværende kode.", "This device switches from its current code."));
    scanInput = el("input", { type: "text", class: "syncinput", placeholder: "XXXX-XXXX-XXXX-XXXX", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", "aria-label": "Synkode · Sync code" });
    scanConnect = el("button", { type: "button", class: "btn solid" }, bi("Forbind", "Connect"));
    scanRetry = el("button", { type: "button", class: "btn", hidden: true }, bi("Prøv igen", "Try again"));
    scanMsg = el("p", { class: "syncmsg", role: "status" });
    scanInput.addEventListener("keydown", e => { if (e.key === "Enter") scanConnect.click(); });
    scanConnect.addEventListener("click", () => {
      if (!/[a-z0-9]/i.test(scanInput.value)) { setMsg(bi("Skriv koden først.", "Type the code first.")); scanInput.focus(); return; }
      stopScan(); scanConnect.disabled = true; setMsg(null);
      PD3Sync.join(scanInput.value).then(r => {
        if (r === "ok") { setMsg(bi("Forbundet. Siden genindlæses …", "Connected. Reloading the page …")); location.reload(); return; }
        scanConnect.disabled = false; scanRetry.hidden = !camOk(); setMsg(joinMsg(r));
      });
    });
    scanRetry.addEventListener("click", startScan);
    return el("div", { class: "syncview" }, scanSlot,
      el("p", { class: "syncsmall" }, camOk()
        ? bi("Ret kameraet mod QR-koden på din anden enhed, eller skriv koden.", "Point the camera at the QR code on your other device, or type the code.")
        : bi("Åbn kameraet på din telefon, og ret det mod QR-koden. Eller skriv koden her.", "Open the camera on your phone and point it at the QR code. Or type the code here.")),
      switchLine, scanInput, el("div", { class: "syncrow" }, scanConnect, scanRetry), scanMsg);
  }
  function startScan() {
    stopScan(); setMsg(null); scanRetry.hidden = true;
    if (!camOk()) return;
    scanner = startCamera(scanSlot, code => {
      scanner = null; scanInput.value = format(code);
      setMsg(bi("Kode fundet. Tryk Forbind.", "Code found. Press Connect.")); scanConnect.focus();
    }, kind => { scanner = null; setMsg(camMsg(kind)); scanRetry.hidden = false; });
  }

  // ── popup ────────────────────────────────────────────────────────────────────────────
  // one view at a time: the question (menu), "del" = Send herfra, "scan" = Hent hertil
  function select(name, quiet) {
    tab = name;
    menuEl.hidden = name !== "menu"; backBtn.hidden = name === "menu";
    for (const n of ["del", "scan"]) panels[n].hidden = n !== name;
    if (name !== "scan") stopScan();
    if (name === "del") renderDel();
    if (name === "scan") { switchLine.hidden = !PD3Sync.connected(); if (!quiet && !scanner) startScan(); }
  }
  function place() {
    const wide = matchMedia("(min-width: 641px)").matches, r = btn.getBoundingClientRect();
    const bar = document.querySelector(".topbar"), top = Math.max(8, (wide || !bar ? r.bottom : bar.getBoundingClientRect().bottom) + 8);
    pop.style.top = top + "px";
    pop.style.maxHeight = Math.max(160, innerHeight - top - 16) + "px";
    pop.style.right = wide ? Math.max(8, Math.round(innerWidth - r.right)) + "px" : "";
  }
  function open(name, preset) {
    if (preset) { scanInput.value = format(preset); setMsg(bi("Tryk Forbind for at hente fremskridtet.", "Press Connect to fetch the progress.")); }
    pop.hidden = false; place();
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("keydown", onKey); document.addEventListener("pointerdown", onDown); addEventListener("resize", place);
    select(name, !!preset);
    (name === "menu" ? tabs.scan : backBtn).focus();
  }
  function close(refocus) {
    if (pop.hidden) return;
    stopScan(); pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); removeEventListener("resize", place);
    if (refocus) btn.focus();
  }
  const onKey = e => { if (e.key === "Escape" && !e.defaultPrevented) close(true); };
  const onDown = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(false); };
  function build() {
    const x = el("button", { type: "button", class: "btn quiet" }, bi("Luk", "Close"));
    x.addEventListener("click", () => close(true));
    const choice = (n, cls, da, en) => {
      const c = tabs[n] = el("button", { type: "button", id: "syncTab-" + n, class: "btn " + cls }, bi(da, en));
      c.addEventListener("click", () => { select(n, false); backBtn.focus(); });
      return c;
    };
    menuEl = el("div", { class: "syncview", id: "syncMenu" },
      bi("Brug de samme ord på telefon og computer.", "Use the same words on phone and computer.", "p"),
      choice("scan", "solid", "Hent hertil", "Bring my progress to this device"), choice("del", "", "Send herfra", "Send from this device to another"));
    backBtn = el("button", { type: "button", class: "btn quiet syncback" }, bi("Tilbage", "Back"));
    backBtn.addEventListener("click", () => { select("menu"); tabs.scan.focus(); });
    const steps = el("ol", { class: "syncsteps" },
      el("li", null, bi("Åbn siden på den gamle enhed.", "Open the page on the old device.")),
      el("li", null, bi("Tryk Flyt fremskridt, så Send herfra.", "Tap Flyt fremskridt, then Send herfra.")),
      el("li", null, camOk() ? bi("Scan QR-koden her, eller skriv koden.", "Scan the QR code here, or type the code.")
        : bi("Scan QR-koden med telefonens kamera, eller skriv koden.", "Scan the QR code with your phone's camera, or type the code.")));
    delPanel = panels.del = el("div", { id: "syncPanel-del" });
    panels.scan = el("div", { id: "syncPanel-scan", hidden: true }, steps, buildScan());
    pop = el("div", { class: "syncpop sheet", role: "dialog", "aria-labelledby": "syncTitle", hidden: true },
      el("div", { class: "synchead" }, el("h2", { id: "syncTitle" }, bi("Flyt fremskridt", "Move progress")), x), backBtn, menuEl, delPanel, panels.scan);
    document.body.append(pop);
  }

  // ── note: new progress from the other device ────────────────────────────────────────
  function showNote() {
    const want = PD3Sync.pending();
    if (!want) { if (noteEl) { noteEl.remove(); noteEl = null; } return; }
    if (noteEl) return;
    const go = el("button", { type: "button", class: "btn solid" }, bi("Opdatér siden", "Reload page"));
    const later = el("button", { type: "button", class: "btn quiet" }, bi("Senere", "Later"));
    go.addEventListener("click", () => { go.disabled = true; PD3Sync.applyPending(); });
    later.addEventListener("click", () => { PD3Sync.dismissPending(); btn.focus({ preventScroll: true }); });
    noteEl = el("div", { class: "syncnote sheet", role: "status" }, bi("Nyt fremskridt fra din anden enhed.", "New progress from your other device.", "p"), el("div", { class: "syncrow" }, go, later));
    // in normal flow, directly under the top bar: it pushes the page down while it shows and covers nothing
    const bar = document.querySelector(".topbar");
    if (bar) bar.after(noteEl); else document.body.prepend(noteEl);
  }

  // ── mount ────────────────────────────────────────────────────────────────────────────
  build();
  btn = el("button", { type: "button", class: "iconbtn syncbtn", "aria-haspopup": "dialog", "aria-expanded": "false" });
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 9A8.5 8.5 0 0 0 5.2 6.2L3 8.5"/><path d="M3 3.5v5h5"/><path d="M3.5 15a8.5 8.5 0 0 0 15.3 2.8L21 15.5"/><path d="M21 20.5v-5h-5"/></svg>';
  btn.append(el("span", { class: "syncbtn-t" }));
  themeBtn.before(btn);
  updateButton();
  // connected: straight to this device's code and status; else the question
  const first = () => (PD3Sync.connected() ? "del" : "menu");
  btn.addEventListener("click", () => { if (pop.hidden) open(first(), null); else close(true); });
  addEventListener("pagehide", stopScan);
  PD3Sync.onState(() => {
    updateButton(); refreshStatus(); showNote(); footers();
    if (!pop.hidden && tab === "del" && PD3Sync.connected() && shownSynced !== (PD3Sync.lastSync() > 0)) renderDel();
  });
  // the pages add their own strings and draw their footers after this file runs
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", footers); else setTimeout(footers, 0);
  const link = PD3Sync.pendingLink();
  if (link) open("scan", link);
  // the page's introduction opens "Hent hertil" itself, and is not shown over a sync link
  window.PD3SyncUI = { link: !!link, open: view => open(view === "get" ? "scan" : view, null) };
})();
