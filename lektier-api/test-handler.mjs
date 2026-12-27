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
r = await elev("takeback", at);
ok(r.data.lesson.work.texts.t2.v1.sentAt === null && r.data.lesson.work.texts.t2.v1.history.length === 2, "takeback after it is opened, and both sent versions are kept");
await elev("send", { ...at, version: 1, rev: 2 });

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
ok((await elev("takeback", at)).data.lesson.work.texts.t2.v2.sentAt === null, "version 2 takeback after it is opened");
await elev("send", { ...at, version: 2, rev: 1 });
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
r = await elev("takeback", v);
ok(r.data.lesson.work.texts.t2.v2.sentAt === null && r.data.lesson.marks.t2.v2.comment === "", "takeback after v2 decisions: the review of that text is gone");
ok(!("review" in r.data.lesson.work.texts.t2.v2.history[0]), "what the teacher had is never shown from the history");

// marks not yet sent back follow their words into the edited text
await seed(storage, { lessons: [{ id: "f", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: { rev: 1, text, words: 22, sentAt: "x" }, v2: null } } } }] });
const fa = { lessonId: "f", taskId: "t2" };
const word = text.split(" ")[1], from = text.indexOf(word);
await laerer("marks.save", { ...fa, rev: 0, overall: "", items: [{ ...item, mode: "type", id: "keep", start: from, end: from + word.length, quote: word }, { ...item, mode: "type", id: "gone" }] });
await elev("takeback", fa);
const edited = "Nu " + text.slice(3);
await elev("draft", { ...fa, version: 1, text: edited, rev: 1 });
await elev("send", { ...fa, version: 1, rev: 2 });
const moved = (await laerer("get")).data.lessons[0].marks.t2.items;
ok(moved.length === 1 && moved[0].id === "keep" && edited.slice(moved[0].start, moved[0].end) === word, "an unsent mark follows its word, one whose word is gone is dropped");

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

// ── a Good mark ──
await seed(storage, { lessons: [{ id: "g", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: { rev: 1, text, words: 22, sentAt: "x" }, v2: null } } } }] });
const g = { lessonId: "g", taskId: "t2" };
const praise = { ...said, good: true };
ok((await laerer("marks.save", { ...g, rev: 0, items: [{ ...praise, note: false, type: 1 }], overall: "" })).status === 400, "a mistake type is never Good");
ok((await laerer("marks.save", { ...g, rev: 0, items: [{ ...praise, type: 2 }], overall: "" })).status === 400, "a typed comment is never Good");
r = await laerer("marks.save", { ...g, rev: 0, items: [praise, { ...said, id: "n2", start: 8, end: 12, quote: text.slice(8, 12), comment: "x" }], overall: "" });
ok(r.status === 200 && r.data.lesson.marks.t2.items[0].good === true && !("good" in r.data.lesson.marks.t2.items[1]), "Good is kept, and only where it was set");
ok((await laerer("marks.sendback", { ...g, rev: 1 })).status === 200 && (await elev("get")).data.lessons[0].marks.t2.items[0].good === true, "Good needs no words, and the learner gets it");
await elev("draft", { ...g, version: 2, text: "Vi", rev: 0 });
await elev("send", { ...g, version: 2, rev: 1 });
const s3 = (await laerer("get")).data.lessons[0].work.texts.t2.v2.sentAt;
r = await laerer("v2.save", { ...g, v2SentAt: s3, rev: 2, decisions: {}, comment: "", close: true });
ok(r.status === 200 && r.data.lesson.marks.t2.v2.closedAt, "a Good mark needs no decision");

// a Good mark and a mistake on the same words, whichever holds the other
await seed(storage, { lessons: [{ id: "o", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: { rev: 1, text, words: 22, sentAt: "x" }, v2: null } } } }] });
const o = { lessonId: "o", taskId: "t2" };
const span = (id, start, end, more) => ({ id, start, end, quote: text.slice(start, end), type: null, mode: "type", answer: "", comment: "", ...more });
const around = span("g1", 0, 12, { note: true, good: true }), held = span("w1", 0, 4, { type: 3 });
const inside = span("g2", 14, 18, { note: true, good: true }), holds = span("w2", 13, 22, { type: 4 });
r = await laerer("marks.save", { ...o, rev: 0, items: [around, held, holds, inside], overall: "" });
ok(r.status === 200 && r.data.lesson.marks.t2.items.length === 4, "a Good mark may hold a mistake, and lie inside one");
ok((await laerer("marks.sendback", { ...o, rev: 1 })).status === 200 && (await elev("get")).data.lessons[0].marks.t2.items.length === 4, "and the learner gets both");

