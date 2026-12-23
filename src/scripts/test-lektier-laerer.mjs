// Whole-page test for lektier-laerer.html (the teacher's screen of Lektier), headless Chrome over CDP (Node 22+).
//   node src/scripts/test-lektier-laerer.mjs [site-root] [scratch-dir] [chrome-port] [http-port]
// The page is served from the site root on http-port; the homework mock (lektier-api/mock-server.mjs) runs on http-port + 1;
// pd3-sync is the in-memory mock on the same server, so nothing leaves the machine. All texts here are invented.
// Prints one "ok"/"FAIL" line per check, writes screenshots into the scratch dir, counts console errors as failures.
import { spawn } from "node:child_process";
import http from "node:http";
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createHandler } from "../../sync/lambda/index.mjs";
import { memoryStorage, syncListener } from "../../sync/mock-server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(process.argv[2] || path.resolve(here, "../.."));
const out = path.resolve(process.argv[3] || path.join(tmpdir(), "lektier-laerer-test"));
const port = process.argv[4] || "9431";
const httpPort = Number(process.argv[5] || 8431);
const mockPort = httpPort + 1;
mkdirSync(out, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ORIGIN = `http://127.0.0.1:${httpPort}`, PAGE = `${ORIGIN}/lektier-laerer.html`;
const MOCK = `http://127.0.0.1:${mockPort}/`, DEAD = "http://127.0.0.1:1/";
const OWNER = "AAAABBBBCCCCDDDD", OTHER = "EEEEFFFFGGGGHHHH";

for (const p of [port, mockPort]) if (await fetch(`http://127.0.0.1:${p}/json/version`).then(() => true, () => false)) {
  console.log(`port ${p} in use. Free it or pass another port. Nothing was run.`);
  process.exit(2);
}

const sync = syncListener(createHandler(memoryStorage()), { prefix: "/__sync/", down: null, delay: 0, log: [] });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const site = http.createServer((req, res) => {
  if (sync(req, res)) return;
  const p = decodeURIComponent(new URL(req.url, ORIGIN).pathname);
  const f = path.join(siteRoot, p);
  if (!f.startsWith(siteRoot) || !existsSync(f) || p === "/") { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" });
  // whatever server the build names, the test never calls it: only its own hook address
  res.end(/lektier\.[0-9a-f]+\.js$/.test(f) ? readFileSync(f, "utf8").replace(/const LEKTIER_URL = "[^"]*"/, 'const LEKTIER_URL = ""') : readFileSync(f));
});
await new Promise((ok, no) => { site.once("error", no); site.listen(httpPort, "127.0.0.1", ok); });
const mock = spawn("node", [path.join(siteRoot, "lektier-api/mock-server.mjs"), String(mockPort)], { stdio: "ignore" });

const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
const cleanup = () => { for (const k of [() => chrome.kill(), () => mock.kill(), () => site.close()]) try { k(); } catch { /* gone */ } };
process.on("exit", cleanup);
setTimeout(() => { console.log("SAFETY TIMEOUT"); cleanup(); process.exit(2); }, 600000);

let tabs;
for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
for (let i = 0; i < 60; i++) { if (await fetch(MOCK + "__reset", { method: "POST", body: "{}" }).then(r => r.ok, () => false)) break; await sleep(200); }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = {}; let errors = [], requests = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") errors.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push("log: " + d.params.entry.text.slice(0, 300) + " " + (d.params.entry.url || ""));
  if (d.method === "Network.requestWillBeSent") requests.push(d.params.request.url);
  if (pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
};
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || "").slice(0, 300);
  return r.result.result.value;
};
let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 300) : ""));
};
const waitFor = async (expr, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(`!!(${expr})`) === true) return true; await sleep(60); }
  return false;
};
for (const d of ["Runtime", "Log", "Page", "Network"]) await send(d + ".enable");

