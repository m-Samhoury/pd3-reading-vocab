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
let id = 0; const pending = {}; let errors = [], requests = [], dialogs = 0;
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") errors.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push("log: " + d.params.entry.text.slice(0, 300) + " " + (d.params.entry.url || ""));
  if (d.method === "Network.requestWillBeSent") requests.push(d.params.request.url);
  if (d.method === "Page.javascriptDialogOpening") { dialogs++; send("Page.handleJavaScriptDialog", { accept: true }); }   // "leave the page?" while something is unsaved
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
async function open({ code = null, url = MOCK, hash = "", stay = false } = {}) {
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
  // PD3-62: with no address the brief opens. The checks written before it go on to the item it names: the first
  // waiting text, else the first lesson in the list. `stay` keeps the brief.
  if (!hash && !stay && await ev(`!!document.querySelector('[data-view="brief"]')`)) {
    await ev(`(document.querySelector(".b-wait a") || document.querySelector('.lk-li[data-key]:not([data-key="brief"]):not([data-key*="="]) a'))?.click()`);
    await waitFor(`!document.querySelector('[data-view="brief"]')`);
  }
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
      .map(e => { const b = e.getBoundingClientRect(); return { what: e.matches(".t-what"), t: (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 30), w: Math.round(b.width), h: Math.round(b.height) }; })
      .filter(b => b.w > 0 && (b.h < 44 || b.w < 44) && !(b.what && b.h >= 36 && !matchMedia("(pointer: coarse)").matches));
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
await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ lessons: [] }) });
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
check("39 no sync code: it opens on Hent hertil (scan)", await ev(`(() => { const p = document.querySelector("#syncPanel-scan"); return !!p && !p.hidden && p.getClientRects().length > 0; })()`) === true);
noErrors("39 no code");
await each("39-nosync", async n => { await open({}); await layout(n); await shot(n); });

await open({ code: OTHER });
check("39 another code: its own homework, none yet", await state() === "empty", await text());
noErrors("39 other code");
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

// ── PD3-40: he sets homework ─────────────────────────────────────────────────────────────
const inDays = n => { const d = new Date(Date.now() + n * 864e5); const p = x => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const seed = async lessons => fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ lessons }) });
const server = async () => (await (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op: "get" }) })).json()).lessons;
const put = (sel, value) => ev(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); n.value = ${JSON.stringify(value)}; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const click = sel => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
const saved = () => waitFor(`/Saved\./.test(document.querySelector("#tMsg")?.textContent)`);
const edit = async () => { await click('[data-k="edit"]'); await waitFor(`document.querySelector("#tLines")`); };
const rows = () => ev(`[...document.querySelectorAll(".t-st .lk-task")].map(n => n.textContent)`);
const titles = () => ev(`[...document.querySelectorAll("#tPrev .lk-title")].map(n => n.textContent)`);
const kinds = () => ev(`[...document.querySelectorAll(".t-kinds select")].map(n => n.value)`);
const LINES = ["Læs tekst 1 om cykler", "Skriv en kort tekst om en rejse (100 ord)", "Prepare 5 questions", "Se en video om vejret"];

await seed([]); await view(1280, false); await open({ code: OWNER });
await click(`#app a[href="#new"]`);
await waitFor(`document.querySelector("#tLines")`);
await put("#tLines", LINES[0] + "\n\n  " + LINES[1] + "\n" + LINES[2] + "\n\n" + LINES[3] + "\n");
check("40 AC-1 four lines give four tasks, words unchanged", JSON.stringify(await titles()) === JSON.stringify(LINES), await titles());
check("40 AC-2 kinds", JSON.stringify(await kinds()) === '["read","write","prepare","watch"]', await kinds());
check("40 AC-2 the writing task has goal 100", /100 ord · tekstfelt/.test(await text()));
await click("#tForm button[type=submit]");
check("40 AC-6 no date: a clear message", /Choose the date/.test(await ev(`document.querySelector("#tDateErr").textContent`)) && (await server()).length === 0);
await put("#tDate", inDays(-3)); await click("#tForm button[type=submit]");
check("40 AC-6 a past date: a clear message", /in the past/.test(await ev(`document.querySelector("#tDateErr").textContent`)) && (await server()).length === 0);
await put("#tDate", inDays(5)); await put("#tTopic", "På stationen");
await click("#tForm button[type=submit]"); await saved();
let ls = await server();
check("40 saved: four tasks in order", ls.length === 1 && JSON.stringify(ls[0].tasks.map(t => t.text)) === JSON.stringify(LINES) && ls[0].tasks[1].goal === 100 && ls[0].tasks[2].goal === null, ls);
check("40 AC-3 the list shows the lesson, marked", await ev(`document.querySelector(".lk-li.is-cur")?.dataset.key`) === ls[0].id);

// the learner has a tick and a text; he edits a line, the order and the date
const [t1, t2, t3] = ls[0].tasks.map(t => t.id);
const lesson = { ...ls[0], work: { ticks: { [t1]: true }, texts: { [t2]: { v1: { rev: 1, text: "Jeg tog toget til en by ved havet og så en gammel havn der.", words: 14, updatedAt: "2026-01-05T10:00:00Z", sentAt: "2026-01-05T10:00:00Z" }, v2: null } } }, marks: {} };
const older = { id: "oldlesson", rev: 1, date: inDays(-7), topic: "Om vejret", docUrl: "", tasks: [{ id: "o1", kind: "other", text: "Tal om vejret", goal: null, removed: false }], work: { ticks: {}, texts: {} }, marks: {} };
await seed([lesson, older]); await open({ code: OWNER, hash: "#l=" + lesson.id });
check("64 AC-1 AC-7 a saved lesson opens as its status, with no form and no preview", await ev(`!document.querySelector("#tForm") && !document.querySelector("#tPrev") && !!document.querySelector('[data-view="status"]')`));
await edit();
check("40 AC-8 the list and the preview count the same", /2 of 4 done/.test(await ev(`document.querySelector(".lk-li.is-cur small").textContent`)) && await ev(`document.querySelector("#tCount").textContent`) === "2 af 4 færdige", await text());
await click(`a[href="#l=oldlesson"]`); await waitFor(`document.querySelector("#deskH").textContent === "Om vejret"`); await edit();
check("40 AC-3 another lesson changes the right side, the list stays and marks it", await ev(`document.querySelectorAll(".t-listcol .lk-li:not([data-key=drills]):not([data-key=brief])").length === 3 && document.querySelector(".lk-li.is-cur").dataset.key === "oldlesson"`));
check("64 it is the other lesson's form", await ev(`document.querySelector("#tLines").value`) === "Tal om vejret");
await click(`a[href="#l=${lesson.id}"]`); await waitFor(`document.querySelector('[data-k="edit"]')`); await edit();
await put("#tLines", [LINES[1].replace("100", "120"), LINES[0], LINES[2], LINES[3]].join("\n")); await put("#tDate", inDays(6));
await click("#tForm button[type=submit]");
await waitFor(`!document.querySelector("#tAsk").hidden`);
await click(`#tAsk input[value="same"]`); await click("#tAsk .btn"); await saved();
ls = (await server()).find(l => l.id === lesson.id);
check("40 AC-4 ids stay with their tasks", JSON.stringify(ls.tasks.map(t => t.id).slice(0, 3)) === JSON.stringify([t2, t1, t3]) && ls.tasks[0].goal === 120, ls.tasks);
check("40 AC-4 ticks and texts are kept", ls.work.ticks[t1] === true && !!ls.work.texts[t2].v1 && ls.date === inDays(6), ls.work);

check("64 AC-5 Save goes back to the status", await ev(`!document.querySelector("#tForm") && !!document.querySelector('[data-view="status"]')`));
await edit();
// removing a task with an answer asks first
await put("#tLines", [LINES[0], LINES[2], LINES[3]].join("\n"));
await click("#tForm button[type=submit]");
await waitFor(`!document.querySelector("#tAsk").hidden`);
check("40 AC-5 asks before removing a task with an answer", await ev(`!document.querySelector("#tAsk").hidden && /has an answer/.test(document.querySelector("#tAsk").textContent)`));
check("40 AC-5 nothing saved before the answer", (await server()).find(l => l.id === lesson.id).tasks.filter(t => !t.removed).length === 4);
await click("#tAsk button"); await saved();
ls = (await server()).find(l => l.id === lesson.id);
check("40 AC-5 removed and the answer is kept", ls.tasks.find(t => t.id === t2).removed === true && !!ls.work.texts[t2].v1, ls);

// cancel and a failed save
await edit(); await put("#tLines", "Noget helt andet"); await click("#tForm .btn.quiet");
check("64 AC-5 Cancel goes back to the status, focus on Edit homework", await ev(`!document.querySelector("#tForm") && document.activeElement.dataset.k === "edit"`));
await edit();
check("40 AC-7 Cancel changes nothing", await ev(`document.querySelector("#tLines").value`) === [LINES[0], LINES[2], LINES[3]].join("\n"));
await put("#tLines", LINES[0] + "\nRing til biblioteket");
errors = [];
await send("Network.setBlockedURLs", { urls: [MOCK + "*"] });
await click("#tForm button[type=submit]");
await waitFor(`/Not saved/.test(document.querySelector("#tMsg").textContent)`);
check("40 AC-7 a failed save keeps what he typed", await ev(`document.querySelector("#tLines").value`) === LINES[0] + "\nRing til biblioteket" && /Not saved/.test(await text()), await text());
await click(`a[href="#l=oldlesson"]`); await sleep(200); await click(`a[href="#l=${lesson.id}"]`); await sleep(200);
check("40 AC-7 and it is still there after a look at another lesson", await ev(`document.querySelector("#tLines").value`) === LINES[0] + "\nRing til biblioteket");
await send("Network.setBlockedURLs", { urls: [] });
noErrors("40", /ERR_BLOCKED_BY_CLIENT|Failed to load resource/);

// an edited line with work on it: he says whether it is the same task
const trip = { id: "trip", rev: 1, date: inDays(5), topic: "Ferien", docUrl: "", marks: {},
  tasks: [{ id: "w1", kind: "write", text: "Skriv 100 ord om din ferie", goal: 100, removed: false }, { id: "p1", kind: "read", text: "Læs side 4", goal: null, removed: false }],
  work: { ticks: { p1: true }, texts: { w1: { v1: { rev: 1, text: "Vi kørte til skoven og sov i telt.", words: 8, updatedAt: "2026-01-05T10:00:00Z", sentAt: "2026-01-05T10:00:00Z" }, v2: null } } } };
const tripOpen = async () => { await seed([trip]); await open({ code: OWNER, hash: "#l=trip" }); await edit(); };
const saveForm = () => click("#tForm button[type=submit]");
const asked = () => waitFor(`!document.querySelector("#tAsk").hidden`);
const tripNow = async () => (await server())[0];
await tripOpen(); await put("#tLines", "Skriv 100 ord om din familie\nLæs side 4"); await saveForm(); await asked();
check("40 an edited line with an answer asks", await ev(`document.querySelectorAll("#tAsk input[type=radio]").length`) === 2 && (await tripNow()).rev === 1);
await click("#tAsk .btn");
check("40 it saves only after a choice", await ev(`document.querySelector("#tAsk [role=alert]").hidden`) === false && (await tripNow()).rev === 1);
await click(`#tAsk input[value="new"]`); await click("#tAsk .btn"); await saved();
let t = (await tripNow()).tasks;
check("40 New task: a new id, the old one kept as removed", t.find(x => x.text === "Skriv 100 ord om din familie").id !== "w1" && t.find(x => x.id === "w1").removed === true, t);
await tripOpen(); await put("#tLines", "Skriv om din ferie\nLæs side 4"); await saveForm(); await asked();
await click(`#tAsk input[value="same"]`); await click("#tAsk .btn"); await saved();
t = (await tripNow()).tasks;
check("40 Same task: the id stays, and it is still a writing task without the goal", t[0].id === "w1" && t[0].kind === "write" && t[0].goal === null, t);
await tripOpen(); await put("#tLines", "Skriv 100 ord om din ferie\nLæs side 5\nLæs side 6"); await saveForm(); await asked();
check("40 a ticked line that changed asks too", /Læs side 4/.test(await ev(`document.querySelector("#tAsk").textContent`)) && (await tripNow()).rev === 1);

// a kind he chose survives cut and paste
await tripOpen(); await put("#tLines", "Skriv 100 ord om din ferie\nLæs side 4\nRing til biblioteket");
await ev(`(() => { const s = document.querySelectorAll(".t-kinds select")[2]; s.value = "prepare"; s.dispatchEvent(new Event("change")); })()`);
await put("#tLines", "Skriv 100 ord om din ferie\nLæs side 4"); await put("#tLines", "Ring til biblioteket\nSkriv 100 ord om din ferie\nLæs side 4");
check("40 a chosen kind survives a move", (await kinds())[0] === "prepare", await kinds());

// changed in another window
await tripOpen(); await put("#tTopic", "Min ferie");
await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op: "lesson.save", lesson: { ...trip, topic: "Fra et andet vindue", work: undefined, marks: undefined } }) });
await saveForm(); await waitFor(`/another window/.test(document.querySelector("#tMsg").textContent)`);
check("40 409: his text stays and nothing is replaced yet", await ev(`document.querySelector("#tTopic").value`) === "Min ferie" && (await tripNow()).topic === "Fra et andet vindue");
await click("#tForm .btn.quiet"); await edit();
check("40 409: Cancel shows the other change", await ev(`document.querySelector("#tTopic").value`) === "Fra et andet vindue");

// while a save is on its way nothing can be cancelled or typed, also after a look at another lesson
await seed([trip, older]); await open({ code: OWNER, hash: "#l=trip" }); await edit(); await put("#tTopic", "Ny titel");
await ev(`(() => { const call = PD3Lektier.call; PD3Lektier.call = async (op, a) => { await new Promise(r => setTimeout(r, 900)); return call(op, a); }; })()`);
await saveForm(); await sleep(100);
check("40 the form is locked while saving", await ev(`document.querySelector("#tForm").inert`) === true);
await click(`a[href="#l=oldlesson"]`); await sleep(100); await click(`a[href="#l=trip"]`); await sleep(100);
check("40 and still locked after a look elsewhere", await ev(`document.querySelector("#tForm").inert`) === true);
await click(`a[href="#l=oldlesson"]`);
check("40 it is saved, and he stays where he went", await (async () => { for (let i = 0; i < 40; i++) { if ((await server()).find(l => l.id === "trip").topic === "Ny titel") return true; await sleep(150); } return false; })() && await ev(`document.querySelector("#deskH").textContent`) === "Om vejret");

// a kind saved earlier survives a cut and paste
await seed([{ ...older, date: inDays(3), tasks: [{ id: "k1", kind: "write", text: "Prepare 5 questions", goal: null, removed: false }] }]); await open({ code: OWNER }); await edit();
await put("#tLines", ""); await put("#tLines", "Prepare 5 questions");
check("40 a saved kind survives cut and paste", (await kinds())[0] === "write", await kinds());

await seed([]); await open({ code: OWNER, hash: "#new" });
await put("#tLines", "- Skriv 100 ord om vejret\n• Læs side 2\n3) Se en video\nSkriv 0 ord her");
check("40 list marks are skipped, and a goal of 0 is none", JSON.stringify(await kinds()) === '["write","read","watch","words"]' && !/0 ord · tekstfelt$/.test(await ev(`document.querySelectorAll("#tPrev .lk-task")[3].querySelector(".lk-tags").textContent`)), await kinds());

await seed([lesson, older]);
await each("40-homework", async n => { await open({ code: OWNER, hash: "#l=" + lesson.id }); await edit(); await layout(n); await shot(n); });

// ── PD3-64: a lesson's status (all texts invented) ──
{
const at = d => `${inDays(d)}T10:00:00Z`;
const task = (id, kind, text, goal = null) => ({ id, kind, text, goal, removed: false });
const v1 = (words, sentAt) => ({ rev: 1, text: "Jeg tog toget til havet.", words, updatedAt: at(-1), ...(sentAt ? { sentAt } : {}) });
const marked = (more = {}) => ({ rev: 1, openedAt: at(-1), sentBackAt: at(-1), overall: "", items: [], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null }, ...more });
const st = (id, days, tasks, work, marks = {}) => ({ id, rev: 1, date: inDays(days), topic: "Rejser", docUrl: "", tasks, marks, work: { ticks: {}, texts: {}, ...work } });
const five = st("five", 4, [task("a", "read", "Læs tekst 1 om rejser"), task("b", "write", "Skriv 100 ord om en tur", 100), task("c", "watch", "Se en video om tog"),
  task("d", "write", "Skriv 80 ord om havet", 80), task("e", "write", "Skriv 90 ord om byen", 90)],
  { ticks: { c: true }, texts: { b: { v1: v1(34), v2: null }, d: { v1: v1(80, at(-1)), v2: null }, e: { v1: v1(90, at(-2)), v2: { ...v1(92, at(-1)), text: "Jeg tog toget til havnen." } } } },
  { e: marked() });
const older5 = st("late", -3, [task("f", "read", "Læs side 2"), task("g", "write", "Skriv 50 ord om mad", 50), task("h", "write", "Skriv 60 ord om vejr", 60)],
  { texts: { g: { v1: v1(50, at(-2)), v2: null } } }, { g: marked() });
