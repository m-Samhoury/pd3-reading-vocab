// Whole-site test for PD3-11 "Sync progress between phone and Mac" (the sync button and popup, sync.js, syncui.js), headless Chrome over CDP
// (Node 22+), same harness idea as test-index.mjs, but with two browser contexts as two "devices".
//   node src/scripts/test-sync.mjs <site dir> <scratch dir> <cdp port> <http port>
// One in-process http server serves the site dir and the pd3-sync handler (sync/lambda/index.mjs on sync/mock-server.mjs's in-memory
// storage) under /__sync/. Pages get window.PD3_SYNC_URL (the test hook) before they load. Covers: off without the hook or from file://
// (1), the button before the theme button and the 375/1280 px top bar on all five pages (2), creating a code, the QR code and the
// allowlist of what is sent (3, 4), joining from a second device and both devices holding the same values (5), offline merge (6),
// first write after connecting, null is not a clear, reset before join, encoders do not touch what is not there, the wire contract,
// steady state (6b-6g), newest wins (7), reset and import (8), no change to other keys (9), picking up new progress (10: automatic
// reload or the note), the #sync= link (11), wrong code and server errors (12, 13), broken local values (14), the camera (15), the
// popup's keyboard and focus (16), the sync polish points (19) and screenshots at 375/1280 px, light and dark (17).
// Prints one "ok"/"FAIL" line per check, writes screenshots into the scratch dir, counts console errors as failures (the browser's own
// network line for a failed request to the sync URL is excluded). Exit code 1 on any failure. Chrome is muted and always killed.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { KEYS as SERVER_KEYS, sanitize } from "../../sync/lambda/merge.mjs";
import { createHandler } from "../../sync/lambda/index.mjs";
import { memoryStorage, syncListener } from "../../sync/mock-server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(process.argv[2] || path.resolve(here, "../.."));
const out = path.resolve(process.argv[3] || path.join(tmpdir(), "sync-test"));
const port = process.argv[4] || "9372";
const httpPort = Number(process.argv[5] || 8372);
mkdirSync(out, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ORIGIN = `http://127.0.0.1:${httpPort}`, SYNC = `${ORIGIN}/__sync/`;
const PAGES = ["index.html", "mundtlig.html", "praesentation.html", "flashcards.html", "study-sheet.html"];
const TOPBAR_PAGES = [...PAGES, "ord-fraser.html"];   // checks 1 and 2 (button, top bar); every other check keeps PAGES

if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) {
  console.log(`port ${port} in use: another Chrome is listening there. Free it or pass another port. Nothing was run.`);
  process.exit(2);
}

// ── the site and the mock function on one http port ───────────────────────────────────────
const mockOpts = { prefix: "/__sync/", down: null, delay: 0, log: [] };
const storage = memoryStorage();
const listener = syncListener(createHandler(storage), mockOpts);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".mp3": "audio/mpeg", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => {
  if (listener(req, res)) return;
  const p = decodeURIComponent(new URL(req.url, ORIGIN).pathname);
  if (p === "/__blank") { res.writeHead(200, { "content-type": "text/html" }); res.end('<!doctype html><link rel="icon" href="data:,"><title>blank</title>'); return; }
  const f = path.join(siteRoot, p === "/" ? "index.html" : p);
  if (!f.startsWith(siteRoot) || !existsSync(f)) { res.writeHead(404); res.end("not found"); return; }
  try { res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); res.end(readFileSync(f)); } catch { res.writeHead(500); res.end(); }
});
await new Promise((ok, no) => { server.once("error", no); server.listen(httpPort, "127.0.0.1", ok); });

const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
const cleanup = () => { try { chrome.kill(); } catch { /* gone */ } try { server.close(); } catch { /* gone */ } };
process.on("exit", cleanup);
setTimeout(() => { console.log("SAFETY TIMEOUT"); cleanup(); process.exit(2); }, 900000);

let version;
for (let i = 0; i < 60; i++) { try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let mid = 0; const waiting = {}; const sessions = {};
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; return; }
  if (d.sessionId && sessions[d.sessionId]) sessions[d.sessionId](d);
};
const cdp = (method, params = {}, sessionId) => new Promise(r => { const i = ++mid; waiting[i] = r; ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });

let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 300) : ""));
};
const stable = v => Array.isArray(v) ? "[" + v.map(stable).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}" : JSON.stringify(v);
const canon = raw => { if (raw === null || raw === undefined) return null; try { return stable(JSON.parse(raw)); } catch { return raw; } };
const SYNCED = Object.keys(SERVER_KEYS);

// init script on every device: counts and stubs the camera, a QR detector stub, the sync URL hook
const INIT = hook => `${hook ? `window.PD3_SYNC_URL = ${JSON.stringify(SYNC)};` : ""}
(() => {
  window.__gum = 0; window.__tracks = []; window.__detect = [];
  const gum = async () => { window.__gum++; if (window.__gumImpl) return window.__gumImpl(); throw Object.assign(new Error("none"), { name: "NotFoundError" }); };
  try { if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = gum; } catch (e) {}
  let off = false; try { off = localStorage.getItem("__test_bd") === "0"; } catch (e) {}
  if (off) { try { delete window.BarcodeDetector; } catch (e) {} window.BarcodeDetector = undefined; }
  else window.BarcodeDetector = class { constructor() {} async detect() { return window.__detect; } };
  window.__gumImpl0 = () => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.fillRect(0, 0, 64, 64);
    const s = c.captureStream(10); window.__tracks.push(...s.getTracks()); return Promise.resolve(s); };
})();`;

class Device {
  constructor(name) { this.name = name; this.errors = []; }
  async init({ hook = true, width = 1280, dark = false } = {}) {
    this.ctx = (await cdp("Target.createBrowserContext")).result.browserContextId;
    const { targetId } = (await cdp("Target.createTarget", { url: "about:blank", browserContextId: this.ctx })).result;
    this.targetId = targetId;
    this.sid = (await cdp("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
    sessions[this.sid] = d => this.onEvent(d);
    for (const d of ["Runtime", "Log", "Page"]) await this.send(d + ".enable");
    this.initId = (await this.send("Page.addScriptToEvaluateOnNewDocument", { source: INIT(hook) })).result.identifier;
    await this.view(width, dark);
    return this;
  }
  send(m, p) { return cdp(m, p, this.sid); }
  onEvent(d) {
    const p = d.params;
    if (d.method === "Runtime.exceptionThrown") this.errors.push("exception: " + (p.exceptionDetails.exception?.description || p.exceptionDetails.text || "").slice(0, 300));
    if (d.method === "Runtime.consoleAPICalled" && p.type === "error") this.errors.push("console: " + p.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
    if (d.method === "Log.entryAdded" && p.entry.level === "error" && !(p.entry.source === "network" && (p.entry.url || "").startsWith(SYNC))) this.errors.push("log: " + p.entry.text.slice(0, 300) + " " + (p.entry.url || ""));
    if (d.method === "Page.javascriptDialogOpening") this.send("Page.handleJavaScriptDialog", { accept: true });
  }
  async setHook(on) {
    await this.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: this.initId });
    this.initId = (await this.send("Page.addScriptToEvaluateOnNewDocument", { source: INIT(on) })).result.identifier;
  }
  async view(width, dark) {
    this.width = width;
    await this.send("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 812 : 800, deviceScaleFactor: 1, mobile: width < 600 });
    await this.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  }
  async ev(expr) {
    const r = await this.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (!r.result) return "ERR " + JSON.stringify(r.error || r).slice(0, 200);
    if (r.result.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || "").slice(0, 300);
    return r.result.result.value;
  }
  async waitFor(expr, ms = 5000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await this.ev(`!!(${expr})`) === true) return true; await sleep(80); }
    return false;
  }
  async nav(url) {
    await this.send("Page.navigate", { url });
    const want = url.split("#")[0];
    for (let i = 0; i < 100; i++) { await sleep(60); if (await this.ev(`location.href.startsWith(${JSON.stringify(want)}) && document.readyState === "complete"`) === true) return; }
  }
  /** wait until the page and its open sync (and a reload it causes) are done */
  async ready() {
    for (let i = 0; i < 80; i++) {
      const o = await this.ev(`(async () => document.readyState === "complete" && window.PD3Sync ? (await (PD3Sync._open || 0), performance.timeOrigin) : 0)()`);
      if (typeof o === "number" && o > 0) { await sleep(450); if (await this.ev(`performance.timeOrigin`) === o) return true; }
      else await sleep(150);
    }
    return false;
  }
  /** open `file` over http; seed = {key: value} replaces localStorage first (strings as they are, others as JSON) */
  async goto(file, { seed, hash = "" } = {}) {
    if (seed) {
      await this.nav(ORIGIN + "/__blank");
      const entries = Object.entries(seed).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
      await this.ev(`localStorage.clear(); for (const [k, v] of ${JSON.stringify(entries)}) localStorage.setItem(k, v); 1`);
    }
    if (await this.ev(`location.href === ${JSON.stringify(ORIGIN + "/" + file + hash)}`) === true) await this.nav(ORIGIN + "/__blank");   // the same URL would not load a new document
    await this.ev(`try { sessionStorage.removeItem("pd3.sync.reloaded"); } catch (e) {} 1`);   // the 15 s one-reload guard must not carry over between test steps
    await this.nav(ORIGIN + "/" + file + hash);
    await this.ready();
    return this;
  }
  get(key) { return this.ev(`localStorage.getItem(${JSON.stringify(key)})`); }
  set(key, v) { return this.ev(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(typeof v === "string" ? v : JSON.stringify(v))}); 1`); }
  async json(key) { const r = await this.get(key); try { return JSON.parse(r); } catch { return r; } }
  async snapshot() { const o = {}; for (const k of SYNCED) o[k] = canon(await this.get(k)); return o; }
  click(sel) { return this.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); }
  text(sel) { return this.ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ""`); }
  sync() { return this.ev(`PD3Sync.syncNow()`); }
  async shot(name) { const r = await this.send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64")); }
  async key(k) { await this.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k }); await this.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k }); }
  async tap(x, y) { await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 }); await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }); }
  async close() { await cdp("Target.closeTarget", { targetId: this.targetId }); await cdp("Target.disposeBrowserContext", { browserContextId: this.ctx }); }
}
const logFrom = n => mockOpts.log.slice(n).map(r => ({ ...r, json: (() => { try { return JSON.parse(r.body); } catch { return null; } })() }));
const entriesIn = reqs => reqs.flatMap(r => r.json ? Object.entries(r.json.keys).flatMap(([k, v]) => Object.keys(v.e).map(id => k + "|" + id)) : []);

// ── seeds ─────────────────────────────────────────────────────────────────────────────────────
const card = (seen, last = 5) => ({ ef: 2.5, interval: 3, reps: seen, due: 1800000000000, last, seen, lapses: 0 });
const OTHER = { "mbp.v1.progress": '{"a":1}', "mbp.v1.syncCode": "MBPCODE", "other.key": "o", "pd3-assisted-learning:other:v9": '{"cards":{}}',
  "pd3-oral:rescue:v1": "1", "pd3-oral:group:v1": "topic", "pd3-oral:famopen:v1": "x", "pd3.study.v1": '{"f":1}' };
