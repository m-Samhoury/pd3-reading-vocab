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

server.close();
console.log(fails ? `${fails} FAIL` : "all ok");
process.exit(fails ? 1 : 0);
