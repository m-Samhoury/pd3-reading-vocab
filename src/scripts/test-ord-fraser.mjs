// Whole-page test for ord-fraser.html ("Ord & Fraser", prototype lesson page), headless Chrome over CDP (Node 22+), same harness
// as test-praesentation.mjs.
//   node src/scripts/test-ord-fraser.mjs [path-to-ord-fraser.html] [scratch-dir] [port]      (default port 9368)
// The checks are written against the DOM contract of spec PD3-12 only (ids, classes and data attributes, window.ORD, window.__ordFx),
// with real mouse and key events through the DevTools protocol so that taps count as user gestures.
// Covers: O-1 start screen and "nothing before the first tap", O-2 focus mode and the one-row bar, O-3 Mød ordet and the speech
// order, O-4 Hør og vælg, O-5 the sheet, O-6 Match par, O-7 the retries, O-8 the 11 cards and the end screen, O-9 every word is
// spoken, O-10 the sound effects, ducking and mute, O-11 the streak, O-12 no Danish voice, O-13 language and theme in place,
// O-14 layout at 375 and 1280, light and dark, reduced motion, O-15 console errors and requests.
// Before the page loads a stub replaces speechSynthesis (it records {text, lang, rate} and ends an utterance only when the test calls
// window.__endSpeech(); speaking/pending are always false; with window.__cancelFires = true cancel() fires onerror "interrupted"
// asynchronously, as Chrome does) and the AudioContext constructors count how many were made (window.__ac).
// Prints one "ok"/"FAIL" line per check, writes screenshots (<width>-<theme>-<view>.png) into the scratch dir, counts console errors
// as failures. Exit code 1 on any failure. Chrome is always muted and always killed.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const pagePath = path.resolve(process.argv[2] || path.resolve(here, "../../ord-fraser.html"));
const siteRoot = path.dirname(pagePath);
const pageFile = path.basename(pagePath);
const out = process.argv[3] || path.join(tmpdir(), "ord-fraser-test");
const port = process.argv[4] || "9368";
mkdirSync(out, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));

// never drive somebody else's Chrome: if anything already answers on the port, stop before launching
if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) {
  console.log(`port ${port} in use: another Chrome is listening there. Free it or pass another port. Nothing was run.`);
  process.exit(2);
}
if (!existsSync(pagePath)) { console.log(`${pagePath} does not exist. Build the page first (python3 src/scripts/build_ord.py && python3 src/scripts/render.py).`); process.exit(2); }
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
const shot = async name => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
};
const waitFor = async (expr, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(`!!(${expr})`) === true) return true; await sleep(60); }
  return false;
};
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable"); await send("Network.enable");

// ── the stub installed before any page script ─────────────────────────────────────────────
const STUB = `(() => {
  window.__spoken = []; window.__cancel = 0; window.__cancelFires = false; let kept = null;
  const mode = () => window.__voices || (() => { try { return localStorage.getItem("test.voices") || "da"; } catch (e) { return "da"; } })();
  const listeners = [];
  const stub = {
    getVoices() { const m = mode(); return m === "empty" ? [] : [{ lang: m === "none" ? "en-US" : "da-DK", name: "Test", voiceURI: "t" }]; },
    speak(u) { window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice ? u.voice.lang : null }); kept = u; },
    cancel() {
      window.__cancel++; const u = kept; kept = null;
      if (window.__cancelFires && u) setTimeout(() => { if (typeof u.onerror === "function") u.onerror({ error: "interrupted" }); }, 0);
    },
    pause() {}, resume() {}, addEventListener(t, f) { if (t === "voiceschanged") listeners.push(f); }, removeEventListener() {}, speaking: false, pending: false, paused: false, onvoiceschanged: null };
  window.__setVoices = m => { window.__voices = m; listeners.forEach(f => f({ type: "voiceschanged" })); if (typeof stub.onvoiceschanged === "function") stub.onvoiceschanged({}); };
  window.__endSpeech = () => { const u = kept; kept = null; if (u && typeof u.onend === "function") u.onend({}); };
  Object.defineProperty(window, "speechSynthesis", { value: stub, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; this.lang = ""; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; } };
  window.__ac = 0;
  for (const n of ["AudioContext", "webkitAudioContext"]) { const R = window[n]; if (R) window[n] = class extends R { constructor(...a) { super(...a); window.__ac++; } }; }
})();`;