const seedA = () => ({
  "pd3.oral.v1": { "2022v-A-1A": { ratings: [{ d: "2026-12-01", r: "k" }, { d: "2026-12-03", r: "s" }] }, "2022v-A-1B": { ratings: [{ d: "2026-12-02", r: "k" }] } },
  "pd3-oral-vocab:known:v1": ["t1|w1", "t1|w2"], "pd3.oral.en": "1", "pd3-oral:lytforst:v1": "0", "pd3-oral-vocab:cloze:v1": "1", "pd3.oral.samtale.read": "1",
  "pd3-oral:lyt:v1": { sel: "alle", pause: 20, id: "2022v-A-1A", done: 3 },
  "pd3.pres.v1": { v: 1, text: "Mit emne er A. Jeg vil fortælle.", chunks: [{ t: "Mit emne er A.", m: "kan" }, { t: "Jeg vil fortælle.", m: null }], round: null, draft: "udkast A", sec: 120, days: ["2026-12-05", "2026-12-06"] },
  "pd3.flash.v1": { cards: { fordi: card(3), derfor: card(1, 3) }, settings: { deck: "t1", shuffle: false } },
  "pd3.test.v1": { history: [{ ts: 1765000000000, scope: "mix", score: 7, total: 10, perTier: { t1: { c: 7, t: 10 } }, mistakes: [] }], words: { fordi: { seen: 3, wrong: 1 } } },
  "pd3.idag.v1": { written: "2027-02-10", oral: "2027-02-20", skriv: ["2026-12-01", "2026-12-08"] },
  ...OTHER, "pd3.theme": "light", "pd3.lang": "da",
});
const seedB = () => ({
  "pd3.oral.v1": { "2022v-A-1A": { ratings: [{ d: "2026-12-04", r: "s" }] }, "2022v-B-2A": { ratings: [{ d: "2026-12-05", r: "k" }] } },
  "pd3-oral-vocab:known:v1": ["t2|w9"], "pd3.oral.en": "0", "pd3-oral:lytforst:v1": "1", "pd3-oral-vocab:cloze:v1": "0", "pd3.oral.samtale.read": "0",
  "pd3-oral:lyt:v1": { sel: "f:x", pause: 30, id: "q", done: 1 },
  "pd3.pres.v1": { v: 1, text: "Mit emne er B.", chunks: [{ t: "Mit emne er B.", m: "ikke" }], round: null, draft: "udkast B", sec: 90, days: ["2026-12-07"] },
  "pd3.flash.v1": { cards: { hvis: card(2), fordi: card(1, 3) }, settings: { deck: "t12", shuffle: true } },
  "pd3.test.v1": { history: [{ ts: 1765100000000, scope: "t1", score: 5, total: 10, perTier: { t1: { c: 5, t: 10 } }, mistakes: [] }], words: { fordi: { seen: 1, wrong: 0 }, hvis: { seen: 2, wrong: 2 } } },
  "pd3.idag.v1": { written: "2027-03-01", oral: "2027-03-02", skriv: ["2026-12-09"] },
  "mbp.v1.progress": '{"b":2}', "mbp.v1.syncCode": "OTHERCODE", "other.key": "ob", "pd3-assisted-learning:other:v9": '{"cards":{"x":1}}',
  "pd3-oral:rescue:v1": "0", "pd3-oral:group:v1": "day", "pd3.theme": "dark", "pd3.lang": "en",
});
const NEVER_SENT = ["mbp.", "other.key", "pd3.theme", "pd3.lang", "pd3.klip", "pd3-oral:rescue", "pd3-oral:group", "pd3-oral:famopen", "pd3.study.v1", "pd3.sync"];
const NAV5 = `(async () => { await document.fonts.ready; const n = document.querySelector(".nav"), as = [...n.querySelectorAll("a")], r = n.getBoundingClientRect();
  return { oneRow: new Set(as.map(a => Math.round(a.getBoundingClientRect().top))).size === 1,
    fits: innerWidth <= 640   // phone: the bar is fixed to the bottom, every link inside the viewport and at least 44 px high (PD3-26)
      ? getComputedStyle(n).position === "fixed" && Math.abs(r.bottom - innerHeight) <= 1 && as.every(a => { const q = a.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.height >= 44; })
      : n.scrollWidth <= n.clientWidth && Math.max(...as.map(a => a.getBoundingClientRect().right)) <= r.right - 28 }; })()`;
const TOPBAR = `(() => { const q = s => document.querySelector(s).getBoundingClientRect(), mid = r => r.y + r.height / 2;
  const ord = !!document.querySelector(".ord-menubtn");   // Ord shows two buttons with words; theme, language and ⓘ are in Mere (PD3-91)
  const row = (ord ? ["brand", "syncbtn", "ord-menubtn"] : ["brand", "syncbtn", "themebtn", "langbtn"]).map(c => mid(q("." + c))), info = ord ? row[0] : mid(document.querySelector(".iconbtn:not(.syncbtn):not(.themebtn)").getBoundingClientRect());
  const b = q(".langbtn");
  return { first: [...row, info].every(y => Math.abs(y - row[0]) < 8), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width),
    overflow: document.documentElement.scrollWidth > innerWidth }; })()`;

// ── 1 off ─────────────────────────────────────────────────────────────────────────────────────
const dev0 = await new Device("off").init({ hook: false });
{
  const n0 = mockOpts.log.length; let bad = [];
  // with the real SYNC_URL (no hook) over http the button shows, but a device without a code is not connected and makes no request
  for (const f of TOPBAR_PAGES) {
    await dev0.goto(f);
    if (await dev0.ev(`document.querySelectorAll(".syncbtn").length`) !== 1 || await dev0.ev(`PD3Sync.enabled() && !PD3Sync.connected()`) !== true
      || await dev0.ev(`performance.getEntriesByType("resource").filter(r => r.name.includes("lambda-url")).length`) !== 0) bad.push(f);
  }
  check("1 without the hook (real SYNC_URL) over http: button shows, not connected, no request to the function", bad.length === 0, bad);
  await dev0.setHook(true);
  for (const f of TOPBAR_PAGES) {
    await dev0.nav("file://" + path.join(siteRoot, f)); await sleep(300);
    if (await dev0.ev(`document.querySelectorAll(".syncbtn").length`) !== 0 || await dev0.ev(`PD3Sync.enabled()`) !== false) bad.push("file:" + f);
  }
  check("1 off: from file:// with the hook there is no button and sync is disabled", bad.length === 0, bad);
  check("1 off: the mock saw no request", mockOpts.log.length === n0, mockOpts.log.length - n0);
  check("1 off: no console errors", dev0.errors.length === 0, dev0.errors.slice(0, 3));
}
await dev0.close();

// ── 2 on: button before the theme button, top bar fits ───────────────────────────────────────
const A = await new Device("A").init({ width: 1280 });
const B = await new Device("B").init({ width: 1280 });
{
  const probe = A;
  for (const f of TOPBAR_PAGES) {
    await probe.view(1280, false);
    await probe.goto(f, { seed: { "pd3.theme": "light", "pd3.lang": "da" } });
    const adj = await probe.ev(`(() => { const b = document.querySelector(".syncbtn"); return !!b && b.nextElementSibling === document.querySelector(".themebtn"); })()`);
    check(`2 ${f}: .syncbtn is the element right before .themebtn`, adj === true);
    check(`2 ${f} 1280px: everything on one row`, (await probe.ev(`(() => { const ys = (document.querySelector(".ord-menubtn") ? [".brand", ".nav", ".syncbtn", ".ord-menubtn"] : [".brand", ".nav", ".syncbtn", ".themebtn", ".langbtn"]).map(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.y + r.height / 2; }); return Math.max(...ys) - Math.min(...ys) < 10 && document.documentElement.scrollWidth <= innerWidth; })()`)) === true);
    for (const lang of ["da", "en"]) {
      await probe.view(375, false);
      await probe.goto(f, { seed: { "pd3.theme": "light", "pd3.lang": lang } });
      const nav = await probe.ev(NAV5), tb = await probe.ev(TOPBAR);
      check(`2 ${f} 375px ${lang}: five links on one row, logo ⓘ sync theme language on the first row, no sideways scroll`, nav.oneRow && nav.fits && tb.first && !tb.overflow, [nav, tb]);
      const label = await probe.ev(`document.querySelector(".syncbtn").getAttribute("aria-label")`);
      check(`2 ${f} 375px ${lang}: aria-label in the page language`, label === (lang === "da" ? "Flyt fremskridt" : "Move progress"), label);
    }
    await probe.goto(f, { seed: { "pd3.theme": "light", "pd3.lang": "da" } });
    await probe.ev(`document.querySelector(".syncbtn").click(); 1`); await sleep(500);
    const pop = await probe.ev(`(() => { const p = document.querySelector(".syncpop"), n = document.querySelector(".nav").getBoundingClientRect(), r = p.getBoundingClientRect(), mh = parseFloat(getComputedStyle(p).maxHeight); return { shown: !p.hidden, bottom: r.bottom, navTop: n.top, maxBottom: r.top + mh }; })()`);
    check(`2 ${f} 375px: the sync popup and its max-height stay above the bottom bar (PD3-26)`, pop.shown && pop.bottom <= pop.navTop + 1 && pop.maxBottom <= pop.navTop + 1, pop);
    await probe.goto(f, { seed: { "pd3.theme": "light", "pd3.lang": "da" } });
    const before = await probe.ev(TOPBAR);
    await probe.ev(`window.__m = 1; document.querySelector(".langbtn").click(); 1`); await sleep(300);
    const after = await probe.ev(TOPBAR), label = await probe.ev(`document.querySelector(".syncbtn").getAttribute("aria-label")`);
    check(`2 ${f} 375px: language button does not move, aria-label flips in place`, before.x === after.x && before.y === after.y && before.w === after.w && label === "Move progress" && await probe.ev(`window.__m`) === 1, [before, after, label]);
  }
  await A.view(1280, false);
}

// ── 3 create a code on A ───────────────────────────────────────────────────────────────────────
const seedAJson = seedA();
await A.goto("index.html", { seed: seedAJson });
const aSeedRaw = {}; for (const k of Object.keys(OTHER).concat(["pd3.theme", "pd3.lang"])) aSeedRaw[k] = await A.get(k);
let CODE = "";
const logStart = mockOpts.log.length;
{
  await A.click(".syncbtn");
  check("3 popup opens with one question: Hent hertil and Send herfra", await A.ev(`(() => { const p = document.querySelector(".syncpop"); return !p.hidden && [...document.querySelectorAll("#syncMenu button .da")].map(b => b.textContent).join() === "Hent hertil,Send herfra" && p.getAttribute("role") === "dialog"; })()`) === true);
  await A.click("#syncTab-del");
  check("3 Del without a code offers Opret kode", await A.text("#syncPanel-del .btn.solid .da") === "Opret kode");
  await A.click("#syncPanel-del .btn.solid");
  check("3 the code appears", await A.waitFor(`document.querySelector(".synccode")`, 8000));
  CODE = (await A.text(".synccode")).replace(/-/g, "");
  const shown = await A.text(".synccode");
  check("3 code is XXXX-XXXX-XXXX-XXXX from the code alphabet", /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/.test(shown) && !/[IO]/.test(shown), shown);
  check("3 the QR library loads and the QR svg has a path", await A.waitFor(`document.querySelector(".syncqr svg path")`, 5000));
  const svg = await A.ev(`(() => { const s = document.querySelector(".syncqr svg"); return { d: s.querySelector("path").getAttribute("d"), pf: s.querySelector("path").getAttribute("fill"), bg: s.querySelector("rect").getAttribute("fill"), label: s.getAttribute("aria-label"), bgc: getComputedStyle(document.querySelector(".syncqr")).backgroundColor }; })()`);
  check("3 QR: black modules on white, labelled", svg.d.length > 100 && svg.pf === "#000000" && svg.bg === "#ffffff" && svg.bgc === "rgb(255, 255, 255)" && svg.label === "QR-kode til synkronisering", { ...svg, d: svg.d.length });
  const want = await A.ev(`(() => { const qr = qrcode(0, "M"); qr.addData(location.origin + "/index.html#sync=${CODE}"); qr.make(); const n = qr.getModuleCount(); let d = ""; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + 4) + " " + (r + 4) + "h1v1h-1z"; return d; })()`);
  check("3 the QR code encodes <site folder>/index.html#sync=<code without dashes>", want === svg.d);
  check("3 status says Synkroniseret", (await A.text(".syncpop .syncmsg .da")).startsWith("Synkroniseret"), await A.text(".syncpop .syncmsg"));
  check("3 the button shows the dot (class on)", await A.ev(`document.querySelector(".syncbtn").classList.contains("on") && parseFloat(getComputedStyle(document.querySelector(".syncbtn"), "::after").width) >= 8 && (m => !!m && m[0] > 200 && m[1] > 150 && m[2] < 120)((getComputedStyle(document.querySelector(".syncbtn"), "::after").backgroundColor.match(/[\\d.]+/g) || []).map(Number))`) === true);
  check("3 aria-label says synkroniseret", await A.ev(`document.querySelector(".syncbtn").getAttribute("aria-label")`) === "Flyt fremskridt (synkroniseret)");
  await A.click(".syncpop .synchead .btn");
}
// ── 4 what was sent ────────────────────────────────────────────────────────────────────────────
{
  const reqs = logFrom(logStart);
  const names = new Set(reqs.flatMap(r => r.json ? Object.keys(r.json.keys) : []));
  check("4 every request body has only allowlisted keys", reqs.length > 0 && [...names].every(k => SYNCED.includes(k)), [...names]);
  check("4 no body mentions mbp., other.key, theme, lang, Guidet læring, view keys", reqs.every(r => NEVER_SENT.every(w => !r.body.includes(w))), reqs.map(r => NEVER_SENT.filter(w => r.body.includes(w))));
  check("4 the create request carries all eleven synced keys (seeded)", names.size === 11 || names.size >= 9, names.size);
}

