// Whole-page test for the learner's Lektier screen (lektier.html) and its link on I dag, headless Chrome over CDP (Node 22+).
//   node src/scripts/test-lektier-elev.mjs [site-root] [scratch-dir] [chrome-port] [http-port]
// It serves the built site itself and starts lektier-api/mock-server.mjs (on http-port + 10). Every text here is made up.
// Prints one "ok"/"FAIL" line per check, writes screenshots into the scratch dir, counts console errors as failures
// (except the failed request a check asks for). Exit code 1 on any failure. Chrome is always muted and always killed.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const root = path.resolve(process.argv[2] || repo);
const out = process.argv[3] || path.join(tmpdir(), "lektier-elev-test");
const port = process.argv[4] || "9401", httpPort = Number(process.argv[5] || 8401), apiPort = httpPort + 10;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) { console.log(`port ${port} in use. Nothing was run.`); process.exit(2); }
if (!existsSync(path.join(root, "lektier.html"))) { console.log("lektier.html missing: run python3 src/scripts/render.py"); process.exit(2); }

// the site, and a stand-in for the progress sync so that no test ever calls the real one
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const site = createServer((req, res) => {
  if (req.url.startsWith("/sync")) {
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" });
    return res.end(JSON.stringify({ v: 1, keys: {} }));
  }
  const file = path.join(root, decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html");
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  // "not set up" is tested with the address empty, also after the deploy, so that no test ever calls the real server
  if (/assets\/lektier\.\w+\.js$/.test(file)) return res.end(readFileSync(file, "utf8").replace(/const LEKTIER_URL = "[^"]*"/, 'const LEKTIER_URL = ""'));
  res.end(readFileSync(file));
}).listen(httpPort, "127.0.0.1");
const mock = spawn(process.execPath, [path.join(repo, "lektier-api/mock-server.mjs"), String(apiPort)], { stdio: "ignore" });
const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
const stop = () => { try { chrome.kill(); } catch { /* gone */ } try { mock.kill(); } catch { /* gone */ } };
process.on("exit", stop);
setTimeout(() => { console.log("SAFETY TIMEOUT"); stop(); process.exit(2); }, 900000);

let tabs;
for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = {}; const errors = []; let requests = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") errors.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push("log: " + d.params.entry.text.slice(0, 200) + " " + (d.params.entry.url || ""));
  if (d.method === "Network.requestWillBeSent") requests.push(d.params.request);
  if (pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
};
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || "").slice(0, 300);
  return r.result.result.value;
};
let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 260) : "")); };
const waitFor = async (expr, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(`!!(${expr})`) === true) return true; await sleep(80); } return false; };
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable"); await send("Network.enable");

const base = `http://127.0.0.1:${httpPort}/`;
const api = `http://127.0.0.1:${apiPort}/`, deadApi = `http://127.0.0.1:${apiPort + 1}/`;
const OWNER = "AAAABBBBCCCCDDDD", STRANGER = "EEEEFFFFGGGGHHHH";
let hook = null;
/** open a page with a seeded storage; `url` is the Lektier server for the test hook, null = the built-in setting */
async function open(page, { code, url = api, extra = {}, width = 1280, scheme = "light" } = {}) {
  if (hook) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: hook });
  const seed = { ...(code ? { "pd3.sync.v1": { code } } : {}), ...extra };
  const r = await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.PD3_SYNC_URL = "${base}sync";
    ${url ? `window.PD3_LEKTIER_URL = "${url}";` : ""}
    if (location.origin === "${base.slice(0, -1)}" && !sessionStorage.getItem("seeded")) { localStorage.clear(); sessionStorage.setItem("seeded", "1");
      for (const [k, v] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem(k, JSON.stringify(v)); }` });
  hook = r.result.identifier;
  await send("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 812 : 800, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
  await send("Page.navigate", { url: "about:blank" }); await sleep(100);
  await ev("1"); requests = []; errors.length = 0;
  await send("Page.navigate", { url: base + "lektier.html?reset" }); await sleep(100);
  await ev("sessionStorage.clear()");
  requests = []; errors.length = 0;
  await send("Page.navigate", { url: base + page });
  await waitFor(`document.readyState === "complete"`);
}
const state = () => ev(`document.getElementById("app")?.dataset.state`);
const settled = () => waitFor(`(s => s && s !== "loading")(document.getElementById("app")?.dataset.state)`);
const text = () => ev(`document.getElementById("app").textContent`);
const apiCalls = () => requests.filter(r => r.url.startsWith(api) || r.url.startsWith(deadApi));
const shot = async name => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64")); };
const noErrors = (name, expected = null) => check(name, errors.filter(e => !expected || !expected.test(e)).length === 0, errors.slice(0, 3));
/** sideways scroll, small touch targets in the page's own part, and weak text contrast */
const look = () => ev(`(() => {
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const rgba = s => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  const bg = n => { for (; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 200) return c; } return rgba(getComputedStyle(document.body).backgroundColor); };
  const weak = [], small = [];
  const walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode());) {
    const n = t.parentElement; if (!t.nodeValue.trim() || n.closest(".sr-only, .lk-hl-back") || !n.getClientRects().length) continue;
    const a = lum(rgba(getComputedStyle(n).color).slice(0, 3)), b = lum(bg(n).slice(0, 3));
    const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    if (ratio < 4.5) weak.push(t.nodeValue.trim().slice(0, 30) + " " + ratio.toFixed(2));
  }
  for (const n of document.querySelectorAll("main a, main button, main input, main textarea")) {
    const r = n.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 43.5)) small.push(n.textContent.trim().slice(0, 30) + " " + Math.round(r.width) + "x" + Math.round(r.height));
  }
  return { sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, weak, small };
})()`);
const looksRight = async name => { const l = await look(); check(name, !l.sideways && !l.weak.length && !l.small.length, l); };
const lektierLink = () => ev(`[...document.querySelectorAll('[data-door="skriv"] .acts a')].map(a => a.getAttribute("href")).filter(h => h.startsWith("lektier"))`);

await sleep(400);
// PD3-39: not set up
await open("lektier.html", { code: OWNER, url: null });
await settled();
check("39 not set up: says so", await state() === "off", await state());
const posts = () => requests.filter(r => r.method === "POST" && !r.url.startsWith(base + "sync"));
check("39 not set up: nothing is posted anywhere", !posts().length, posts().map(r => r.url));
await open("index.html", { code: OWNER, url: null });
check("39 not set up: no Lektier link on I dag", (await lektierLink()).length === 0);

// PD3-39: no sync code
await open("lektier.html", {});
await settled();
check("39 AC-2 no code: says that sync is needed", await state() === "nocode" && /synkronisering/.test(await text()));
check("39 AC-2 no code: no request is sent", apiCalls().length === 0, apiCalls().map(r => r.url));
await ev(`document.querySelector("#app .btn").click()`);
check("39 no code: the button opens the sync panel", await ev(`!document.querySelector(".syncpop").hidden`) === true);
noErrors("39 no code: no console errors");

// PD3-39: another code
await open("lektier.html", { code: STRANGER });
await settled();
check("39 AC-2 another code: its own homework, none yet", await state() === "empty", await state());
noErrors("39 another code: no console errors");

// PD3-39: the owner's code, the empty state, the switch
await open("lektier.html", { code: OWNER });
await settled();
check("39 AC-1 owner: empty state", await state() === "empty", await state());
check("39 AC-3 the code is in no address", apiCalls().length > 0 && apiCalls().every(r => !r.url.toUpperCase().includes("AAAA")), apiCalls().map(r => r.url));
check("39 AC-3 the code goes in the body as elev", apiCalls().some(r => r.postData?.includes(OWNER) && r.postData.includes('"elev"')));
check("39 AC-1 the switch goes to the teacher's screen", await ev(`document.querySelector('.lk-side a[href="lektier-laerer.html"]') !== null`) === true);
await ev(`document.querySelector(".langbtn").click()`);
check("39 English: the back link and the button text follow the language", await ev(`document.querySelector(".k-back").textContent`) === "Today");
await ev(`document.querySelector(".langbtn").click()`);
check("39 AC-1 the side is remembered", await ev(`PD3.store.get("pd3.lektier.side.v1")`) === "elev");
noErrors("39 owner: no console errors");
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  for (const [name, o] of [["empty", { code: OWNER }], ["nocode", {}], ["down", { code: OWNER, url: deadApi }], ["off", { url: null }]]) {
    await open("lektier.html", { ...o, width, scheme });
    await settled();
    check(`39 ${name} ${width} ${scheme}: state`, await state() === name, await state());
    await looksRight(`39 AC-9 ${name} ${width} ${scheme}: width, contrast, targets`);
    await shot(`${name}-${width}-${scheme}`);
  }
}
await open("index.html", { code: OWNER });
check("39 I dag: the Skriv door links to Lektier", JSON.stringify(await lektierLink()) === '["lektier.html"]', await lektierLink());
const label = () => ev(`document.querySelector('[data-door="skriv"] .acts a[href^="lektier"]').textContent`);
await ev(`document.querySelector(".langbtn").click()`);
check("39 I dag in English: the button says Homework", await label() === "Homework", await label());
await ev(`document.querySelector(".langbtn").click()`);
check("39 I dag back in Danish", await label() === "Lektier", await label());
await open("index.html", { extra: { "pd3.lektier.side.v1": "laerer" } });
check("39 AC-1 I dag links to the side used last, also without sync", JSON.stringify(await lektierLink()) === '["lektier-laerer.html"]', await lektierLink());

// PD3-39: server down
await open("lektier.html", { code: OWNER, url: deadApi });
await settled();
check("39 AC-6 server down: says so, with a retry", await state() === "down" && await ev(`!!document.querySelector("#app button")`) === true);
noErrors("39 server down: no other console errors", /ERR_CONNECTION_REFUSED/);
await open("index.html", { code: OWNER, url: deadApi });
check("39 AC-6 server down: I dag works", await ev(`document.querySelectorAll("#doors .door").length`) === 4);

// ── PD3-41: the checklist and the ticket on I dag ──────────────────────────────────────
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const TASKS = [
  { id: "a", kind: "read", text: "Læs den korte tekst om cykler", goal: null, removed: false },
  { id: "b", kind: "watch", text: "Se filmen om haven", goal: null, removed: false },
  { id: "x", kind: "other", text: "En fjernet opgave", goal: null, removed: true },
  { id: "c", kind: "write", text: "Skriv 40 ord om en tur i skoven", goal: 40, removed: false },
  { id: "d", kind: "prepare", text: "Forbered tre sætninger om vejret", goal: null, removed: false },
];
const OLD = { id: "old", date: day(-9), topic: "På biblioteket", tasks: [{ id: "o1", kind: "read", text: "Læs en side", goal: null, removed: false }], work: { ticks: { o1: true }, texts: {} } };
const NOW = (over = {}) => ({ id: "now", date: day(5), topic: "En tur i skoven", docUrl: "https://example.com/dokument", tasks: TASKS, ...over });
const reset = state => fetch(api + "__reset", { method: "POST", body: JSON.stringify(state) });
const q = expr => ev(expr);
const count = () => q(`document.getElementById("count").querySelector(".da").textContent`);
const slotsDone = sel => q(`document.querySelectorAll("${sel} .k-klip .is-done").length`);
const click = async css => { await q(`document.querySelector(${JSON.stringify(css)}).click()`); await sleep(250); };

await reset({ lessons: [OLD, NOW()] });
await open("lektier.html", { code: OWNER });
await settled();
check("41 AC-1 every task, in the teacher's order and words", JSON.stringify(await q(`[...document.querySelectorAll(".lk-lia > span")].map(n => n.textContent)`)) === JSON.stringify(TASKS.filter(t => !t.removed).map(t => t.text)));
check("41 the newest lesson is shown, with its topic as the heading", await q(`document.querySelector("h1:not([hidden])").textContent`) === "En tur i skoven");
check("41 due date and days left", /Til \S+ \d+\/\d+/.test(await text()) && /om 5 dage/.test(await text()));
check("41 the teacher's document is linked", await q(`document.querySelector(".lk-doc a").getAttribute("href")`) === "https://example.com/dokument");
check("41 earlier lessons under the checklist", /På biblioteket/.test(await q(`document.querySelector(".k-ticket .lk-old").textContent`)));
await q(`window.__list = document.querySelector(".lk-list")`);
await click(`a[data-task="c"]`);
check("41 AC-2 only the right side changes; the open task is marked", await q(`window.__list === document.querySelector(".lk-list") && document.querySelector('a[aria-current="true"]').dataset.task === "c" && document.querySelector(".lk-desk").dataset.task === "c" && document.querySelectorAll(".lk-list a[aria-current]").length === 1`) === true);
check("41 a writing task shows its goal and the document", /0 \/ 40 ord/.test(await q(`document.querySelector(".lk-desk").textContent`)) && await q(`!!document.querySelector(".lk-desk a[href='https://example.com/dokument']")`) === true);
check("41 the list is not a scroll box of its own", await q(`(() => { const l = document.querySelector(".lk-list"), s = getComputedStyle(l); return s.overflowY === "visible" && s.position !== "sticky"; })()`) === true);
check("41 focus moves to the task's heading", await q(`document.activeElement.id`) === "deskH");
await q(`document.querySelector('[data-focus="tick-a"]').focus()`);
await click(`[data-focus="tick-a"]`);
await waitFor(`document.querySelector('[data-focus="tick-a"]').getAttribute("aria-disabled") !== "true"`);
check("41 AC-3 a tick from the list counts", await count() === "1 af 4", await count());
check("41 the focus stays on the tick", await q(`document.activeElement.dataset.focus`) === "tick-a");
await click(`a[data-task="b"]`);
await click(`#taskDone`);
await waitFor(`!document.querySelector("#taskDone[aria-disabled]")`);
check("41 AC-3 a tick from the open task counts", await count() === "2 af 4" && await slotsDone(".lk-list") === 2);
check("41 the open task stays open after its tick", await q(`document.querySelector(".lk-desk").dataset.task`) === "b");
await open("lektier.html#o=now/b", { code: OWNER });           // another device: a fresh page with nothing stored
await settled();
check("41 AC-3 the tick is there on another device", await count() === "2 af 4" && await q(`document.querySelector(".lk-desk").dataset.task`) === "b", await count());
await click(`#taskDone`);
await waitFor(`!document.querySelector("#taskDone[aria-disabled]")`);
check("41 AC-3 and can be undone", await count() === "1 af 4", await count());
noErrors("41 checklist: no console errors");