const closed = { openedAt: at(-1), decisions: {}, comment: "", closedAt: at(-1) };
const shut = st("shut", -5, [task("i", "write", "Skriv 40 ord om sne", 40), task("j", "write", "Skriv 45 ord om regn", 45)],
  { texts: { i: { v1: v1(40, at(-6)), v2: null }, j: { v1: v1(45, at(-6)), v2: { ...v1(46, at(-2)), text: "Jeg tog toget til byen." } } } }, { i: marked({ v2: closed }), j: marked({ v2: closed }) });
const gq = n => Array.from({ length: n }, (_, k) => ({ id: "q" + k, form: "gap", type: 1, q: "Jeg ___ hjem.", a: "går" }));
const dset = n => ({ rev: 1, givenAt: at(-1), items: gq(n) });
const full = { ...five, work: five.work, drills: { lesson: dset(3), d: dset(2) } };
await view(1280, false); await seed([five, older5]); await open({ code: OWNER, hash: "#l=five" });
const r = await rows();
check("64 AC-2 not done", /Læs tekst 1.*Not done/.test(r[0]) && !/late/.test(r[0]), r[0]);
check("64 AC-2 a draft he has not sent is not shown to the teacher", /Nothing sent yet/.test(r[1]) && !/34/.test(r[1]), r[1]);
check("64 AC-2 done", /Se en video.*Done/.test(r[2]), r[2]);
check("64 AC-2 sent, with the time", /Sent \w{3} \d+\/\d+, \d\d:\d\d/.test(r[3]), r[3]);
check("64 AC-2 version 2 sent", /Version 2 sent \w{3}/.test(r[4]), r[4]);
check("64 AC-3 buttons to the sent texts only", await ev(`[...document.querySelectorAll(".t-st a.btn")].map(n => n.textContent + " " + n.getAttribute("href")).join()`) === "Mark text #t=five/d,Check version 2 #t=five/e");
check("64 AC-4 no drills: it says so", /Drills.*None given/.test(await ev(`document.querySelector(".t-d-block").textContent`)));
check("64 AC-8 five tasks fit 1280 x 800 without scrolling", await ev(`document.documentElement.scrollHeight <= 800`), await ev(`document.documentElement.scrollHeight`));
await seed([full]); await open({ code: OWNER, hash: "#l=five" });
check("64 AC-8 with a picked set and a set from the marks too", await ev(`document.querySelectorAll(".t-d-block").length === 2 && document.documentElement.scrollHeight <= 800`), await ev(`[document.querySelectorAll(".t-d-block").length, document.documentElement.scrollHeight]`));
await seed([five, older5, shut]); await view(320, false); await open({ code: OWNER, hash: "#l=shut" });
check("64 closed states do not scroll sideways at 320", await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && /closed.*closed/.test(document.querySelector(".t-st").textContent)`), await rows());
await view(1280, false); await seed([five, older5]); await open({ code: OWNER, hash: "#l=five" });
check("64 Give drills on the next lesson", await ev(`!!document.querySelector('[data-view="status"] a.btn[href="#drills"]')`));
await click('.t-st a.btn[href="#t=five/d"]'); await waitFor(`document.querySelector("#tSend")`);
check("64 AC-3 the button opens the text for marking", await ev(`location.hash === "#t=five/d" && !!document.querySelector(".t-marktext")`));
await click('a[href="#l=late"]'); await waitFor(`document.querySelector(".t-st")`);
const l = await rows();
check("64 AC-2 a late task says how many days", /Not done3 days late/.test(l[0]) && /1 day late/.test(l[1]), l);
check("64 AC-2 marked", /Marked, sent back \w{3}/.test(l[1]) && await ev(`document.querySelector(".t-st a.btn").textContent`) === "Open text", l[1]);
check("64 no Give drills on a past lesson", !await ev(`!!document.querySelector('[data-view="status"] a[href="#drills"]')`));
await click('a[href="#new"]'); await sleep(200);
check("64 AC-6 New lesson opens the form at once", await ev(`!!document.querySelector("#tForm")`));
// PD3-65: the link for the student, after Send back and after a close
const clip = ok => ev(`Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: s => { window._copied = s; return ${ok ? "Promise.resolve()" : "Promise.reject(new Error('refused'))"}; } } })`);
const studentLink = `${ORIGIN}/lektier.html#o=late/g`;
await seed([five, older5, shut]); await open({ code: OWNER, hash: "#t=five/d" });
check("65 not sent back yet: no button", !await ev(`!!document.querySelector("#copyLink")`));
await open({ code: OWNER, hash: "#t=shut/j" }); check("65 AC-2 after a close too", await ev(`!!document.querySelector("#copyLink")`));
await open({ code: OWNER, hash: "#t=late/g" });
check("65 AC-2 after Send back the button is there", await ev(`document.querySelector("#copyLink")?.textContent`) === "Copy link for your student");
await clip(true); await click("#copyLink"); await sleep(150);
check("65 AC-2 AC-3 it copies the student's page at the task, with only the ids", await ev(`window._copied`) === studentLink, await ev(`window._copied`));
check("65 AC-5 the button and a status say it is copied", await ev(`document.querySelector("#copyLink").textContent === "Link copied" && document.querySelector("#copyLink ~ [role=status]").textContent === "Link copied"`));
await clip(false); await click("#copyLink"); await sleep(150);
check("65 AC-6 refused: the link is shown and selected", await ev(`(f => !!f && f.value === ${JSON.stringify(studentLink)} && document.activeElement === f && f.selectionEnd - f.selectionStart === f.value.length)(document.querySelector("#copyField"))`));
await view(375, true); await layout("65-link-375-dark"); await shot("65-link-375-dark"); await view(1280, false);
await seed([five, older5]); await open({ code: null, hash: "#t=five/d" });
check("65 AC-4 no code: the page asks for it", await state() === "nosync");
await ev(`localStorage.setItem("pd3.sync.v1", JSON.stringify({ code: "${OWNER}" }))`); await send("Page.reload"); await sleep(300);
check("65 AC-4 with the code set up it lands on the text", await waitFor(`document.querySelector("#tSend") && location.hash === "#t=five/d"`));
noErrors("65");
await seed([five, older5]); await open({ code: OWNER, hash: "#l=late" });

// an open form: closed when nothing was changed, kept when something was, and fresh after a look at another tab
await click('a[href="#l=five"]'); await waitFor(`document.querySelector('[data-k="edit"]')`); await edit();
await click('a[href="#l=late"]'); await sleep(200); await click('a[href="#l=five"]'); await sleep(200);
check("64 a form with nothing changed closes when he leaves", await ev(`!document.querySelector("#tForm")`));
await edit(); await put("#tTopic", "Ny titel"); await click('a[href="#l=late"]'); await sleep(200); await click('a[href="#l=five"]'); await sleep(200);
check("64 a changed form is still there", await ev(`document.querySelector("#tTopic")?.value`) === "Ny titel");
await click("#tForm .btn.quiet"); await edit();
await seed([{ ...five, rev: 2, topic: "Fra serveren" }, older5]); await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
check("64 back on the tab, an untouched form stays open with the new data", await waitFor(`document.querySelector("#tTopic")?.value === "Fra serveren"`));
await click("#tForm .btn.quiet");
await seed([{ ...five, rev: 3, work: { ticks: { a: true, c: true }, texts: {} }, marks: {} }, older5]); await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
check("64 back on the tab, the status shows what has happened", await waitFor(`/Done/.test(document.querySelector(".t-st .lk-task")?.textContent)`));
await seed([five, older5]);
await each("64-status", async n => { await open({ code: OWNER, hash: "#l=five" }); await layout(n); await shot(n); });
await seed([full, older5, shut]);
await each("64-drills", async n => { await open({ code: OWNER, hash: "#l=five" }); await layout(n); await shot(n); });
await each("64-closed", async n => { await open({ code: OWNER, hash: "#l=shut" }); await layout(n); await shot(n); });
await view(1280, false);
}
await seed([lesson, older]); await view(375, false); await open({ code: OWNER, hash: "#l=" + lesson.id });
check("40 375 px: the list shows only the open lesson", await ev(`[...document.querySelectorAll(".t-listcol .lk-li")].filter(n => n.offsetParent).length`) === 1);
await click(".lk-all");
check("40 375 px: the button shows the list", await ev(`[...document.querySelectorAll(".t-listcol .lk-li:not([data-key=drills]):not([data-key=brief])")].filter(n => n.offsetParent).length`) === 3);
await view(1280, false);
await each("40-new", async n => { await seed([]); await open({ code: OWNER, hash: "#new" }); await layout(n); await shot(n); });

// ── PD3-44: the sent text on his screen ──────────────────────────────────────────────────
const SENT = "Kære ven\n\nI går tog jeg toget til en lille by ved havet.\nDer var en gammel havn, og jeg spiste en is mens det regnede lidt.";
const mk = (id, date, work) => ({ id, rev: 1, date, topic: "Rejsen " + id, docUrl: "", tasks: [{ id: id + "w", kind: "write", text: "Skriv 100 ord om en rejse", goal: 100, removed: false }, { id: id + "r", kind: "read", text: "Læs tekst 2", goal: null, removed: false }], work, marks: {} });
const textAt = (text, sentAt) => ({ rev: 2, text, words: text.split(/\s+/).filter(Boolean).length, updatedAt: sentAt || "2026-01-05T10:00:00Z", sentAt });
const at = n => new Date(Date.now() + n * 864e5).toISOString();
const sentL = mk("s", inDays(-3), { ticks: {}, texts: { sw: { v1: textAt(SENT, at(-1)), v2: null } } });
const draftL = mk("d", inDays(4), { ticks: {}, texts: { dw: { v1: textAt("Hemmelig kladde om en cykeltur", null), v2: null } } });

await seed([sentL, draftL]); await view(1280, false); await open({ code: OWNER });
check("44 the waiting text opens by itself", await ev(`document.querySelector(".lk-li.is-cur")?.dataset.key`) === "t=s/sw");
check("44 AC-1 exactly the sent text, line breaks included", await ev(`document.querySelector("#tText").textContent`) === SENT && await ev(`getComputedStyle(document.querySelector("#tText")).whiteSpace`) === "pre-wrap");
check("44 AC-1 with date and word count", /27 of 100 words/.test(await text()) && /Sent (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+\/\d+, \d\d:\d\d/.test(await text()), await text());
check("44 the task is above the text", await ev(`document.querySelector(".lk-task-line").textContent`) === "Skriv 100 ord om en rejse");
check("44 AC-2 a draft is nowhere on his screen", !/Hemmelig|cykeltur/.test(await ev(`document.body.textContent`)));
check("44 AC-6 one text waiting, and the counts", await ev(`document.querySelector(".lk-mini .k-tag").textContent`) === "1" && /1 of 2 done/.test(await ev(`document.querySelector('[data-key="s"]').textContent`)) && /0 of 2 done/.test(await ev(`document.querySelector('[data-key="d"]').textContent`)));
check("44 AC-7 late: the list and the text", /3 days late/.test(await ev(`document.querySelector('[data-key="s"]').textContent`)) && /2 days late/.test(await ev(`document.querySelector('[data-key="t=s/sw"]').textContent`)) && /2 days late/.test(await ev(`document.querySelector("#deskH").parentElement.textContent`)), await text());
check("44 opening it is saved on the server", await waitFor(`true`) && await (async () => { for (let i = 0; i < 40; i++) { if ((await server()).find(l => l.id === "s").marks.sw?.openedAt) return true; await sleep(100); } return false; })());
noErrors("44");

const edited = mk("s", inDays(1), { ticks: {}, texts: { sw: { v1: { ...textAt(SENT, at(0)), takes: 1, history: [{ text: "Den gamle udgave af teksten.", words: 5, sentAt: at(-1), takenBackAt: at(0) }] }, v2: null } } });
await seed([edited]); await open({ code: OWNER, hash: "#t=s/sw" });
await waitFor(`!!document.querySelector(".t-hist")`, 5000);
check("70 he sees the version your student took back", /Earlier versions \(1\)/.test(await ev(`document.querySelector(".t-hist").textContent`)) && await ev(`document.querySelector(".t-histtext").textContent`) === "Den gamle udgave af teksten.");
await ev(`document.querySelector(".t-hist").open = true; document.querySelector(".t-hist").scrollIntoView()`); await sleep(200);
await shot("70-history");
noErrors("70");

const onTime = mk("o", inDays(2), { ticks: { or: true }, texts: { ow: { v1: textAt(SENT, at(0)), v2: null } } });
await seed([onTime]); await open({ code: OWNER });
check("44 AC-7 a text sent in time is never shown as late", !/days? late/.test(await text()), await text());
await seed([draftL]); await open({ code: OWNER });
check("44 nothing sent: nothing waiting", !/Waiting for you/.test(await text()));

// he keeps the tab open while the learner sends
await seed([draftL, sentL]); await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
check("44 back on the tab, a new text shows", await waitFor(`document.querySelector('[data-key="t=s/sw"]')`));

// a task he removed: its unread text is not shown, and nothing is asked about it again and again
const removed = { ...sentL, tasks: [{ ...sentL.tasks[0], removed: true }, sentL.tasks[1]] };
await seed([removed]); await open({ code: OWNER }); await sleep(1500);
check("44 a removed task: no text waiting, no flood of requests", !/Waiting for you/.test(await text()) && toLektier().length <= 3, toLektier().length);

// opened only when shown
await seed([sentL]);
await send("Page.navigate", { url: "about:blank" });
const hid = (await send("Page.addScriptToEvaluateOnNewDocument", { source: `Object.defineProperty(Document.prototype, "visibilityState", { get: () => window.__seen ? "visible" : "hidden", configurable: true });` })).result.identifier;
await open({ code: OWNER }); await sleep(500);
check("44 a hidden tab does not open the text", !(await server())[0].marks.sw?.openedAt);
await ev(`window.__seen = true; document.dispatchEvent(new Event("visibilitychange"))`); await sleep(700);
check("44 it is opened when the tab is shown", !!(await server())[0].marks.sw?.openedAt);
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: hid });

// typed homework is not touched when new work arrives
await seed([draftL]); await open({ code: OWNER }); await edit(); await put("#tTopic", "Min egen titel");
await seed([draftL, sentL]); await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
check("44 a new text is listed and what he typed stays", await waitFor(`document.querySelector('[data-key="t=s/sw"]')`) && await ev(`document.querySelector("#tTopic").value`) === "Min egen titel");

await each("44-text", async n => { await seed([sentL, draftL]); await open({ code: OWNER }); await layout(n); await shot(n); });

// ── PD3-46: he marks the text ────────────────────────────────────────────────────────────
const point = (word, nth = 0) => ev(`(() => { const t = document.querySelector("#tText").firstChild; let i = -1; for (let k = 0; k <= ${nth}; k++) i = t.data.indexOf(${JSON.stringify(word)}, i + 1); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + ${word.length}); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, l: b.left + 1, r: b.right - 1 }; })()`);
const mouse = (type, x, y, modifiers = 0) => send("Input.dispatchMouseEvent", { type, x, y, modifiers, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
const tapWord = async (word, shift) => { await ev(`document.querySelector("#tText").scrollIntoView({ block: "start" })`); const p = await point(word); await mouse("mousePressed", p.x, p.y, shift ? 8 : 0); await mouse("mouseReleased", p.x, p.y, shift ? 8 : 0); await sleep(150); };
const dragWords = async (a, b) => { await ev(`document.querySelector("#tText").scrollIntoView({ block: "start" })`); const from = await point(a), to = await point(b); await mouse("mousePressed", from.l + 4, from.y); await sleep(60); await mouse("mouseMoved", (from.l + to.r) / 2, to.y); await mouse("mouseMoved", to.r - 4, to.y); await sleep(60); await mouse("mouseReleased", to.r - 4, to.y); await sleep(400); };
const key = async (k, vk, modifiers = 0, t) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: vk, modifiers, ...(t ? { text: t } : {}) }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: vk, modifiers }); };
const type = async n => { await click(`.t-types button:nth-child(${n})`); await sleep(100); };
const marksOn = async () => (await server()).find(l => l.id === "s").marks.sw || { items: [] };
const settled = async () => { await sleep(1300); return marksOn(); };
const quotes = async () => (await settled()).items.map(i => i.quote + ":" + i.type).sort();
const msg = () => ev(`document.querySelector("#tMsg")?.textContent`);
const asLearner = async () => (await (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "elev", op: "get" }) })).json()).lessons.find(l => l.id === "s").marks;

await seed([sentL]); await view(1280, false); await open({ code: OWNER });
await tapWord("tog");
check("46 AC-2 his nine types in order, with the Danish names", await ev(`[...document.querySelectorAll(".t-type")].map(b => b.querySelector(".t-n").textContent + " " + b.querySelector("small").textContent).join(",")`) === "1 Refleksivt pronomen,2 Verbets tid,3 Bestemt/ubestemt,4 Idiomatisk,5 Omvendt ordstilling,6 Præposition,7 Stavning,8 Køn (en / et),9 Ental/flertal");
await type(2);
check("46 AC-1 a word and a type: two actions, saved", JSON.stringify(await quotes()) === '["tog:2"]' && /Saved\./.test(await msg()), [await quotes(), await msg()]);
await dragWords("lille", "by");
check("46 a drag takes whole words", /“lille by”/.test(await ev(`document.querySelector(".t-sel").textContent`)), await ev(`document.querySelector(".t-sel").textContent`));
await type(5);
await tapWord("gammel"); await tapWord("havn", true); await type(3);
check("46 AC-6 marks side by side, Shift-click takes more words", JSON.stringify(await quotes()) === JSON.stringify(["gammel havn:3", "lille by:5", "tog:2"]), await quotes());
check("46 each mark has its number in the text", await ev(`[...document.querySelectorAll(".t-badges .t-n")].map(n => n.textContent).sort().join()`) === "2,3,5");
await tapWord("lille");
check("46 AC-6 a marked word opens its mark, no second mark", await ev(`document.querySelector(".t-mark.is-on .t-what")?.textContent.includes("lille by") && !!document.querySelector("#tPal #tType") && !document.querySelector("#tPal .t-type")`) && (await quotes()).length === 3);
await ev(`document.querySelector("#tText").focus()`);
for (let i = 0; i < 40; i++) await key("ArrowLeft", 37);
await key("ArrowRight", 39); await key(" ", 32, 0, " "); await key("7", 55, 0, "7");
check("46 AC-10 keyboard: arrows, Space, a digit", (await quotes()).includes("ven:7"), await quotes());
await tapWord("ven"); await click(`#tPal [data-k="del"]`);
check("46 AC-3 a mark is deleted", (await quotes()).length === 3 && await ev(`!!document.querySelector("#tUndo")`), await quotes());
await click("#tUndo");
check("46 AC-3 and brought back", (await quotes()).includes("ven:7"), await quotes());
check("46 AC-5 the text is not changed", await ev(`document.querySelector("#tText").textContent`) === SENT && (await server())[0].work.texts.sw.v1.text === SENT);
check("46 AC-4 the learner sees no mark yet", Object.keys(await asLearner()).length === 0, await asLearner());