// ── the archive (PD3-67) ──
await seed(storage, { lessons: [{ id: "a", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: { rev: 1, text, words: 22, sentAt: "x" }, v2: null } } } }] });
const first = async (who = laerer) => (await who("get")).data.lessons[0];
ok(!("archived" in await first()), "a lesson stored before is not archived");
ok((await elev("lesson.archive", { lessonId: "a", archived: true })).status === 400, "elev cannot archive");
ok((await laerer("lesson.archive", { lessonId: "a", archived: "yes" })).status === 400 && (await laerer("lesson.archive", { lessonId: "nope", archived: true })).status === 400, "only yes or no, only a lesson that is there");
r = await laerer("lesson.archive", { lessonId: "a", archived: true });
const before = await first();
ok(r.status === 200 && r.data.lesson.archived === true && before.archived === true && before.rev === r.data.lesson.rev && before.work.texts.t2.v1.text === text, "archived: nothing is lost and rev stays");
r = await laerer("lesson.save", { lesson: { id: "a", rev: before.rev, date: "2027-01-12", topic: "Ny", tasks: lesson.tasks, archived: false } });
ok(r.status === 200 && (await first()).archived === true && (await first()).topic === "Ny", "a save, also from an old page, keeps it in the archive");
ok((await first(elev)).tasks.length === before.tasks.length && (await elev("tick", { lessonId: "a", taskId: "t1", done: true })).status === 200, "the learner still sees the lesson and works on it");
r = await laerer("lesson.archive", { lessonId: "a", archived: false });
ok(r.status === 200 && !("archived" in r.data.lesson), "and it can be moved back");

