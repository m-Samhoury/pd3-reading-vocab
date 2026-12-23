// Whole-page test for praesentation.html ("Præsentation": oral Delprøve 1), headless Chrome over CDP (Node 22+), same harness
// as test-index.mjs.
//   node src/scripts/test-praesentation.mjs [path-to-praesentation.html] [scratch-dir] [port]
// Covers: the page and its assets, the top bar, empty state and routing (P-1, P-2), the chunking rules on the real example
// and on a fixture (P-3, P-4), split and join with their effect on marks and rounds (P-5), a round with hide-and-recall and
// the done screen (P-6), the next round with the missed pieces first and the reload (P-7), the timer (P-8: elapsed time from
// Date.now, overtime, pause on leaving, the length is stored, the sticky clock at 375 and 1280 px), the four question types with
// the speaker button (P-9: only on tap, only with a Danish voice), the language switch in place and English at load (P-10),
// and layout, console errors, requests and broken stored data (P-11). Storage key pd3.pres.v1.
// Before the page loads a stub replaces speechSynthesis (it never ends by itself: the test calls window.__endSpeech()) and
// Date.now gets a shift (window.__shift, in ms). Prints one "ok"/"FAIL" line per check, writes screenshots into the scratch
// dir, counts console errors as failures. Exit code 1 on any failure. Chrome is always muted and always killed.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const pagePath = path.resolve(process.argv[2] || path.resolve(here, "../../praesentation.html"));
const siteRoot = path.dirname(pagePath);
const pageFile = path.basename(pagePath);
const out = process.argv[3] || path.join(tmpdir(), "praesentation-test");
const port = process.argv[4] || "9366";
mkdirSync(out, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));

// never drive somebody else's Chrome: if anything already answers on the port, stop before launching
if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) {
  console.log(`port ${port} in use: another Chrome is listening there. Free it or pass another port. Nothing was run.`);
  process.exit(2);
}
if (!existsSync(pagePath)) { console.log(`${pagePath} does not exist. Build the page first (python3 src/scripts/render.py).`); process.exit(2); }
const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
process.on("exit", () => { try { chrome.kill(); } catch { /* already gone */ } });
setTimeout(() => { console.log("SAFETY TIMEOUT"); try { chrome.kill(); } catch { /* ignore */ } process.exit(2); }, 900000);

let tabs;
for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = {}; const consoleErrors = []; const requests = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") consoleErrors.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") consoleErrors.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") consoleErrors.push("log: " + d.params.entry.text.slice(0, 300) + " " + (d.params.entry.url || ""));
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
  console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 260) : ""));
};
const shotFull = async name => {
  const h = await ev(`Math.ceil(document.documentElement.scrollHeight)`), w = await ev(`window.innerWidth`);
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 16000), scale: 1 } });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
};
const waitFor = async (expr, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(`!!(${expr})`) === true) return true; await sleep(80); }
  return false;
};
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable"); await send("Network.enable");

// ── the stub installed before any page script ─────────────────────────────────────────────
const STUB = `(() => {
  window.__shift = 0; const realNow = Date.now.bind(Date); Date.now = () => realNow() + window.__shift;
  window.__spoken = []; window.__cancel = 0; let kept = null;
  const none = () => window.__voices ? window.__voices === "none" : (() => { try { return localStorage.getItem("test.voices") === "none"; } catch (e) { return false; } })();
  const stub = {
    getVoices() { return [{ lang: none() ? "en-US" : "da-DK", name: "Test", voiceURI: "t" }]; },
    speak(u) { window.__spoken.push({ text: u.text, lang: u.lang }); kept = u; },
    cancel() { window.__cancel++; kept = null; },
    pause() {}, resume() {}, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false, onvoiceschanged: null };
  window.__endSpeech = () => { const u = kept; kept = null; if (u && typeof u.onend === "function") u.onend({}); };
  Object.defineProperty(window, "speechSynthesis", { value: stub, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; this.lang = ""; this.voice = null; this.onend = null; this.onerror = null; } };
})();`;

// ── test data ─────────────────────────────────────────────────────────────────────────────
const EXAMPLE = [
  "Mit emne er hjemmearbejde. Først vil jeg fortælle, hvad hjemmearbejde er, og hvorfor flere og flere arbejder hjemme. Derefter vil jeg fokusere på fordele og ulemper ved det. Til sidst vil jeg sige, hvad jeg selv mener.",
  "Hjemmearbejde betyder, at man arbejder hjemme i stedet for på arbejdspladsen. Det blev meget almindeligt under coronakrisen, fordi mange virksomheder blev nødt til at sende deres medarbejdere hjem. I dag arbejder mange danskere stadig hjemme en eller to dage om ugen.",
  "Der er flere fordele ved hjemmearbejde. For det første sparer man tid, fordi man ikke skal køre til og fra arbejde. Fx bruger min nabo to timer om dagen på transport, så for hende er det en stor fordel. For det andet kan man ofte koncentrere sig bedre, fordi der er mere ro end på et kontor. For det tredje er det godt for miljøet, når færre mennesker kører bil.",
  "På den anden side er der også ulemper. Mange føler sig ensomme, fordi de ikke ser deres kolleger. Desuden kan det være svært at holde fri, når computeren altid står på køkkenbordet. Nogle arbejder derfor for meget.",
  "Hvis jeg skal tage stilling, mener jeg, at hjemmearbejde er en god idé, men ikke hver dag. Jeg tror, at en eller to dage om ugen er bedst, fordi man så både får ro og kontakt med sine kolleger. Tak, fordi I lyttede.",
].join("\n\n");
const EX1 = "Mit emne er hjemmearbejde. Først vil jeg fortælle, hvad hjemmearbejde er, og hvorfor flere og flere arbejder hjemme.";
const EX6 = "Fx bruger min nabo to timer om dagen på transport, så for hende er det en stor fordel.";
const EX12 = "Jeg tror, at en eller to dage om ugen er bedst, fordi man så både får ro og kontakt med sine kolleger. Tak, fordi I lyttede.";
const F = "Mit emne er transport. Jeg cykler hver dag. Det er sundt, og det er billigt, men om vinteren er det koldt.\n\nTil sidst vil jeg sige tak. Bl.a. fordi I lyttede. Det var f.eks. Danmark. Slut.";
const FP = ["Mit emne er transport. Jeg cykler hver dag.", "Det er sundt, og det er billigt, men om vinteren er det koldt.", "Til sidst vil jeg sige tak. Bl.a. fordi I lyttede.", "Det var f.eks. Danmark. Slut."];
const KEY = "pd3.pres.v1";
const stored = (over = {}, chunks = FP) => ({ [KEY]: { v: 1, text: chunks === FP ? F : chunks.join(" "), draft: chunks === FP ? F : chunks.join(" "), chunks: chunks.map(t => ({ t, m: null })), round: null, sec: 120, days: [], ...over } });
const mmss = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const wordsOf = s => s.split(/\s+/).filter(Boolean).length;
const countText = s => { const w = wordsOf(s); return `${w} ord · ca. ${mmss(Math.round(w / 125 * 60))} min.`; };
const TYPES = [
  { k: "opklarende", title: "Opklarende spørgsmål", tpl: "Du sagde, at … Vil du godt forklare det lidt nærmere?",
    ex: ["Du sagde, at hjemmearbejde er blevet meget almindeligt. Vil du godt forklare det lidt nærmere?", "Du sagde, at nogle arbejder for meget. Hvad mener du med det?"],
    en: ["You said that working from home has become very common. Could you explain that a bit more?", "You said that some people work too much. What do you mean by that?"],
    start: ["Ja, det, jeg mener, er, at …"] },
  { k: "uddybende", title: "Uddybende spørgsmål", tpl: "Du sagde, at … Kan du ikke fortælle lidt mere om det?",
    ex: ["Du sagde, at mange føler sig ensomme. Kan du ikke fortælle lidt mere om det?", "Du nævnte din nabo. Kan du fortælle lidt mere om hende?"],
    en: ["You said that many people feel lonely. Could you tell me a bit more about that?", "You mentioned your neighbour. Can you tell me a bit more about her?"],
    start: ["Ja. Fx … Og desuden …"] },
  { k: "begrundelse", title: "Forklaring og begrundelse", tpl: "Du sagde, at …, men hvorfor tror du så, at …?",
    ex: ["Du sagde, at man koncentrerer sig bedre hjemme, men hvorfor tror du så, at mange gerne vil tilbage på kontoret?", "Hvorfor tror du, at hjemmearbejde blev så almindeligt under coronakrisen?"],
    en: ["You said that people concentrate better at home, but why do you think so many want to go back to the office?", "Why do you think working from home became so common during the corona crisis?"],
    start: ["Det tror jeg, fordi … En anden årsag er, at …"] },
  { k: "stillingtagen", title: "Stillingtagen og argumentation", tpl: "Mener du, at …? Hvorfor?/Hvorfor ikke?",
    ex: ["Mener du, at chefen skal bestemme, om man må arbejde hjemme? Hvorfor?/Hvorfor ikke?", "Mener du, at alle skal have ret til at arbejde hjemme én dag om ugen? Hvorfor?/Hvorfor ikke?"],
    say: ["Mener du, at chefen skal bestemme, om man må arbejde hjemme? Hvorfor? Eller hvorfor ikke?", "Mener du, at alle skal have ret til at arbejde hjemme én dag om ugen? Hvorfor? Eller hvorfor ikke?"],
    en: ["Do you think the boss should decide whether people may work from home? Why / why not?", "Do you think everyone should have the right to work from home one day a week? Why / why not?"],
    start: ["Ja, det mener jeg, fordi …", "Nej, det mener jeg ikke, fordi …"] },
];