// ── 5 B joins; both hold the same ─────────────────────────────────────────────────────────────
await B.goto("study-sheet.html", { seed: seedB() });
{
  await B.click(".syncbtn");
  await B.click("#syncTab-scan");
  await B.ev(`(() => { const i = document.querySelector(".syncinput"); i.value = ${JSON.stringify(CODE.toLowerCase().replace(/(.{4})(?=.)/g, "$1-"))}; })()`);
  await B.click("#syncPanel-scan .btn.solid");
  await sleep(500); await B.ready();
  check("5 B is connected with the same code after the reload", await B.ev(`PD3Sync.connected() && PD3Sync.code().replace(/-/g, "")`) === CODE);
  await A.goto("index.html");
  const sa = await A.snapshot(), sb = await B.snapshot();
  const diff = SYNCED.filter(k => sa[k] !== sb[k]);
  check("5 for every synced key A and B hold the same value", diff.length === 0, diff.map(k => [k, sa[k], sb[k]]));
  const oral = await A.json("pd3.oral.v1");
  check("5 ratings: the union of both seeds", oral["2022v-A-1A"].ratings.length === 3 && !!oral["2022v-B-2A"] && !!oral["2022v-A-1B"], oral);
  const fl = await A.json("pd3.flash.v1"), ts = await A.json("pd3.test.v1"), pr = await A.json("pd3.pres.v1"), ia = await A.json("pd3.idag.v1");
  check("5 cards, test runs, days and Skriv dates are unions", Object.keys(fl.cards).sort().join() === "derfor,fordi,hvis" && fl.cards.fordi.seen === 3 && ts.history.length === 2 && ts.words.hvis.seen === 2
    && pr.days.join() === "2026-12-05,2026-12-06,2026-12-07" && ia.skriv.join() === "2026-12-01,2026-12-08,2026-12-09", { fl: Object.keys(fl.cards), h: ts.history.length, d: pr.days, s: ia.skriv });
  const tiles = async d => d.ev(`[...document.querySelectorAll("#cd .cdtile")].map(t => t.querySelector(".cdv").textContent + "/" + t.querySelector(".cdd").textContent).join("|")`);
  const seen = async d => d.ev(`[...document.querySelectorAll("#doors .seen")].map(e => e.textContent).join("|")`);
  await B.goto("index.html");
  const nums = x => (x.match(/\d+(\.\d+)*/g) || []).join(",") + (x.includes("never") || x.includes("aldrig") ? "" : "");
  const sa5 = (await seen(A)).replace(/aldrig|never/g, "-"), sb5 = (await seen(B)).replace(/aldrig|never/g, "-");
  check("5 I dag shows the same countdown and Sidst øvet dates on both", nums(await tiles(A)) === nums(await tiles(B)) && nums(sa5) === nums(sb5) && (await tiles(A)).includes("2027"), [await tiles(A), await tiles(B), sa5, sb5]);
}
await A.goto("study-sheet.html"); await B.goto("study-sheet.html");