// ── drills ──
const gap = { id: "g1", type: 6, form: "gap", src: "exam", q: "Han venter ___ bussen.", a: "på" };
const pick = { id: "p1", type: 8, form: "pick", src: "draft", q: "___ have", opts: ["en", "et"], a: "en" };
const order = { id: "o1", type: 5, form: "order", src: "yours", pre: "", tiles: ["går", "I", "vi"], post: "hjem.", a: "I går vi hjem." };
const sent = { rev: 1, text, words: 22, sentAt: "2027-01-05T10:00:00Z" };
await seed(storage, { lessons: [{ id: "d", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: sent, v2: null } } } }] });
const d = { lessonId: "d" };
const see = async side => (await side("get")).data.lessons[0];
r = await laerer("get");
ok(r.data.drills === true && (await elev("get")).data.drills === true && r.data.questions.length === 0, "get says the server knows drills");
ok((await elev("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap] })).status === 400, "elev cannot give a set");
for (const [why, q] of [["no answer", { ...gap, a: " " }], ["gap without ___", { ...gap, q: "Han venter." }], ["pick answer not offered", { ...pick, a: "to" }],
  ["one tile", { ...order, tiles: ["vi"] }], ["unknown form", { ...gap, form: "essay" }]])
  ok((await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [q] })).status === 400, `a question is refused: ${why}`);
ok((await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [] })).status === 400, "an empty set is refused");
ok((await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap, gap] })).status === 400, "the same question twice is refused");
r = await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [{ ...gap, junk: 1 }, pick] });
ok(r.status === 200 && r.data.lesson.drills.lesson.rev === 1 && r.data.lesson.drills.lesson.count === 2 && !("junk" in r.data.lesson.drills.lesson.items[0]), "a set is given; unknown fields are dropped");
ok((await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap] })).data.error === "conflict", "a stale give: 409 conflict");
r = await laerer("drills.give", { ...d, set: "lesson", rev: 1, questions: [gap, pick, order] });
ok(r.data.lesson.drills.lesson.rev > 1 && (await see(elev)).drills.lesson.items.length === 3, "he adds to the set; the learner has it at once");
ok((await laerer("drills.takeback", { ...d, set: "lesson", rev: 1 })).data.error === "conflict", "a stale take back: 409 conflict");
const rev2 = r.data.lesson.drills.lesson.rev;
r = await laerer("drills.takeback", { ...d, set: "lesson", rev: rev2 });
ok(!("lesson" in r.data.lesson.drills) && !("lesson" in (await see(elev)).drills), "taken back: gone for both");
ok((await laerer("drills.takeback", { ...d, set: "lesson", rev: 0 })).status === 200, "take back with no set is harmless");
r = await elev("drill.answer", { ...d, set: "lesson", rev: rev2, qid: "g1", right: true });
ok(r.status === 409 && r.data.error === "gone" && r.data.current.id === "d", "an answer to a set taken back: 409 gone with the lesson");
r = await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap, pick] });
const rv = r.data.lesson.drills.lesson.rev;
ok(rv > rev2 && (await elev("drill.answer", { ...d, set: "lesson", rev: rev2, qid: "g1", right: true })).data.error === "gone", "a rev is never used twice: a stale answer misses the new set");
ok((await elev("drill.answer", { ...d, set: "lesson", rev: rv, qid: "nope", right: true })).data.error === "gone", "unknown question: gone");
ok((await elev("drill.answer", { ...d, set: "lesson", rev: 999, qid: "g1", right: true })).data.error === "gone", "another rev of the set: gone");
await elev("drill.answer", { ...d, set: "lesson", rev: rv, qid: "g1", right: false });
r = await elev("drill.answer", { ...d, set: "lesson", rev: rv, qid: "g1", right: true });
let p = r.data.lesson.work.drills.lesson.g1;
ok(p.first === false && p.right === true && p.at, "right the first time stays false after a later right answer");
await elev("drill.answer", { ...d, set: "lesson", rev: rv, qid: "g1", right: false });
p = (await see(laerer)).work.drills.lesson.g1;
ok(p.first === false && p.right === true, "once right stays right; the teacher sees it");
ok((await laerer("drills.takeback", { ...d, set: "lesson", rev: rv })).data.error === "too-late", "no take back once started");
ok((await laerer("drills.give", { ...d, set: "lesson", rev: rv, questions: [gap] })).data.error === "too-late", "no change once started");
// an answer and a take back at the same moment write two files: the answer left over must count for nothing
await seed(storage, { lessons: [{ id: "d", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: sent, v2: null } } } }] });
r = await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap] });
const old = r.data.lesson.drills.lesson.rev;
await Promise.all([elev("drill.answer", { ...d, set: "lesson", rev: old, qid: "g1", right: true }), laerer("drills.takeback", { ...d, set: "lesson", rev: old })]);
r = await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap] });
ok(r.status === 200 && !("lesson" in r.data.lesson.work.drills) && (await laerer("drills.takeback", { ...d, set: "lesson", rev: r.data.lesson.drills.lesson.rev })).status === 200,
  "after that race the new set is unstarted and can be taken back");
for (const [why, q] of [["a word missing", { ...order, a: "I går vi." }], ["another word", { ...order, a: "I går de hjem." }]])
  ok((await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [q] })).status === 400, `an order question nobody can get right: ${why}`);
const alike = { ...order, pre: "", post: "", tiles: Array.from({ length: 12 }, (_, i) => Array(i % 6 + 1).fill("a").join(" ")), a: "a ".repeat(42) + "b" };
const t0 = Date.now();
ok((await laerer("questions.save", { question: alike })).status === 400 && Date.now() - t0 < 2000, "tiles that read alike are refused quickly");
ok((await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [{ ...order, pre: "Ja,", tiles: ["vi", "vi", ",", "gerne"], post: "", a: "Ja, vi gerne, vi." }] })).status === 200, "repeated tiles and a comma tile are fine");
// the earlier checks go on with a started set
await seed(storage, { lessons: [{ id: "d", date: "2027-01-11", tasks: lesson.tasks, work: { texts: { t2: { v1: sent, v2: null } } } }] });
r = await laerer("drills.give", { ...d, set: "lesson", rev: 0, questions: [gap, pick] });
await elev("drill.answer", { ...d, set: "lesson", rev: r.data.lesson.drills.lesson.rev, qid: "g1", right: true });