// ── helpers ───────────────────────────────────────────────────────────────────────────────
const J = JSON.stringify;
const V = `(e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden")`;
const txt = sel => ev(`(() => { const e = document.querySelector(${J(sel)}); return e ? e.textContent.trim() : null; })()`);
const exists = sel => ev(`!!document.querySelector(${J(sel)})`);
const vis = sel => ev(`${V}(document.querySelector(${J(sel)}))`);
const count = sel => ev(`document.querySelectorAll(${J(sel)}).length`);
const attr = (sel, a) => ev(`(() => { const e = document.querySelector(${J(sel)}); return e ? e.getAttribute(${J(a)}) : null; })()`);
const rect = sel => ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; })()`);
const lsGet = k => ev(`(() => { try { return localStorage.getItem(${J(k)}); } catch (e) { return "ERR"; } })()`);
const fxNames = () => ev(`(window.__ordFx || []).map(f => f.name)`);
const fxAll = () => ev(`(window.__ordFx || []).map(f => ({ name: f.name, ducked: f.ducked }))`);
const spokenAll = () => ev(`window.__spoken.map(s => ({ text: s.text, lang: s.lang, rate: s.rate }))`);
/** a real tap: scroll the element into view, then mouse move, press and release at its centre */
async function tap(sel, wait = 140) {
  const p = await ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!p) { check("harness: nothing to tap: " + sel, false); return false; }
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await sleep(wait); return true;
}
/** a real key: "Enter" as keyDown with text "\r"; "1"–"4" with the digit as text */
async function key(k, wait = 140) {
  const p = k === "Enter" ? { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" } : { key: k, code: "Digit" + k, windowsVirtualKeyCode: 48 + Number(k), text: k };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...p });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: p.key, code: p.code, windowsVirtualKeyCode: p.windowsVirtualKeyCode });
  await sleep(wait);
}
const setMedia = (dark, reduce) => send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] });
let scriptId = null, ORD = null;
/** open the page with localStorage replaced by `seed` (strings stored as they are, anything else as JSON), in a viewport, colour scheme and language */
async function load(seed = {}, { width = 1280, height = null, dark = false, lang = "da", reduce = false } = {}) {
  await send("Emulation.setDeviceMetricsOverride", { width, height: height || (width < 600 ? 812 : 800), deviceScaleFactor: 1, mobile: width < 600 });
  await setMedia(dark, reduce);
  if (scriptId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  const entries = Object.entries({ "pd3.theme": dark ? "dark" : "light", "pd3.lang": lang, ...seed }).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
  const source = `(() => { try { localStorage.clear(); for (const [k, v] of ${J(entries)}) localStorage.setItem(k, v); } catch (e) {} })();` + STUB;
  scriptId = (await send("Page.addScriptToEvaluateOnNewDocument", { source })).result.identifier;
  await send("Page.navigate", { url: "about:blank" }); await sleep(40);
  await send("Page.navigate", { url: "file://" + path.join(siteRoot, pageFile) });
  if (!await waitFor(`document.querySelector("#ordStart") && window.ORD`, 15000)) check("harness: the page did not load " + pageFile, false);
  // the seed script runs for this load only; reloads and later loads keep just the stub
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  scriptId = (await send("Page.addScriptToEvaluateOnNewDocument", { source: STUB })).result.identifier;
  if (!ORD) ORD = await ev(`window.ORD`);
  await sleep(200);
}
async function reload() {
  await ev(`window.__marker = 1; 1`);
  await send("Page.reload");
  await waitFor(`window.__marker === undefined`, 15000);
  if (!await waitFor(`document.querySelector("#ordStart") && window.ORD`, 15000)) check("harness: the page did not reload", false);
  await sleep(200);
}
const card = () => ev(`(() => { const c = document.querySelector("#ordCard"); if (!c || c.hidden) return null; const h = c.querySelector("h2.ord-kind"); return { kind: c.dataset.kind || "", word: c.dataset.word || "", retry: c.dataset.retry === "1", h: h ? h.textContent.trim() : null }; })()`);
const progress = () => ev(`(() => { const p = document.querySelector("#ordProg"); return p ? Number(p.getAttribute("aria-valuenow")) : null; })()`);
const streakNow = async () => { const t = await txt("#ordStreak"); const m = /\d+/.exec(t || ""); return m ? Number(m[0]) : null; };
const enOf = wid => ORD.pool.find(p => p.id === wid)?.en;
const sheetOpen = () => vis("#ordSheet");
const markCard = () => ev(`window.__h2 = document.querySelector("#ordCard h2.ord-kind"); window.__sig = (document.querySelector("#ordCard") || {}).outerHTML ? (document.querySelector("#ordCard").dataset.kind + "|" + document.querySelector("#ordCard").dataset.word + "|" + document.querySelector("#ordCard").dataset.retry) : ""; 1`);
/** wait for the next card (a new heading element or another kind/word/retry), or for the end screen */
const nextCard = () => waitFor(`${V}(document.querySelector("#ordEnd")) || (document.querySelector("#ordCard h2.ord-kind") && !document.querySelector("#ordCard").hidden && (document.querySelector("#ordCard h2.ord-kind") !== window.__h2 || (document.querySelector("#ordCard").dataset.kind + "|" + document.querySelector("#ordCard").dataset.word + "|" + document.querySelector("#ordCard").dataset.retry) !== window.__sig))`, 5000);
const choices = () => ev(`[...document.querySelectorAll("#ordCard button.ord-choice")].map(b => ({ n: Number(b.dataset.n), t: (b.querySelector(".ord-choice-t") || b).textContent.trim(), state: b.dataset.state || "", disabled: b.disabled }))`);
const tiles = side => ev(`[...document.querySelectorAll('#ordCard button.ord-tile[data-side="${side}"]')].map(b => ({ w: b.dataset.word, t: b.textContent.trim(), state: b.dataset.state || "", disabled: b.disabled }))`);
const EXPECT_MARKS = ["længe", "hyggeligt", "weekenden", "glæder mig til", "ferien"];
const IDS = ["laenge", "hyggelig", "weekend", "glaede_sig_til", "ferie"];

/** Play one session with real taps and keys.
    opt.hear(c, i): { right: bool, via: "tap"|"key", pick: "first"|"high"|"key2" (which wrong choice) }, default right by tap
    opt.matchMiss: on the first base match card do one wrong pair before the right ones (word index to miss, default none)
    opt.onCard(c, log) (before the action), opt.onSheet(c, info, log) (sheet open, after the slide), opt.onMatch(c, log), opt.onEnd(log)
    opt.contVia: "tap" | "enter" for the sheet's Fortsæt; opt.meetEnter(i): use Enter on the i-th meet card
    A hook may return "stop" to end the run early. */
async function playSession(opt = {}) {
  const log = { cards: [], prog: [], streaks: [], sheets: [], stopped: false, meets: 0, hears: 0, bad: null };
  let matchMissDone = false, expectStreak = 0;
  for (let step = 0; step < 40; step++) {
    if (await vis("#ordEnd")) break;
    const c = await card();
    if (!c) { log.bad = "no card"; check("driver: a card is shown", false, step); break; }
    log.cards.push(c); log.prog.push(await progress());
    if (opt.onCard && await opt.onCard(c, log) === "stop") { log.stopped = true; break; }
    await markCard();
    if (c.kind === "meet") {
      log.meets++;
      if (opt.meetEnter && opt.meetEnter(log.meets - 1)) await key("Enter"); else await tap("#ordNext");
    } else if (c.kind === "hear") {
      log.hears++;
      const cs = await choices();
      const rightN = cs.find(x => x.t === enOf(c.word))?.n;
      const want = opt.hear ? opt.hear(c, log.hears - 1) : { right: true, via: "tap" };
      const wrongs = cs.filter(x => x.n !== rightN);
      let n = rightN;
      if (!want.right) {
        n = want.pick === "high" ? Math.max(...wrongs.map(x => x.n)) : want.pick === "key2" ? (rightN === 2 ? 1 : 2) : wrongs[0].n;
      }
      const before = await streakNow();
      if (want.via === "key") await key(String(n), 120); else await tap(`#ordCard button.ord-choice[data-n="${n}"]`, 120);
      if (!await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000)) { check("driver: the sheet opens after a pick", false, { kind: c.kind, n }); log.bad = "no sheet"; break; }
      await sleep(450);
      const after = await streakNow();
      if (want.right) { check(`O-11 streak after a right pick goes ${before} → ${before + 1}`, after === before + 1, [before, after]); }
      else check(`O-11 streak after a wrong pick is 0`, after === 0, after);
      log.streaks.push(after);
      const info = { right: want.right, n, rightN, word: c.word, how: want.via || "tap" };
      log.sheets.push(info);
      if (opt.onSheet && await opt.onSheet(c, info, log) === "stop") { log.stopped = true; break; }
      if (opt.contVia === "enter") await key("Enter", 160); else await tap("#ordCont", 160);
    } else if (c.kind === "match") {
      const da = await tiles("da"), en = await tiles("en");
      log.matchTiles = { da: da.length, en: en.length, retry: c.retry };
      if (opt.onMatch && await opt.onMatch(c, log, { da, en }) === "stop") { log.stopped = true; break; }
      let missWord = null;
      if (!c.retry && !matchMissDone && opt.matchMiss !== undefined && opt.matchMiss !== null) {
        matchMissDone = true;
        missWord = da[opt.matchMiss].w;
        const other = en.find(x => x.w !== missWord).w;
        await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${missWord}"]`, 80);
        await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${other}"]`, 80);
        log.matchMsg = await txt("#ordMatchMsg");
        log.matchMsgVisible = await vis("#ordMatchMsg");
        log.matchMissDone = await ev(`[...document.querySelectorAll('#ordCard button.ord-tile')].filter(b => b.dataset.state === "done").length`);
        await sleep(400);
        log.missWord = missWord;
      }
      let first = true;
      for (const t of da) {
        const sBefore = await ev(`window.__spoken.length`), fxBefore = (await fxAll()).length;
        await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${t.w}"]`, 60);
        if (first && opt.duckCheck) {
          const sp = await spokenAll(), fx = await fxAll();
          log.tileSpeech = sp.length === sBefore + 1 ? sp[sp.length - 1].text : sp.slice(sBefore).map(s => s.text);
          log.tileSpeechWord = ORD.words.find(w => w.id === t.w)?.da ?? ORD.pool.find(w => w.id === t.w)?.da;
          log.tileDuck1 = fx[fxBefore];
          await ev(`window.__endSpeech(); 1`); await sleep(60);
        }
        const fx2 = (await fxAll()).length;
        await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${t.w}"]`, 90);
        if (first && opt.duckCheck) { const fx = await fxAll(); log.tileDuck2 = fx[fx2]; log.pairStates = await ev(`[...document.querySelectorAll('#ordCard button.ord-tile[data-word="${t.w}"]')].map(b => [b.dataset.state, b.disabled])`); }
        first = false;
      }
      if (!await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000)) { check("driver: the sheet opens after the last pair", false); log.bad = "no sheet"; break; }
      await sleep(450);
      const info = { match: true, missWord };
      log.sheets.push(info);
      if (opt.onSheet && await opt.onSheet(c, info, log) === "stop") { log.stopped = true; break; }
      if (opt.contVia === "enter") await key("Enter", 160); else await tap("#ordCont", 160);
    } else { check("driver: unknown card kind", false, c); log.bad = "kind"; break; }
    if (!await nextCard()) { check("driver: the next card or the end screen appears", false, { after: c }); log.bad = "stuck"; break; }
    await sleep(100);
  }
  if (!log.stopped && !log.bad) {
    if (!await waitFor(`${V}(document.querySelector("#ordEnd"))`, 4000)) { check("driver: the end screen appears", false); log.bad = "no end"; }
    else { await sleep(300); if (opt.onEnd) await opt.onEnd(log); }
  }
  return log;
}
const kindSeq = log => log.cards.map(c => `${c.kind}${c.word ? ":" + c.word : ""}${c.retry ? "*" : ""}`);
const monotone = a => a.every((v, i) => i === 0 || v >= a[i - 1]);
const goTap = async () => { await tap("#ordGo", 250); };

