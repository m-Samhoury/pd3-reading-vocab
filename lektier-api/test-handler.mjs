// The pd3-lektier handler on an in-memory storage, no AWS: node lektier-api/test-handler.mjs
// All texts here are invented.
import { createHandler, hashCode } from "./lambda/index.mjs";
import { memoryStorage, seed, MOCK_CODE } from "./mock-server.mjs";

let fails = 0;
const ok = (cond, name) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };

const storage = memoryStorage();
const handler = createHandler(storage);
const post = async (body, method = "POST") => {
  const r = await handler({ requestContext: { http: { method } }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.statusCode, data: JSON.parse(r.body) };
};
const as = side => (op, args = {}) => post({ code: MOCK_CODE, as: side, op, ...args });
const elev = as("elev"), laerer = as("laerer");

// ── the code ──
ok((await post({ as: "elev", op: "get" })).status === 400, "no code: 400");
ok((await post({ code: "aaaa-bbbb-cccc-dddd", as: "elev", op: "get" })).status === 200, "dashes and lower case are accepted");
ok((await post("{", "POST")).status === 400, "bad JSON: 400");
ok((await post({}, "GET")).status === 405, "GET: 405");
ok((await post("x".repeat(200001))).status === 413, "too large: 413");
// ── homework ──
const lesson = { rev: 0, date: "2027-01-04", topic: "I haven", docUrl: "", tasks: [
  { id: "t1", kind: "read", text: "Læs side 4", goal: null, removed: false },
  { id: "t2", kind: "write", text: "Skriv om din have", goal: 100, removed: false } ] };
ok((await elev("lesson.save", { lesson })).status === 400, "elev cannot save homework");
let r = await laerer("lesson.save", { lesson });
const lid = r.data.lesson.id;
ok(r.status === 200 && lid && r.data.lesson.rev === 1, "new lesson gets an id and rev 1");
ok((await laerer("lesson.save", { lesson: { ...lesson, id: lid, rev: 0 } })).status === 409, "rev 0 on an existing id: 409");
r = await laerer("lesson.save", { lesson: { ...lesson, id: lid, rev: 1, topic: "I parken", tasks: [lesson.tasks[1]] } });
ok(r.data.lesson.rev === 2 && r.data.lesson.tasks.find(t => t.id === "t1").removed === true, "a task left out is kept as removed");
r = await laerer("lesson.save", { lesson: { ...lesson, id: lid, rev: 1 } });
ok(r.status === 409 && r.data.error === "conflict" && r.data.current.topic === "I parken", "a stale save: 409 with the current lesson (AC-4)");
r = await laerer("lesson.save", { lesson: { ...lesson, id: lid, rev: 2 } });
ok(r.status === 200, "the second writer can try again with the new rev");
ok((await laerer("lesson.save", { lesson: { ...lesson, docUrl: "javascript:alert(1)" } })).status === 400, "docUrl must be http(s)");

// ── writing ──
const at = { lessonId: lid, taskId: "t2" };
ok((await elev("tick", { lessonId: lid, taskId: "t1", done: true })).data.lesson.work.ticks.t1 === true, "tick");
ok((await elev("tick", { lessonId: lid, taskId: "nope", done: true })).status === 400, "unknown task: 400");
r = await elev("draft", { ...at, version: 1, text: "For få ord her.", rev: 0 });
ok(r.data.lesson.work.texts.t2.v1.rev === 1 && r.data.lesson.work.texts.t2.v1.words === 4, "draft saved with its word count");
ok((await elev("send", { ...at, version: 1, rev: 1 })).data.error === "too-short", "under 20 words is not sent");
ok((await laerer("get")).data.lessons[0].work.texts.t2.v1 === null, "laerer does not get an unsent text");
r = await elev("draft", { ...at, version: 1, text: "Noget andet", rev: 0 });
ok(r.status === 409 && r.data.current.work.texts.t2.v1.text === "For få ord her.", "stale draft: 409, the newer text is kept");
const text = "Jeg har en lille have bag huset og der vokser både æbler pærer og blommer hver eneste sommer når solen skinner længe.";
await elev("draft", { ...at, version: 1, text, rev: 1 });
ok((await laerer("open", at)).data.error === "not-sent", "nothing to open before it is sent");
ok((await elev("send", { ...at, version: 1, rev: 2 })).status === 200, "send");
ok((await elev("send", { ...at, version: 1, rev: 2 })).status === 200, "send twice is harmless");
ok((await elev("draft", { ...at, version: 1, text: "nyt", rev: 2 })).data.error === "too-late", "no draft once sent");
ok((await elev("takeback", at)).data.lesson.work.texts.t2.v1.sentAt === null, "takeback before it is opened");
await elev("send", { ...at, version: 1, rev: 2 });
r = await laerer("open", at);
ok(r.data.lesson.marks.t2.openedAt && r.data.lesson.marks.t2.rev === 0 && r.data.lesson.work.texts.t2.v1.text === text, "open sets openedAt, keeps rev");
ok((await elev("takeback", at)).data.error === "too-late", "takeback after it is opened: too-late");

// ── marking ──
const item = { id: "m1", start: 0, end: 3, quote: "Jeg", type: 1, mode: "answer", answer: "", comment: "" };
ok((await laerer("marks.save", { ...at, rev: 0, items: [{ ...item, end: 999 }], overall: "" })).status === 400, "a mark outside the text: 400");
r = await laerer("marks.save", { ...at, rev: 0, items: [item], overall: "Fint" });
ok(r.data.lesson.marks.t2.rev === 1, "marks saved");
ok((await laerer("marks.save", { ...at, rev: 0, items: [], overall: "" })).status === 409, "stale marks: 409");
ok((await elev("get")).data.lessons[0].marks.t2 === undefined, "elev sees no marks before they are sent back");
ok((await laerer("marks.sendback", { ...at, rev: 1 })).data.error === "no-answer", "an answer mark without answer is not sent back");
await laerer("marks.save", { ...at, rev: 1, items: [], overall: "  " });
ok((await laerer("marks.sendback", { ...at, rev: 2 })).data.error === "empty", "nothing to send back");
ok((await elev("draft", { ...at, version: 2, text: "x", rev: 0 })).data.error === "not-sent", "no version 2 before the marks");
await laerer("marks.save", { ...at, rev: 2, items: [{ ...item, answer: "Vi" }, { ...item, id: "m2", start: 4, end: 7, quote: "har", mode: "type" }], overall: "" });
ok((await laerer("marks.sendback", { ...at, rev: 3 })).status === 200, "send back");
ok((await elev("get")).data.lessons[0].marks.t2.items.length === 2, "elev sees the marks");
const items = [{ ...item, answer: "Vi" }, { ...item, id: "m2", start: 4, end: 7, quote: "har", mode: "type", answer: "havde" }];
ok((await laerer("marks.save", { ...at, rev: 4, items: [{ ...item, answer: "" }], overall: "" })).data.error === "no-answer", "a correction after send back keeps the send rules");
r = await laerer("marks.save", { ...at, rev: 4, items: [items[0], { ...items[1], comment: "rettet" }], overall: "" });
ok(r.status === 200 && (await elev("get")).data.lessons[0].marks.t2.items[1].comment === "rettet", "he can correct a mark after send back; elev sees it");
ok((await elev("get")).data.lessons[0].marks.t2.items[1].answer === "" && r.data.lesson.marks.t2.items[1].answer === "havde", "an answer on a type-only mark stays with laerer");
ok((await laerer("marks.save", { ...at, rev: 5, items: [{ ...items[0], quote: "xyz" }], overall: "" })).status === 400, "a quote that is not at its place: 400");

// ── version 2 ──
await elev("draft", { ...at, version: 2, text: "Vi har en have.", rev: 0 });
ok((await elev("send", { ...at, version: 2, rev: 1 })).status === 200, "version 2 has no 20-word limit");
await elev("takeback", at);
ok((await laerer("get")).data.lessons[0].work.texts.t2.v2 === null, "version 2 taken back before it is opened");
await elev("send", { ...at, version: 2, rev: 1 });
await laerer("open", at);
ok((await elev("takeback", at)).data.error === "too-late", "version 2 takeback after it is opened: too-late");
const sent2 = (await laerer("get")).data.lessons[0].work.texts.t2.v2.sentAt;
ok((await laerer("v2.save", { ...at, rev: 5, decisions: {}, comment: "", close: false })).status === 400, "v2.save must say which version 2");
r = await laerer("v2.save", { ...at, v2SentAt: "2020-01-01T00:00:00.000Z", rev: 5, decisions: { m1: "fixed" }, comment: "gammel", close: false });
ok(r.status === 409 && r.data.current.marks.t2.rev === 5 && r.data.current.marks.t2.v2.comment === "", "decisions on an older version 2: 409, nothing saved");
ok((await laerer("v2.save", { ...at, v2SentAt: null, rev: 5, decisions: {}, comment: "", close: true })).status === 409, "close without v2 when one has come: 409");
r = await laerer("v2.save", { ...at, v2SentAt: sent2, rev: 5, decisions: { m1: "fixed" }, comment: "næsten", close: false });
ok(r.status === 200 && r.data.lesson.marks.t2.rev === 6, "decisions saved without closing");
ok((await elev("get")).data.lessons[0].marks.t2.v2.comment === "", "elev does not see open decisions");
ok((await laerer("v2.save", { ...at, v2SentAt: sent2, rev: 6, decisions: { m1: "fixed" }, comment: "", close: true })).data.error === "open-marks", "close needs every mark decided");
r = await laerer("v2.save", { ...at, v2SentAt: sent2, rev: 6, decisions: { m1: "fixed", m2: "notyet" }, comment: "godt", close: true });
ok(r.data.lesson.marks.t2.v2.closedAt, "closed");
ok((await elev("get")).data.lessons[0].marks.t2.v2.decisions.m2 === "notyet", "elev sees the closed decisions");
ok((await elev("draft", { ...at, version: 2, text: "igen", rev: 1 })).data.error === "too-late", "no draft after closing");

ok((await laerer("marks.save", { ...at, rev: 7, items, overall: "" })).data.error === "too-late", "no correction after closing");

// version 2 decided without an open first
await seed(storage, { lessons: [{ id: "v", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: { rev: 1, text, words: 22, sentAt: "x" }, v2: { rev: 1, text: "Vi", words: 1, sentAt: "x" } } } },
  marks: { t2: { rev: 1, openedAt: "x", sentBackAt: "x", overall: "Fint", items: [], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } }] });