// from the marks: shut until version 2
const stu = { id: "s1", type: 6, form: "gap", src: "student", q: "Jeg er glad ___ haven.", a: "for", markId: "m1" };
ok((await laerer("drills.give", { ...d, set: "t1", rev: 0, questions: [stu] })).data.error === "not-sent", "a marks set needs a sent text");
r = await laerer("drills.give", { ...d, set: "t2", rev: 0, questions: [stu] });
ok(r.data.lesson.drills.t2.locked === true && r.data.lesson.drills.t2.items.length === 1, "the teacher sees the shut set");
ok(!("t2" in (await see(elev)).drills), "no marks set for the learner before the marks");
await laerer("marks.save", { ...d, taskId: "t2", rev: 0, items: [], overall: "Fint." });
await laerer("marks.sendback", { ...d, taskId: "t2", rev: 1 });
let got = await elev("get");
ok(got.data.lessons[0].drills.t2.locked === true && got.data.lessons[0].drills.t2.count === 1 && got.data.lessons[0].drills.t2.items.length === 0
  && !JSON.stringify(got.data).includes("glad ___"), "after the marks: the count, but no question (PD3-58 AC-4)");
const shut = got.data.lessons[0].drills.t2.rev;
r = await elev("drill.answer", { ...d, set: "t2", rev: shut, qid: "s1", right: true });
ok(r.data.error === "gone" && !JSON.stringify(r.data).includes("glad ___"), "a shut set takes no answer, and the refusal holds no question");
r = await elev("draft", { ...d, taskId: "t2", version: 2, text: "Vi", rev: 0 });
ok(!JSON.stringify(r.data).includes("glad ___") && (await see(elev)).drills.t2.locked === true, "a draft of version 2 does not open it");
r = await elev("send", { ...d, taskId: "t2", version: 2, rev: 1 });
ok(r.data.lesson.drills.t2.locked === false && r.data.lesson.drills.t2.items.length === 1, "version 2 sent: open (AC-4)");
ok((await elev("takeback", { ...d, taskId: "t2" })).data.lesson.drills.t2.locked === true, "version 2 taken back: shut again");
await laerer("v2.save", { ...d, taskId: "t2", v2SentAt: null, rev: 2, decisions: {}, comment: "", close: true });
ok((await see(elev)).drills.t2.items.length === 1, "closed without a version 2: open (AC-5)");
ok((await laerer("lesson.save", { lesson: { ...lesson, id: "d", rev: 1, tasks: [{ ...lesson.tasks[0], id: "lesson" }] } })).status === 400, "no task may be called lesson");
r = await laerer("lesson.save", { lesson: { ...lesson, id: "d", rev: 1, tasks: [lesson.tasks[0]] } });
ok(r.status === 200 && !("t2" in r.data.lesson.drills) && "lesson" in r.data.lesson.drills, "a removed task takes its set with it");

// his own questions
const mine = { id: "my-1", type: 6, form: "gap", src: "yours", q: "Vi taler ___ vejret.", a: "om", alt: ["omkring"], base: "dr-6-001" };
ok((await elev("questions.save", { question: mine })).status === 400, "elev has no question bank");
ok((await laerer("questions.save", { question: { ...mine, src: "exam" } })).status === 400, "only his own go into the bank");
r = await laerer("questions.save", { question: mine });
ok(r.status === 200 && r.data.questions.length === 1 && r.data.questions[0].alt[0] === "omkring", "a question is saved");
r = await laerer("questions.save", { question: { ...mine, a: "med" } });
ok(r.data.questions.length === 1 && r.data.questions[0].a === "med", "the same id replaces it");
ok((await laerer("get")).data.questions.length === 1 && !("questions" in (await elev("get")).data), "only he gets the bank");
ok((await laerer("questions.delete", { questionId: "my-1" })).data.questions.length === 0, "a question is deleted");
ok((await laerer("questions.delete", { questionId: "my-1" })).status === 200, "deleting it again is harmless");
await seed(storage, { questions: Array.from({ length: 500 }, (_, i) => ({ ...mine, id: "q" + i })) });
ok((await laerer("questions.save", { question: mine })).data.error === "full", "500 questions is full");
ok((await laerer("questions.save", { question: { ...mine, id: "q3" } })).status === 200, "a full bank can still be edited");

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