// ── O-1 the start screen, and nothing before the first tap ──────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  check("O-1 the data is on the page: 5 words, a pool of at least 4 meanings", ORD && ORD.words.length === 5 && ORD.pool.length >= 4 && JSON.stringify(ORD.words.map(w => w.id)) === JSON.stringify(IDS), ORD && ORD.words.map(w => w.id));
  check("O-1 the data holds the five highlights", JSON.stringify(ORD.words.map(w => w.ex.da.slice(w.ex.hl[0], w.ex.hl[1]))) === JSON.stringify(EXPECT_MARKS), ORD.words.map(w => w.ex.hl));
  check("O-1 title Ord & Fraser, button Øv nu, line 5 nye ord · ca. 4 min.", /Ord & Fraser/.test(await txt("h1")) && await txt("#ordGo") === "Øv nu" && /5 nye ord · ca\. 4 min\./.test(await txt("#ordStart")), [await txt("h1"), await txt("#ordGo")]);
  check("O-1 the start screen is shown and nothing else", await vis("#ordStart") && !await vis("#ordCard") && !await vis("#ordEnd") && !await vis("#ordSheet") && !await vis("#ordTop") && await vis("header.topbar"));
  check("O-1 the unit title is shown and Ord is marked in the top bar", /Småsnak og høflighed/.test(await txt("#ordStart")) && await ev(`!!document.querySelector('header.topbar a[aria-current="true"]')`));
  await sleep(1500);
  const fx = await ev(`(window.__ordFx || []).length`), sp = await ev(`window.__spoken.length`), ac = await ev(`window.__ac`);
  check("O-1 after 1.5 s: nothing spoken, no effect, no AudioContext", sp === 0 && fx === 0 && ac === 0, { sp, fx, ac });
  check("O-1 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 4));
}

// ── O-2 focus mode and the one-row bar ──────────────────────────────────────────────────────
{
  await load({}, { width: 375 });
  check("O-2 on the start screen #ordMute sits in .topbar-in, before the theme button", await ev(`(() => { const m = document.querySelector("#ordMute"); return !!m && m.parentElement.matches(".topbar-in") && m.nextElementSibling === document.querySelector(".themebtn"); })()`));
  await goTap();
  const focus = await ev(`document.body.classList.contains("ord-focus")`);
  check("O-2 a tap on Øv nu sets body.ord-focus, hides header.topbar, theme and language buttons", focus && await ev(`document.querySelector("header.topbar").hidden`) && !await vis(".langbtn") && !await vis(".themebtn") && !await vis("#ordStart") && await vis("#ordCard"));
  const order = await ev(`[...document.querySelectorAll("#ordTop > *")].map(e => e.id)`);
  check("O-2 #ordTop is shown and holds exactly ✕, bar, 🔥, mute in that order", await vis("#ordTop") && JSON.stringify(order) === JSON.stringify(["ordExit", "ordProg", "ordStreak", "ordMute"]), order);
  const rs = await ev(`["#ordExit", "#ordProg", "#ordStreak", "#ordMute"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })`);
  check("O-2 the four sit left to right on one row (centres within 4 px)", rs.every((r, i) => i === 0 || r.x >= rs[i - 1].x + rs[i - 1].w - 1) && Math.max(...rs.map(r => r.y)) - Math.min(...rs.map(r => r.y)) <= 4, rs);
  check("O-2 #ordMute's parent is #ordTop; ✕ reads ✕ with aria-label Afslut øvelsen", await attr("#ordMute", "id") === "ordMute" && await ev(`document.querySelector("#ordMute").parentElement.id`) === "ordTop" && await txt("#ordExit") === "✕" && await attr("#ordExit", "aria-label") === "Afslut øvelsen");
  check("O-2 #ordProg is a progressbar 0–100", await attr("#ordProg", "role") === "progressbar" && await attr("#ordProg", "aria-valuemin") === "0" && await attr("#ordProg", "aria-valuemax") === "100" && Number.isInteger(Number(await attr("#ordProg", "aria-valuenow"))), await attr("#ordProg", "aria-valuenow"));
  const c0 = await ev(`window.__cancel`);
  await tap("#ordExit", 250);
  check("O-2 ✕ returns to the start screen and stops speech", await vis("#ordStart") && !await vis("#ordCard") && !await vis("#ordTop") && await ev(`window.__cancel`) > c0, [c0, await ev(`window.__cancel`)]);
  check("O-2 header.topbar is back with the language and theme buttons", await vis("header.topbar") && await vis(".langbtn") && await vis(".themebtn") && !await ev(`document.body.classList.contains("ord-focus")`));
  check("O-2 #ordMute is back in .topbar-in", await ev(`document.querySelector("#ordMute").parentElement.matches(".topbar-in")`));
}