// an answer that was asked for before a tick must not undo it on the screen
await reset({ lessons: [NOW()] });
await open("lektier.html", { code: OWNER });
await settled();
await q(`(() => { const real = PD3Lektier.call; let held = false; PD3Lektier.call = async (op, a) => { const r = await real(op, a); if (op === "get" && !held) { held = true; await new Promise(go => { window.__release = go; }); } return r; }; document.dispatchEvent(new Event("visibilitychange")); })()`);
await waitFor(`window.__release`);
await click(`[data-focus="tick-a"]`);
await q(`window.__release()`);
await sleep(500);
check("41 an older answer does not undo a saved tick", await count() === "1 af 4", await count());
// unticked here, ticked again on another device: the next answer equals the last fetched one, and must still be drawn
await reset({ lessons: [NOW({ work: { ticks: { a: true }, texts: {} } })] });
await open("lektier.html", { code: OWNER });
await settled();
await click(`[data-focus="tick-a"]`);
await waitFor(`document.querySelector('[data-focus="tick-a"]').getAttribute("aria-disabled") !== "true"`);
await reset({ lessons: [NOW({ work: { ticks: { a: true }, texts: {} } })] });
await q(`document.dispatchEvent(new Event("visibilitychange"))`);
await sleep(500);
check("41 a tick from another device shows after one was undone here", await count() === "1 af 4", await count());
// a sent text is done for good
const when = new Date().toISOString();
await reset({ lessons: [NOW({ work: { ticks: {}, texts: { c: { v1: { rev: 1, text: "Vi gik en lang tur.", words: 5, updatedAt: when, sentAt: when }, v2: null } } } })] });
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("41 a sent text: its box is ticked and locked, and there is no done button", await q(`(() => { const b = document.querySelector('[data-focus="tick-c"]'); const li = document.querySelector('a[data-task="c"]').closest("li"); return !b && li.querySelector(".lk-tick").getAttribute("aria-checked") === "true" && !document.querySelector("#taskDone"); })()`) === true && await count() === "1 af 4");
await reset({ lessons: [OLD, NOW({ work: { ticks: { a: true }, texts: {} } })] });
await open("lektier.html#o=now/b", { code: OWNER });
await settled();

// a tick that cannot be saved
await q(`window.PD3Lektier.call = async () => ({ ok: false, status: 0, data: null, error: "down" })`);
await click(`#taskDone`);
check("41 a tick that cannot be saved is taken back and said", await count() === "1 af 4" && /Ikke gemt/.test(await q(`document.getElementById("note").textContent`)));

await q(`document.querySelector(".langbtn").click()`);
check("41 AC-9 the language switch keeps the open task", await q(`document.querySelector(".lk-desk").dataset.task`) === "b" && await q(`document.querySelector(".lk-lia > span").textContent`) === TASKS[0].text);
await q(`document.querySelector(".langbtn").click()`);

await open("lektier.html#o=old", { code: OWNER });
await settled();
check("41 an earlier lesson opens in the same screen", await q(`document.querySelector("h1:not([hidden])").textContent`) === "På biblioteket");
await reset({ lessons: [NOW({ date: day(-2) })] });
await open("lektier.html", { code: OWNER });
await settled();
check("41 AC-8 a passed date says so without blame", /2 dage for sent/.test(await text()) && /Du kan stadig/.test(await text()));
await reset({ lessons: [NOW({ date: day(0) })] });
await open("lektier.html", { code: OWNER });
await settled();
check("41 AC-8 due today", /i dag/.test(await q(`document.querySelector(".lk-head2").textContent`)));
// midnight: the clock jumps a day and the page is shown again
await q(`(() => { const R = Date; window.Date = class extends R { constructor(...a) { super(...(a.length ? a : [R.now() + 864e5])); } static now() { return R.now() + 864e5; } }; document.dispatchEvent(new Event("visibilitychange")); })()`);
await sleep(200);
check("41 AC-8 days left change with the day", /1 dag for sent/.test(await text()), (await text()).slice(0, 120));

// I dag
const card = () => q(`(() => { const c = document.getElementById("lk"); return !c ? null : { text: c.textContent, above: !!(c.compareDocumentPosition(document.getElementById("ring")) & 4), done: c.querySelectorAll(".k-klip .is-done").length, slots: c.querySelectorAll(".k-klip li").length }; })()`);
const idag = async (lessons, o = { code: OWNER }) => { await reset({ lessons }); await open("index.html", o); await waitFor(`document.getElementById("lk")`, 2500); return card(); };
let c = await idag([NOW()]);
check("41 AC-5 new homework: the ticket is above Ord & Fraser", c && c.above && /Nye lektier/.test(c.text), c);
c = await idag([NOW({ work: { ticks: { a: true, b: true }, texts: {} } })]);
check("41 AC-4 AC-5 started: under Ord & Fraser, same count and date as the list", c && !c.above && c.done === 2 && c.slots === 4 && /2 af 4 færdige/.test(c.text) && /om 5 dage/.test(c.text), c);
const stamp = new Date().toISOString();
c = await idag([NOW({ work: { ticks: {}, texts: { c: { v1: { rev: 1, text: "Vi gik en lang tur.", words: 5, updatedAt: stamp, sentAt: stamp }, v2: null } } },
  marks: { c: { rev: 2, openedAt: stamp, sentBackAt: stamp, overall: "Fint.", items: [], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } })]);
check("41 AC-5 marked: above Ord & Fraser", c && c.above && /Rettet/.test(c.text) && c.done === 1, c);
check("41 AC-5 no homework: no ticket", await idag([]) === null);
check("41 AC-6 no code: the link, no ticket, no request", await idag([NOW()], {}) === null && !apiCalls().length && (await lektierLink()).length === 1);
errors.length = 0;
await reset({ lessons: [NOW()] });
await open("index.html", { code: OWNER, url: deadApi });
await sleep(600);
check("41 AC-7 no server: I dag opens without the ticket", await card() === null && await q(`document.querySelectorAll("#doors .door").length`) === 4);
noErrors("41 AC-7 no errors of the page's own", /ERR_CONNECTION_REFUSED/);

const look2 = async (name, page, ready) => {
  for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
    await open(page, { code: OWNER, width, scheme });
    await waitFor(ready);
    await looksRight(`41 AC-10 ${name} ${width} ${scheme}: width, contrast, targets`);
    noErrors(`41 AC-10 ${name} ${width} ${scheme}: no console errors`);
    await shot(`41-${name}-${width}-${scheme}`);
  }
};
await reset({ lessons: [OLD, NOW({ work: { ticks: { a: true }, texts: {} } })] });
await look2("list", "lektier.html", `document.getElementById("count")`);
await look2("idag", "index.html", `document.getElementById("lk")`);
await open("lektier.html", { code: OWNER, width: 375 });
await settled();
const visible = () => q(`[...document.querySelectorAll(".lk-li")].filter(n => n.getClientRects().length).length`);
check("41 375: only the open task in the list", await visible() === 1);
await click(".lk-all");
check("41 375: a button shows the list", await visible() === 4 && await q(`document.querySelector(".lk-all").getAttribute("aria-expanded")`) === "true");
await click(`a[data-task="d"]`);
check("41 375: choosing a task closes the list on it", await visible() === 1 && await q(`document.querySelector(".lk-desk").dataset.task`) === "d");
await reset({ lessons: [] });