const v = { lessonId: "v", taskId: "t2" };
await laerer("v2.save", { ...v, v2SentAt: "x", rev: 1, decisions: {}, comment: "", close: false });
ok((await elev("takeback", v)).data.error === "too-late", "no takeback after v2 decisions");

// ── a comment on a sentence ──
await seed(storage, { lessons: [{ id: "c", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: { rev: 1, text, words: 22, sentAt: "x" }, v2: null } } } }] });
const c = { lessonId: "c", taskId: "t2" };
const said = { id: "n1", start: 0, end: 7, quote: text.slice(0, 7), type: null, mode: "type", answer: "", comment: "", note: true };
r = await laerer("marks.save", { ...c, rev: 0, items: [said, { ...item, mode: "type" }], overall: "" });
ok(r.status === 200 && r.data.lesson.marks.t2.items[0].note === true && r.data.lesson.marks.t2.items[0].type === null && !("note" in r.data.lesson.marks.t2.items[1]), "a comment needs no type, and may hold a marked word");
ok((await laerer("marks.save", { ...c, rev: 1, items: [{ ...said, note: false }], overall: "" })).status === 400, "a mark that is not a comment needs its type");
ok((await laerer("marks.save", { ...c, rev: 1, items: [{ ...said, mode: "answer" }], overall: "" })).status === 400, "no answer without a type");
ok((await laerer("marks.sendback", { ...c, rev: 1 })).data.error === "no-comment", "an empty comment is not sent back");
await laerer("marks.save", { ...c, rev: 1, items: [{ ...said, comment: "Del den i to." }], overall: "" });
ok((await laerer("marks.sendback", { ...c, rev: 2 })).status === 200 && (await elev("get")).data.lessons[0].marks.t2.items[0].comment === "Del den i to.", "elev reads the comment");
await elev("draft", { ...c, version: 2, text: "Vi", rev: 0 });
await elev("send", { ...c, version: 2, rev: 1 });
const s2 = (await laerer("get")).data.lessons[0].work.texts.t2.v2.sentAt;
r = await laerer("v2.save", { ...c, v2SentAt: s2, rev: 3, decisions: {}, comment: "", close: true });
ok(r.status === 200 && r.data.lesson.marks.t2.v2.closedAt, "a comment without a type needs no decision");

