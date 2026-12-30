// Whole-page test for index.html ("I dag": exam countdown, four doors, last-practised dates), headless Chrome over CDP
// (Node 22+), same harness as test-oral.mjs.
//   node src/scripts/test-index.mjs [path-to-index.html] [scratch-dir] [port]
// Covers: the page order and exact words, the countdown and its "Ret datoer" form (storage key pd3.idag.v1), "Sidst øvet" read
// from pd3.oral.v1 and the Guidet læring keys, the "I dag" mark and its tie rule, broken or old stored data, Skriv opens, links,
// the tier progress and word groups below the doors, the five-link top bar on every page (marking, 375 px fit, Skriv/Læs into their doors, the dropped pages still load), the language switch in place, English at
// load, the "Kan udenad" ring of Ord & Fraser (compared with ord-fraser.html's own plan and list), and layout at 375/768/1024/1280 px in light and dark. Prints one "ok"/"FAIL" line per check, writes screenshots into the
// scratch dir, counts console errors as failures. Exit code 1 on any failure. Chrome is always muted and always killed.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const pagePath = path.resolve(process.argv[2] || path.resolve(here, "../../index.html"));
const page = "file://" + pagePath;
const siteRoot = path.dirname(pagePath);
const out = process.argv[3] || path.join(tmpdir(), "index-test");
const port = process.argv[4] || "9365";
mkdirSync(out, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));

// never drive somebody else's Chrome: if anything already answers on the port, stop before launching
if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) {
  console.log(`port ${port} in use: another Chrome is listening there. Free it or pass another port. Nothing was run.`);
  process.exit(2);
}
const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
process.on("exit", () => { try { chrome.kill(); } catch { /* already gone */ } });
setTimeout(() => { console.log("SAFETY TIMEOUT"); try { chrome.kill(); } catch { /* ignore */ } process.exit(2); }, 900000);

let tabs;
for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = {}; const consoleErrors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") consoleErrors.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") consoleErrors.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") consoleErrors.push("log: " + d.params.entry.text.slice(0, 300) + " " + (d.params.entry.url || ""));
  if (pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
};
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || "").slice(0, 300);
  return r.result.result.value;
};
let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 260) : ""));
};
const shotFull = async name => {
  await ev(`document.body.classList.add("shot"); 1`);
  const h = await ev(`Math.ceil(document.documentElement.scrollHeight)`), w = await ev(`window.innerWidth`);
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 16000), scale: 1 } });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
  await ev(`document.body.classList.remove("shot"); 1`);
};
const waitFor = async (expr, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(`!!(${expr})`) === true) return true; await sleep(80); }
  return false;
};
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");

// ── helpers ──────────────────────────────────────────────────────────────────────────
let visited = false;
/** open `file` (default index.html) with localStorage replaced by `seed` (key → value; strings are stored as they are,
    anything else as JSON), in a viewport, a colour scheme and a language */
