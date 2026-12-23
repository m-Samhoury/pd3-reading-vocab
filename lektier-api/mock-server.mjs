// Local stand-in for the pd3-lektier function URL: the real handler on an in-memory storage. For tests and for building the pages.
//   node lektier-api/mock-server.mjs <port>      then set window.PD3_LEKTIER_URL = "http://127.0.0.1:<port>/" before the page scripts
// Every sync code has its own homework. POST /__reset empties the storage and seeds that of AAAABBBBCCCCDDDD:
//   {"lessons": [Lesson, ...]}   each Lesson as in the contract: homework fields, plus optional "work" and "marks"
import http from "node:http";
import { pathToFileURL } from "node:url";
import { createHandler, hashCode } from "./lambda/index.mjs";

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

export async function seed(storage, state, code = MOCK_CODE) {
  storage.files.clear();
  for (const { work, marks, ...homework } of state?.lessons || []) {
    const put = (part, data) => storage.put(`lektier/${hashCode(code)}/${homework.id}/${part}.json`, JSON.stringify(data));
    await put("homework", { rev: 1, docUrl: "", topic: "", ...homework });
    if (work) await put("work", { ticks: {}, texts: {}, ...work });
    if (marks) await put("marks", marks);
  }
}

/** opts.down (mutable): "refuse" drops the connection, a number answers that status. opts.log: every request {url, body}. */
export function createMock(opts = {}) {
  const storage = memoryStorage();
  const handler = createHandler(storage);
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type" };
  const server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    const chunks = [];
    let size = 0;
    req.on("data", c => { size += c.length; if (size <= 1e6) chunks.push(c); });
    req.on("end", async () => {
      const body = Buffer.concat(chunks).toString("utf8");
      if (req.url === "/__reset") {
        try { await seed(storage, body ? JSON.parse(body) : null); res.writeHead(204, cors); }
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
  return { server, storage, handler };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const port = Number(process.argv[2]) || 8371;
  createMock().server.listen(port, "127.0.0.1", () => console.log(`pd3-lektier mock on http://127.0.0.1:${port}/ (code ${MOCK_CODE})`));
}
