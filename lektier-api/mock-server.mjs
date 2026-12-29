// Local stand-in for the pd3-lektier function URL: the real handler on an in-memory storage. For tests and for building the pages.
//   node lektier-api/mock-server.mjs <port>      then set window.PD3_LEKTIER_URL = "http://127.0.0.1:<port>/" before the page scripts
// Every sync code has its own homework. POST /__reset empties the storage and seeds that of AAAABBBBCCCCDDDD:
//   {"lessons": [Lesson, ...]}   each Lesson as in the contract: homework fields, plus optional "work", "marks" and
//   "drills" ({key: {rev, givenAt, items}}); "questions": [Q] beside "lessons" seeds the teacher's own questions
// Tjek selv is faked (no model, no cost): every word "en" is type 8, every "på" type 6. Seed it with
//   "check": {"allowed": false, "used": 5, "marks": [{type, quote, occurrence}], "fail": "down"|"month-cap", "delay": ms,
//     "sig": {correct, corrected, why: {da, en}} }      (sig.check; without it every answer is right)
import http from "node:http";
import { pathToFileURL } from "node:url";
import { createHandler, hashCode } from "./lambda/index.mjs";
import { CheckError, DAY_LIMIT } from "./lambda/check.mjs";

export const MOCK_CODE = "AAAABBBBCCCCDDDD";

export function memoryStorage() {
  const files = new Map();
  let version = 0;
  return {
    files,
    async list(prefix) { return [...files.keys()].filter(k => k.startsWith(prefix)).sort(); },
    async get(key) { const f = files.get(key); return f ? { ...f } : null; },
    async put(key, text, cond = {}) {
      const f = files.get(key);
      if ((cond.ifNoneMatch === "*" && f) || (cond.ifMatch && f?.etag !== cond.ifMatch))
        throw Object.assign(new Error("Precondition failed"), { status: 412 });
      files.set(key, { text, etag: `"v${++version}"` });
    },
  };
}

/** stands in for the model; `set` is the seeded "check" object */
export function fakeChecker(set = {}) {
  return {
    set, asked: [],
    async ready() { return this.set.allowed !== false; },
    async judge(sig) {
      this.asked.push(sig);
      if (this.set.delay) await new Promise(r => setTimeout(r, this.set.delay));
      if (this.set.fail) throw new CheckError(this.set.fail === "month-cap" ? "month-cap" : "unavailable", { refund: this.set.fail === "month-cap" });
      return this.set.sig || { correct: true, corrected: sig.answer, why: { da: "", en: "" } };
    },
    async ask(text) {
      this.asked.push(text);
      if (this.set.delay) await new Promise(r => setTimeout(r, this.set.delay));
      if (this.set.fail) throw new CheckError(this.set.fail === "month-cap" ? "month-cap" : "unavailable", { refund: this.set.fail === "month-cap" });
      if (this.set.marks) return { marks: this.set.marks };
      const marks = [];
      for (const [quote, type] of [["en", 8], ["på", 6]]) {
        const n = text.split(/[^\p{L}\p{N}]+/u).filter(w => w === quote).length;
        for (let occurrence = 1; occurrence <= n; occurrence++) marks.push({ type, quote, occurrence });
      }
      return { marks };
    },
  };
}

export async function seed(storage, state, code = MOCK_CODE) {
  storage.files.clear();
  if (state?.check?.used) {
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date());
    await storage.put(`lektier/${hashCode(code)}/.check/${day}.json`, JSON.stringify({ n: Math.min(DAY_LIMIT, state.check.used) }));
  }
  if (state?.questions) await storage.put(`lektier/${hashCode(code)}/.drills/questions.json`, JSON.stringify({ items: state.questions }));
  for (const { work, marks, drills, checks, ...homework } of state?.lessons || []) {
    const put = (part, data) => storage.put(`lektier/${hashCode(code)}/${homework.id}/${part}.json`, JSON.stringify(data));
    await put("homework", { rev: 1, docUrl: "", topic: "", ...homework });
    if (work) {
      // a seeded answer belongs to the seeded set, so it needs no rev of its own
      const answers = Object.fromEntries(Object.entries(work.drills || {}).map(([key, byId]) =>
        [key, Object.fromEntries(Object.entries(byId).map(([qid, p]) => [qid, { rev: drills?.[key]?.rev, ...p }]))]));
      await put("work", { ticks: {}, texts: {}, ...work, drills: answers });
    }
    if (marks) await put("marks", marks);
    if (checks) await put("checks", checks);
    if (drills) await put("drills", { seq: Math.max(0, ...Object.values(drills).map(s => s.rev)), sets: drills });
  }
}

/** opts.down (mutable): "refuse" drops the connection, a number answers that status. opts.log: every request {url, body}. */
export function createMock(opts = {}) {
  const storage = memoryStorage();
  const checker = fakeChecker();
  const handler = createHandler(storage, { checker });
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type" };
  const server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    const chunks = [];
    let size = 0;
    req.on("data", c => { size += c.length; if (size <= 1e6) chunks.push(c); });
    req.on("end", async () => {
      const body = Buffer.concat(chunks).toString("utf8");
      if (req.url === "/__reset") {
        try { const state = body ? JSON.parse(body) : null; checker.set = state?.check || {}; await seed(storage, state); res.writeHead(204, cors); }
        catch (e) { res.writeHead(400, cors); }
        res.end();
        return;
      }
      opts.log?.push({ url: req.url, body });
      if (opts.down === "refuse") { req.socket.destroy(); return; }
      const out = typeof opts.down === "number"
        ? { statusCode: opts.down, headers: {}, body: '{"error":"server"}' }
        : await handler({ requestContext: { http: { method: req.method } }, body });
      res.writeHead(out.statusCode, { ...out.headers, ...cors });
      res.end(out.body);
    });
  });
  return { server, storage, handler, checker };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const port = Number(process.argv[2]) || 8371;
  createMock().server.listen(port, "127.0.0.1", () => console.log(`pd3-lektier mock on http://127.0.0.1:${port}/ (code ${MOCK_CODE})`));
}