const view = async (width, dark) => {
  await send("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 812 : 800, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
};
const shot = async name => {
  const h = await ev(`Math.ceil(document.documentElement.scrollHeight)`), w = await ev(`window.innerWidth`);
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 8000), scale: 1 } });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
};
let initId = null;
// open the page as a fresh device: empty storage, then the sync code and the server address
async function open({ code = null, url = MOCK, hash = "" } = {}) {
  await send("Page.navigate", { url: "about:blank" });
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "local_storage" });
  if (initId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: initId });
  initId = (await send("Page.addScriptToEvaluateOnNewDocument", { source:
    `window.PD3_SYNC_URL = ${JSON.stringify(ORIGIN + "/__sync/")};
     ${url === null ? "" : `window.PD3_LEKTIER_URL = ${JSON.stringify(url)};`}
     if (location.origin === ${JSON.stringify(ORIGIN)} && ${JSON.stringify(code)} && !sessionStorage.getItem("seeded")) {
       sessionStorage.setItem("seeded", "1"); localStorage.setItem("pd3.sync.v1", JSON.stringify({ code: ${JSON.stringify(code)} })); }` })).result.identifier;
  errors = []; requests = [];
  await send("Page.navigate", { url: PAGE + hash });
  await waitFor(`document.querySelector("#app [data-state]") && document.querySelector("#app [data-state]").dataset.state !== "loading"`);
}
const state = () => ev(`document.querySelector("#app [data-state]")?.dataset.state`);
const text = () => ev(`document.querySelector("#app").textContent`);
const toLektier = () => requests.filter(u => u.startsWith(MOCK) || u.startsWith(DEAD));
// 403 and a refused connection are logged by Chrome itself; nothing else may be
const noErrors = (name, allow) => { const left = errors.filter(e => !(allow && allow.test(e))); check(name + ": no console errors", left.length === 0, left); };
const layout = async name => {
  const r = await ev(`(() => {
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const small = [...document.querySelectorAll("a[href], button, input, select, textarea, summary")].filter(e => e.offsetParent && !e.closest(".sr-only"))
      .map(e => { const b = e.getBoundingClientRect(); return { t: (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 30), w: Math.round(b.width), h: Math.round(b.height) }; })
      .filter(b => b.w > 0 && (b.h < 44 || b.w < 44));
    return { wide, small };
  })()`);
  check(name + ": no sideways scroll", r.wide <= 0, r.wide);
  check(name + ": touch targets at least 44 px", r.small.length === 0, r.small);
};
const each = async (name, fn) => {
  for (const [w, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    await view(w, dark); const n = `${name}-${w}-${dark ? "dark" : "light"}`; await fn(n);
    noErrors(n, /403|ERR_CONNECTION_REFUSED|ERR_UNSAFE_PORT|Failed to load resource/);
  }
  await view(1280, false);
};

// ── PD3-39: the sync code opens the screen ───────────────────────────────────────────────
await view(1280, false);
await open({ code: OWNER });
check("39 owner's code: empty state", await state() === "empty", await text());
check("39 the side is remembered", await ev(`PD3.store.get("pd3.lektier.side.v1", "elev")`) === "laerer");
check("39 the page and its buttons are English", await ev(`document.documentElement.lang + "|" + document.querySelector(".themebtn").title + "|" + document.querySelector(".syncbtn").title`) === "en|Switch to dark|Sync code");
check("39 the switch goes to the learner's screen", await ev(`document.querySelector('.t-side-switch a[lang="da"]:not([aria-current])')?.getAttribute("href")`) === "lektier.html?side=elev");
check("39 the code is in no address sent to the homework server", toLektier().length > 0 && !toLektier().some(u => u.includes(OWNER)), toLektier());
noErrors("39 empty");
await each("39-empty", async n => { await open({ code: OWNER }); await layout(n); await shot(n); });

await open({});
check("39 no sync code: says so", await state() === "nosync" && /sync is set up/.test(await text()), await text());
check("39 no sync code: no request", toLektier().length === 0, toLektier());
await ev(`document.querySelector("#app .btn.go").click()`);
check("39 no sync code: the button opens the sync panel", await waitFor(`document.querySelector(".syncpop") && !document.querySelector(".syncpop").hidden`));
await ev(`document.querySelector("#app .btn.go").click()`);
check("39 no sync code: a second press keeps the panel open", await ev(`document.querySelector(".syncpop").hidden`) === false);
check("39 no sync code: it opens on Scan", await ev(`document.querySelector("#syncTab-scan").getAttribute("aria-selected")`) === "true");
noErrors("39 no code");
await each("39-nosync", async n => { await open({}); await layout(n); await shot(n); });

await open({ code: OTHER });
check("39 another code: no homework for this code", await state() === "other" && /no homework for this code/.test(await text()), await text());
noErrors("39 other code", /403/);
await each("39-other", async n => { await open({ code: OTHER }); await layout(n); await shot(n); });

await open({ code: OWNER, url: DEAD });
check("39 server down: says so", await state() === "down", await text());
noErrors("39 down", /ERR_CONNECTION_REFUSED|ERR_UNSAFE_PORT|Failed to load resource/);
await each("39-down", async n => { await open({ code: OWNER, url: DEAD }); await layout(n); await shot(n); });

for (const width of [320, 360]) { await view(width, false); await open({ code: OWNER }); await layout("39 at " + width); }
await view(1280, false);
await open({ code: OWNER, url: null });
check("39 no server set up: says so, no request", await state() === "off" && toLektier().length === 0, await text());
noErrors("39 off");

console.log(failures ? `\n${failures} FAIL` : "\nall ok");
cleanup(); process.exit(failures ? 1 : 0);
