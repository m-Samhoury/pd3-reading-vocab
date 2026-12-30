// Unit test for the pd3-sync server: merge rules (lambda/merge.mjs) and the handler (lambda/index.mjs with memoryStorage).
// Run: node sync/test-merge.mjs   Prints one ok/FAIL line per check, exit 1 on any failure.
import assert from "node:assert/strict";
import { KEYS, SHAPES, merge, sanitize, ruleFor } from "./lambda/merge.mjs";
import { createHandler } from "./lambda/index.mjs";
import { memoryStorage } from "./mock-server.mjs";

let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log("ok   " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n     " + String(e.message).split("\n").slice(0, 6).join("\n     "));
  }
}

const snap = (keys) => ({ v: 1, keys });
const rec = (e = {}, r = {}) => ({ e, r });
const oral = (e) => snap({ "pd3.oral.v1": rec(e) });
const rating = (d, r) => ({ d, r });
const ent = (stamp, value) => [stamp, value];
const E = (m, key) => (m.keys[key] ? m.keys[key].e : {});

// ---- sanitize
await check("null stored: merge(null, x) is sanitized x (AC-4)", () => {
  const x = oral({ q1: ent(5, { ratings: [rating("2026-12-01", "k")] }) });
  assert.deepEqual(merge(null, x), sanitize(x));
  assert.deepEqual(merge(null, x), x);
});
await check("unknown keys dropped: mbp, theme, lang, klip, study (AC-3)", () => {
  const bad = ["mbp.v1.progress", "pd3.theme", "pd3.lang", "pd3.klip.v1", "pd3.study.v1", "other.key", "__proto__"];
  const keys = {};
  for (const k of bad) keys[k] = rec({ _: ent(1, "x") });
  keys["pd3.oral.en"] = rec({ _: ent(1, "1") });
  const out = merge(null, snap(keys));
  assert.deepEqual(Object.keys(out.keys), ["pd3.oral.en"]);
  assert.deepEqual(Object.keys(merge(snap(keys), null).keys), ["pd3.oral.en"]);
});
await check("garbage becomes {v:1, keys:{}}", () => {
  for (const g of ["x", [], {}, { v: 2 }, null, undefined, 5, { v: 1, keys: [] }, { v: 2, keys: { "pd3.oral.en": rec({ _: ent(1, "1") }) } }]) {
    assert.deepEqual(sanitize(g), { v: 1, keys: {} });
    assert.deepEqual(merge(g, g), { v: 1, keys: {} });
  }
});
await check("bad ids and stamps dropped (__proto__, constructor, prototype, NaN, negative, wrong form)", () => {
  const e = JSON.parse('{"__proto__": [1, {"ratings": []}], "constructor": [1, {"ratings": []}], "prototype": [1, {"ratings": []}],'
    + ' "neg": [-1, {"ratings": []}], "nan": [null, {"ratings": []}], "str": ["1", {"ratings": []}], "three": [1, {"ratings": []}, 2], "one": [1],'
    + ' "bare": {"ratings": []}, "ok": [0, {"ratings": []}]}');
  const out = sanitize(oral(e));
  assert.deepEqual(Object.keys(E(out, "pd3.oral.v1")), ["ok"]);
  assert.equal(Object.getPrototypeOf(E(out, "pd3.oral.v1")), Object.prototype);
});
await check("value shapes per key: wrong shapes dropped, right ones kept", () => {
  const cases = [
    ["pd3.oral.v1", "q", { ratings: "x" }, { ratings: [] }],
    ["pd3-oral-vocab:known:v1", "w", "true", true],
    ["pd3.oral.en", "_", 1, "1"],
    ["pd3.pres.v1", "doc", { text: "a", chunks: [1] }, { text: "a", chunks: ["a"] }],
    ["pd3.pres.v1", "round", [], null],
    ["pd3.pres.v1", "round", 5, { i: 1 }],
    ["pd3.pres.v1", "draft", 5, "text"],
    ["pd3.pres.v1", "sec", "1", 3],
    ["pd3.pres.v1", "m:Et stykke: med kolon", "maybe", "kan"],
    ["pd3.pres.v1", "d:2026-12-01", false, true],
    ["pd3.flash.v1", "c:fordi", [], { seen: 1 }],
    ["pd3.flash.v1", "settings", null, { deck: "t1" }],
    ["pd3.test.v1", "h:100", { ts: 99 }, { ts: 100 }],
    ["pd3.test.v1", "h:abc", { ts: NaN }, { ts: 100 }],
    ["pd3.test.v1", "w:x", "x", { seen: 1, wrong: 0 }],
    ["pd3.idag.v1", "written", "12. dec", "2026-12-12"],
    ["pd3.idag.v1", "oral", 5, null],
    ["pd3.idag.v1", "s:2026-12-01", "yes", true]
  ];
  for (const [key, id, bad, good] of cases) {
    const badKey = id === "h:abc" ? good : bad;
    if (id !== "h:abc") assert.deepEqual(E(sanitize(snap({ [key]: rec({ [id]: ent(1, bad) }) })), key), {}, `${key} ${id} bad`);
    if (id === "h:abc") assert.deepEqual(E(sanitize(snap({ [key]: rec({ [id]: ent(1, good) }) })), key), {}, `${key} ${id} not a number`);
    else assert.deepEqual(E(sanitize(snap({ [key]: rec({ [id]: ent(1, good) }) })), key), { [id]: ent(1, good) }, `${key} ${id} good`);
    void badKey;
  }
  assert.ok(SHAPES.history({ ts: 1 }) && !SHAPES.history({}));
  assert.deepEqual(E(sanitize(snap({ "pd3.pres.v1": rec({ round: ent(1, null), draft: ent(1, null), "m:x": ent(1, null) }) })), "pd3.pres.v1"),
    { draft: ent(1, null), "m:x": ent(1, null), round: ent(1, null) });
});
await check("rating items that are not {d: string, r: string} are dropped from the entry", () => {
  const out = sanitize(oral({ q: ent(1, { ratings: [rating("2026-12-01", "k"), { d: 1, r: "k" }, "x", null, { d: "a" }], note: 5 }) }));
  assert.deepEqual(E(out, "pd3.oral.v1").q, ent(1, { ratings: [rating("2026-12-01", "k")], note: 5 }));
});
await check("presdoc with text '' and chunks [] is accepted and wins by stamp", () => {
  const k = "pd3.pres.v1";
  const full = snap({ [k]: rec({ doc: ent(10, { text: "Hej verden", chunks: ["Hej", "verden"] }) }) });
  const cleared = snap({ [k]: rec({ doc: ent(20, { text: "", chunks: [] }) }) });
  assert.deepEqual(E(merge(full, cleared), k).doc, ent(20, { text: "", chunks: [] }));
  assert.deepEqual(E(merge(cleared, full), k).doc, ent(20, { text: "", chunks: [] }));
});
await check("round null and round object are both accepted", () => {
  const k = "pd3.pres.v1";
  assert.deepEqual(E(merge(null, snap({ [k]: rec({ round: ent(1, null) }) })), k).round, ent(1, null));
  assert.deepEqual(E(merge(null, snap({ [k]: rec({ round: ent(1, { a: 1 }) }) })), k).round, ent(1, { a: 1 }));
});
await check("every entry id resolves through the KEYS lookup (exact, longest prefix, *); no rule: dropped", () => {
  assert.deepEqual(ruleFor("pd3.pres.v1", "doc"), ["lww", "presdoc"]);
  assert.deepEqual(ruleFor("pd3.pres.v1", "m:Hej: du"), ["lww", "mark"]);
  assert.deepEqual(ruleFor("pd3.pres.v1", "d:2026-12-01"), ["keep", "true"]);
  assert.equal(ruleFor("pd3.pres.v1", "zzz"), null);
  assert.equal(ruleFor("pd3.flash.v1", "c"), null);
  assert.deepEqual(ruleFor("pd3.oral.v1", "anything"), ["log", "ratings"]);
  assert.deepEqual(ruleFor("pd3.oral.en", "_"), ["lww", "string"]);
  assert.equal(ruleFor("pd3.oral.en", "x"), null);
  assert.equal(ruleFor("nope", "x"), null);
  assert.deepEqual(ruleFor("pd3.test.v1", "w:7"), ["most", "object"]);
  const out = sanitize(snap({ "pd3.flash.v1": rec({ "c:a": ent(1, { seen: 1 }), "x:a": ent(1, { seen: 1 }), settings: ent(1, {}) }) }));
  assert.deepEqual(Object.keys(E(out, "pd3.flash.v1")), ["c:a", "settings"]);
  for (const key of Object.keys(KEYS)) assert.ok(Object.keys(KEYS[key].rules).length > 0);
});