// ── PD3-42: the text box ───────────────────────────────────────────────────────────────
const ta = `document.querySelector(".lk-ta")`;
const type = text => q(`(() => { const t = ${ta}; t.focus(); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const words = n => Array.from({ length: n }, (_, i) => "ord" + (i + 1)).join(" ");
const meter = () => q(`document.querySelector(".lk-count").textContent`);
const savedLine = () => q(`document.querySelector(".lk-saved .da")?.textContent || ""`);
const row = () => q(`document.querySelector('a[data-task="c"] .lk-st').textContent`);
const post = body => fetch(api, { method: "POST", body: JSON.stringify({ code: OWNER, ...body }) }).then(r => r.json());
const serverDraft = async () => (await post({ as: "elev", op: "get" })).lessons[0].work.texts.c?.v1 || null;
const reload = async () => { await send("Page.reload"); await sleep(300); await settled(); };

await reset({ lessons: [NOW()] });
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("42 an empty box: no saved line, not started", await meter() === "0 / 40 ord" && await savedLine() === "" && await row() === "Ikke startet");
check("42 AC-6 no spelling check, completion or correction", await q(`(() => { const t = ${ta}; return t.getAttribute("spellcheck") === "false" && t.getAttribute("autocorrect") === "off" && t.getAttribute("autocomplete") === "off"; })()`) === true);
await type("Skoven");
check("42 AC-5 the first word: in progress with the count", await row() === "I gang · 1 ord" && await meter() === "1 / 40 ord", await row());
await type(words(34));
check("42 AC-1 words and goal while typing and pasting", await meter() === "34 / 40 ord", await meter());
await type(words(45) + "\nen ny linje");
check("42 AC-2 more than the goal is fine", await meter() === "48 / 40 ord" && await q(`document.querySelector(".lk-write .k-bar").classList.contains("full") && !document.querySelector(".lk-write [aria-invalid]")`) === true, await meter());
await waitFor(`/Gemt kl\./.test(document.querySelector(".lk-saved").textContent)`, 5000);
check("42 AC-3 it saves by itself and says when", /^Gemt kl\. \d\d\.\d\d$/.test(await savedLine()) && (await serverDraft())?.words === 48, await savedLine());
await q(`(() => { ${ta}.setSelectionRange(3, 3); document.dispatchEvent(new Event("visibilitychange")); })()`);
await sleep(500);
check("42 a redraw keeps the text, the focus and the caret", await q(`document.activeElement === ${ta} && ${ta}.selectionStart === 3 && ${ta}.value.startsWith("ord1 ")`) === true);
await click(`a[data-task="a"]`);
await click(`a[data-task="c"]`);
check("42 AC-5 another task and back keeps the text", await meter() === "48 / 40 ord");
await reload();
check("42 AC-3 there after a reload", await meter() === "48 / 40 ord" && /Gemt kl/.test(await savedLine()));
noErrors("42 writing: no console errors");

// the server stops answering
await q(`window.__real = PD3Lektier.call; PD3Lektier.call = async () => ({ ok: false, status: 0, data: null, error: "down" })`);
await type("Kun paa enheden");
await waitFor(`/denne enhed/.test(document.querySelector(".lk-saved").textContent)`, 5000);
check("42 AC-3 no connection: the page says it is only on this device", /Gemt på denne enhed/.test(await savedLine()), await savedLine());
await reload();
check("42 AC-3 the unsaved text survives a reload and then reaches the server", await q(`${ta}.value`) === "Kun paa enheden" && await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000) && (await serverDraft())?.text === "Kun paa enheden");

// two devices
let rec = await serverDraft();
await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 1, text: "Fra den anden enhed", rev: rec.rev });
await type("Fra denne enhed");
await waitFor(`!document.querySelector(".lk-other").hidden`, 5000);
check("42 AC-4 the newer text is not overwritten, and is shown", (await serverDraft()).text === "Fra den anden enhed" && /Fra den anden enhed/.test(await q(`document.querySelector(".lk-other").textContent`)) && await q(`${ta}.value`) === "Fra denne enhed" && /vælg/.test(await savedLine()));
await looksRight("42 AC-7 the two-texts question: width, contrast, targets");
await shot("42-two-devices");
await reload();
check("42 AC-4 still asked after a reload", await q(`!document.querySelector(".lk-other").hidden && ${ta}.value === "Fra denne enhed"`) === true);
await click("#keepMine");
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
check("42 AC-4 keep mine", (await serverDraft()).text === "Fra denne enhed" && await q(`document.querySelector(".lk-other").hidden`) === true);
rec = await serverDraft();
await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 1, text: "Skrevet paa telefonen", rev: rec.rev });
await q(`${ta}.blur(); document.dispatchEvent(new Event("visibilitychange"))`);
await waitFor(`${ta}.value === "Skrevet paa telefonen"`, 4000);
check("42 AC-4 with nothing unsaved here the newer text just shows", await q(`${ta}.value`) === "Skrevet paa telefonen" && await q(`document.querySelector(".lk-other").hidden`) === true);
rec = await serverDraft();
await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 1, text: "Endnu en anden", rev: rec.rev });
await type("Min egen");
await waitFor(`!document.querySelector(".lk-other").hidden`, 5000);
await click("#takeOther");
check("42 AC-4 take the other one", await q(`${ta}.value`) === "Endnu en anden" && await q(`document.querySelector(".lk-other").hidden`) === true);
// another device while the page is open: the list and the tag follow
const tag = () => q(`document.querySelector(".lk-desk .lk-state .da").textContent`);
rec = await serverDraft();
await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 1, text: "et to tre fire fem", rev: rec.rev });
await q(`${ta}.blur(); document.dispatchEvent(new Event("visibilitychange"))`);
await waitFor(`${ta}.value === "et to tre fire fem"`, 4000);
check("42 AC-5 another device's text: list and counter agree", await row() === "I gang · 5 ord" && await meter() === "5 / 40 ord" && await tag() === "I gang", await row());
await type("");
check("42 an empty box is tagged not started", await tag() === "Ikke startet" && await row() === "Ikke startet");
await waitFor(`/Gemt/.test(document.querySelector(".lk-saved").textContent) || !document.querySelector(".lk-saved").textContent`, 5000);
await sleep(1600);
// what another tab has not sent survives this tab's saves
await q(`(() => { const k = "pd3.lektier.drafts.v1", o = JSON.parse(localStorage.getItem(k) || "{}"); o["now/c|other"] = { text: "Fane to har en lang tekst", base: 0 }; localStorage.setItem(k, JSON.stringify(o)); })()`);
await type("Fane en skriver videre");
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
check("42 AC-3 another tab's unsent text is kept", /Fane to har/.test(await q(`localStorage.getItem("pd3.lektier.drafts.v1")`)));
await reload();
check("42 AC-3 and offered, with the question", await q(`!document.querySelector(".lk-other").hidden && ${ta}.value === "Fane to har en lang tekst"`) === true);
await click("#takeOther");
// the question is still open: typing and two reloads must not answer it
rec = await serverDraft();
await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 1, text: "Den nyeste paa telefonen", rev: rec.rev });
await type("Gammel tekst her");
await waitFor(`!document.querySelector(".lk-other").hidden`, 5000);
await reload();
await type("Gammel tekst her og mere");
await reload();
await sleep(2000);
check("42 AC-4 typing with the question open never overwrites, also after two reloads", (await serverDraft()).text === "Den nyeste paa telefonen" && await q(`!document.querySelector(".lk-other").hidden && ${ta}.value === "Gammel tekst her og mere"`) === true);
await click("#takeOther");
// the server saves, but the answer is lost
const lose = `(() => { const real = PD3Lektier.call; PD3Lektier.call = async (op, a) => { const r = await real(op, a); if (op !== "draft") return r; PD3Lektier.call = real; return { ok: false, status: 0, data: null, error: "down" }; }; })()`;
for (const [name, again] of [["on the same page", false], ["after a reload", true]]) {
  await q(lose);
  await type(`Svar tabt ${name}`);
  await waitFor(`/denne enhed/.test(document.querySelector(".lk-saved").textContent)`, 5000);
  if (again) await reload();
  await type(`Svar tabt ${name} og videre`);
  const done = await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 8000);
  check(`42 a lost answer ${name}: saved without a false question`, done && await q(`document.querySelector(".lk-other").hidden`) === true && (await serverDraft()).text === `Svar tabt ${name} og videre`, (await serverDraft()).text);
}
errors.length = 0;

// the server saves, the answer is lost, and the next send does not get through either
await q(`(() => { const real = PD3Lektier.call; let n = 0; window.__back = () => { PD3Lektier.call = real; }; PD3Lektier.call = async (op, a) => { if (op !== "draft") return real(op, a); if (!n++) await real(op, a); return { ok: false, status: 0, data: null, error: "down" }; }; })()`);
await type("Foerste forsoeg");
await waitFor(`/denne enhed/.test(document.querySelector(".lk-saved").textContent)`, 5000);
await type("Foerste forsoeg og andet");
await sleep(2000);
await q(`window.__back()`);
await type("Foerste forsoeg og andet og tredje");
check("42 a lost answer and then no connection: no false question", await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 8000) && await q(`document.querySelector(".lk-other").hidden`) === true && (await serverDraft()).text === "Foerste forsoeg og andet og tredje", (await serverDraft()).text);

for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset({ lessons: [NOW()] });
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  await type(words(12));
  await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
  await looksRight(`42 AC-7 writing ${width} ${scheme}: width, contrast, targets`);
  noErrors(`42 AC-7 writing ${width} ${scheme}: no console errors`);
  await shot(`42-write-${width}-${scheme}`);
}
await reset({ lessons: [] });

// ── PD3-44: send the text ───────────────────────────────────────────────────────────
const work = async () => (await post({ as: "elev", op: "get" })).lessons[0].work.texts.c?.v1 || null;
const why = () => q(`document.getElementById("why")?.querySelector(".da")?.textContent || ""`);
const off = () => q(`document.getElementById("send").getAttribute("aria-disabled") === "true"`);
const gone = () => waitFor(`!!document.getElementById("takeBack")`, 6000);
await reset({ lessons: [NOW()] });
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("44 AC-5 an empty box: send is off, with one line why", await off() && /mindst 20 ord/.test(await why()), await why());
check("44 a writing task has no hand tick", await q(`!document.getElementById("taskDone") && !document.querySelector('[data-focus="tick-c"]')`) === true);
await type(words(19));
await click("#send");
check("44 AC-5 19 words cannot be sent", await off() && !(await work())?.sentAt);
await type(words(25));
await click("#send");
check("44 AC-5 under the goal: one line and Send alligevel, nothing sent yet", /25 af 40/.test(await why()) && !(await work())?.sentAt, await why());
await looksRight("44 AC-8 under the goal: width, contrast, targets");
await q(`(() => { const real = PD3Lektier.call; window.__sends = 0; PD3Lektier.call = async (op, a) => { if (op !== "send") return real(op, a); window.__sends++; await new Promise(r => setTimeout(r, 400)); if (window.__fail) return { ok: false, status: 0, data: null, error: "down" }; return real(op, a); }; window.__fail = true; })()`);
await q(`document.getElementById("sendAnyway").focus()`);
await click("#sendAnyway");
await waitFor(`/Ikke sendt/.test(document.getElementById("why").textContent)`, 4000);
check("44 AC-3 a failed send says so and keeps the text", /Ikke sendt/.test(await why()) && await q(`${ta}.value.split(" ").length`) === 25 && await q(`${ta}.readOnly`) === false && !(await work())?.sentAt, await why());
check("44 a failed send keeps the keyboard focus on the page", await q(`document.activeElement !== document.body`) === true);
await q(`window.__fail = false; window.__sends = 0`);
await type(words(45));
await q(`document.getElementById("send").click(); document.getElementById("send").click()`);
await gone();
check("44 AC-3 a double tap sends once, with what was typed last", await q(`window.__sends`) === 1 && !!(await work()).sentAt && (await work()).words === 45);
check("44 AC-4 the sent text is read only", await q(`!document.querySelector(".lk-ta") && document.querySelector(".lk-desk .lk-paper").textContent.split(" ").length === 45`) === true);
check("44 AC-6 the count goes up", await count() === "1 af 4", await count());
check("44 sent in time: no days late", await q(`!/for sent/.test(document.querySelector(".lk-desk").textContent)`) === true && /Sendt til din lærer/.test(await text()));
await looksRight("44 AC-8 sent: width, contrast, targets");
await shot("44-sent");
await click("#takeBack");
await waitFor(`!!${ta}`, 5000);
check("44 AC-4 AC-6 taken back: the box again, the count down", !(await work()).sentAt && await q(`${ta}.value.split(" ").length`) === 45 && await count() === "0 af 4", await count());
await click("#send");
await gone();
await post({ as: "laerer", op: "open", lessonId: "now", taskId: "c" });
await click("#takeBack");
await waitFor(`!!${ta}`, 5000);
check("44 also taken back after he has opened it", !(await work()).sentAt);
check("44 the earlier versions are listed with their text", await q(`document.querySelectorAll(".lk-hist .lk-paper").length`) === 2 && /Tidligere udgaver \(2\)/.test(await text()));
await q(`document.querySelector(".lk-hist").open = true`);
await looksRight("44 earlier versions: width, contrast, targets");
await shot("44-history");
// changed on another device just before sending: not sent
await reset({ lessons: [NOW()] });
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
await type(words(41));
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 1, text: words(30), rev: (await work()).rev });
await click("#send");
await sleep(600);
check("44 a text changed elsewhere is not sent unread", !(await work()).sentAt && await q(`${ta}.value.split(" ").length`) === 30, await why());
// sent from another device while this box is open: nothing typed is lost, and nothing is sent unread
const elev = (op, more) => post({ as: "elev", op, lessonId: "now", taskId: "c", ...more });
const freshBox = async () => { await reset({ lessons: [NOW()] }); await open("lektier.html#o=now/c", { code: OWNER }); await settled(); await type(words(41)); await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000); };
const back = () => q(`document.dispatchEvent(new Event("visibilitychange"))`);
await freshBox();
await elev("send", { version: 1, rev: (await work()).rev });
await type(words(50));
await waitFor(`!!document.getElementById("unsent")`, 6000);
check("44 sent elsewhere: what was typed here is shown as not sent", await q(`document.getElementById("unsent")?.textContent.split(" ").length`) === 50 && (await work()).words === 41);
await elev("takeback");
await back();
await waitFor(`!!${ta}`, 5000);
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
await sleep(1500);
check("44 and taken back there: the typed text is saved, not only said to be", await q(`${ta}.value.split(" ").length`) === 50 && (await work()).words === 50, (await work()).words);
await freshBox();
await elev("draft", { version: 1, text: words(43), rev: (await work()).rev });
await elev("send", { version: 1, rev: (await work()).rev });
await click("#send");
await gone();
check("44 already sent with another text: said so, no punch", /allerede sendt/.test(await text()) && !/Et klip/.test(await text()));
// the server does it, the answer is lost
const lost = op => q(`(() => { const real = PD3Lektier.call; PD3Lektier.call = async (o, a) => { const r = await real(o, a); if (o !== ${JSON.stringify(op)}) return r; PD3Lektier.call = real; return { ok: false, status: 0, data: null, error: "down" }; }; })()`);
await reset({ lessons: [NOW()] });
await open("lektier.html#o=now/c", { code: OWNER, width: 375 });
await settled();
await type(words(41));
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
await lost("send");
await click("#send");
await gone();
check("44 a lost answer on send: the page shows it as sent", !!(await work()).sentAt && await q(`!${ta}`) === true);
await lost("takeback");
await click("#takeBack");
await waitFor(`!!${ta}`, 5000);
check("44 a lost answer on take back: the box is back", !(await work()).sentAt && !/Ikke trukket/.test(await text()));
await click("#send");
await gone();
await q(`(() => { const real = PD3Lektier.call; PD3Lektier.call = async (o, a) => (o === "takeback" ? { ok: false, status: 0, data: null, error: "down" } : real(o, a)); })()`);
await click("#takeBack");
await sleep(600);
check("44 a failed take back says so by the button, on screen", await q(`(() => { const p = document.getElementById("backWhy"); if (!p || !/Ikke trukket tilbage/.test(p.textContent)) return false; const r = p.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`) === true && !!(await work()).sentAt);
await open("index.html", { code: OWNER });
await waitFor(`!!document.getElementById("lk")`, 5000);
check("44 AC-6 I dag counts the sent text", /1 af 4 færdige/.test(await q(`document.getElementById("lk").textContent`)));
// an old "not taken back" does not follow to the next send, nor back to the task
const answerLost = () => q(`(() => { const real = PD3Lektier.call; PD3Lektier.call = async (o, a) => (o === "takeback" ? { ok: false, status: 0, data: null, error: "down" } : real(o, a)); window.__up = () => { PD3Lektier.call = real; }; })()`);
const failedBack = async () => { await freshBox(); await click("#send"); await gone(); await answerLost(); await click("#takeBack"); await waitFor(`!!document.getElementById("backWhy")`, 5000); await q(`window.__up()`); };
await failedBack();
await q(`location.hash = "#o=now/a"`);                      // by the address: a click on the task clears the line by itself
await waitFor(`document.querySelector(".lk-desk").dataset.task === "a"`, 4000);
await q(`history.back()`);
await waitFor(`document.querySelector(".lk-desk").dataset.task === "c"`, 4000);
check("44 the old error line is gone after browser Back", await q(`!document.getElementById("backWhy")`) === true);
await failedBack();
await elev("takeback");
await back();
await waitFor(`!!${ta}`, 5000);
await click("#send");
await gone();
check("44 a later send shows no old error line", await q(`!document.getElementById("backWhy")`) === true && /Et klip/.test(await text()));
// late: undone counts to today, sent keeps the day it was sent
const stamp44 = new Date().toISOString();
const sentText = { c: { v1: { rev: 1, text: words(25), words: 25, updatedAt: stamp44, sentAt: stamp44 }, v2: null } };
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset({ lessons: [NOW({ date: day(-3), tasks: TASKS.filter(t => t.id === "c"), work: { ticks: {}, texts: sentText } })] });
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  check(`44 AC-7 ${width} ${scheme}: finished late shows the days, without "you can still"`, /3 dage for sent/.test(await text()) && !/stadig/.test(await text()));
  await looksRight(`44 AC-8 sent late ${width} ${scheme}: width, contrast, targets`);
  noErrors(`44 AC-8 sent late ${width} ${scheme}: no console errors`);
  await shot(`44-late-${width}-${scheme}`);
}
await reset({ lessons: [] });

// ── PD3-47: the marked text ────────────────────────────────────────────────────────
const v1text = "I går jeg gik en tur i skoven.\nDer var mange træ, og jeg så en stor hund som løb meget hurtigt forbi mig og væk.";
const mk = (id, quote, type, mode, answer = "", comment = "") => ({ id, start: v1text.indexOf(quote), end: v1text.indexOf(quote) + quote.length, quote, type, mode, answer, comment });
const items = [mk("m2", "træ", 9, "type"), mk("m1", "jeg gik", 5, "answer", "gik jeg", "Husk ordstillingen."), mk("m3", "en stor hund som", 7, "answer", "en stor hund, som")];
const markedState = (over = {}) => ({ lessons: [NOW({ work: { ticks: {}, texts: { c: { v1: { rev: 1, text: v1text, words: 25, updatedAt: stamp44, sentAt: stamp44 }, v2: null } } },
  marks: { c: { rev: 1, openedAt: stamp44, sentBackAt: stamp44, overall: "Godt skrevet. Se på ordstillingen.", items, v2: { openedAt: null, decisions: {}, comment: "", closedAt: null }, ...over } } })] });
const page = () => q(`document.querySelector(".lk-desk").textContent`);
const noteText = () => q(`document.querySelector(".lk-notebar").textContent`);
const answerThere = a => q(`document.documentElement.innerHTML.includes(${JSON.stringify(a)})`);
await reset(markedState());
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("47 the row and the tag say marked with the number of places", await row() === "Rettet · 3 steder" && /Rettet · 3 steder/.test(await page()), await row());
check("47 AC-1 the overall comment, the whole text and three places in order", /Godt skrevet/.test(await page()) && await q(`[...document.querySelectorAll(".lk-marked mark")].map(m => m.dataset.m).join()`) === "m1,m2,m3"
  && await q(`(() => { const p = document.querySelector(".lk-marked .lk-paper").cloneNode(true); p.querySelectorAll(".lk-n").forEach(n => n.remove()); return p.textContent; })()`) === v1text);
check("47 AC-1 a place has a name for a screen reader", await q(`document.querySelector('mark[data-m="m1"]').getAttribute("aria-label")`) === "jeg gik: sted 1, Omvendt ordstilling");
check("47 AC-1 the first note, with its comment", /1 af 3/.test(await noteText()) && /Husk ordstillingen/.test(await noteText()));
check("47 AC-3 no answer in the page before it is asked for", !(await answerThere("gik jeg")) && !(await answerThere("hund, som")));
check("47 AC-4 nothing to edit", await q(`!document.querySelector(".lk-desk textarea, .lk-desk input, .lk-desk [contenteditable], #send, #takeBack, #taskDone")`) === true);
await click("#showAnswer");
check("47 AC-3 Vis svar shows this answer only", await answerThere("gik jeg") && !(await answerThere("hund, som")));
await click("#nNext");
check("47 AC-2 only the type: no answer and no button", /2 af 3/.test(await noteText()) && /Kun type/.test(await noteText()) && await q(`!document.getElementById("showAnswer")`) === true && await q(`document.activeElement.id`) === "nNext");
await click("#nNext");
check("47 AC-3 the next answer stays hidden", await q(`!!document.getElementById("showAnswer")`) === true && !(await answerThere("hund, som")));
await click("#nNext");
check("47 AC-3 the opened one is still open, and the arrows go round", /1 af 3/.test(await noteText()) && await answerThere("gik jeg"));
await q(`(() => { const m = document.querySelector('mark[data-m="m3"]'); m.focus(); m.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); })()`);
check("47 AC-1 a key press on a place opens its note", /3 af 3/.test(await noteText()));
check("47 AC-1 a screen reader hears which place is open", await q(`[...document.querySelectorAll(".lk-marked mark")].map(m => m.getAttribute("aria-current")).join()`) === ",,true");
await click("#showAnswer");
await reset(markedState({ rev: 2 }));
await q(`document.querySelector(".lk-said").focus(); document.dispatchEvent(new Event("visibilitychange"))`);
await sleep(600);
check("47 AC-5 a redraw keeps the focus on the answer", await q(`document.activeElement.classList.contains("lk-said")`) === true);
await q(`document.dispatchEvent(new Event("visibilitychange"))`);
await reset(markedState({ rev: 3, overall: "Ny kommentar." }));
await q(`document.dispatchEvent(new Event("visibilitychange"))`);
await waitFor(`/Ny kommentar/.test(document.querySelector(".lk-desk").textContent)`, 4000);
check("47 a redraw keeps the open note", /3 af 3/.test(await noteText()), await noteText());
await reset(markedState({ items: [] }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("47 a comment alone: marked, no note bar", await row() === "Rettet" && await q(`!document.querySelector(".lk-notebar")`) === true);
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset(markedState());
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  await looksRight(`47 AC-5 ${width} ${scheme}: width, contrast, targets`);
  check(`47 ${width} ${scheme}: the legend explains the two kinds`, /Kun type/.test(await q(`document.querySelector(".lk-legend").textContent`)) && /Med svar/.test(await q(`document.querySelector(".lk-legend").textContent`)));
  await click('mark[data-m="m1"]');
  check(`47 ${width} ${scheme}: a tap on a place brings its note on screen`, await q(`(() => { const r = document.querySelector(".lk-notebar").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`) === true, await q(`[Math.round(document.querySelector(".lk-notebar").getBoundingClientRect().top), innerHeight]`));
  noErrors(`47 AC-5 ${width} ${scheme}: no console errors`);
  await shot(`47-marked-${width}-${scheme}`);
}
await reset(markedState());
await open("index.html", { code: OWNER });
await waitFor(`!!document.getElementById("lk")`, 5000);
check("47 I dag says marked with the places", /Rettet af din lærer · 3 steder/.test(await q(`document.getElementById("lk").textContent`)));
await reset({ lessons: [] });

// ── PD3-52: version 2 ─────────────────────────────────────────────────────────────
const two2 = async () => (await post({ as: "elev", op: "get" })).lessons[0].work.texts.c?.v2 || null;
const counter = () => q(`document.querySelector(".lk-count")?.textContent || ""`);
const vers = () => q(`document.querySelectorAll(".lk-ver").length`);
const fixedText = "Forresten: " + v1text.replace("jeg gik", "gik jeg").replace("træ,", "træer,");
const start2 = async (opts = {}) => { await reset(markedState()); await open("lektier.html#o=now/c", { code: OWNER, ...opts }); await settled(); await click("#write2"); };
// ── PD3-66: a Good mark is praise ──
const praise = { ...mk("g1", "i skoven", null, "type"), note: true, good: true };
await reset(markedState({ items: [...items, praise] }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("66 AC-7 praise is not counted as a place", await row() === "Rettet · 3 steder" && /Rettet · 3 steder/.test(await page()), await row());
check("66 AC-6 a star and the word Godt where the praise is", await q(`(() => { const b = document.querySelector(".lk-note.good > .lk-cbtn .lk-cb.good"); return !!b && b.textContent === "Godt" && !!b.querySelector('[data-i="good"]'); })()`) === true);
await click(".lk-note.good > .lk-cbtn");
check("66 AC-6 its note says so in Danish and English, with no answer line", /Godt skrevet/.test(await noteText()) && /Well written/.test(await noteText()) && !/Kun type|Med svar|Kommentar/.test(await noteText()), await noteText());
check("66 the legend names it", /Godt skrevet/.test(await q(`document.querySelector(".lk-legend").textContent`)) && !/Kommentar til/.test(await q(`document.querySelector(".lk-legend").textContent`)));
await click("#write2");
check("66 AC-7 version 2 counts only the mistakes", await counter() === "0 af 3 steder ændret", await counter());
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset(markedState({ items: [...items, praise] }));
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  await click(".lk-note.good > .lk-cbtn");
  await looksRight(`66 ${width} ${scheme}: width, contrast, targets`);
  noErrors(`66 ${width} ${scheme}: no console errors`);
  await shot(`66-good-${width}-${scheme}`);
}
// praise inside a mistake, around one, and beside a comment on the same words: each can be opened
const good = (id, quote) => ({ ...mk(id, quote, null, "type"), note: true, good: true });
const both = [...items, good("g2", "gik"), good("g3", "Der var mange træ,"), { ...mk("c1", "Der var mange træ,", null, "type", "", "Pas på."), note: true }];
await reset(markedState({ items: both }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
const opened = [];
for (const sel of ['.lk-cbtn[data-m="g2"]', 'mark[data-m="m1"]', '.lk-cbtn[data-m="g3"]', 'mark[data-m="m2"]', '.lk-cbtn[data-m="c1"]']) { await click(sel); opened.push(await noteText()); }
check("66 AC-6 praise and a mistake on the same words can each be opened", /Godt skrevet.*“gik”/.test(opened[0]) && /Omvendt ordstilling/.test(opened[1]) && /Godt skrevet.*“Der var mange træ,”/.test(opened[2]) && /Ental/.test(opened[3]) && /Pas på/.test(opened[4]), opened.map(t => t.slice(0, 60)));
await reset(markedState({ items: [{ ...mk("c2", "Der var mange træ,", null, "type", "", "Pas på."), note: true }, good("g4", "mange")] }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("66 praise inside a comment begins at the praised word", await q(`document.querySelector('.lk-cbtn[data-m="g4"]').previousSibling.textContent`) === "Der var ");
await reset(markedState({ items: both }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("66 and the text still reads as written", await q(`(() => { const p = document.querySelector(".lk-marked .lk-paper").cloneNode(true); p.querySelectorAll(".lk-n, .lk-cbtn").forEach(n => n.remove()); return p.textContent; })()`) === v1text);
await reset(markedState({ items: [praise] }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("66 AC-7 only praise: marked, no places", await row() === "Rettet", await row());
await reset(markedState({ items: [...items, praise] }));
await open("index.html", { code: OWNER });
await waitFor(`!!document.getElementById("lk")`, 5000);
check("66 AC-7 I dag counts the mistakes only", /Rettet af din lærer · 3 steder/.test(await q(`document.getElementById("lk").textContent`)));
await reset({ lessons: [] });

// ── PD3-59: a comment on a sentence ──────────────────────────────────────────────
const sentence = "Der var mange træ, og jeg så en stor hund som løb meget hurtigt forbi mig og væk.";
const said = { ...mk("n1", sentence, null, "type", "", "Del den i to sætninger."), note: true };
const noted = [...items, said];
await reset(markedState({ items: noted }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("59 AC-3 the sentence is marked around its marked places", await q(`[...document.querySelectorAll(".lk-note mark")].map(m => m.dataset.m).join()`) === "m2,m3" && await q(`!!document.querySelector(".lk-note > .lk-cbtn")`) === true);
check("59 the text itself is as it was", await q(`(() => { const p = document.querySelector(".lk-marked .lk-paper").cloneNode(true); p.querySelectorAll(".lk-n, .lk-cbtn").forEach(n => n.remove()); return p.textContent; })()`) === v1text);
await click(".lk-note > .lk-cbtn");
check("59 AC-3 the bubble shows the comment, with no answer line", /Kommentar/.test(await noteText()) && /Del den i to sætninger/.test(await noteText()) && !/Kun type|Med svar/.test(await noteText()), await noteText());
await click('mark[data-m="m2"]');
check("59 AC-2 a marked word inside opens its own note", /Ental\/flertal/.test(await noteText()) && !/Del den i to/.test(await noteText()), await noteText());
await q(`document.querySelector(".lk-note").click()`);
check("59 a tap elsewhere in the sentence opens the comment", /Del den i to/.test(await noteText()));
check("59 the legend names the comment", /Kommentar til en sætning/.test(await q(`document.querySelector(".lk-legend").textContent`)));
await click("#write2");
check("59 AC-5 version 2 counts only the marked places", await counter() === "0 af 3 steder ændret", await counter());
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset(markedState({ items: noted }));
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  await click(".lk-note > .lk-cbtn");
  await looksRight(`59 ${width} ${scheme}: width, contrast, targets`);
  const contrast = await q(`(() => { const s = getComputedStyle(document.querySelector(".lk-paper"), "::selection");
    const lum = c => { const [r, g, b] = c.match(/[0-9.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const a = lum(s.color), b = lum(s.backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); })()`);
  check(`59 ${width} ${scheme}: selected text stays readable`, contrast >= 4.5, contrast);
  noErrors(`59 ${width} ${scheme}: no console errors`);
  await shot(`59-marked-${width}-${scheme}`);
  await reset(markedState({ items: noted }));
  const s2 = await post({ as: "elev", op: "draft", lessonId: "now", taskId: "c", version: 2, rev: 0, text: v1text.replace("jeg gik", "gik jeg").replace("træ,", "træer,") });
  await post({ as: "elev", op: "send", lessonId: "now", taskId: "c", version: 2, rev: 1 });
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  check(`59 ${width} ${scheme}: the comment is in both versions`, await q(`[...document.querySelectorAll(".lk-ver")].map(v => !!v.querySelector(".lk-note .lk-cbtn")).join()`) === "true,true");
  await looksRight(`59 ${width} ${scheme} v2: width, contrast, targets`);
  noErrors(`59 ${width} ${scheme} v2: no console errors`);
  await shot(`59-compare-${width}-${scheme}`);
}
const o1 = "med og vi et du jeg du. jeg.", o2 = "med ny3 plus3 et jeg du. plus0 jeg.";
const om = (id, quote, extra) => ({ id, start: o1.indexOf(quote), end: o1.indexOf(quote) + quote.length, quote, type: 1, mode: "type", answer: "", comment: "", ...extra });
await reset({ lessons: [NOW({ work: { ticks: {}, texts: { c: { v1: { rev: 1, text: o1, words: 8, updatedAt: stamp44, sentAt: stamp44 }, v2: { rev: 1, text: o2, words: 8, updatedAt: stamp44, sentAt: stamp44 } } } },
  marks: { c: { rev: 1, openedAt: stamp44, sentBackAt: stamp44, overall: "", items: [om("a", "med og"), om("b", "vi"), om("c", "et du"), om("n", "et du jeg du.", { type: null, note: true, comment: "x" })], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } })] });
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
const second = await q(`(() => { const p = document.querySelector(".lk-ver:last-child .lk-paper").cloneNode(true); p.querySelectorAll(".lk-b, .lk-cbtn").forEach(n => n.remove()); return p.textContent; })()`);
check("59 version 2 keeps every word once and every place", second === o2 && await q(`document.querySelectorAll(".lk-ver:last-child mark .lk-b").length`) === 3, second);
await reset({ lessons: [] });

await start2();
check("52 version 2 starts from version 1, beside the marked text", await q(`${ta}.value`) === v1text && await vers() === 2 && await counter() === "0 af 3 steder ændret", await counter());
check("52 the two columns are named apart", /^Version 1 med rettelser.*\|Version 2 Your new text$/i.test(await q(`[...document.querySelectorAll(".lk-ver h3")].map(h => h.innerText.replace(/\\s+/g, " ")).join("|")`)), await q(`[...document.querySelectorAll(".lk-ver h3")].map(h => h.innerText.replace(/\\s+/g, " ")).join("|")`));
check("52 AC-8 the answer is still hidden beside the new text", !(await answerThere("gik jeg")));
await type("Forresten: " + v1text);
check("52 words added elsewhere change no place", await counter() === "0 af 3 steder ændret", await counter());
await type(fixedText);
check("52 AC-2 two places changed, said only as changed", await counter() === "2 af 3 steder ændret" && !/Rettet endnu|2 af 3 rettet/.test(await q(`document.querySelector(".lk-write .lk-ver:last-child").textContent`)), await counter());
check("52 the bar follows the places changed", Math.round(await q(`parseFloat(document.querySelector(".lk-write .k-bar i").style.width)`)) === 67 && await q(`!document.querySelector(".lk-write .k-bar").hidden`) === true, String(await q(`parseFloat(document.querySelector(".lk-write .k-bar i").style.width)`)));
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
await reload();
check("52 the new text is there after a reload, and version 1 is as it was", await q(`${ta}.value`) === fixedText && (await work()).text === v1text && (await two2()).text === fixedText);
await looksRight("52 AC-9 writing version 2: width, contrast, targets");
await shot("52-write");
await click("#send");
await waitFor(`!!document.getElementById("takeBack")`, 6000);
check("52 sent: both versions, the status and no box", await vers() === 2 && await row() === "Version 2 set" && await q(`!${ta}`) === true && !!(await two2()).sentAt, await row());
check("52 AC-5 AC-2 only the marked places say changed or not", await q(`[...document.querySelectorAll(".lk-ver:last-child mark")].map(m => m.className.match(/is-(changed|same|fixed|still)/)[1]).join()`) === "changed,changed,same"
  && await q(`[...document.querySelectorAll(".lk-ver:last-child mark")].map(m => m.firstChild.textContent).join("|")`) === "gik jeg|træer,|en stor hund som");
const tags = await q(`["first", "last"].map(v => [...document.querySelectorAll(".lk-ver:" + v + "-child mark")].map(m => m.querySelector(".lk-n").textContent + (m.querySelector(".k-i") ? "+" : "")).join()).join(" / ")`);
check("52 version 2 places keep their type number beside the sign", tags === "5,9,7 / 5+,9+,7", tags);
check("52 each version heading is said once", !/Version ([12]) Version \1/i.test(await q(`[...document.querySelectorAll(".lk-ver h3")].map(h => h.innerText).join(" ").replace(/\\s+/g, " ")`)));
check("52 AC-1 version 1 and its marks are unchanged", (await work()).text === v1text && JSON.stringify((await post({ as: "laerer", op: "get" })).lessons[0].marks.c.items) === JSON.stringify(items));
await click("#takeBack");
await waitFor(`!!${ta}`, 5000);
check("52 version 2 can be taken back", !(await two2()).sentAt && await q(`${ta}.value`) === fixedText);
await click("#send");
await waitFor(`!!document.getElementById("takeBack")`, 6000);
await post({ as: "laerer", op: "open", lessonId: "now", taskId: "c" });
await back();
await click("#takeBack");
await waitFor(`!!${ta}`, 5000);
check("52 version 2 can also be taken back after he has opened it", !(await two2()).sentAt);
await click("#send");
await waitFor(`!!document.getElementById("takeBack")`, 6000);
const marksRev = (await post({ as: "laerer", op: "get" })).lessons[0].marks.c.rev;
await post({ as: "laerer", op: "v2.save", lessonId: "now", taskId: "c", v2SentAt: (await two2()).sentAt, rev: marksRev, decisions: { m1: "fixed", m2: "fixed", m3: "notyet" }, comment: "Meget bedre.", close: true });
await back();
await waitFor(`/af 3 rettet/.test(document.querySelector(".lk-desk").textContent)`, 5000);
check("52 after his decision: what is fixed, what is left, and his comment", /2 af 3 rettet/.test(await page()) && /1 mangler/.test(await page()) && /Meget bedre/.test(await page())
  && await q(`[...document.querySelectorAll(".lk-ver:last-child mark")].map(m => m.className.match(/is-(changed|same|fixed|still)/)[1]).join()`) === "fixed,fixed,still");
await click('.lk-ver:last-child mark[data-m="m3"]');
check("52 a tap on a place in version 2 opens its note", /Ikke rettet endnu/.test(await noteText()) && /3 af 3/.test(await noteText()));
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme });
  await settled();
  await looksRight(`52 AC-9 compare ${width} ${scheme}: width, contrast, targets`);
  noErrors(`52 AC-9 compare ${width} ${scheme}: no console errors`);
  await shot(`52-compare-${width}-${scheme}`);
}
await start2();
await click("#send");
check("52 AC-6 nothing changed asks once", /ikke ændret noget/.test(await why()) && !(await two2())?.sentAt, await why());
await click("#sendAnyway");
await waitFor(`!!document.getElementById("takeBack")`, 6000);
check("52 AC-6 and sends on the second yes", !!(await two2())?.sentAt);
// two neighbouring places, one fixed and one not: each keeps its own verdict
const near = [mk("k1", "meget", 7, "type"), mk("k2", "hurtigt", 2, "type")];
const newText = v1text.replace("meget hurtigt", "vældig langsomt");
for (const [name, text] of [["", newText], [", with a word added there too", v1text.replace("meget hurtigt", "så vældig langsomt")]]) {
  await reset(markedState({ items: near }));
  await elev("draft", { version: 2, text, rev: 0 });
  await elev("send", { version: 2, rev: 1 });
  await post({ as: "laerer", op: "v2.save", lessonId: "now", taskId: "c", v2SentAt: (await two2()).sentAt, rev: 1, decisions: { k1: "fixed", k2: "notyet" }, comment: "", close: true });
  await open("lektier.html#o=now/c", { code: OWNER });
  await settled();
  const seen2 = await q(`[...document.querySelectorAll(".lk-ver:last-child mark")].map(m => [m.firstChild.textContent, m.className.match(/is-(changed|same|fixed|still)/)[1], m.getAttribute("aria-label")])`);
  check(`52 AC-2 neighbouring places never show an unfixed one as fixed${name}`, name ? seen2.length === 1 && seen2[0][1] === "still" && /sted 1.*sted 2/.test(seen2[0][2])
    : JSON.stringify(seen2.map(x => x.slice(0, 2))) === JSON.stringify([["vældig", "fixed"], ["langsomt", "still"]]), seen2);
}
// he closes while the learner writes
await start2();
await type(fixedText);
await waitFor(`/Gemt kl/.test(document.querySelector(".lk-saved").textContent)`, 5000);
await post({ as: "laerer", op: "v2.save", lessonId: "now", taskId: "c", v2SentAt: null, rev: 1, decisions: {}, comment: "", close: true });
await click("#send");
await waitFor(`!${ta}`, 5000);
check("52 closed while writing: says so, no box, no false reason", /har lukket opgaven/.test(await page()) && !/anden enhed/.test(await page()));
// taken back elsewhere, then take back here
await start2();
await type(fixedText);
await click("#send");
await waitFor(`!!document.getElementById("takeBack")`, 6000);
await elev("takeback");
await click("#takeBack");
await waitFor(`!document.getElementById("takeBack")`, 5000);
await sleep(400);
check("52 taken back elsewhere: never says he opened it", !/har åbnet/.test(await page()) && await q(`!!${ta} || !!document.getElementById("write2")`) === true, await page());
await reset(markedState({ v2: { openedAt: stamp44, decisions: {}, comment: "", closedAt: stamp44 } }));
await open("lektier.html#o=now/c", { code: OWNER });
await settled();
check("52 closed without a version 2: no way to write one, and says so", await q(`!document.getElementById("write2")`) === true && /har lukket opgaven/.test(await page()));
await reset({ lessons: [] });

// ── PD3-43: Tjek selv (the mock counts every "en" as type 8 and every "på" as type 6) ──────────
const CHECKED = "Jeg har en hund og en kat. De ligger på en stol og sover hele dagen, mens jeg går på arbejde og tænker på dem.";
const startCheck = async (check = {}, o = {}, textIn = CHECKED) => { await reset({ lessons: [NOW()], check }); await open("lektier.html#o=now/c", { code: OWNER, ...o }); await settled(); await type(textIn); };
const res = () => q(`document.querySelector(".lk-check").textContent`);
const usesLine = () => q(`document.querySelector(".lk-uses")?.textContent || ""`);
const marks = () => q(`[...document.querySelectorAll(".lk-hl-back mark")].map(m => m.textContent)`);
const opsSent = () => apiCalls().map(r => { try { return JSON.parse(r.postData).op; } catch { return ""; } });
const runCheck = async () => { await click("#selfCheck"); await waitFor(`!document.getElementById("cancelCheck") && document.querySelector(".lk-check .lk-res")`, 6000); };

await startCheck({ allowed: false });
check("43 AC-8 a code without the check: no button, no AI line, no count", await q(`document.getElementById("selfCheck").hidden && !document.querySelector(".lk-ai").textContent && !document.querySelector(".lk-uses").textContent`) === true);
check("43 without the check Send stays the main button", await q(`document.getElementById("send").classList.contains("go")`) === true);

await startCheck();
check("43 AC-12 the line is there before the first check", /AI .*AI-tjeneste.*lærer/.test(await q(`document.querySelector(".lk-ai").textContent`)));
check("43 says how many checks are left", /5 tjek tilbage/.test(await usesLine()), await usesLine());
await type("Jeg har en hund.");
check("43 under 20 words: off, and says why", await q(`document.getElementById("selfCheck").getAttribute("aria-disabled")`) === "true" && /før du tjekker eller sender/.test(await q(`document.querySelector(".lk-why").textContent`)));
await type(words(601));
await click("#selfCheck");
check("43 AC-6 601 words: says so, nothing is sent to the check", /højst 600 ord/.test(await usesLine()) && !opsSent().includes("check.run"), await usesLine());
await type(CHECKED);
await runCheck();
check("43 the counts per type", /6 steder at kigge på/.test(await res()) && await q(`[...document.querySelectorAll(".lk-chip")].map(b => b.dataset.type + ":" + b.querySelector("b").textContent).join()`) === "6:3,8:3", await res());
check("43 AC-2 no places before a tap", (await marks()).length === 0 && !opsSent().includes("check.places"));
check("43 one check used", /4 tjek tilbage/.test(await usesLine()), await usesLine());
await click('.lk-chip[data-type="8"]');
await waitFor(`document.querySelector(".lk-hl-back mark")`, 4000);
check("43 a tap marks that type's places in the box", JSON.stringify(await marks()) === '["en","en","en"]', await marks());
check("43 AC-13 the box can still be typed in", await q(`!${ta}.readOnly`) === true);
await type(CHECKED.replace("en hund", "et hund"));
check("43 a mark goes away when its place is changed", (await marks()).length === 2, await marks());
await type("Nu skriver jeg: " + CHECKED.replace("en hund", "et hund"));
check("43 words added elsewhere keep the marks", (await marks()).length === 2, await marks());
await click('.lk-chip[data-type="6"]');
await waitFor(`document.querySelector(".lk-hl-back mark")?.textContent === "på"`, 4000);
check("43 one type at a time", JSON.stringify(await marks()) === '["på","på","på"]', await marks());
await shot("check-places-1280");
await type(CHECKED.replaceAll("på", "ved"));
check("43 AC-13 nothing left of the type: the teacher may still find something", (await marks()).length === 0 && /kan stadig finde noget/.test(await res()), await res());
await click("#send");
await click("#sendAnyway");                                   // under the task's word goal
await waitFor(`document.getElementById("takeBack")`, 6000);
check("43 AC-5 Send works after a check", await q(`!!document.getElementById("takeBack")`) === true);

await startCheck({ marks: [] });
await runCheck();
check("43 nothing found: says so, and the teacher may still find something", /ikke flere fejl.*kan stadig finde noget/.test(await res()), await res());
for (const [name, set, say] of [["down", { fail: "down" }, /virker ikke lige nu.*Din tekst er gemt/], ["month cap", { fail: "month-cap" }, /Månedens tjek er brugt op.*næste måned/], ["day limit", { used: 5 }, /brugt dagens 5 tjek.*Nye i morgen/]]) {
  await startCheck(set);
  if (!set.used) await runCheck();
  check(`43 AC-5/6 ${name}: says which, names types to look for, never 0 mistakes`, say.test(await res()) && await q(`document.querySelectorAll(".lk-check .lk-chips li").length`) === 4 && !/0 steder|ikke flere fejl/.test(await res()), await res());
  check(`43 ${name}: Send is still on`, await q(`document.getElementById("send").getAttribute("aria-disabled")`) === "false",
    await q(`[document.getElementById("send").getAttribute("aria-disabled"), document.querySelector(".lk-why").textContent, document.querySelector(".lk-other").hidden, ${ta}.value.length]`));
}
// places come slowly: the last tap wins, and the focus stays in the text
const slowPlaces = () => q(`(() => { const real = PD3Lektier.call; PD3Lektier.call = async (op, x) => { if (op === "check.places") await new Promise(go => setTimeout(go, 700)); return real(op, x); }; })()`);
await startCheck();
await runCheck();
await slowPlaces();
await click('.lk-chip[data-type="8"]');
await click('.lk-chip[data-type="6"]');
await q(`${ta}.focus()`);
await sleep(1200);
check("43 two quick taps: the last type shows", JSON.stringify(await marks()) === '["på","på","på"]', await marks());
check("43 places arriving never take the focus from the text", await q(`document.activeElement === ${ta}`) === true);
// Send under the word goal while a check runs
await startCheck({ delay: 1500 });
await click("#selfCheck");
await click("#send");
check("43 Send while checking: no dead Send alligevel", await q(`!document.getElementById("sendAnyway")`) === true);
await sleep(1800);
// another text arrives in the box: the old check goes
await startCheck();
await runCheck();
await click('.lk-chip[data-type="8"]');
await waitFor(`document.querySelector(".lk-hl-back mark")`, 4000);
await elev("draft", { version: 1, text: "En helt anden tekst om en bil.", rev: (await serverDraft()).rev });
await q(`${ta}.blur(); document.dispatchEvent(new Event("visibilitychange"))`);
await waitFor(`${ta}.value.startsWith("En helt")`, 5000);
check("43 the text from the other device is in the box", (await q(`${ta}.value`)).startsWith("En helt"), await q(`${ta}.value`));
check("43 a text from another device clears the old result and marks", (await marks()).length === 0 && await q(`!document.querySelector(".lk-check .lk-res")`) === true, await res());
await startCheck({ delay: 1500 });
await click("#selfCheck");
await waitFor(`document.getElementById("cancelCheck")`, 4000);
check("43 while checking: says so, with Annuller", /Tjekker din tekst/.test(await res()) && await q(`${ta}.readOnly`) === true);
await click("#cancelCheck");
await sleep(2000);
check("43 Annuller: the box is free and the late answer shows nothing", await q(`!${ta}.readOnly`) === true && !/steder at kigge/.test(await res()), await res());
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await startCheck({}, { width, scheme });
  await runCheck();
  await click('.lk-chip[data-type="8"]');
  await waitFor(`document.querySelector(".lk-hl-back mark")`, 4000);
  await looksRight(`43 AC-10 ${width} ${scheme}: width, contrast, targets`);
  await q(`document.querySelector(".lk-check").scrollIntoView({ block: "center" })`);
  await shot(`check-${width}-${scheme}`);
  noErrors(`43 ${width} ${scheme}: no console errors`);
}
// ── PD3-54: web addresses in task text ──────────────────────────────────────────────
const LONG = "https://example.com/en/meget/lang/adresse/" + "uden-mellemrum-".repeat(8) + "slut?a=1&b=2";
const LINKS = [
  { id: "u1", kind: "read", text: `Læs (https://example.org/side_(to)) og ${LONG}.`, goal: null, removed: false },
  { id: "u2", kind: "other", text: "<b>Se</b> javascript:alert(1) ftp://example.com/x www.example.com http://example.net, nu 'http://example.net/bo's'", goal: null, removed: false },
  { id: "u3", kind: "read", text: "Uden adresse", goal: null, removed: false },
];
const hrefs = sel => q(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(a => a.getAttribute("href")).join(" ")`);
const onTop = sel => q(`(() => { const a = document.querySelector(${JSON.stringify(sel)}); a.scrollIntoView({ block: "center" }); const r = a.getClientRects()[0]; return document.elementFromPoint(r.left + 6, r.top + r.height / 2) === a; })()`);
for (const width of [375, 1280]) {
  await reset({ lessons: [{ id: "u", date: day(3), topic: "Adresser", docUrl: "", tasks: LINKS }] });
  await open("lektier.html", { code: OWNER, width });
  await settled();
  await click(".lk-all");
  check(`54 AC-1 ${width} list: every address is a link, without the sentence's punctuation`, await hrefs(".lk-list a.lk-url") === `https://example.org/side_(to) ${LONG} http://example.net http://example.net/bo's`, await hrefs(".lk-list a.lk-url"));
  check(`54 AC-1 AC-2 ${width} new tab, no opener; only http and https; the text stays text`, await q(`[...document.querySelectorAll("a.lk-url")].every(a => a.target === "_blank" && a.rel === "noopener noreferrer" && !a.parentElement.closest("a")) && !document.querySelector("#app .lk-lia b, #deskH b")`) === true
    && JSON.stringify(await q(`[...document.querySelectorAll(".lk-lia > span")].map(n => { const c = n.cloneNode(true); c.querySelectorAll("a.lk-url").forEach(a => a.replaceWith(a.getAttribute("href"))); return c.textContent; })`)) === JSON.stringify(LINKS.map(t => t.text)));
  // an address is a button with the site's name and logo; the address itself is under "Vis link" in the open task
  check(`links ${width} the address is not shown: a name, a logo and the address as the title`, await q(`[...document.querySelectorAll(".lk-list a.lk-url")].every(a => a.querySelector(".lk-name").textContent && !a.textContent.includes("://") && a.title === a.href && a.querySelector(".lk-logo"))`) === true);
  check(`54 AC-1 ${width} the open task's heading has the links too`, await hrefs("#deskH a.lk-url") === `https://example.org/side_(to) ${LONG}`, await hrefs("#deskH a.lk-url"));
  check(`links ${width} Vis link in the open task holds the whole addresses, closed at first`, await q(`(d => !d.open && [...d.querySelectorAll("code")].map(c => c.textContent).join(" "))(document.querySelector(".lk-desk .lk-raw"))`) === await hrefs("#deskH a.lk-url"));
  check(`54 AC-4 ${width} no sideways scroll`, await q(`document.documentElement.scrollWidth <= innerWidth`) === true);
  await click(".lk-all");
  await click('.lk-cover[data-task="u2"], a[data-task="u2"]');
  await click(".lk-all");
  check(`54 AC-3 ${width} a row with an address still opens its task`, await q(`document.querySelector(".lk-desk").dataset.task`) === "u2");
  check(`54 AC-3 ${width} the row's words lie under the row's link`, await q(`(() => { const s = document.querySelector('.lk-cover[data-task="u2"] ~ small'); s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(); return document.elementFromPoint(r.left + 3, r.top + r.height / 2).matches('.lk-cover[data-task="u2"]'); })()`) === true);
  check(`54 AC-3 ${width} the address lies over the row`, await onTop('.lk-list a.lk-url[href="http://example.net"]') === true);
  await q(`addEventListener("click", e => { if (e.target.closest("a.lk-url")) e.preventDefault(); }, true)`);
  await click('.lk-list a.lk-url[href^="https://example.org"]');
  check(`54 AC-3 ${width} a tap on an address neither opens the task nor ticks it`, await q(`document.querySelector(".lk-desk").dataset.task === "u2" && !document.querySelector('.lk-list [aria-checked="true"]')`) === true);
  await shot(`links-${width}`);
}
await open("index.html", { code: OWNER });
await settled();
check("54 AC-1 I dag: the next task's address is a link", await hrefs("#lk a.lk-url") === `https://example.org/side_(to) ${LONG}` && await q(`document.documentElement.scrollWidth <= innerWidth`) === true, await hrefs("#lk a.lk-url"));
await reset({ lessons: [] });

// PD3-57: drills
const Q1 = { id: "q-gap", type: 6, form: "gap", src: "exam", q: "Han venter ___ bussen.", a: "på", note: "vente på noget" };
const Q2 = { id: "q-pick", type: 8, form: "pick", src: "draft", q: "Jeg har ___ lille have.", opts: ["en", "et"], a: "en" };
const Q3 = { id: "q-order", type: 5, form: "order", src: "exam", pre: "I går", tiles: ["vi", "gik"], post: "en lang tur.", a: "I går gik vi en lang tur." };
const Q4 = { id: "q-fix", type: 7, form: "fix", src: "yours", q: "intereseret", a: "interesseret", alt: ["meget interesseret"] };
const DRILLS = () => ({ lesson: { rev: 1, givenAt: "2027-01-01T10:00:00Z", items: [Q1, Q2, Q3, Q4] } });
const DL = (over = {}) => NOW({ tasks: [TASKS[0]], drills: DRILLS(), ...over });
const key = async (name, code, text) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code, text: type === "keyDown" ? text : undefined }); await sleep(150); };
const enterInput = async value => { await q(`(() => { const i = document.getElementById("drillInput"); i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event("input", { bubbles: true })); })()`); await key("Enter", 13, "\r"); await sleep(350); };
const fb = () => q(`document.querySelector(".lk-fbx")?.textContent || ""`);
const askText = () => q(`document.querySelector(".lk-ask")?.textContent || ""`);
const next = async () => { await click("#drillNext"); await sleep(150); };
const tileByText = t => `[...document.querySelectorAll(".lk-pool .lk-tile")].find(b => b.textContent === ${JSON.stringify(t)})`;
const teacher = async () => (await (await fetch(api, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op: "get" }) })).json()).lessons.find(l => l.id === "now");

for (const [width, scheme] of [[1280, "light"], [375, "dark"], [375, "light"], [1280, "dark"]]) {
  const at = `${width} ${scheme}`;
  await reset({ lessons: [DL()] });
  await open("lektier.html", { code: OWNER, width, scheme, extra: { "pd3-ord:progress:v1": { untouched: 1 } } });
  await settled();
  if (width < 600) await click(".lk-all");
  check(`57 ${at} the set is a row of the checklist, and counts as a task`, /4 øvelser fra din lærer/.test(await text()) && await count() === "0 af 2", await count());
  await click(`a[data-task="~lesson"]`);
  check(`57 ${at} one question, its mistake type, a slot per question`, /Præposition/.test(await text()) && await q(`document.querySelectorAll(".lk-desk .k-klip li").length`) === 4 && /Han venter/.test(await askText()));
  await looksRight(`57 AC-8 ${at} the gap question`);
  await shot(`drill-gap-${width}-${scheme}`);
  await enterInput("til");
  check(`57 AC-2 ${at} wrong: the teacher's answer is shown`, /Din lærers svar: på/.test(await fb()) && /kommer igen senere/.test(await fb()) && /vente på noget/.test(await fb()), await fb());
  await looksRight(`57 AC-8 ${at} the wrong answer`);
  await shot(`drill-wrong-${width}-${scheme}`);
  await next();
  check(`57 ${at} then the next question, not the wrong one again`, /lille have/.test(await askText()));
  await looksRight(`57 AC-8 ${at} choose one`);
  await q(`[...document.querySelectorAll(".lk-opts .lk-tile")].find(b => b.textContent === "en").click()`); await sleep(150);
  check(`57 AC-8 ${at} the picked word has a mark, not only a colour`, await q(`!!document.querySelector('.lk-opts [aria-pressed="true"] .k-i[data-i="check"]')`) === true);
  await click(".lk-dr form .btn"); await sleep(300);
  check(`57 ${at} choose one: right`, /Rigtigt/.test(await fb()) && /Jeg har en lille have/.test(await askText()));
  await shot(`drill-right-${width}-${scheme}`);
  await next();
  await looksRight(`57 AC-8 ${at} word order`);
  await shot(`drill-order-${width}-${scheme}`);
  if (width > 600) {      // keyboard only
    await q(`${tileByText("gik")}.focus()`); await key("Enter", 13, "\r");
    check(`57 AC-7 ${at} Enter moves a word up, focus goes to the next word`, await q(`document.activeElement.textContent`) === "vi" && await q(`document.querySelector(".lk-line .lk-tile").textContent`) === "gik");
    await key("Enter", 13, "\r");
    check(`57 AC-7 ${at} all words placed: focus is on Tjek`, await q(`document.activeElement.textContent.startsWith("Tjek")`) === true);
    await key("Enter", 13, "\r"); await sleep(300);
  } else {                // a finger
    for (const word of ["gik", "vi"]) {
      const r = await q(`(() => { const b = ${tileByText(word)}; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r[0], y: r[1] }] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(300);
    }
    check(`57 AC-7 ${at} a finger places the words`, await q(`[...document.querySelectorAll(".lk-line .lk-tile")].map(b => b.textContent).join()`) === "gik,vi");
    await click(".lk-line .lk-tile");
    check(`57 AC-7 ${at} a tap on a placed word takes it back`, await q(`document.querySelectorAll(".lk-pool .lk-tile").length`) === 1);
    await q(`${tileByText("gik")}.click()`); await sleep(150);
    await q(`[...document.querySelectorAll(".lk-line .lk-tile")].find(b => b.textContent === "vi").click()`); await sleep(150);
    await q(`${tileByText("vi")}.click()`); await sleep(150);
    await click(".lk-dr form .btn"); await sleep(300);
  }
  check(`57 ${at} word order: right`, /Rigtigt/.test(await fb()), await fb());
  await next();
  await looksRight(`57 AC-8 ${at} write it right`);
  await shot(`drill-fix-${width}-${scheme}`);
  // AC-3: a reload opens the same question
  await send("Page.reload"); await sleep(200); await waitFor(`document.readyState === "complete"`); await settled();
  check(`57 AC-3 ${at} a reload opens the same question`, /intereseret/.test(await askText()), await askText());
  await enterInput("  Interesseret. ");
  check(`57 AC-1 ${at} capitals, spaces and a full stop do not count`, /Rigtigt/.test(await fb()), await fb());
  await next();
  check(`57 ${at} the wrong one comes back`, /Han venter/.test(await askText()));
  check(`57 ${at} not done yet`, await count() === "0 af 2");
  await enterInput("PÅ");
  check(`57 ${at} every question right once: the lesson's count goes up`, await count() === "1 af 2", await count());
  await next();
  check(`57 ${at} done: says how many were right the first time`, /Alle rigtige/.test(await text()) && /3 af 4 rigtige i første forsøg/.test(await text()), await text());
  await looksRight(`57 AC-8 ${at} done`);
  await shot(`drill-done-${width}-${scheme}`);
  const l = await teacher(), done = l.work.drills.lesson;
  check(`57 AC-5 ${at} the teacher's number equals a hand count`, Object.values(done).filter(p => p.first).length === 3 && Object.keys(done).length === 4, done);
  // practice does not change his numbers
  requests = [];
  await click("#drillAgain"); await enterInput("til");
  check(`57 ${at} practice: says it does not count, sends nothing`, /tæller ikke med/.test(await text()) && !apiCalls().some(r => r.postData?.includes("drill.answer")));
  await next();
  check(`57 ${at} practice goes on to the next question`, /lille have/.test(await askText()));
  await click(`[data-focus="dstop"]`);
  check(`57 ${at} stop: back to the done view`, /Alle rigtige/.test(await text()) && await count() === "1 af 2");
  check(`57 AC-4 ${at} Ord & Fraser progress is untouched`, await q(`localStorage.getItem("pd3-ord:progress:v1")`) === '{"untouched":1}');
  noErrors(`57 AC-8 ${at} no console errors`);
}

// AC-6: taken back while the set is open
await reset({ lessons: [DL()] });
await open("lektier.html#o=now/~lesson", { code: OWNER });
await settled();
await (await fetch(api, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op: "drills.takeback", lessonId: "now", set: "lesson", rev: 1 }) })).text();
await enterInput("på");
check("57 AC-6 a set taken back leaves the checklist, without an error text", !/øvelser fra din lærer/.test(await text()) && await q(`document.getElementById("note").textContent`) === "" && await count() === "0 af 1", await text());
noErrors("57 AC-6 no console errors (the server's 409 aside)", /409/);
// an answer given without a connection is kept over a reload, so a second try never counts as the first
await reset({ lessons: [DL()] });
await open("lektier.html#o=now/~lesson", { code: OWNER });
await settled();
await q(`window.fetch = () => Promise.reject(new TypeError("offline"))`);
await enterInput("til");
check("57 AC-3 offline: says the answer is not sent yet", /ikke sendt endnu/.test(await fb()), await fb());
await send("Page.reload"); await sleep(200); await waitFor(`document.readyState === "complete"`); await settled(); await sleep(600);
check("57 AC-5 after the reload the kept answer is sent as the first try", (await teacher()).work.drills.lesson["q-gap"].first === false && await q(`localStorage.getItem("pd3.lektier.drillout.v1")`) === "[]" && /lille have/.test(await askText()), await askText());
// a redraw from another device keeps what is typed and where the focus is
await reset({ lessons: [DL()] });
await open("lektier.html#o=now/~lesson", { code: OWNER });
await settled();
await q(`(() => { const i = document.getElementById("drillInput"); i.focus(); i.value = "halvt skre"; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
await (await fetch(api, { method: "POST", body: JSON.stringify({ code: OWNER, as: "elev", op: "tick", lessonId: "now", taskId: "a", done: true }) })).text();
await q(`document.dispatchEvent(new Event("visibilitychange"))`); await sleep(600);
check("57 a redraw keeps the typed text and the focus", await count() === "1 af 2" && await q(`document.activeElement.id === "drillInput" && document.activeElement.value === "halvt skre"`) === true);
// a long word, and a double Enter
const LONG_WORD = "sundhedsforsikringsordningen";
await reset({ lessons: [DL({ drills: { lesson: { rev: 1, givenAt: "2027-01-01T10:00:00Z", items: [{ ...Q1, a: LONG_WORD + LONG_WORD }, Q2] } } })] });
await open("lektier.html#o=now/~lesson", { code: OWNER, width: 375 });
await settled();
await q(`(() => { const i = document.getElementById("drillInput"); i.focus(); i.value = "til"; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
await key("Enter", 13, "\r"); await key("Enter", 13, "\r");
check("57 a double Enter keeps the teacher's answer on screen", /Din lærers svar/.test(await fb()), await fb());
await looksRight("57 AC-8 375 a very long word in the answer: no sideways scroll");
// PD3-58: a set from the teacher's marks is shut until version 2 is sent
const WALK = "Jeg gik en tur i skoven i går med min nabo og vi så tre fugle en lille sø og mange høje træer der.";
const MARKED = { rev: 2, openedAt: "2027-01-02T10:00:00Z", sentBackAt: "2027-01-02T11:00:00Z", overall: "Godt.", items: [{ id: "m1", start: 0, end: 7, quote: WALK.slice(0, 7), type: 2, mode: "type", answer: "", comment: "" }], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } };
const SHUT = () => NOW({ tasks: [TASKS[0], { id: "w", kind: "write", text: "Skriv om din tur", goal: 40, removed: false }],
  work: { ticks: {}, texts: { w: { v1: { rev: 1, text: WALK, words: 26, sentAt: "2027-01-01T10:00:00Z" }, v2: null } } }, marks: { w: MARKED },
  drills: { w: { rev: 1, givenAt: "2027-01-02T11:00:00Z", items: [{ ...Q1, src: "student", markId: "m1" }, Q2] } } });
for (const [width, scheme] of [[1280, "light"], [375, "dark"], [375, "light"], [1280, "dark"]]) {
  const at = `${width} ${scheme}`;
  await reset({ lessons: [SHUT()] });
  await open("lektier.html#o=now/~w", { code: OWNER, width, scheme });
  await settled();
  check(`58 ${at} the shut set is a counted row that says when it opens`, /2 øvelser fra din lærer/.test(await text()) && /Åbner efter version 2/.test(await text()) && await count() === "1 af 3", await count());
  check(`58 AC-4 ${at} no question of it is on the page`, /Åbner, når du har sendt version 2/.test(await text()) && !/Han venter|lille have/.test(await text()) && !(await q(`document.getElementById("drillInput")`)));
  await looksRight(`58 AC-8 ${at} the shut set`);
  await shot(`drill-shut-${width}-${scheme}`);
}
await click("#drillWrite");
check("58 the button opens the text with the version 2 box", await q(`document.querySelector(".lk-desk").dataset.task === "w" && document.activeElement.classList.contains("lk-ta")`) === true);
await q(`(() => { const i = document.querySelector(".lk-ta"); i.value = "Jeg gik en tur i skoven."; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
await click("#send"); await sleep(600);
check("58 AC-4 version 2 sent: the set opens at once", /0 af 2 · fra din tekst/.test(await text()) && !/Åbner efter version 2/.test(await text()), await text());
await click(`a[data-task="~w"]`);
await enterInput("til");
await next();
await click(`a[data-task="a"]`); await click(`a[data-task="~w"]`);
check("58 the set says which text it is from", /Fra din tekst “En tur i skoven”/.test(await text()));
noErrors("58 no console errors");
// PD3-60: homework sent on its day is not late because a set from the marks is left, shut or open; a text sent late still is
const ONTIME = (sentDay, { v2 = false, ticks = { a: true } } = {}) => { const l = SHUT(), sentAt = `${day(sentDay)}T10:00:00Z`, v1 = { ...l.work.texts.w.v1, sentAt };
  return { ...l, date: day(-3), work: { ticks, texts: { w: { v1, v2: v2 ? { ...v1, sentAt: new Date().toISOString() } : null } } } }; };
for (const [width, scheme] of [[375, "light"], [1280, "dark"]]) for (const v2 of [false, true]) {
  const at = `${width} ${scheme} ${v2 ? "open" : "shut"}`;
  await reset({ lessons: [ONTIME(-3, { v2 })] });
  await open("lektier.html", { code: OWNER, width, scheme }); await settled();
  check(`60 ${at}: only drills left, not late`, /Kun øvelser tilbage/.test(await text()) && !/for sent|stadig|Alt er lavet/.test(await text()) && await count() === "2 af 3", (await text()).slice(0, 200));
  await looksRight(`60 ${at}: width, contrast, targets`);
  await shot(`60-${v2 ? "open" : "shut"}-${width}-${scheme}`);
  await open("index.html", { code: OWNER, width, scheme }); await waitFor(`document.getElementById("lk")`, 2500);
  check(`60 ${at}: I dag says the same`, /kun øvelser tilbage/.test((await card()).text) && !/for sent/.test((await card()).text), (await card()).text);
}
for (const [what, l, say] of [["text sent a day late", ONTIME(-2), /1 dag for sent/], ["a task undone", ONTIME(-3, { ticks: {} }), /3 dage for sent/],
  ["all done, text sent a day late", { ...ONTIME(-2), drills: {} }, /1 dag for sent/], ["all done on its day", { ...ONTIME(-3), drills: {} }, /[Aa]lt er lavet/]]) {
  await reset({ lessons: [l] });
  await open("lektier.html", { code: OWNER }); await settled();
  check(`60 ${what}: Lektier says so`, say.test(await text()), (await text()).slice(0, 200));
  await open("index.html", { code: OWNER }); await waitFor(`document.getElementById("lk")`, 2500);
  check(`60 ${what}: I dag says the same`, say.test((await card()).text), (await card()).text);
}
noErrors("60 no console errors");
// I dag counts a shut set
await reset({ lessons: [SHUT()] });
await open("index.html", { code: OWNER });
await settled();
await waitFor(`document.getElementById("lk")`);
const lk = await q(`document.getElementById("lk")?.textContent || ""`);
check("58 I dag: a shut set is counted, and not named as next", /1 af 3 færdige/.test(lk) && !/øvelser fra din lærer/.test(lk), lk);
// AC-5: closed without a version 2
const closed = SHUT(); closed.marks.w = { ...MARKED, v2: { ...MARKED.v2, closedAt: "2027-01-03T10:00:00Z" } };
await reset({ lessons: [closed] });
await open("lektier.html#o=now/~w", { code: OWNER });
await settled();
check("58 AC-5 closed without a version 2: the set is open", /Han venter/.test(await askText()), await text());

// I dag counts the set
await reset({ lessons: [DL({ work: { ticks: { a: true }, texts: {} } })] });
await open("index.html", { code: OWNER });
await settled();
await waitFor(`document.getElementById("lk")`);
check("57 I dag: the set counts and is named as next", /1 af 2 færdige/.test(await q(`document.getElementById("lk")?.textContent || ""`)) && /4 øvelser fra din lærer/.test(await q(`document.getElementById("lk")?.textContent || ""`)), await q(`document.getElementById("lk")?.textContent || ""`));
await reset({ lessons: [] });

// ── PD3-65: a link to copy when something is sent (all texts invented) ──
{
const clip = ok => q(`Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: s => { window._copied = s; return ${ok ? "Promise.resolve()" : "Promise.reject(new Error('refused'))"}; } } })`);
const copied = () => q(`window._copied || ""`);
const there = () => q(`!!document.getElementById("copyLink")`);
const sentBoth = v2 => { const s = markedState(); if (!v2) s.lessons[0].marks = {}; else s.lessons[0].work.texts.c.v2 = { rev: 1, text: v1text + " Det var godt.", words: 28, updatedAt: stamp44, sentAt: stamp44 }; return s; };
for (const [what, v2, width, scheme] of [["version 1", false, 1280, "light"], ["version 2", true, 375, "dark"]]) {
  await reset(sentBoth(v2)); await open("lektier.html#o=now/c", { code: OWNER, width, scheme }); await settled();
  check(`65 AC-1 ${what} sent: the button is there`, await q(`document.querySelector("#copyLink .da")?.textContent`) === "Kopiér link til din lærer");
  const height = () => q(`document.getElementById("copyLink").getBoundingClientRect().height`), before = await height();
  await clip(true); await click("#copyLink");
  check(`65 ${what}: the tick sits beside the words, so nothing below moves`, await height() === before && await q(`(b => { const i = b.querySelector(".k-i").getBoundingClientRect(), t = b.querySelector(".bi").getBoundingClientRect(); return i.right <= t.left; })(document.getElementById("copyLink"))`), [before, await height()]);
  check(`65 AC-1 AC-3 ${what}: it copies the teacher page at this text, with only the ids`, await copied() === base + "lektier-laerer.html#t=now/c", await copied());
  check(`65 AC-5 ${what}: the button and a status say it is copied`, await q(`document.querySelector("#copyLink .da").textContent === "Linket er kopieret" && /Link copied/.test(document.querySelector("#copyLink ~ * , .lk-desk [role=status].sr-only") && [...document.querySelectorAll(".lk-desk .sr-only[role=status]")].map(n => n.textContent).join())`));
  await clip(false); await click("#copyLink");
  check(`65 AC-6 ${what}: refused, the link is shown and selected`, await q(`(f => !!f && f.value === "${base}lektier-laerer.html#t=now/c" && document.activeElement === f && f.selectionEnd - f.selectionStart === f.value.length)(document.getElementById("copyField"))`));
  await looksRight(`65 ${what} ${width} ${scheme} with the link shown`); await shot(`65-copy-${width}`);
}
await reset(markedState()); await open("lektier.html#o=now/c", { code: OWNER }); await settled();
check("65 marked and no version 2 yet: nothing to send", !await there());
await reset(sentBoth(false)); await open("lektier.html#o=now/c", {}); await settled();
check("65 AC-4 no code: the page asks for it", await state() === "nocode");
await q(`localStorage.setItem("pd3.sync.v1", JSON.stringify({ code: "${OWNER}" }))`); await reload();
check("65 AC-4 with the code set up it lands on the text", await waitFor(`document.querySelector(".lk-desk .lk-paper") && document.querySelector('a[data-task="c"][aria-current]')`));
noErrors("65 no console errors");
}

// ── PD3-51: new words, a tick when used, the list for Egne ord (all texts invented) ──
{
const clip = () => q(`Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: s => { window._copied = s; return Promise.resolve(); } } })`);
const lessonNow = (over = {}) => ({ lessons: [NOW({ work: { ticks: {}, texts: {}, ...over } })] });
const type = (css, v) => q(`(n => { n.value = ${JSON.stringify(v)}; n.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector("${css}"))`);
const chips = () => q(`[...document.querySelectorAll(".lk-words li")].map(li => li.querySelector("[lang]").textContent + (li.classList.contains("is-used") ? "+" : "-")).join(" ")`);
const headText = () => q(`document.querySelector("#ownHead")?.textContent || ""`);
const box = () => q(`document.querySelector("textarea.lk-ta").value`);

await reset(lessonNow());
await open("lektier.html#o=now/c", { code: OWNER }); await settled();
check("51 an empty list: a button to add words", await waitFor(`document.querySelector("#ownOpen")`) && /Tilføj nye ord/.test(await q(`document.querySelector("#ownOpen").textContent`)));
await type("textarea.lk-ta", "Jeg fik en tur");
await click("#ownOpen");
await type("#ownText", "en henvisning = a referral\nglæde sig til\nbil\n\nBil\ngul");
await click("#ownSave"); await waitFor(`document.querySelector(".lk-words li")`);
check("51 AC-1 the words are saved, blanks and doubles dropped", await chips() === "en henvisning- glæde sig til- bil- gul-", await chips());
check("51 AC-3 adding words leaves the text as it was", await box() === "Jeg fik en tur", await box());
await type("textarea.lk-ta", "Jeg har fået henvisningerne. Vi glæder os til turen. Bilen holder. Billetten ligger der, og bilisten venter.");
check("51 AC-2 endings tick, parts of other words do not", await chips() === "en henvisning+ glæde sig til+ bil+ gul-", await chips());
check("51 AC-6 the count is in words", /3 af 4 brugt/.test(await headText()), await headText());
await type("textarea.lk-ta", "Billetten til bilisten er guldgul, og henvisningsattesten mangler.");
check("51 AC-2 longer words that only start the same do not tick", await chips() === "en henvisning- glæde sig til- bil- gul-", await chips());
const table = [["henvisning", "henvisninger", true], ["henvisning", "Henvisningen.", true], ["en sygdom", "sygdommen", true], ["cykel", "cyklerne", true],
  ["at tale", "han talte", true], ["bo", "bogen", false], ["lys", "belyst", false], ["øl", "søløven", false], ["e-mail", "e-mailen", true],
  ["mail", "e-mail", false], ["en læge + hos", "lægens", true], ["", "noget", false], ["butik", "butikkerne", true], ["smuk", "smukke", true],
  ["se frem til", "jeg ser frem til", true], ["stå op", "han står op", true], ["bo hos", "vi bor hos dem", true], ["seddel", "sedler", true], ["himmel", "himlen", true], ["gammel", "gamle", true], ["sikker", "sikre", true]];
const got = await q(`${JSON.stringify(table)}.filter(([w, t, want]) => PD3Lektier.usedWord(w, t) !== want)`);
check("51 AC-2 the matching table", Array.isArray(got) && !got.length, got);
await open("lektier.html#o=now/c", { code: OWNER }); await settled();
check("51 AC-1 they are there on another device", await waitFor(`document.querySelectorAll(".lk-words li").length === 4`));
await click("#ownOpen");
check("51 AC-1 the list opens as lines", await q(`document.getElementById("ownText").value`) === "en henvisning = a referral\nglæde sig til\nbil\ngul\n");
await type("#ownText", "en henvisning = a note from the doctor\nbil\nskovtur");
await click("#ownSave"); await waitFor(`document.querySelectorAll(".lk-words li").length === 3`);
check("51 AC-1 changed and removed", await chips() === "en henvisning- bil- skovtur-", await chips());
await click("#ownOpen"); await type("#ownText", "x".repeat(81)); await click("#ownSave");
check("51 a too long word: said, not saved, kept in the box", /Højst 60/.test(await text()) && (await q(`document.getElementById("ownText").value.length`)) === 81, [await q(`document.querySelector(".lk-own")?.textContent`), await q(`document.getElementById("ownText")?.value.length`)]);
await q(`fetch("${api}", { method: "POST", body: JSON.stringify({ code: "${OWNER}", as: "elev", op: "words.save", lessonId: "now", rev: 2, words: [{ da: "sø" }] }) }).then(r => r.status)`);
await type("#ownText", "skov"); await click("#ownSave"); await sleep(300);
check("51 AC-1 a list changed elsewhere is not overwritten unasked", /anden enhed/.test(await text()) && await q(`document.getElementById("ownText").value`) === "skov");
await click("#ownSave"); await waitFor(`document.querySelectorAll(".lk-words li").length === 1`);
check("51 Save again keeps mine", await chips() === "skov-", await chips());
// typed while a save is running, and where the focus goes
await click("#ownOpen"); await type("#ownText", "bil\nbil.\nhus");
const shut = await q(`(() => { document.querySelector("#ownSave").click(); document.querySelector("textarea.lk-ta").focus(); return document.getElementById("ownText").readOnly; })()`);
check("51 the word box is closed to typing while it saves", shut === true);
await waitFor(`document.querySelectorAll(".lk-words li").length === 2`);
check("51 'bil' and 'bil.' are one word", await chips() === "bil- hus-", await chips());
check("51 the focus stays in the text when the save answers", await q(`document.activeElement.matches("textarea.lk-ta")`));
// AC-4: the copy list, one own word of Ord & Fraser and one new
await reset(lessonNow({ words: { rev: 1, items: [{ da: "en skovsnegl", en: "a slug" }, { da: "gul", en: "" }, { da: "en undersøgelse", en: "" }] } }));
await open("lektier.html#o=now/c", { code: OWNER }); await settled();
check("51 the Ord & Fraser data is not loaded with the page", await q(`!window.ORD && !document.querySelector('script[src^="ord/"]')`));
await click("#ownCopy");
check("51 AC-4 the list: new words as lines, the known ones apart and marked", await waitFor(`/Ord & Fraser/.test(document.getElementById("ownList")?.value || "")`) &&
  await q(`document.getElementById("ownList").value`) === "en skovsnegl = a slug\n\nAllerede i Ord & Fraser (skal ikke med):\ngul\nen undersøgelse", await q(`document.getElementById("ownList")?.value`));
await clip(); await click("#ownCopyNow");
check("51 AC-4 copy puts that list on the clipboard, and says so", (await q(`window._copied`)) === (await q(`document.getElementById("ownList").value`)) && /Listen er kopieret/.test(await text()));
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset(lessonNow({ words: { rev: 1, items: [{ da: "en henvisning", en: "a referral" }, { da: "gul", en: "" }, { da: "et meget langt sammensat ord uden ende", en: "" }] } }));
  await open("lektier.html#o=now/c", { code: OWNER, width, scheme }); await settled();
  await waitFor(`document.querySelector(".lk-words li")`); await type("textarea.lk-ta", "Jeg fik en henvisning.");
  await looksRight(`51 AC-6 ticks ${width} ${scheme}`); await q(`document.querySelector(".lk-own").scrollIntoView()`); await shot(`51-words-${width}-${scheme}`);
  await click("#ownOpen"); await looksRight(`51 AC-6 edit ${width} ${scheme}`); await shot(`51-edit-${width}-${scheme}`);
  await click("#ownCancel"); await click("#ownCopy"); await waitFor(`document.getElementById("ownList")`); await looksRight(`51 AC-6 copy ${width} ${scheme}`); await shot(`51-copy-${width}-${scheme}`);
}
// sent text: the list stays, ticked from the sent text
await reset(lessonNow({ words: { rev: 1, items: [{ da: "skov", en: "" }] }, texts: { c: { v1: { rev: 1, text: "Vi gik en tur i skoven.", words: 6, updatedAt: "2027-01-03T10:00:00Z", sentAt: "2027-01-03T10:00:00Z" }, v2: null } } }));
await open("lektier.html#o=now/c", { code: OWNER }); await settled();
check("51 a sent text: the list is under it, ticked", await waitFor(`document.querySelector(".lk-words li.is-used")`), await chips());
noErrors("51 no console errors");
// AC-7: a server that does not keep words yet
await reset(lessonNow());
await q(`1`);
const old = await send("Page.addScriptToEvaluateOnNewDocument", { source: `const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a); if (!String(a[1]?.body).includes('"get"')) return r; const d = await r.json(); delete d.words; return new Response(JSON.stringify(d), { status: r.status }); };` });
await open("lektier.html#o=now/c", { code: OWNER }); await settled(); await sleep(300);
check("51 AC-7 an older server: no word list", await q(`!!document.querySelector("textarea.lk-ta") && !document.querySelector(".lk-own")`));
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: old.result.identifier });
}

// ── PD3-61: Mine fejl, against a hand count of three made-up marked texts (a fourth is not sent back) ──
{
const fixture = JSON.parse(readFileSync(path.join(repo, "src/fixtures/lektier-stats.sample.json"), "utf8"));
const bars = () => q(`[...document.querySelectorAll('[data-stats="types"] li')].map(li => li.dataset.type + ":" + li.querySelector("b").textContent).join(" ")`);
const came = () => q(`[...document.querySelectorAll('[data-stats="recurring"] li')].map(li => li.querySelector(".st-q").textContent + "|" + li.querySelector(".st-count").textContent).join(" ")`);
const all = () => q(`document.querySelectorAll('[data-stats="all"] .st-marks li').length`);
await reset(fixture); await open("lektier.html", { code: OWNER }); await settled();
check("61 a row in the lesson opens Mine fejl", await waitFor(`document.getElementById("statsLink")`));
await click("#statsLink"); await waitFor(`document.querySelector(".st")`);
check("61 AC-3 the counts per type equal the hand count", await bars() === "6:3 8:2 5:1 7:1", await bars());
check("61 AC-4 marked in two texts comes back; twice in one text does not", await came() === "tilfreds for|2 tekster", await came());
check("61 AC-5 every mark with a type is listed once", await all() === 7, await all());
check("61 AC-6 only a mark with an answer shows one", await q(`[...document.querySelectorAll(".st-marks li")].filter(li => /Din lærer skriver/.test(li.textContent)).length`) === 1);
check("61 AC-7 caught in the self-check is its own line, not in the counts", /4\/1: 1/.test(await q(`document.querySelector('[data-stats="caught"]')?.textContent || ""`)), await q(`document.querySelector('[data-stats="caught"]')?.textContent`));
check("61 AC-5 the direction and its values, by hand: 4 marks in 24 words, then 1 in 22", /Færre fejl i dine seneste tekster/.test(await text()) && /16,7 → 4,5 pr\. 100 ord/.test(await text()), await q(`document.querySelector(".st").firstElementChild.textContent`));
check("61 AC-8 the numbers are in a table too", await q(`document.querySelectorAll(".st table tbody tr").length`) === 6);
check("61 the current row looks current", await q(`getComputedStyle(document.getElementById("statsLink")).boxShadow !== "none"`));
check("61 the row is marked as current", await q(`document.getElementById("statsLink").getAttribute("aria-current")`) === "true" && await q(`!document.querySelector("a[data-task][aria-current]")`));
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await open("lektier.html#stats", { code: OWNER, width, scheme }); await settled(); await waitFor(`document.querySelector(".st")`);
  await q(`document.querySelectorAll(".st details").forEach(d => d.open = true)`);
  await looksRight(`61 AC-10 ${width} ${scheme}`); await shot(`61-stats-${width}-${scheme}`);
}
await open("lektier.html#stats", { code: OWNER }); await settled();
await click('a[data-task="w"]');
check("61 a task click goes back to the task", await waitFor(`document.querySelector('.lk-desk[data-task="w"]') && !document.querySelector(".st")`));
await reset({ lessons: [fixture.lessons[0]] }); await open("lektier.html#stats", { code: OWNER }); await settled();
check("61 one text: no direction yet", /for tidligt/.test(await text()) && await q(`!document.querySelector('[data-stats="trend"]')`));
await reset({ lessons: [fixture.lessons[0]] }); await open("lektier.html#stats", { code: OWNER, width: 375 }); await settled();
check("61 on a phone a one-task lesson can be reached from Mine fejl", await q(`[...document.querySelectorAll(".lk-list a[data-task]")].some(a => a.offsetParent)`));
// ten texts: the columns show four, nothing overlaps, the table has all
{
  const one = fixture.lessons[0];
  const ten = Array.from({ length: 10 }, (_, n) => ({ ...JSON.parse(JSON.stringify(one)), id: "ten" + n }));
  ten.forEach((l, n) => { for (const x of Object.values(l.work.texts)) if (x.v1) x.v1.sentAt = `2026-10-${10 + n}T10:00:00.000Z`; });
  await reset({ lessons: ten }); await open("lektier.html#stats", { code: OWNER, width: 375 }); await settled(); await waitFor(`document.querySelector(".st")`);
  await q(`document.querySelectorAll(".st details").forEach(d => d.open = true)`);
  await looksRight("61 ten texts at 375");
  check("61 ten texts: four columns, no number or date wider than its place", await q(`[...document.querySelectorAll(".st-cols")].every(c => c.children.length === 4) && [...document.querySelectorAll(".st-col span")].every(s => s.getBoundingClientRect().width <= s.parentElement.getBoundingClientRect().width + 1) && [...document.querySelectorAll(".st-x span")].every(s => s.scrollWidth <= s.clientWidth + 1)`), await q(`[...document.querySelectorAll(".st-x span")].filter(s => s.scrollWidth > s.clientWidth + 1).slice(0, 4).map(s => s.textContent + " " + s.scrollWidth + ">" + s.clientWidth)`));
  check("61 ten texts: the table has all ten", await q(`document.querySelectorAll(".st table thead th").length`) === 11);
  await shot("61-stats-ten-375");
}
await reset({ lessons: fixture.lessons.map(l => ({ ...l, checks: {} })) }); await open("lektier.html#stats", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".st")`);
check("61 AC-9 no self-check numbers: that part is left out", await q(`!document.querySelector('[data-stats="caught"]') && !!document.querySelector('[data-stats="all"]')`));
await reset({ lessons: [fixture.lessons[3]] }); await open("lektier.html#stats", { code: OWNER }); await settled();
check("61 nothing marked yet", await waitFor(`document.querySelector('[data-stats="none"]')`));
noErrors("61 no console errors");
}

