// src/templates/lektier-client.js against the mock server, no browser: node lektier-api/test-client.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createMock, MOCK_CODE } from "./mock-server.mjs";

let fails = 0;
const ok = (cond, name) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };
// the address is blanked, so no test ever calls the real server
const src = readFileSync(new URL("../src/templates/lektier-client.js", import.meta.url), "utf8")
  .replace(/const LEKTIER_URL = "[^"]*"/, 'const LEKTIER_URL = ""');

const opts = { log: [] };
const { server } = createMock(opts);
await new Promise(r => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;

function load({ hook = url, code = "AAAA-BBBB-CCCC-DDDD", page = "lektier.html" } = {}) {
  const window = { PD3_LEKTIER_URL: hook };
  const PD3Sync = { enabled: () => true, code: () => code };
  window.PD3Sync = PD3Sync;
  vm.runInNewContext(src, { window, PD3Sync, location: { protocol: "http:", pathname: "/" + page }, fetch, AbortController, setTimeout, clearTimeout });
  return window.PD3Lektier;
}

const off = load({ hook: null });
ok(!off.enabled() && (await off.call("get")).error === "off" && !opts.log.length, "no URL: off, no request");
ok(load({ hook: "https://example.com/" }).enabled() === false, "the test hook takes only a local address");
ok((await load({ code: "" }).call("get")).error === "no-code" && !opts.log.length, "no code: no request (AC-2)");
const c = load();
let r = await c.call("get");
ok(r.ok && r.data.lessons.length === 0 && r.error === null, "get with the owner's code");
ok(opts.log[0].url === "/" && JSON.parse(opts.log[0].body).code === MOCK_CODE && JSON.parse(opts.log[0].body).as === "elev", "code in the body only, without dashes (AC-3)");
r = await load({ page: "lektier-laerer.html" }).call("lesson.save", { lesson: { rev: 0, date: "2027-01-04", topic: "I haven", tasks: [] } });
ok(r.ok && r.data.lesson.rev === 1, "the teacher page is laerer");
r = await c.call("lesson.save", { as: "laerer", lesson: { ...r.data.lesson, rev: 0 } });
ok(!r.ok && r.status === 409 && r.error === "conflict" && r.data.current.rev === 1, "409 comes with current");
ok((await load({ code: "ZZZZ-YYYY-XXXX-WWWW" }).call("get")).data.lessons.length === 0, "another code has its own, empty homework");
ok((await c.call("get", { code: "ZZZZYYYYXXXXWWWW" })).data.lessons.length === 1, "args cannot replace the code");
opts.down = 500;
ok((await c.call("get")).error === "down", "500: down");
opts.down = "refuse";
r = await c.call("get");
ok(!r.ok && r.error === "down" && r.status === 0, "no answer: down, never rejects (AC-6)");

const lesson = { date: "2027-01-04", tasks: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d", removed: true }],
  work: { ticks: { a: true, d: true }, texts: { b: { v1: { words: 25, sentAt: "x" }, v2: null }, c: { v1: { words: 3, sentAt: null }, v2: null } } },
  marks: {} };
ok([c.taskStatus(lesson, "a"), c.taskStatus(lesson, "b"), c.taskStatus(lesson, { id: "c" })].join() === "none,sent,started", "taskStatus");
ok(c.taskStatus({ ...lesson, marks: { b: { sentBackAt: "x" } } }, "b") === "marked", "marked");
ok(c.taskStatus({ work: { texts: { b: { v2: { sentAt: "x" } } } }, marks: {} }, "b") === "v2sent", "v2sent");
ok(c.doneCount(lesson) === 2, "doneCount: ticked or sent, removed tasks not counted");
ok(c.daysLate(lesson, "2027-01-04T12:00:00") === 0 && c.daysLate(lesson, "2027-01-06T12:00:00") === 2 && c.daysLate(lesson, "2027-01-01T12:00:00") === 0, "daysLate");

// ── Tjek selv (PD3-43) through the client ──
opts.down = undefined;
await fetch(url + "__reset", { method: "POST", body: JSON.stringify({ lessons: [{ id: "k", date: "2027-01-04", tasks: [{ id: "w", kind: "write", text: "Skriv", goal: 100, removed: false }] }] }) });
await c.call("draft", { lessonId: "k", taskId: "w", version: 1, rev: 0, text: "Jeg bor i en hus på landet og jeg har en hund og to katte som leger i haven hver dag efter skole." });
r = await c.call("check.run", { lessonId: "k", taskId: "w", rev: 1 });
ok(r.ok && r.data.check.counts[8] === 2 && r.data.check.counts[6] === 1 && r.data.left === 4, "the mock's fake check");
r = await c.call("check.places", { lessonId: "k", taskId: "w", checkId: r.data.check.id, type: 6 });
ok(r.ok && r.data.places.length === 1 && r.data.places[0].quote === "på", "and its places");
await fetch(url + "__reset", { method: "POST", body: JSON.stringify({ check: { used: 5 }, lessons: [{ id: "k", date: "2027-01-04", tasks: [{ id: "w", kind: "write", text: "Skriv", goal: 100, removed: false }] }] }) });
const long = "ord ".repeat(30);
await c.call("draft", { lessonId: "k", taskId: "w", version: 1, rev: 0, text: long });
r = await c.call("check.run", { lessonId: "k", taskId: "w", rev: 1 });
ok(!r.ok && r.error === "day-limit" && r.data.left === 0, "seeded day limit");
await fetch(url + "__reset", { method: "POST", body: JSON.stringify({ check: { fail: "down" }, lessons: [{ id: "k", date: "2027-01-04", tasks: [{ id: "w", kind: "write", text: "Skriv", goal: 100, removed: false }] }] }) });
await c.call("draft", { lessonId: "k", taskId: "w", version: 1, rev: 0, text: long });
r = await c.call("check.run", { lessonId: "k", taskId: "w", rev: 1 });
ok(!r.ok && r.error === "down" && r.data.left === 4, "a failed check arrives as down");

// ── drills ──
const gap = { id: "g", form: "gap", q: "Han venter ___ bussen.", a: "på" };
ok(c.judge(gap, "  PÅ. ") && c.judge(gap, "på") && !c.judge(gap, "til") && !c.judge(gap, ""), "judge: capitals, spaces at the ends and a final full stop do not count (PD3-57 AC-1)");
ok(c.judge({ a: "på", alt: ["til"] }, "Til"), "judge: a second accepted answer");
const order = { form: "order", pre: "Husk, at", tiles: ["ikke", "må", "I"], post: "spise her.", a: "Husk, at I ikke må spise her." };
ok(c.judge(order, ["I", "ikke", "må"]) && !c.judge(order, ["ikke", "må", "I"]), "judge: tiles in order");
ok(c.sentence({ pre: "", post: ", men ikke nu." }, ["Ja"]) === "Ja, men ikke nu.", "sentence: no space before a comma");
const sets = { tasks: [{ id: "t" }], work: { drills: { lesson: { a: { first: false, right: false, at: "2" }, b: { first: true, right: true, at: "3" } } } },
  drills: { t: { rev: 1, locked: true, count: 2, items: [] }, lesson: { rev: 2, locked: false, count: 3, items: [{ id: "a" }, { id: "b" }, { id: "c" }] } } };
let [one, two] = c.drillSets(sets);
ok(one.key === "lesson" && one.total === 3 && one.right === 1 && one.first === 1 && one.tried === 2 && one.started && !one.done, "drillSets: the picked set first, with its numbers (AC-5)");
ok(two.key === "t" && two.locked && two.total === 2 && !two.started && !two.done, "drillSets: a shut set still has its count");
ok(c.drillNext(sets, "lesson").id === "c", "drillNext: the unseen question before the wrong one");
sets.work.drills.lesson.c = { first: false, right: false, at: "1" };
ok(c.drillNext(sets, "lesson").id === "c", "drillNext: then the wrong ones, longest ago first");
sets.work.drills.lesson.a.right = sets.work.drills.lesson.c.right = true;
ok(c.drillNext(sets, "lesson") === null && c.drillSets(sets)[0].done, "all right: done, nothing next");
ok(c.drillSets({ tasks: [] }).length === 0 && c.drillSets(null).length === 0, "a lesson from an old server has no sets");

// ── late (PD3-60): the due date is long past, the text was sent on the day ──
const one1 = { id: "q" }, shut = { rev: 1, locked: true, count: 1, items: [] }, open1 = { rev: 1, locked: false, count: 1, items: [one1] };
const lateL = (over = {}, sentAt = "2020-01-04T12:00:00") => ({ date: "2020-01-04", tasks: [{ id: "w" }, { id: "x", removed: true }], marks: {}, drills: {},
  work: { ticks: {}, texts: { w: { v1: { words: 9, sentAt }, v2: null } } }, ...over });
ok(c.lateDays(lateL({ drills: { w: shut } })) === 0 && c.homeworkDone(lateL({ drills: { w: shut } })), "late: a shut set from the marks does not count");
ok(c.lateDays(lateL({ drills: { w: open1 } })) === 0, "late: nor when version 2 has opened it");
ok(c.lateDays(lateL({ drills: { w: shut } }, "2020-01-06T12:00:00")) === 2, "late: a text sent late stays late by its own days");
ok(c.lateDays(lateL({ drills: { lesson: open1, w: shut } })) > 300, "late: the picked set is homework and counts");
ok(c.lateDays(lateL({}, null)) > 300 && c.lateDays(lateL({ drills: { w: shut } }, null)) > 300, "late: an unsent text counts to today");
ok(c.lateDays({ date: "2020-01-04", tasks: [{ id: "w" }], work: { ticks: { w: true } } }) === 0, "late: an old lesson without sets or texts");

server.close();
console.log(fails ? `${fails} FAIL` : "all ok");
process.exit(fails ? 1 : 0);