// ── helpers ───────────────────────────────────────────────────────────────────────────────
const J = JSON.stringify;
const V = `(e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden")`;
const txt = sel => ev(`(() => { const e = document.querySelector(${J(sel)}); return e ? e.textContent.trim() : null; })()`);
const txts = sel => ev(`[...document.querySelectorAll(${J(sel)})].map(e => e.textContent.trim())`);
const count = sel => ev(`document.querySelectorAll(${J(sel)}).length`);
const exists = sel => ev(`!!document.querySelector(${J(sel)})`);
const vis = sel => ev(`${V}(document.querySelector(${J(sel)}))`);
const click = async (sel, wait = 60) => { const r = await ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return false; e.click(); return true; })()`); await sleep(wait); return r; };
const attr = (sel, a) => ev(`(() => { const e = document.querySelector(${J(sel)}); return e ? e.getAttribute(${J(a)}) : null; })()`);
const store = () => ev(`(() => { try { return JSON.parse(localStorage.getItem(${J(KEY)})); } catch (e) { return "ERR"; } })()`);
const pieces = () => txts("#prChunks li.chunk .ctext");
const viewName = () => ev(`(document.querySelector("[data-view]") || {}).dataset ? document.querySelector("[data-view]").dataset.view : null`);
const go = async h => { await ev(`location.hash = ${J(h)}; 1`); await waitFor(`(document.querySelector("[data-view]") || {dataset: {}}).dataset.view === ${J(h.slice(1))}`); await sleep(120); };
const setField = async v => { await ev(`(() => { const t = document.querySelector("#prText"); t.value = ${J(v)}; t.dispatchEvent(new Event("input", { bubbles: true })); })()`); await sleep(40); };
const errsFrom = n => consoleErrors.slice(n);
const today = () => ev(`(() => { const d = new Date(), p = x => String(x).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })()`);
const ready = (file) => file === pageFile ? `document.querySelector("[data-view]")` : `document.querySelector(".nav")`;
const rawStore = () => ev(`(() => { try { return localStorage.getItem(${J(KEY)}); } catch (e) { return "ERR"; } })()`);
/** the stored state that a reload must give back: text, draft, pieces, sec, days, and the round if there was one (the page starts a
    round by itself when it opens #oev, so a stored round of null may legitimately become a round) */
const sameState = (a, b) => {
  if (a === b) return true;
  try {
    const x = JSON.parse(a), y = JSON.parse(b), pick = o => ({ text: o.text, draft: o.draft, chunks: o.chunks, sec: o.sec, days: o.days, round: x.round === null ? undefined : o.round });
    return JSON.stringify(pick(x)) === JSON.stringify(pick(y));
  } catch (e) { return false; }
};
/** Reload and wait until the new document sees what the old one stored. On a busy machine Chrome can hand the new document an older
    copy of localStorage than the one the old document wrote (seen with a load average of 20+: the values come back as they were
    several steps earlier), and the checks after the reload would then fail for a reason that is not the page's. The page's own
    writes are checked before the reload (store()); this checks what it does with what is stored. So: take the stored value before
    (or the value the caller expects, as a function of the raw string); after the reload wait up to 3 s for it; if it is not there,
    put the snapshot back from the new document and reload again (3 attempts, 15 s timeouts). Anything that still fails is reported as
    a harness failure, not as a page failure. */
const reload = async (expect) => {
  const snap = expect ? null : await rawStore();
  const want = expect || (raw => sameState(snap, raw));
  for (let attempt = 1; attempt <= 3; attempt++) {
    await ev(`window.__marker = 1; 1`);
    await send("Page.reload");
    const gone = await waitFor(`window.__marker === undefined`, 15000), up = await waitFor(`document.querySelector("[data-view]")`, 15000);
    if (gone && up) {
      for (const end = Date.now() + 3000; Date.now() < end;) {
        if (want(await rawStore())) { if (attempt > 1) console.log(`#    (reload needed ${attempt} attempts: the machine is busy)`); await sleep(200); return true; }
        await sleep(100);
      }
      console.log(`#    reload attempt ${attempt}: the new document saw an older state than the old one stored`);
      if (!expect) await ev(`(() => { try { ${snap === null ? `localStorage.removeItem(${J(KEY)})` : `localStorage.setItem(${J(KEY)}, ${J(snap)})`}; } catch (e) {} })()`);
      await sleep(500);
    }
  }
  check("harness: the page did not reload with its stored state", false, await rawStore());
  return false;
};
let scriptId = null;
/** open a page with localStorage replaced by `seed` (key → value; strings are stored as they are, anything else as JSON), in a
    viewport, a colour scheme, a language and at a hash. The seed is written by a new-document script that runs for this one load
    only: once the page is up the script is replaced by one that installs only the speech and Date stub, so a reload (or the page's
    own pagehide write) can never be overwritten by the seed again, however slow the machine is. */