// ── a clean session: O-3, O-4, O-5 (right), O-6, O-8, O-9, O-10, O-11 ───────────────────────
let cleanLog;
{
  const e0 = consoleErrors.length;
  await load();
  await goTap();
  const marks = [];
  let heard = false, sheetChecked = false;
  cleanLog = await playSession({
    duckCheck: true,
    meetEnter: i => i === 1,
    hear: (c, i) => ({ right: true, via: i === 0 ? "key" : "tap" }),
    onCard: async (c, log) => {
      if (c.kind === "meet") {
        if (log.cards.length >= 2) { const sp = await spokenAll(); check(`O-3 card ${log.cards.length}'s word is spoken automatically (not only card 1)`, sp.length > 0 && sp[sp.length - 1].text === ORD.words.find(w => w.id === c.word).da, sp.slice(-2).map(x => x.text)); }
        marks.push(await txt("p.ord-ex mark.hl"));
        if (log.cards.length === 1) {
          const sp = await spokenAll();
          check("O-3 card 1 is meet/laenge and its first speech is the word, lang da-DK, rate 0.9", c.kind === "meet" && c.word === "laenge" && sp[0] && sp[0].text === "længe" && sp[0].lang === "da-DK" && sp[0].rate === 0.9, sp[0]);
          check("O-3 the word is large, with its forms, the Brug chip and chunk, the sentence in lang da, the English small with an AI tag",
            (await txt(".ord-word")).includes("længe") && /længere/.test(await txt(".ord-forms")) && await txt(".ord-use") === "Brug" && /Det er længe siden\./.test(await txt(".ord-chunk")) && await attr("p.ord-ex", "lang") === "da" && await txt("p.ord-ex") === "Det er længe siden!" && await attr(".ord-ex-en", "lang") === "en" && (await txt(".ord-ex-en")).includes("Long time no see!") && await exists("#ordCard .ai"));
          check("O-3 the card has the speaker, slow and sentence buttons and Videre", await txt("#ordSay") !== null && await txt("#ordSlow") !== null && await txt("#ordSaySent") !== null && /Videre/.test(await txt("#ordNext")), [await txt("#ordSay"), await txt("#ordSlow")]);
          await ev(`window.__endSpeech(); 1`); await sleep(150);
          const sp2 = await spokenAll();
          check("O-3 after the word ends, the sentence is spoken (lang da-DK)", sp2.length >= 2 && sp2[1].text === "Det er længe siden!" && sp2[1].lang === "da-DK", sp2.slice(0, 3));
          await tap("#ordSlow", 100);
          const sp3 = await spokenAll();
          check("O-3 Langsomt speaks the word at a rate below 0.7", sp3[sp3.length - 1].text === "længe" && sp3[sp3.length - 1].rate < 0.7, sp3[sp3.length - 1]);
          await tap("#ordSay", 100);
          const sp4 = await spokenAll();
          check("O-3 Hør ordet says the word again at 0.9", sp4[sp4.length - 1].text === "længe" && sp4[sp4.length - 1].rate === 0.9, sp4[sp4.length - 1]);
          await tap("#ordSaySent", 100);
          const sp5 = await spokenAll();
          check("O-3 Hør sætningen says the sentence", sp5[sp5.length - 1].text === "Det er længe siden!", sp5[sp5.length - 1]);
        }
      } else if (c.kind === "hear" && !heard) {
        heard = true;
        const cs = await choices();
        check("O-4 the word text is hidden before the answer", !await vis(".ord-word") && await vis("p.ord-q") && /Hvad betyder ordet\?/.test(await txt("p.ord-q")), await txt("p.ord-q"));
        check("O-4 four numbered choices, exactly one of them the word's meaning, no state yet",
          cs.length === 4 && JSON.stringify(cs.map(x => x.n)) === "[1,2,3,4]" && cs.filter(x => x.t === enOf(c.word)).length === 1 && new Set(cs.map(x => x.t)).size === 4 && cs.every(x => !x.state && !x.disabled), cs);
        check("O-4 the word is spoken when the card appears", (await spokenAll()).slice(-1)[0].text === ORD.words.find(w => w.id === c.word).da);
        check("O-4 the big speaker button has the accessible name Hør ordet", await ev(`(() => { const b = document.querySelector("#ordSay"); return !!b && (b.getAttribute("aria-label") || b.textContent).includes("Hør ordet"); })()`));
      }
    },
    onSheet: async (c, info) => {
      if (c.kind === "match") check("O-6 when every pair is found the sheet opens: right, with Alle par passer.", await attr("#ordSheet", "data-result") === "right" && /Alle par passer\./.test(await txt(".ord-sheet-why")), [await attr("#ordSheet", "data-result"), await txt(".ord-sheet-why")]);
      if (c.kind === "hear" && !sheetChecked) {
        sheetChecked = true;
        check("O-4 key 1–4 picks that choice (the right choice's key was pressed)", info.how === "key" && await ev(`document.querySelector('#ordCard button.ord-choice[data-n="${info.n}"]').dataset.state`) === "right", info);
        check("O-5 a right pick opens #ordSheet[data-result=right] headed Rigtigt!", await attr("#ordSheet", "data-result") === "right" && /Rigtigt!/.test(await txt("#ordSheetH")), await txt("#ordSheetH"));
        check("O-5 the answer line holds the word and its meaning, and the why holds the sentence", /længe|hyggelig|weekend|glæde|ferie/.test(await txt(".ord-sheet-answer")) && (await txt(".ord-sheet-answer")).includes(enOf(c.word)) && (await txt(".ord-sheet-why")).length > 5, [await txt(".ord-sheet-answer"), await txt(".ord-sheet-why")]);
        check("O-5 focus is on Fortsæt", await ev(`document.activeElement && document.activeElement.id`) === "ordCont", await ev(`document.activeElement && document.activeElement.id`));
        check("O-4 the word is shown once answered, the question line and the keys line are hidden", await vis(".ord-word") && await ev(`document.querySelector("p.ord-q").hidden`));
      }
    },
    onMatch: async (c, log, t) => {
      check("O-6 a match card has 5 Danish and 5 English tiles, the English shuffled over the same words", t.da.length === 5 && t.en.length === 5 && JSON.stringify(t.da.map(x => x.w).sort()) === JSON.stringify(t.en.map(x => x.w).sort()) && t.da.map(x => x.t).join() === ORD.words.map(w => w.da).join(), t.da.map(x => x.t));
      check("O-6 the instruction line is shown on a match card", /Find parrene/.test(await txt("#ordCard")), null);
    },
    onEnd: async log => {
      check("O-8 the 11 cards are in the order of the spec", JSON.stringify(log.cards.map(c => c.kind)) === JSON.stringify(["meet", "meet", "meet", "hear", "hear", "hear", "meet", "meet", "hear", "hear", "match"])
        && JSON.stringify(log.cards.slice(0, 3).map(c => c.word)) === JSON.stringify(IDS.slice(0, 3)) && JSON.stringify(log.cards.slice(3, 6).map(c => c.word).sort()) === JSON.stringify(IDS.slice(0, 3).slice().sort())
        && JSON.stringify(log.cards.slice(6, 8).map(c => c.word)) === JSON.stringify(IDS.slice(3)) && JSON.stringify(log.cards.slice(8, 10).map(c => c.word).sort()) === JSON.stringify(IDS.slice(3).slice().sort())
        && log.cards.every(c => !c.retry), kindSeq(log));
      check("O-8 end screen: Færdig! with the three tiles 5 / 5 / 🔥 10",
        /Færdig!/.test(await txt("#ordEnd")) && await txt(".ord-fig-words b") === "5" && await txt(".ord-fig-clean b") === "5" && /10/.test(await txt(".ord-fig-best b")), [await txt(".ord-fig-words b"), await txt(".ord-fig-clean b"), await txt(".ord-fig-best b")]);
      check("O-8 the tiles carry role img and one accessible name with the whole sentence", await attr(".ord-end-figs", "role") === "img" && await attr(".ord-end-figs", "aria-label") === "5 ord · 5 uden fejl · bedste stime 🔥 10", await attr(".ord-end-figs", "aria-label"));
      check("O-8 no missed words: Alle ord rigtige i første forsøg., Øv igen and Til I dag", /Alle ord rigtige i første forsøg\./.test(await txt("#ordEnd")) && !await exists("ul.ord-end-miss") && await txt("#ordAgain") === "Øv igen" && await ev(`!!document.querySelector('#ordEnd a[href="index.html"]')`) && /Til I dag/.test(await txt('#ordEnd a[href="index.html"]')));
      check("O-8 the end screen text has no null, undefined or NaN", !/null|undefined|NaN/.test(await txt("#ordEnd")), await txt("#ordEnd"));
      check("O-8 the bar stays at 100 % on the end screen, the one-row bar is still shown", await progress() === 100 && await vis("#ordTop"), await progress());
      check("O-8 the retry-free session never moves the bar back and ends at 100", monotone(log.prog), log.prog);
    },
  });
  check("O-3 the five marked words read længe, hyggeligt, weekenden, glæder mig til, ferien", JSON.stringify(marks) === JSON.stringify(EXPECT_MARKS), marks);
  check("O-3 the Enter key runs Videre on a Mød ordet card (card 2)", cleanLog.cards.slice(0, 2).map(c => c.word).join() === "laenge,hyggelig" && cleanLog.cards[2] && cleanLog.cards[2].word === "weekend", kindSeq(cleanLog).slice(0, 3));
  const t = cleanLog;
  check("O-6 a tap on a Danish tile speaks that word", t.tileSpeech === t.tileSpeechWord, [t.tileSpeech, t.tileSpeechWord]);
  check("O-6 a right pair locks both tiles as done and disabled", JSON.stringify(t.pairStates) === JSON.stringify([["done", true], ["done", true]]), t.pairStates);
  check("O-10 the tap after a Danish tile click (speech still going) is ducked", t.tileDuck1 && t.tileDuck1.name === "tap" && t.tileDuck1.ducked === true, t.tileDuck1);
  check("O-10 the tap after __endSpeech() is not ducked", t.tileDuck2 && t.tileDuck2.name === "tap" && t.tileDuck2.ducked === false, t.tileDuck2);
  const names = await fxNames();
  check("O-10 the clean session logged tap, right, streak (at 5 and 10) and done", ["tap", "right", "streak", "done"].every(n => names.includes(n)) && names.filter(n => n === "streak").length === 2 && names[names.length - 1] === "done", names.filter((n, i) => i === 0 || n !== names[i - 1]));
  check("O-10 exactly one AudioContext in the whole session", await ev(`window.__ac`) === 1, await ev(`window.__ac`));
  const sp = (await spokenAll()).map(s => s.text);
  check("O-9 every word is spoken at least once, always with lang da-DK", ORD.words.every(w => sp.includes(w.da)) && (await spokenAll()).every(s => s.lang === "da-DK"), sp.slice(0, 12));
  check("O-11 the counter after the five hear picks reads 1, 2, 3, 4, 5 (a Mød ordet card does not reset it)", t.streaks.join() === "1,2,3,4,5", t.streaks);
  check("O-15 the clean session logged no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 4));
  await shot("end-clean");
}

// ── a session with one wrong pick on a hear card: O-4, O-5 (wrong), O-7, O-8 (one miss) ────
{
  await load();
  await goTap();
  let missWord = null, sheetDone = false;
  const log = await playSession({
    hear: (c, i) => i === 0 ? { right: false, via: "key", pick: "key2" } : { right: true, via: "tap" },
    contVia: "enter",
    onSheet: async (c, info, log) => {
      if (c.kind === "hear" && !info.right && !sheetDone) {
        sheetDone = true; missWord = c.word;
        const w = ORD.words.find(x => x.id === c.word);
        const picked = (await choices()).find(x => x.n === info.n);
        check("O-4 key 2 (or 1) picks that choice: it is marked wrong, the right one is marked right, all four are disabled",
          picked && picked.state === "wrong" && (await choices()).filter(x => x.state === "right").length === 1 && (await choices()).every(x => x.disabled), await choices());
        check("O-5 a wrong pick opens #ordSheet[data-result=wrong] headed Ikke helt", await attr("#ordSheet", "data-result") === "wrong" && /Ikke helt/.test(await txt("#ordSheetH")), await txt("#ordSheetH"));
        const ans = await txt(".ord-sheet-answer"), why = await txt(".ord-sheet-why");
        check("O-5 the answer line shows the word and its meaning; the why says Du valgte «…» – det er …",
          ans.includes(w.en) && ans.includes(w.da) && /Du valgte/.test(why) && why.includes("«" + picked.t + "»"), [ans, why]);
        check("O-5 the sentence is in the why (the word marked) and the answer is the biggest text on the sheet", await ev(`(() => {
          const a = document.querySelector("#ordSheet .ord-sheet-answer"); const fa = parseFloat(getComputedStyle(a).fontSize);
          let max = 0; for (const e of document.querySelectorAll("#ordSheet *")) { if (a.contains(e)) continue; if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; max = Math.max(max, parseFloat(getComputedStyle(e).fontSize)); }
          return fa > max;
        })()`), await ev(`getComputedStyle(document.querySelector(".ord-sheet-answer")).fontSize`));
        check("O-5 the why holds the word's sentence", why.includes(w.ex.da), why);
        check("O-5 focus is on Fortsæt, and the heading has an icon as well as the colour", await ev(`document.activeElement.id`) === "ordCont" && await ev(`(() => { const h = document.querySelector("#ordSheetH"); return /[✓✕✗×]/.test(h.textContent) || !!h.querySelector("[aria-hidden=true], svg, .ord-ico"); })()`));
      }
    },
  });
  const seq = kindSeq(log);
  const spokenTexts = (await spokenAll()).map(x => x.text);
  const mi = log.cards.findIndex(c => c.kind === "hear" && c.word === missWord);
  const retry = log.cards[mi + 3];
  check("O-7 after a miss on a hear card, the 3rd card is a match retry (two cards between)", mi >= 0 && retry && retry.kind === "match" && retry.retry === true, { mi, retry, seq });
  check("O-7 the retry match has 3 pairs including the missed word, the Igen chip and data-word", log.matchTiles && log.cards.filter(c => c.kind === "match" && c.retry).length === 1 && retry && retry.word === missWord, { retry, tiles: log.matchTiles });
  check("O-7 the miss comes back as exactly one retry and the session still has all base cards", seq.filter(s => s.endsWith("*")).length === 1 && log.cards.filter(c => !c.retry).length === 11 && log.cards.length === 12, seq);
  check("O-7 the progress never moves backwards", monotone(log.prog), log.prog);
  check("O-8 the miss is listed on the end screen, the clean tile shows 4",
    await ev(`[...document.querySelectorAll("ul.ord-end-miss li")].length`) === 1 && (await txt("ul.ord-end-miss")).includes(ORD.words.find(w => w.id === missWord).da) && await txt(".ord-fig-clean b") === "4" && !/Alle ord rigtige/.test(await txt("#ordEnd")), [await txt("ul.ord-end-miss"), await txt(".ord-fig-clean b")]);
  check("O-8 the one-miss end screen text has no null, undefined or NaN", !/null|undefined|NaN/.test(await txt("#ordEnd")), await txt("#ordEnd"));
  check("O-8 the accessible name follows: 5 ord · 4 uden fejl", /^5 ord · 4 uden fejl · bedste stime 🔥 \d+$/.test(await attr(".ord-end-figs", "aria-label")), await attr(".ord-end-figs", "aria-label"));
  check("O-11 after the wrong pick the counter is 0 and counts up again", log.streaks[0] === 0 && log.streaks[1] === 1 && log.streaks[2] === 2, log.streaks);
  const names = await fxNames();
  check("O-10 a wrong pick plays the wrong effect", names.includes("wrong") && names.includes("right"), names.filter((n, i) => i === 0 || n !== names[i - 1]));
  check("O-9 every word is spoken in the session with a miss", ORD.words.every(w => (spokenTexts).includes(w.da)), spokenTexts.slice(0, 10));
  await shot("end-miss");
}

// ── a session with one wrong pair on the final match: O-6, O-7 (match → hear), O-8 ──────────
{
  await load();
  await goTap();
  let missInfo = null;
  const log = await playSession({
    matchMiss: 1,
    onSheet: async (c, info, log) => { if (c.kind === "match" && !c.retry && !missInfo) { missInfo = { why: await txt(".ord-sheet-why"), answer: await txt(".ord-sheet-answer"), head: await txt("#ordSheetH") }; } },
  });
  const w = ORD.words[1];
  check("O-6 a wrong pair shows Ikke helt: x betyder ikke «y». and locks no tile", log.matchMsgVisible === true && /^Ikke helt: .+ betyder ikke «.+»\.$/.test(log.matchMsg || "") && (log.matchMsg || "").includes(w.da) && log.matchMissDone === 0, [log.matchMsg, log.matchMissDone]);
  check("O-6 the sheet after the match shows the missed word and its meaning", missInfo && missInfo.answer.includes(w.da) && missInfo.answer.includes(w.en), missInfo);
  const last = log.cards[log.cards.length - 1];
  const mi = log.cards.findIndex(c => c.kind === "match" && !c.retry);
  check("O-7 a miss on the final match brings a hear retry for that word at the end, marked Igen", log.cards.length === 12 && mi === 10 && last.kind === "hear" && last.retry === true && last.word === w.id, kindSeq(log));
  check("O-7 the progress never moves backwards", monotone(log.prog), log.prog);
  check("O-8 the end screen lists that word and shows 4 clean", await ev(`[...document.querySelectorAll("ul.ord-end-miss li")].length`) === 1 && (await txt("ul.ord-end-miss")).includes(w.da) && await txt(".ord-fig-clean b") === "4", [await txt("ul.ord-end-miss"), await txt(".ord-fig-clean b")]);
}

// ── retry cards carry the Igen chip, data-retry and a different exercise (checked on the hear-miss session again, from the top) ──
{
  await load();
  await goTap();
  let seen = null, normalChip = 0;
  await playSession({
    hear: (c, i) => i === 0 ? { right: false, via: "tap", pick: "first" } : { right: true, via: "tap" },
    onCard: async c => { if (!c.retry && await exists("#ordCard .ord-again")) normalChip++; if (c.retry && !seen) { seen = { kind: c.kind, word: c.word, again: await txt("#ordCard .ord-again"), tilesDa: await count('#ordCard button.ord-tile[data-side="da"]'), tilesEn: await count('#ordCard button.ord-tile[data-side="en"]'), dataRetry: await attr("#ordCard", "data-retry"), inDa: await ev(`[...document.querySelectorAll('#ordCard button.ord-tile[data-side="da"]')].map(b => b.dataset.word)`) }; } },
  });
  check("O-7 the retry card has the Igen chip, data-retry=1, 3 Danish and 3 English tiles, and includes the missed word", seen && seen.kind === "match" && /Igen/.test(seen.again || "") && seen.dataRetry === "1" && seen.tilesDa === 3 && seen.tilesEn === 3 && seen.inDa.includes(seen.word), seen);
  check("O-7 a normal card has no Igen chip and no data-retry", normalChip === 0, normalChip);
}

// ── cancel() fires onerror(interrupted) as Chrome does: no stale sentence from the old card (O-3) ──
{
  await load();
  await ev(`window.__cancelFires = true; 1`);
  await goTap();
  await sleep(150);
  const first = await spokenAll();
  await tap("#ordNext", 100);
  await sleep(400);
  const sp = await spokenAll();
  check("O-3 Videre while the word is still being spoken: no sentence for the old card, the next speech is the next card's word",
    first.length === 1 && first[0].text === "længe" && sp.length === 2 && sp[1].text === ORD.words[1].da, sp.map(s => s.text));
  await ev(`window.__endSpeech(); 1`); await sleep(200);
  const sp2 = await spokenAll();
  check("O-3 after that word ends, the sentence of card 2 is spoken as usual", sp2.length === 3 && sp2[2].text === ORD.words[1].ex.da, sp2.map(s => s.text));
  await tap("#ordExit", 200);
}

// ── mute: O-10 ───────────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  await goTap();
  check("O-10 #ordMute starts not pressed with a title", await attr("#ordMute", "aria-pressed") === "false" && !!(await attr("#ordMute", "title") || await attr("#ordMute", "aria-label")));
  await tap("#ordMute", 150);
  check("O-10 a tap on mute sets aria-pressed=true and stores \"1\" under pd3-ord:mute:v1", await attr("#ordMute", "aria-pressed") === "true" && await lsGet("pd3-ord:mute:v1") === "1", [await attr("#ordMute", "aria-pressed"), await lsGet("pd3-ord:mute:v1")]);
  const before = (await fxAll()).length, spBefore = await ev(`window.__spoken.length`);
  await tap("#ordSay", 120);
  await tap("#ordNext", 120); await tap("#ordNext", 120); await tap("#ordNext", 150);
  const c = await card();
  const cs = await choices();
  await tap(`#ordCard button.ord-choice[data-n="${cs.find(x => x.t === enOf(c.word)).n}"]`, 150);
  await sleep(400);
  check("O-10 muted: the speaker tap and the right pick push nothing to __ordFx", (await fxAll()).length === before, (await fxAll()).slice(before));
  check("O-10 muted: speech still plays", await ev(`window.__spoken.length`) > spBefore + 2);
  await tap("#ordMute", 150);
  await tap("#ordCont", 200);
  check("O-10 unmuted again: aria-pressed=false and \"0\" stored", await attr("#ordMute", "aria-pressed") === "false" && await lsGet("pd3-ord:mute:v1") === "0", [await attr("#ordMute", "aria-pressed"), await lsGet("pd3-ord:mute:v1")]);
  await tap("#ordMute", 150);
  await reload();
  check("O-10 after a reload the mute button is still pressed", await attr("#ordMute", "aria-pressed") === "true" && await ev(`document.querySelector("#ordMute").parentElement.matches(".topbar-in")`) && await lsGet("pd3-ord:mute:v1") === "1");
  check("O-10 still no AudioContext before the tap on Øv nu", await ev(`window.__ac`) === 0);
  await goTap();
  check("O-10 the context is created on the Øv nu tap even while muted, and no effect is logged yet", await ev(`window.__ac`) === 1 && (await fxAll()).length === 0, [await ev(`window.__ac`), await fxAll()]);
  await load({ "pd3-ord:mute:v1": "garbage" });
  check("O-10 a stored value that is not \"1\" counts as not muted, no error", await attr("#ordMute", "aria-pressed") === "false" && consoleErrors.length === e0, [await attr("#ordMute", "aria-pressed"), consoleErrors.slice(e0, e0 + 3)]);
  await goTap();
  await tap("#ordSay", 120);
  check("O-10 with a garbage value the effects play (the speaker tap)", (await fxNames()).includes("tap"), await fxNames());
}