// ── new words (PD3-51) ──
storage.files.delete(brokenKey);
const words = [{ da: " en henvisning ", en: "a referral" }, { da: "glæde sig til", en: "" }];
const save = (rev, w, more = {}) => elev("words.save", { lessonId: "s1", rev, words: w, ...more });
ok((await elev("get")).data.words === true, "get says the server keeps words");
r = await save(0, words);
ok(r.status === 200 && r.data.lesson.work.words.rev === 1 && r.data.lesson.work.words.items[0].da === "en henvisning", "words are saved and trimmed");
ok((await elev("get")).data.lessons[1].work.words.items.length === 2, "they come back with get");
r = await save(0, []);
ok(r.status === 409 && r.data.current.work.words.items.length === 2, "a stale list is refused with the current one");
ok((await save(1, [])).data.lesson.work.words.items.length === 0, "the list can be emptied");
for (const [w, why] of [[[{ da: "" }], "an empty word"], [[{ da: "hus" }, { da: "Hus" }], "the same word twice"], [[{ da: "x".repeat(81) }], "a long word"],
  [Array.from({ length: 61 }, (_, i) => ({ da: "ord" + i })), "61 words"], [[{ da: "hus", en: "y".repeat(201) }], "a long meaning"], ["hus", "not a list"]])
  ok((await save(2, w)).status === 400, `${why}: 400`);
ok((await laerer("words.save", { lessonId: "s1", rev: 2, words: [] })).status === 400, "only the learner saves words");

// ── PD3-61: both sides get the self-check's numbers, never its places ──
{
  const fixture = JSON.parse((await import("node:fs")).readFileSync(new URL("../src/fixtures/lektier-stats.sample.json", import.meta.url), "utf8"));
  await seed(storage, fixture);
  const e = (await elev("get")).data.lessons[0], t = (await laerer("get")).data.lessons[0];
  ok(JSON.stringify(e.checks) === JSON.stringify(t.checks) && e.checks.w.total === 1 && !JSON.stringify(e.checks).includes("places"), "the learner gets the same self-check numbers, no places");
}

// ── PD3-49: where a card of the learner's own mistakes stands ──
{
  const fixture = JSON.parse((await import("node:fs")).readFileSync(new URL("../src/fixtures/lektier-stats.sample.json", import.meta.url), "utf8"));
  await seed(storage, fixture);
  const card = (more = {}) => ({ lessonId: "s1", taskId: "w", offset: 32, box: 1, due: "2027-02-01", hidden: false, at: "2020-01-31T10:00:00.000Z", ...more });
  ok((await elev("get")).data.cards === true, "get says the server keeps cards");
  let r = await elev("card.save", card());
  ok(r.status === 200 && r.data.lesson.work.cards["w:32"].due === "2027-02-01", "a card's place is saved");
  r = await elev("card.save", card({ due: "2027-03-01", at: "2020-01-30T10:00:00.000Z" }));
  ok(r.status === 200 && r.data.lesson.work.cards["w:32"].due === "2027-02-01", "an older save is dropped");
  r = await elev("card.save", card({ hidden: true, at: "2020-01-31T11:00:00.000Z" }));
  ok(r.data.lesson.work.cards["w:32"].hidden === true, "a newer one wins");
  r = await elev("card.save", card({ offset: 40, at: "2099-01-01T00:00:00.000Z" }));
  ok(r.data.lesson.work.cards["w:40"].at < "2099", "a clock set ahead is brought back");
  ok(!(await laerer("get")).data.lessons[0].work.cards, "the teacher does not get the cards");
  ok((await laerer("card.save", card())).status === 400, "only the learner saves a card");
  for (const [bad, why] of [[{ box: 6 }, "box 6"], [{ due: "soon" }, "no day"], [{ at: "now" }, "no time"], [{ offset: -1 }, "offset"], [{ taskId: "nope" }, "unknown task"], [{ lessonId: "s4" }, "a text not sent back"]])
    ok((await elev("card.save", card(bad))).status === 400, `card ${why}: 400`);
}

console.log(fails ? `${fails} FAIL` : "all ok");
process.exit(fails ? 1 : 0);