await tapWord("tog");
check("66 AC-3 an open mark has an answer field and no switch of its own; the one switch is New marks are", await ev(`!!document.querySelector("#tPal #tAnswer") && !document.querySelector("#tPal .t-pick") && document.querySelectorAll(".t-mode .t-pick").length === 1`));
const togMode = async () => (await settled()).items.find(i => i.quote === "tog");
await put("#tAnswer", "tager");
check("66 AC-3 text in the field: With answer", (await togMode()).mode === "answer", await togMode());
await put("#tAnswer", "");
check("66 AC-3 none: Only type", (await togMode()).mode === "type" && (await togMode()).answer === "", await togMode());
await put("#tAnswer", "tager"); await put("#tComment", "se på tiden"); await put("#tOverall", "Flot tekst");
dialogs = 0;
await open({ code: OWNER });
check("46 leaving with something not yet saved asks first", dialogs === 1, dialogs);
await ev(`[...document.querySelectorAll(".t-mark .t-what")].find(n => n.textContent.includes("tog")).click()`);
await put("#tAnswer", "tager"); await put("#tComment", "se på tiden"); await put("#tOverall", "Flot tekst");
await settled(); await open({ code: OWNER });
check("46 AC-9 marks, answer and comment are there after coming back", await ev(`document.querySelectorAll(".t-mark").length`) === 4 && await ev(`document.querySelector("#tOverall").value`) === "Flot tekst" && (await marksOn()).items.find(i => i.quote === "tog").answer === "tager");
await put("#tOverall", "Flot tekst!"); await click(`[data-key="d"] a`); await click(`[data-key="t=s/sw"] a`);
check("46 AC-9 also after a look at another lesson, at once", await ev(`document.querySelector("#tOverall").value`) === "Flot tekst!" && (await settled()).overall === "Flot tekst!");
await click("#tSend"); await waitFor(`document.querySelector('[data-k="sendwithout"]')`); await click(`[data-k="sendwithout"]`);
check("46 sent back", await waitFor(`/Sent back\. Your student sees it now/.test(document.querySelector("#tMsg")?.textContent)`) && !!(await marksOn()).sentBackAt, await msg());
check("46 it moves from waiting to Sent back", await ev(`document.querySelector('[data-key="t=s/sw"]')?.textContent.includes("Sent back") && !/Waiting for you/.test(document.querySelector(".t-listcol").textContent)`));
check("46 AC-4 the learner sees the marks now", (await asLearner()).sw.items.length === 4);
await click(`.t-mark .t-what`); await put("#tComment", "rettet bagefter");
check("46 AC-3 a correction after sending reaches the learner", (await settled()) && (await asLearner()).sw.items.some(i => i.comment === "rettet bagefter"));
await tapWord("tog"); await put("#tAnswer", "");
await sleep(1300);
check("66 after sending, an emptied answer makes it Only type for the learner too", (await asLearner()).sw.items.find(i => i.quote === "tog").mode === "type" && (await asLearner()).sw.items.find(i => i.quote === "tog").answer === "", await msg());
noErrors("46");

await seed([sentL]); await open({ code: OWNER });
await click("#tSend"); await sleep(300);
check("46 AC-7 nothing marked and no comment: not sent", /add a mark or an overall comment/.test(await msg()) && !(await marksOn()).sentBackAt, await msg());
const ten = ["Kære", "ven", "går", "tog", "toget", "lille", "havet", "gammel", "havn", "regnede"].map((w, i) => ({ id: "m" + i, start: SENT.indexOf(w), end: SENT.indexOf(w) + w.length, quote: w, type: (i % 9) + 1, mode: i % 2 ? "answer" : "type", answer: i % 2 ? "svar" : "", comment: "" }));
const tenL = { ...sentL, marks: { sw: { rev: 1, openedAt: at(0), sentBackAt: null, overall: "", items: ten, v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } };
await seed([tenL]); await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await open({ code: OWNER });
await click(".t-mark .t-what"); await ev(`document.querySelector("#tText").scrollIntoView({ block: "start" })`); await sleep(200);
const low = await ev(`[document.querySelector("#tSend").getBoundingClientRect().bottom, document.querySelector("#tOverall").getBoundingClientRect().bottom, innerHeight]`);
check("46 AC-8 ten marks: the comment and Send back are in view", low[0] <= low[2] && low[1] <= low[2], low);

// another window sends back while this one is open
await view(1280, false); await seed([sentL]); await open({ code: OWNER });
const other = async (op, more) => (await (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op, lessonId: "s", taskId: "sw", ...more }) })).json());
await tapWord("tog"); await type(2); await settled();
await other("marks.save", { rev: (await marksOn()).rev, items: [], overall: "fra et andet vindue" });
await other("marks.sendback", { rev: (await marksOn()).rev });
await put("#tOverall", "min egen"); await sleep(1300);
check("46 a clash is said as it is", /choose Keep mine or Show the other/.test(await msg()) && !!await ev(`document.querySelector("#tMine")`), await msg());
await click("#tMine"); await settled();
check("46 after Keep mine he is told the learner sees it", /Your student sees it/.test(await msg()) && !await ev(`document.querySelector("#tSend")`) && (await asLearner()).sw.overall === "min egen", await msg());

await seed([sentL]); await open({ code: OWNER });
await tapWord("tog"); await type(2); await tapWord("tog"); await click(`#tPal [data-k="del"]`); await ev(`document.querySelector("#tUndo").focus()`); await click("#tUndo");
check("46 focus stays on the restored mark after Undo", await ev(`document.activeElement.classList.contains("t-what")`), await ev(`document.activeElement.tagName`));
await put("#tOverall", "skriver stadig"); await ev(`document.querySelector("#tOverall").focus()`);
await seed([sentL, draftL]); await ev(`document.dispatchEvent(new Event("visibilitychange"))`); await sleep(700);
check("46 new work arriving does not disturb what he is typing", await ev(`document.activeElement.id + "|" + document.querySelector("#tOverall").value`) === "tOverall|skriver stadig" && await ev(`!!document.querySelector('[data-key="d"]')`));

const LONG = Array.from({ length: 24 }, (_, i) => "Vi cyklede langs vandet og så en stor båd nummer " + i + ".").join(" ");
const longL = mk("s", inDays(-3), { ticks: {}, texts: { sw: { v1: textAt(LONG, at(-1)), v2: null } } });
await seed([longL]); await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await open({ code: OWNER });
await ev(`document.querySelector("#tText").focus()`); await key(" ", 32, 0, " "); for (let i = 0; i < 30; i++) await key("ArrowDown", 40, 8); await key("4", 52, 0, "4");
check("46 a selection too long for one mark is refused, and said", /Too long for one mark/.test(await msg()) && (await marksOn()).items.length === 0, await msg());

await view(375, false); await send("Emulation.setTouchEmulationEnabled", { enabled: true });
await seed([sentL]); await open({ code: OWNER });
const finger = async word => { await ev(`document.querySelector("#tText").scrollIntoView({ block: "start" })`); const p = await point(word); await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] }); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(300); };
check("46 AC-2 each type keeps its Danish name as its title on a phone too", await finger("gammel") === undefined && await ev(`[...document.querySelectorAll(".t-type")].every(n => n.title === n.querySelector("small").textContent)`));
await finger("havn"); await type(3);
check("46 AC-10 touch: the first word, then the last", JSON.stringify(await quotes()) === '["gammel havn:3"]', await quotes());
await send("Emulation.setTouchEmulationEnabled", { enabled: false });
await view(1280, false);
await each("46-marking", async n => { await seed([tenL]); await open({ code: OWNER }); await click(".t-mark .t-what"); await layout(n); await shot(n); });

// ── PD3-52: version 2 ───────────────────────────────────────────────────────────────
const V1 = "Jeg føler jeg meget træt i dag. Vi gik til læge og så ventede vi længe.";
const V2 = "Jeg føler mig meget træt i dag. Vi gik til lægen og så ventede vi længe.";
const mark = (id, word, type, answer) => ({ id, start: V1.indexOf(word), end: V1.indexOf(word) + word.length, quote: word, type, mode: answer ? "answer" : "type", answer, comment: "" });
const two = (items, v2 = V2) => { const l = mk("v", inDays(-3), { ticks: {}, texts: { vw: { v1: textAt(V1, at(-3)), v2: v2 && textAt(v2, at(-1)) } } });
  l.marks = { vw: { rev: 3, openedAt: at(-2), sentBackAt: at(-2), overall: "Fint", items, v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } }; return l; };
const ITEMS = [mark("a", "jeg meget", 1, "mig meget."), mark("b", "læge", 3, ""), mark("c", "ventede", 2, ""), mark("e", "længe", 7, "laenge")];
await seed([two(ITEMS)]); await view(1280, false); await open({ code: OWNER });
const txt = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(n => n.textContent.trim()).join("|")`);
const has = async (sel, re) => re.test(await txt(sel));
check("52 version 2 is waiting for him", await has(".t-listcol", /Waiting for you1.*version 2.*Came back/), await txt(".t-listcol"));
check("52 both texts, and only the marked places are lit", await ev(`[...document.querySelectorAll(".t-cmp .t-marktext")].map(b => [...b.querySelectorAll(".t-hit")].length).join()`) === "4,4");
check("52 AC-3 only the answer match starts as Fixed, and the open ones come first", await ev(`[...document.querySelectorAll(".t-dec li")].map(l => l.dataset.mark + (l.querySelector('[aria-pressed="true"]') ? "+" : "-")).join()`) === "b-,c-,e-,a+");
const count = () => ev(`[document.querySelector(".lk-dh .today").textContent, document.querySelector(".t-desk-h").textContent, document.querySelector("#tNeed").textContent].map(t => t.match(/[0-9]+/)?.[0]).join()`);
check("52 AC-4 the same count at the top, over the list and by the button", await count() === "3,3,3", await count());
await click('[data-k="bfixed"]'); await click('[data-k="efixed"]');
await click("#tClose"); await sleep(300);
check("52 AC-4 with one open mark it does not send", await has("#tMsg", /Not sent: decide the open mark/) && await has(".lk-dh .today", /^1 for/), await txt("#tMsg"));
await click("#tLater"); await sleep(500); await put("#tComment", "Godt gået"); await sleep(1500);
await open({ code: OWNER });
check("52 decisions and comment are kept, and it still waits", await has('[data-mark="b"] [aria-pressed="true"]', /^Fixed$/) && await ev(`document.querySelector("#tComment").value`) === "Godt gået" && await has(".t-listcol", /version 2/));
await click('[data-k="cnotyet"]');
check("52 not yet shows in the text too", await ev(`document.querySelectorAll(".t-hit.still").length`) === 1 && await ev(`!!document.querySelector('.t-hit.still [aria-label$=", not yet"]')`));
await click("#tClose"); await sleep(1200);
check("52 closed: in Sent back with Closed, nothing waiting", await has(".t-listcol", /Sent back.*Closed/) && !await has(".t-listcol", /Waiting for you/), await txt(".t-listcol"));
check("52 AC-1 version 1 and its marks are unchanged", await ev(`document.querySelector("#tText").textContent`) === V1 && await ev(`document.querySelectorAll(".t-mark").length`) === 4 && !await ev(`document.querySelector("#tNoV2")`));
check("52 a closed task does not say a change is shown", !/A change you make now/.test(await ev(`document.querySelector(".t-side").textContent`)));
await seed([two([mark("a", "jeg meget", 1, "")], null)]); await open({ code: OWNER, hash: "#t=v/vw" });
await click("#tNoV2"); await click(".t-close .quiet");
check("52 AC-7 closing asks, and can be left", await ev(`document.activeElement.id`) === "tNoV2");
await click("#tNoV2"); await click("#tNoV2Yes"); await sleep(1200);
check("52 AC-7 closed without a version 2", await has(".t-listcol", /Closed/) && await has("#tMsg", /Closed/) && !await ev(`document.querySelector("#tNoV2")`), await txt("#tMsg"));
for (const items of [[mark("a", "jeg meget", 1, "")], []]) {
  await seed([two(items, null)]); await open({ code: OWNER, hash: "#t=v/vw" });
  await seed([two(items)]); await click("#tNoV2"); await click("#tNoV2Yes"); await sleep(1500);
  check(`52 version 2 arrived meanwhile (${items.length} marks): not closed, and said`, await has("#tMsg", /version 2 has just come/) && await has(".t-listcol", /version 2/) && !!await ev(`document.querySelector("#tClose")`), await txt("#tMsg"));
}
// two changed words side by side each keep their own place
await seed([two([mark("a", "læge", 3, "lægen"), mark("b", "og", 4, "men")], V1.replace("læge og", "lægen men"))]); await open({ code: OWNER });
check("52 neighbouring fixes both start as Fixed", await ev(`document.querySelectorAll('.t-dec [data-k$="fixed"][aria-pressed="true"].fixed').length`) === 2, await txt(".t-dec"));
// an answer typed before "Only type" was chosen is not used
await seed([two([{ ...mark("a", "jeg meget", 1, "mig meget"), mode: "type" }])]); await open({ code: OWNER });
check("52 Only type starts open, whatever was typed", !await ev(`document.querySelector('.t-dec [aria-pressed="true"]')`) && !/Your answer|Set for you/.test(await txt(".t-dec")), await txt(".t-dec"));
await click('[data-k="afixed"]');
check("52 all decided: how many are fixed", await has(".lk-dh .today", /^1 of 1 fixed$/), await txt(".lk-dh .today"));
// PD3-53: a new version 2 comes while he decides: nothing is saved on it unseen, and what he entered stays
const V2B = "Jeg føler jeg meget træt i dag. Vi gik til lægen og så ventede vi længe.";
const seen = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; })()`);
const renewed = () => { const l = two(ITEMS, V2B); l.work.texts.vw.v2.sentAt = new Date().toISOString(); return l; };
await seed([two(ITEMS)]); await open({ code: OWNER });
await click('[data-k="bfixed"]'); await click('[data-k="cnotyet"]'); await put("#tComment", "Flot arbejde");
await seed([renewed()]); await sleep(1800);
check("53 the save is refused and said plainly", await has("#tNew", /A new version 2 has come\. Your choices and comment are kept/) && await seen("#tNew"), await txt("#tNew"));
check("53 the new text is shown, with his choices and comment", /føler jeg meget/.test(await txt(".t-cmp")) && await has('[data-mark="b"] [aria-pressed="true"]', /^Fixed$/) && await has('[data-mark="c"] [aria-pressed="true"]', /^Not yet$/) && await ev(`document.querySelector("#tComment").value`) === "Flot arbejde");
let held = (await server())[0].marks.vw;
check("53 nothing is saved on the new text before he acts", held.v2.comment === "" && !Object.keys(held.v2.decisions).length && !held.v2.closedAt, held);
await click('[data-k="efixed"]'); await click('[data-k="afixed"]'); await click("#tClose"); await sleep(1500);
held = (await server())[0].marks.vw;
check("53 after he has looked, it sends and closes", !!held.v2.closedAt && held.v2.comment === "Flot arbejde" && held.v2.decisions.c === "notyet", held.v2);
await seed([two(ITEMS)]); await open({ code: OWNER });
for (const k of ["bfixed", "cfixed", "efixed"]) await click(`[data-k="${k}"]`);
await seed([renewed()]); await click("#tClose"); await sleep(1500);
held = (await server())[0].marks.vw;
check("53 Send pressed on an old version 2: not closed, choices kept", !held.v2.closedAt && !Object.keys(held.v2.decisions).length && await has("#tNew", /A new version 2 has come/) && await seen("#tNew") && await has('[data-mark="e"] [aria-pressed="true"]', /^Fixed$/), [held.v2, await txt("#tNew")]);
// nothing entered, every mark set for him: a press of Send on an old version 2 still says why nothing happened
await seed([two([mark("a", "jeg meget", 1, "mig meget.")])]); await open({ code: OWNER });
await seed([(() => { const l = renewed(); l.marks.vw.items = [mark("a", "jeg meget", 1, "mig meget.")]; return l; })()]); await click("#tClose"); await sleep(1500);
check("53 Send with nothing entered: said, not closed", await has("#tNew", /A new version 2 has come\. Nothing was sent/) && await seen("#tNew") && !(await server())[0].marks.vw.v2.closedAt, await txt("#tNew"));
// leaving the tab does not save on a text he has not looked at
await seed([two(ITEMS)]); await open({ code: OWNER });
await click('[data-k="bfixed"]'); await seed([renewed()]); await sleep(1800);
await ev(`(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); })()`); await sleep(800);
check("53 hiding the tab saves nothing on the new text", !Object.keys((await server())[0].marks.vw.v2.decisions).length, (await server())[0].marks.vw.v2);
await ev(`delete document.visibilityState`);
// version 2 taken back while he decides
await seed([two(ITEMS)]); await open({ code: OWNER });
await click('[data-k="bfixed"]'); await seed([two(ITEMS, null)]); await sleep(1800);
check("53 taken back: said, nothing saved", await has("#tMsg", /took version 2 back/) && await seen("#tMsg") && !Object.keys((await server())[0].marks.vw.v2.decisions).length, await txt("#tMsg"));
noErrors("53 a new version 2 meanwhile", /409|Failed to load resource/);
await view(375, false); await seed([two(ITEMS)]); await open({ code: OWNER });
check("52 the tick stays beside its word, and small", await ev(`[...document.querySelectorAll(".t-hit .k-i")].every(i => i.getBoundingClientRect().width <= 14 && Math.abs(i.getBoundingClientRect().top - i.previousElementSibling.getBoundingClientRect().top) < 14)`));
await view(1280, false);
await each("52-v2", async n => { await seed([two(ITEMS)]); await open({ code: OWNER }); await layout(n); await shot(n); });