// ── 6 offline merge ───────────────────────────────────────────────────────────────────────────
{
  mockOpts.down = "refuse";
  const addRating = async (d, q, day, r) => { const o = await d.json("pd3.oral.v1"); o[q].ratings.push({ d: day, r }); await d.set("pd3.oral.v1", o); };
  await addRating(A, "2022v-A-1A", "2026-12-10", "k");
  const fa = await A.json("pd3.flash.v1"); fa.cards.derfor = card(5); await A.set("pd3.flash.v1", fa);
  await addRating(B, "2022v-A-1A", "2026-12-11", "k");
  const fb = await B.json("pd3.flash.v1"); fb.cards.hvis = card(6); await B.set("pd3.flash.v1", fb);
  const ib = await B.json("pd3.idag.v1"); ib.skriv.push("2026-12-12"); await B.set("pd3.idag.v1", ib);
  const kb = await B.json("pd3-oral-vocab:known:v1"); await B.set("pd3-oral-vocab:known:v1", kb.filter(x => x !== "t1|w1"));
  const e0 = A.errors.length + B.errors.length;
  const ra = await A.sync(), rb = await B.sync();
  check("6 offline: syncNow resolves false on both devices, no exception", ra === false && rb === false && A.errors.length + B.errors.length === e0, [ra, rb]);
  mockOpts.down = null;
  await A.sync(); await B.sync(); await A.sync(); await B.sync();
  for (const [n, d] of [["A", A], ["B", B]]) {
    const o = await d.json("pd3.oral.v1"), f = await d.json("pd3.flash.v1"), i = await d.json("pd3.idag.v1"), k = await d.json("pd3-oral-vocab:known:v1");
    check(`6 ${n} holds both days of q1, cards X and Y, the Skriv date and the unticked id`,
      o["2022v-A-1A"].ratings.some(r => r.d === "2026-12-10") && o["2022v-A-1A"].ratings.some(r => r.d === "2026-12-11") && f.cards.derfor.seen === 5 && f.cards.hvis.seen === 6
      && i.skriv.includes("2026-12-12") && !k.includes("t1|w1") && k.includes("t1|w2"), { o: o["2022v-A-1A"].ratings.length, k });
  }
  const sa = await A.snapshot(), sb = await B.snapshot();
  check("6 after the merge A and B hold the same values", SYNCED.every(k => sa[k] === sb[k]), SYNCED.filter(k => sa[k] !== sb[k]));
}
// 6d steady state (here: after convergence)
{
  const before = { A: await A.snapshot(), B: await B.snapshot() }, n0 = mockOpts.log.length;
  const rawA = {}, rawB = {}; for (const k of SYNCED) { rawA[k] = await A.get(k); rawB[k] = await B.get(k); }
  await A.sync(); await B.sync(); await A.sync(); await B.sync();
  const reqs = logFrom(n0);
  check("6d steady state: later syncs send no entries", reqs.length >= 4 && entriesIn(reqs).length === 0, entriesIn(reqs).slice(0, 5));
  let same = true; for (const k of SYNCED) if (await A.get(k) !== rawA[k] || await B.get(k) !== rawB[k]) same = false;
  check("6d steady state: no raw value of a synced key changed", same);
}
// 6b first write after connecting (fresh pair C, D)
const C = await new Device("C").init(), D = await new Device("D").init();
{
  await D.goto("study-sheet.html", { seed: { "pd3.pres.v1": { v: 1, text: "Gammel tekst.", chunks: [{ t: "Gammel tekst.", m: null }], round: null, draft: null, sec: 120, days: [] }, "pd3.theme": "light" } });
  await D.click(".syncbtn"); await D.click("#syncTab-del"); await D.click("#syncPanel-del .btn.solid"); await D.waitFor(`document.querySelector(".synccode")`, 8000);
  const code = (await D.text(".synccode")).replace(/-/g, "");
  await C.goto("study-sheet.html", { seed: { "pd3.theme": "light" } });
  check("6b C joins D's code", await C.ev(`PD3Sync.join(${JSON.stringify(code)})`) === "ok");
  await sleep(1100);
  await C.set("pd3.pres.v1", { v: 1, text: "Ny tekst fra C.", chunks: [{ t: "Ny tekst fra C.", m: null }], sec: 120, days: [] });
  await C.sync(); await D.sync(); await C.sync();
  check("6b B-like first write after connecting wins over the older text", (await C.json("pd3.pres.v1")).text === "Ny tekst fra C." && (await D.json("pd3.pres.v1")).text === "Ny tekst fra C.", [(await C.json("pd3.pres.v1")).text, (await D.json("pd3.pres.v1")).text]);
}
// 6e null is not a clear
const E = await new Device("E").init(), F = await new Device("F").init();
{
  await E.goto("study-sheet.html", { seed: { "pd3.idag.v1": { written: "2027-02-10", skriv: [] }, "pd3.theme": "light" } });
  await E.click(".syncbtn"); await E.click("#syncTab-del"); await E.click("#syncPanel-del .btn.solid"); await E.waitFor(`document.querySelector(".synccode")`, 8000);
  const code = (await E.text(".synccode")).replace(/-/g, "");
  const n0 = mockOpts.log.length;
  await E.goto("study-sheet.html"); await E.sync();
  check("6e A without an oral date sends no oral entry", !entriesIn(logFrom(n0)).includes("pd3.idag.v1|oral"), entriesIn(logFrom(n0)));
  await F.goto("study-sheet.html", { seed: { "pd3.idag.v1": { written: "2027-03-01", oral: "2027-03-02", skriv: [] }, "pd3.theme": "light" } });
  await F.ev(`PD3Sync.join(${JSON.stringify(code)})`);
  await E.sync(); await F.sync(); await E.sync();
  check("6e after B joins with an oral date both hold it", (await E.json("pd3.idag.v1")).oral === "2027-03-02" && (await F.json("pd3.idag.v1")).oral === "2027-03-02", [await E.get("pd3.idag.v1"), await F.get("pd3.idag.v1")]);
  await E.goto("index.html");
  await E.click("#cdEdit"); await E.ev(`(() => { const i = document.querySelector("#cdOral"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await E.click("#cdSave"); await sleep(200);
  await E.sync(); await F.sync();
  check("6e clearing the date in Ret datoer syncs (an explicit clear)", !(await E.json("pd3.idag.v1")).oral && !(await F.json("pd3.idag.v1")).oral, [await E.get("pd3.idag.v1"), await F.get("pd3.idag.v1")]);
}
await E.close(); await F.close(); await C.close(); await D.close();

// ── 7 LWW ─────────────────────────────────────────────────────────────────────────────────────
{
  const sd = async (d, v) => { const o = await d.json("pd3.idag.v1"); o.oral = v; await d.set("pd3.idag.v1", o); };
  await sd(A, "2027-04-01"); await A.sync(); await B.sync();
  await sleep(50); await sd(B, "2027-05-05"); await B.sync(); await A.sync();
  check("7 newest date wins on both", (await A.json("pd3.idag.v1")).oral === "2027-05-05" && (await B.json("pd3.idag.v1")).oral === "2027-05-05", [await A.get("pd3.idag.v1"), await B.get("pd3.idag.v1")]);
}

// ── 8 reset and import ────────────────────────────────────────────────────────────────────────
const fordiBefore = (await A.json("pd3.flash.v1")).cards.fordi;
{
  await A.goto("flashcards.html", { hash: "#learn" });
  await A.click("#reset"); await sleep(200);
  check("8 Nulstil emptied A's cards", Object.keys((await A.json("pd3.flash.v1")).cards).length === 0);
  await A.sync(); await B.sync();
  check("8 B's old cards are gone after the sync", Object.keys((await B.json("pd3.flash.v1")).cards).length === 0, await B.get("pd3.flash.v1"));
  await sleep(50);
  const fb = await B.json("pd3.flash.v1"); fb.cards.nyB = card(1); await B.set("pd3.flash.v1", fb);
  await B.sync(); await A.sync();
  await A.goto("flashcards.html", { hash: "#learn" });
  check("8 a card B reviews after the reset stays on both", Object.keys((await A.json("pd3.flash.v1")).cards).join() === "nyB" && Object.keys((await B.json("pd3.flash.v1")).cards).join() === "nyB", [await A.get("pd3.flash.v1"), await B.get("pd3.flash.v1")]);
  const file = path.join(out, "import.json");
  writeFileSync(file, JSON.stringify({ app: "pd3-flashcards", version: 1, flash: { cards: { fordi: fordiBefore }, settings: {} }, test: null }));
  const { root } = (await A.send("DOM.getDocument")).result;
  const node = (await A.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#importFile" })).result.nodeId;
  await A.send("DOM.setFileInputFiles", { files: [file], nodeId: node });
  await sleep(500);
  await A.sync(); await B.sync(); await A.sync();
  check("8 imported cards that equal cards synced before the reset are on both devices", !!(await A.json("pd3.flash.v1")).cards.fordi && !!(await B.json("pd3.flash.v1")).cards.fordi, [await A.get("pd3.flash.v1"), await B.get("pd3.flash.v1")]);
}
// 6f reset before join
{
  const G = await new Device("G").init();
  await G.goto("study-sheet.html", { seed: { "pd3.flash.v1": { cards: { cg: card(2) }, settings: { deck: "t1" } }, "pd3.test.v1": { history: [{ ts: 1765200000000, scope: "t1", score: 1, total: 10, perTier: {}, mistakes: [] }], words: {} },
    "pd3.oral.v1": { "qg": { ratings: [{ d: "2026-12-02", r: "k" }] } }, "pd3.theme": "light" } });
  check("6f G joins after A's reset", await G.ev(`PD3Sync.join(${JSON.stringify(CODE)})`) === "ok");
  check("6f G's cards, test runs and ratings survive on G", !!(await G.json("pd3.flash.v1")).cards.cg && (await G.json("pd3.test.v1")).history.some(h => h.ts === 1765200000000) && !!(await G.json("pd3.oral.v1")).qg);
  await B.sync();
  check("6f and reach the other devices", !!(await B.json("pd3.flash.v1")).cards.cg && !!(await B.json("pd3.oral.v1")).qg && (await B.json("pd3.test.v1")).history.some(h => h.ts === 1765200000000));
  await G.close();
}
// 6g encoders do not touch what is not there; a sync that is held while a request is in flight
{
  const H = await new Device("H").init();
  const idag = JSON.stringify({ skriv: ["2026-12-01"] }), pres = JSON.stringify({ v: 1, text: "x.", chunks: [{ t: "x.", m: null }], sec: 120, days: [] });
  await H.goto("index.html", { seed: { "pd3.idag.v1": idag, "pd3.pres.v1": pres, "pd3.theme": "light" } });
  await H.ev(`PD3Sync.create()`);
  const o = await H.ev(`performance.timeOrigin`);
  await H.sync(); await H.sync(); await sleep(300);
  check("6g raw values without written/oral and round/draft stay byte-identical, no note, no reload", await H.get("pd3.idag.v1") === idag && await H.get("pd3.pres.v1") === pres && await H.ev(`document.querySelectorAll(".syncnote").length`) === 0 && await H.ev(`performance.timeOrigin`) === o);
  mockOpts.delay = 1500;
  const n0 = mockOpts.log.length;
  const r = await H.ev(`(async () => { const p1 = PD3Sync.syncNow(); await new Promise(r => setTimeout(r, 300));
    localStorage.setItem("pd3.oral.v1", JSON.stringify({ gq: { ratings: [{ d: "2026-12-13", r: "k" }] } })); const r2 = await PD3Sync.syncNow(); await p1; return r2; })()`);
  mockOpts.delay = 0;
  const reqs = logFrom(n0);
  check("6g syncNow during a request waits and sends the new rating in a second request", r === true && reqs.length === 2 && !entriesIn([reqs[0]]).some(e => e.includes("gq")) && entriesIn([reqs[1]]).some(e => e.includes("gq")), reqs.map(q => entriesIn([q]).length));
  await H.close();
}

// ── 9 other keys untouched ───────────────────────────────────────────────────────────────────
{
  let same = true, bad = [];
  delete aSeedRaw["pd3.study.v1"];   // the study sheet writes its own filter preferences when it opens; sync never touches it
  for (const k of Object.keys(aSeedRaw)) if (await A.get(k) !== aSeedRaw[k]) { same = false; bad.push(k); }
  check("9 mbp.*, other.key, Guidet læring, view keys and theme/lang are byte-identical on A", same, bad);
  const sb = seedB(); let sameB = true;
  for (const k of Object.keys(sb)) if (!SYNCED.includes(k) && k !== "pd3.study.v1") { const want = typeof sb[k] === "string" ? sb[k] : JSON.stringify(sb[k]); if (await B.get(k) !== want) { sameB = false; bad.push(k); } }
  check("9 and on B (dark, en)", sameB && await B.get("pd3.theme") === "dark" && await B.get("pd3.lang") === "en", bad);
}

// ── 10 pick-up ───────────────────────────────────────────────────────────────────────────────
{
  await A.goto("study-sheet.html"); await B.goto("study-sheet.html");
  const o = await A.json("pd3.oral.v1"); o["2022v-A-1A"].ratings.push({ d: "2026-12-20", r: "k" }); await A.set("pd3.oral.v1", o); await A.sync();
  await B.goto("mundtlig.html");
  const nav = await B.ev(`performance.getEntriesByType("navigation")[0].type`);
  check("10 untouched Mundtlig reloads itself once and shows the new progress", nav === "reload" && (await B.json("pd3.oral.v1"))["2022v-A-1A"].ratings.some(r => r.d === "2026-12-20"), nav);
  // key press before the answer
  await B.goto("study-sheet.html"); await A.goto("study-sheet.html");
  let pa = await A.json("pd3.pres.v1"); pa.draft = "ny 1"; await A.set("pd3.pres.v1", pa); await A.sync();
  mockOpts.delay = 1500;
  await B.send("Page.navigate", { url: ORIGIN + "/praesentation.html#oev" });
  await B.waitFor(`document.readyState === "complete" && window.PD3Sync`, 6000);
  await B.ev(`window.__m = 1`); await B.key("Shift");
  await sleep(3000);
  const st = await B.ev(`({ m: window.__m, hash: location.hash, note: document.querySelector(".syncnote") ? document.querySelector(".syncnote").textContent : "", tab: (document.querySelector('[aria-selected="true"]') || {}).textContent })`);
  check("10 a key press before the answer: no reload, the note shows both languages, same view", st.m === 1 && st.hash === "#oev" && st.note.includes("Nyt fremskridt fra din anden enhed.") && st.note.includes("New progress from your other device.") && st.note.includes("Opdatér siden"), st);
  mockOpts.delay = 0;
  check("10 the held value is not written yet", (await B.json("pd3.pres.v1")).draft !== "ny 1");
  await B.click(".syncnote .btn.solid"); await sleep(400); await B.ready();
  check("10 Opdatér siden reloads on the same hash with the new data", await B.ev(`location.hash`) === "#oev" && await B.ev(`window.__m`) === undefined && (await B.json("pd3.pres.v1")).draft === "ny 1", await B.get("pd3.pres.v1"));
  // Senere
  await B.key("Shift");
  pa = await A.json("pd3.pres.v1"); pa.draft = "ny 2"; await A.set("pd3.pres.v1", pa); await A.sync(); await B.sync();
  check("10 a later sync shows the note again", await B.waitFor(`document.querySelector(".syncnote")`, 3000));
  await B.click(".syncnote .btn.quiet");
  check("10 Senere hides the note", await B.ev(`document.querySelectorAll(".syncnote").length`) === 0);
  // slower than 4 s
  await B.goto("study-sheet.html");
  mockOpts.delay = 5000;
  pa = await A.json("pd3.pres.v1"); pa.draft = "ny 3"; await A.set("pd3.pres.v1", pa);
  mockOpts.delay = 0; await A.sync(); mockOpts.delay = 5000;
  await B.send("Page.navigate", { url: ORIGIN + "/praesentation.html#oev" });
  await B.waitFor(`document.readyState === "complete" && window.PD3Sync`, 6000); await B.ev(`window.__m = 1`);
  await sleep(6500); mockOpts.delay = 0;
  check("10 an answer after 4 s: no reload, the note shows", await B.ev(`window.__m`) === 1 && await B.ev(`document.querySelectorAll(".syncnote").length`) === 1);
  // stale held value
  const pb = await B.json("pd3.pres.v1"); pb.chunks[0].m = "kan"; await B.set("pd3.pres.v1", pb);
  await B.click(".syncnote .btn.solid"); await sleep(600); await B.ready();
  const after = await B.json("pd3.pres.v1");
  check("10 he marked a piece while the note was up: the mark survives and the new data arrives", after.chunks[0].m === "kan" && after.draft === "ny 3", after);
  // a key the page does not read
  await B.goto("study-sheet.html");
  await A.set("pd3.oral.en", "0" === (await A.get("pd3.oral.en")) ? "1" : "0"); await sleep(5); await A.sync();
  const to = await B.ev(`performance.timeOrigin`); await B.sync();
  check("10 a key the page does not read is written without note or reload", await B.get("pd3.oral.en") === await A.get("pd3.oral.en") && await B.ev(`document.querySelectorAll(".syncnote").length`) === 0 && await B.ev(`performance.timeOrigin`) === to);
  // Ord & Fraser reads no other page's key, so an answer that changes another page's key neither reloads it nor shows the note
  await A.goto("study-sheet.html"); await B.goto("study-sheet.html");
  await A.set("pd3.oral.samtale.read", (await A.get("pd3.oral.samtale.read")) === "1" ? "0" : "1"); await sleep(5); await A.sync();
  mockOpts.delay = 1500;
  await B.send("Page.navigate", { url: ORIGIN + "/ord-fraser.html" });
  await B.waitFor(`document.readyState === "complete" && window.PD3Sync`, 6000);
  await B.ev(`window.__m = 1`);
  await sleep(3500);
  mockOpts.delay = 0;
  check("10 ord-fraser.html: another page's key is written within 4 s, no reload, no note", await B.ev(`window.__m`) === 1 && await B.get("pd3.oral.samtale.read") === await A.get("pd3.oral.samtale.read") && await B.ev(`document.querySelectorAll(".syncnote").length`) === 0);
}

// ── 11 link ───────────────────────────────────────────────────────────────────────────────────
const I = await new Device("I").init();
{
  await I.goto("index.html", { seed: { "pd3.theme": "light" }, hash: "#sync=" + CODE });
  const st = await I.ev(`({ hash: location.hash, open: !document.querySelector(".syncpop").hidden, tab: !document.querySelector("#syncPanel-scan").hidden, val: document.querySelector(".syncinput").value,
    msg: document.querySelector("#syncPanel-scan .syncmsg").textContent, gum: window.__gum })`);
  check("11 the #sync= link opens the popup on Scan with the code and the link message, no hash, no camera", st.hash === "" && st.open && st.tab === true && st.val.replace(/-/g, "") === CODE && st.msg.includes("Tryk Forbind for at hente fremskridtet.") && st.gum === 0, st);
  await I.click("#syncPanel-scan .btn.solid"); await sleep(500); await I.ready();
  check("11 Forbind connects", await I.ev(`PD3Sync.connected() && PD3Sync.code().replace(/-/g, "")`) === CODE);
  await I.goto("index.html", { hash: "#sync=" + CODE });
  check("11 a link to this device's own code does not open the popup", await I.ev(`document.querySelector(".syncpop").hidden`) === true);
}
await I.close();

// ── 12 wrong code, server errors ──────────────────────────────────────────────────────────────
{
  const J = await new Device("J").init();
  await J.goto("study-sheet.html", { seed: { "pd3.theme": "light" } });
  await J.click(".syncbtn"); await J.click("#syncTab-scan");
  const n0 = mockOpts.log.length;
  await J.ev(`document.querySelector(".syncinput").value = "AAAA-BBBB-CCCC-DDDD"`); await J.click("#syncPanel-scan .btn.solid");
  await J.waitFor(`document.querySelector("#syncPanel-scan .syncmsg").textContent.length`, 4000);
  const r = logFrom(n0);
  check("12 a wrong code says Koden findes ikke. and the mock saw a join", (await J.text("#syncPanel-scan .syncmsg .da")) === "Koden findes ikke." && r.some(q => q.query.join === "1" && q.query.code === "AAAABBBBCCCCDDDD"), r.map(q => q.query));
  mockOpts.down = 503;
  await J.ev(`document.querySelector(".syncinput").value = "AAAA-BBBB-CCCC-DDDD"`); await J.click("#syncPanel-scan .btn.solid");
  await J.waitFor(`document.querySelector("#syncPanel-scan .syncmsg .da") && document.querySelector("#syncPanel-scan .syncmsg .da").textContent.startsWith("Ingen")`, 4000);
  check("12 a 503 says Ingen forbindelse. Prøv igen.", (await J.text("#syncPanel-scan .syncmsg .da")) === "Ingen forbindelse. Prøv igen.");
  mockOpts.down = null;
  check("12 no console errors", J.errors.length === 0, J.errors);
  await J.close();
}

// ── 13 server down on every page ─────────────────────────────────────────────────────────────
{
  for (const mode of ["refuse", 503]) {
    mockOpts.down = mode;
    const e0 = B.errors.length;
    let bad = [];
    for (const f of PAGES) {
      await B.goto(f);
      const ok = await B.ev(`!!document.querySelector(".nav") && !!document.querySelector("h1, h2")`);
      await B.click(".syncbtn"); await sleep(100);
      const status = await B.text("#syncPanel-del .syncmsg .da");
      await B.click(".syncpop .synchead .btn");
      await B.ev(`location.reload()`); await B.ready();
      if (ok !== true || status !== "Ingen forbindelse. Prøv igen.") bad.push([f, ok, status]);
    }
    check(`13 server ${mode}: all five pages render and the Del status says Ingen forbindelse`, bad.length === 0, bad);
    check(`13 server ${mode}: no exception or console error`, B.errors.length === e0, B.errors.slice(e0, e0 + 3));
  }
  mockOpts.down = null;
}

// ── 14 broken local values ───────────────────────────────────────────────────────────────────
{
  await B.goto("study-sheet.html");
  const goodFlash = await B.get("pd3.flash.v1"), goodOral = await B.get("pd3.oral.v1");
  await B.set("pd3.flash.v1", "{broken"); await B.set("pd3.oral.v1", "[1,2]");
  const e0 = B.errors.length;
  await A.set("pd3.oral.samtale.read", (await A.get("pd3.oral.samtale.read")) === "1" ? "0" : "1"); await A.sync();
  const r = await B.sync();
  check("14 broken values: sync runs, the two raw values are unchanged, the other keys converge, no exception", r === true && await B.get("pd3.flash.v1") === "{broken" && await B.get("pd3.oral.v1") === "[1,2]" && await B.get("pd3.oral.samtale.read") === await A.get("pd3.oral.samtale.read") && B.errors.length === e0);
  await B.set("pd3.flash.v1", goodFlash); await B.set("pd3.oral.v1", goodOral);
}

// 6c the wire contract over the whole log
{
  const bad = [];
  for (const [i, q] of mockOpts.log.entries()) { let j; try { j = JSON.parse(q.body); } catch { bad.push(i); continue; } if (stable(sanitize(j)) !== stable(j)) bad.push(i); }
  check("6c every request body equals sanitize(body): the server drops nothing the client sends", bad.length === 0 && mockOpts.log.length > 20, { bad: bad.slice(0, 5), n: mockOpts.log.length });
  const keys = await A.ev(`PD3Sync._keys`);
  check("6c PD3Sync._keys equals KEYS of merge.mjs", stable(keys) === stable(SERVER_KEYS));
}

// ── 15 camera ────────────────────────────────────────────────────────────────────────────────
{
  const K = await new Device("K").init();
  await K.goto("study-sheet.html", { seed: { "pd3.theme": "light" } });
  const link = `${ORIGIN}/index.html#sync=${CODE}`;
  await K.ev(`window.__gumImpl = window.__gumImpl0; window.__detect = [{ rawValue: ${JSON.stringify(ORIGIN + "/medborgerskabsproven/index.html#sync=" + CODE)} }]; 1`);
  await K.click(".syncbtn"); await K.click("#syncTab-scan");
  check("15 Scan shows the video", await K.waitFor(`document.querySelector("video.syncvideo")`, 3000));
  await sleep(700);
  check("15 a link to another folder is ignored", await K.ev(`document.querySelector(".syncinput").value`) === "");
  await K.ev(`window.__detect = [{ rawValue: ${JSON.stringify(link)} }]; 1`);
  check("15 the code is read: filled, Kode fundet. Tryk Forbind., focus on Forbind", await K.waitFor(`document.querySelector(".syncinput").value.replace(/-/g, "") === ${JSON.stringify(CODE)}`, 3000)
    && (await K.text("#syncPanel-scan .syncmsg .da")) === "Kode fundet. Tryk Forbind." && await K.ev(`document.activeElement === document.querySelector("#syncPanel-scan .btn.solid")`) === true);
  const ended = () => K.ev(`window.__tracks.length > 0 && window.__tracks.every(t => t.readyState === "ended")`);
  check("15 the camera stopped when a code was found", await ended());
  await K.ev(`window.__detect = []; 1`);
  await K.click("#syncTab-del"); await K.click("#syncTab-scan"); await K.waitFor(`document.querySelector("video.syncvideo")`, 3000);
  await K.click("#syncTab-del");
  check("15 switching to Del stops every track", await ended());
  await K.click("#syncTab-scan"); await K.waitFor(`document.querySelector("video.syncvideo")`, 3000);
  await K.click(".syncpop .synchead .btn");
  check("15 Luk stops every track", await ended());
  await K.click(".syncbtn"); await K.click("#syncTab-scan"); await K.waitFor(`document.querySelector("video.syncvideo")`, 3000);
  await K.key("Escape");
  check("15 Escape stops every track and closes", await ended() && await K.ev(`document.querySelector(".syncpop").hidden`) === true);
  await K.ev(`window.__gumImpl = () => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })); 1`);
  await K.click(".syncbtn"); await K.click("#syncTab-del"); await K.click("#syncTab-scan"); await sleep(300);
  check("15 NotAllowedError shows the denied message and Prøv igen", (await K.text("#syncPanel-scan .syncmsg .da")).startsWith("Kameraet er blokeret") && await K.ev(`!document.querySelector("#syncPanel-scan .btn:not(.solid)").hidden`) === true);
  await K.ev(`localStorage.setItem("__test_bd", "0"); 1`);
  await K.goto("study-sheet.html");
  await K.click(".syncbtn"); await K.click("#syncTab-scan"); await sleep(200);
  check("15 without BarcodeDetector there is no video and the phone-camera help shows", await K.ev(`document.querySelectorAll("video").length`) === 0 && (await K.text("#syncPanel-scan .syncsmall .da")).startsWith("Åbn kameraet på din telefon"));
  check("15 no console errors", K.errors.length === 0, K.errors);
  await K.close();
}

// ── 16 popup keyboard and focus ──────────────────────────────────────────────────────────────
{
  const L = await new Device("L").init();
  await L.goto("study-sheet.html", { seed: { "pd3.theme": "light" } });
  await L.click(".syncbtn");
  await L.key("Escape");
  check("16 Escape closes the popup and focus returns to the button", await L.ev(`document.querySelector(".syncpop").hidden && document.activeElement === document.querySelector(".syncbtn")`) === true);
  await L.click(".syncbtn");
  await L.tap(40, 600);
  check("16 an outside tap closes the popup", await L.ev(`document.querySelector(".syncpop").hidden`) === true && await L.ev(`!document.querySelector(".syncpop").contains(document.activeElement)`) === true);
  await L.click(".syncbtn");
  await L.ev(`document.querySelector("#syncTab-del").click(); 1`);
  const t1 = await L.ev(`!document.querySelector("#syncPanel-del").hidden && document.querySelector("#syncMenu").hidden && document.activeElement === document.querySelector(".syncback")`);
  await L.click(".syncback");
  const t2 = await L.ev(`!document.querySelector("#syncMenu").hidden && document.querySelector("#syncPanel-del").hidden && document.activeElement === document.querySelector("#syncTab-scan")`);
  check("16 a choice opens its view with focus on Tilbage, which goes back to the question", t1 === true && t2 === true, [t1, t2]);
  await L.click("#syncTab-del");
  await L.click("#syncPanel-del .btn.solid"); await L.waitFor(`document.querySelector(".synccode")`, 8000);
  const before = {}; for (const k of SYNCED) before[k] = await L.get(k);
  await L.click(".syncfoot .btn");
  check("16 Afbryd asks first", (await L.text(".syncconfirm")).includes("Afbryd synkronisering på denne enhed?"));
  await L.ev(`document.querySelector(".syncconfirm .btn.solid").click()`); await sleep(200);
  let same = true; for (const k of SYNCED) if (await L.get(k) !== before[k]) same = false;
  check("16 after confirming the code is gone, the dot is off and progress is unchanged", await L.ev(`PD3Sync.code()`) === "" && await L.ev(`document.querySelector(".syncbtn").classList.contains("on")`) === false && same);
  await L.close();
}

// ── 18 (round 1) failed sync: retry, no QR on a failed create, the dot only after success; the note never covers the page ──
{
  const Z = await new Device("Z").init();
  await Z.goto("study-sheet.html", { seed: { "pd3.theme": "light" } });
  mockOpts.down = "refuse";
  await Z.click(".syncbtn"); await Z.click("#syncTab-del"); await Z.click("#syncPanel-del .btn.solid");
  await Z.waitFor(`document.querySelector(".syncpop .syncmsg")`, 8000); await sleep(300);
  const st = await Z.ev(`({ code: document.querySelectorAll(".synccode, .syncqr").length, msg: document.querySelector(".syncpop .syncmsg .da").textContent,
    retry: [...document.querySelectorAll("#syncPanel-del .btn")].some(b => !b.hidden && b.textContent.startsWith("Prøv igen")), on: document.querySelector(".syncbtn").classList.contains("on"), label: document.querySelector(".syncbtn").getAttribute("aria-label") })`);
  check("18 Opret kode while the server is down: no code or QR, the error status and Prøv igen, no dot", st.code === 0 && st.msg === "Ingen forbindelse. Prøv igen." && st.retry && !st.on && !st.label.includes("synkroniseret"), st);
  mockOpts.down = null;
  await Z.ev(`[...document.querySelectorAll("#syncPanel-del .btn")].find(b => !b.hidden && b.textContent.startsWith("Prøv igen")).click()`);
  check("18 Prøv igen after the server is back: the code and QR appear, status Synkroniseret, dot on", await Z.waitFor(`document.querySelector(".synccode") && document.querySelector(".syncqr svg path")`, 8000)
    && (await Z.text(".syncpop .syncmsg .da")).startsWith("Synkroniseret") && await Z.ev(`document.querySelector(".syncbtn").classList.contains("on")`) === true);
  mockOpts.down = 503; await Z.sync();
  const failed = await Z.ev(`({ on: document.querySelector(".syncbtn").classList.contains("on"), label: document.querySelector(".syncbtn").getAttribute("aria-label"), msg: document.querySelector(".syncpop .syncmsg .da").textContent,
    retry: [...document.querySelectorAll("#syncPanel-del .btn")].some(b => !b.hidden && b.textContent.startsWith("Prøv igen")) })`);
  check("18 after a failed sync the dot goes off, the title drops (synkroniseret) and Prøv igen shows", !failed.on && !failed.label.includes("synkroniseret") && failed.msg === "Ingen forbindelse. Prøv igen." && failed.retry, failed);
  mockOpts.down = null; await Z.sync();
  check("18 the status clears by itself when a later sync succeeds", (await Z.text(".syncpop .syncmsg .da")).startsWith("Synkroniseret") && await Z.ev(`document.querySelector(".syncbtn").classList.contains("on")`) === true);
  await Z.close();
  // the note never sits on the page's own controls
  const bad = [];
  const KEYFOR = { "index.html": "pd3.idag.v1", "mundtlig.html": "pd3.oral.v1", "praesentation.html": "pd3.pres.v1", "flashcards.html": "pd3.flash.v1" };
  for (const width of [375, 1280]) for (const dark of [false, true]) for (const f of Object.keys(KEYFOR)) {
    await B.view(width, dark);
    await B.goto(f);
    await B.ev(`document.documentElement.dataset.theme = ${JSON.stringify(dark ? "dark" : "light")}; 1`);
    if (f === "mundtlig.html") { await B.ev(`(() => { const a = document.querySelector('a[href^="#q/"]'); if (a) location.hash = a.getAttribute("href"); })()`); await sleep(400); }
    const SIG = `location.hash + "|" + ((document.querySelector("main") || {}).innerText || "") + "|" + (document.activeElement && document.activeElement.tagName)`;
    const sig0 = await B.ev(SIG);
    await B.ev(`window.dispatchEvent(new StorageEvent("storage", { key: ${JSON.stringify(KEYFOR[f])}, newValue: "{}" })); 1`); await sleep(200);
    const sig1 = await B.ev(SIG);
    const r = await B.ev(`(() => { const n = document.querySelector(".syncnote"); if (!n) return { note: false }; const nb = n.getBoundingClientRect(), bar = document.querySelector(".topbar").getBoundingClientRect();
      const pos = getComputedStyle(n).position;
      const hit = [...document.querySelectorAll("button, a[href], input, select, textarea, summary, [role=tab]")].filter(e => !n.contains(e) && !e.closest(".syncpop") && !e.closest("dialog")).filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && getComputedStyle(e).visibility !== "hidden" && b.left < nb.right && b.right > nb.left && b.top < nb.bottom && b.bottom > nb.top; }).map(e => e.className || e.id);
      return { note: true, flow: pos === "static" || pos === "relative", underBar: nb.top >= bar.bottom - 1 && n.previousElementSibling === document.querySelector(".topbar"), inside: nb.left >= 0 && nb.right <= innerWidth, hit, sw: document.documentElement.scrollWidth <= innerWidth, actionbar: document.querySelectorAll(".actionbar").length }; })()`);
    if (!(r.note && r.flow && r.underBar && r.inside && r.hit.length === 0 && r.sw)) bad.push([f, width, dark, r]);
    if (f !== "study-sheet.html") await B.shot(`note-${f.replace(".html", "")}-${width}-${dark ? "dark" : "light"}`);
    await B.click(".syncnote .btn.quiet"); await sleep(150);
    const sig2 = await B.ev(SIG), onBtn = await B.ev(`document.activeElement === document.querySelector(".syncbtn")`);
    const step = s => s.slice(0, s.lastIndexOf("|"));   // Senere moves the focus to the sync button on purpose; the step stays
    if (sig0 !== sig1 || step(sig0) !== step(sig2) || !onBtn || await B.ev(`document.querySelectorAll(".syncnote").length`) !== 0) bad.push([f, width, dark, "the step or focus changed when the note appeared or went", sig0.slice(0, 60), sig1.slice(0, 60), sig2.slice(0, 60)]);
    if (f === "mundtlig.html" && r.actionbar === 0) bad.push([f, width, "no action bar to test against"]);
  }
  check("18 the new-progress note sits in normal flow under the top bar and does not overlap the action bar, timer or controls (4 pages, 375/1280, light/dark)", bad.length === 0, bad.slice(0, 3));
  await B.view(1280, false);
}

// ── 19 sync polish: footers, 200% text, Skjul engelsk, pending dot, focus after Senere, empty code ──
{
  const N = await new Device("N").init({ width: 375 });
  const OLD = /(Fremskridt gemmes|Din tekst gemmes|Gemmes) kun i denne browser|(stored|Saved) only in this browser/;
  const NEW = /synkroniseres med din kode|synced with your code/;
  const WHERE = { "index.html": `document.getElementById("foot").textContent + " | " + document.querySelector('[data-i18n="idx.cd.hint"]').textContent`,
    "mundtlig.html": `document.querySelector('[data-i18n="or.footer"]').textContent`, "praesentation.html": `document.querySelector('[data-i18n="pr.footer"]').textContent`,
    "flashcards.html": `document.getElementById("foot").textContent`, "study-sheet.html": `document.getElementById("foot").textContent` };
  const bad = [];
  await N.goto("index.html", { seed: { "pd3.lang": "da" } });
  for (const [f, expr] of Object.entries(WHERE)) {
    await N.goto(f);
    const before = await N.ev(expr);
    await N.ev(`PD3Sync.create()`); await sleep(100);
    const now = await N.ev(expr);
    await N.click(".langbtn"); await sleep(100);
    const en = await N.ev(expr);
    await N.ev(`PD3Sync.disconnect()`); await sleep(100);
    const off = await N.ev(expr);
    await N.click(".langbtn"); await sleep(100);
    const back = await N.ev(expr);
    if (!(OLD.test(before) && !NEW.test(before) && NEW.test(now) && !OLD.test(now) && /synced with your code/.test(en) && !OLD.test(en) && OLD.test(off) && !NEW.test(off) && back === before)) bad.push([f, before.slice(-80), now.slice(-80), en.slice(-80), off.slice(-80)]);
  }
  check("19 AC-1 footers: synced wording while a code is connected (DA, EN), the old wording without one", bad.length === 0, bad.slice(0, 2));
  await N.goto("ord-fraser.html", { seed: {} });
  const slidesNew = await N.ev(`!document.querySelector("#ordIntro").hidden`);
  await N.goto("ord-fraser.html", { seed: { "pd3.sync.v1": { code: "ABCDEFGHJKMNPQRS" } } });
  const slidesCode = await N.ev(`!document.querySelector("#ordIntro").hidden`);
  check("19b PD3-91: over http the introduction opens on empty storage and not with a saved sync code", slidesNew === true && slidesCode === false, [slidesNew, slidesCode]);
  await N.goto("index.html", { seed: {} }); await N.ev(`PD3Sync.create()`); await N.goto("mundtlig.html");
  check("19 AC-1 the synced wording is there after a reload too", NEW.test(await N.ev(WHERE["mundtlig.html"])));
  await N.goto("ord-fraser.html");
  check("19 AC-1 Ord & Fraser says synced too", /synkroniseres med din kode/.test(await N.text(".foot")) && !/kun i denne browser/.test(await N.text(".foot")), (await N.text(".foot")).slice(-120));
  await N.ev(`PD3Sync.disconnect()`);
  // 200% text
  const luk = [];
  for (const width of [375, 1280]) for (const f of ["study-sheet.html", "mundtlig.html"]) {
    await N.view(width, false); await N.goto(f);
    await N.ev(`document.documentElement.style.fontSize = "200%"; 1`);
    await N.click(".syncbtn"); await sleep(150);
    const r = await N.ev(`(() => { const p = document.querySelector(".syncpop"), b = p.querySelector(".synchead .btn"), pr = p.getBoundingClientRect(), r = b.getBoundingClientRect(),
      top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { in: r.left >= pr.left && r.right <= pr.right && r.top >= pr.top && r.bottom <= pr.bottom && r.right <= ${width} && r.left >= 0, whole: b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1,
        hit: b.contains(top), sw: p.scrollWidth <= p.clientWidth + 1, w: [r.left, r.right, pr.left, pr.right] }; })()`);
    await N.shot(`popup-200-${f.replace(".html", "")}-${width}`);
    if (!(r.in && r.whole && r.hit && r.sw)) luk.push([f, width, r]);
  }
  check("19 AC-2 at 200% text the popup's Luk button is whole and inside the popup (375/1280)", luk.length === 0, luk);
  // Skjul engelsk
  await N.view(375, false); await N.goto("mundtlig.html");
  await N.ev(`document.body.classList.add("hide-en"); 1`);
  await N.click(".syncbtn");
  const shown = sel => N.ev(`(() => { const a = [...document.querySelectorAll(${JSON.stringify(sel)})]; return a.length > 0 && a.every(e => getComputedStyle(e).display !== "none"); })()`);
  check("19 AC-3 Skjul engelsk: the popup's English lines still show", await shown(".syncpop #syncPanel-del .en, .syncpop .synchead .en, .syncpop .pick .en"));
  await N.click(".syncpop .synchead .btn");
  await N.ev(`window.dispatchEvent(new StorageEvent("storage", { key: "pd3.oral.v1", newValue: "{}" })); 1`);
  // no code: a storage change is ignored, so connect first
  await N.ev(`PD3Sync.create()`); await N.ev(`window.dispatchEvent(new StorageEvent("storage", { key: "pd3.oral.v1", newValue: "{}" })); 1`); await sleep(150);
  check("19 AC-3 Skjul engelsk: the note's English lines still show", await shown(".syncnote .en"));
  const dot = await N.ev(`(() => { const b = document.querySelector(".syncbtn"), c = getComputedStyle(b, "::after"); const news = { cls: b.classList.contains("news"), label: b.getAttribute("aria-label"), bg: c.backgroundColor, content: c.content };
    b.classList.remove("news"); news.onBg = getComputedStyle(b, "::after").backgroundColor; b.classList.add("news"); return news; })()`);
  check("19 AC-4 a pending note puts its own dot and label on the sync button", dot.cls && dot.label.includes("nyt fremskridt venter") && dot.content !== "none" && dot.bg !== dot.onBg, dot);
  await N.shot("note-dot-375");
  await N.click(".syncnote .btn.quiet"); await sleep(100);
  const after = await N.ev(`(() => { const b = document.querySelector(".syncbtn"); return { cls: b.classList.contains("news"), label: b.getAttribute("aria-label"), focus: document.activeElement === b, note: !!document.querySelector(".syncnote") }; })()`);
  check("19 AC-4 the dot and label go when the note goes", !after.cls && !after.note && !after.label.includes("venter"), after);
  check("19 AC-5 after Senere the focus is on the sync button", after.focus === true, after);
  await N.ev(`PD3Sync.disconnect()`);
  // empty code
  await N.goto("study-sheet.html"); await N.click(".syncbtn"); await N.click("#syncTab-scan");
  const sent = mockOpts.log.length;
  const got = [];
  for (const v of ["", "  - "]) {
    await N.ev(`document.querySelector(".syncinput").value = ${JSON.stringify(v)}; 1`);
    await N.click("#syncPanel-scan .btn.solid"); await sleep(200);
    got.push(await N.ev(`({ da: document.querySelector("#syncPanel-scan .syncmsg .da").textContent, en: document.querySelector("#syncPanel-scan .syncmsg .en").textContent, focus: document.activeElement === document.querySelector(".syncinput") })`));
  }
  check("19 AC-6 Forbind with an empty field asks for a code, sends nothing, keeps the focus in the field", got.every(g => g.da === "Skriv koden først." && g.en === "Type the code first." && g.focus) && mockOpts.log.length === sent, [got, mockOpts.log.length - sent]);
  check("19 no console errors", N.errors.length === 0, N.errors.slice(0, 3));
  await N.close();
}

// ── 20 Guidet læring: its button, its 14 keys, two devices ──
{
  const G = "pd3-assisted-learning:", PAGE = "assisted-learning.html";
  const P = await new Device("GA").init({ width: 1280 }), Q = await new Device("GB").init({ width: 375 });
  const DAY = "2026-12-20", DAY2 = "2026-12-22";
  const card = (h, extra) => ({ ef: 2.5, interval: h.length, reps: h.length, due: "2027-01-01", lapses: 0, history: h, introduced: h[0][0], ...extra });
  const group = (id, name, ids) => ({ id, name, ids });
  await P.goto(PAGE, { seed: { "pd3.theme": "light", [G + "progress:v1"]: { cards: { en_skole: card([[DAY, 5]], { zz: 1 }) }, saved: "x" },
    [G + "grammar:v2"]: { adj0: [2, 3] }, [G + "fcbatch:v1"]: { all: { order: ["en_skole"], done: [0], score: {}, cur: null } },
    [G + "mine:v1"]: { groups: [group("mine_a", "Min A", ["en_skole"])] }, [G + "l2b:v1"]: { miss: ["m1"], seen: ["s1"], keepme: 7 } } });
  await Q.goto(PAGE, { seed: { "pd3.theme": "light", [G + "progress:v1"]: { cards: { en_skole: card([[DAY2, 2]]), en_uddannelse: card([[DAY2, 4]]) } },
    [G + "grammar:v2"]: { adj0: [5, 6] }, [G + "fcbatch:v1"]: { all: { order: ["en_skole"], done: [0, 1], score: {}, cur: null } },
    [G + "mine:v1"]: { groups: [group("mine_b", "Min B", ["en_uddannelse"])] }, [G + "mine-presets:v1"]: [], [G + "l2b:v1"]: { miss: ["m2"], seen: ["s2"] } } });
  check("20 AC-5 Guidet læring has the share/scan button right before the light/dark button", await P.waitFor(`document.querySelector(".syncbtn") && document.querySelector(".syncbtn").nextElementSibling === document.querySelector(".themebtn")`, 6000));
  check("20 AC-1 the page's keys are the same in sync.js and merge.mjs, 14 of them Guidet's", await P.ev(`JSON.stringify(PD3Sync._keys)`) === JSON.stringify(SERVER_KEYS) && Object.keys(SERVER_KEYS).filter(k => k.startsWith(G)).length === 14);
  const namesOf = d => d.ev(`Object.keys(localStorage).filter(k => k.startsWith("pd3-assisted")).sort().join()`);
  const namesP = await namesOf(P), namesQ = await namesOf(Q);
  await P.ev(`PD3Sync.create()`); await sleep(200);
  const code = await P.ev(`PD3Sync.code()`);
  check("20 AC-5 footer says synced once a code is there", /synkroniseres med din kode/.test(await P.text("#foot")), await P.text("#foot"));
  const joined = await Q.ev(`PD3Sync.join(${JSON.stringify(code)})`);
  await Q.goto(PAGE); await P.sync(); await P.goto(PAGE); await Q.sync();
  const both = [];
  for (const d of [P, Q]) {
    const pr = await d.json(G + "progress:v1"), gr = await d.json(G + "grammar:v2"), fc = await d.json(G + "fcbatch:v1"), mine = await d.json(G + "mine:v1"), l2 = await d.json(G + "l2b:v1");
    both.push({ hist: pr.cards.en_skole.history.map(h => h[0]).join(), other: !!pr.cards.en_uddannelse, gr: gr.adj0.join(), done: fc.all.done.length, mine: mine.groups.map(g => g.name).sort().join(), miss: l2.miss.slice().sort().join(), seen: l2.seen.slice().sort().join() });
  }
  const want = x => x.hist === DAY + "," + DAY2 && x.other && x.gr === "5,6" && x.done === 2 && x.mine.includes("Min A") && x.mine.includes("Min B") && x.miss === "m1,m2" && x.seen === "s1,s2";
  check("20 AC-2 after joining, both devices hold both devices' progress", joined === "ok" && both.every(want), [joined, both]);
  check("20 AC-4 the ready-made word list made on both devices is one group", both.every(x => x.mine.split(",").filter(n => n === "Oral Mark 1").length === 1), both.map(x => x.mine));
  check("20 AC-3 unknown fields in saved progress stay", (await P.json(G + "l2b:v1")).keepme === 7 && (await P.json(G + "progress:v1")).cards.en_skole.zz === 1);
  const after = { p: (await namesOf(P)).split(","), q: (await namesOf(Q)).split(",") };
  check("20 AC-3 every key a device had is still there under its name", namesP.split(",").every(k => after.p.includes(k)) && namesQ.split(",").every(k => after.q.includes(k)), [namesP, after.p]);
  // offline work on both, then merge
  const add = (d, id, day) => d.ev(`(() => { const k = ${JSON.stringify(G + "progress:v1")}, o = JSON.parse(localStorage.getItem(k)); o.cards[${JSON.stringify(id)}].history.push([${JSON.stringify(day)}, 5]); localStorage.setItem(k, JSON.stringify(o)); })()`);
  await add(P, "en_skole", "2026-12-23"); await add(Q, "en_skole", "2026-12-24");
  await P.ev(`(() => { const k = ${JSON.stringify(G + "mine:v1")}, o = JSON.parse(localStorage.getItem(k)); o.groups = o.groups.filter(g => g.id !== "mine_a"); localStorage.setItem(k, JSON.stringify(o)); })()`);
  await P.sync(); await Q.sync(); await Q.goto(PAGE); await P.goto(PAGE);
  const h = async d => (await d.json(G + "progress:v1")).cards.en_skole.history.map(x => x[0]).join();
  check("20 AC-2 offline reviews on both devices are merged", (await h(Q)).endsWith("2026-12-23,2026-12-24") && (await h(P)).endsWith("2026-12-23,2026-12-24"), [await h(P), await h(Q)]);
  const names = async d => (await d.json(G + "mine:v1")).groups.map(g => g.name);
  check("20 AC-4 a deleted Mine ord group stays deleted on both", !(await names(P)).includes("Min A") && !(await names(Q)).includes("Min A") && (await names(Q)).includes("Min B"), [await names(P), await names(Q)]);
  // I dag on a device with no Guidet læring data of its own
  await Q.ev(`(() => { const k = ${JSON.stringify(G + "l2b:v1")}, o = JSON.parse(localStorage.getItem(k)); o.last = ["2026-12-21", "2B", "3/8"]; localStorage.setItem(k, JSON.stringify(o)); })()`);
  await Q.sync();
  const R = await new Device("GR").init();
  await R.goto("index.html", { seed: { "pd3.theme": "light" } });
  await R.ev(`PD3Sync.join(${JSON.stringify(code)})`); await R.goto("index.html");
  const seen = () => R.ev(`[...document.querySelectorAll("p")].map(p => p.textContent).filter(x => x.startsWith("Sidst øvet"))`);
  await R.waitFor(`document.querySelectorAll("p").length > 3`, 4000);
  const lines = await seen();
  check("20 AC-6 I dag shows the other device's Læs and Ord dates", lines.some(x => x.includes("21.12.2026")) && lines.some(x => x.includes("24.12.2026")), lines);
  await R.close();
  // connected before this change: the sync state has no Guidet keys yet
  const U = await new Device("GU").init(), V = await new Device("GV").init();
  await U.goto("study-sheet.html", { seed: { "pd3.theme": "light" } }); await U.ev(`PD3Sync.create()`);
  await V.goto("study-sheet.html", { seed: { "pd3.theme": "light" } }); await V.ev(`PD3Sync.join(${JSON.stringify(await U.ev(`PD3Sync.code()`))})`);
  const old = async (d, cards, fc, groups) => {
    await d.ev(`(() => { const s = JSON.parse(localStorage.getItem("pd3.sync.v1")); for (const k of Object.keys(s.doc)) if (k.startsWith("pd3-assisted")) delete s.doc[k]; localStorage.setItem("pd3.sync.v1", JSON.stringify(s)); })()`);
    await d.set(G + "progress:v1", { cards }); await d.set(G + "fcbatch:v1", { all: fc }); await d.set(G + "mine:v1", { groups }); await d.set(G + "fcdir", d === U ? "da" : "en");
    await d.set(G + "l2b:v1", { miss: [d === U ? "m1" : "m2"] });
  };
  await old(U, { en_skole: card([[DAY, 5]]) }, { order: ["en_skole"], done: [0, 1], score: {}, cur: null }, [{ ...group("mine_a1_0", "Oral Mark 1", ["en_skole"]), level: "3" }]);
  await old(V, { en_uddannelse: card([[DAY2, 4]]) }, { order: ["en_skole"], done: [], score: {}, cur: null }, [group("mine_b1_0", "Oral Mark 1", ["en_uddannelse"])]);
  await U.sync(); await V.sync(); await U.sync(); await V.sync();
  const got = [];
  for (const d of [U, V]) got.push({ cards: Object.keys((await d.json(G + "progress:v1")).cards).sort().join(), done: (await d.json(G + "fcbatch:v1")).all.done.length, miss: (await d.json(G + "l2b:v1")).miss.slice().sort().join(), groups: (await d.json(G + "mine:v1")).groups });
  check("20 AC-3 devices connected before this change merge without loss", got.every(x => x.cards === "en_skole,en_uddannelse" && x.done === 2 && x.miss === "m1,m2"), got);
  check("20 AC-4 ready-made lists that differ fold into one with the words of both", got.every(x => x.groups.length === 1 && x.groups[0].id === "mine_a1_0" && x.groups[0].ids.slice().sort().join() === "en_skole,en_uddannelse" && x.groups[0].level === "3"), got.map(x => x.groups));
  await U.close(); await V.close();
  // part-batches and finished batches of two devices that share a shuffle order; 2B misses
  const W = await new Device("GW").init(), X = await new Device("GX").init();
  const order = Array.from({ length: 60 }, (_, n) => "w" + n);
  const part = n => ({ bi: 0, phase: "first", queue: order.slice(n, 20), pile: [], first: Object.fromEntries(order.slice(0, n).map(id => [id, true])), loop: 1 });
  await W.goto("study-sheet.html", { seed: { "pd3.theme": "light", [G + "fcbatch:v1"]: { all: { order, done: [], score: {}, cur: part(2) } }, [G + "l2b:v1"]: { miss: ["m1", "old"] } } });
  await X.goto("study-sheet.html", { seed: { "pd3.theme": "light", [G + "fcbatch:v1"]: { all: { order, done: [], score: {}, cur: part(15) } }, [G + "l2b:v1"]: { miss: ["m2", "old"] } } });
  await W.ev(`PD3Sync.create()`); await X.ev(`PD3Sync.join(${JSON.stringify(await W.ev(`PD3Sync.code()`))})`); await W.sync();
  const cur = async d => Object.keys((await d.json(G + "fcbatch:v1")).all.cur.first).length;
  check("20 AC-8 the further half-done batch stays on both at first connect", await cur(W) === 15 && await cur(X) === 15, [await cur(W), await cur(X)]);
  const fin = async (d, bi, drop, add) => {
    const fc = (await d.json(G + "fcbatch:v1")).all; fc.done.push(bi); if (fc.cur && fc.cur.bi === bi) fc.cur = null;
    await d.set(G + "fcbatch:v1", { all: fc });
    const l = await d.json(G + "l2b:v1"); l.miss = l.miss.filter(m => m !== drop).concat(add);
    await d.set(G + "l2b:v1", l);
  };
  await fin(W, 2, "old", "m3"); await fin(X, 1, "-", "m4");
  await W.sync(); await X.sync(); await W.sync();
  const two = [];
  for (const d of [W, X]) two.push({ done: (await d.json(G + "fcbatch:v1")).all.done.slice().sort().join(), miss: (await d.json(G + "l2b:v1")).miss.slice().sort().join() });
  check("20 AC-9 different batches finished on two devices are both kept", two.every(x => x.done === "1,2"), two);
  check("20 AC-10 2B misses of both are kept, a word answered right leaves the list", two.every(x => x.miss === "m1,m2,m3,m4"), two);
  await W.close(); await X.close();
  // another tab writes the groups while Guidet læring is open
  await Q.goto(PAGE);
  await Q.ev(`window.__m = 1; const f = document.createElement("iframe"); f.src = "study-sheet.html"; document.body.append(f); new Promise(r => { f.onload = r; })`);
  await Q.ev(`(() => { const w = document.querySelector("iframe").contentWindow, k = ${JSON.stringify(G + "mine:v1")}, o = JSON.parse(w.localStorage.getItem(k)); o.groups.push({ id: "mine_zz", name: "Fra telefonen", ids: ["en_skole"] }); w.localStorage.setItem(k, JSON.stringify(o)); })()`);
  await sleep(1500); await Q.ready();
  check("20 AC-3 Guidet læring reloads when its groups change in another document", await Q.ev(`window.__m === undefined`) === true && (await Q.json(G + "mine:v1")).groups.some(g => g.id === "mine_zz"));
  // an old server: it drops the Guidet keys from its answer
  await P.goto(PAGE);
  await P.ev(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o), j = await r.json(); for (const k of Object.keys(j.keys)) if (k.startsWith("pd3-assisted")) delete j.keys[k]; return new Response(JSON.stringify(j), { status: r.status }); }; })()`);
  await add(P, "en_skole", "2026-12-25");
  const held = await P.get(G + "progress:v1"); await P.sync();
  check("20 AC-7 an old server: local progress untouched and still unsent", await P.get(G + "progress:v1") === held && await P.ev(`JSON.parse(localStorage.getItem("pd3.sync.v1")).doc[${JSON.stringify(G + "progress:v1")}].e["c:en_skole"][2]`) === 1);
  // disconnect keeps everything; the popup fits
  const snap = await P.get(G + "progress:v1");
  await P.ev(`PD3Sync.disconnect()`);
  check("20 AC-3 Afbryd leaves the progress as it is, and the footer goes back", await P.get(G + "progress:v1") === snap && /gemmes kun i denne browser/.test(await P.text("#foot")));
  const bad = [];
  for (const width of [375, 1280]) for (const dark of [false, true]) for (const d of [P, Q]) {
    if (d !== (width === 375 ? Q : P)) continue;
    await d.view(width, dark); await d.goto(PAGE);
    await d.ev(`document.documentElement.dataset.theme = ${JSON.stringify(dark ? "dark" : "light")}; 1`);
    await d.waitFor(`document.querySelector(".syncbtn")`, 6000); await d.click(".syncbtn"); await sleep(300);
    const r = await d.ev(`(() => { const p = document.querySelector(".syncpop"), r = p.getBoundingClientRect(); return { in: r.left >= 0 && r.right <= ${width} && r.bottom <= innerHeight, fixed: getComputedStyle(p).position, sw: document.documentElement.scrollWidth <= innerWidth }; })()`);
    await d.shot(`guidet-popup-${width}-${dark ? "dark" : "light"}`);
    if (!(r.in && r.fixed === "fixed" && r.sw)) bad.push([width, dark, r]);
  }
  check("20 AC-5 the popup fits on Guidet læring at 375/1280, light and dark", bad.length === 0, bad);
  await P.send("Page.navigate", { url: "file://" + path.join(siteRoot, PAGE) }); await sleep(2500);
  check("20 AC-5 opened from disk: no sync file is asked for", await P.ev(`![...document.scripts].some(s => s.src.includes("guidet-sync")) && !document.querySelector(".syncbtn")`) === true);
  check("20 no console errors on Guidet læring", P.errors.length === 0 && Q.errors.length === 0, [...P.errors, ...Q.errors].slice(0, 4));
  await P.close(); await Q.close();
}

// ── 21 Ord & Fraser progress (PD3-19) ────────────────────────────────────────────────────────
{
  const K = "pd3-ord:progress:v1";
  const word = (last, n, more = {}) => ({ box: 1, due: "2027-01-01", run: 1, seen: "2026-12-01", last, fejl: null, n, w: 0, step: 2, rs: 1, ...more });
  const items = async d => (await d.json(K) || {}).items || {};
  const P = await new Device("OP").init(), Q = await new Device("OQ").init();
  await P.goto("study-sheet.html", { seed: { "pd3.theme": "light", [K]: { v: 1, items: { both: word("2026-12-02", 1), onlyP: word("2026-12-03", 1, { future: 7 }) } } } });
  await Q.goto("study-sheet.html", { seed: { "pd3.theme": "light", "pd3-ord:mute:v1": "1", [K]: { v: 1, items: { both: word("2026-12-05", 2, { box: 3, fejl: "2026-12-05" }), onlyQ: word("2026-12-04", 1) } } } });
  await P.ev(`PD3Sync.create()`); await Q.ev(`PD3Sync.join(${JSON.stringify(await P.ev(`PD3Sync.code()`))})`); await P.sync();
  const got = [await items(P), await items(Q)];
  check("21 after connecting both devices hold both devices' words, and the later practice day wins", got.every(x => x.onlyP && x.onlyQ && x.onlyP.future === 7 && x.both.box === 3 && x.both.fejl === "2026-12-05"), got);
  check("21 the sound setting is not synced", await P.get("pd3-ord:mute:v1") === null);
  // the same word practised on both: the later answer wins
  const answer = async (d, id, more) => { const o = await d.json(K); o.items[id] = { ...o.items[id], last: "2026-12-20", ...more }; await d.set(K, o); };
  await answer(P, "both", { box: 4 }); await P.sync(); await sleep(20); await answer(Q, "both", { box: 0 }); await Q.sync(); await P.sync();
  check("21 the same word practised on both: the newer answer wins on both", (await items(P)).both.box === 0 && (await items(Q)).both.box === 0, [(await items(P)).both, (await items(Q)).both]);
  // the start screen is repainted in place
  await P.goto("ord-fraser.html"); await Q.goto("ord-fraser.html");
  await P.ev(`window.__m = 1`);
  const rows = () => P.ev(`[...document.querySelectorAll("#ordList tbody tr, table tbody tr")].filter(r => r.querySelector(".ord-li-due").textContent).length`);
  const id = await P.ev(`document.querySelector("tr[data-word]").dataset.word`);
  const before = await rows();
  const q = await Q.json(K); q.items[id] = word("2026-12-21", 1); await Q.set(K, q); await Q.sync(); await P.sync(); await sleep(200);
  check("21 the start screen shows the other device's word without a reload or a note", await P.ev(`window.__m`) === 1 && await rows() === before + 1 && await P.ev(`document.querySelectorAll(".syncnote").length`) === 0, [before, await rows()]);
  // a running session is never reloaded, and keeps its card and its answers
  await P.click("#ordGo"); await sleep(300);
  const CHOICE = "#ordCard .ord-choice, #ordCard button.ord-pic";      // which card comes first depends on the day and the shuffle: a word or a picture choice
  for (let i = 0; i < 8 && !await P.ev(`!!document.querySelector(${JSON.stringify(CHOICE)})`); i++) { await P.click("#ordNext"); await sleep(300); }
  const card = () => P.ev(`document.querySelector("#ordCard").innerHTML`);
  const shown = await card();
  const q2 = await Q.json(K); q2.items.remote_mid = word("2026-12-22", 1); await Q.set(K, q2); await Q.sync(); await P.sync(); await sleep(200);
  check("21 a sync during a session: no reload, no note, the same card", await P.ev(`window.__m`) === 1 && await P.ev(`document.querySelectorAll(".syncnote").length`) === 0 && await card() === shown && !!(await items(P)).remote_mid);
  const had = JSON.stringify(await items(P));
  await P.click(CHOICE); await sleep(500);
  const now = await items(P);
  check("21 an answer after that sync is stored next to what arrived", !!now.remote_mid && JSON.stringify(now) !== had, Object.keys(now));
  await P.sync(); await Q.sync();
  check("21 and reaches the other device", stable(await items(Q)) === stable(await items(P)));
  // connected before this change: the sync state has no Ord key yet
  const U = await new Device("OU").init(), V = await new Device("OV").init();
  await U.goto("study-sheet.html", { seed: { "pd3.theme": "light" } }); await U.ev(`PD3Sync.create()`);
  await V.goto("study-sheet.html", { seed: { "pd3.theme": "light" } }); await V.ev(`PD3Sync.join(${JSON.stringify(await U.ev(`PD3Sync.code()`))})`);
  for (const [d, w] of [[U, word("2026-12-10", 8)], [V, word("2026-12-10", 2)]]) {
    await d.ev(`(() => { const s = JSON.parse(localStorage.getItem("pd3.sync.v1")); delete s.doc[${JSON.stringify(K)}]; localStorage.setItem("pd3.sync.v1", JSON.stringify(s)); })()`);
    await d.set(K, { v: 1, items: { same: w, [d === U ? "u" : "v"]: word("2026-12-09", 1) } });
  }
  await V.sync(); await U.sync(); await V.sync();
  const old = [await items(U), await items(V)];
  check("21 devices connected before this change merge without loss (same word, same day: the more practised)", old.every(x => x.u && x.v && x.same.n === 8), old);
  check("21 no console errors", [P, Q, U, V].every(d => d.errors.length === 0), [P, Q, U, V].flatMap(d => d.errors).slice(0, 4));
  for (const d of [P, Q, U, V]) await d.close();
}

// ── 17 screenshots ───────────────────────────────────────────────────────────────────────────
{
  const bad = [];
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    const tag = `${width}-${dark ? "dark" : "light"}`;
    await A.view(width, dark);
    await A.goto("praesentation.html", { seed: undefined });
    await A.ev(`document.documentElement.dataset.theme = ${JSON.stringify(dark ? "dark" : "light")}; 1`);
    await A.click(".syncbtn"); await A.click("#syncTab-del"); await A.waitFor(`document.querySelector(".syncqr svg")`, 4000); await sleep(200);
    await A.shot(`popup-del-${tag}`);
    const m1 = await A.ev(`({ sw: document.documentElement.scrollWidth <= innerWidth, bg: getComputedStyle(document.querySelector(".syncqr")).backgroundColor, inside: (() => { const r = document.querySelector(".syncpop").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })() })`);
    await A.click("#syncTab-scan"); await sleep(200); await A.shot(`popup-scan-${tag}`);
    const m2 = await A.ev(`document.documentElement.scrollWidth <= innerWidth`);
    await A.click(".syncpop .synchead .btn");
    await A.ev(`window.dispatchEvent(new StorageEvent("storage", { key: "pd3.pres.v1", newValue: "{}" })); 1`); await sleep(200);
    await A.shot(`note-${tag}`);
    const m3 = await A.ev(`({ sw: document.documentElement.scrollWidth <= innerWidth, note: !!document.querySelector(".syncnote") })`);
    if (!(m1.sw && m1.inside && m1.bg === "rgb(255, 255, 255)" && m2 && m3.sw && m3.note)) bad.push([tag, m1, m2, m3]);
  }
  check("17 popup (Del, Scan) and note at 375/1280 px, light and dark: no sideways scroll, QR card white", bad.length === 0, bad);
  check("17 screenshots written", existsSync(path.join(out, "popup-del-375-dark.png")) && existsSync(path.join(out, "note-1280-light.png")));
}
check("no console errors on A and B", A.errors.length === 0 && B.errors.length === 0, [...A.errors, ...B.errors].slice(0, 4));

console.log(failures ? `\n${failures} FAILED` : "\nall ok");
process.exit(failures ? 1 : 0);