// ── PD3-49: Mine fejl as cards, on the same made-up texts ──
{
const fixture = JSON.parse(readFileSync(path.join(repo, "src/fixtures/lektier-stats.sample.json"), "utf8"));
const word = async w => { const r = await q(`[...document.querySelectorAll(".lk-wd")].find(b => b.textContent.replace(/[.,]|\\(.*\\)/g, "").trim() === ${JSON.stringify(w)}).click()`); if (String(r).startsWith("ERR")) check("49 the word " + w + " can be tapped", false, r); await sleep(300); };
const desk = () => q(`document.querySelector(".lk-cards")?.textContent || ""`);
const next = () => click("#cardNext");
const stored = async lid => (await fetch(api, { method: "POST", body: JSON.stringify({ code: OWNER, as: "elev", op: "get" }) }).then(r => r.json())).lessons.find(l => l.id === lid).work.cards || {};
await reset(fixture); await open("lektier.html#stats", { code: OWNER }); await settled();
check("49 AC-8 Mine fejl offers the cards", await waitFor(`document.getElementById("practise")`));
await click("#practise"); await waitFor(`document.querySelector(".lk-cards")`);
check("49 AC-1 a round of six cards", /Kort 1 af 6/.test(await desk()), (await desk()).slice(0, 80));
check("49 AC-2 nothing is shown before the try", !/comment|skriver/.test(await desk()) && await q(`!document.querySelector(".lk-wd.is-hit, #cardText")`));
await word("spiser");
check("49 AC-3 first miss: a hint with the type, and try again", /Ikke det ord/.test(await desk()) && /6 Præposition/.test(await desk()) && await q(`!document.querySelector(".lk-wd.is-hit") && !!document.querySelector(".lk-wd.is-miss .k-i")`));
await word("sammen");
check("49 AC-3 second miss: the right place and why", /Her er fejlen/.test(await desk()) && /“?på weekenden/.test(await desk()) && await q(`document.querySelectorAll(".lk-wd.is-hit").length`) === 2);
check("49 AC-2 no right form, no writing field", await q(`!document.getElementById("cardText")`) && !/Din lærer skriver/.test(await desk()));
await sleep(400);
let saved = await stored("s3");
check("49 AC-5 the miss is saved on the server, box 0", saved["w:0"]?.box === 0 && !saved["w:0"].hidden, saved);
await next();
check("49 next card", /Kort 2 af 6/.test(await desk()));
await word("Tilfreds"); await sleep(300);
check("49 a clean find", /Rigtigt\. Et klip/.test(await desk()) && (await stored("s2"))["w:0"]?.box === 1, await stored("s2"));
await next(); await click("#cardHide"); await sleep(400);
check("49 AC-4 a hidden card goes, with an undo", /Kortet er skjult/.test(await desk()) && Object.values(await stored("s2")).some(x => x.hidden), await stored("s2"));
await click("#cardUndo"); await sleep(400);
check("49 AC-4 undo brings it back", !Object.values(await stored("s2")).some(x => x.hidden) && /jeg/.test(await desk()));
await click("#cardHide"); await sleep(400);
await word("tilfreds"); await sleep(300);
check("49 AC-2 a known right form: a field to write in, the form not yet shown", await q(`!!document.getElementById("cardText")`) && !/Din lærer skriver/.test(await desk()));
await q(`(i => { i.value = "tilfreds med"; i.dispatchEvent(new Event("input", { bubbles: true })); })(document.getElementById("cardText"))`);
await click("#cardSee");
check("49 the teacher's form beside what was written", /Din lærer skriver:[^]*tilfreds med/.test(await desk()));
await next();
check("49 AC-1 two marks: one card that asks for both", /Der er 2 fejl/.test(await desk()));
await q(`[...document.querySelectorAll(".lk-wd")].filter(b => b.textContent === "hus")[0].click()`); await sleep(300);
check("49 one of two found", /Find 1 mere/.test(await desk()) && await q(`!document.getElementById("cardNext")`));
await q(`[...document.querySelectorAll(".lk-wd")].filter(b => b.textContent === "hus")[0].click()`); await sleep(300);
check("49 both found", /Rigtigt\. Et klip/.test(await desk()));
await next(); await word("interresant"); await next();
check("49 the round's end counts the clean ones", /4 af 5 uden fejl/.test(await desk()), (await desk()).slice(0, 100));
await open("lektier.html#cards", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".lk-cards")`);
check("49 AC-7 nothing due again today", /Ingen kort lige nu/.test(await desk()) && /Det næste kort kommer/.test(await desk()), await desk());
await open("lektier.html#stats", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".st-go")`);
await click(".st-go"); await waitFor(`document.querySelector(".lk-cards .lk-sent")`);
check("49 AC-8 'Øv denne' gives the cards with those words", /Kort 1 af 2/.test(await desk()), (await desk()).slice(0, 80));
await reset(fixture); await open("lektier.html#o=s1/w", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".lk-desk")`);
{
  const both = JSON.parse(JSON.stringify(fixture)); both.lessons[0].work.texts.w.v2 = { rev: 1, text: both.lessons[0].work.texts.w.v1.text, words: 24, sentAt: "2027-01-05T10:00:00Z" };
  await reset(both); await open("lektier.html#o=s1/w", { code: OWNER }); await settled();
  check("49 AC-8 the button under the two versions", await waitFor(`document.getElementById("practiseMissing")`));
  await click("#practiseMissing"); await waitFor(`document.querySelector(".lk-cards .lk-sent")`);
  check("49 AC-8 the places not fixed, from the two versions", /Kort 1 af 1/.test(await desk()) && /Der er 2 fejl/.test(await desk()));
}
// the teacher's form, typed while the save is still on its way: the field is not redrawn under the fingers
await reset(fixture); await open("lektier.html#cards=q%2Ftilfreds%20for", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".lk-sent")`);
await click("#cardHide"); await sleep(400); await click("#cardUndo"); await sleep(400);
await q(`window.__f = window.fetch; window.fetch = (u, o) => new Promise(r => setTimeout(r, 1500)).then(() => window.__f(u, o))`);
if (!/Tilfreds for turen/.test(await desk())) await next();
await word("Tilfreds");
check("49 AC-5 after hide and undo, a clean find counts", await waitFor(`/Rigtigt\. Et klip/.test(document.querySelector(".lk-cards").textContent)`));
await sleep(1900);
check("49 and is saved as box 1", (await stored("s2"))["w:0"]?.box === 1, await stored("s2"));
await reset(fixture); await open("lektier.html#cards=q%2Ftilfreds%20for", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".lk-sent")`);
for (let i = 0; i < 2 && !/Min nabo er tilfreds/.test(await desk()); i++) await click("#cardHide");
await q(`window.__f = window.fetch; window.fetch = (u, o) => new Promise(r => setTimeout(r, 900)).then(() => window.__f(u, o))`);
await word("tilfreds"); await waitFor(`document.getElementById("cardText")`);
await q(`(i => { i.focus(); i.value = "tilfreds"; i.setSelectionRange(8, 8); i.dispatchEvent(new Event("input", { bubbles: true })); })(document.getElementById("cardText"))`);
await q(`window.__input = document.getElementById("cardText")`); await sleep(2500);
check("49 the field survives the save's answer", await q(`window.__input === document.getElementById("cardText") && window.__input.selectionStart === 8`));
// no connection: the card waits on the device and goes when online
await reset(fixture); await open("lektier.html#cards", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".lk-sent")`);
await q(`window.__f = window.fetch; window.fetch = () => Promise.reject(new TypeError("offline"))`);
await word("spiser"); await word("sammen");
check("49 AC-5 offline: says the card is not saved yet", await waitFor(`/ikke gemt endnu/.test(document.querySelector(".lk-cards").textContent)`) && !(await stored("s3"))["w:0"]);
await q(`window.fetch = window.__f; dispatchEvent(new Event("online"))`); await sleep(900);
check("49 AC-5 back online: it is saved", (await stored("s3"))["w:0"]?.box === 0, await stored("s3"));
// an older server: no `cards` in its answer, nothing of this shows
const oldServer = (await send("Page.addScriptToEvaluateOnNewDocument", { source: `{ const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o), t = await r.text(); return new Response(t.replace('"cards":true,', ""), { status: r.status, headers: r.headers }); }; }` })).result.identifier;
await reset(fixture); await open("lektier.html#cards", { code: OWNER }); await settled(); await waitFor(`document.querySelector(".st")`);
check("49 AC-9 old server: Mine fejl without the card buttons", await q(`!document.querySelector("#practise, .st-go, .lk-cards")`));
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: oldServer });
for (const [width, scheme] of [[375, "light"], [375, "dark"], [1280, "light"], [1280, "dark"]]) {
  await reset(fixture); await open("lektier.html#cards", { code: OWNER, width, scheme }); await settled(); await waitFor(`document.querySelector(".lk-sent")`);
  await looksRight(`49 AC-6 ask ${width} ${scheme}`); await q(`document.querySelector(".lk-cards").scrollIntoView()`); await shot(`49-ask-${width}-${scheme}`);
  await word("spiser"); await looksRight(`49 AC-6 miss ${width} ${scheme}`);
  await word("sammen"); await looksRight(`49 AC-6 shown ${width} ${scheme}`); await q(`document.querySelector(".lk-cards").scrollIntoView()`); await shot(`49-shown-${width}-${scheme}`);
}
noErrors("49 no console errors");
}

console.log(failures ? `${failures} FAIL` : "all ok");
stop(); site.close();
process.exit(failures ? 1 : 0);