// ── PD3-43: the self-check line (AC-11): how often, how many, how many changed; never which or where ──
const CHECKED = "Jeg har en hund og en kat. De ligger på en stol og sover hele dagen, mens jeg går på arbejde og tænker på dem.";
const asElev = async (op, more) => (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "elev", op, lessonId: "sc", taskId: "c", version: 1, ...more }) })).json();
const sentText = async ({ allowed = true, checks = 0, change = false } = {}) => {
  await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ check: { allowed }, lessons: [{ id: "sc", date: inDays(3), topic: "Dyr", tasks: [{ id: "c", kind: "write", text: "Skriv om et dyr", goal: null, removed: false }] }] }) });
  await asElev("draft", { text: CHECKED, rev: 0 });
  for (let i = 0; i < checks; i++) await asElev("check.run", { rev: 1 });
  if (change) await asElev("draft", { text: CHECKED.replace("en hund", "et hund"), rev: 1 });
  await asElev("send", { rev: change ? 2 : 1 });
  await open({ code: OWNER, hash: "#t=sc/c" });
  await waitFor(`document.querySelector(".lk-task-line")`);
};
const line = () => ev(`document.querySelector(".lk-selfcheck")?.textContent || ""`);
await view(1280, false);
await sentText({ allowed: false });
check("43 no Tjek selv for this code: no line", await line() === "", await line());
await sentText();
check("43 not used: says so", await line() === "Self-check (5 a day): not used for this text.", await line());
await sentText({ checks: 1 });
check("43 AC-11 used once, nothing changed", await line() === "Self-check (5 a day): used once. It counted 6 places; none were changed before sending.", await line());
await sentText({ checks: 2, change: true });
check("43 AC-11 used twice, one changed", await line() === "Self-check (5 a day): used twice. It counted 6 places; 1 was changed before sending.", await line());
check("43 AC-8 no Tjek selv button on his page, and no counts per type", await ev(`!document.querySelector("#selfCheck, .lk-chip")`) === true && !/Præposition 3/.test(await line()));
noErrors("43 self-check line");
await each("43-line", async n => { await sentText({ checks: 1 }); await layout(n); await shot(n); });

// ── PD3-59: a comment on a sentence ────────────────────────────────────────────────────
// what a selection really looks like: the colours of ::selection, as contrast
const selectionContrast = sel => ev(`(() => { const s = getComputedStyle(document.querySelector(${JSON.stringify(sel)}), "::selection");
  const lum = c => { const [r, g, b] = c.match(/[\\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const parts = s.backgroundColor.match(/[\\d.]+/g).map(Number); if (parts.length > 3 && parts[3] < 1) return 0;
  const a = lum(s.color), b = lum(s.backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); })()`);
const SENTENCE = "I går tog jeg toget til en lille by ved havet.";
const inWords = () => marksOn().then(m => m.items.map(i => [i.quote, i.type, !!i.note, i.comment]));
await seed([sentL]); await view(1280, true); await open({ code: OWNER });
check("59 dark: selected text stays readable", await selectionContrast("#tText") >= 4.5 && await selectionContrast("#tOverall") >= 4.5, await selectionContrast("#tText"));
await view(1280, false);
check("59 light: selected text stays readable", await selectionContrast("#tText") >= 4.5, await selectionContrast("#tText"));
await tapWord("toget"); await click('[data-k="whole"]'); await sleep(150);
check("59 AC-1 Whole sentence takes the sentence", (await ev(`document.querySelector(".t-sel strong").textContent`)).startsWith("“I går tog jeg toget") && await ev(`!document.querySelector('[data-k="whole"]')`));
await click('[data-k="comment"]'); await sleep(150);
check("59 AC-1 a comment opens without a type, ready to write", await ev(`document.activeElement.id + "|" + document.querySelector("#tType").value`) === "tComment|");
await put("#tComment", "Pas på rækkefølgen her."); await settled();
check("59 AC-1 it is saved with its full stop and no type", JSON.stringify(await inWords()) === JSON.stringify([[SENTENCE, null, true, "Pas på rækkefølgen her."]]), await inWords());
await tapWord("tog"); await type(2); await settled();
check("59 AC-2 a word inside the sentence is marked too", JSON.stringify(await quotes()) === JSON.stringify([SENTENCE + ":null", "tog:2"].sort()), await quotes());
check("59 AC-2 both have their sign in the text", await ev(`!!document.querySelector(".t-badges .t-cb") && !!document.querySelector(".t-badges .t-n")`));
await click(".t-badges .t-cb"); await sleep(150);
check("59 AC-2 the bubble opens the comment", await ev(`!!document.querySelector("#tPal textarea#tComment") && !!document.querySelector(".t-mark.is-on")`));
await tapWord("tog");
check("59 AC-2 the marked word opens its mark", await ev(`document.querySelector(".t-mark.is-on .t-what").textContent`) .then(t => /Verb tense/.test(t) && !/Comment/.test(t)));
await tapWord("havet");
check("59 AC-2 a free word inside offers the comment", await ev(`document.querySelector('[data-k="comment"]').textContent`) === "Open the comment");
await click('[data-k="comment"]'); await sleep(150);
check("59 AC-2 and opens it, without a second one", await ev(`!!document.querySelector("#tPal textarea#tComment")`) && (await marksOn()).items.length === 2);
await tapWord("gammel"); await tapWord("havn", true);
await click('[data-k="comment"]'); await sleep(150);
await click("#tSend"); await sleep(300);
check("59 AC-5 an empty comment is not sent", /the comment on “gammel havn” is empty/.test(await msg()) && !(await marksOn()).sentBackAt, await msg());
await put("#tComment", "Godt udtryk");
await ev(`(() => { const s = document.querySelector("#tType"); s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`); await settled();
check("59 AC-1 a type may be given", (await marksOn()).items.some(i => i.note && i.type === 3 && i.quote === "gammel havn"));
await click('#tPal [data-k="del"]'); await click("#tUndo"); await settled();
check("59 a comment can be deleted and brought back", (await marksOn()).items.length === 3);
await click("#tSend"); await waitFor(`document.querySelector('[data-k="sendwithout"]')`); await click(`[data-k="sendwithout"]`); await sleep(1500);   // PD3-58: typed marks open the drills step first
check("59 sent back, and the learner has the comments", !!(await marksOn()).sentBackAt && (await asLearner()).sw.items.filter(i => i.note).length === 2);
noErrors("59");

// the bubble must not take the taps meant for the words at the start of the sentence
const lead = "Vi bor i en lille by. I går gik jeg en tur.";
const leadL = mk("s", inDays(-3), { ticks: {}, texts: { sw: { v1: textAt(lead, at(-1)), v2: null } } });
const leadNote = { id: "n", start: 22, end: lead.length, quote: lead.slice(22), type: null, mode: "type", answer: "", comment: "Fint.", note: true };
for (const width of [375, 1280]) for (const marked of [true, false]) {
  const w = (id, word, at0) => ({ id, start: at0, end: at0 + word.length, quote: word, type: 5, mode: "type", answer: "", comment: "" });
  await seed([{ ...leadL, marks: { sw: { rev: 1, openedAt: at(0), sentBackAt: null, overall: "", items: [leadNote, ...(marked ? [w("a", "by", 18), w("b", "I", 22)] : [])], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } }]);
  await view(width, false); await open({ code: OWNER });
  const got = [];
  for (const word of ["I", "by"]) { await tapWord(word); got.push(await ev(`document.querySelector(".t-mark.is-on .t-what")?.textContent || document.querySelector(".t-sel strong")?.textContent || ""`)); }
  check(`59 a tap on the first word and the word before reaches the word (${width}, ${marked ? "marked" : "free"})`, got.every(t => !/^Comment/.test(t)) && /I/.test(got[0]) && /by/.test(got[1]), got);
  await click(".t-badges .t-cb"); await sleep(150);
  check(`59 and the bubble still opens the comment (${width}, ${marked ? "marked" : "free"})`, await ev(`!!document.querySelector("#tPal textarea#tComment")`));
}
await view(1280, false);
const dates = "Den 3. maj tog jeg f.eks. toget til byen. Så gik jeg hjem.";
await seed([mk("s", inDays(-3), { ticks: {}, texts: { sw: { v1: textAt(dates, at(-1)), v2: null } } })]); await open({ code: OWNER });
await tapWord("maj"); await click('[data-k="whole"]'); await sleep(150);
check("59 a date and an abbreviation do not end the sentence", await ev(`document.querySelector(".t-sel strong").textContent`) === "“Den 3. maj tog jeg f.eks. toget til byen”", await ev(`document.querySelector(".t-sel strong").textContent`));
// a heavy rewrite makes mapped places overlap: every word once, every mark kept
const o1 = "med og vi et du jeg du. jeg.", o2 = "med ny3 plus3 et jeg du. plus0 jeg.";
const om = (id, quote, extra) => ({ id, start: o1.indexOf(quote), end: o1.indexOf(quote) + quote.length, quote, type: 1, mode: "type", answer: "", comment: "", ...extra });
const ol = mk("v", inDays(-3), { ticks: {}, texts: { vw: { v1: textAt(o1, at(-3)), v2: textAt(o2, at(-1)) } } });
ol.marks = { vw: { rev: 3, openedAt: at(-2), sentBackAt: at(-2), overall: "", items: [om("a", "med og"), om("b", "vi"), om("c", "et du"), om("n", "et du jeg du.", { type: null, note: true, comment: "x" })], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } };
await seed([ol]); await open({ code: OWNER });
const second = await ev(`(() => { const b = document.querySelectorAll(".t-cmp .t-marktext")[1].cloneNode(true); b.querySelectorAll(".t-n, .t-cb, .k-i").forEach(n => n.remove()); return b.textContent; })()`);
check("59 version 2 shows every word once", second === o2, second);

const note = (id, quote, comment, text = V1) => ({ id, start: text.indexOf(quote), end: text.indexOf(quote) + quote.length, quote, type: null, mode: "type", answer: "", comment, note: true });
const withNote = [note("n", "Vi gik til læge og så ventede vi længe.", "Hele sætningen er lidt tung."), mark("b", "læge", 3, "")];
await seed([two(withNote)]); await open({ code: OWNER });
check("59 AC-3 version 2 view: the comment around the marked word, in both texts", await ev(`[...document.querySelectorAll(".t-cmp .t-marktext")].map(b => !!b.querySelector(".t-note .t-hit") && !!b.querySelector(".t-note .t-cb")).join()`) === "true,true");
check("59 AC-3 his words are there", /Hele sætningen er lidt tung/.test(await ev(`document.querySelector(".t-dec").textContent`)));
check("59 AC-5 only the typed mark needs a decision", await count() === "1,1,1", await count());
await click('[data-k="bfixed"]'); await click("#tClose"); await sleep(1500);
check("59 AC-5 closed with the comment undecided", !!(await server())[0].marks.vw.v2.closedAt);
const shown = { ...sentL, marks: { sw: { rev: 1, openedAt: at(0), sentBackAt: null, overall: "", items: [
  { ...note("n", SENTENCE, "Pas på rækkefølgen her.", SENT) }, { id: "w", start: SENT.indexOf("tog"), end: SENT.indexOf("tog") + 3, quote: "tog", type: 2, mode: "type", answer: "", comment: "" },
  { ...note("o", "Der var en gammel havn", "Godt.", SENT) }], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } };
await each("59-marking", async n => { await seed([shown]); await open({ code: OWNER }); await click(".t-badges .t-cb"); await sleep(200); await layout(n); await shot(n); });
await each("59-v2", async n => { await seed([two(withNote)]); await open({ code: OWNER }); await layout(n); await shot(n); });

// ── PD3-66: a Good mark, praise on words or a sentence ─────────────────────────────────
const goods = () => marksOn().then(m => m.items.map(i => [i.quote, i.type, !!i.note, !!i.good, i.comment]));
const pressG = async () => { await ev(`document.querySelector("#tText").focus()`); await key("g", 71, 0, "g"); await sleep(150); };
await seed([sentL]); await view(1280, false); await open({ code: OWNER });
check("66 AC-6 no Good button before words are selected", await ev(`!document.querySelector('[data-k="good"]')`));
await tapWord("havn");
check("66 AC-6 and the nine types as before", await ev(`document.querySelectorAll(".t-type").length === 9`));
check("66 AC-6 with words selected: Good, with a star and the word, beside the types", await ev(`(() => { const b = document.querySelector('.t-do [data-k="good"]'); return !!b && b.textContent === "Good" && !!b.querySelector('[data-i="good"]'); })()`));
await pressG(); await settled();
check("66 AC-6 G marks the word Good, saved with no type", JSON.stringify(await goods()) === JSON.stringify([["havn", null, true, true, ""]]), await goods());
check("66 AC-6 a star in the text and the word in the list", await ev(`!!document.querySelector('.t-badges .t-cb.good [data-i="good"]') && document.querySelector(".t-mark .t-what").textContent`) .then(t => t === "Good: havn"));
await click(".t-mark .t-what");
check("66 AC-6 no type and no answer to give", await ev(`!!document.querySelector("#tComment") && !document.querySelector("#tType") && !document.querySelector("#tAnswer")`));
await key("Escape", 27); await tapWord("toget"); await click('[data-k="whole"]'); await sleep(150); await click('[data-k="good"]'); await sleep(150); await settled();
check("66 AC-6 the button marks a whole sentence", (await goods()).some(i => i[0] === SENTENCE && i[3]), await goods());
await tapWord("tog"); await type(2); await settled();
check("66 AC-7 a mistake inside the praised sentence keeps its type", (await goods()).some(i => i[0] === "tog" && i[1] === 2 && !i[3]), await goods());
await tapWord("havet"); await pressG(); await settled();
check("66 no second mark on praised words", (await goods()).length === 3 && await ev(`document.querySelector(".t-mark.is-on .t-what strong").textContent`) === "Good: ", await goods());
await tapWord("regnede"); await click('[data-k="comment"]'); await sleep(150); await put("#tComment", "Fint."); await tapWord("mens"); await tapWord("regnede", true); await pressG(); await settled();
check("66 a commented word can be praised too, each with its own row", (await goods()).filter(i => i[3]).length === 3 && (await goods()).some(i => i[4] === "Fint."), await goods());
check("66 and their two bubbles do not cover each other", await ev(`(() => { const r = [...document.querySelectorAll(".t-badges .t-cb")].map(b => b.getBoundingClientRect()); return r.every((a, i) => r.every((b, j) => i === j || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)); })()`));
await each("66-marking", async n => { await open({ code: OWNER }); await layout(n); await shot(n); });
await view(1280, false); await open({ code: OWNER }); await click("#tSend"); await waitFor(`document.querySelector('[data-k="sendwithout"]')`);
check("66 AC-7 praise makes no drill", await ev(`!document.querySelector('.t-d-q[data-q*="good"]') && document.querySelectorAll(".t-d-group").length === 1`), await ev(`[...document.querySelectorAll(".t-d-group")].map(g => g.dataset.type).join()`));
await click('[data-k="sendwithout"]'); await sleep(1500);
check("66 AC-6 sent back: praise needs no words", !!(await marksOn()).sentBackAt && (await asLearner()).sw.items.filter(i => i.good).length === 3, await msg());

// praise and a mistake on the same words, in both orders
const spots = () => marksOn().then(m => m.items.map(i => `${i.quote}:${i.good ? "good" : i.type}`).sort().join("|"));
await seed([sentL]); await open({ code: OWNER });
await tapWord("gammel"); await pressG(); await tapWord("var"); await tapWord("havn", true); await type(4); await settled();
check("66 Good first: a mistake may hold it", await spots() === "gammel:good|var en gammel havn:4", await spots());
await tapWord("toget"); await type(2); await tapWord("jeg"); await tapWord("til", true); await pressG(); await settled();
check("66 a mistake first: Good may hold it", (await spots()).includes("jeg toget til:good") && (await spots()).includes("toget:2"), await spots());
await tapWord("lille"); await tapWord("havet", true); await type(6); await dragWords("by", "ved"); await pressG(); await settled();
check("66 a mistake first: Good may lie inside it, by a drag over some of its words", (await spots()).includes("by ved:good") && (await spots()).includes("lille by ved havet:6"), await spots());
await seed([sentL]); await open({ code: OWNER });
await tapWord("gammel"); await type(2); await settled(); await tapWord("gammel"); await key("g", 71, 0, "g"); await settled();
check("66 G with a mistake open makes the same word Good", await spots() === "gammel:2|gammel:good", await spots());
await tapWord("lille"); await tapWord("havet", true); await type(6); await key("Escape", 27); await tapWord("by", true); await pressG(); await settled();
check("66 Shift picks one word inside a longer mistake, for Good", (await spots()).split("|").includes("by:good"), await spots());
await tapWord("regnede"); await type(2); await tapWord("regnede"); await click('[data-k="goodtoo"]'); await settled();
check("66 and the button Good too does the same", (await spots()).includes("regnede:good"), await spots());
await click("#tSend"); await waitFor(`document.querySelector('[data-k="sendwithout"]')`); await click('[data-k="sendwithout"]'); await sleep(1500);
check("66 sent back with both, in both orders", (await asLearner()).sw.items.length === 6);

const praise = { ...note("g", "Vi gik til læge og så ventede vi længe.", ""), good: true };
await seed([two([praise, mark("b", "læge", 3, "")])]); await open({ code: OWNER });
check("66 version 2 view: the praise in both texts, and nothing to decide on it", await ev(`[...document.querySelectorAll(".t-cmp .t-marktext")].map(b => !!b.querySelector(".t-note.good .t-cb.good")).join()`) === "true,true" && await count() === "1,1,1", await count());
check("66 and it is listed as Good", await ev(`document.querySelector('.t-dec li[data-mark="g"]').textContent`).then(t => t.startsWith("Good“Vi gik")));
await click('[data-k="bfixed"]'); await click("#tClose"); await sleep(1500);
check("66 AC-7 closed with only the mistake decided", !!(await server())[0].marks.vw.v2.closedAt);

// ── PD3-54: web addresses in task text are links ──
const URL1 = "https://example.org/opgave/" + "meget-lang-".repeat(10) + "slut";
const hrefs = () => ev(`[...document.querySelectorAll("#app a.lk-url")].map(a => a.getAttribute("href") + " " + a.rel).join()`);
await view(375, false); await seed([]); await open({ code: OWNER, hash: "#new" });
await put("#tLines", `Læs ${URL1}. javascript:alert(1)`);
check("54 AC-1 AC-2 his preview: the address is a link", await hrefs() === URL1 + " noopener noreferrer" && await ev(`document.documentElement.scrollWidth <= innerWidth`) === true, await hrefs());
await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ lessons: [{ id: "sc", date: inDays(3), topic: "Dyr", tasks: [{ id: "c", kind: "write", text: `Skriv om ${URL1}`, goal: null, removed: false }] }] }) });
await asElev("draft", { text: CHECKED, rev: 0 }); await asElev("send", { rev: 1 });
await open({ code: OWNER, hash: "#t=sc/c" });
await waitFor(`document.querySelector(".lk-task-line")`);
check("54 AC-1 AC-4 the sent text's task line: a link that wraps", await hrefs() === URL1 + " noopener noreferrer" && await ev(`document.documentElement.scrollWidth <= innerWidth`) === true, await hrefs());
// a web address is a button with the site's logo; the address itself is under "Show link"
await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ lessons: [{ id: "lk", date: inDays(3), topic: "Film", tasks: [
  { id: "y", kind: "watch", text: "Se https://www.youtube.com/watch?v=abc", goal: null, removed: false }, { id: "w", kind: "write", text: "Skriv 50 ord", goal: 50, removed: false }] }] }) });