async function load(seed = {}, { width = 1280, dark = false, lang = "da", file = "index.html" } = {}) {
  await send("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 812 : 900, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  const url = "file://" + path.join(siteRoot, file);
  if (!visited) { await send("Page.navigate", { url }); await sleep(400); visited = true; }
  await ev(`try { sessionStorage.clear(); } catch (e) {} 1`);
  const entries = Object.entries({ "pd3.theme": dark ? "dark" : "light", "pd3.lang": lang, ...seed })
    .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
  await ev(`try { localStorage.clear(); for (const [k, v] of ${JSON.stringify(entries)}) localStorage.setItem(k, v); } catch (e) {} 1`);
  await send("Page.navigate", { url: "about:blank" }); await sleep(40);
  await send("Page.navigate", { url });
  await waitFor(file === "index.html" ? `document.querySelectorAll("#doors .door").length === 4` : `document.querySelector(".nav")`, 6000);
  await sleep(150);
}
const DOORS = `[...document.querySelectorAll("#doors .door")].map(s => ({ k: s.dataset.door, title: (s.querySelector("h2 .da") || {}).textContent, todo: ((s.querySelector("p.todo") || {}).textContent || "").trim().length > 0,
  seen: (s.querySelector("p.seen") || {}).textContent, date: (s.querySelector("p.seen") || {}).dataset.date, today: s.classList.contains("today"), mark: (s.querySelector(".mark") || {}).textContent || null }))`;
const doors = () => ev(DOORS);
const marked = ds => ds.filter(d => d.today).map(d => d.k).join(",");
const TILES = `[...document.querySelectorAll("#cd .cdtile")].map(t => ({ k: t.dataset.cd, lbl: t.querySelector(".lbl").textContent, v: t.querySelector(".cdv").textContent, d: t.querySelector(".cdd").textContent, days: t.dataset.days }))`;
const tiles = () => ev(TILES);
const addDays = n => ev(`(() => { const d = new Date(); d.setDate(d.getDate() + (${n})); const p = x => String(x).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })()`);
const fmt = s => { const [y, m, d] = s.split("-").map(Number); return `${d}.${m}.${y}`; };
const ORAL = (...dates) => ({ "q1": { ratings: dates.map(d => ({ d, r: 2 })) } });
const ORD = (...dates) => ({ cards: { c1: { history: dates.map(d => [d, 5]) }, c2: { history: [] } } });
const NEVER = "Sidst øvet: aldrig";
const errsFrom = n => consoleErrors.slice(n);
const TITLES = { mundtlig: "Mundtlig", skriv: "Skriv", laes: "Læs", ord: "Ord" };
/** the line under the countdown band names the marked door and links to its id */
const lineFor = async ds => {
  const k = marked(ds), l = await ev(`(() => { const a = document.querySelector("#todayline a"); return a ? { da: a.querySelector(".da").textContent, href: a.getAttribute("href"), target: !!document.getElementById((a.getAttribute("href") || "").slice(1)), n: document.querySelectorAll("#todayline a").length } : null; })()`);
  return { ok: !!l && l.da === `I dag: ${TITLES[k]} ↓` && l.href === "#door-" + k && l.target === true && l.n === 1, k, l };
};
const lineCheck = async (name, ds) => { const r = await lineFor(ds); check(name + ": the I dag line names the marked door and links to it", r.ok, r); };
/** an action's own text, without the hidden "opens in a new tab" note */
const ACTS = `[...document.querySelectorAll("#doors .acts a")].map(a => [...a.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("")).join("|")`;
// no bare "2B" in the visible text (PD3-7): a 2B must say which drill ("Læsning 2B", "Skriv 2B") or which exam part ("delprøve 2B")
const BARE_2B = String.raw`/(?<![\p{L}\d])(?<!Læsning |LÆSNING |Reading |READING |Skriv |Writing |Delprøve |delprøve |Læseforståelse |part |Part |· )2B(?!\d)/u`;
const BARE_2B_HITS = `(()=>{ const out=[]; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); for(let n;(n=w.nextNode());){ const e=n.parentElement; if(!e||e.closest("script,style")) continue; out.push(n.nodeValue); } const s=out.join(" "), r=${BARE_2B}, m=[]; for (const x of s.matchAll(new RegExp(r.source, "gu"))) m.push(s.slice(Math.max(0, x.index-30), x.index+12)); return m; })()`;

// ── T-1 empty storage ────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  check("T-1 h1 is I dag", await ev(`document.querySelector("h1").textContent`) === "I dag");
  check("T-1 title and nav label", await ev(`document.title`) === "I dag · PD3" && await ev(`document.querySelector(".nav a").textContent`) === "I dag");
  check("T-1 countdown band before doors", await ev(`(() => { const a = document.querySelector("#cd"), b = document.querySelector("#doors"); return !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); })()`) === true);
  const ds = await doors();
  check("T-1 four doors in order", ds.map(d => d.k).join(",") === "mundtlig,skriv,laes,ord", ds.map(d => d.k));
  check("T-1 titles", ds.map(d => d.title).join(",") === "Mundtlig,Skriv,Læs,Ord", ds.map(d => d.title));
  check("T-1 every door has a today line", ds.every(d => d.todo));
  check("T-1 every door says aldrig, data-date empty", ds.every(d => d.seen === NEVER && d.date === ""), ds.map(d => d.seen));
  const ts = await tiles();
  check("T-1 two tiles: Skriftlig prøve, Mundtlig prøve, Dato ikke sat", ts.length === 2 && ts[0].lbl === "Skriftlig prøve" && ts[1].lbl === "Mundtlig prøve" && ts.every(t => t.v === "Dato ikke sat" && t.days === ""), ts);
  check("T-1 only Mundtlig is marked I dag", marked(ds) === "mundtlig" && ds.filter(d => d.mark).length === 1 && ds[0].mark === "I dag", ds.map(d => d.mark));
  check("T-1 mark has an explaining title", await ev(`document.querySelector(".mark").title`) === "Det er længst siden, du har øvet her – start her i dag.");
  await lineCheck("T-1", ds);
  check("T-1 the I dag line sits directly after the head (title and countdown stubs)", await ev(`document.querySelector(".head").nextElementSibling.id === "todayline" && !!document.querySelector(".head #cd") && !!document.querySelector(".head .top h1")`) === true);
  check("T-1 lead sentence", await ev(`document.querySelector(".top > p").textContent`) === "Fire områder. Start med det, der er markeret »I\u00a0dag« – det er længst siden, du har øvet det.");   // no-break space keeps »I dag« together
  check("T-1 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-2 seeded dates from every source ───────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({
    "pd3.oral.v1": ORAL("2026-11-28", "2026-12-01"),
    "pd3-assisted-learning:progress:v1": ORD("2026-12-02", "2026-12-05", "2026-11-01"),
    "pd3-assisted-learning:l2b:v1": { last: ["2026-11-20", 3], scores: {}, sets: {} },
    "pd3-assisted-learning:mock:v1": { scores: [["2026-11-25", 4]], mine: {} },
    "pd3.idag.v1": { skriv: ["2026-12-10"] },
  });
  const ds = await doors();
  check("T-2 seen dates (d.m.yyyy) with data-date", ds.map(d => d.seen).join("|") === "Sidst øvet: 1.12.2026|Sidst øvet: 10.12.2026|Sidst øvet: 25.11.2026|Sidst øvet: 5.12.2026"
    && ds.map(d => d.date).join(",") === "2026-12-01,2026-12-10,2026-11-25,2026-12-05", ds.map(d => d.seen));
  check("T-2 only Læs is marked", marked(ds) === "laes" && ds.filter(d => d.mark).length === 1, marked(ds));
  await lineCheck("T-2", ds);
  check("T-2 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-3 each source alone ────────────────────────────────────────────────────────────
{
  const base = { "pd3.oral.v1": ORAL("2026-12-01"), "pd3-assisted-learning:progress:v1": ORD("2026-12-02"), "pd3.idag.v1": { skriv: ["2026-12-03"] } };
  await load({ ...base, "pd3-assisted-learning:l2b:v1": { sets: { s1: ["x", 2, "2026-11-10"] } } });
  let ds = await doors();
  check("T-3 only L2B sets entry gives Læs its date", ds[2].date === "2026-11-10" && marked(ds) === "laes", ds.map(d => d.date));
  await load({ ...base, "pd3-assisted-learning:l2b:v1": { scores: { easy: [["2026-11-09", 5]] } } });
  ds = await doors();
  check("T-3 only L2B scores entry gives Læs its date", ds[2].date === "2026-11-09", ds.map(d => d.date));
  await load({ ...base, "pd3-assisted-learning:mock:v1": { mine: { g1: [["2026-11-08", 7]] } } });
  ds = await doors();
  check("T-3 only mock.mine entry gives Læs its date", ds[2].date === "2026-11-08" && marked(ds) === "laes", ds.map(d => d.date));
  await lineCheck("T-3 Læs", ds);
  await load({ "pd3.oral.v1": ORAL("2026-12-01"), "pd3-assisted-learning:progress:v1": ORD("2026-12-02"), "pd3-assisted-learning:l2b:v1": { last: ["2026-12-03", 1] } });
  ds = await doors();
  check("T-3 Skriv never practised while the others are dated: Skriv marked", marked(ds) === "skriv" && ds[1].seen === NEVER, marked(ds));
  await lineCheck("T-3 Skriv", ds);
}

// ── T-4 ties ─────────────────────────────────────────────────────────────────────────
{
  await load({ "pd3.oral.v1": ORAL("2026-11-01"), "pd3-assisted-learning:progress:v1": ORD("2026-11-01"), "pd3-assisted-learning:l2b:v1": { last: ["2026-12-01", 1] }, "pd3.idag.v1": { skriv: ["2026-12-02"] } });
  let ds = await doors();
  check("T-4 Mundtlig and Ord tie on the oldest date: Mundtlig", marked(ds) === "mundtlig" && ds.filter(d => d.today).length === 1, marked(ds));
  await lineCheck("T-4 tie", ds);
  await load({ "pd3.oral.v1": ORAL("2026-12-01"), "pd3-assisted-learning:progress:v1": ORD("2026-12-02") });
  ds = await doors();
  check("T-4 Skriv and Læs both never: Skriv", marked(ds) === "skriv" && ds.filter(d => d.today).length === 1, marked(ds));
  await load({ "pd3.oral.v1": ORAL("2026-12-01"), "pd3.idag.v1": { skriv: ["2026-12-01"] }, "pd3-assisted-learning:l2b:v1": { last: ["2026-12-01", 1] } });
  ds = await doors();
  check("T-4 Ord never, others dated: Ord", marked(ds) === "ord", marked(ds));
  await lineCheck("T-4 Ord", ds);
  await load({ "pd3.oral.v1": ORAL("2026-12-01"), "pd3.idag.v1": { skriv: ["2026-12-01"] }, "pd3-assisted-learning:l2b:v1": { last: ["2026-12-01", 1] }, "pd3-assisted-learning:progress:v1": ORD("2026-12-01") });
  ds = await doors();
  check("T-4 all four on the same date: Mundtlig", marked(ds) === "mundtlig", marked(ds));
}

// ── T-5 broken storage ───────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const KEYS = ["pd3.oral.v1", "pd3-assisted-learning:progress:v1", "pd3-assisted-learning:l2b:v1", "pd3-assisted-learning:mock:v1", "pd3.idag.v1"];
  const cases = [];
  for (const k of KEYS) { cases.push([`${k} = null`, { [k]: "null" }]); cases.push([`${k} = 5`, { [k]: "5" }]); }
  cases.push(["oral = \"x\"", { "pd3.oral.v1": JSON.stringify("x") }]);
  cases.push(["oral = { a: null, b: { ratings: \"no\" } }", { "pd3.oral.v1": { a: null, b: { ratings: "no" } } }]);
  cases.push(["progress cards = []", { "pd3-assisted-learning:progress:v1": { cards: [] } }]);
  cases.push(["l2b.last = \"x\"", { "pd3-assisted-learning:l2b:v1": { last: "x" } }]);
  cases.push(["mock = scores [[\"x\"]], mine g = \"no\"", { "pd3-assisted-learning:mock:v1": { scores: [["x"]], mine: { g: "no" } } }]);
  cases.push(["idag = []", { "pd3.idag.v1": [] }]);
  cases.push(["idag.written = 2027-02-30", { "pd3.idag.v1": { written: "2027-02-30" } }]);
  cases.push(["idag.skriv = 7", { "pd3.idag.v1": { skriv: 7 } }]);
  cases.push(["unparseable JSON in oral", { "pd3.oral.v1": "{not json" }]);
  for (const [name, seed] of cases) {
    const before = consoleErrors.length;
    await load(seed);
    const ds = await doors(), ts = await tiles();
    check(`T-5 broken: ${name}`, ds.length === 4 && ds.every(d => d.seen === NEVER && d.date === "") && ts.every(t => t.v === "Dato ikke sat") && errsFrom(before).length === 0,
      { seen: ds.map(d => d.seen), tiles: ts.map(t => t.v), errors: errsFrom(before).slice(0, 2) });
  }
  // saving a date over a stored [] gives a real object, and the date is still there after a reload
  await load({ "pd3.idag.v1": [] });
  const d30 = await addDays(30);
  await ev(`document.querySelector("#cdEdit").click(); 1`);
  await ev(`(() => { const i = document.querySelector("#cdWritten"); i.value = ${JSON.stringify(d30)}; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#cdSave").click(); return 1; })()`);
  await sleep(100);
  const stored = await ev(`JSON.parse(localStorage.getItem("pd3.idag.v1"))`);
  check("T-5 saving over a stored [] writes an object with the date", stored && !Array.isArray(stored) && stored.written === d30, stored);
  await load({ "pd3.idag.v1": stored });
  const ts = await tiles();
  check("T-5 the saved date survives a reload", ts[0].d === fmt(d30), ts[0]);
  check("T-5 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-6 countdown ────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  for (const [wDays, oDays, wv, ov] of [[10, 1, "10 dage", "1 dag"], [0, -1, "I dag", "Datoen er passeret"]]) {
    const w = await addDays(wDays), o = await addDays(oDays);
    await load({ "pd3.idag.v1": { written: w, oral: o } });
    const ts = await tiles();
    check(`T-6 countdown ${wDays}/${oDays}`, ts[0].v === wv && ts[0].d === fmt(w) && ts[0].days === String(wDays) && ts[1].v === ov && ts[1].d === fmt(o) && ts[1].days === String(oDays), ts);
  }
  check("T-6 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-7 "Ret datoer" ─────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  const d30 = await addDays(30), d45 = await addDays(45);
  check("T-7 form closed at first", await ev(`document.querySelector("#cdForm").hidden`) === true && await ev(`document.querySelector("#cdEdit").getAttribute("aria-expanded")`) === "false");
  await ev(`document.querySelector("#cdEdit").click(); 1`);
  check("T-7 form opens with two empty date fields", await ev(`(() => { const f = document.querySelector("#cdForm"); const a = f.querySelector("#cdWritten"), b = f.querySelector("#cdOral"); return !f.hidden && a.type === "date" && b.type === "date" && a.value === "" && b.value === "" && document.querySelector("#cdEdit").getAttribute("aria-expanded") === "true"; })()`) === true);
  const setSave = (w, o) => ev(`(() => { for (const [id, v] of [["#cdWritten", ${JSON.stringify(w)}], ["#cdOral", ${JSON.stringify(o)}]]) { const i = document.querySelector(id); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); } document.querySelector("#cdSave").click(); return 1; })()`);
  await setSave(d30, d45); await sleep(100);
  const ts = await tiles();
  check("T-7 save: tiles show days and date", ts[0].v === "30 dage" && ts[0].d === fmt(d30) && ts[1].v === "45 dage" && ts[1].d === fmt(d45), ts);
  check("T-7 save: stored, form closed, focus on Ret datoer", await ev(`(() => { const s = JSON.parse(localStorage.getItem("pd3.idag.v1")); return s.written === ${JSON.stringify(d30)} && s.oral === ${JSON.stringify(d45)} && document.querySelector("#cdForm").hidden && document.activeElement.id === "cdEdit"; })()`) === true);
  await load({ "pd3.idag.v1": { written: d30, oral: d45 } });
  check("T-7 reload keeps the dates", (await tiles())[0].d === fmt(d30));
  await ev(`document.querySelector("#cdEdit").click(); 1`);
  check("T-7 reopened form is filled from storage", await ev(`document.querySelector("#cdWritten").value`) === d30);
  await setSave("", d45); await sleep(100);
  const ts2 = await tiles();
  check("T-7 emptying a field brings back Dato ikke sat", ts2[0].v === "Dato ikke sat" && ts2[0].d === "" && ts2[0].days === "" && ts2[1].v === "45 dage", ts2);
  const raw = await ev(`localStorage.getItem("pd3.idag.v1")`);
  await ev(`document.querySelector("#cdEdit").click(); 1`);
  await ev(`(() => { const i = document.querySelector("#cdWritten"); i.value = ${JSON.stringify(d30)}; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#cdCancel").click(); return 1; })()`);
  check("T-7 Cancel leaves storage unchanged and closes", await ev(`localStorage.getItem("pd3.idag.v1")`) === raw && await ev(`document.querySelector("#cdForm").hidden`) === true && (await tiles())[0].v === "Dato ikke sat");
  await ev(`document.querySelector("#cdEdit").click(); 1`);
  await ev(`(() => { const i = document.querySelector("#cdWritten"); i.value = ${JSON.stringify(d30)}; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return 1; })()`);
  check("T-7 Escape leaves storage unchanged and closes", await ev(`localStorage.getItem("pd3.idag.v1")`) === raw && await ev(`document.querySelector("#cdForm").hidden`) === true);
  check("T-7 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-8 Skriv opens ──────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({ "pd3.oral.v1": ORAL("2026-12-01"), "pd3-assisted-learning:progress:v1": ORD("2026-12-02"), "pd3-assisted-learning:l2b:v1": { last: ["2026-12-03", 1] } });
  const today = await addDays(0);
  await ev(`for (const t of ["click", "auxclick"]) document.addEventListener(t, e => e.preventDefault(), true); 1`);   // no tab may open to claude.ai
  const same = await ev(`(() => { const a = document.querySelector('a[data-open="svar"]'); window.__a = a; a.click(); return a.isConnected && document.querySelector('a[data-open="svar"]') === a; })()`);
  check("T-8 the clicked link is still the same connected element right after the click", same === true);
  await sleep(150);
  check("T-8 same element after a tick", await ev(`document.querySelector('a[data-open="svar"]') === window.__a && window.__a.isConnected`) === true);
  let ds = await doors();
  check("T-8 Skriv shows today and one entry stored", ds[1].date === today && ds[1].seen === "Sidst øvet: " + fmt(today) && await ev(`JSON.parse(localStorage.getItem("pd3.idag.v1")).skriv.length`) === 1, ds[1]);
  check("T-8 the mark moved off Skriv", marked(ds) !== "skriv", marked(ds));
  await lineCheck("T-8 after the Skriv click", ds);
  check("T-8 both drill links carry a hidden new-tab note", await ev(`[...document.querySelectorAll("a[data-open]")].every(a => a.querySelector(".sr-only") && /åbner i en ny fane/.test(a.querySelector(".sr-only").textContent))`) === true);
  await ev(`document.querySelector('a[data-open="2b"]').dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true })); 1`);
  await sleep(100);
  check("T-8 middle click on the Skriv 2B link adds an entry", await ev(`JSON.parse(localStorage.getItem("pd3.idag.v1")).skriv.length`) === 2);
  await ev(`document.querySelector('a[data-open="2b"]').dispatchEvent(new MouseEvent("auxclick", { button: 2, bubbles: true, cancelable: true })); 1`);
  await sleep(60);
  check("T-8 right button does not count", await ev(`JSON.parse(localStorage.getItem("pd3.idag.v1")).skriv.length`) === 2);
  check("T-8 the door says it counts opens from here", /Tæller, når du åbner en træner herfra\./.test(await ev(`document.querySelector('[data-door="skriv"]').textContent`)));
  check("T-8 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-9 links ────────────────────────────────────────────────────────────────────────
{
  await load();
  const links = await ev(`[...document.querySelectorAll("#doors a")].map(a => [a.closest(".door").dataset.door, a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")])`);
  const want = [["mundtlig", "mundtlig.html"], ["mundtlig", "praesentation.html"], ["skriv", "https://claude.ai/artifact/3apW5Lj8X4m1uoGqupfNCX"], ["skriv", "https://claude.ai/artifact/SXEFENpnAmgsepgXqPA3py"], ["laes", "assisted-learning.html#l2b"], ["ord", "assisted-learning.html"]];
  check("T-9 six actions with the exact hrefs", JSON.stringify(links.map(l => [l[0], l[1]])) === JSON.stringify(want), links);
  check("T-9 claude.ai links open in a new tab with noopener", links.filter(l => l[1].startsWith("https://")).every(l => l[2] === "_blank" && /noopener/.test(l[3] || "")) && links.filter(l => !l[1].startsWith("https://")).every(l => !l[2]), links);
  check("T-9 target pages exist next to index.html", existsSync(path.join(siteRoot, "mundtlig.html")) && existsSync(path.join(siteRoot, "praesentation.html")) && existsSync(path.join(siteRoot, "assisted-learning.html")));
  const txt = await ev(`Object.fromEntries([...document.querySelectorAll("#doors .door")].map(s => [s.dataset.door, s.textContent]))`);
  check("T-9 coach lines on Skriv and Læs", /\/pd3-coach mail · essay/.test(txt.skriv) && /\/pd3-coach l1 · l2a/.test(txt.laes));
  check("T-9 action texts", await ev(ACTS) === "Øv mundtlig|Delprøve 1: præsentation|Svar-træner ↗|Skriv 2B ↗|Læsning 2B|Gentag i Guidet læring");
  const skrivLine = await ev(`[document.querySelector('[data-door="skriv"] .todo .da').textContent, document.querySelector('[data-door="skriv"] .todo .en').textContent]`);
  check("T-9 Skriv line names both drills", skrivLine[0] === "5 minutter med Svar-træneren, så en kommentar til punkt 2 i Skriv 2B." && skrivLine[1] === "5 minutes in Svar-træner, then a comment on bullet 2 in Skriv 2B.", skrivLine);
  check("T-9 no bare 2B on the page (Danish)", (await ev(BARE_2B_HITS)).length === 0, await ev(BARE_2B_HITS));
}

// ── T-10 refresh without reload ──────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({ "pd3.oral.v1": {}, "pd3-assisted-learning:progress:v1": ORD("2026-11-03"), "pd3-assisted-learning:l2b:v1": { last: ["2026-11-02", 1] }, "pd3.idag.v1": { skriv: ["2026-11-01"] } });
  let ds = await doors();
  check("T-10 start: Mundtlig (never) is marked", marked(ds) === "mundtlig", marked(ds));
  await ev(`window.__m = 1; localStorage.setItem("pd3.oral.v1", ${JSON.stringify(JSON.stringify(ORAL("2026-12-01")))}); window.dispatchEvent(new Event("pageshow")); 1`);
  await sleep(100);
  ds = await doors();
  check("T-10 pageshow: Mundtlig date and the mark update", ds[0].date === "2026-12-01" && marked(ds) === "skriv" && await ev(`window.__m`) === 1, { d: ds[0].date, m: marked(ds) });
  await lineCheck("T-10 after pageshow", ds);
  await ev(`localStorage.setItem("pd3.oral.v1", ${JSON.stringify(JSON.stringify(ORAL("2026-10-01")))}); document.dispatchEvent(new Event("visibilitychange")); 1`);
  await sleep(100);
  ds = await doors();
  check("T-10 visibilitychange: Mundtlig date and the mark update", ds[0].date === "2026-10-01" && marked(ds) === "mundtlig", { d: ds[0].date, m: marked(ds) });
  await lineCheck("T-10 after visibilitychange", ds);
  check("T-10 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-11 progress and groups below the doors ─────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  check("T-11 progress has 4 items, groups have tier labels and rows", await ev(`document.querySelectorAll("#progress .m").length === 4 && document.querySelectorAll("#groups .tierlabel").length === 3 && document.querySelectorAll("#groups .glist .row").length > 10`) === true);
  check("T-11 Flere sider: exactly three cards", JSON.stringify(await ev(`[...document.querySelectorAll("#more .go a")].map(a => a.getAttribute("href"))`)) === JSON.stringify(["study-sheet.html", "flashcards.html#learn", "flashcards.html#test"]));
  check("T-11 order doors, more, progress, groups", await ev(`(() => { const ids = ["#doors", "#more", "#progress", "#groups"].map(s => document.querySelector(s)); return ids.every((n, i) => i === 0 || (ids[i - 1].compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)); })()`) === true);
  check("T-11 intro sentence under Dit fremskridt", /ord fra \d+ prøver/.test(await ev(`document.querySelector("#intro").textContent`)));
  check("T-11 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

/** WCAG contrast of two computed rgb()/rgba() colours (page side helper is rebuilt in the test) */
const contrastJS = `((a, b) => { const p = c => c.match(/[\\d.]+/g).slice(0, 3).map(Number), L = c => { const [r, g, bl] = p(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * bl; }; const x = L(a), y = L(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); })`;
// ── T-12 the five-link top bar on every page (T-I12) ────────────────────────────────
const NAV5 = `(async () => { await document.fonts.ready; const n = document.querySelector(".nav"), as = [...n.querySelectorAll("a")], r = n.getBoundingClientRect();
  return { t: as.map(a => a.textContent.trim()).join("|"), h: as.map(a => a.getAttribute("href")).join("|"), cur: as.map(a => a.getAttribute("aria-current") || "").join("|"),
    oneRow: new Set(as.map(a => Math.round(a.getBoundingClientRect().top))).size === 1,
    fits: innerWidth <= 640   // phone: the bar is fixed to the bottom, every link inside the viewport and at least 44 px high (PD3-26)
      ? getComputedStyle(n).position === "fixed" && Math.abs(r.bottom - innerHeight) <= 1 && as.every(a => { const q = a.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.height >= 44; })
      : n.scrollWidth <= n.clientWidth && Math.max(...as.map(a => a.getBoundingClientRect().right)) <= r.right - 28 }; })()`;
const NAV_DA = "I dag|Mundtlig|Skriv|Læs|Ord", NAV_EN = "Today|Oral|Write|Read|Words";
const NAV_HREFS = "index.html|mundtlig.html|index.html#door-skriv|index.html#door-laes|ord-fraser.html";
{
  const e0 = consoleErrors.length;
  const pages = { "index.html": "page||||", "study-sheet.html": "||||", "flashcards.html#learn": "||||", "flashcards.html#test": "||||", "mundtlig.html": "|page|||", "praesentation.html": "|true|||", "ord-fraser.html": "||||page" };
  for (const [entry, cur] of Object.entries(pages)) {
    const [f, h = ""] = entry.split("#"), file = f + (h ? "#" + h : "");
    if (!existsSync(path.join(siteRoot, f))) { check(`T-12 ${entry} exists`, false); continue; }
    await load({}, { file });
    const da = await ev(NAV5);
    check(`T-12 ${entry}: first top-bar link reads I dag`, await ev(`document.querySelector(".nav a").textContent`) === "I dag");
    check(`T-12 ${entry}: five links I dag · Mundtlig · Skriv · Læs · Ord with their targets and the right mark`, da.t === NAV_DA && da.h === NAV_HREFS && da.cur === cur, da);
    check(`T-12 ${entry}: no Find ord link in the top bar and no find bar`, await ev(`document.querySelectorAll('.nav a[href*="#find"]').length + document.querySelectorAll("#findbar").length`) === 0);
    await load({}, { file, lang: "en" });
    check(`T-12 ${entry}: first top-bar link reads Today in English`, await ev(`document.querySelector(".nav a").textContent`) === "Today");
    check(`T-12 ${entry}: in English Today · Oral · Write · Read · Words`, (await ev(NAV5)).t === NAV_EN);
    if (cur !== "||||") for (const dark of [false, true]) {
      await load({}, { file, dark });
      const st = await ev(`(() => { const m = document.querySelector('.nav a[aria-current]'), o = [...document.querySelectorAll('.nav a:not([aria-current])')][0], sm = getComputedStyle(m), so = getComputedStyle(o);
        const pm = getComputedStyle(m, '::before'), po = getComputedStyle(o, '::before'); return { w: sm.fontWeight, bg: sm.backgroundColor, obg: so.backgroundColor, pb: pm.backgroundColor, opb: po.backgroundColor, c: sm.color, oc: so.color }; })()`);
      check(`T-12 ${entry} ${dark ? "dark" : "light"}: the marked link is weight 700 or more on a different plate (the link or its ::before)`, +st.w >= 700 && (st.bg !== st.obg || st.pb !== st.opb), st);
    }
    for (const lang of ["da", "en"]) {
      await load({}, { file, width: 375, lang });
      const m = await ev(NAV5);
      check(`T-12 ${entry} 375px ${lang}: the five links fit in one row, no sideways scroll`, m.oneRow && m.fits && await ev(`document.documentElement.scrollWidth <= window.innerWidth`) === true, m);
    }
  }
  // the language button switches the five links in place (no reload: a window marker survives)
  for (const file of ["study-sheet.html", "mundtlig.html"]) {
    await load({}, { file });
    await ev(`window.__m = 1; document.querySelector(".langbtn").click(); 1`); await sleep(300);
    check(`T-12 ${file}: language button switches the links to English in place`, (await ev(NAV5)).t === NAV_EN && await ev(`window.__m`) === 1);
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(300);
    check(`T-12 ${file}: and back to Danish`, (await ev(NAV5)).t === NAV_DA && await ev(`window.__m`) === 1);
  }
  check("T-12 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-17 Skriv and Læs open their door on I dag ─────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const doorState = k => ev(`({ path: location.pathname.split("/").pop(), hash: location.hash, top: Math.round(document.getElementById("door-${k}").getBoundingClientRect().top), focus: document.activeElement.id })`);
  const fromPage = async (file, key, width) => {
    await load({}, { file, width });
    await ev(`setTimeout(() => document.querySelector('.nav a[href="index.html#door-${key}"]').click(), 0); 1`); await sleep(300);
    await waitFor(`document.querySelectorAll("#doors .door").length === 4`, 6000); await sleep(600);
    const r = await doorState(key);
    check(`T-17 ${width}px ${file} → ${key}: I dag opens with the door heading in view and focused`, r.path === "index.html" && r.hash === "#door-" + key && r.top >= 0 && r.top < 400 && r.focus === "door-" + key, r);
  };
  for (const width of [375, 1280]) {
    await fromPage("study-sheet.html", "laes", width);
    await fromPage("mundtlig.html", "skriv", width);
    await load({}, { width });
    await ev(`setTimeout(() => document.querySelector('.nav a[href="index.html#door-skriv"]').click(), 0); 1`); await sleep(600);
    const r = await doorState("skriv");
    check(`T-17 ${width}px index.html: Skriv scrolls to its door heading and focuses it`, r.top >= 0 && r.top < 400 && r.focus === "door-skriv", r);
  }
  check("T-17 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-18 the dropped pages still load ──────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { file: "study-sheet.html" });
  check("T-18 study-sheet.html: the sheet is there", await ev(`document.querySelectorAll("section.group").length`) > 10 && await ev(`document.querySelector("h1").textContent.trim()`) === "Studieark");
  await load({}, { file: "flashcards.html#learn" });
  check("T-18 flashcards.html#learn: the Learn tab is selected", await ev(`document.querySelector("#tab-learn").getAttribute("aria-selected")`) === "true" && await ev(`document.querySelector("#learn").hidden`) === false);
  await load({}, { file: "flashcards.html#test" });
  check("T-18 flashcards.html#test: the Test tab is selected", await ev(`document.querySelector("#tab-test").getAttribute("aria-selected")`) === "true" && await ev(`document.querySelector("#test").hidden`) === false);
  await ev(`document.querySelector("#tab-learn").click(); 1`); await sleep(200);
  check("T-18 flashcards.html: switching tabs works without the old nav links", await ev(`document.querySelector("#learn").hidden`) === false && await ev(`document.querySelector("#tab-learn").getAttribute("aria-selected")`) === "true");
  check("T-18 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-13 language switch in place ────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({ "pd3.oral.v1": ORAL("2026-12-01") });
  const textOf = () => ev(`document.querySelector("#cd").innerText + "\\n" + document.querySelector("#doors").innerText`);
  const content = () => ev(`[...document.querySelectorAll("#doors [lang]")].map(n => n.textContent).join("|")`);
  await ev(`window.__marker = 1; document.querySelector("#cdEdit").click(); const i = document.querySelector("#cdWritten"); i.value = "2027-03-01"; i.dispatchEvent(new Event("input", { bubbles: true })); 1`);
  const before = await textOf(), contentBefore = await content();   // form open, so its texts are part of the comparison
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  const en = await ev(`({ marker: window.__marker, open: !document.querySelector("#cdForm").hidden, val: document.querySelector("#cdWritten").value, edit: document.querySelector("#cdEdit").textContent, save: document.querySelector("#cdSave").textContent,
    cancel: document.querySelector("#cdCancel").textContent, title: document.title, h1: document.querySelector("h1").textContent, mark: (document.querySelector(".mark") || {}).textContent, markTitle: (document.querySelector(".mark") || {}).title,
    seen: [...document.querySelectorAll(".seen")].map(p => p.textContent), tiles: [...document.querySelectorAll(".cdtile")].map(t => t.querySelector(".lbl").textContent + "/" + t.querySelector(".cdv").textContent),
    acts: ${ACTS}, newtab: document.querySelector("a[data-open] .sr-only").textContent, hint: document.querySelector("#cdForm p").textContent, field: document.querySelector("#cdForm label span").textContent })`);
  check("T-13 no reload, form still open with the typed value", en.marker === 1 && en.open === true && en.val === "2027-03-01", en);
  check("T-13 buttons, title, heading in English", en.edit === "Edit dates" && en.save === "Save" && en.cancel === "Cancel" && en.title === "Today · PD3" && en.h1 === "Today" && en.field === "Written exam" && /^Saved only in this browser/.test(en.hint), en);
  check("T-13 seen lines, mark and tiles in English", en.seen.join("|") === "Last practised: 1.12.2026|Last practised: never|Last practised: never|Last practised: never" && en.mark === "Today" && /^You practised here longest ago/.test(en.markTitle)
    && en.tiles.join("|") === "Written exam/Date not set|Oral exam/Date not set", en);
  check("T-13 door buttons in English, names kept", en.acts === "Practise oral|Part 1: presentation|Svar-træner ↗|Skriv 2B ↗|Læsning 2B|Review words" && /opens in a new tab/.test(en.newtab), en.acts);
  check("T-13 lang=da/en content lines unchanged", await content() === contentBefore);
  await lineCheck("T-13 after the switch", await doors());
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  check("T-13 switching back restores the same text", await textOf() === before);
  {
    const w = await addDays(30), o = await addDays(1);
    await load({ "pd3.idag.v1": { written: w, oral: o } });
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
    check("T-13 N dage / 1 dag flip to days / day in place", (await tiles()).map(t => t.v).join("|") === "30 days|1 day", await tiles());
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
    check("T-13 and back", (await tiles()).map(t => t.v).join("|") === "30 dage|1 dag", await tiles());
  }
  check("T-13 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-14 English at load ─────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { lang: "en" });
  const r = await ev(`({ h1: document.querySelector("h1").textContent, lead: document.querySelector(".top > p").textContent, title: document.title, tiles: [...document.querySelectorAll(".cdtile")].map(t => t.querySelector(".lbl").textContent + "/" + t.querySelector(".cdv").textContent).join("|"),
    edit: document.querySelector("#cdEdit").textContent, seen: [...document.querySelectorAll(".seen")].map(p => p.textContent).join("|"), mark: document.querySelector(".mark").textContent, more: document.querySelector("#more h2").textContent,
    count: document.querySelector("#doors .count").textContent, acts: ${ACTS},
    da: [...document.querySelectorAll("#doors .todo .da")].map(n => n.textContent).join("|"), en: [...document.querySelectorAll("#doors .todo .en")].map(n => n.textContent).join("|"), lang: document.documentElement.lang })`);
  check("T-14 interface strings in English", r.h1 === "Today" && /^Four areas\./.test(r.lead) && r.title === "Today · PD3" && r.tiles === "Written exam/Date not set|Oral exam/Date not set" && r.edit === "Edit dates"
    && r.seen === Array(4).fill("Last practised: never").join("|") && r.mark === "Today" && r.more === "More pages" && r.count === "Counts when you open a drill from here." && r.acts === "Practise oral|Part 1: presentation|Svar-træner ↗|Skriv 2B ↗|Læsning 2B|Review words" && r.lang === "en" && /^Four areas\./.test(r.lead), r);
  check("T-14 door content stays Danish with a small English line", /^Lyt til dit næste spørgsmål/.test(r.da) && /^Listen to your next question/.test(r.en), [r.da.slice(0, 40), r.en.slice(0, 40)]);
  check("T-14 no bare 2B on the page (English)", (await ev(BARE_2B_HITS)).length === 0, await ev(BARE_2B_HITS));
  check("T-14 the English line is smaller than the Danish one", await ev(`parseFloat(getComputedStyle(document.querySelector(".todo .en")).fontSize) < parseFloat(getComputedStyle(document.querySelector(".todo .da")).fontSize)`) === true);
  check("T-14 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-15 layout ──────────────────────────────────────────────────────────────────────
{
  const d30 = await addDays(30), d45 = await addDays(45);
  const seed = { "pd3.idag.v1": { written: d30, oral: d45 }, "pd3.oral.v1": ORAL("2026-12-01") };
  for (const width of [375, 768, 1024, 1280]) for (const dark of [false, true]) {
    const e0 = consoleErrors.length, tag = `${width}-${dark ? "dark" : "light"}`;
    await load(seed, { width, dark });
    const m = await ev(`(() => { const lefts = new Set([...document.querySelectorAll("#doors .door")].map(d => Math.round(d.offsetLeft)));
      const col = e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor]; };
      return { overflow: document.documentElement.scrollWidth > window.innerWidth, cols: lefts.size,
        minAct: Math.min(...[...document.querySelectorAll("#doors .acts a")].map(a => a.getBoundingClientRect().height)),
        mark: col(document.querySelector(".mark")), cdv: [getComputedStyle(document.querySelector(".cdv")).color, getComputedStyle(document.querySelector(".cdtile")).backgroundColor],
        langbtn: Math.abs((document.querySelector(".langbtn").getBoundingClientRect().top)) < 200 }; })()`);
    check(`T-15 ${tag}: no horizontal scroll`, m.overflow === false, m);
    // keyboard focus on Ret datoer must be visible on the primary band
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    const fo = await ev(`(() => { const b = document.querySelector("#cdEdit"); b.focus(); const s = getComputedStyle(b); return { match: b.matches(":focus-visible"), c: s.outlineColor, own: s.color, st: s.outlineStyle, w: parseFloat(s.outlineWidth), bg: getComputedStyle(document.body).backgroundColor }; })()`);
    // the site ring is the primary colour at 60 % alpha, i.e. invisible on the primary band; the fix draws it in the button's own text colour
    check(`T-15 ${tag}: Ret datoer focus ring is drawn in the button's own text colour, not the band colour`, fo.match && fo.st !== "none" && fo.w >= 2 && fo.c === fo.own && fo.c !== fo.bg, fo);
    if (width === 375) check(`T-15 ${tag}: the I dag line is inside the first 812 px`, await ev(`document.querySelector("#todayline").getBoundingClientRect().bottom <= 812`) === true);
    check(`T-15 ${tag}: mark and countdown colours differ from their background`, m.mark[0] !== m.mark[1] && m.cdv[0] !== m.cdv[1], m);
    const wantCols = width < 640 ? 1 : 2;
    check(`T-15 ${tag}: ${wantCols} door column(s)`, m.cols === wantCols, m.cols);
    if (width === 375) check(`T-15 ${tag}: every action link is at least 44 px high`, m.minAct >= 44, m.minAct);
    await shotFull("idag-" + tag);
    if (width === 375 || width === 1280) {
      await ev(`document.querySelector("#cdEdit").click(); 1`); await sleep(100);
      check(`T-15 ${tag}: no horizontal scroll with the form open`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`) === true);
      await shotFull("idag-" + tag + "-form");
      await load(seed, { width, dark, lang: "en" });
      check(`T-15 ${tag}: no horizontal scroll in English`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`) === true);
      await shotFull("idag-" + tag + "-en");
    }
    check(`T-15 ${tag}: no console errors`, errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
  }
}

// ── T-16 the I dag line scrolls to the marked door without a hash ─────────────────────
{
  const e0 = consoleErrors.length;
  await load({ "pd3.oral.v1": ORAL("2026-12-01"), "pd3.idag.v1": { skriv: ["2026-12-01"] }, "pd3-assisted-learning:progress:v1": ORD("2026-12-02") }, { width: 375 });   // Læs is marked, far down the page
  check("T-16 the arrow is hidden from screen readers", await ev(`[...document.querySelectorAll("#todayline a span[aria-hidden='true']")].map(n => n.textContent).join("")`) === "↓↓");
  check("T-16 the href stays as a no-JS fallback", await ev(`document.querySelector("#todayline a").getAttribute("href")`) === "#door-laes");
  await ev(`document.querySelector("#todayline a").click(); 1`); await sleep(300);
  const r = await ev(`({ hash: location.hash, focus: document.activeElement.id, top: Math.round(document.getElementById("door-laes").getBoundingClientRect().top), y: Math.round(scrollY) })`);
  check("T-16 click: no hash in the address bar, door heading focused and scrolled into view", r.hash === "" && r.focus === "door-laes" && r.top >= 0 && r.top < 400 && r.y > 300, r);
  check("T-16 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-19 the "Kan udenad" ring of Ord & Fraser (PD3-25) ─────────────────────────────────
{
  const e0 = consoleErrors.length, KEY = "pd3-ord:progress:v1";
  await load();
  const ids = await ev(`(() => { const s = [...document.querySelectorAll("script:not([src])")].map(x => x.textContent).find(x => x.includes("const ORD_IDS = ")); return JSON.parse(/const ORD_IDS = ("(?:[^"\\\\]|\\\\.)*")/.exec(s)[1]).split(" "); })()`);
  const N = ids.length, T = await addDays(0), Y = await addDays(-1), M = await addDays(1), OLD = await addDays(-20);
  check("T-19 the page holds the ids of the built data", Array.isArray(ids) && N > 1000, N);
  const ring = () => ev(`(() => { const q = s => document.querySelector(s), x = s => q(s).textContent; return { hidden: q("#ring").hidden, pct: x("#ringPct"), of: x("#ringOf"), n: ["#ringKnown", "#ringStarted", "#ringLeft"].map(s => Number(x(s))),
    da: x("#ringLine .da"), en: x("#ringLine .en"), aria: q("#ringPic").getAttribute("aria-label"), role: q("#ringPic").getAttribute("role"), arc: getComputedStyle(q("#ring .arc")).display === "none" ? 0 : parseFloat(q("#ring .arc").getAttribute("stroke-dasharray")) }; })()`);
  const want = (r, k, g, fresh, due) => !r.hidden && r.n.join() === [k, g, N - k - g].join() && r.n[0] + r.n[1] + r.n[2] === N && r.of === `${k} / ${N}` && r.pct === `${Math.floor(100 * k / N)} %`
    && r.da === `Dagens ord: ${fresh} ${fresh === 1 ? "ny" : "nye"}, ${due} til gentagelse` && r.en === `Today's words: ${fresh} new, ${due} to review`
    && r.role === "img" && r.aria === `${Math.floor(100 * k / N)} % – du kan ${k} af ${N} ord og fraser udenad` && Math.abs(r.arc - 2 * Math.PI * 52 * k / N) < .1;
  const K = o => ({ box: 4, due: M, run: 3, seen: OLD, last: Y, fejl: null, n: 5, w: 0, step: 6, rs: 5, ...o }), G = o => K({ box: 1, run: 1, rs: 1, step: 2, ...o });
  const prog = (...parts) => { const items = {}; let i = 0; for (const [n, it] of parts) for (let j = 0; j < n; j++) items[ids[i++]] = it; return { v: 1, items }; };

  let r = await ring();
  check("T-19 no progress: 0 known, all left, 15 new, none due", want(r, 0, 0, 15, 0), r);
  check("T-19 the panel is between the I dag line and the doors, with its heading", await ev(`document.querySelector("#todayline").nextElementSibling.id === "ring" && document.querySelector("#ring").nextElementSibling.id === "doors" && document.querySelector("#ringh").textContent === "Ord & Fraser"`) === true);
  check("T-19 Øv nu opens Ord & Fraser", await ev(`(() => { const a = document.querySelector("#ringGo"); return a.textContent + "|" + a.getAttribute("href"); })()`) === "Øv nu|ord-fraser.html");
  check("T-19 the big data file is not loaded", await ev(`window.ORD === undefined && !performance.getEntriesByType("resource").some(x => x.name.includes("/ord/")) && ![...document.scripts].some(x => x.src.includes("/ord/"))`) === true);

  // every case is also worked out by the Ord & Fraser page itself: its own list for "Kan udenad", its own plan for due, cap and new.
  // The plan for "Mine fejl" gives the due items that are not recent mistakes as `outside`, uncut by the 20 of one session.
  const cases = [
    ["known, started, due, mistake", prog([25, K()], [10, G()], [4, G({ due: T })], [3, G({ due: OLD })], [2, G({ box: 0, run: 0, fejl: Y, due: M })]), 25, 19, 15, 9],
    ["3 right in a row but not typed is I gang", prog([2, K({ rs: 4 })], [1, K({ rs: null })], [1, K({ run: 2 })], [1, K({ run: "3" })], [1, K()]), 1, 5, 15, 0],
    ["new items met today leave the cap, items answered today are not due", prog([14, G({ seen: T, last: T, due: M })], [2, G({ last: T, due: T })]), 0, 16, 1, 0],
    ["more new items than the cap (Øv mere): 0 new", prog([20, G({ seen: T, last: T, due: M })]), 0, 20, 0, 0],
    ["more reviews than one session holds: all of them count, and the day's 15 new", prog([25, G({ due: Y })]), 0, 25, 15, 25],
    ["valve: 60 reviews keep 15 new", prog([60, G({ due: Y })]), 0, 60, 15, 60],
    ["valve: 61 reviews, one done today, 5 new", prog([60, G({ due: Y })], [1, G({ last: T, due: M })]), 0, 61, 5, 60],
    ["valve: 100 reviews keep 5 new", prog([100, G({ due: null })]), 0, 100, 5, 100],
    ["valve: 101 reviews, 0 new", prog([101, G({ due: Y })]), 0, 101, 0, 101],
    ["a mistake 7 days old is due, 8 days old is not", prog([1, G({ fejl: await addDays(-7) })], [1, G({ fejl: await addDays(-8) })], [1, G({ fejl: T, last: Y })]), 0, 3, 15, 1],
    ["fewer items left than the cap", prog([N - 3, K()]), N - 3, 0, 3, 0],
    ["everything known", prog([N, K()]), N, 0, 0, 0],
    ["broken fields in items count as the Ord page counts them", { v: 1, items: { [ids[0]]: null, [ids[1]]: 5, [ids[2]]: [], [ids[3]]: {}, [ids[4]]: { run: 3, rs: 9, due: "x" }, [ids[5]]: { run: -3, rs: 7, due: "2027-02-30", seen: 4, last: {} } } }, 0, 3, 15, 3],
    ["ids that are no longer in the data", { v: 1, items: { ...prog([2, K()], [1, G({ due: Y })]).items, gone: K(), "f:gone": G({ due: Y }), "e:gone_1": G({ seen: T, last: T }), toString: K() } }, 2, 1, 15, 1],
  ];
  for (const [name, p, k, g, fresh, due] of cases) {
    await load({ [KEY]: p }); r = await ring();
    check(`T-19 ${name}`, want(r, k, g, fresh, due), r);
    check(`T-19 ${name}: the stored progress is untouched`, await ev(`localStorage.getItem(${JSON.stringify(KEY)})`) === JSON.stringify(p));
    await load({ [KEY]: p }, { file: "ord-fraser.html" });
    const o = await ev(`(() => { const raw = localStorage.getItem(${JSON.stringify(KEY)}), day = ${JSON.stringify(T)}, a = window.__ordPlan(raw, day), f = window.__ordPlan(raw, day, null, { choice: "fejl" });
      return { due: f.outside + f.reviews.length, fresh: Math.max(0, a.cap - a.newToday), known: document.querySelectorAll(".ord-li-known").length, more: window.__ordPlanMore(raw, day).fresh.length, all: [...ORD.words, ...ORD.phrases, ...ORD.oral, ...ORD.reading, ...(ORD.own || [])].filter(w => !w.bk).map(w => w.id).sort().join() === ${JSON.stringify([...ids].sort().join())} }; })()`);
    check(`T-19 ${name}: the Ord & Fraser page says the same`, o.due === due && Math.min(o.fresh, N - k - g) === fresh && o.known === k && o.all === true && o.more >= Math.min(1, N - k - g) && o.more <= Math.min(5, N - k - g), o);   // more: the picker still finds an item not started; at most 5, fewer when they bring many questions
  }
  for (const [name, v] of [["not JSON", "{no"], ["null", "null"], ["a number", "5"], ["a list", "[]"], ["a text", "\"x\""], ["items is a list", { v: 1, items: [1, 2] }], ["items is null", { items: null }], ["no items", { v: 1 }], ["empty text", ""]]) {
    const before = consoleErrors.length;
    await load({ [KEY]: v }); r = await ring();
    check(`T-19 broken progress (${name}): zero progress, no error, not rewritten`, want(r, 0, 0, 15, 0) && errsFrom(before).length === 0 && await ev(`localStorage.getItem(${JSON.stringify(KEY)})`) === (typeof v === "string" ? v : JSON.stringify(v)) && (await doors()).length === 4, r);
  }

  // back from a session: the numbers follow the storage, the button stays the same element
  await load(); await ev(`window.__go = document.querySelector("#ringGo"); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(prog([13, K()])))}); dispatchEvent(new Event("pageshow")); 1`);
  r = await ring();
  check("T-19 coming back to the page updates the ring in place", want(r, 13, 0, 15, 0) && await ev(`window.__go === document.querySelector("#ringGo")`) === true, r);

  // the language switch: the panel shows both languages, the button, heading and text alternative switch in place
  const switched = `[document.querySelector("#ringh").textContent, document.querySelector("#ringGo").textContent, document.querySelector("#ringPic").getAttribute("aria-label")].join("|")`;
  const P13 = Math.floor(1300 / N);
  const DA = `Ord & Fraser|Øv nu|${P13} % – du kan 13 af ${N} ord og fraser udenad`, EN = `Words & phrases|Practise now|${P13} % – you know 13 of ${N} words and phrases by heart`;
  const body = () => ev(`document.querySelector(".ringrow").innerText + document.querySelector("#ringLine").innerText`), b0 = await body();
  await ev(`window.__m = 1; document.querySelector(".langbtn").click(); 1`); await sleep(250);
  check("T-19 switch to English in place", await ev(switched) === EN && await body() === b0 && await ev(`window.__m`) === 1, await ev(switched));
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  check("T-19 and back to Danish", await ev(switched) === DA && await body() === b0, await ev(switched));
  await load({ [KEY]: prog([13, K()]) }, { lang: "en" });
  check("T-19 English at load", await ev(switched) === EN && await body() === b0, await ev(switched));

  // layout, with the widest numbers and with none
  for (const width of [375, 1280]) for (const dark of [false, true]) for (const [state, seed] of [["none", {}], ["some", { [KEY]: prog([560, K()], [120, G({ due: Y })]) }]]) {
    const tag = `${width}-${dark ? "dark" : "light"}-${state}`;
    await load(seed, { width, dark });
    const m = await ev(`(() => { const b = s => document.querySelector(s).getBoundingClientRect(), p = b("#ring"), c = b("#ringPic"), n = b(".ringnums"), y = b(".ringbody"), go = b("#ringGo"), cs = s => getComputedStyle(document.querySelector(s));
      return { line: Math.abs(b(".ringnums dt.left").right - b(".ringnums dd.left").left) < 1, over: document.documentElement.scrollWidth > innerWidth, beside: n.left >= c.right && n.top < c.bottom && n.bottom > c.top, inside: [c, n, y, go].every(x => x.left >= p.left && x.right <= p.right && x.bottom <= p.bottom),
        below: y.top >= c.bottom, right: y.left >= n.right, go: go.height, cut: [...document.querySelectorAll("#ring dt, #ring dd, #ring p, #ringPct, #ringOf")].some(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== "inline"),
        band: cs("#ring").backgroundColor === (() => { const p = document.createElement("i"); p.style.color = "var(--kobolt)"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })(), text: cs("#ringPct").color !== cs("#ring").backgroundColor, btn: cs("#ringGo").backgroundColor !== cs("#ring").backgroundColor && ${contrastJS}(cs("#ringGo").color, cs("#ringGo").backgroundColor) >= 4.5, small: parseFloat(cs("#ringLine .en").fontSize) < parseFloat(cs("#ringLine .da").fontSize) }; })()`);
    check(`T-19 ${tag}: ring and counts side by side, line and button ${width === 375 ? "below" : "on the right"}, nothing cut`, !m.over && m.line && m.beside && m.inside && !m.cut && (width === 375 ? m.below : m.right) && m.go >= 44, m);
    check(`T-19 ${tag}: band colours, small English`, m.band && m.text && m.btn && m.small, m);
    await shotFull("ring-" + tag);
  }
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  const fo = await ev(`(() => { const b = document.querySelector("#ringGo"); b.focus(); const s = getComputedStyle(b); return { m: b.matches(":focus-visible"), c: s.outlineColor, st: s.outlineStyle, bg: getComputedStyle(document.querySelector("#ring")).backgroundColor, fg: getComputedStyle(document.querySelector("#ring")).color }; })()`);
  check("T-19 the focus ring of Øv nu is visible on the band", fo.m && fo.st === "solid" && fo.c === fo.fg && fo.c !== fo.bg, fo);
  check("T-19 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-20 to T-24 the klippekort (PD3-27) ─────────────────────────────────────────────
const KLIP = "pd3.klip.v1";
const card = () => ev(`(() => { const k = document.querySelector("#klip"), li = [...k.querySelectorAll("li")];
  return { hidden: k.hidden || document.querySelector("#ring").hidden, h: k.querySelector(".klip-h .da").textContent, en: k.querySelector(".klip-h .en").textContent,
    n: li.length, done: li.filter(x => x.classList.contains("is-done")).length, now: li.findIndex(x => x.classList.contains("is-now")),
    punched: li.filter(x => x.classList.contains("is-punched")).length, aria: k.querySelector("ol").getAttribute("aria-label"), role: k.querySelector("ol").getAttribute("role") }; })()`);
const klipRaw = () => ev(`localStorage.getItem(${JSON.stringify(KLIP)})`);
const klipSaved = async () => { const r = await klipRaw(); return r ? JSON.parse(r).days : null; };
const onCard = (c, n, h) => c.h === `Klippekort ${n}: ${h} af 10 klip` && c.en === `Punch card ${n}: ${h} of 10` && c.done === h && c.n === 10 && c.role === "img" && c.aria.startsWith(`Klippekort ${n}: ${h} af 10 klip.`);
const past = i => `2026-0${1 + Math.floor(i / 28)}-${String(1 + i % 28).padStart(2, "0")}`;
const pastDays = n => Array.from({ length: n }, (_, i) => past(i));
/** run `script` at the start of every new document until the returned function is called */
const inject = async script => { const r = await send("Page.addScriptToEvaluateOnNewDocument", { source: script }); return () => send("Page.removeScriptToEvaluateOnNewDocument", { identifier: r.result.identifier }); };
/** the page's clock is moved by `days` days, and optionally to hh:mm:ss */
const clock = (days, at) => inject(`(() => { const R = Date, t = new R(); t.setDate(t.getDate() + ${days}); ${at ? `t.setHours(${at.join(",")});` : ""} const off = t - new R();
  window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + off); } static now() { return R.now() + off; } }; })()`);
const reloadKeep = async () => { await send("Page.navigate", { url: "about:blank" }); await sleep(40); await send("Page.navigate", { url: "file://" + path.join(siteRoot, "index.html") }); await waitFor(`document.querySelectorAll("#doors .door").length === 4`, 6000); await sleep(150); };
const SRC = { "pd3.oral.v1": d => ORAL(d), "pd3.pres.v1": d => ({ days: [d] }), "pd3.test.v1": d => ({ history: [{ ts: new Date(d + "T12:00:00").getTime(), score: 1, total: 2 }] }),
  "pd3-ord:progress:v1 seen": d => ({ v: 1, items: { a: { seen: d } } }), "pd3-ord:progress:v1 last": d => ({ v: 1, items: { a: { last: d } } }), "pd3-ord:progress:v1 fejl": d => ({ v: 1, items: { a: { fejl: d } } }) };
{
  const e0 = consoleErrors.length, T = await addDays(0), Y = await addDays(-1);
  for (const n of [0, 1, 6, 10, 11, 20]) {
    await load(n ? { [KLIP]: { v: 1, days: pastDays(n) } } : {});
    const c = await card(), num = Math.max(1, Math.ceil(n / 10)), h = n - 10 * (num - 1);
    check(`T-20 ${n} days: card ${num}, ${h} of 10, the next slot open only when the card is not full`, !c.hidden && onCard(c, num, h) && c.now === (h < 10 ? h : -1), c);
  }
  await load({ [KLIP]: { v: 1, days: ["2026-01-01", "2026-01-01", "2026-05-01", "nonsense", "2026-02-30"] } });
  let c = await card();
  check("T-20 gaps, duplicates and broken dates in the key: two holes", onCard(c, 1, 2), c);
  await load({ [KLIP]: { v: 1, days: ["2026-01-01", T] } });
  c = await card();
  check("T-20 today punched: two holes, no open slot", onCard(c, 1, 2) && c.now === -1 && c.aria.endsWith("Du har klip for i dag."), c);

  for (const [name, make] of Object.entries(SRC)) {
    const key = name.split(" ")[0];
    await load({ [key]: make("2026-03-04") });
    c = await card();
    check(`T-20 ${name} alone gives one saved hole`, onCard(c, 1, 1) && JSON.stringify(await klipSaved()) === '["2026-03-04"]', { c, k: await klipRaw() });
  }
  const all = { "pd3.oral.v1": ORAL("2026-03-01", "2026-03-02"), "pd3.pres.v1": { days: ["2026-03-02", "2026-03-03"] }, "pd3.test.v1": SRC["pd3.test.v1"]("2026-03-01"),
    "pd3-ord:progress:v1": { v: 1, items: { a: { seen: "2026-03-04", last: "2026-03-05", fejl: "2026-03-03" } } } };
  await load(all);
  c = await card();
  check("T-20 all sources together with overlaps: five holes", onCard(c, 1, 5), c);
  const before = await klipRaw();
  const count = await inject(`(() => { const o = Storage.prototype.setItem; window.__w = 0; Storage.prototype.setItem = function (k, v) { if (k === ${JSON.stringify(KLIP)}) window.__w++; return o.call(this, k, v); }; })()`);
  await reloadKeep();
  check("T-20 a second load writes nothing", await ev(`window.__w`) === 0 && await klipRaw() === before);
  await count();
  for (const k of ["pd3.test.v1"]) await ev(`localStorage.removeItem(${JSON.stringify(k)}); 1`);
  await reloadKeep();
  check("T-20 clearing the test history removes no hole", await klipRaw() === before && (await card()).done === 5);
  for (const k of ["pd3.oral.v1", "pd3.pres.v1", "pd3-ord:progress:v1"]) await ev(`localStorage.removeItem(${JSON.stringify(k)}); 1`);
  await reloadKeep();
  check("T-20 clearing every other source removes no hole, also after a reload", await klipRaw() === before && (await card()).done === 5);

  await load({ "pd3.oral.v1": ORAL(T, Y) });
  check("T-20 today's history date is not filled today", JSON.stringify(await klipSaved()) === JSON.stringify([Y]), await klipSaved());
  await load({ [KLIP]: { v: 1, days: ["2026-06-10"] }, "pd3.oral.v1": ORAL("2026-06-01", "2026-06-20") });
  check("T-20 a real klip saved before I dag was opened: older and newer source dates are all filled", JSON.stringify(await klipSaved()) === '["2026-06-01","2026-06-10","2026-06-20"]', await klipSaved());
  const later = await clock(120);
  await load({ "pd3.oral.v1": ORAL("2026-12-31", "2027-01-01", "2027-01-02") });
  check("T-20 dates from 1.1.2027 are never filled", JSON.stringify(await klipSaved()) === '["2026-12-31"]', await klipSaved());
  await later();
  await load({ [KLIP]: { v: 2, days: ["2026-01-01"], x: 1 }, "pd3.oral.v1": ORAL("2026-03-01") });
  c = await card();
  check("T-20 a v2 value is not rewritten and the card still shows its days", onCard(c, 1, 2) && await klipRaw() === '{"v":2,"days":["2026-01-01"],"x":1}', { c, k: await klipRaw() });
  await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/Copenhagen" });
  await load({ "pd3.test.v1": { history: [{ ts: Date.UTC(2026, 2, 1, 23, 30) }] } });
  check("T-20 a test at 23:30 UTC belongs to the next day in Copenhagen", JSON.stringify(await klipSaved()) === '["2026-03-02"]', await klipSaved());
  await send("Emulation.setTimezoneOverride", { timezoneId: "" });
  await load({ "pd3-ord:progress:v1": { v: 1, items: { a: { due: "2026-03-01" } } }, "pd3.idag.v1": { skriv: ["2026-03-02"] },
    "pd3-assisted-learning:progress:v1": ORD("2026-03-03"), "pd3-assisted-learning:l2b:v1": { last: ["2026-03-04", 1] } });
  check("T-20 due dates, drill opens and Guidet læring keys give no hole", onCard(await card(), 1, 0) && await klipRaw() === null);
  check("T-20 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-21 broken, blocked and failing storage ──
{
  const e0 = consoleErrors.length;
  for (const [name, v] of [["not JSON", "{no"], ["null", "null"], ["a number", "5"], ["a list", "[]"], ["a text", "\"x\""], ["odd shape", "{\"ratings\":5,\"days\":{},\"history\":3,\"items\":[1]}"]]) {
    await load(Object.fromEntries([KLIP, "pd3.oral.v1", "pd3.pres.v1", "pd3.test.v1", "pd3-ord:progress:v1"].map(k => [k, v])));
    const c = await card();
    check(`T-21 broken values (${name}): card 1, 0 of 10, doors still there`, !c.hidden && onCard(c, 1, 0) && c.now === 0 && (await doors()).length === 4, c);
  }
  const blocked = await inject(`Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });`);
  await send("Page.navigate", { url: "file://" + path.join(siteRoot, "index.html") }); await waitFor(`document.querySelectorAll("#doors .door").length === 4`, 6000); await sleep(150);
  let c = await card();
  check("T-21 blocked storage: card 1, 0 of 10, doors still there", !c.hidden && onCard(c, 1, 0) && (await doors()).length === 4, c);
  await blocked();
  await load();
  const full = await inject(`Storage.prototype.setItem = function () { throw new Error("quota"); };`);
  await ev(`localStorage.setItem(${JSON.stringify(KLIP)}, ${JSON.stringify(JSON.stringify({ v: 1, days: ["2026-01-01"] }))}); localStorage.setItem("pd3.oral.v1", ${JSON.stringify(JSON.stringify(ORAL("2026-03-01")))}); 1`);
  await reloadKeep();
  c = await card();
  check("T-21 saving fails: the card shows the old and the filled days, doors stay", onCard(c, 1, 2) && (await doors()).length === 4, c);
  await full(); await reloadKeep();   // a fresh document without the override, on the same origin
  for (const [name, v] of [["null", "null"], ["a number", "5"], ["cards is null", "{\"cards\":null}"], ["history is text", "{\"history\":\"x\"}"], ["a null history entry", "{\"history\":[null]}"]]) {
    const before = consoleErrors.length;
    await load({ "pd3.flash.v1": v, "pd3.test.v1": v });
    check(`T-21 broken flashcard and test progress (${name}): no error, doors and card still there`, (await doors()).length === 4 && !(await card()).hidden && errsFrom(before).length === 0, errsFrom(before).slice(0, 2));
  }
  const noRing = await inject(`(() => { const o = Element.prototype.setAttribute; Element.prototype.setAttribute = function (n, v) { if (n === "stroke-dasharray" && this.classList.contains("arc")) throw new Error("x"); return o.call(this, n, v); }; })()`);
  await load({ [KLIP]: { v: 1, days: ["2026-01-01"] } });
  c = await card();
  check("T-21 the ring failing leaves the klippekort and doors", !c.hidden && onCard(c, 1, 1) && await ev(`document.querySelector("#ring .ringpart").hidden && document.querySelector("#ring .k-perf").hidden`) === true && (await doors()).length === 4, c);
  await noRing();
  check("T-21 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-22 the day turns over on an open page ──
{
  const e0 = consoleErrors.length, T = await addDays(0), d10 = await addDays(10);
  const night = await clock(0, [23, 59, 57, 0]);
  await load({ [KLIP]: { v: 1, days: [T] }, "pd3.idag.v1": { written: d10 } });
  let c = await card(), t = await tiles();
  check("T-22 before midnight: today punched, 10 days left", c.done === 1 && c.now === -1 && t[0].v === "10 dage", { c, t: t[0] });
  await sleep(5000);
  c = await card(); t = await tiles();
  check("T-22 after midnight, without a reload: an open slot and 9 days left", c.done === 1 && c.now === 1 && t[0].v === "9 dage", { c, t: t[0] });
  await night();
  check("T-22 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-23 the page only reads the other pages' progress ──
{
  const e0 = consoleErrors.length;
  const seed = { "pd3.oral.v1": ORAL("2026-03-01"), "pd3.pres.v1": { days: ["2026-03-02"] }, "pd3.test.v1": { history: [{ ts: 1772000000000 }] }, "pd3-ord:progress:v1": { v: 1, items: { a: { seen: "2026-03-03" } } }, "pd3.flash.v1": { cards: { a: { last: 5 } } } };
  const snap = () => ev(`JSON.stringify(Object.keys(localStorage).filter(k => k !== ${JSON.stringify(KLIP)}).sort().map(k => [k, localStorage.getItem(k)]))`);
  await load(seed);
  const a = await snap(); await reloadKeep(); await ev(`dispatchEvent(new Event("pageshow")); 1`);
  check("T-23 every seeded key is byte-identical after load, reload and pageshow", await snap() === a);
  check("T-23 no request for the word data", await ev(`!performance.getEntriesByType("resource").some(x => x.name.includes("/ord/"))`) === true);
  await load();
  check("T-23 empty storage: the klip key stays absent", await klipRaw() === null);
  check("T-23 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── T-24 punch animation and the card in the ticket ──
{
  const e0 = consoleErrors.length, T = await addDays(0), seed = { [KLIP]: { v: 1, days: ["2026-01-01", T] } };
  await load(seed);
  let c = await card();
  check("T-24 today's hole is punched on the first show", c.punched === 1 && await ev(`getComputedStyle(document.querySelector("#klip .is-punched")).animationName`) === "k-punch", c);
  await reloadKeep();
  c = await card();
  check("T-24 not punched again in the same tab", c.punched === 0 && c.done === 2, c);
  await ev(`dispatchEvent(new Event("pageshow")); 1`);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`sessionStorage.clear(); 1`); await reloadKeep();
  check("T-24 reduced motion: no animation", await ev(`(() => { const x = document.querySelector("#klip .is-punched"); return !!x && getComputedStyle(x).animationName === "none"; })()`) === true);
  await send("Emulation.setEmulatedMedia", { features: [] });
  for (const width of [375, 768, 1024, 1040, 1100, 1280]) for (const dark of [false, true]) {
    await load(seed, { width, dark });
    const m = await ev(`(() => { const t = document.querySelector("#ring").getBoundingClientRect(), li = [...document.querySelectorAll("#klip li")].map(x => x.getBoundingClientRect()), p = document.querySelector("#ring .k-perf").getBoundingClientRect();
      return { inside: li.every(q => q.left >= t.left && q.right <= t.right && q.top >= t.top && q.bottom <= t.bottom), perf: p.left >= t.left - 1 && p.right <= t.right + 1, rows: new Set([...document.querySelectorAll("#klip li")].map(x => x.offsetTop)).size, over: document.documentElement.scrollWidth > innerWidth,
        small: [...document.querySelectorAll("main a, main button")].filter(x => x.offsetParent && x.getBoundingClientRect().height < 44).map(x => x.textContent.slice(0, 30)) }; })()`);
    const tag = `${width}-${dark ? "dark" : "light"}`;
    check(`T-24 ${tag}: slots and perforation inside the ticket, two rows of five, no overflow`, m.inside && m.perf && m.rows === 2 && !m.over, m);
    check(`T-24 ${tag}: every link and button is at least 44 px high`, m.small.length === 0, m.small);
    await shotFull("klip-" + tag);
  }
  check("T-24 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── PD3-33: Øv nu above the bottom bar, and the Ord door reads Ord & Fraser too ──
{
  const e0 = consoleErrors.length;
  const d30 = await addDays(30), d45 = await addDays(45);
  for (const lang of ["da", "en"]) {
    await load({ "pd3.idag.v1": { written: d30, oral: d45 }, "pd3.oral.v1": ORAL("2026-12-01") }, { width: 375, lang });
    await sleep(400);
    const g = await ev(`({ y: scrollY, bottom: Math.round(document.querySelector("#ringGo").getBoundingClientRect().bottom), nav: Math.round(document.querySelector(".nav").getBoundingClientRect().top) })`);
    check(`PD3-33 375x812 ${lang}: Øv nu is fully above the bottom bar`, g.y === 0 && g.bottom + 12 <= g.nav, g);
  }
  const FR = (...items) => ({ items: Object.fromEntries(items.map((it, i) => ["x" + i, it])) });
  const A = "pd3-assisted-learning:progress:v1", F = "pd3-ord:progress:v1";
  const others = { "pd3.oral.v1": ORAL("2026-12-10"), "pd3.idag.v1": { skriv: ["2026-12-10"] }, "pd3-assisted-learning:l2b:v1": { last: ["2026-12-10", 1] } };
  const ordDoor = async seed => { await load({ ...others, ...seed }); const ds = await doors(); return { d: ds[3], mark: marked(ds) }; };
  for (const field of ["seen", "last", "fejl"]) {
    const r = await ordDoor({ [F]: FR({ [field]: "2026-12-05" }, { seen: null }) });
    check(`PD3-33 only Ord & Fraser practised (${field}): the Ord door shows that day`, r.d.date === "2026-12-05" && r.d.seen === "Sidst øvet: 5.12.2026", r.d);
  }
  let r = await ordDoor({ [A]: ORD("2026-12-02"), [F]: FR({ seen: "2026-12-05" }) });
  check("PD3-33 both practised, Ord & Fraser later: its day", r.d.date === "2026-12-05", r.d);
  r = await ordDoor({ [A]: ORD("2026-12-07"), [F]: FR({ seen: "2026-12-05" }) });
  check("PD3-33 both practised, Guidet læring later: its day", r.d.date === "2026-12-07", r.d);
  r = await ordDoor({});
  check("PD3-33 nothing practised: aldrig and marked", r.d.seen === NEVER && r.mark === "ord", r);
  r = await ordDoor({ [F]: FR({ seen: "2026-12-12" }) });
  check("PD3-33 practised last in Ord & Fraser: the mark moves off Ord", r.mark !== "ord" && r.d.date === "2026-12-12", r);
  r = await ordDoor({ [A]: "{", [F]: FR({ seen: "2026-12-05" }) });
  check("PD3-33 broken Guidet læring data does not hide Ord & Fraser", r.d.date === "2026-12-05", r.d);
  r = await ordDoor({ [A]: ORD("2026-12-02"), [F]: "{" });
  check("PD3-33 broken Ord & Fraser data does not hide Guidet læring", r.d.date === "2026-12-02", r.d);
  const a = JSON.stringify(ORD("2026-12-02")), f = JSON.stringify(FR({ seen: "2026-12-05", box: 2 }));
  await ordDoor({ [A]: a, [F]: f });
  check("PD3-33 both keys are byte for byte as seeded", await ev(`localStorage.getItem("${A}")`) === a && await ev(`localStorage.getItem("${F}")`) === f);
  check("PD3-33 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

await ev(`try { localStorage.clear(); localStorage.setItem("pd3.lang", "da"); } catch (e) {} 1`);
await send("Emulation.setDeviceMetricsOverride", { width: 0, height: 0, deviceScaleFactor: 0, mobile: false }).catch(() => {});
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
chrome.kill();
process.exit(failures ? 1 : 0);