// ── concurrency, new code, errors ──
await seed(storage, { lessons: [{ id: "s1", date: "2027-01-11", tasks: lesson.tasks }, { id: "s0", date: "2027-01-01", tasks: [] }] });
await Promise.all([elev("tick", { lessonId: "s1", taskId: "t1", done: true }), elev("tick", { lessonId: "s1", taskId: "t2", done: true })]);
r = await elev("get");
ok(r.data.lessons.map(l => l.id).join() === "s0,s1", "lessons sorted by date");
ok(r.data.lessons[1].work.ticks.t1 && r.data.lessons[1].work.ticks.t2, "two ticks at once: both kept (AC-4)");
const OTHER = "EEEEFFFFGGGGHHHH";
const stranger = (op, args = {}) => post({ code: OTHER, as: "laerer", op, ...args });
ok((await stranger("get")).data.lessons.length === 0, "another code sees none of this homework (AC-2)");
r = await stranger("lesson.save", { lesson: { ...lesson, id: "s1", rev: 0 } });
ok(r.status === 200 && (await elev("get")).data.lessons[1].topic !== "I haven", "the same lesson id under another code is another lesson");
await stranger("lesson.save", { lesson: { ...lesson, id: "s1", rev: 1, topic: "Fremmed", tasks: lesson.tasks } });
await post({ code: OTHER, as: "elev", op: "tick", lessonId: "s1", taskId: "t1", done: false });
ok((await elev("get")).data.lessons[1].work.ticks.t1 === true, "another code's write does not touch this homework");
ok([...storage.files.keys()].every(k => !k.includes(MOCK_CODE) && !k.includes(OTHER)), "no code in any stored name (AC-3)");
for (let i = 0; i < 199; i++) await stranger("lesson.save", { lesson: { ...lesson, id: "n" + i, rev: 0 } });
ok((await stranger("lesson.save", { lesson: { ...lesson, id: "one-more", rev: 0 } })).data.error === "full", "200 lessons per code");
ok((await elev("get")).data.lessons.length === 2, "that limit is per code");
const brokenKey = `lektier/${hashCode(MOCK_CODE)}/s1/work.json`;
const logged = [], wasError = console.error;
console.error = (...x) => logged.push(x.join(" "));
storage.files.set(brokenKey, { text: "not json", etag: '"x"' });
r = await elev("tick", { lessonId: "s1", taskId: "t1", done: false });
console.error = wasError;
ok(r.status === 500 && storage.files.get(brokenKey).text === "not json", "a broken file: 500, not overwritten");
ok(logged.length === 1 && !logged[0].includes(MOCK_CODE) && !logged[0].includes("JSON at"), "the log holds no code and no content (AC-3)");

console.log(fails ? `${fails} FAIL` : "all ok");
process.exit(fails ? 1 : 0);
