// Test helpers for the pd3-sync function: an in-memory storage and an http listener that behaves like the function URL.
// Used by sync/test-merge.mjs and src/scripts/test-sync.mjs. Node `http` only, no dependency.

// A Map-based storage with the same interface as s3Storage(). failNextPut(n): the next n puts fail with status 412.
export function memoryStorage() {
  const files = new Map(); // key -> {text, etag}
  let version = 0;
  let failPuts = 0;
  return {
    files,
    failNextPut(n = 1) {
      failPuts = n;
    },
    async get(key) {
      const f = files.get(key);
      return f ? { text: f.text, etag: f.etag } : null;
    },
    async put(key, text, cond = {}) {
      const fail = () => Object.assign(new Error("Precondition failed"), { status: 412 });
      if (failPuts > 0) {
        failPuts--;
        throw fail();
      }
      const f = files.get(key);
      if (cond.ifNoneMatch === "*" && f) throw fail();
      if (cond.ifMatch && (!f || f.etag !== cond.ifMatch)) throw fail();
      files.set(key, { text, etag: `"v${++version}"` });
    }
  };
}

// syncListener(handler, opts) -> (req, res) => boolean. Handles requests whose path starts with opts.prefix
// (default "/__sync/") like a function URL: builds the event, calls the handler, answers with Access-Control-Allow-Origin: *.
// opts.down (mutable): "refuse" destroys the socket, a number answers that status with {error}.
// opts.delay (mutable, ms): waited before every answer, down answers included.
// opts.log (array): every non-OPTIONS request is pushed as {method, query, body} when it arrives.
export function syncListener(handler, opts = {}) {
  const prefix = opts.prefix || "/__sync/";
  return (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith(prefix)) return false;
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "content-type"
    };
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return true;
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const query = Object.fromEntries(url.searchParams);
      if (Array.isArray(opts.log)) opts.log.push({ method: req.method, query, body });
      if (opts.delay > 0) await new Promise((r) => setTimeout(r, opts.delay));
      if (opts.down === "refuse") {
        req.socket.destroy();
        return;
      }
      let out;
      if (typeof opts.down === "number") {
        out = { statusCode: opts.down, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: "Down" }) };
      } else {
        out = await handler({
          requestContext: { http: { method: req.method } },
          queryStringParameters: query,
          rawQueryString: url.search.slice(1),
          body,
          isBase64Encoded: false
        });
      }
      res.writeHead(out.statusCode, { ...out.headers, ...cors });
      res.end(out.body);
    });
    return true;
  };
}