await open({ code: OWNER, hash: "#l=lk" }); await waitFor(`document.querySelector(".lk-task")`);
check("links: the kind tag opens the address in a new tab, with the site's logo", await ev(`(a => [a.getAttribute("href"), a.target, a.querySelector(".lk-logo").dataset.site, a.textContent].join())(document.querySelector("#app .lk-task a.lk-go"))`) === "https://www.youtube.com/watch?v=abc,_blank,youtube,SeWatch (opens in a new tab)");
check("links: the title names the site, not the address", await ev(`[...document.querySelectorAll("#app .lk-task .lk-title")].map(e => e.textContent).join()`) === "Se YouTube,Skriv 50 ord");
check("links: Show link holds the whole address, closed at first", await ev(`(d => [d.length, d[0].open, d[0].querySelector("code").textContent].join())(document.querySelectorAll("#app .lk-raw"))`) === "1,false,https://www.youtube.com/watch?v=abc");
check("links: a task without an address keeps its plain tag", await ev(`document.querySelectorAll("#app .lk-task")[1].querySelector(".k-tag").tagName + document.querySelectorAll("#app .lk-task a.lk-url").length`) === "SPAN1");
await open({ code: OWNER, hash: "#brief" }); await waitFor(`document.querySelector(".b-n")`);
check("links: Before the lesson names the site too", await ev(`document.querySelector(".b-n").textContent`) === "Se YouTube");
await view(1280, false);

await ev(`localStorage.setItem("pd3-linktitles:v1", JSON.stringify({ "https://www.youtube.com/watch?v=abc": "En tur i skoven" }))`);
await ev(`location.hash = "#l=lk"`); await waitFor(`document.querySelector("#app .lk-task")`);
check("links: a looked-up title names the video", await ev(`document.querySelector("#app .lk-task .lk-title").textContent`) === "Se En tur i skoven");
await ev(`localStorage.removeItem("pd3-linktitles:v1")`);

// ── PD3-55: the drill library ──
const LIB = path.join(process.env.PD3_EXAMS || path.join(siteRoot, "..", "PD3 samples collection (2004-2024)"), "pd3-data", "drill-library.json");
const drillRequests = () => requests.filter(u => /\/drills-/.test(u)).map(u => u.replace(/.*\/drills-(\d)\..*/, "$1")).join();
await seed([]); await open({ code: OWNER });
check("55 AC-4 opening the page loads no drill file", drillRequests() === "", drillRequests());
const three = await ev(`PD3Drills.load(3).then(q => ({ n: q.length, types: [...new Set(q.map(x => x.type))].join() }))`);
check("55 AC-4 opening type 3 loads only its file", drillRequests() === "3" && three.types === "3", { three, req: drillRequests() });
await ev(`PD3Drills.load(3)`);
check("55 AC-4 opening it again loads nothing", drillRequests() === "3", drillRequests());
const got = await ev(`Promise.all(Object.keys(PD3Drills.counts).map(t => PD3Drills.load(t).then(q => [t, PD3Drills.counts[t], q.length])))`);
const lib = existsSync(LIB) ? JSON.parse(readFileSync(LIB, "utf8")).items : null;
check("55 AC-5 nine types, each count equals its file and the library file", !!lib && got.length === 9 && got.every(([t, n, len]) => n === len && n === lib.filter(q => q.type === Number(t)).length), { got, lib: !!lib });
check("55 an unknown type is refused", await ev(`PD3Drills.load(10).then(() => "loaded", e => e.message)`) === "no such type");
noErrors("55 library");

{
// ── PD3-56: give drills from the library (all texts invented) ──
const lesson56 = [{ id: "dr", date: inDays(3), topic: "Dyr", tasks: [{ id: "r", kind: "read", text: "Læs tekst 1", goal: null, removed: false }] }];
const dk = k => `[data-k="${k}"]`;
const there = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const setHead = () => ev(`document.querySelector('[data-k="setH"]')?.textContent`);
const giveText = () => ev(`document.querySelector('[data-k="give"]')?.textContent`);
const ticks = () => ev(`[...document.querySelectorAll(".t-d-q input")].length`);
const openType = async n => { await click(dk("dtype-" + n)); await waitFor(`document.querySelector(".t-d-q") && document.querySelector('[data-k="dtype-${n}"][aria-pressed="true"]')`); };
const asLearner = async (op, more) => (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "elev", op, lessonId: "dr", ...more }) })).json();
const drills = () => ev(`document.querySelector("#tDrillMsg")?.textContent`);
await view(1280, false); await seed(lesson56); await open({ code: OWNER });
check("66 AC-5 Give drills is a button, not a row among the lessons", await ev(`(b => !!b && b.classList.contains("btn") && !b.closest("li, ul") && b.textContent === "Give drills")(document.querySelector('.t-listcol a[data-key="drills"]'))`));
await click('a[data-key="drills"]'); await waitFor(`document.querySelector(".t-d-q")`);
check("66 AC-5 it opens the same screen and shows as current", await ev(`location.hash === "#drills" && document.querySelector('a[data-key="drills"]').getAttribute("aria-current") === "true" && document.querySelector("#deskH").textContent.length > 0`));
check("56 nine types with their counts", await ev(`[...document.querySelectorAll(".t-d-types button small")].map(n => parseInt(n.textContent)).join()`) === await ev(`Object.values(PD3Drills.counts).join()`));
check("56 AC-1 empty set: the button is off and says why", await ev(`document.querySelector('[data-k="give"]').getAttribute("aria-disabled")`) === "true" && /Tick a question/.test(await ev(`document.querySelector("#tWhy").textContent`)));
await click(dk("give")); await sleep(300);
check("56 AC-1 pressing it gives nothing", /tick a question first/.test(await drills()) && !(await server())[0].drills?.lesson);
const first = await ev(`document.querySelector(".t-d-q").dataset.q`);
await ev(`document.querySelector('[data-k="tick-${first}"]').focus()`); await key(" ", 32, 0, " ");
check("56 AC-7 Space ticks and focus stays", await setHead() === "For next lesson (1)" && await ev(`document.activeElement.dataset.k`) === "tick-" + first, [await setHead(), await ev(`document.activeElement.dataset.k`)]);
await openType(8);
const second = await ev(`document.querySelector(".t-d-q").dataset.q`);
await click(dk("tick-" + second));
check("56 the set stays when he changes type", await setHead() === "For next lesson (2)" && await giveText() === "Give 2 drills", [await setHead(), await giveText()]);
await ev(`document.querySelector('[data-k="drop-${first}"]').focus()`); await key("Enter", 13, 0, "\r");
check("56 AC-7 the cross takes one out, focus moves to the next cross", await giveText() === "Give 1 drill" && await ev(`document.activeElement.dataset.k`) === "drop-" + second, await ev(`document.activeElement.dataset.k`));
// write your own
await click(dk("write")); await click(dk("ed-save"));
check("56 AC-2 an empty question is not saved and says what is missing", await ev(`document.querySelector("#tEdErr").textContent`) === "Missing: the question text, the answer." && (await server()).length === 1, await ev(`document.querySelector("#tEdErr").textContent`));
await put("#tEd-q", "Jeg har en hund."); await click(dk("ed-save"));
check("56 AC-2 a gap question needs a gap", /one gap written ___/.test(await ev(`document.querySelector("#tEdErr").textContent`)));
await put("#tEd-q", "Jeg har ___ hund."); await put("#tEd-a", "en"); await click(dk("ed-save"));
await waitFor(`!document.querySelector("#tEd")`);
const bankNow = async () => (await (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op: "get" }) })).json()).questions;
check("56 his question is on the server, tagged Yours", (await bankNow()).length === 1 && await ev(`[...document.querySelectorAll(".t-d-q")].at(-1).textContent.includes("Yours")`), await bankNow());
// edit a library question
const before = await ticks();
await click(dk("edit-" + second));
await put(await there("#tEd-q") ? "#tEd-q" : "#tEd-pre", await ev(`document.querySelector("#tEd-q")?.value || ""`));
await put("#tEd-a", await ev(`document.querySelector("#tEd-a").value`)); await click(dk("ed-save"));
await waitFor(`!document.querySelector("#tEd")`);
const own = await bankNow();
check("56 AC-3 saving a ready-made question keeps the original and adds his copy", own.length === 2 && own[1].base === second && own[1].id !== second && await ticks() === before + 1 && await there(dk("tick-" + second)), own);
check("56 AC-3 the copy takes the original's place in the set", await there(dk("drop-" + own[1].id)) && !await there(dk("drop-" + second)));
// reload, and another device
await send("Page.reload"); await sleep(300); await waitFor(`document.querySelector(".t-d-q")`);
check("56 AC-4 a reload keeps the ticks", await setHead() === "For next lesson (1)", await setHead());
await open({ code: OWNER, hash: "#drills" }); await openType(8);
check("56 AC-4 a fresh device has his own questions", await ev(`document.querySelectorAll(".t-d-q").length === PD3Drills.counts[8] + 2`) === true, await ticks());
// order question of his own
await openType(5); await click(dk("write")); await ev(`(() => { const s = document.querySelector("#tEd-form"); s.value = "order"; s.dispatchEvent(new Event("change")); })()`);
await put("#tEd-tiles", "i går / ringede / jeg"); await put("#tEd-post", ".");
check("56 an order question shows the sentence it makes", await ev(`document.querySelector("#tEdMade").textContent`) === "i går ringede jeg.");
await click(dk("ed-save")); await waitFor(`!document.querySelector("#tEd")`);
check("56 the order question is saved with its answer", (await bankNow()).at(-1).a === "i går ringede jeg.");
// an order question of the library keeps its answer when saved untouched (its tiles are stored mixed up)
await openType(5);
const lib5 = await ev(`PD3Drills.load(5).then(q => q.find(x => x.form === "order"))`);
await click(dk("edit-" + lib5.id));
check("56 AC-3 the editor shows the tiles in the right order", await ev(`document.querySelector("#tEdMade").textContent`) === lib5.a, await ev(`document.querySelector("#tEdMade").textContent`));
await click(dk("ed-save")); await waitFor(`!document.querySelector("#tEd")`);
check("56 AC-3 saved untouched, the copy has the same answer", (await bankNow()).at(-1).a === lib5.a && (await bankNow()).at(-1).base === lib5.id, (await bankNow()).at(-1));
// typed text is not thrown away
await click(dk("write")); await put("#tEd-q", "En sætning ___."); await click(dk("dtype-2")); await sleep(300); await click(dk("write"));
check("56 typed text stays across a type change and a second Write your own", await ev(`document.querySelector("#tEd-q")?.value`) === "En sætning ___.");
await ev(`[...document.querySelectorAll("#tEd button")].find(b => b.textContent === "Cancel").click()`);
// deleting his own question takes two presses
const ownQ = (await bankNow()).find(q => q.form === "gap");
await openType(8); await click(dk("edit-" + ownQ.id));
const delBtn = `[...document.querySelectorAll("#tEd button")].find(b => /Delete/.test(b.textContent))`;
await ev(`${delBtn}.click()`); const kept = (await bankNow()).length;
await ev(`${delBtn}.click()`); await waitFor(`!document.querySelector("#tEd")`);
check("56 delete asks once more, then removes it", (await bankNow()).length === kept - 1, kept);
// focus stays on the control that was used
const focused = () => ev(`document.activeElement.dataset.k || document.activeElement.id || document.activeElement.tagName`);
await open({ code: OWNER }); await click('a[data-key="drills"]'); await waitFor(`document.querySelector(".t-d-q")`);
check("56 AC-7 focus after opening the screen", await focused() === "deskH", await focused());
await ev(`document.querySelector('[data-k="dtype-3"]').focus()`); await key("Enter", 13, 0, "\r"); await waitFor(`document.querySelector('[data-k="dtype-3"][aria-pressed="true"]') && document.querySelector(".t-d-q")`);
check("56 AC-7 focus stays on the type", await focused() === "dtype-3", await focused());
await click(dk("tick-" + await ev(`document.querySelector(".t-d-q").dataset.q`)));
await ev(`document.querySelector('[data-k="give"]').focus()`); await key("Enter", 13, 0, "\r"); await waitFor(`/Given\\./.test(document.querySelector("#tDrillMsg")?.textContent) && document.querySelector(".t-d-q")`);
check("56 AC-7 focus stays on Give", await focused() === "give", await focused());
await seed(lesson56); await open({ code: OWNER, hash: "#drills" }); await openType(8);
// give, take back
await openType(8);
for (const q of await ev(`[...document.querySelectorAll(".t-d-q")].slice(0, 2).map(n => n.dataset.q)`)) await click(dk("tick-" + q));
await click(dk("give")); await waitFor(`/Given\\./.test(document.querySelector("#tDrillMsg")?.textContent)`);
check("56 AC-5 given: the server has the set", (await server())[0].drills.lesson.items.length === 2, (await server())[0].drills);
check("56 the lesson row says how many drills", /2 drills/.test(await ev(`document.querySelector('.lk-li[data-key="dr"]').textContent`)));
check("56 a set counts as one more task, as on the learner page", /0 of 2 done/.test(await ev(`document.querySelector('.lk-li[data-key="dr"]').textContent`)), await ev(`document.querySelector('.lk-li[data-key="dr"]').textContent`));
const keep56 = await server(), given56 = keep56[0].drills;
await seed(lesson56.map(l => ({ ...l, date: inDays(-3), work: { ticks: { r: new Date().toISOString() }, texts: {} }, drills: given56 }))); await open({ code: OWNER, hash: "#l=dr" }); await edit();
check("56 an open set past the date is late, as on the learner page", /3 days late/.test(await ev(`document.querySelector('.lk-li[data-key="dr"]').textContent`)), await ev(`document.querySelector('.lk-li[data-key="dr"]').textContent`));
const line60 = () => ev(`document.querySelector('.lk-li[data-key="dr"]').textContent`), stay60 = `document.querySelector('[data-view="status"]')`;
check("56 the preview counts and lists the set", await ev(`document.querySelector("#tCount").textContent`) === "1 af 2 færdige" && /øvelser fra din lærer/.test(await ev(`document.querySelector("#tPrev").textContent`)), await ev(`document.querySelector("#tPrev").textContent`));
// PD3-60: a set from the marks never makes the lesson late, shut or open
const back60 = { rev: 1, text: "Jeg gik.", words: 2, sentAt: new Date().toISOString() };
for (const [sent, v2] of [[-3, null], [-3, back60], [-2, null]]) {
  await seed(lesson56.map(l => ({ ...l, date: inDays(-3), tasks: [...l.tasks, { id: "w60", kind: "write", text: "Skriv", goal: 40, removed: false }],
    work: { ticks: { r: true }, texts: { w60: { v1: { rev: 1, text: "Jeg gik.", words: 2, sentAt: `${inDays(sent)}T10:00:00Z` }, v2 } } },
    marks: { w60: { rev: 1, openedAt: "2027-01-02T10:00:00Z", sentBackAt: "2027-01-02T10:00:00Z", overall: "", items: [], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } },
    drills: { w60: given56.lesson } }))); await open({ code: OWNER, hash: "#l=dr" }); await waitFor(stay60);
  check(`60 a set from the marks is left, ${v2 ? "open" : "shut"}: ${sent === -3 ? "not late" : "late by the text only"}`, /2 of 3 done/.test(await line60()) && (sent === -3 ? !/late/.test(await line60()) : /1 day late/.test(await line60())), await line60());
}
await seed(keep56); await open({ code: OWNER });
await click('.lk-li[data-key="dr"] a'); await sleep(200);
check("64 AC-4 the status shows the set and how many are done", /Drills: 2 questions.*0 of 2 done/s.test(await ev(`document.querySelector(".t-d-block").textContent`)), await ev(`document.querySelector(".t-d-block").textContent`));
check("56 AC-5 the lesson shows the set with its number", /Drills: 2 questions.*Not started/s.test(await ev(`document.querySelector(".t-d-block").textContent`)), await ev(`document.querySelector(".t-d-block")?.textContent`));
await each("56-lesson", async n => { await layout(n); await shot(n); });
await view(1280, false); await edit();
check("56 the preview lists the set just given, without a reload", /øvelse(r)? fra din lærer/.test(await ev(`document.querySelector("#tPrev").textContent`)), await ev(`document.querySelector("#tPrev").textContent`));
await click(dk("takeback-lesson")); await waitFor(`/Taken back/.test(document.querySelector("#tDrillMsg")?.textContent)`); await sleep(200);
check("56 AC-5 take back says so", /Taken back/.test(await drills()), await drills());
check("56 AC-5 take back removes it", !(await server())[0].drills?.lesson, (await server())[0].drills);
check("56 the preview drops a set taken back, without a reload", !/fra din lærer/.test(await ev(`document.querySelector("#tPrev").textContent`)), await ev(`document.querySelector("#tPrev").textContent`));
// started: no take back, no change
await open({ code: OWNER, hash: "#drills" }); await openType(8);
await click(dk("tick-" + await ev(`document.querySelector(".t-d-q").dataset.q`))); await click(dk("give")); await waitFor(`/Given\\./.test(document.querySelector("#tDrillMsg")?.textContent)`);
const set = (await server())[0].drills.lesson;
await click('.lk-li[data-key="dr"] a'); await sleep(200);
await asLearner("drill.answer", { set: "lesson", rev: set.rev, qid: set.items[0].id, right: true });
await click(dk("takeback-lesson")); await waitFor(`/student has started/.test(document.querySelector(".t-d-block")?.textContent)`);
check("56 AC-5 too late to take back once started", /1 of 1 right the first time/.test(await ev(`document.querySelector(".t-d-block").textContent`)) && !await there(dk("takeback-lesson")), await ev(`document.querySelector(".t-d-block").textContent`));
await click('a[data-key="drills"]'); await waitFor(`document.querySelector(".t-d-q")`);
check("56 a started set cannot change", /Given \(1\)/.test(await setHead()) && !await there(dk("give")) && await ev(`[...document.querySelectorAll(".t-d-q input")].every(i => i.disabled)`));
noErrors("56 give and take back", /409/);
// a long type and the layouts
await seed(lesson56); await view(1280, false); await open({ code: OWNER, hash: "#drills" }); await openType(5);
check("56 AC-6 104 questions: the list scrolls and the set stays in view", await ev(`(() => { document.querySelector(".t-d").scrollIntoView(); const l = document.querySelector(".t-d-list"), s = document.querySelector(".t-d-side").getBoundingClientRect(); l.scrollTop = 9999; return l.scrollTop > 0 && s.bottom <= innerHeight && s.top >= 0; })()`) === true);
await each("56-library", async n => { await open({ code: OWNER, hash: "#drills" }); await openType(8); await click(dk("tick-" + await ev(`document.querySelector(".t-d-q").dataset.q`))); await layout(n); await shot(n); await click(dk("write")); await layout(n + "-editor"); await shot(n + "-editor"); });
// a server that does not know drills: nothing about them
await view(1280, false); await open({ code: OWNER });
await ev(`(() => { const call = PD3Lektier.call; PD3Lektier.call = async (op, a) => { const r = await call(op, a); if (op === "get" && r.ok) { delete r.data.drills; delete r.data.questions; } return r; }; document.dispatchEvent(new Event("visibilitychange")); })()`);
await sleep(500);
check("56 no drills from the server: no row, no block, no text", !await there('a[data-key="drills"]') && !await there(".t-d-block") && !/drill/i.test(await text()), await text());
noErrors("56 end");
}