async function load(seed = {}, { width = 1280, dark = false, lang = "da", hash = "", file = pageFile } = {}) {
  await send("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 812 : 900, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  if (scriptId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  const entries = Object.entries({ "pd3.theme": dark ? "dark" : "light", "pd3.lang": lang, ...seed })
    .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
  const source = `(() => { try { localStorage.clear(); for (const [k, v] of ${J(entries)}) localStorage.setItem(k, v); } catch (e) {} })();` + STUB;
  scriptId = (await send("Page.addScriptToEvaluateOnNewDocument", { source })).result.identifier;
  await send("Page.navigate", { url: "about:blank" }); await sleep(40);
  await send("Page.navigate", { url: "file://" + path.join(siteRoot, file) + hash });
  if (!await waitFor(ready(file), 15000)) check("harness: the page did not load " + file, false);
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  scriptId = (await send("Page.addScriptToEvaluateOnNewDocument", { source: STUB })).result.identifier;
  await sleep(200);
}
const useExample = async () => { await click(".useex", 150); await waitFor(`document.querySelectorAll("#prChunks li.chunk").length > 0 || document.querySelector("[data-view=oev]") || document.querySelector("[data-view=tid]")`); };
/** mark the current piece: hide, show, then kan / ikke */
const doPiece = async mark => { await click("#prStep"); await click("#prStep"); await click(mark === "kan" ? "#prKan" : "#prIkke", 80); };
const head = () => txt("#prRoundHead");
const cardI = () => attr("#prCard", "data-i");
const clock = () => txt("#prClock");

// ── P-1 the page, its assets and the top bar ───────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { file: "index.html" });
  const indexNav = await ev(`[...document.querySelectorAll(".nav a")].map(a => [a.getAttribute("href"), a.textContent.trim()])`);
  await load();
  check("P-1 title", await ev(`document.title`) === "Præsentation · PD3", await ev(`document.title`));
  const srcOf = f => [...new Set(readFileSync(path.join(siteRoot, f), "utf8").match(/assets\/[A-Za-z0-9._-]+/g) || [])].sort();
  const mine = srcOf(pageFile), theirs = srcOf("index.html");
  check("P-1 loads the same assets as index.html (css, common js, data js)", mine.length >= 3 && JSON.stringify(mine) === JSON.stringify(theirs), { mine, theirs });
  check("P-1 every asset it loads exists", mine.every(a => existsSync(path.join(siteRoot, a))), mine);
  const nav = await ev(`[...document.querySelectorAll(".nav a")].map(a => [a.getAttribute("href"), a.textContent.trim()])`);
  check("P-1 top bar links equal index.html's (no new link)", JSON.stringify(nav) === JSON.stringify(indexNav), { nav, indexNav });
  check("P-1 first link reads I dag, only Mundtlig is marked (aria-current=true)", nav[0] && nav[0][1] === "I dag"
    && await ev(`[...document.querySelectorAll(".nav a")].map(a => a.getAttribute("aria-current") || "").join("|")`) === "|true|||");
  const tabs = await ev(`[...document.querySelectorAll("#tabs button")].map(b => [b.dataset.go, b.textContent.trim()])`);
  check("P-1 four tabs with the Danish labels", JSON.stringify(tabs) === JSON.stringify([["#tekst", "Din tekst"], ["#oev", "Øv udenad"], ["#tid", "Hele talen"], ["#spm", "Spørgsmål"]]), tabs);
  check("P-1 the current tab is aria-pressed", await ev(`[...document.querySelectorAll("#tabs button")].map(b => b.getAttribute("aria-pressed")).join(",")`) === "true,false,false,false");
  check("P-1 h1, footer, one view root", await txt("h1") !== null && /^Præsentation/.test(await txt("h1")) && await exists("footer.foot") && await count("[data-view]") === 1, await txt("h1"));
  check("P-1 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-2 empty storage ──────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  check("P-2 empty storage, no hash → #tekst", await ev(`location.hash`) === "#tekst" && await viewName() === "tekst");
  check("P-2 #prStart has 3 steps", await count("#prStart ol li") === 3 && /Sådan kommer du i gang/.test(await txt("#prStart")));
  check("P-2 #prExample shows the example with an AI tag and the use button", /Mit emne er hjemmearbejde/.test(await txt("#prExample")) && await exists("#prExample .ai") && await exists("#prExample .useex") && await ev(`document.querySelector("#prExample").tagName`) !== "DETAILS");
  check("P-2 no pieces list without text", !await exists("#prPieces"));
  await go("#oev");
  check("P-2 #oev says there is no text, with link and use button", await exists(".prEmpty") && await exists('.prEmpty a[href="#tekst"]') && await exists(".prEmpty .useex") && /Du har ingen tekst endnu\./.test(await txt(".prEmpty")), await txt(".prEmpty"));
  await go("#tid");
  check("P-2 #tid says so too, clock 2:00", await exists(".prEmpty") && await exists('.prEmpty a[href="#tekst"]') && await exists(".prEmpty .useex") && /Uret virker også uden tekst\./.test(await txt(".prEmpty")) && await clock() === "2:00", await txt(".prEmpty"));
  await click("#prGo", 400);
  check("P-2 the timer starts without text", await attr("#prTimer", "data-state") === "running" && await txt("#prGo") === "Pause");
  await click("#prGo", 100);
  check("P-2 and pauses", await attr("#prTimer", "data-state") === "paused" && await txt("#prGo") === "Fortsæt");
  await go("#spm");
  check("P-2 #spm works without text: 4 types", await count(".qtype") === 4);
  // routing
  await load(stored());
  check("P-2 saved text and no hash → #oev", await ev(`location.hash`) === "#oev" && await viewName() === "oev", await ev(`location.hash`));
  await load(stored(), { hash: "#bogus" });
  check("P-2 an unknown hash → #tekst", await ev(`location.hash`) === "#tekst" && await viewName() === "tekst", await ev(`location.hash`));
  await click('#tabs [data-go="#spm"]', 150);
  check("P-2 a tab click changes the view and aria-pressed", await viewName() === "spm" && await ev(`[...document.querySelectorAll("#tabs button")].map(b => b.getAttribute("aria-pressed")).join(",")`) === "false,false,false,true");
  check("P-2 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-3 the example ────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { hash: "#tekst" });
  await useExample();
  const ps = await pieces();
  check("P-3 'Brug eksemplet' gives 12 pieces", ps.length === 12, ps.length);
  check("P-3 piece 1, 6 and 12 exactly as the rules cut them", ps[0] === EX1 && ps[5] === EX6 && ps[11] === EX12, [ps[0], ps[5], ps[11]]);
  check("P-3 the field holds the example and the count reads 228 ord · ca. 1:49 min.", await ev(`document.querySelector("#prText").value`) === EXAMPLE && await txt("#prCount") === "228 ord · ca. 1:49 min.", await txt("#prCount"));
  const s = await store();
  check("P-3 stored text equals the example, 12 chunks without marks, round null", s && s.text === EXAMPLE && s.chunks.length === 12 && s.chunks.every(c => c.m === null) && s.round === null, s && [s.text === EXAMPLE, s.chunks && s.chunks.length, s.round]);
  check("P-3 start steps are gone, the example sits in a details with no use button", !await exists("#prStart") && await ev(`document.querySelector("#prExample").tagName`) === "DETAILS" && !await exists("#prExample .useex"));
  check("P-3 numbered list and heading", await ev(`document.querySelector("#prChunks").tagName`) === "OL" && /12 stykker/.test(await txt("#prPieces .n")) && await exists("a#prToOev"), await txt("#prPieces .n"));
  check("P-3 each piece has its own mark span, hidden when empty", await ev(`[...document.querySelectorAll("#prChunks .cmark")].every(m => !(${V})(m))`) === true);
  check("P-3 the pieces are in a lang=da element", await ev(`[...document.querySelectorAll("#prChunks .ctext")].every(p => p.closest("[lang]").getAttribute("lang") === "da")`) === true);
  // the cues (hidden step, missed list, outline) must tell the pieces apart: the example has two pieces that begin "For det"
  await go("#tid");
  const cuesTid = await txts("#prCues li");
  check("P-3 the 12 cues on #tid are all different, the two 'For det' pieces get more words", cuesTid.length === 12 && new Set(cuesTid).size === 12 && cuesTid.filter(c => /^For det/.test(c)).length === 2 && cuesTid.every(c => /…( \(\d+\))?$/.test(c) && !/,\s…/.test(c)), cuesTid);
  check("P-3 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-4 typing, saving, the draft ──────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { hash: "#tekst" });
  await setField(F);
  check("P-4 the count follows the typing", await txt("#prCount") === countText(F), await txt("#prCount"));
  check("P-4 the unsaved text shows the 'changed' note", await vis("#prChanged") === true);
  await ev(`document.querySelector("#prSave").focus(); 1`);   // a real tap focuses the button first
  await click("#prSave", 100);
  check("P-4 'Gem og del op' gives 4 pieces with the exact texts", JSON.stringify(await pieces()) === JSON.stringify(FP), await pieces());
  check("P-4 status reads Gemt · 4 stykker", await txt("#prStatus") === "Gemt · 4 stykker", await txt("#prStatus"));
  check("P-4 the note is gone after saving and focus stays on the button", await vis("#prChanged") === false && await ev(`document.activeElement.id`) === "prSave", [await vis("#prChanged"), await ev(`document.activeElement.id`)]);
  let s = await store();
  check("P-4 stored text and chunks", s && s.text === F && s.chunks.length === 4 && s.round === null, s && [s.text === F, s.chunks.length]);
  // the line "Gemt · n stykker" follows a split and a join
  await click('.chunk[data-i="1"] .split', 100);
  check("P-4 after a split the status line counts 5 pieces", await txt("#prStatus") === "Gemt · 5 stykker" && await count("#prChunks li.chunk") === 5, await txt("#prStatus"));
  await click('.chunk[data-i="1"] .merge', 100);
  check("P-4 after the join the status line counts 4 pieces again, the pieces are F's", await txt("#prStatus") === "Gemt · 4 stykker" && JSON.stringify(await pieces()) === JSON.stringify(FP), [await txt("#prStatus"), await pieces()]);
  await reload();
  check("P-4 after reload the field is F and 4 pieces are there", await ev(`document.querySelector("#prText").value`) === F && JSON.stringify(await pieces()) === JSON.stringify(FP) && await vis("#prChanged") === false);
  await setField(F + " Og mere.");
  check("P-4 typing more shows #prChanged at once", await vis("#prChanged") === true);
  await sleep(500);
  await reload();
  check("P-4 after 400 ms and a reload the draft is in the field and the note is visible", await ev(`document.querySelector("#prText").value`) === F + " Og mere." && await vis("#prChanged") === true);
  check("P-4 the saved pieces are unchanged by the draft", JSON.stringify(await pieces()) === JSON.stringify(FP) && (await store()).text === F);
  // a very quick reload must not lose the typing (flush on pagehide)
  await setField(F + " Hurtigt."); await reload(raw => { try { return JSON.parse(raw).draft === F + " Hurtigt."; } catch (e) { return false; } });
  check("P-4 typing right before a reload is kept (flush on pagehide)", await ev(`document.querySelector("#prText").value`) === F + " Hurtigt.");
  // unchanged text does not touch marks
  await setField(F); await click("#prSave", 100);
  await ev(`(() => { const s = JSON.parse(localStorage.getItem(${J(KEY)})); s.chunks[0].m = "kan"; localStorage.setItem(${J(KEY)}, JSON.stringify(s)); })()`);
  await reload(); await click("#prSave", 100);
  check("P-4 saving the unchanged text keeps the marks", (await store()).chunks[0].m === "kan");
  // a short piece cannot be split
  await setField("Tak for nu.\n\nDet var min præsentation om transport i Danmark."); await click("#prSave", 100);
  check("P-4 a one-sentence piece of fewer than 4 words has a disabled split button", await ev(`document.querySelector('.chunk[data-i="0"] .split').disabled`) === true && await ev(`document.querySelector('.chunk[data-i="1"] .split').disabled`) === false, await pieces());
  // an empty field clears text, draft and pieces and keeps sec and days
  await setField(F); await click("#prSave", 100);
  await ev(`(() => { const s = JSON.parse(localStorage.getItem(${J(KEY)})); s.sec = 150; s.days = ["2026-12-01"]; localStorage.setItem(${J(KEY)}, JSON.stringify(s)); })()`);
  await reload(); await setField(""); await click("#prSave", 100);
  s = await store();
  check("P-4 an empty field clears text, draft and pieces and keeps sec and days", s && s.text === "" && s.draft === "" && s.chunks.length === 0 && s.sec === 150 && JSON.stringify(s.days) === '["2026-12-01"]' && !await exists("#prPieces") && await exists("#prStart"), s);
  check("P-4 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-5 split and join ─────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load(stored(), { hash: "#tekst" });
  check("P-5 the split button reads 'Del i to', the labels name the piece", await txt('.chunk[data-i="1"] .split') === "Del i to" && await attr('.chunk[data-i="1"] .split', "aria-label") === "Del stykke 2 i to"
    && await txt('.chunk[data-i="0"] .merge') === "Sæt sammen med næste" && await attr('.chunk[data-i="0"] .merge', "aria-label") === "Sæt stykke 1 sammen med stykke 2");
  await click('.chunk[data-i="1"] .split', 100);
  let ps = await pieces();
  check("P-5 split piece 2 → 5 pieces", ps.length === 5 && ps[1] === "Det er sundt, og det er billigt," && ps[2] === "men om vinteren er det koldt.", ps);
  await click('.chunk[data-i="0"] .merge', 100);
  ps = await pieces();
  check("P-5 join pieces 1 and 2 → 4 pieces", ps.length === 4 && ps[0] === "Mit emne er transport. Jeg cykler hver dag. Det er sundt, og det er billigt,", ps);
  check("P-5 the last piece has no 'Sæt sammen' button", !await exists('.chunk[data-i="3"] .merge') && await exists('.chunk[data-i="2"] .merge'));
  const before = await pieces();
  await reload();
  check("P-5 after reload the list is the same", JSON.stringify(await pieces()) === JSON.stringify(before) && (await store()).chunks.length === 4);
  // split the first piece (two sentences: cut at the sentence)
  await load(stored(), { hash: "#tekst" });
  await click('.chunk[data-i="0"] .split', 100);
  ps = await pieces();
  check("P-5 split piece 1 cuts between the sentences", ps.length === 5 && ps[0] === "Mit emne er transport." && ps[1] === "Jeg cykler hver dag.", ps.slice(0, 2));
  // a split ends a round and clears the marks of the two halves
  const marks = { chunks: FP.map((t, i) => ({ t, m: [ "kan", "ikke", null, "ikke"][i] })), round: { n: 1, order: [0, 1, 2, 3], pos: 2 } };
  await load(stored(marks), { hash: "#tekst" });
  check("P-5 marks are shown on the pieces", await attr('.chunk[data-i="1"] .cmark', "data-m") === "ikke" && await txt('.chunk[data-i="1"] .cmark') === "Ikke endnu" && await txt('.chunk[data-i="0"] .cmark') === "Kan den" && await vis('.chunk[data-i="2"] .cmark') === false);
  await click('.chunk[data-i="1"] .split', 100);
  let s = await store();
  check("P-5 a split during a round sets round to null and clears the two halves' marks", s.round === null && s.chunks.length === 5 && s.chunks[1].m === null && s.chunks[2].m === null && s.chunks[0].m === "kan" && s.chunks[4].m === "ikke", s && [s.round, s.chunks.map(c => c.m)]);
  await go("#oev");
  check("P-5 the next round starts with the 'Ikke endnu' piece (missed first after a split)", await head() === "Runde 1 · stykke 1 af 5" && await cardI() === "4", [await head(), await cardI()]);
  // a join does the same
  await load(stored(marks), { hash: "#tekst" });
  await click('.chunk[data-i="0"] .merge', 100);
  s = await store();
  check("P-5 a join during a round sets round to null and clears the joined piece's mark", s.round === null && s.chunks.length === 3 && s.chunks[0].m === null && s.chunks[2].m === "ikke", s && [s.round, s.chunks.map(c => c.m)]);
  await go("#oev");
  check("P-5 after the join the 'Ikke endnu' pieces come first, in text order", await head() === "Runde 1 · stykke 1 af 3" && await cardI() === "2", [await head(), await cardI()]);
  // English
  await load(stored(), { hash: "#tekst", lang: "en" });
  check("P-5 English: 'Split in two', 'Join with the next' and the labels", await txt('.chunk[data-i="0"] .split') === "Split in two" && await attr('.chunk[data-i="0"] .split', "aria-label") === "Split piece 1 in two"
    && await txt('.chunk[data-i="0"] .merge') === "Join with the next" && await attr('.chunk[data-i="0"] .merge', "aria-label") === "Join piece 1 with piece 2", [await txt('.chunk[data-i="0"] .split'), await txt('.chunk[data-i="0"] .merge')]);
  check("P-5 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-6 a round ────────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load(stored(), { hash: "#oev" });
  check("P-6 head reads Runde 1 · stykke 1 af 4", await head() === "Runde 1 · stykke 1 af 4", await head());
  check("P-6 read step shows piece 1 and the instruction", await attr("#prCard", "data-step") === "read" && await txt("#prCard .ctext") === FP[0] && await txt("#prStep") === "Skjul teksten" && /Læs stykket højt/.test(await txt("#prInstr")), [await attr("#prCard", "data-step"), await txt("#prStep")]);
  check("P-6 the progress bar is there and the piece is not marked missed", await exists(".bar") && !await exists("#prMissedBadge"));
  await click("#prStep");
  check("P-6 hidden step: no .ctext, the text is not in the card, the cue is shown", await attr("#prCard", "data-step") === "hidden" && !await exists("#prCard .ctext") && !/transport/.test(await txt("#prCard")) && /Begynder med/.test(await txt("#prCard .cue")) && /Mit emne …/.test(await txt("#prCard .cue")), await txt("#prCard"));
  check("P-6 hidden step: button 'Vis teksten', instruction, focus on the button", await txt("#prStep") === "Vis teksten" && /Sig stykket højt uden at kigge/.test(await txt("#prInstr")) && await ev(`document.activeElement.id`) === "prStep", await ev(`document.activeElement.id`));
  await click("#prStep");
  check("P-6 check step: text again, 'Kan den' and 'Ikke endnu', focus on 'Kan den'", await attr("#prCard", "data-step") === "check" && await txt("#prCard .ctext") === FP[0] && await txt("#prKan") === "Kan den" && await txt("#prIkke") === "Ikke endnu" && await ev(`document.activeElement.id`) === "prKan" && /Kunne du sige det hele/.test(await txt("#prInstr")), await ev(`document.activeElement.id`));
  await click("#prKan", 80);
  check("P-6 marking moves to piece 2 at the read step and stores the mark and position", await head() === "Runde 1 · stykke 2 af 4" && await attr("#prCard", "data-step") === "read" && await cardI() === "1" && (await store()).chunks[0].m === "kan" && (await store()).round.pos === 1, [await head(), await store()]);
  await doPiece("ikke"); await doPiece("kan");
  check("P-6 head after three pieces", await head() === "Runde 1 · stykke 4 af 4", await head());
  await doPiece("ikke");
  check("P-6 after the last piece the round is done: 2 af 4 kan du.", await exists("#prDone") && await txt("#prDoneLine") === "2 af 4 kan du." && /Runde 1 er færdig/.test(await txt("#prDone h2")), [await txt("#prDoneLine"), await txt("#prDone h2")]);
  check("P-6 the missed pieces are listed by their first words", JSON.stringify(await txts("#prMissed li")) === JSON.stringify(["Det er …", "Det var …"]), await txts("#prMissed li"));
  check("P-6 new-round button 'de svære først', link to #tid, focus on the button", await txt("#prNewRound") === "Ny runde · de svære først" && await exists('a.go.ghost[href="#tid"]') && await ev(`document.activeElement.id`) === "prNewRound", [await txt("#prNewRound"), await ev(`document.activeElement.id`)]);
  const t = await today(), s = await store();
  check("P-6 the stored days contain today, the marks are stored", s.days.includes(t) && s.chunks.map(c => c.m).join(",") === "kan,ikke,kan,ikke", s);
  check("P-6 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-7 the next round ─────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const marks = FP.map((t, i) => ({ t, m: ["kan", "ikke", "kan", "ikke"][i] }));
  await load(stored({ chunks: marks, round: { n: 1, order: [0, 1, 2, 3], pos: 4 } }), { hash: "#oev" });
  check("P-7 seeded done screen", await exists("#prDone") && await txt("#prDoneLine") === "2 af 4 kan du.");
  await click("#prNewRound", 100);
  check("P-7 'Ny runde' → Runde 2 · stykke 1 af 4 on piece index 1, with the 'missed last time' badge", await head() === "Runde 2 · stykke 1 af 4" && await cardI() === "1" && await txt("#prMissedBadge") === "Ikke endnu sidste gang", [await head(), await cardI(), await txt("#prMissedBadge")]);
  check("P-7 the stored round is { n: 2, order: [1, 3, 0, 2], pos: 0 }", JSON.stringify((await store()).round) === JSON.stringify({ n: 2, order: [1, 3, 0, 2], pos: 0 }), (await store()).round);
  await doPiece("kan");
  await reload();
  check("P-7 after reload: Runde 2 · stykke 2 af 4 on piece index 3, at the read step", await head() === "Runde 2 · stykke 2 af 4" && await cardI() === "3" && await attr("#prCard", "data-step") === "read", [await head(), await cardI()]);
  check("P-7 piece 4 is still marked missed last time", await txt("#prMissedBadge") === "Ikke endnu sidste gang");
  await doPiece("kan"); await doPiece("kan"); await doPiece("kan");
  check("P-7 all kan → 4 af 4 kan du., no missed list, button 'Ny runde'", await txt("#prDoneLine") === "4 af 4 kan du." && !await exists("#prMissed") && await txt("#prNewRound") === "Ny runde", [await txt("#prDoneLine"), await txt("#prNewRound")]);
  await click("#prNewRound", 100);
  check("P-7 round 3 starts in text order when nothing is missed", await head() === "Runde 3 · stykke 1 af 4" && await cardI() === "0", [await head(), await cardI()]);
  check("P-7 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-8 the timer ──────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load(stored(), { hash: "#tid" });
  check("P-8 clock 2:00, 2:00 pressed, idle line", await clock() === "2:00" && await attr('#prLen [data-sec="120"]', "aria-pressed") === "true" && await txt("#prState") === "Tryk Start, og sig hele din præsentation." && await txt("#prGo") === "Start", [await clock(), await txt("#prState")]);
  check("P-8 four lengths 1:30 2:00 2:30 3:00", JSON.stringify(await txts("#prLen button")) === JSON.stringify(["1:30", "2:00", "2:30", "3:00"]), await txts("#prLen button"));
  check("P-8 the length buttons are outside the sticky timer", await ev(`!document.querySelector("#prTimer").contains(document.querySelector("#prLen"))`) === true);
  await click("#prGo"); await sleep(1300);
  await waitFor(`document.querySelector("#prClock").textContent.trim() !== "2:00"`, 4000);
  const c1 = await clock();
  check("P-8 after 1.3 s the clock reads 1:59 or 1:58 (a slow machine may show a second or two more)", /^1:5\d$/.test(c1), c1);
  check("P-8 running: length buttons disabled, button Pause", await ev(`[...document.querySelectorAll("#prLen button")].every(b => b.disabled)`) === true && await txt("#prGo") === "Pause" && await txt("#prState") === "Tiden løber …", [await txt("#prGo"), await txt("#prState")]);
  await ev(`window.__shift += 130000; 1`);
  await waitFor(`/^\\+0:1\\d$/.test(document.querySelector("#prClock").textContent.trim())`, 2500);
  const co = await clock();
  check("P-8 overtime: +0:1x, data-over, 'Tiden er gået' line", /^\+0:1\d$/.test(co) && await attr("#prClock", "data-over") === "1" && await txt("#prState") === "Tiden er gået. Slut af med en kort konklusion.", [co, await txt("#prState")]);
  const cols = await ev(`(() => { const p = document.createElement("span"); p.setAttribute("style", "color: var(--bad)"); document.querySelector("#app").appendChild(p); const a = getComputedStyle(p).color, b = getComputedStyle(document.querySelector("#prClock")).color; p.remove(); return [a, b]; })()`);
  check("P-8 overtime clock is in the error colour", cols[0] === cols[1] && cols[0] !== "", cols);
  await click("#prGo", 100);
  const st = await txt("#prState"), frozen = await clock();
  check("P-8 Pause → 'Du talte 2:1x.' and the button reads Fortsæt", /^Du talte 2:1\d\.$/.test(st) && await txt("#prGo") === "Fortsæt" && await attr("#prTimer", "data-state") === "paused", [st, await txt("#prGo")]);
  await sleep(1000);
  check("P-8 paused: the clock no longer changes", await clock() === frozen, [frozen, await clock()]);
  const days = (await store()).days;
  check("P-8 pausing after 30 s or more adds today to days", days.includes(await today()), days);
  await click("#prGo", 100); await sleep(300);
  check("P-8 Fortsæt → running again", await attr("#prTimer", "data-state") === "running");
  await click('#tabs [data-go="#tid"]', 150);
  check("P-8 a tap on the tab you are on leaves a running timer running", await attr("#prTimer", "data-state") === "running" && await exists("#prClock"), await attr("#prTimer", "data-state"));
  await click("#prReset", 100);
  check("P-8 Nulstil → 2:00, idle, button Start, lengths enabled", await clock() === "2:00" && await attr("#prTimer", "data-state") === "idle" && await txt("#prGo") === "Start" && await attr("#prClock", "data-over") !== "1" && await ev(`[...document.querySelectorAll("#prLen button")].every(b => !b.disabled)`) === true, [await clock(), await txt("#prGo")]);
  await click('#prLen [data-sec="180"]', 100);
  check("P-8 choosing 3:00 → clock 3:00, pressed, stored", await clock() === "3:00" && await attr('#prLen [data-sec="180"]', "aria-pressed") === "true" && (await store()).sec === 180);
  await reload();
  check("P-8 after reload still 3:00 and idle", await clock() === "3:00" && await attr("#prTimer", "data-state") === "idle");
  await click("#prGo", 1400);
  await go("#spm");
  await go("#tid");
  check("P-8 leaving to #spm while running and coming back → paused", await attr("#prTimer", "data-state") === "paused" && await txt("#prGo") === "Fortsæt" && /^Du talte/.test(await txt("#prState")), [await attr("#prTimer", "data-state"), await txt("#prState")]);
  const c2 = await clock();
  await sleep(600);
  check("P-8 the clock stays put while paused after the route change", await clock() === c2 && c2 !== "3:00", c2);
  // the whole text and the sticky clock
  for (const width of [375, 1280]) {
    await load({}, { width, hash: "#tid" });
    await useExample();
    await click("#prShowAll", 100);
    check(`P-8 at ${width} px: 'Vis hele teksten' shows the whole text`, await vis("#prFull") === true && /Mit emne er hjemmearbejde/.test(await txt("#prFull")));
    await click("#prGo", 200);
    await ev(`window.scrollTo(0, document.documentElement.scrollHeight); 1`); await sleep(300);
    const m = await ev(`(() => { const c = document.querySelector("#prClock").getBoundingClientRect(), t = document.querySelector("#prTimer").getBoundingClientRect();
      return { y: Math.round(window.scrollY), top: Math.round(c.top), bottom: Math.round(c.bottom), vh: window.innerHeight, left: Math.round(c.left), right: Math.round(c.right), vw: window.innerWidth, h: Math.round(t.height) }; })()`);
    check(`P-8 at ${width} px: page scrolled to the bottom, #prClock fully inside the viewport (sticky)`, m.y > 50 && m.top >= 0 && m.bottom <= m.vh && m.left >= 0 && m.right <= m.vw, m);
    check(`P-8 at ${width} px: #prTimer is at most 260 px high`, m.h <= 260, m.h);
    await shotFull(`pres-timer-sticky-${width}`);
  }
  check("P-8 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-9 the four question types and the speaker button ─────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { hash: "#spm" });
  check("P-9 nothing is spoken at load", await ev(`window.__spoken.length`) === 0 && await ev(`window.__cancel`) >= 0);
  check("P-9 four .qtype in the booklet's order with the Danish titles", JSON.stringify(await ev(`[...document.querySelectorAll(".qtype")].map(s => [s.dataset.type, (s.querySelector(".da") || {}).textContent])`)) === JSON.stringify(TYPES.map(t => [t.k, t.title])), await ev(`[...document.querySelectorAll(".qtype")].map(s => [s.dataset.type, (s.querySelector(".da") || {}).textContent])`));
  check("P-9 each template equals the booklet's", JSON.stringify(await txts(".qtype .tpl")) === JSON.stringify(TYPES.map(t => t.tpl)), await txts(".qtype .tpl"));
  for (const t of TYPES) {
    const r = await ev(`(() => { const s = document.querySelector('.qtype[data-type="${t.k}"]'); const lis = [...s.querySelectorAll("ol.ex li")];
      return { n: lis.length, q: lis.map(l => l.querySelector("p.q").textContent.trim()), qlang: lis.map(l => l.querySelector("p.q").getAttribute("lang")), en: lis.map(l => (l.querySelector(".en") || {}).textContent), enLang: lis.map(l => (l.querySelector(".en") || {}).lang),
        au: lis.map(l => !!l.querySelector("button.au.tts")), ai: s.querySelectorAll(".ai").length, start: (s.querySelector(".starter") || {}).textContent || "", tplLabel: [...s.querySelectorAll(".lbl")].map(l => l.textContent.trim()) }; })()`);
    check(`P-9 ${t.k}: 2 examples in Danish with the English line and a speaker`, r.n === 2 && JSON.stringify(r.q) === JSON.stringify(t.ex) && r.qlang.every(l => l === "da") && JSON.stringify(r.en.map(e => e && e.trim())) === JSON.stringify(t.en) && r.enLang.every(l => l === "en") && r.au.every(Boolean), r);
    check(`P-9 ${t.k}: AI tag, labels and 'Start dit svar' line`, r.ai >= 1 && r.tplLabel.some(l => l.startsWith("Fra eksaminatorhæftet")) && r.tplLabel.some(l => l.startsWith("Eksempler")) && r.tplLabel.some(l => l.startsWith("Start dit svar")) && t.start.every(x => r.start.includes(x)), [r.ai, r.tplLabel, r.start]);
  }
  const fr = await ev(`(() => { const f = document.querySelector("#prFrame"), li = [...f.querySelectorAll("ol li")]; const q = document.querySelector(".qtype");
    return { n: li.length, labels: li.map(l => l.querySelector("b").textContent.trim()), starters: li.map(l => l.textContent), ai: !!f.querySelector(".ai"), note: (f.querySelector("p.note") || {}).textContent || "", above: !!(f.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING), h: (f.querySelector("h3") || {}).textContent || "" }; })()`);
  check("P-9 the answer frame lists Årsag, Fordi, Fx, Derfor with starters, above the types, with the word-order note", fr.n === 4 && fr.labels.join(",") === "Årsag,Fordi,Fx,Derfor" && /En årsag er, at/.test(fr.starters[0]) && /Det er vigtigt, fordi/.test(fr.starters[1]) && /Fx kender jeg en, der/.test(fr.starters[2]) && /Så derfor tror jeg, at/.test(fr.starters[3]) && fr.ai && /Ordstilling/.test(fr.note) && fr.above, fr);
  const speakers = `[...document.querySelectorAll(".au.tts")].filter(${V})`;
  check("P-9 8 visible speaker buttons", await ev(`${speakers}.length`) === 8);
  check("P-9 the speaker has a label and the 'computer voice' mark", /Hør spørgsmålet/.test(await txt(".au.tts")) && /computerstemme/.test(await txt(".au.tts .au-mark")), await txt(".au.tts"));
  check("P-9 the 8 speaker buttons have 8 different names for a screen reader", await ev(`new Set([...document.querySelectorAll(".au.tts")].map(b => b.textContent.trim())).size`) === 8);
  check("P-9 the word-order note marks at, fordi, Fx and Derfor as words, in both languages", JSON.stringify(await ev(`[...document.querySelectorAll("#prFrame p.note .da em")].map(e => e.textContent)`)) === JSON.stringify(["at", "fordi", "fordi", "Fx", "Derfor", "Derfor"]) && JSON.stringify(await ev(`[...document.querySelectorAll("#prFrame p.note .en em")].map(e => e.textContent)`)) === JSON.stringify(["at", "fordi", "Fx", "Derfor"]));
  check("P-9 the frame does not say Fx Fx: label, colon, then the starter in quotes", await ev(`document.querySelectorAll("#prFrame ol li")[2].textContent`) === "Fx: «Fx kender jeg en, der …»For example, I know someone who …", await ev(`document.querySelectorAll("#prFrame ol li")[2].textContent`));
  check("P-9 still nothing spoken after load", await ev(`window.__spoken.length`) === 0);
  await click('.qtype[data-type="opklarende"] .au.tts');
  let sp = await ev(`window.__spoken`);
  check("P-9 tap the first speaker → the first example is spoken with da-DK, button pressed", sp.length === 1 && sp[0].text === TYPES[0].ex[0] && sp[0].lang === "da-DK" && await attr('.qtype[data-type="opklarende"] .au.tts', "aria-pressed") === "true", sp);
  const c0 = await ev(`window.__cancel`);
  await click('.qtype[data-type="opklarende"] .au.tts');
  check("P-9 tap it again → cancel, button off", await ev(`window.__cancel`) > c0 && await attr('.qtype[data-type="opklarende"] .au.tts', "aria-pressed") === "false" && await ev(`window.__spoken.length`) === 1, await ev(`window.__cancel`));
  await click('.qtype[data-type="stillingtagen"] .au.tts');
  sp = await ev(`window.__spoken`);
  check("P-9 the stillingtagen speaker reads the 'say' text (Eller hvorfor ikke?, no slash)", sp.length === 2 && sp[1].text === TYPES[3].say[0] && /Eller hvorfor ikke\?/.test(sp[1].text) && !/\//.test(sp[1].text), sp[1]);
  const c1 = await ev(`window.__cancel`);
  await click('.qtype[data-type="uddybende"] .au.tts');
  check("P-9 tapping another speaker cancels the first and speaks the new one", await ev(`window.__cancel`) > c1 && await attr('.qtype[data-type="stillingtagen"] .au.tts', "aria-pressed") === "false" && await attr('.qtype[data-type="uddybende"] .au.tts', "aria-pressed") === "true" && (await ev(`window.__spoken`))[2].text === TYPES[1].ex[0]);
  const c2 = await ev(`window.__cancel`);
  await go("#tekst");
  check("P-9 changing view while speaking cancels", await ev(`window.__cancel`) > c2);
  await go("#spm");
  check("P-9 back on #spm no speaker is on", await ev(`document.querySelectorAll('.au.tts[aria-pressed="true"]').length`) === 0);
  await click('.qtype[data-type="begrundelse"] .au.tts');
  check("P-9 speaking again", await attr('.qtype[data-type="begrundelse"] .au.tts', "aria-pressed") === "true");
  await ev(`window.__endSpeech(); 1`); await sleep(80);
  check("P-9 when the utterance ends the button goes off", await attr('.qtype[data-type="begrundelse"] .au.tts', "aria-pressed") === "false");
  check("P-9 a layout of 2 columns from 900 px at 1280", await ev(`(() => { const a = document.querySelectorAll(".qtype")[0].getBoundingClientRect(), b = document.querySelectorAll(".qtype")[1].getBoundingClientRect(); return Math.abs(a.top - b.top) < 4 && b.left > a.left; })()`) === true);
  await load({}, { width: 375, hash: "#spm" });
  check("P-9 one column at 375", await ev(`(() => { const a = document.querySelectorAll(".qtype")[0].getBoundingClientRect(), b = document.querySelectorAll(".qtype")[1].getBoundingClientRect(); return b.top > a.top && Math.abs(a.left - b.left) < 4; })()`) === true);
  // no Danish voice: no buttons, the questions stay
  await load({ "test.voices": "none" }, { hash: "#spm" });
  check("P-9 no Danish voice: no visible speaker buttons at load, the 8 questions stay", await ev(`${speakers}.length`) === 0 && await ev(`[...document.querySelectorAll("p.q")].filter(${V}).length`) === 8);
  const r = await ev(`typeof speechSynthesis.onvoiceschanged === "function" ? (speechSynthesis.onvoiceschanged(), "called") : "missing"`);
  check("P-9 onvoiceschanged re-checks and shows no button, the example questions stay visible, no error", r === "called" && await ev(`${speakers}.length`) === 0 && await ev(`[...document.querySelectorAll("p.q")].filter(${V}).length`) === 8, r);
  await ev(`window.__voices = "da"; speechSynthesis.onvoiceschanged(); 1`); await sleep(60);
  check("P-9 when a Danish voice appears the buttons show, only the buttons change", await ev(`${speakers}.length`) === 8 && await ev(`[...document.querySelectorAll("p.q")].filter(${V}).length`) === 8 && await ev(`window.__spoken.length`) === 0);
  check("P-9 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-10 language ──────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load(stored(), { lang: "en", hash: "#tid" });
  check("P-10 English at load: title, tabs, button, footer", await ev(`document.title`) === "Presentation · PD3" && JSON.stringify(await txts("#tabs button")) === JSON.stringify(["Your text", "Learn by heart", "The whole talk", "Questions"]) && await txt("#prGo") === "Start" && /^Format and question types/.test(await txt("footer.foot")) && await ev(`document.documentElement.lang`) === "en",
    [await ev(`document.title`), await txts("#tabs button"), await txt("#prGo")]);
  check("P-10 English at load: interface words on #tid, the content stays Danish", await txt("#prState") === "Press Start and give your whole presentation." && await txt("#prLen") !== null && JSON.stringify(await txts("#prCues li")) === JSON.stringify(["Mit emne …", "Det er …", "Til sidst …", "Det var …"]), [await txt("#prState"), await txts("#prCues li")]);
  check("P-10 the pieces and cues are in lang=da", await ev(`[...document.querySelectorAll("#prCues li")].every(l => l.closest("[lang]").getAttribute("lang") === "da" || l.querySelector('[lang="da"]'))`) === true);
  await go("#tekst");
  check("P-10 English at load: #tekst labels", await txt("#prSave") === "Save and split" && /^Type or paste your presentation/.test(await txt("label[for=prText]") || ""), [await txt("#prSave")]);
  // in place: hidden piece stays hidden
  await load(stored(), { hash: "#oev" });
  await click("#prStep");
  const cue0 = await txt("#prCard .cue");
  await ev(`window.__mark = 1; 1`);
  await click(".langbtn", 300);
  check("P-10 switching language keeps the hidden step, the cue, the page (no reload) and the hash", await attr("#prCard", "data-step") === "hidden" && await txt("#prStep") === "Show the text" && await ev(`window.__mark`) === 1 && await ev(`location.hash`) === "#oev" && /Mit emne …/.test(await txt("#prCard .cue")) && !await exists("#prCard .ctext"), [await attr("#prCard", "data-step"), await txt("#prStep"), cue0, await txt("#prCard .cue")]);
  check("P-10 the cue label is English, the cue itself unchanged", /Starts with/.test(await txt("#prCard .cue")) && await ev(`document.querySelector("#prCard .cue [lang=da]").textContent`) === "Mit emne …", await txt("#prCard .cue"));
  await click(".langbtn", 300);
  check("P-10 switching back restores Danish", await txt("#prStep") === "Vis teksten" && await attr("#prCard", "data-step") === "hidden");
  // draft stays
  await load(stored(), { hash: "#tekst" });
  await setField("Et udkast, jeg ikke har gemt endnu.");
  await ev(`window.__mark = 2; 1`);
  await click(".langbtn", 300);
  check("P-10 the typed draft stays after the switch", await ev(`document.querySelector("#prText").value`) === "Et udkast, jeg ikke har gemt endnu." && await txt("#prSave") === "Save and split" && await ev(`window.__mark`) === 2);
  check("P-10 the note about the changed text is English", /^The text has changed/.test(await txt("#prChanged") || ""), await txt("#prChanged"));
  // running timer
  await load(stored(), { hash: "#tid" });
  await click("#prGo", 1100);
  const a = await clock();
  await click(".langbtn", 1300);
  check("P-10 a running timer keeps running across the switch, the state line is English", await attr("#prTimer", "data-state") === "running" && await txt("#prState") === "The clock is running …" && await txt("#prGo") === "Pause" && await clock() !== a, [await attr("#prTimer", "data-state"), await txt("#prState"), a, await clock()]);
  await click(".langbtn", 400);
  check("P-10 switching back: Danish, still running", await txt("#prState") === "Tiden løber …" && await attr("#prTimer", "data-state") === "running");
  check("P-10 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-10b the AI tag's tooltip follows the language ────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({}, { hash: "#spm" });
  const tip = () => ev(`[...document.querySelectorAll("#prFrame .ai, .qtype .starter .ai")].map(a => a.title)`);
  const da = await tip();
  await click(".langbtn", 300);
  const en = await tip();
  check("P-10 the AI tags' tooltips switch language with the button (also inside Danish text)", da.length >= 5 && da.every(x => /^Skrevet af AI/.test(x)) && en.length === da.length && en.every(x => /^Written by AI/.test(x)), [da[0], en[0]]);
  check("P-10 no console errors (AI tooltips)", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── P-11 layout, errors, requests, broken data ─────────────────────────────────────────────
{
  const noScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1`);
  const heightOf = sel => ev(`(() => { const e = document.querySelector(${J(sel)}); return e ? Math.round(e.getBoundingClientRect().height) : -1; })()`);
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    const tag = `${width}-${dark ? "dark" : "light"}`, e0 = consoleErrors.length, phone = width === 375;
    await load({}, { width, dark, hash: "#tekst" });
    if (phone) check(`P-11 ${tag} '.useex' is at least 44 px high`, await heightOf(".useex") >= 44, await heightOf(".useex"));
    await useExample();
    check(`P-11 ${tag} #tekst: no horizontal scroll`, await noScroll() === true);
    await shotFull(`pres-tekst-${tag}`);
    const saved = await store();
    await go("#oev"); await click("#prStep");
    if (phone) check(`P-11 ${tag} '#prStep' is at least 44 px high`, await heightOf("#prStep") >= 44, await heightOf("#prStep"));
    check(`P-11 ${tag} #oev hidden step: no horizontal scroll`, await noScroll() === true);
    await shotFull(`pres-oev-hidden-${tag}`);
    await click("#prStep");
    if (phone) check(`P-11 ${tag} '#prKan' and '#prIkke' are at least 44 px high`, await heightOf("#prKan") >= 44 && await heightOf("#prIkke") >= 44, [await heightOf("#prKan"), await heightOf("#prIkke")]);
    check(`P-11 ${tag} #oev check step: no horizontal scroll`, await noScroll() === true);
    const done = { ...saved, round: { n: 1, order: saved.chunks.map((_, i) => i), pos: saved.chunks.length } };
    await load({ [KEY]: done }, { width, dark, hash: "#oev" });
    check(`P-11 ${tag} #oev done: the done screen, no horizontal scroll`, await exists("#prDone") && await noScroll() === true);
    await shotFull(`pres-oev-done-${tag}`);
    await go("#tid"); await click("#prGo", 400);
    if (phone) check(`P-11 ${tag} '#prGo' is at least 44 px high`, await heightOf("#prGo") >= 44, await heightOf("#prGo"));
    check(`P-11 ${tag} #tid running: no horizontal scroll`, await noScroll() === true && await attr("#prTimer", "data-state") === "running");
    await shotFull(`pres-tid-${tag}`);
    await go("#spm");
    check(`P-11 ${tag} #spm: no horizontal scroll`, await noScroll() === true);
    await shotFull(`pres-spm-${tag}`);
    check(`P-11 ${tag} nothing spoke at load or by itself`, await ev(`window.__spoken.length`) === 0);
    check(`P-11 ${tag} no console errors`, errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
  }
  const bad = requests.filter(u => !/^(file:|data:|blob:|about:)/.test(u) && !/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//.test(u));
  check("P-11 every request is a file: URL or Google Fonts", bad.length === 0, bad.slice(0, 5));
  // broken stored values
  const e1 = consoleErrors.length;
  const BROKEN = [
    ["raw 'nonsense'", "nonsense", "empty"],
    ["wrong types", { text: 5, chunks: "x", round: { n: 1, order: [9], pos: 3 }, sec: 999 }, "empty"],
    ["empty chunk and bad round", { text: "Hej. Med dig.", chunks: [{ t: "" }], round: { n: 0 } }, "one"],
  ];
  for (const [name, seed, want] of BROKEN) {
    await load({ [KEY]: seed }, { hash: "#tekst" });
    const view = await viewName();
    if (want === "empty") {
      check(`P-11 broken value (${name}): the empty state, no pieces`, view === "tekst" && await exists("#prStart") && !await exists("#prPieces"), view);
      await go("#tid");
      check(`P-11 broken value (${name}): the timer shows 2:00`, await clock() === "2:00", await clock());
    } else {
      check(`P-11 broken value (${name}): 1 piece rebuilt from the text`, JSON.stringify(await pieces()) === JSON.stringify(["Hej. Med dig."]), await pieces());
      await go("#oev");
      check(`P-11 broken value (${name}): a round starts at piece 1 of 1`, await head() === "Runde 1 · stykke 1 af 1", await head());
    }
  }
  await load({ [KEY]: "nonsense" });
  check("P-11 broken value without a hash → #tekst", await ev(`location.hash`) === "#tekst");
  check("P-11 broken values: no console errors", errsFrom(e1).length === 0, errsFrom(e1).slice(0, 4));
}

// ── K · the Klip look (PD3-29): parts per tab, the tick, the days ticket, contrast and targets, the punch ──
{
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });   // headless: :focus and :focus-visible only match on a focused page
  const e0 = consoleErrors.length;
  const AUDIT = `(() => {
    const parse = c => { const m = c.match(/[\\d.]+/g).map(Number), k = c.startsWith('color(') ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m.length > 3 ? m[3] : 1 }; };
    const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
    const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const bgOf = el => { const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e); let bg = { r: 255, g: 255, b: 255, a: 1 }, skip = false;
      for (const e of chain) { const cs = getComputedStyle(e); if (cs.backgroundImage !== "none") skip = true; const c = parse(cs.backgroundColor); if (c.a > 0) { bg = blend(c, bg); if (cs.backgroundImage === "none") skip = false; } } return skip ? null : bg; };
    const opacityOf = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return o; };
    const name = el => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "");
    const shown = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === "none" || c.visibility === "hidden") return false; } const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
    const contrast = [], small = [], nofocus = [];
    const w = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) { const el = t.parentElement; if (!t.nodeValue.trim() || el.closest("[hidden],.sr-only,option,svg,dialog:not([open]),:disabled") || !shown(el)) continue;
      const bg = bgOf(el); if (!bg) continue;
      const cs = getComputedStyle(el), f0 = parse(cs.color), r = ratio(blend({ ...f0, a: f0.a * opacityOf(el) }, bg), bg), px = parseFloat(cs.fontSize);
      if (r < (px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight) >= 700) ? 3 : 4.5)) contrast.push(name(el) + " " + t.nodeValue.trim().slice(0, 24) + " " + r.toFixed(2)); }
    for (const el of document.querySelectorAll("main a[href], main button, main summary, main textarea, main input:not([type=checkbox]):not([type=radio])")) {
      if (!shown(el) || el.closest("[hidden],dialog:not([open])")) continue;
      const r = el.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) small.push(name(el) + " " + Math.round(r.width) + "x" + Math.round(r.height));
      if (el.disabled) continue;
      el.focus({ focusVisible: true, preventScroll: true }); if (document.activeElement !== el) continue;
      const cs = getComputedStyle(el); if ((cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) === 0) && cs.boxShadow === "none") nofocus.push(name(el)); el.blur(); }
    return { contrast: contrast.slice(0, 6), small: small.slice(0, 6), nofocus: nofocus.slice(0, 6), scroll: document.documentElement.scrollWidth - innerWidth }; })()`;
  const audit = async name => {
    const a = await ev(AUDIT);
    check(`K AC-6 ${name}: no sideways scroll, contrast ≥ 4.5, targets ≥ 44, visible focus`, !!a && a.scroll <= 0 && !a.contrast.length && !a.small.length && !a.nofocus.length, a);
  };
  const KLIP = "pd3.klip.v1";
  const klipRaw = () => ev(`localStorage.getItem("${KLIP}")`);
  const dayFrom = n => ev(`(() => { const d = new Date(); d.setDate(d.getDate() + ${n}); const p = x => String(x).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })()`);
  const marks = () => ev(`[...document.querySelectorAll("#prChunks .cmark:not([hidden])")].map(m => [m.dataset.m, !!m.querySelector("svg"), m.textContent])`);

  // AC-5 and AC-6: every tab, 375 and 1280 px, light and dark
  const marked = stored({ round: { n: 1, order: [0, 1, 2, 3], pos: 0 } });
  marked[KEY].chunks[0].m = "kan"; marked[KEY].chunks[1].m = "ikke";
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    const tg = `${width}px ${dark ? "dark" : "light"}`;
    await load(marked, { width, dark, hash: "#tekst" });
    const m = await marks();
    check(`K AC-6 ${tg}: the two piece marks come with an icon and a word`, JSON.stringify(m) === JSON.stringify([["kan", true, "Kan den"], ["ikke", true, "Ikke endnu"]]), m);
    if (width === 375 && !dark) check("K AC-5 Din tekst: pieces are cards with a speaker and a tick; the tabs are the sub-nav", await count("#prChunks li.chunk.k-card button.prtick") === 4 && await count("#prChunks li.chunk button.au.tts .k-play") === 4 && await count("#tabs.k-subnav button") === 4);
    await audit(`Din tekst ${tg}`);
    await go("#oev");
    if (width === 375 && !dark) check("K AC-5 Øv udenad: a card and a bar", await exists("#prCard.k-card") && await exists(".k-bar i"));
    await audit(`Øv udenad ${tg}`);
    await click("#prStep"); await click("#prStep");
    check(`K AC-6 ${tg}: the two answers carry an icon and a word`, await ev(`["#prKan", "#prIkke"].every(s => !!document.querySelector(s + " .k-i") && document.querySelector(s).textContent.trim().length > 2)`) === true);
    await audit(`Øv udenad answers ${tg}`);
    await go("#tid");
    if (width === 375 && !dark) { await click("#prShowAll", 100);
      check("K AC-5 Hele talen: plain reading page, no cards and no tick", await count("#app .k-card") === 0 && await count("#app .prtick") === 0 && await exists("#prFull p")); }
    await audit(`Hele talen ${tg}`);
    await go("#spm");
    if (width === 375 && !dark) check("K AC-5 Spørgsmål: cards", await count("#app .qtype.k-card") === 4);
    await audit(`Spørgsmål ${tg}`);
  }

  // the tick is the piece's mark: it toggles "kan", survives a reload and leaves the round, the days and the text alone
  await load(stored({ round: { n: 2, order: [1, 0, 2, 3], pos: 1 }, days: ["2026-01-02"] }), { hash: "#tekst" });
  const before = await store();
  await click('.chunk[data-i="1"] .prtick', 100);
  const ticked = await store();
  check("K tick: pressed, the mark reads 'Kan den', m = kan; round, days, text unchanged; no punched day",
    await attr('.chunk[data-i="1"] .prtick', "aria-pressed") === "true" && await txt('.chunk[data-i="1"] .cmark') === "Kan den" && ticked.chunks[1].m === "kan"
    && J([ticked.round, ticked.days, ticked.text]) === J([before.round, before.days, before.text]) && await klipRaw() === null, ticked);
  await reload();
  check("K tick: still pressed after a reload", await attr('.chunk[data-i="1"] .prtick', "aria-pressed") === "true");
  await click('.chunk[data-i="1"] .prtick', 100);
  const unticked = await store();
  check("K tick: a second tap clears the mark", unticked.chunks[1].m === null && await attr('.chunk[data-i="1"] .prtick', "aria-pressed") === "false" && !await vis('.chunk[data-i="1"] .cmark'), unticked.chunks);

  // days to the oral exam, read from the I dag page's key
  for (const [name, off, want] of [["in 5 days", 5, "5 dage til mundtlig prøve"], ["tomorrow", 1, "1 dag til mundtlig prøve"], ["today", 0, "Mundtlig prøve i dag"], ["past", -1, null]]) {
    await load({}, { hash: "#tekst" });
    const d = await dayFrom(off);
    await load({ "pd3.idag.v1": { v: 1, oral: d } }, { hash: "#tekst" });
    check(`K days ticket, exam ${name}`, await txt(".prdays.k-ticket") === want && await ev(`localStorage.getItem("pd3.idag.v1")`) === J({ v: 1, oral: d }), await txt(".prdays"));
  }
  await load({ "pd3.idag.v1": { v: 1, oral: "2027-02-31" } }, { hash: "#tekst" });
  check("K days ticket: an impossible date shows no ticket", !await exists(".prdays"));

  // AC-7: opening the tabs writes no day; a finished round does; with klipDay gone nothing throws
  await load(stored(), { hash: "#tekst" });
  for (const h of ["#oev", "#tid", "#spm", "#tekst"]) await go(h);
  check("K AC-7 opening every tab writes no day", await klipRaw() === null, await klipRaw());
  await go("#oev");
  for (let i = 0; i < 4; i++) await doPiece("kan");
  const t = await today();
  check("K AC-7 a finished round writes today", (await klipRaw() || "").includes(t), await klipRaw());
  await load(stored(), { hash: "#oev" });
  await ev(`window.klipDay = undefined; 1`);
  const e1 = consoleErrors.length;
  for (let i = 0; i < 4; i++) await doPiece("kan");
  check("K AC-7 with klipDay gone nothing throws", await exists("#prDone") && consoleErrors.length === e1, consoleErrors.slice(e1));
  check("K no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── PD3-33: the check mark shows only on a ticked piece ──
{
  const e0 = consoleErrors.length;
  const s = stored(); s[KEY].chunks[0].m = "kan";
  const look = () => ev(`[0, 1].map(i => { const b = document.querySelector('.chunk[data-i="' + i + '"] .prtick'), c = getComputedStyle(b.querySelector(".k-i")); return [b.getAttribute("aria-pressed"), c.maskImage !== "none", parseFloat(c.borderTopWidth), c.width]; })`);
  const want = J([["true", true, 0, "20px"], ["false", false, 2, "20px"]]);
  await load(s, { hash: "#tekst" });
  check("PD3-33 tick: a check mark only when ticked; unticked is an empty box of the same size", J(await look()) === want, await look());
  await reload();
  check("PD3-33 tick: the same after a reload", J(await look()) === want, await look());
  check("PD3-33 no console errors", errsFrom(e0).length === 0, errsFrom(e0).slice(0, 4));
}

// ── K · the pieces stop reading when they are drawn anew (split, join, save) ──
for (const [name, sel] of [["Del i to", '.chunk[data-i="0"] .split'], ["Sæt sammen", '.chunk[data-i="0"] .merge'], ["Gem og del op", "#prSave"]]) {
  await load(stored(), { hash: "#tekst" });
  await click('.chunk[data-i="0"] .au.tts');
  const on = await count(".au.on"), c0 = await ev(`window.__cancel`);
  await click(sel, 150);
  check(`K "${name}" while a piece is read: the speech is cancelled and no speaker stays on`,
    on === 1 && await ev(`window.__cancel`) > c0 && await count(".au.on") === 0, { on, c0, c1: await ev(`window.__cancel`) });
}

console.log(failures ? `\n${failures} check(s) FAILED. Screenshots in ${out}` : `\nall checks passed. Screenshots in ${out}`);
process.exit(failures ? 1 : 0);