// ── no Danish voice: O-12 ────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({ "test.voices": "none" });
  await goTap();
  check("O-12 no Danish voice: the speaker buttons are hidden and the note is shown", !await vis("#ordSay") && !await vis("#ordSlow") && await vis("p.ord-novoice") && /Ingen dansk stemme på denne enhed – læs ordet i stedet\./.test(await txt("p.ord-novoice")), [await vis("#ordSay"), await vis("p.ord-novoice")]);
  let checked = false;
  const log = await playSession({
    onCard: async c => { if (c.kind === "hear" && !checked) { checked = true; check("O-12 a hear card shows the word's text and the note instead of the speaker", await vis(".ord-word") && await vis("p.ord-novoice") && !await vis("#ordSay"), [await vis(".ord-word"), await vis("p.ord-novoice")]); } },
  });
  check("O-12 the session can still be completed", log.cards.length === 11 && await vis("#ordEnd"), kindSeq(log));
  check("O-12 no console errors without a Danish voice", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── voice list states: empty list, late list with and without a Danish voice (O-12 a, b, c) ──
{
  const e0 = consoleErrors.length;
  await load({ "test.voices": "empty" });
  await goTap();
  const sp = await ev(`window.__spoken.map(s => ({ text: s.text, lang: s.lang, voice: s.voice }))`);
  check("O-12a an empty voice list means unknown: speaker buttons shown, no no-voice note", await vis("#ordSay") && await vis("#ordSlow") && !await vis("p.ord-novoice"), [await vis("#ordSay"), await vis("p.ord-novoice")]);
  check("O-12a say() still speaks with lang da-DK and no voice object", sp.length >= 1 && sp[0].text === "længe" && sp[0].lang === "da-DK" && sp[0].voice === null, sp[0]);
  await ev(`window.__setVoices("da"); 1`); await sleep(150);
  await tap("#ordSay", 120);
  const sp2 = await ev(`window.__spoken.map(s => s.voice)`);
  check("O-12b a Danish voice that arrives late (voiceschanged) is used", sp2[sp2.length - 1] === "da-DK" && await vis("#ordSay") && !await vis("p.ord-novoice"), sp2);
  await load({ "test.voices": "empty" });
  await goTap();
  await ev(`window.__setVoices("none"); 1`); await sleep(150);
  check("O-12c a late list without a Danish voice shows the note and hides the speaker buttons", await vis("p.ord-novoice") && !await vis("#ordSay") && !await vis("#ordSlow"), [await vis("p.ord-novoice"), await vis("#ordSay")]);
  check("O-12 no console errors with the late voice lists", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── language and theme in place: O-13 ────────────────────────────────────────────────────────
{
  await load();
  await ev(`window.__mark = 1; 1`);
  await tap(".langbtn", 250);
  check("O-13 on the start screen the language button switches in place: Practise now, start screen kept, no reload", await txt("#ordGo") === "Practise now" && await vis("#ordStart") && await ev(`window.__mark`) === 1, [await txt("#ordGo"), await ev(`window.__mark`)]);
  const th0 = await ev(`document.documentElement.dataset.theme || ""`);
  await tap(".themebtn", 250);
  const th1 = await ev(`document.documentElement.dataset.theme || ""`);
  check("O-13 the theme button toggles data-theme in place", th1 !== th0 && th1 !== "" && await vis("#ordStart") && await ev(`window.__mark`) === 1, [th0, th1]);
  await goTap();
  let sheetEn = null, first = null;
  const log = await playSession({
    hear: (c, i) => i === 0 ? { right: false, via: "tap", pick: "first" } : { right: true, via: "tap" },
    onCard: async (c, lg) => { if (lg.cards.length === 1) first = { kind: await txt("h2.ord-kind"), word: await txt(".ord-word"), theme: await ev(`document.documentElement.dataset.theme`), mute: await attr("#ordMute", "aria-label") || await attr("#ordMute", "title") }; },
    onSheet: async (c, info) => { if (!info.right && !sheetEn) sheetEn = { h: await txt("#ordSheetH"), cont: await txt("#ordCont"), why: await txt(".ord-sheet-why"), ex: await ev(`(document.querySelector("#ordSheet p.ord-ex") || document.querySelector("#ordSheet .ord-sheet-why [lang=da]") || {}).textContent`), word: c.word, theme: await ev(`document.documentElement.dataset.theme`) }; },
  });
  check("O-13 a session started in English: card 1 reads Meet the word, the word stays længe, the theme chosen is kept", first && first.kind === "Meet the word" && first.word.includes("længe") && first.theme === th1 && /sound effects/i.test(first.mute || ""), first);
  check("O-13 English sheet: Not quite, Continue, You chose …, and the Danish sentence stays Danish",
    sheetEn && /Not quite/.test(sheetEn.h) && sheetEn.cont === "Continue" && /You chose/.test(sheetEn.why) && sheetEn.ex === ORD.words.find(w => w.id === sheetEn.word).ex.da && sheetEn.theme === th1, sheetEn);
  check("O-13 English end screen: the figure label reads words, the accessible name starts 5 words", /words/.test(await txt(".ord-fig-words")) && /^5 words/.test(await attr(".ord-end-figs", "aria-label")) && /Done!/.test(await txt("#ordEnd")), [await txt(".ord-fig-words"), await attr(".ord-end-figs", "aria-label")]);
  await tap("#ordExit", 250);
  await tap(".langbtn", 250);
  check("O-13 ✕ shows the start screen with the switches again, and a switch back to Danish works in place", await txt("#ordGo") === "Øv nu" && await vis("#ordStart") && await ev(`window.__mark`) === 1, [await txt("#ordGo"), await ev(`window.__mark`)]);
  await goTap();
  let again = null;
  await playSession({
    hear: () => ({ right: false, via: "tap", pick: "first" }),
    onSheet: async (c, info) => { again = { h: await txt("#ordSheetH"), why: await txt(".ord-sheet-why"), cont: await txt("#ordCont") }; return "stop"; },
  });
  check("O-13 the session after switching back is Danish: Ikke helt, Du valgte, Fortsæt", again && /Ikke helt/.test(again.h) && /Du valgte/.test(again.why) && again.cont === "Fortsæt", again);
  void log;
}

// ── layout, light and dark, at 375 and 1280: O-14 ────────────────────────────────────────────
const dursZero = s => String(s).split(",").every(x => parseFloat(x) === 0);
const durs = sel => ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const s = getComputedStyle(e); return { t: s.transitionDuration, a: s.animationDuration }; })()`);
const fillSel = () => ev(`(() => { const p = document.querySelector("#ordProg"); return p && p.firstElementChild ? "#ordProg > :first-child" : "#ordProg"; })()`);
const maxSec = s => Math.max(...String(s).split(",").map(x => parseFloat(x)));
const noScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);
const btnMin = () => ev(`(() => { const hs = [...document.querySelectorAll("#ordCard button, #ordSheet button, #ordTop button")].filter(${V}).map(b => b.getBoundingClientRect().height); return hs.length ? Math.min(...hs) : 0; })()`);
async function layoutPass(width, dark) {
  const T = dark ? "dark" : "light", P = `O-14 ${width} ${T}`;
  const e0 = consoleErrors.length;
  await load({}, { width, dark });
  check(`${P} start: no horizontal scroll`, await noScroll());
  await shot(`${width}-${T}-start`);
  await goTap();
  let didHear = false, didMatch = false, didMeet = false, sheetDone = false;
  const log = await playSession({
    hear: (c, i) => i === 0 ? { right: false, via: "tap", pick: "high" } : { right: true, via: "tap" },
    onCard: async c => {
      await sleep(250);
      if (c.kind === "meet" && !didMeet) {
        didMeet = true;
        await ev(`window.scrollTo(0, 0); 1`);
        const use = await rect(".ord-use"), chunk = await rect(".ord-chunk [lang=da]"), nx = await rect("#ordNext");
        check(`${P} meet: no horizontal scroll, buttons at least 48 px high`, await noScroll() && await btnMin() >= 47.99, [await noScroll(), await btnMin()]);
        check(`${P} meet: the Brug chip is on its own line above the chunk`, use && chunk && Math.abs(use.t - chunk.t) > 1 && chunk.t >= use.b - 1, { use, chunk });
        check(`${P} meet: Videre is inside the viewport at scrollY 0`, nx && nx.b <= await ev(`window.innerHeight`) + 0.5 && await ev(`window.scrollY`) === 0, nx);
        await shot(`${width}-${T}-meet`);
      }
      if (c.kind === "hear" && !didHear) {
        didHear = true;
        check(`${P} hear: no horizontal scroll, buttons at least 48 px high, choices at least 56 px before the answer`, await noScroll() && await btnMin() >= 47.99 && await ev(`[...document.querySelectorAll("#ordCard button.ord-choice")].every(b => b.getBoundingClientRect().height >= 55.5)`), [await btnMin()]);
        await shot(`${width}-${T}-hear`);
      }
    },
    onSheet: async (c, info) => {
      if (c.kind === "hear" && !sheetDone) {
        sheetDone = true;
        await ev(`window.scrollTo(0, 0); 1`); await sleep(500);
        const rs = await ev(`[1, 2, 3, 4].map(n => { const r = document.querySelector('#ordCard button.ord-choice[data-n="' + n + '"]').getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, h: r.height }; })`);
        const rightB = await ev(`document.querySelector('#ordCard button.ord-choice[data-state="right"]').getBoundingClientRect().bottom`);
        const wrongB = await ev(`document.querySelector('#ordCard button.ord-choice[data-state="wrong"]').getBoundingClientRect().bottom`);
        const wrongN = await ev(`Number(document.querySelector('#ordCard button.ord-choice[data-state="wrong"]').dataset.n)`);
        const sh = await rect("#ordSheet"), cont = await rect("#ordCont"), ans = await rect(".ord-sheet-answer"), why = await rect(".ord-sheet-why");
        check(`${P} sheet: no horizontal scroll, buttons at least 48 px high`, await noScroll() && await btnMin() >= 47.99, [await noScroll(), await btnMin()]);
        check(`${P} answered card: the question line is hidden (attribute), the wrong pick was the highest wrong n`, await ev(`document.querySelector("p.ord-q").hidden`) === true && wrongN >= 3, wrongN);
        check(`${P} answered card: every choice is 48–52 px high`, rs.every(r => r.h >= 47.9 && r.h <= 52.1), rs.map(r => r.h));
        const gap = width >= 1024 ? rs[2].t - rs[0].b : rs[1].t - rs[0].b;
        check(`${P} answered card: the gap between choices (or rows) is 8 ± 1 px`, Math.abs(gap - 8) <= 1, gap);
        check(`${P} answered card: the ✓ and the ✕ choice sit fully above the sheet`, rightB <= sh.t + 1 && wrongB <= sh.t + 1, { rightB, wrongB, sheetTop: sh.t });
        if (width >= 1024) {
          check(`${P} 2×2 grid: choices 1 and 2 share a top, 1 and 3 share a left; the sheet is a band with Fortsæt right of the answer`,
            Math.abs(rs[0].t - rs[1].t) <= 1 && Math.abs(rs[0].l - rs[2].l) <= 1 && rs[1].l > rs[0].r - 1 && cont.l >= ans.r - 1 && sh.w >= width - 2, { rs: rs.map(r => [r.t, r.l]), cont, ans, sheetW: sh.w });
        } else {
          check(`${P} stacked choices (strictly increasing tops); Fortsæt is under the why`, rs[0].t < rs[1].t && rs[1].t < rs[2].t && rs[2].t < rs[3].t && cont.t >= why.b - 1, { tops: rs.map(r => r.t), cont, why });
        }
        check(`${P} Fortsæt is inside the viewport`, cont.b <= await ev(`window.innerHeight`) + 0.5, cont);
        await shot(`${width}-${T}-sheet`);
        if (width === 375 && !dark) {
          const fs = await fillSel(), f = await durs(fs);
          check(`${P} the progress fill transition lasts at most 0.25 s`, f && maxSec(f.t) <= 0.25 && maxSec(f.t) > 0, f);
          await setMedia(dark, true); await sleep(80);
          const f2 = await durs(fs), s2 = await durs("#ordSheet"), t2 = await durs("button.ord-choice");
          check(`${P} prefers-reduced-motion: no transition or animation on the fill, the sheet and the choices`, f2 && dursZero(f2.t) && dursZero(f2.a) && s2 && dursZero(s2.t) && dursZero(s2.a) && t2 && dursZero(t2.t) && dursZero(t2.a), { f2, s2, t2 });
          await setMedia(dark, false); await sleep(80);
        }
      } else if (c.kind === "match") {
        await shot(`${width}-${T}-sheet-match`);
        check(`${P} match sheet: no horizontal scroll`, await noScroll());
      }
    },
    onMatch: async (c, log, t) => {
      if (didMatch) return;
      didMatch = true;
      await sleep(250);
      await ev(`window.scrollTo(0, 0); 1`);
      const da0 = t.da[0].w, enOther = t.en.find(x => x.w !== da0).w;
      const sz = async () => ev(`(() => { const b = [document.querySelector('#ordCard button.ord-tile[data-side="da"][data-word="${da0}"]'), document.querySelector('#ordCard button.ord-tile[data-side="en"][data-word="${da0}"]')]; return b.map(e => [e.offsetWidth, e.offsetHeight]); })()`);
      const alignBad = await ev(`[...document.querySelectorAll("#ordCard button.ord-tile")].map(b => { const s = getComputedStyle(b); return [s.display, s.justifyContent, s.textAlign]; }).filter(([d, j, a]) => !((d !== "flex" && d !== "inline-flex") || j === "flex-start" || j === "start" || j === "flow-start" || j === "normal") || !(a === "left" || a === "start"))`);
      const align = alignBad.length === 0;
      const s0 = await sz();
      check(`${P} match: no horizontal scroll, tiles at least 48 px high, left aligned`, await noScroll() && await btnMin() >= 47.99 && align, [await btnMin(), alignBad.slice(0, 2)]);
      const cols = await ev(`(() => { const a = document.querySelector('#ordCard button.ord-tile[data-side="da"]').getBoundingClientRect(), b = document.querySelector('#ordCard button.ord-tile[data-side="en"]').getBoundingClientRect(); return { aR: a.right, bL: b.left, aT: a.top, bT: b.top }; })()`);
      check(`${P} match: the two columns stay side by side`, cols.bL >= cols.aR - 1, cols);
      await shot(`${width}-${T}-match`);
      await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${da0}"]`, 80);
      const s1 = await sz(), pressed = await attr(`#ordCard button.ord-tile[data-side="da"][data-word="${da0}"]`, "aria-pressed");
      await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${enOther}"]`, 30);
      const s2 = await sz();
      await sleep(450);
      const s3 = await sz();
      await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${da0}"]`, 60);
      await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${da0}"]`, 120);
      const s4 = await sz();
      check(`${P} match: a tile keeps its size when selected, after a wrong pair, and when done`, pressed === "true" && [s1, s2, s3, s4].every(s => JSON.stringify(s) === JSON.stringify(s0)), { s0, s1, s2, s3, s4, pressed });
      if (width === 375 && !dark) {
        await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${t.da[1].w}"]`, 40);
        await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${t.en.find(x => x.w !== t.da[1].w && x.w !== da0).w}"]`, 20);
        await setMedia(dark, true); await sleep(30);
        const tm = await durs("button.ord-tile");
        check(`${P} prefers-reduced-motion: no transition or animation on a tile (also while missed)`, tm && dursZero(tm.t) && dursZero(tm.a), tm);
        await setMedia(dark, false); await sleep(450);
      }
    },
    onEnd: async () => {
      check(`${P} end: no horizontal scroll, buttons at least 48 px high`, await noScroll() && await btnMin() >= 47.99, [await noScroll(), await btnMin()]);
      await ev(`window.scrollTo(0, 0); 1`);
      await shot(`${width}-${T}-end`);
    },
  });
  void log;
  check(`${P} no console errors`, consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}
for (const [w, d] of [[375, false], [375, true], [1280, false], [1280, true]]) await layoutPass(w, d);

// ── O-15 console errors and requests ─────────────────────────────────────────────────────────
{
  check("O-15 no console errors in the whole run", consoleErrors.length === 0, consoleErrors.slice(0, 5));
  const root = "file://" + siteRoot;
  const bad = requests.filter(u => !(u.startsWith(root) || /^(data:|blob:|about:)/.test(u)) && !/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//.test(u));
  check("O-15 every request is a file under the site root or Google Fonts", bad.length === 0, bad.slice(0, 5));
}

console.log(failures ? `\n${failures} check(s) FAILED. Screenshots in ${out}` : `\nall checks passed. Screenshots in ${out}`);
process.exit(failures ? 1 : 0);