// ── PD3-58: a set from his marks (all texts invented) ──
{
const T = "Jeg går en tur i parken. Jeg er tilfreds til min cykel. I går jeg købte et billet. Vi ses i morgen.";
const at = "2027-01-05T10:00:00Z";
const mk = (id, quote, type, mode, answer, start = T.search(new RegExp(`(?<![\\p{L}])${quote}(?![\\p{L}])`, "u"))) => ({ id, start, end: start + quote.length, quote, type, mode, answer, comment: "" });
const marks58 = [mk("m1", "til", 6, "answer", "med"), mk("m2", "i parken", 6, "answer", "i skoven"), mk("m3", "et", 8, "answer", "en"), mk("m4", "jeg købte", 5, "type", "")];
const lesson58 = () => [{ id: "s", date: inDays(3), topic: "Parken", tasks: [{ id: "sw", kind: "write", text: "Skriv om en tur", goal: null, removed: false }],
  work: { ticks: {}, texts: { sw: { v1: { rev: 1, text: T, words: 24, updatedAt: at, sentAt: at }, v2: null } } },
  marks: { sw: { rev: 1, openedAt: at, sentBackAt: null, overall: "", items: marks58, v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } }];
const lessonNow = async () => (await server())[0];
const learner58 = async (op, more) => (await (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "elev", op, lessonId: "s", taskId: "sw", ...more }) })).json());
const dk = k => `[data-k="${k}"]`;
const total = () => ev(`document.querySelector('[data-k="total"]')?.textContent`);
const goText = () => ev(`document.querySelector('[data-k="sendwith"]')?.textContent`);
const toStep = async () => { await click("#tSend"); await waitFor(`document.querySelector(".t-d-group .t-d-q") && !/Loading the questions/.test(document.querySelector(".t-d-groups").textContent)`); };
const numbers = async () => ({ total: parseInt(await total()), go: await goText(), ticked: await ev(`document.querySelectorAll(".t-d-picks input:checked").length`), chips: await ev(`[...document.querySelectorAll(".t-d-sum li strong")].reduce((a, n) => a + Number(n.textContent), 0)`) });
const same = n => n.total === n.ticked && n.total === n.chips && n.go === `Send back with ${n.total} drills`;
await view(1280, false); await seed(lesson58()); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep();
check("58 AC-1 groups for the three types, the one with most marks first", await ev(`[...document.querySelectorAll(".t-d-group")].map(n => n.dataset.type).join()`) === "6,5,8", await ev(`[...document.querySelectorAll(".t-d-group")].map(n => n.dataset.type).join()`));
check("58 nothing is given or sent by opening the step", !(await lessonNow()).drills?.sw && !(await lessonNow()).marks.sw.sentBackAt);
check("58 focus is on the heading", await ev(`document.activeElement.id`) === "deskH");
const row = id => `.t-d-q[data-q="s-${id}"]`;
check("58 a mark with his answer: the sentence with a gap, ticked, tagged", await ev(`(() => { const r = document.querySelector('${row("m1")}'); return r.querySelector(".t-filled") && r.querySelector("input").checked && /Student's sentence/.test(r.textContent) && r.querySelector(".t-filled").textContent === "med" && r.textContent.includes("Jeg er tilfreds") && !r.textContent.includes("parken"); })()`) === true);
check("58 AC-2 only the type: an empty box, not ticked, not tickable", await ev(`(() => { const r = document.querySelector('${row("m4")}'), a = r.querySelector("#tAns-s-m4"), c = r.querySelector("input[type=checkbox]"); return a.value === "" && c.disabled && !c.checked; })()`) === true);
let n = await numbers();
check("58 one library question per type beside his sentences, and the numbers agree", await ev(`document.querySelectorAll(".t-d-q").length`) === 7 && n.total === 6 && same(n), n);
await ev(`document.querySelector('${row("m4")} #tAns-s-m4').focus()`); for (const c of "købte jeg") await send("Input.insertText", { text: c });
n = await numbers();
check("58 AC-2/3 writing the answer ticks it, keeps the focus and counts it", await ev(`document.activeElement.id`) === "tAns-s-m4" && await ev(`document.activeElement.value`) === "købte jeg" && n.total === 7 && same(n), n);
await click(`${row("m1")} input`); n = await numbers();
check("58 AC-3 after an untick", n.total === 6 && same(n), n);
// edit a student sentence: stays on the private set, not in his question bank
await click(dk("change-s-m1")); await put("#tStepA", "ved"); await click(dk("ssave"));
check("58 editing a student's sentence changes the set only", await ev(`document.querySelector('${row("m1")} .t-filled').textContent`) === "ved" && (await (await fetch(MOCK, { method: "POST", body: JSON.stringify({ code: OWNER, as: "laerer", op: "get" }) })).json()).questions.length === 0);
// more questions, and back
await click(dk("more-8")); await waitFor(`document.querySelector(".t-d-list .t-d-q input")`);
const before = await ev(`parseInt(document.querySelector('[data-k="setH"]').textContent.replace(/\\D/g, ""))`);
await click(`.t-d-list .t-d-q input:not(:checked)`);
check("58 More questions adds to this set", await ev(`parseInt(document.querySelector('[data-k="setH"]').textContent.replace(/\\D/g, ""))`) === before + 1 && !(await lessonNow()).drills?.lesson, before);
await click(dk("backmarks"));
n = await numbers();
check("58 back: the list, the summary and the button have the new number", n.total === before + 1 && same(n), n);
// back to the marks and in again
await click(dk("tomarks")); check("58 back to his marks: all four still there", await waitFor(`document.querySelectorAll(".t-mark").length === 4`));
await toStep(); n = await numbers();
check("58 the choices are kept", n.total === before + 1 && /købte jeg/.test(await ev(`document.querySelector("#tAns-s-m4").value`)), n);
const count = n.total;
await click(dk("sendwith")); await waitFor(`/Sent back\\. Your student sees it now/.test(document.querySelector("#tMsg")?.textContent)`);
const sent = await lessonNow();
check("58 sent back with the set for that task", !!sent.marks.sw.sentBackAt && sent.drills.sw.items.length === count && sent.drills.sw.items.filter(q => q.src === "student").length === 4 && sent.drills.sw.items.every(q => q.a), sent.drills);
check("58 AC-4 the learner gets no question of it before version 2", await learner58("get").then(r => JSON.stringify(r.lessons[0].drills.sw.items) === "[]"), await learner58("get"));
check("58 AC-4 his page says when it opens, with take back", /Opens after version 2/.test(await ev(`document.querySelector('[data-set="sw"]').textContent`)) && await ev(`!!document.querySelector('[data-k="takeback-sw"]')`));
await each("58-sent", async m => { await sleep(300); await layout(m); await shot(m); });   // the marks move a moment after a resize
await view(1280, false);
await click(dk("takeback-sw"));
check("58 take back says so", await waitFor(`/Taken back/.test(document.querySelector("#tDrillMsg")?.textContent)`));
check("58 take back removes the set", !(await lessonNow()).drills?.sw, (await lessonNow()).drills);
// without drills
await seed(lesson58()); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep();
await click(dk("sendwithout")); await waitFor(`/Sent back\\./.test(document.querySelector("#tMsg")?.textContent)`);
check("58 AC-7 sends the marks and no drills", !!(await lessonNow()).marks.sw.sentBackAt && !(await lessonNow()).drills?.sw, (await lessonNow()).drills);
// a refused give does not send
await seed(lesson58()); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep();
await ev(`(() => { const call = PD3Lektier.call; PD3Lektier.call = (op, a) => op === "drills.give" ? Promise.resolve({ ok: false, status: 500, data: null, error: "down" }) : call(op, a); window.realCall = call; })()`);
await click(dk("sendwith")); await waitFor(`/Not sent/.test(document.querySelector("#tDrillMsg")?.textContent)`);
check("58 a set that cannot be saved: the marks are not sent", !(await lessonNow()).marks.sw.sentBackAt);
await ev(`PD3Lektier.call = window.realCall`);
await each("58-step", async m => { await seed(lesson58()); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep(); await layout(m); await shot(m); });
// going back and changing the marks
await seed(lesson58()); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep();
await click(dk("change-s-m1")); await put("#tStepA", "rigtig glad for"); await click(dk("ssave"));
await click(dk("more-8")); await waitFor(`document.querySelector(".t-d-list .t-d-q input")`); await click(`.t-d-list .t-d-q input:not(:checked)`); await click(dk("backmarks"));
const picked = await ev(`document.querySelectorAll(".t-d-picks input:checked").length`);
await click(dk("tomarks")); await waitFor(`document.querySelectorAll(".t-mark").length === 4`);
await ev(`[...document.querySelectorAll(".t-mark .t-what")].find(n => n.textContent.includes("jeg købte")).click()`);
await put("#tAnswer", "købte jeg");
await ev(`[...document.querySelectorAll(".t-mark .t-what")].find(n => n.textContent.includes("i parken")).click()`);
await put("#tAnswer", "");
await toStep();
check("58 his edit of a sentence stays after other marks changed", await ev(`document.querySelector('${row("m1")} .t-filled').textContent`) === "rigtig glad for");
check("58 AC-2 an answer written on the mark ticks its drill; a mark now only type is empty again", await ev(`document.querySelector('${row("m4")} input').checked && !document.querySelector('${row("m2")} input[type=checkbox]').checked && document.querySelector("#tAns-s-m2").value === ""`) === true);
check("58 what he added from the library stays", await ev(`document.querySelectorAll(".t-d-picks input:checked").length`) === picked, picked);
// typing with a composing keyboard
await ev(`document.querySelector("#tAns-s-m2").focus(); window.box = document.querySelector("#tAns-s-m2")`);
for (const t of ["s", "sk", "sko"]) await send("Input.imeSetComposition", { text: t, selectionStart: t.length, selectionEnd: t.length });
await send("Input.insertText", { text: "skoven" });
check("58 the answer box stays the same element while composing", await ev(`window.box === document.querySelector("#tAns-s-m2") && window.box.value === "skoven" && document.querySelector('${row("m2")} input[type=checkbox]').checked`) === true, await ev(`document.querySelector("#tAns-s-m2").value`));
// an edit that is not saved stops the send
await click(dk("change-s-m1")); await put("#tStepA", "ny"); await click(dk("sendwith")); await sleep(300);
check("58 an open edit is not dropped by sending", /save or cancel your edit/.test(await ev(`document.querySelector("#tDrillMsg").textContent`)) && !(await lessonNow()).marks.sw.sentBackAt);
await click(dk("ssave"));
check("58 AC-6 none of the learner's sentences in the browser's storage", await ev(`!/tilfreds|parken|billet/.test(JSON.stringify(localStorage) + JSON.stringify(sessionStorage))`) === true);
// the send back fails after the set was saved, then he sends without drills
await ev(`(() => { const call = PD3Lektier.call; window.realCall = call; PD3Lektier.call = (op, a) => op === "marks.sendback" ? Promise.resolve({ ok: false, status: 500, data: null, error: "down" }) : call(op, a); })()`);
await ev(`document.querySelector('[data-k="sendwith"]').focus()`); await key("Enter", 13, 0, "\r"); await waitFor(`/Not sent/.test(document.querySelector("#tDrillMsg")?.textContent)`);
check("58 a failed send back keeps the focus on the button", await ev(`document.activeElement.dataset.k`) === "sendwith" && !!(await lessonNow()).drills?.sw, await ev(`document.activeElement.tagName`));
await ev(`document.querySelector('[data-k="sendwithout"]').focus()`); await ev(`document.querySelector("#tDrillMsg").textContent = ""`); await key("Enter", 13, 0, "\r"); await waitFor(`/Not sent/.test(document.querySelector("#tDrillMsg")?.textContent)`);
check("58 a failed send without drills keeps the focus on that button", await ev(`document.activeElement.dataset.k`) === "sendwithout", await ev(`document.activeElement.dataset.k`));
await ev(`PD3Lektier.call = window.realCall`); await click(dk("sendwithout")); await waitFor(`/Sent back\./.test(document.querySelector("#tMsg")?.textContent)`);
check("58 sending without drills then takes the saved set back", !(await lessonNow()).drills?.sw && !!(await lessonNow()).marks.sw.sentBackAt, (await lessonNow()).drills);
// a date and a short form do not cut the sentence
const T2 = "Vi ses den 5. maj i haven. Jeg kan f.eks. cykle til arbejde.";
const mk2 = (id, quote) => ({ id, start: T2.indexOf(quote), end: T2.indexOf(quote) + quote.length, quote, type: 6, mode: "answer", answer: "x", comment: "" });
const L2 = lesson58(); L2[0].work.texts.sw.v1.text = T2; L2[0].marks.sw.items = [mk2("d1", "maj"), mk2("d2", "til")];
await seed(L2); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep();
const sent2 = await ev(`[...document.querySelectorAll('.t-d-q[data-q^="s-"] .t-q')].map(n => n.textContent).join("|")`);
check("58 the whole sentence is used", sent2 === "Vi ses den 5. x i haven.|Jeg kan f.eks. cykle x arbejde.", sent2);
noErrors("58", /500/);
// PD3-66: a mark on only part of a phrase (all texts invented), and marks stored before the change
{
const T2 = "I går havde jeg ondt i en ryg. Bagefter gik jeg hjem.";
const m = (id, quote, type, mode, answer) => ({ id, start: T2.indexOf(quote), end: T2.indexOf(quote) + quote.length, quote, type, mode, answer, comment: "" });
const L66 = items => [{ id: "s", date: inDays(3), topic: "Krop", tasks: [{ id: "sw", kind: "write", text: "Skriv om din dag", goal: null, removed: false }],
  work: { ticks: {}, texts: { sw: { v1: { rev: 1, text: T2, words: 12, updatedAt: at, sentAt: at }, v2: null } } },
  marks: { sw: { rev: 1, openedAt: at, sentBackAt: null, overall: "", items, v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } }];
await seed(L66([m("m1", "ryg", 3, "answer", "ryggen"), m("m2", "gik", 2, "answer", ""), m("m3", "hjem", 8, "type", "hjemme")])); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`);
await ev(`[...document.querySelectorAll(".t-mark .t-what")].find(n => n.textContent.includes("ryg")).click()`);
check("66 AC-4 a stored With answer mark opens with its answer", await ev(`document.querySelector("#tAnswer").value`) === "ryggen");
await ev(`[...document.querySelectorAll(".t-mark .t-what")].find(n => n.textContent.includes("hjem")).click()`);
check("66 AC-4 a stored Only type mark opens as Only type", await ev(`document.querySelector("#tAnswer").value === "" && !document.querySelector(".t-mark.is-on").textContent.includes("→")`));
check("66 AC-4 opening saves nothing and says nothing", !/Saving/.test(await ev(`document.querySelector("#tMsg").textContent`)) && (await server())[0].marks.sw.items.find(i => i.id === "m2").mode === "answer");
check("66 AC-4 leaving after only looking does not ask", await ev(`(e => (window.dispatchEvent(e), !e.defaultPrevented))(new Event("beforeunload", { cancelable: true }))`) === true);
await toStep();
const kept = (await server())[0].marks.sw.items;
check("66 AC-4 only a With answer mark with no answer changes, to Only type", kept.find(i => i.id === "m3").answer === "hjemme" && kept.find(i => i.id === "m1").answer === "ryggen" && kept.find(i => i.id === "m1").mode === "answer" && kept.find(i => i.id === "m2").mode === "type", kept);
const card = () => ev(`document.querySelector('.t-d-q[data-q="s-m1"]').textContent`);
check("66 AC-1 AC-2 the card shows the sentence with the answer in place, tagged", /ondt i en ryggen\./.test(await card()) && /Check this sentence/.test(await card()), await card());
await view(375, true); await sleep(300); await layout("66-card-375-dark"); await shot("66-card-375-dark"); await view(1280, false); await shot("66-card-1280");
await click(dk("change-s-m1")); await put("#tStepQ", "I går havde jeg ondt ___ en gang."); await click(dk("ssave"));
check("66 AC-2 an article after the gap is tagged too", /Check this sentence/.test(await card()), await card());
await click(dk("change-s-m1")); await put("#tStepQ", "I går havde jeg ondt i ___."); await click(dk("ssave"));
check("66 AC-2 he edits the gap: no article beside it, no tag", /ondt i ryggen\./.test(await card()) && !/Check this sentence/.test(await card()), await card());
await click(dk("change-s-m1")); await put("#tStepA", "min ryg"); await click(dk("ssave"));
check("66 AC-2 and the answer", /ondt i min ryg\./.test(await card()), await card());
}

// a whole sentence marked gives no lone gap; a comment with a type makes no drill and no group
const whole = mk("m5", "Vi ses i morgen", 5, "answer", "Vi ses i overmorgen", T.indexOf("Vi ses"));
const noted = { ...mk("m6", "en tur", 3, "answer", "tur", T.indexOf("en tur")), note: true };
await seed(lesson58().map(l => ({ ...l, marks: { sw: { ...l.marks.sw, items: [marks58[0], whole, noted] } } }))); await open({ code: OWNER, hash: "#t=s/sw" }); await waitFor(`document.querySelector("#tSend")`); await toStep();
check("58 a whole marked sentence gives its type's library question, not a lone gap", await ev(`!document.querySelector('.t-d-q[data-q="s-m5"]') && !!document.querySelector('.t-d-group[data-type="5"] .t-d-q')`));
check("58 a comment with a type makes no drill and no type group", await ev(`!document.querySelector('.t-d-q[data-q="s-m6"]') && !document.querySelector('.t-d-group[data-type="3"]')`));
}

// ── PD3-63: the marking desk (all texts invented) ───────────────────────────────────────
{
const T150 = Array.from({ length: 15 }, (_, i) => `Om morgenen går jeg en lang tur ${["mandag", "tirsdag", "onsdag"][i % 3]} i parken.`).join(" ");
const desk = structuredClone(sentL); Object.assign(desk.work.texts.sw.v1, { text: T150, words: 150 });
const inView = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`);
// the open panel against the lines of the word it speaks about
const covers = (word, nth = 0) => ev(`(() => { const p = document.querySelector("#tPal").getBoundingClientRect(), t = document.querySelector("#tText").firstChild; let i = -1; for (let k = 0; k <= ${nth}; k++) i = t.data.indexOf(${JSON.stringify(word)}, i + 1); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + ${word.length}); return [...r.getClientRects()].some(w => w.bottom > p.top && w.top < p.bottom); })()`);
const tapNth = async (word, nth) => { await ev(`document.querySelector("#tText").scrollIntoView({ block: "start" })`); const p = await point(word, nth); await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y); await sleep(150); };
await seed([desk]); await view(1280, false); await open({ code: OWNER });
check("63 AC-2 150 words are all on the screen with nothing selected", await inView("#tText") && await ev(`document.querySelector("#tPal").hidden`) === true, await ev(`Math.round(document.querySelector("#tText").getBoundingClientRect().bottom)`));
const share = await ev(`document.querySelector(".t-desk .t-markwrap").getBoundingClientRect().width / document.querySelector(".t-desk").getBoundingClientRect().width`);
check("63 AC-3 the text column has at least 60% of the desk", share >= .6, share);
await shot("63-desk-1280");
await tapWord("morgenen");
check("63 AC-5 the panel does not cover the selected word, first line", !await covers("morgenen"));
check("63 AC-6 every button in the panel has its key printed on it", await ev(`[...document.querySelectorAll("#tPal .t-type .t-n")].map(n => n.textContent).join("") === "123456789" && [...document.querySelectorAll("#tPal .t-act")].every(b => b.dataset.key && getComputedStyle(b, "::after").content.includes(b.dataset.key))`));
await shot("63-panel-1280");
check("63 the panel is two rows at 1280 and no button cuts its words", await ev(`(() => { const b = [...document.querySelectorAll("#tPal .t-type, #tPal .t-act")]; return new Set(b.map(x => x.offsetTop)).size === 2 && b.every(x => x.scrollWidth <= x.clientWidth); })()`) === true);
await key("Escape", 27); await tapNth("parken", 9);
await ev(`document.querySelector("#tText").scrollIntoView({ block: "start" })`);
check("63 AC-5 nor on a later line", !await covers("parken", 9));
await key("Escape", 27);
// keyboard only: pick a word, type, answer, Enter, and the focus is back in the text
await click('[data-k="new-answer"]'); await ev(`document.querySelector("#tText").focus()`);
await key("ArrowRight", 39); await key(" ", 32, 0, " "); await key("2", 50, 0, "2"); await sleep(150);
check("63 AC-4 With answer: the field opens at the word, with focus", await ev(`document.activeElement.id === "tAnswer" && !!document.activeElement.closest("#tPal")`) === true);
await shot("63-card-1280");
await send("Input.insertText", { text: "morgen" }); await key("Enter", 13, 0, "\r"); await sleep(150);
check("63 AC-4 AC-6 Enter closes it and the focus is back in the text", await ev(`document.querySelector("#tPal").hidden && document.activeElement.id === "tText"`) === true && (await settled()).items[0].answer === "morgen", await marksOn());
await click('[data-k="new-type"]');
await tapNth("parken", 4); await type(5); await tapWord("lang"); await type(3); await settled();
await tapWord("morgenen"); await type(4); await settled();
const listed = await ev(`[...document.querySelectorAll(".t-mark .t-what strong")].map(n => n.textContent).join()`);
const byText = [...(await marksOn()).items].sort((a, b) => a.start - b.start).map(i => i.quote).join();
check("63 AC-7 the list is in the order of the text", listed === byText && listed.startsWith("morgenen,") && listed.split(",").length === 4, { listed, byText });
const stored = (await server())[0].marks.sw.items.map(i => Object.keys(i).sort().join());
check("63 AC-9 the stored marks have the same fields as before", stored.every(k => k === "answer,comment,end,id,mode,quote,start,type"), stored);
await click(".t-mark .t-what");
check("63 AC-7 one chosen in the list takes the typing", await ev(`document.activeElement.id`) === "tAnswer", await ev(`document.activeElement.id`));
check("63 AC-7 choosing one in the list shows it at its word", await ev(`document.querySelector("#tPal .t-on").textContent.includes("morgenen") && !!document.querySelector('.t-badges .t-n') && !!document.querySelector(".t-mark.is-on")`) === true && !await covers("morgenen"));
await key("Escape", 27);
await view(768, false); await send("Emulation.setTouchEmulationEnabled", { enabled: true }); await open({ code: OWNER });
await finger("tur"); await layout("63-touch-768"); await shot("63-touch-768");
check("63 AC-8 at 768 with a finger the panel is inside the screen and off the word", await ev(`(() => { const r = document.querySelector("#tPal").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()`) === true && !await covers("tur"));
await finger("parken"); await type(3); await settled();
check("63 AC-8 a finger: a second tap takes the words between, then a type marks them", (await marksOn()).items.some(i => i.type === 3 && i.quote.startsWith("tur ") && i.quote.endsWith("parken")), (await marksOn()).items.map(i => i.quote));
await send("Emulation.setTouchEmulationEnabled", { enabled: false });
const atWord = () => ev(`(() => { const p = document.querySelector("#tPal").getBoundingClientRect(); return !document.querySelector("#tPal").hidden && p.top >= 0 && p.bottom <= innerHeight; })()`);
for (const w of [375, 768]) {
  await view(w, false); await seed([desk]); await open({ code: OWNER });
  await click('[data-k="new-answer"]'); await tapWord("lang"); await type(2); await sleep(200);
  check(`63 AC-4 at ${w}: after a type With answer the card is on the screen`, await atWord(), await ev(`scrollY`));
  await key("Escape", 27); await click('[data-k="new-type"]'); await tapWord("tur"); await type(5); await tapWord("tur"); await sleep(200);
  check(`63 AC-7 at ${w}: opening a marked word does not jump to the list`, await atWord(), await ev(`scrollY`));
  if (w === 375) { await key("Escape", 27); await tapWord("parken"); check("63 no type spills over its button at 375", await ev(`[...document.querySelectorAll("#tPal .t-type, #tPal .t-act")].every(b => b.scrollWidth <= b.clientWidth)`) === true); }
}
// Cancel, Esc and Undo
const items = async () => (await settled()).items;
const ctrlZ = () => key("z", 90, 2);
await view(1280, false); await seed([sentL]); await open({ code: OWNER });
await click('[data-k="new-answer"]'); await tapWord("tog"); await type(2); await key("Escape", 27);
check("63 Undo: Esc on a new mark takes it away and leaves nothing to undo", (await items()).length === 0 && !await ev(`document.querySelector("#tUndo")`), await items());
await tapWord("tog"); await type(2); await send("Input.insertText", { text: "tager" }); await key("Enter", 13, 0, "\r");
await tapWord("tog"); await ev(`document.querySelector("#tAnswer").focus()`); await put("#tAnswer", "tog'"); await ev(`(() => { const s = document.querySelector("#tType"); s.value = "4"; s.dispatchEvent(new Event("change")); })()`); await settled();
await click('#tPal [data-k="cancel"]');
check("63 Cancel puts back the old answer and type", (await items())[0].answer === "tager" && (await items())[0].type === 2, await items());
await click('[data-k="new-type"]'); await tapWord("havn"); await type(3); await tapWord("havn"); await ev(`(() => { const s = document.querySelector("#tType"); s.value = "8"; s.dispatchEvent(new Event("change")); })()`); await click('#tPal [data-k="done"]'); await ctrlZ();
check("63 Undo after a type change takes the whole new mark, by Ctrl+Z too", (await items()).map(i => i.quote).join() === "tog", await items());
await tapWord("jeg"); await click('#tPal [data-k="comment"]'); await sleep(150); await click('#tPal [data-k="done"]');
check("63 an empty comment left behind is not kept", (await items()).length === 1, await items());
await tapWord("havn"); await click('#tPal [data-k="good"]'); await click("#tUndo");
check("63 Undo takes away a new Good", (await items()).length === 1, await items());
// the printed keys work from inside the panel too
await tapWord("gammel"); await click('#tPal [data-k="whole"]'); await sleep(150); await key("g", 71, 0, "g");
check("63 AC-6 G works with the focus in the panel", (await items()).some(i => i.good), await items());
await view(1280, true); await open({ code: OWNER }); await tapWord("tur"); await shot("63-panel-1280-dark"); await view(1280, false);
noErrors("63");
}