// ---- rules
await check("log: union with duplicates (multiset max), sorted by day, same (d, r) on both sides is one rating", () => {
  const a = oral({ q: ent(5, { ratings: [rating("2026-12-02", "k"), rating("2026-12-02", "k"), rating("2026-12-03", "n")] }) });
  const b = oral({ q: ent(9, { ratings: [rating("2026-12-01", "k"), rating("2026-12-02", "k"), rating("2026-12-03", "n"), rating("2026-12-03", "k")] }) });
  const m = E(merge(a, b), "pd3.oral.v1").q;
  assert.equal(m[0], 9);
  assert.deepEqual(m[1].ratings, [rating("2026-12-01", "k"), rating("2026-12-02", "k"), rating("2026-12-02", "k"), rating("2026-12-03", "n"), rating("2026-12-03", "k")]);
  const one = oral({ q: ent(5, { ratings: [rating("2026-12-02", "k")] }) });
  assert.equal(E(merge(one, one), "pd3.oral.v1").q[1].ratings.length, 1);
});
await check("log: stored's order first within a day; other fields from the newer stamp (tie: stored); cap 30", () => {
  const a = oral({ q: ent(5, { ratings: [rating("2026-12-01", "k")], x: "a" }) });
  const b = oral({ q: ent(5, { ratings: [rating("2026-12-01", "n")], x: "b" }) });
  const m = E(merge(a, b), "pd3.oral.v1").q[1];
  assert.deepEqual(m.ratings, [rating("2026-12-01", "k"), rating("2026-12-01", "n")]);
  assert.equal(m.x, "a");
  assert.equal(E(merge(a, oral({ q: ent(6, { ratings: [], x: "b" }) })), "pd3.oral.v1").q[1].x, "b");
  const day = (i) => "2026-11-" + String(i).padStart(2, "0");
  const many = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => rating(day(from + i), "k"));
  const big = E(merge(oral({ q: ent(1, { ratings: many(1, 20) }) }), oral({ q: ent(2, { ratings: many(15, 29) }) })), "pd3.oral.v1").q[1].ratings;
  assert.equal(big.length, 29);
  const capped = E(merge(oral({ q: ent(1, { ratings: many(1, 28) }) }), oral({ q: ent(2, { ratings: [rating("2026-12-05", "k"), rating("2026-12-06", "k"), rating("2026-12-07", "k")] }) })), "pd3.oral.v1").q[1].ratings;
  assert.equal(capped.length, 30);
  assert.equal(capped[29].d, "2026-12-07");
  assert.equal(capped[0].d, day(2));
});
const flash = (e, r) => snap({ "pd3.flash.v1": rec(e, r) });
await check("most: higher seen wins; tie: larger stamp; tie: stored", () => {
  const k = "pd3.flash.v1";
  const get = (a, b) => E(merge(flash({ "c:x": a }), flash({ "c:x": b })), k)["c:x"];
  assert.deepEqual(get(ent(5, { seen: 3, n: "a" }), ent(1, { seen: 4, n: "b" })), ent(1, { seen: 4, n: "b" }));
  assert.deepEqual(get(ent(1, { seen: 4, n: "a" }), ent(9, { seen: 3, n: "b" })), ent(1, { seen: 4, n: "a" }));
  assert.deepEqual(get(ent(1, { seen: 3, n: "a" }), ent(2, { seen: 3, n: "b" })), ent(2, { seen: 3, n: "b" }));
  assert.deepEqual(get(ent(2, { seen: 3, n: "a" }), ent(1, { seen: 3, n: "b" })), ent(2, { seen: 3, n: "a" }));
  assert.deepEqual(get(ent(2, { seen: 3, n: "a" }), ent(2, { seen: 3, n: "b" })), ent(2, { seen: 3, n: "a" }));
  assert.deepEqual(get(ent(2, { n: "a" }), ent(1, { seen: 1, n: "b" })), ent(1, { seen: 1, n: "b" }));
  const t = (a, b) => E(merge(snap({ "pd3.test.v1": rec({ "w:x": a }) }), snap({ "pd3.test.v1": rec({ "w:x": b }) })), "pd3.test.v1")["w:x"];
  assert.deepEqual(t(ent(1, { seen: 2, wrong: 1 }), ent(2, { seen: 5, wrong: 1 })), ent(2, { seen: 5, wrong: 1 }));
});
await check("lww: newer stamp wins; tie: stored; tie: non-null beats null", () => {
  const k = "pd3.oral.en";
  const get = (a, b) => E(merge(snap({ [k]: rec({ _: a }) }), snap({ [k]: rec({ _: b }) })), k)._;
  assert.deepEqual(get(ent(1, "0"), ent(2, "1")), ent(2, "1"));
  assert.deepEqual(get(ent(3, "0"), ent(2, "1")), ent(3, "0"));
  assert.deepEqual(get(ent(2, "0"), ent(2, "1")), ent(2, "0"));
  const i = "pd3.idag.v1";
  const o = (a, b) => E(merge(snap({ [i]: rec({ oral: a }) }), snap({ [i]: rec({ oral: b }) })), i).oral;
  assert.deepEqual(o(ent(0, null), ent(0, "2026-12-20")), ent(0, "2026-12-20"));
  assert.deepEqual(o(ent(0, "2026-12-20"), ent(0, null)), ent(0, "2026-12-20"));
  assert.deepEqual(o(ent(5, "2026-12-20"), ent(6, null)), ent(6, null));
  assert.deepEqual(o(ent(7, "2026-12-20"), ent(6, "2026-12-21")), ent(7, "2026-12-20"));
});
await check("an edit stamped previous + 1 beats the value it replaced even when that stamp is after the device clock", () => {
  const k = "pd3.oral.en";
  const future = 4102444800000;
  const edit = ent(future + 1, "1");
  assert.deepEqual(E(merge(snap({ [k]: rec({ _: ent(future, "0") }) }), snap({ [k]: rec({ _: edit }) })), k)._, edit);
});
await check("known: false newer beats true; true newer beats false", () => {
  const k = "pd3-oral-vocab:known:v1";
  const m = merge(snap({ [k]: rec({ a: ent(1, true), b: ent(5, false) }) }), snap({ [k]: rec({ a: ent(2, false), b: ent(6, true) }) }));
  assert.deepEqual(E(m, k), { a: ent(2, false), b: ent(6, true) });
});
await check("keep: stored value, larger stamp; entries on only one side kept", () => {
  const k = "pd3.idag.v1";
  const m = merge(snap({ [k]: rec({ "s:2026-12-01": ent(1, true) }) }), snap({ [k]: rec({ "s:2026-12-01": ent(9, true), "s:2026-12-02": ent(3, true) }) }));
  assert.deepEqual(E(m, k), { "s:2026-12-01": ent(9, true), "s:2026-12-02": ent(3, true) });
});
await check("keep caps: h: 100 by numeric ts, s: 100, d: 60", () => {
  const hist = {};
  for (let ts = 1; ts <= 150; ts++) hist["h:" + ts * 7] = ent(1, { ts: ts * 7 });
  hist["h:9999"] = ent(1, { ts: 9999 });
  const m = merge(null, snap({ "pd3.test.v1": rec(hist) }));
  const ids = Object.keys(E(m, "pd3.test.v1"));
  assert.equal(ids.length, 100);
  assert.ok(ids.includes("h:9999") && ids.includes("h:1050") && !ids.includes("h:7") && !ids.includes("h:350"), "numeric not string order");
  const days = (n, m0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-${String(m0 + Math.floor(i / 28)).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`, ent(1, true)]));
  const s = {};
  for (const [id, v] of Object.entries(days(120, 1))) s["s:" + id] = v;
  const mi = E(merge(snap({ "pd3.idag.v1": rec(s) }), null), "pd3.idag.v1");
  assert.equal(Object.keys(mi).length, 100);
  assert.ok(!("s:2026-01-01" in mi) && ("s:2026-05-04" in mi));
  const d = {};
  for (const [id, v] of Object.entries(days(80, 1))) d["d:" + id] = v;
  const md = E(merge(null, snap({ "pd3.pres.v1": rec(d) })), "pd3.pres.v1");
  assert.equal(Object.keys(md).length, 60);
  assert.ok(!("d:2026-01-01" in md) && ("d:2026-03-24" in md));
});
await check("resets: entries <= reset dropped on both sides, later kept, larger reset kept, disallowed prefix ignored", () => {
  const k = "pd3.flash.v1";
  const stored = flash({ "c:old": ent(100, { seen: 2 }), "c:edge": ent(200, { seen: 1 }), settings: ent(50, { deck: "t1" }) }, { "c:": 200 });
  const inc = flash({ "c:new": ent(201, { seen: 1 }), "c:old2": ent(150, { seen: 9 }) }, { "c:": 120, "x:": 999, settings: 999 });
  const m = merge(stored, inc);
  assert.deepEqual(Object.keys(E(m, k)), ["c:new", "settings"]);
  assert.deepEqual(m.keys[k].r, { "c:": 200 });
  const m2 = merge(flash({ "c:a": ent(150, { seen: 1 }) }, {}), flash({}, { "c:": 150 }));
  assert.deepEqual(E(m2, k), {});
  assert.deepEqual(m2.keys[k].r, { "c:": 150 });
  const t = merge(snap({ "pd3.test.v1": rec({ "h:5": ent(5, { ts: 5 }), "w:a": ent(5, { seen: 1 }) }, { "h:": 5 }) }), null);
  assert.deepEqual(Object.keys(E(t, "pd3.test.v1")), ["w:a"]);
  const nr = merge(flash({ "c:a": ent(1, { seen: 1 }) }, { "c:": 5 }), null);
  assert.deepEqual(E(nr, k), {});
});
await check("joiner baseline: stored r['c:'] = T keeps incoming cards stamped after T, drops stamp 0 or <= T", () => {
  const k = "pd3.flash.v1";
  const T = 1000;
  const m = merge(flash({}, { "c:": T }), flash({ "c:keep": ent(T + 1, { seen: 1 }), "c:zero": ent(0, { seen: 1 }), "c:eq": ent(T, { seen: 1 }), settings: ent(0, { deck: "t2" }) }));
  assert.deepEqual(Object.keys(E(m, k)), ["c:keep", "settings"]);
});
await check("two offline devices: every rating, card and day of both is present (AC-4)", () => {
  const S = snap({
    "pd3.oral.v1": rec({ q1: ent(1, { ratings: [rating("2026-12-01", "k")] }) }),
    "pd3.flash.v1": rec({ "c:x": ent(1, { seen: 1 }), "c:y": ent(1, { seen: 1 }), settings: ent(1, { deck: "t1" }) }),
    "pd3.pres.v1": rec({ "d:2026-12-01": ent(1, true) })
  });
  const A = snap({
    "pd3.oral.v1": rec({ q1: ent(10, { ratings: [rating("2026-12-01", "k"), rating("2026-12-05", "n")] }), q2: ent(10, { ratings: [rating("2026-12-05", "k")] }) }),
    "pd3.flash.v1": rec({ "c:x": ent(10, { seen: 2 }), "c:a": ent(10, { seen: 1 }) }),
    "pd3.pres.v1": rec({ "d:2026-12-05": ent(10, true) }),
    "pd3.idag.v1": rec({ "s:2026-12-05": ent(10, true) })
  });
  const B = snap({
    "pd3.oral.v1": rec({ q1: ent(12, { ratings: [rating("2026-12-01", "k"), rating("2026-12-06", "k")] }), q3: ent(12, { ratings: [rating("2026-12-06", "n")] }) }),
    "pd3.flash.v1": rec({ "c:y": ent(12, { seen: 3 }), "c:b": ent(12, { seen: 1 }), settings: ent(12, { deck: "t2" }) }),
    "pd3.pres.v1": rec({ "d:2026-12-06": ent(12, true) }),
    "pd3.idag.v1": rec({ "s:2026-12-06": ent(12, true) })
  });
  const m = merge(merge(S, A), B);
  assert.deepEqual(E(m, "pd3.oral.v1").q1[1].ratings, [rating("2026-12-01", "k"), rating("2026-12-05", "n"), rating("2026-12-06", "k")]);
  assert.deepEqual(Object.keys(E(m, "pd3.oral.v1")), ["q1", "q2", "q3"]);
  assert.deepEqual(Object.keys(E(m, "pd3.flash.v1")), ["c:a", "c:b", "c:x", "c:y", "settings"]);
  assert.equal(E(m, "pd3.flash.v1")["c:x"][1].seen, 2);
  assert.equal(E(m, "pd3.flash.v1")["c:y"][1].seen, 3);
  assert.deepEqual(E(m, "pd3.flash.v1").settings[1], { deck: "t2" });
  assert.deepEqual(Object.keys(E(m, "pd3.pres.v1")), ["d:2026-12-01", "d:2026-12-05", "d:2026-12-06"]);
  assert.deepEqual(Object.keys(E(m, "pd3.idag.v1")), ["s:2026-12-05", "s:2026-12-06"]);
  assert.deepEqual(merge(merge(S, B), A), m);
});
await check("merge(m, m) deep-equals m; result key order is sorted", () => {
  const m = merge(
    snap({ "pd3.pres.v1": rec({ "d:2026-12-01": ent(1, true), doc: ent(2, { text: "a", chunks: ["a"] }) }), "pd3.oral.en": rec({ _: ent(1, "1") }) }),
    snap({ "pd3.flash.v1": rec({ "c:b": ent(1, { seen: 1 }), "c:a": ent(1, { seen: 1 }) }, { "c:": 0 }), "pd3.idag.v1": rec({ oral: ent(0, "2026-12-20") }) })
  );
  assert.deepEqual(merge(m, m), m);
  assert.deepEqual(Object.keys(m.keys), [...Object.keys(m.keys)].sort());
  assert.deepEqual(Object.keys(E(m, "pd3.flash.v1")), ["c:a", "c:b"]);
  assert.deepEqual(sanitize(m), m);
});

// ---- handler
const CODE = "ABCD-EFGH-JKLM-NPQR";
const evt = (method, query, body, extra = {}) => ({ requestContext: { http: { method } }, queryStringParameters: query, body, isBase64Encoded: false, ...extra });
const body = (res) => JSON.parse(res.body);
const quiet = async (fn) => {
  const orig = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = orig;
  }
};
const payload = JSON.stringify(oral({ q: ent(1, { ratings: [rating("2026-12-01", "k")] }) }));

await check("handler: 405 on GET, 400 bad code, 400 bad JSON, 413 over cap", async () => {
  const h = createHandler(memoryStorage());
  assert.equal((await h(evt("GET", { code: CODE }, payload))).statusCode, 405);
  assert.equal((await h({ queryStringParameters: { code: CODE }, body: payload })).statusCode, 405);
  for (const bad of [undefined, "", "short", "AAAAAAAAAAAAAAA0", "AAAAAAAAAAAAAAAI", CODE + "A"]) {
    assert.equal((await h(evt("POST", bad === undefined ? {} : { code: bad }, payload))).statusCode, 400, String(bad));
  }
  assert.equal((await h(evt("POST", { code: CODE }, "{nope"))).statusCode, 400);
  assert.equal((await h(evt("POST", { code: CODE }, "x".repeat(1000001)))).statusCode, 413);
  assert.equal((await h(evt("POST", { code: CODE }, JSON.stringify({ v: 1, keys: {}, pad: "x".repeat(999900) })))).statusCode, 200);
});
await check("handler: 404 join unknown, 200 create then 200 join, lower case and dashes accepted", async () => {
  const st = memoryStorage();
  const h = createHandler(st);
  const j = await h(evt("POST", { code: CODE, join: "1" }, payload));
  assert.equal(j.statusCode, 404);
  assert.equal(st.files.size, 0);
  const c = await h(evt("POST", { code: CODE }, payload));
  assert.equal(c.statusCode, 200);
  assert.equal(c.headers["content-type"], "application/json");
  assert.deepEqual(body(c), JSON.parse(payload));
  assert.ok(st.files.has("progress/ABCDEFGHJKLMNPQR.json"));
  const other = JSON.stringify(snap({ "pd3.oral.en": rec({ _: ent(3, "1") }) }));
  const j2 = await h(evt("POST", { code: CODE.toLowerCase().replace(/-/g, ""), join: "1" }, other));
  assert.equal(j2.statusCode, 200);
  assert.deepEqual(Object.keys(body(j2).keys), ["pd3.oral.en", "pd3.oral.v1"]);
  assert.equal(c.headers["access-control-allow-origin"], undefined);
});
await check("handler: base64 body", async () => {
  const h = createHandler(memoryStorage());
  const r = await h(evt("POST", { code: CODE }, Buffer.from(payload).toString("base64"), { isBase64Encoded: true }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(body(r), JSON.parse(payload));
});
await check("handler: 412 once then success (retry), 412 three times gives 409", async () => {
  const st = memoryStorage();
  const h = createHandler(st);
  st.failNextPut(1);
  assert.equal((await h(evt("POST", { code: CODE }, payload))).statusCode, 200);
  st.failNextPut(3);
  const r = await h(evt("POST", { code: CODE }, payload));
  assert.equal(r.statusCode, 409);
  st.failNextPut(2);
  assert.equal((await h(evt("POST", { code: CODE }, payload))).statusCode, 200);
});
await check("handler: a conflicting write between get and put is re-merged (etag condition)", async () => {
  const st = memoryStorage();
  const h = createHandler(st);
  await h(evt("POST", { code: CODE }, payload));
  const orig = st.get.bind(st);
  let first = true;
  st.get = async (k) => {
    const got = await orig(k);
    if (first) {
      first = false;
      const other = JSON.parse(got.text);
      other.keys["pd3.oral.en"] = rec({ _: ent(5, "1") });
      await st.put(k, JSON.stringify(other), { ifMatch: got.etag });
    }
    return got;
  };
  const r = await h(evt("POST", { code: CODE }, JSON.stringify(snap({ "pd3-oral:lytforst:v1": rec({ _: ent(6, "1") }) }))));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(Object.keys(body(r).keys), ["pd3-oral:lytforst:v1", "pd3.oral.en", "pd3.oral.v1"]);
});
await check("handler: unreadable stored file is replaced; storage errors give 500", async () => {
  const st = memoryStorage();
  const h = createHandler(st);
  await st.put("progress/ABCDEFGHJKLMNPQR.json", "{broken", { ifNoneMatch: "*" });
  assert.equal((await h(evt("POST", { code: CODE, join: "1" }, payload))).statusCode, 200);
  assert.deepEqual(JSON.parse(st.files.get("progress/ABCDEFGHJKLMNPQR.json").text), JSON.parse(payload));
  const boom = createHandler({ get: async () => { throw new Error("down"); }, put: async () => {} });
  const r = await quiet(() => boom(evt("POST", { code: CODE }, payload)));
  assert.equal(r.statusCode, 500);
});
await check("handler: stores only allowlisted keys", async () => {
  const st = memoryStorage();
  const h = createHandler(st);
  const r = await h(evt("POST", { code: CODE }, JSON.stringify(snap({ "mbp.v1.progress": rec({ _: ent(1, "x") }), "pd3.theme": rec({ _: ent(1, "dark") }), "pd3.oral.en": rec({ _: ent(1, "1") }) }))));
  assert.deepEqual(Object.keys(body(r).keys), ["pd3.oral.en"]);
  assert.ok(!st.files.get("progress/ABCDEFGHJKLMNPQR.json").text.includes("mbp"));
});

// ── Guidet læring ──
const G = "pd3-assisted-learning:";
const two = (key, a, b) => merge(snap({ [G + key]: rec(a) }), snap({ [G + key]: rec(b) })).keys[G + key].e;
await check("guidet: all 14 keys are in the allowlist", () => {
  assert.equal(Object.keys(KEYS).filter((k) => k.startsWith(G)).length, 14);
});
await check("guidet cards: reviews of both are kept, the schedule comes from the side reviewed last", () => {
  const a = { history: [["2026-12-01", 5], ["2026-12-03", 4]], interval: 9, introduced: "2026-12-01" };
  const b = { history: [["2026-12-01", 5], ["2026-12-05", 2]], interval: 1, introduced: "2026-12-02" };
  const [at, v] = two("progress:v1", { "c:x": ent(50, a) }, { "c:x": ent(10, b) })["c:x"];
  assert.equal(at, 50);
  assert.equal(v.interval, 1);
  assert.equal(v.introduced, "2026-12-01");
  assert.deepEqual(v.history, [["2026-12-01", 5], ["2026-12-03", 4], ["2026-12-05", 2]]);
  assert.deepEqual(two("progress:v1", { "c:x": ent(5, a) }, { "c:x": ent(5, a) })["c:x"][1], a);
});
await check("guidet score lists, seen lists, trap counts and tallies are not lost", () => {
  const m = two("mock:v1", { "rows:scores": ent(1, [["2026-12-02", 3]]), "used:used": ent(1, ["p"]) }, { "rows:scores": ent(2, [["2026-12-01", 4]]), "used:used": ent(2, ["q"]) });
  assert.deepEqual(m["rows:scores"][1], [["2026-12-01", 4], ["2026-12-02", 3]]);
  assert.deepEqual(m["used:used"][1], ["p", "q"]);
  const l = two("l2b:v1", { "trap:x": ent(9, 2), "set:s": ent(9, [3, 5, "2026-12-01"]) }, { "trap:x": ent(1, 4), "set:s": ent(1, [5, 5, "2026-12-04"]) });
  assert.equal(l["trap:x"][1], 4);
  assert.deepEqual(l["set:s"][1], [5, 5, "2026-12-04"]);
  assert.deepEqual(two("grammar:v2", { "t:a": ent(9, [1, 2]) }, { "t:a": ent(1, [3, 6]) })["t:a"][1], [3, 6]);
});
await check("guidet flashcard batch: the further one wins, a reshuffle beats it, an empty state never does", () => {
  const far = { order: ["a"], done: [0, 1], cur: null }, near = { order: ["b"], done: [0], cur: null }, opened = { order: ["c"], done: [], score: {}, cur: null };
  const busy = { order: ["d"], done: [], cur: { bi: 0 } }, shuffled = { ...opened, reset: 5 };
  const win = (a, b) => two("fcbatch:v1", { "s:all": a }, { "s:all": b })["s:all"];
  assert.deepEqual(win(ent(8, near), ent(0, far)), [8, far]);
  assert.deepEqual(win(ent(8, far), ent(9, opened))[1], far);
  assert.deepEqual(win(ent(8, busy), ent(9, opened))[1], busy);
  assert.deepEqual(win(ent(8, far), ent(9, shuffled))[1], shuffled);
  assert.deepEqual(win(ent(9, shuffled), ent(3, far))[1], shuffled);
  const repeat = { order: ["a"], done: [0], cur: { bi: 1 }, reset: 7 };
  assert.deepEqual(win(ent(8, far), ent(9, repeat))[1], repeat);       // a repeated batch stays repeated
  assert.deepEqual(win(ent(8, far), ent(0, repeat))[1], far);          // but not from a device that has just connected
});
await check("guidet 2B misses: both devices' are kept, the last change to one word wins", () => {
  const m = two("l2b:v1", { "miss:a": ent(7, true), "miss:c": ent(3, true) }, { "miss:b": ent(5, true), "miss:c": ent(9, false) });
  assert.deepEqual([m["miss:a"][1], m["miss:b"][1], m["miss:c"][1]], [true, true, false]);
});
await check("guidet flashcard batches: finished ones of both devices are kept, of one half-done batch the further card", () => {
  const order = Array.from({ length: 60 }, (_, i) => "c" + String(i).padStart(2, "0"));
  const win = (a, b) => two("fcbatch:v1", { "s:all": a }, { "s:all": b })["s:all"][1];
  const at = (bi, n) => ({ bi, phase: "first", queue: [], pile: [], first: Object.fromEntries(order.slice(0, n).map((id) => [id, true])) });
  const p3 = { order, done: [2], score: { 2: { ok: 1 } }, cur: null }, p2 = { order, done: [1], score: { 1: { ok: 2 } }, cur: null };
  for (const b of [ent(9, p2), ent(0, p2)]) {
    const m = win(ent(8, p3), b);
    assert.deepEqual([...m.done].sort(), [1, 2]);
    assert.deepEqual(Object.keys(m.score).sort(), ["1", "2"]);
  }
  const small = { order, done: [], cur: at(0, 2) }, big = { order, done: [], cur: at(0, 15) };
  for (const b of [ent(0, big), ent(9, big)]) assert.equal(Object.keys(win(ent(8, small), b).cur.first).length, 15);
  assert.equal(Object.keys(win(ent(8, big), ent(0, small)).cur.first).length, 15);
  // finished on one device: the other's card in that batch is over
  assert.equal(win(ent(8, big), ent(9, { order, done: [0], cur: null })).cur, null);
  // the same cards under another batch number still count
  const moved = { order: [...order.slice(20, 40), ...order.slice(0, 20), ...order.slice(40)], done: [0], score: { 0: { ok: 7 } }, cur: null };
  const n = win(ent(8, p3), ent(9, moved));
  assert.deepEqual([n.done.length, n.done.includes(0) || n.done.includes(1)], [2, true]);
  // a repeat marks only its batch
  const repeat = { order, done: [], cur: at(2, 1), redo: { 2: 100 } };
  const r = win(ent(8, { order, done: [1, 2], cur: null }), ent(9, repeat));
  assert.deepEqual([r.done, r.cur.bi], [[1], 2]);
  assert.deepEqual(win(ent(9, repeat), ent(8, { order, done: [1, 2], cur: null })).done, [1]);
  assert.deepEqual(win(ent(8, p3), ent(8, p3)), p3);
  const shuffledOnce = { order, done: [], score: {}, cur: null, reset: 5, redo: {} };
  assert.deepEqual(win(ent(8, shuffledOnce), ent(8, shuffledOnce)), shuffledOnce);
  // at a join the result carries the stored side's marks, so its next change does not replace the selection
  const joined = win(ent(8, { order, done: [], cur: null }), ent(0, { order, done: [0, 1], score: {}, cur: null, reset: 9 }));
  assert.deepEqual([[...joined.done].sort(), joined.reset], [[0, 1], undefined]);
  // a repeat the first device left half done does not remove the joiner's finished batch
  const half = win(ent(8, repeat), ent(0, { order, done: [2], score: {}, cur: null }));
  assert.deepEqual([half.done, half.redo], [[2], repeat.redo]);
});
await check("guidet Mine ord: a deletion wins when newer; a group under another id is dropped", () => {
  const g = { id: "mine_1", name: "A", ids: ["x"] };
  assert.equal(two("mine:v1", { "g:mine_1": ent(1, g) }, { "g:mine_1": ent(2, null) })["g:mine_1"][1], null);
  assert.deepEqual(two("mine:v1", { "g:mine_2": ent(1, g) }, {}), {});
});

// ---- Ord & Fraser (PD3-19)
const ORD_KEY = "pd3-ord:progress:v1";
const word = (last, n, more = {}) => ({ box: 1, due: "2027-01-01", run: 1, seen: "2026-12-01", last, fejl: null, n, w: 0, step: 2, rs: 1, ...more });
const ord = (e) => snap({ [ORD_KEY]: rec(e) });
const both = (a, b) => {
  const ab = E(merge(ord({ "i:w": a }), ord({ "i:w": b })), ORD_KEY)["i:w"], ba = E(merge(ord({ "i:w": b }), ord({ "i:w": a })), ORD_KEY)["i:w"];
  assert.deepEqual(ab, ba);
  return ab;
};
await check("ord: the later practice day wins, whatever the stamps, and unknown fields stay", () => {
  const old = ent(900, word("2026-12-02", 9)), newer = ent(100, word("2026-12-05", 2, { box: 3, later: { x: 1 } }));
  assert.deepEqual(both(old, newer), newer);
  assert.deepEqual(both(ent(900, word(null, 0)), newer), newer);
});
await check("ord: same day, the later answer wins (a wrong retry keeps n)", () => {
  const right = ent(100, word("2026-12-05", 3)), wrong = ent(200, word("2026-12-05", 3, { box: 0, fejl: "2026-12-05" }));
  assert.deepEqual(both(right, wrong), wrong);
});
await check("ord: same day against a device that has just connected (stamp 0): the one practised more", () => {
  const more = ent(0, word("2026-12-05", 7)), less = ent(500, word("2026-12-05", 2));
  assert.deepEqual(both(more, less), more);
  assert.deepEqual(both(ent(0, word("2026-12-05", 2)), ent(500, word("2026-12-05", 7)))[0], 500);
});
await check("ord: words of one device only are kept; a value that is not an object is dropped", () => {
  const m = merge(ord({ "i:a": ent(1, word("2026-12-01", 1)), "i:bad": ent(1, 5) }), ord({ "i:b": ent(1, word("2026-12-02", 1)) }));
  assert.deepEqual(Object.keys(E(m, ORD_KEY)).sort(), ["i:a", "i:b"]);
});

await check("ord: a word's topic mark (PD3-90) goes through merging unchanged", () => {
  const marked = ent(200, word("2026-12-05", 3, { tp: { "at-soege-laege": 1767000000000, hverdag: 1767000000001 } }));
  assert.deepEqual(both(ent(100, word("2026-12-05", 3)), marked), marked);
  assert.deepEqual(both(marked, ent(900, word("2026-12-04", 9))), marked);
  assert.deepEqual(E(merge(ord({ "i:w": marked }), ord({})), ORD_KEY)["i:w"], marked);
});

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
process.exit(failed ? 1 : 0);