// ── PD3-62: the before-lesson brief (all texts invented) ─────────────────────────────────
{
const task = (id, kind, text, goal = null) => ({ id, kind, text, goal, removed: false });
const les = (id, date, topic, tasks, work, more) => ({ id, rev: 1, date, topic, docUrl: "", tasks, work: { ticks: {}, texts: {}, ...work }, ...more });
const V1 = "I går tog jeg til havnen med min ven. Vi spiste en is og så på bådene.";
const sent = (text, n) => ({ rev: 2, text, words: text.split(" ").length, updatedAt: at(n), sentAt: at(n) });
const item = (id, quote, type, mode, answer) => ({ id, start: V1.indexOf(quote), end: V1.indexOf(quote) + quote.length, quote, type, mode, answer, comment: type ? "" : "Godt" });
const V2MARKS = [item("a", "en is", 8, "answer", "et is"), item("b", "til", 6, "answer", "ned til"), item("c", "bådene", 9, "type", ""), { ...item("d", "min ven", null, "type", ""), note: true }];
const q = (id, type) => ({ id, type, form: "gap", q: "Jeg går ___ skole.", a: "i", src: "yours" });
// the hand count: [type, first try right, days ago, how many]
const ANSWERS = [[5, false, 1, 2], [5, true, 2, 2], [6, false, 3, 1], [6, true, 13, 2], [8, true, 4, 2], [1, false, 5, 3], [2, false, 14, 1]];
const items = ANSWERS.flatMap(([type, , , n], i) => Array.from({ length: n }, (_, k) => q(`q${i}-${k}`, type)));
const done = Object.fromEntries(ANSWERS.flatMap(([, first, ago, n], i) => Array.from({ length: n }, (_, k) => [`q${i}-${k}`, { first, right: true, at: at(-ago) }])));
const later = les("later", inDays(9), "Senere", [task("z", "read", "Læs tekst 9")]);
const next = les("next", inDays(4), "En weekend", [task("a", "read", "Læs tekst 4 om byen"), task("b", "watch", "Se videoen om byen"), task("c", "write", "Skriv om en weekend (150 ord)", 150),
  task("d", "words", "Lær 10 ord om transport"), task("e", "prepare", "Forbered 5 spørgsmål")], { ticks: { a: at(-1), b: at(-1) } }, { drills: { lesson: { rev: 1, givenAt: at(-1), items: [q("n1", 3), q("n2", 3)] } } });
const past = les("past", inDays(-3), "Hos lægen", [task("r", "read", "Lær 8 ord om kroppen"), task("w", "write", "Skriv om et besøg", 50)],
  { texts: { w: { v1: sent(V1, -1), v2: null } }, drills: { lesson: done } }, { drills: { lesson: { rev: 1, givenAt: at(-6), items } } });
const two = les("two", inDays(-10), "Havnen", [task("v", "write", "Skriv om havnen", 50)],
  { texts: { v: { v1: sent(V1, -30), v2: sent("I går tog jeg ned til havnen med min ven. Vi spiste et is og så på bådene.", -2) } } },
  { marks: { v: { rev: 3, openedAt: at(-29), sentBackAt: at(-28), overall: "", items: V2MARKS, v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } } });
const ALL = [later, next, past, two];
const waits = () => ev(`[...document.querySelectorAll(".b-wait")].map(n => n.textContent + " | " + [...n.querySelectorAll("a")].map(a => a.getAttribute("href")).join())`);
const bText = () => ev(`document.querySelector('[data-view="brief"]')?.textContent || ""`);
const rowsOf = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(n => n.textContent)`);
const brief = () => open({ code: OWNER, stay: true });

await view(1280, false); await seed(ALL); await brief();
check("62 AC-2 no item chosen: the brief, not a text or a form", await ev(`!!document.querySelector('[data-view="brief"]') && !document.querySelector("#tForm, #tText")`));
check("62 the list's first row is the brief and is marked", await ev(`document.querySelector(".t-listcol .lk-li").dataset.key + "|" + document.querySelector(".lk-li.is-cur").dataset.key`) === "brief|brief");
check("62 the head names the next lesson", /Before the lesson.*\d+\/\d+ · in 4 days/.test(await bText()), await bText());
let w = await waits();
check("62 AC-3 one row and one button for each text and version 2", w.length === 2 && w.some(r => /Hos lægen: text to mark17 words · sent .*Mark text \| #t=past\/w$/.test(r)) && w.some(r => /Havnen: version 2.*came back .*Check version 2 \| #t=two\/v$/.test(r)), w);
check("62 AC-3 version 2: only what he must decide is counted", w.some(r => /2 marks for you to decide/.test(r)), w);
check("62 only the first button is yellow", await ev(`[...document.querySelectorAll('[data-view="brief"] .btn')].map(b => b.classList.contains("go")).join()`) === "true,false");
check("62 opening the brief opens no text", (await server()).every(l => !l.marks.w?.openedAt && !l.marks.v?.v2?.openedAt));
const nextRows = await rowsOf(".b-col:first-child .b-sec:last-child li");
check("62 AC-4 every task of the next lesson with its state, then the drills", JSON.stringify(nextRows.map(r => r.replace(/^(Done|Not done)/, ""))) === JSON.stringify(["Læs tekst 4 om byenDone", "Se videoen om byenDone", "Skriv om en weekend (150 ord)Nothing sent yet", "Lær 10 ord om transportNot done", "Forbered 5 spørgsmålNot done", "Øvelser (your drills)0 of 2 questions done"]), nextRows);
check("62 AC-4 and how many are done", /Next lesson: En weekend2 of 6 done/.test(await bText()), await bText());
const lateRows = await rowsOf(".b-late li");
check("62 AC-4 late: the open task of an earlier lesson, with the days", lateRows.length === 1 && /Hos lægen: Lær 8 ord om kroppen3 days late/.test(lateRows[0]), lateRows);
const drillRows = await ev(`[...document.querySelectorAll(".b-dr[href]")].map(a => a.closest("li").dataset.type + ":" + [...a.querySelectorAll(".b-num")].map(n => n.textContent).join("/")).join(" ")`);
check("62 AC-5 wrong/right per type equal the hand count, older than two weeks left out", drillRows === "5:2/2 1:3/0 6:1/2", drillRows);
check("62 AC-5 the types with no mistake share one line, and the total", /All right: Gender \(2\)/.test(await bText()) && /12 questions · the last two weeks/.test(await bText()), await bText());
check("62 AC-6 no repeated-mistakes row at all", !/again|Repeated/i.test(await bText()));
const bottom = `Math.ceil(document.querySelector('[data-view="brief"]').getBoundingClientRect().bottom + scrollY)`;
check("62 AC-7 the whole brief fits 1280 x 800", await ev(bottom) <= 800, await ev(bottom));
// the keyboard reaches every row, and the focus shows
const links = await ev(`document.querySelectorAll('[data-view="brief"] a[href]').length`), seen = new Set(), unseen = [];
await ev(`document.querySelector("#deskH").focus()`);
for (let i = 0; i < links; i++) { await key("Tab", 9); const f = await ev(`(a => ({ in: !!a.closest('[data-view="brief"]'), t: a.getAttribute("href") + a.textContent, o: getComputedStyle(a).outlineStyle }))(document.activeElement)`); if (f.in) seen.add(f.t); if (f.o === "none") unseen.push(f.t); }
check("62 AC-8 the keyboard reaches every row, with a visible focus", links >= 10 && seen.size === links && !unseen.length, { links, seen: seen.size, unseen });
for (const dark of [false, true]) {
  await view(1280, dark);
  const low = await ev(`(() => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgba = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data; };
    const lum = p => [0, 1, 2].map(i => p[i] / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], 0);
    const back = n => { for (; n; n = n.parentElement) { const v = getComputedStyle(n).backgroundColor; if (rgba(v)[3]) return rgba(v); } return rgba("#fff"); };
    return [...document.querySelectorAll('[data-view="brief"] *')].filter(n => !n.closest(".sr-only, .btn") && [...n.childNodes].some(t => t.nodeType === 3 && t.data.trim()))
      .map(n => { const a = lum(rgba(getComputedStyle(n).color)), b = lum(back(n)); return { t: n.textContent.slice(0, 30), r: Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 10) / 10 }; }).filter(x => x.r < 4.5); })()`);
  check(`62 AC-8 contrast at least 4.5:1, ${dark ? "dark" : "light"}`, Array.isArray(low) && low.length === 0, low);
  await shot(`62-brief-1280-${dark ? "dark" : "light"}`);
}
for (const dark of [false, true]) { await view(375, dark); await brief(); await layout(`62-brief-375-${dark ? "dark" : "light"}`); await shot(`62-brief-375-${dark ? "dark" : "light"}`); }
await view(1280, false);
noErrors("62");

// every row opens what it speaks about
const goes = async (sel, want) => { await brief(); await click(sel); await sleep(200); return (await ev(want)) === true; };
check("62 a waiting button opens its text", await goes('.b-wait a[href="#t=two/v"]', `!!document.querySelector("#tClose")`), await ev(`location.hash + " " + document.querySelector("#deskH")?.textContent`));
check("62 and the count there is the same", /2 for you to decide/.test(await text()), await text());
await click('.lk-li[data-key="brief"] a'); await sleep(200);
check("62 the list's row brings the brief back", await ev(`!!document.querySelector('[data-view="brief"]')`));
check("62 a late row opens its lesson", await goes(".b-late a", `document.querySelector("#deskH").textContent === "Hos lægen"`));
check("62 a drill row opens its type in the library", await goes('.b-dr[href]', `document.querySelector('[data-k="dtype-5"]')?.getAttribute("aria-pressed") === "true"`));

// a question he is typing in the library survives a drill row
await brief(); await click('.b-dr[href]'); await waitFor(`document.querySelector('[data-k="write"]')`); await click('[data-k="write"]'); await put("#tEd-q", "Min egen ___.");
await click('.lk-li[data-key="brief"] a'); await sleep(200); await click('.b-dr[href]'); await sleep(300);
check("62 a typed, unsaved question is still there after a drill row", await ev(`document.querySelector("#tEd-q")?.value`) === "Min egen ___.");

await seed([next]); await brief();
check("62 nothing waiting: it says so", /Nothing\. Every text is marked and sent back\./.test(await bText()) && (await waits()).length === 0 && !(await ev(`document.querySelector(".b-late")`)), await bText());
check("62 no drills in the period: it says so", /No drills done in this time\./.test(await bText()), await bText());
await seed([past]); await brief();
check("62 no next lesson: it says so, with New lesson", /No homework is set for a coming lesson\./.test(await bText()) && await ev(`!!document.querySelector('[data-view="brief"] a[href="#new"]')`), await bText());
await seed([]); await brief();
check("62 no lessons yet: the screen as before", await state() === "empty" && !(await ev(`document.querySelector('[data-view="brief"]')`)));
noErrors("62 states");

// the self-check, through the learner's own steps
await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ check: { allowed: true, marks: [{ type: 8, quote: "en hund" }, { type: 8, quote: "en kat" }] }, lessons: [{ id: "sc", date: inDays(3), topic: "Dyr", tasks: [{ id: "c", kind: "write", text: "Skriv om et dyr", goal: null, removed: false }] }] }) });
await asElev("draft", { text: CHECKED, rev: 0 }); await asElev("check.run", { rev: 1 }); await asElev("draft", { text: CHECKED.replace("en hund", "et hund"), rev: 1 }); await asElev("send", { rev: 2 });
await brief();
check("62 self-check: how many it counted and how many were changed", /Self-check.*Dyrchanged 1 of 2/.test(await bText()), await bText());
check("62 the self-check row opens the text", await goes('.b-plain', `/It counted 2 places; 1 was changed/.test(document.querySelector(".lk-selfcheck")?.textContent)`));
// the tab left open until another day: drawn again, and a text older than the two weeks is gone from Self-check
await brief(); await ev(`(() => { const R = Date; window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + 15 * 864e5); } static now() { return R.now() + 15 * 864e5; } }; document.dispatchEvent(new Event("visibilitychange")); })()`);
check("62 on a new day the brief is drawn again, without a text sent before the two weeks", await waitFor(`/Self-check.*Not used in this time/.test(document.querySelector('[data-view="brief"]').textContent)`), await bText());
noErrors("62 self-check");
}

// ── PD3-67: a lesson marked as done goes to the archive ────────────────────────────────
{
const done = (id, days) => ({ ...mk(id, inDays(days), { ticks: { [id + "w"]: true, [id + "r"]: true }, texts: {} }) });
const many = [done("next", 3), done("e1", -4), done("e2", -11), ...Array.from({ length: 10 }, (_, i) => ({ ...done("old" + i, -20 - 7 * i), archived: true }))];
const list = () => ev(`[...document.querySelectorAll(".t-listcol .lk-li[data-key]")].filter(li => li.checkVisibility({ contentVisibilityAuto: true })).map(li => li.dataset.key).join()`);
const arch = () => ev(`(() => { const d = document.querySelector(".t-arch"); return d ? d.querySelector("summary").textContent + "|" + d.open : ""; })()`);
await view(1280, false); await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await seed(many); await open({ code: OWNER, stay: true });
check("67 AC-8 the lessons stored before are in the list, the archive is closed", await arch() === "Archive (10)|false" && (await list()) === "brief,next,e1,e2", [await arch(), await list()]);
check("67 AC-6 Give drills is on the screen without scrolling", await ev(`scrollY === 0 && document.querySelector(".t-give").getBoundingClientRect().bottom <= innerHeight`), await ev(`document.querySelector(".t-give").getBoundingClientRect().bottom`));
await open({ code: OWNER, hash: "#l=e1" });
await click('[data-k="archive"]'); await sleep(900);
check("67 AC-1 a finished lesson goes to the archive at once", (await server()).find(l => l.id === "e1").archived === true && await arch() === "Archive (11)|false" && (await list()) === "brief,next,e2", [await arch(), await list()]);
check("67 and it is said, with the way back", await ev(`document.querySelector("#tMsg").textContent + "|" + document.querySelector('[data-k="archive"]').textContent`) === "In the archive, at the end of the list.|Move back to lessons");
await open({ code: OWNER, stay: true });
check("67 AC-2 still there after a reload", await arch() === "Archive (11)|false" && !(await list()).includes("e1"));
await click(".t-arch summary"); await click('.t-arch [data-key="e1"] a'); await sleep(300);
check("67 AC-3 it opens with its tasks", await ev(`document.querySelectorAll(".lk-desk .lk-task").length`) === 2);
await click('[data-k="archive"]'); await sleep(900);
check("67 AC-3 and moves back", !(await server()).find(l => l.id === "e1").archived && (await list()).split(",").includes("e1") && await arch() === "Archive (10)|true", [await arch(), await list()]);

const open67 = mk("late", inDays(-3), { ticks: {}, texts: {} });
await seed([open67, done("next", 3)]); await open({ code: OWNER, hash: "#l=late" });
await click('[data-k="archive"]'); await sleep(200);
check("67 AC-5 with tasks not done it says so and asks", /^2 tasks not done\. Mark as done\?/.test(await ev(`document.querySelector(".t-done .t-ask").textContent`)) && !(await server()).find(l => l.id === "late").archived);
await click(".t-done .btn.quiet"); await sleep(200);
check("67 AC-5 Keep it here keeps it", !!(await ev(`!!document.querySelector('[data-k="archive"]')`)) && !(await server()).find(l => l.id === "late").archived);
await click('[data-k="archive"]'); await click("#tDoneYes"); await sleep(900);
check("67 AC-5 Move it anyway moves it", (await server()).find(l => l.id === "late").archived === true);

const waits = { ...mk("w", inDays(-3), { ticks: { wr: true }, texts: { ww: { v1: textAt(SENT, at(-1)), v2: null } } }), archived: true };
await seed([waits, done("next", 3)]); await open({ code: OWNER, stay: true });
check("67 AC-4 a text in an archived lesson still waits, and the brief says where it is", (await list()).includes("t=w/ww") && /in the archive/.test(await ev(`document.querySelector(".b-wait").textContent`)) && await ev(`!document.querySelector(".b-late")`), [await list()]);
await open({ code: OWNER, hash: "#l=w" });
await click('[data-k="archive"]'); await sleep(900);
check("67 moving back asks nothing", !(await server()).find(l => l.id === "w").archived);
await click('[data-k="archive"]'); await sleep(200);
check("67 AC-5 and marking it done says a text waits", /^A text waits for you\. Mark as done\?/.test(await ev(`document.querySelector(".t-done .t-ask").textContent`)));

// put away, coming or marked: not the next lesson, and no "Sent back" row
const ahead = { ...done("ahead", 2), archived: true };
const marked = { ...mk("m", inDays(-3), { ticks: {}, texts: { mw: { v1: textAt(SENT, at(-2)), v2: null } } }), archived: true };
marked.marks = { mw: { rev: 1, openedAt: at(-1), sentBackAt: at(-1), overall: "Fint.", items: [], v2: { openedAt: null, decisions: {}, comment: "", closedAt: null } } };
await seed([ahead, done("later", 9), marked]); await open({ code: OWNER, stay: true });
check("67 an archived coming lesson is not the next lesson", await ev(`(() => { const t = document.querySelector(".b-desk").textContent; return t.includes("Next lesson: Rejsen later") && !t.includes("Rejsen ahead"); })()`));
check("67 AC-4 nothing from the archive is listed as late", await ev(`!document.querySelector(".b-late")`));
check("67 and its marked text has no row under Sent back", !(await list()).includes("t=m/mw"), await list());
await open({ code: OWNER, hash: "#drills" });
check("67 drills go to the later lesson", /Rejsen later/.test(await ev(`document.querySelector(".lk-desk").textContent`)) && !/Rejsen ahead/.test(await ev(`document.querySelector(".lk-desk").textContent`)));
await open({ code: OWNER, hash: "#l=m" });
check("67 its text still opens from the lesson, and nothing reads as late", await ev(`!!document.querySelector('.lk-desk a[href="#t=m/mw"]') && !/late/.test(document.querySelector(".lk-desk .lk-dh").textContent)`));

await each("67-archive", async n => { await seed(many); await open({ code: OWNER, hash: "#l=e1" }); await layout(n); await shot(n); });
await send("Emulation.setDeviceMetricsOverride", { width: 768, height: 900, deviceScaleFactor: 1, mobile: false });
await seed(many); await open({ code: OWNER, hash: "#l=e1" });
await click(".lk-all"); await click(".t-arch summary"); await sleep(200);
check("67 at 768 the archive is reached through All lessons", await ev(`document.querySelector('.t-arch [data-key="old0"]').offsetParent !== null`));
await view(1280, false);
}

// ── PD3-61: the teacher sees the same mistakes in English, and the repeated ones in the brief ──
{
const fixture = JSON.parse(readFileSync(path.join(siteRoot, "src/fixtures/lektier-stats.sample.json"), "utf8"));
await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify(fixture) });
await open({ code: OWNER, stay: true });
const brief = await ev(`[...document.querySelectorAll(".b-rep")].map(n => n.textContent).join("|")`);
check("61 the brief shows what was written again", /tilfreds for.*in 2 texts/.test(brief) && !/hus/.test(brief), brief);
await click(".b-rep"); await waitFor(`document.querySelector(".st")`);
const bars = await ev(`[...document.querySelectorAll('[data-stats="types"] li')].map(li => li.dataset.type + ":" + li.querySelector("b").textContent).join(" ")`);
check("61 AC-9 the same numbers as the learner's page", bars === "6:3 8:2 5:1 7:1", bars);
check("61 AC-9 in English, from a row in the Lessons column", await ev(`/Words that come back/.test(document.querySelector(".st").textContent) && !document.querySelector(".st .bi") && document.querySelector('[data-key="stats"]').getAttribute("aria-current") === "true"`));
await shot("61-stats-teacher");
await each("61-stats", async n => {
  await open({ code: OWNER, hash: "#stats" }); await waitFor(`document.querySelector(".st")`);
  await ev(`document.querySelectorAll(".st details").forEach(d => d.open = true)`); await layout(n); await shot(n);
});
await each("61-brief", async n => { await open({ code: OWNER, stay: true }); await waitFor(`document.querySelector(".b-rep")`);
  // the brief's rows are under 44 px with a mouse (PD3-62), so the size check is for the phone widths
  if (n.includes("-375-")) await layout(n); else check(n + ": no sideways scroll", await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await shot(n); });
await fetch(MOCK + "__reset", { method: "POST", body: JSON.stringify({ lessons: [fixture.lessons[2]] }) });
await open({ code: OWNER, stay: true });
check("61 AC-6 nothing repeated: no row in the brief", await ev(`!!document.querySelector('[data-view="brief"]') && !document.querySelector(".b-rep")`));
}

console.log(failures ? `\n${failures} FAIL` : "\nall ok");
cleanup(); process.exit(failures ? 1 : 0);
