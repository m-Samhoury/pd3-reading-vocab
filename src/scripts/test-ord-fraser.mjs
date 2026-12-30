// Whole-page test for ord-fraser.html ("Ord & Fraser", prototype lesson page), headless Chrome over CDP (Node 22+), same harness
// as test-praesentation.mjs.
//   node src/scripts/test-ord-fraser.mjs [path-to-ord-fraser.html] [scratch-dir] [port] [--record-replay <file> | --replay <file>]      (default port 9368)
// R-1 (PD3-28) plays a seeded Øv nu, Gentag and Øv mere (Math.random replaced by mulberry32, muted, a fixed day) and records after every
// card {kind, word, step, retry} and what changed in storage. A change of look must not change that record. A full run compares with
// src/fixtures/ord-replay.json; if the built words, pool or close choices changed since it was recorded, R-1 prints SKIP and does not
// fail: record it again from the page BEFORE your change with --record-replay. --record-replay <file> plays only R-1 and writes <file>;
// --replay <file> plays only R-1 and compares with <file> (record from the old page, replay on the new one).
// The pictures of Vælg billedet (PD3-32) are switched off (window.__ordPics = false) except in the V checks, which load with pics: true.
// The checks are written against the DOM contract of spec PD3-12 only (ids, classes and data attributes, window.ORD, window.__ordFx),
// with real mouse and key events through the DevTools protocol so that taps count as user gestures.
// Covers: O-1 start screen and "nothing before the first tap", O-2 focus mode and the one-row bar, O-3 Mød ordet and the speech
// order, O-4 Hør og vælg, O-5 the sheet, O-6 Match par, O-7 the retries, O-8 the 11 cards and the end screen, O-9 every word is
// spoken, O-10 the sound effects, ducking and mute, O-11 the streak, O-12 no recording, O-13 language and theme in place,
// O-14 layout at 375 and 1280, light and dark, reduced motion, O-15 console errors and requests.
// Before the page loads a stub replaces the voice recordings by faked ones (it records {text, lang, rate} when one is played and ends
// it only when the test calls window.__endSpeech()); any use of speechSynthesis is a console error (the owner's rule: recordings
// only), and the AudioContext constructors count how many were made (window.__ac).
// PD3-13 adds the Leitner scheduler checks L-1 .. L-18 (progress key, plan, export/import, confirm, DST). They use the test hooks
// window.__ordToday (load(seed, { today }), default 2027-01-04), window.__ordSlowMs (load(seed, { slowMs })), window.__ordPlan, a
// Blob recorder (window.__blobs) and Browser.setDownloadBehavior for the export file.
// PD3-14 adds the ladder checks K-1 … K-14 (steps 3–7: Hvilken betydning?, Byg sætningen, Udfyld, Hør og skriv, Sig det / skriv det;
// Næsten, Kan udenad, keyboard and sheet) and the hooks __ordEff, __ordCardKind and __ordJudge. load(…, { fakeVV: true }) replaces
// window.visualViewport by an EventTarget the test sets (K-10b).
// PD3-15 adds the mixed-source checks M-1 … M-9 (the 50/50 plan of Fraser words and phrases, oral words and reading words, Øv mere, the
// new cards) and the hooks window.__ordSrc and window.__ordPlanMore. Every PD3-12/13/14 check runs on the Fraser words as before, because
// load() sets window.__ordSrc = ["f"] unless the check passes { src: null }. When the built data is still v3 the test injects a hand-made v4
// object through window.__ordData (load(…, { ordData })), built by makeV4() from the page's own words.
// PD3-18 adds the Forklar mere checks X-1 … X-9 (the English line under the forms, the closed details, the lazy more file, the panel, the voice
// buttons, the dialog from the sheet and from the Ordliste, the language switch, screenshots) and the hooks window.__ordXm (ids that get xm: 1),
// window.__ordPatch (shallow patches of items, used to give the tallest card an English line), window.ORD_MORE (load(…, { ordMore })),
// window.__ordMoreState() and window.__ordMoreTimeoutMs. ONLY=X runs just the bootstrap and the X block (for builders).
// PD3-21 adds S-1 … S-9 (seeded shuffle, opening rule, Vælg selv). load() sets window.__ordSeed = false (fixed order, no opening
// rule) unless the check passes { ordSeed: <number> } (that seed + the rounds started) or { ordSeed: null } (unset: random, as for a user).
// PD3-22 adds E-1 … E-8 (Egne ord: own items first in Øv nu, the Eget ord mark and tips, Vælg selv rows, the no-topic rule). The page tests strip
// ORD.own unless the check loads with { own: true }, so every earlier check runs on the same items as before.
// PD3-23 adds C-1 … C-5 (close choices in Hør og vælg). PD3-24 moves the choices to ord/choices.<hash>.js, which the page loads after it
// has opened (window.__ordAltState "done" / "failed"; load() and reload() wait for it), and adds C-6 (loaded after the load event; a
// blocked choices file still gives a working session with pool choices). C-3 switches the language for real during a session.
// Prints one "ok"/"FAIL" line per check, writes screenshots (<width>-<theme>-<view>.png) into the scratch dir, counts console errors
// as failures. Exit code 1 on any failure. Chrome is always muted and always killed.
import { spawn } from "node:child_process";
import http from "node:http";
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { deepStrictEqual } from "node:assert";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const takeOpt = name => { const i = argv.indexOf(name); return i < 0 ? null : argv.splice(i, 2)[1]; };
const recordTo = takeOpt("--record-replay"), replayFrom = takeOpt("--replay");
const pagePath = path.resolve(argv[0] || path.resolve(here, "../../ord-fraser.html"));
const siteRoot = path.dirname(pagePath);
const pageFile = path.basename(pagePath);
const out = argv[1] || path.join(tmpdir(), "ord-fraser-test");
const port = argv[2] || "9368";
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
  "--no-first-run", "--disable-gpu", "--mute-audio",
  "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "about:blank"], { stdio: "ignore" });
process.on("exit", () => { try { chrome.kill(); } catch { /* already gone */ } });
setTimeout(() => { console.log("SAFETY TIMEOUT"); try { chrome.kill(); } catch { /* ignore */ } process.exit(2); }, 5400000);

let tabs;
for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = {}; const consoleErrors = []; const requests = []; const downloads = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") consoleErrors.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") consoleErrors.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") consoleErrors.push("log: " + d.params.entry.text.slice(0, 300) + " " + (d.params.entry.url || ""));
  if (d.method === "Browser.downloadWillBegin") downloads.push({ name: d.params.suggestedFilename, guid: d.params.guid, done: false });
  if (d.method === "Browser.downloadProgress" && d.params.state === "completed") { const x = downloads.find(q => q.guid === d.params.guid); if (x) x.done = true; }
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
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable"); await send("Network.enable"); await send("DOM.enable");
const dlDir = path.join(out, "dl"); rmSync(dlDir, { recursive: true, force: true }); mkdirSync(dlDir, { recursive: true });
await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dlDir, eventsEnabled: true });

// ── the stub installed before any page script ─────────────────────────────────────────────
const STUB = `(() => {
  // the page must never use the device's voice (owner's rule): anything that reaches speechSynthesis is counted and fails the end check
  window.__spoken = [];
  { const note = () => { console.error("the page used speechSynthesis"); }, stub = { getVoices() { note(); return []; }, speak: note, cancel: note, pause: note, resume: note, addEventListener: note, removeEventListener: note, speaking: false, pending: false, paused: false };
    Object.defineProperty(window, "speechSynthesis", { get() { return stub; }, configurable: true });
    window.SpeechSynthesisUtterance = class { constructor() { note(); } }; }
  // unless the load asks for the real files, every text has a faked recording "fake:<text>"; playing it only notes the text
  const nofile = () => { try { const v = localStorage.getItem("test.nofile"); return !v ? () => false : v === "all" ? () => true : (l => k => l.includes(k))(JSON.parse(v)); } catch (e) { return () => false; } };
  // (files the page adds later, e.g. from Forklar mere, are real and win over the faked ones)
  const fakeAudio = () => { const none = k => typeof k !== "string" || nofile()(k), own = (t, k) => Object.prototype.hasOwnProperty.call(t, k), url = (t, k) => (none(k) ? undefined : own(t, k) ? t[k] : "fake:" + encodeURIComponent(k)); return new Proxy({}, {
    get: (t, k) => url(t, k),
    set: (t, k, v) => { const more = window.ORD_MORE && window.ORD_MORE.audio; if (more && more[k] === v) Object.defineProperty(t, k, { value: v, writable: true, enumerable: true, configurable: true }); return true; },   // not the packs' files
    getOwnPropertyDescriptor: (t, k) => { const v = url(t, k); return v ? { value: v, writable: true, enumerable: true, configurable: true } : undefined; } }); };
  let fake = null;
  window.__endSpeech = () => { const a = fake; if (a) a.dispatchEvent(new Event("ended")); };
  window.__blobs = [];
  // PD3-15a: the voice files. Unless the load asks for the real ones, they are replaced by faked ones.
  { let o; Object.defineProperty(window, "ORD", { configurable: true, get() { return o; }, set(v) { if (v && typeof v === "object") { if (window.__ordData) v = JSON.parse(JSON.stringify(window.__ordData)); if (!window.__keepAudio) { delete v.audio; Object.defineProperty(v, "audio", { value: fakeAudio(), writable: true, configurable: true, enumerable: false }); delete v.slow; Object.defineProperty(v, "slow", { value: new Proxy({}, { set: () => true }), writable: true, configurable: true, enumerable: false }); } if (!window.__keepOwn) delete v.own;
        const all = [...(v.words || []), ...(v.phrases || []), ...(v.oral || []), ...(v.reading || [])];
        if (window.__ordPatch) for (const w of all) { const pt = window.__ordPatch[w.id]; if (pt) { if (pt.ex) w.ex = { ...w.ex, ...pt.ex }; for (const k of Object.keys(pt)) if (k !== "ex") w[k] = pt[k]; } }
        if (Array.isArray(window.__ordXm)) for (const w of all) if (window.__ordXm.includes(w.id)) w.xm = 1;
        // the sentence banks (PD3-82) only when a check asks for them: the others run on the cards as they were
        if (!window.__keepBanks) { delete v.banks; for (const w of v.own || []) delete w.bk; }
        else if (window.__ordBreakBanks) for (const k of Object.keys(v.banks || {})) v.banks[k] = "ord/bank.none.0000000000.js"; } o = v; } }); }
  window.__audios = [];
  { const RA = window.Audio, real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
    window.Audio = class extends RA {
      constructor(...a) { super(...a); this.__fake = null; this.__listed = false; window.__aev = window.__aev || []; for (const n of ["play", "pause", "ended", "error"]) this.addEventListener(n, () => window.__aev.push(n)); }
      set src(v) {
        if (String(v).startsWith("fake:")) { this.__fake = decodeURIComponent(String(v).slice(5)); fake = this; return; }
        this.__fake = null; if (!this.__listed) { this.__listed = true; window.__audios.push(this); }
        real.set.call(this, v);
      }
      get src() { return real.get.call(this); }
      play() {
        if (this.__fake === null) return super.play();
        window.__spoken.push({ text: this.__fake, lang: "da-DK", rate: this.playbackRate < 1 ? 0.55 : 0.9 });
        return Promise.resolve();
      }
    }; }
  { const real = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__blobs.push(b); return real(b); }; }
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
  const p = k === "Escape" ? { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 } : k === "Enter" ? { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" } : { key: k, code: "Digit" + k, windowsVirtualKeyCode: 48 + Number(k), text: k };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...p });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: p.key, code: p.code, windowsVirtualKeyCode: p.windowsVirtualKeyCode });
  await sleep(wait);
}
const setMedia = (dark, reduce) => send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] });
let scriptId = null, ORD = null;
/** open the page with localStorage replaced by `seed` (strings stored as they are, anything else as JSON), in a viewport, colour scheme and language */
const T = "2027-01-04";
const KEY = "pd3-ord:progress:v1";
let fakeVVOn = false;
const FAKEVV = `(() => { const t = new EventTarget(); t.width = innerWidth; t.height = innerHeight; t.offsetTop = 0; t.offsetLeft = 0; t.pageTop = 0; t.scale = 1; Object.defineProperty(window, "visualViewport", { value: t, configurable: true }); })();`;
const hooks = (today, slowMs, audio, src, ordData, ordSeed, own, choiceLang, rand, pics, xm, ordMore, patch, lazy) => `(() => { ${lazy ? "" : "window.__ordPackAll = true;"} ${xm ? `window.__ordXm = ${J(xm)};` : ""} ${patch ? `window.__ordPatch = ${J(patch)};` : ""} ${ordMore ? `window.ORD_MORE = ${J(ordMore)};` : ""} ${pics ? "" : "window.__ordPics = false;"} ${rand === undefined ? "" : `{ let a = ${rand >>> 0}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), a | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }`} ${choiceLang ? `window.__ordChoiceLang = ${J(choiceLang)};` : ""} ${own ? "window.__keepOwn = true;" : ""} ${ordSeed === null ? "" : `window.__ordSeed = ${J(ordSeed)};`} ${today ? `window.__ordToday = ${J(today)};` : ""} window.__ordSlowMs = ${slowMs}; ${audio ? "window.__keepAudio = true;" : ""} ${src ? `window.__ordSrc = ${J(src)};` : ""} ${ordData ? `window.__ordData = ${J(ordData)};` : ""} })();`;
let keepAudio = false, defaultOrd = null, hookStr = "";
async function load(seed = {}, { width = 1280, height = null, dark = false, lang = "da", reduce = false, today = T, slowMs = 600000, tz = null, fakeVV = false, audio = false, src = ["f"], ordData = undefined, ordSeed = false, own = false, choiceLang = "en", rand = undefined, pics = false, xm = null, ordMore = null, patch = null, lazy = false, banks = false, breakBanks = false } = {}) {
  fakeVVOn = fakeVV; keepAudio = audio;
  hookStr = hooks(today, slowMs, keepAudio, src, ordData === undefined ? defaultOrd : ordData, ordSeed, own, choiceLang, rand, pics, xm, ordMore, patch, lazy)
    + (banks ? ";window.__keepBanks = true;" : ";") + (breakBanks ? "window.__ordBreakBanks = true;" : "");
  if (tz) await send("Emulation.setTimezoneOverride", { timezoneId: tz });
  await send("Emulation.setDeviceMetricsOverride", { width, height: height || (width < 600 ? 812 : 800), deviceScaleFactor: 1, mobile: width < 600 });
  await setMedia(dark, reduce);
  if (scriptId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  const entries = Object.entries({ "pd3.theme": dark ? "dark" : "light", "pd3.lang": lang, ...seed }).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
  const source = `(() => { try { localStorage.clear(); for (const [k, v] of ${J(entries)}) localStorage.setItem(k, v); } catch (e) {} })();` + hookStr + STUB + (fakeVVOn ? FAKEVV : "");
  scriptId = (await send("Page.addScriptToEvaluateOnNewDocument", { source })).result.identifier;
  await send("Page.navigate", { url: "about:blank" }); await sleep(40);
  await send("Page.navigate", { url: "file://" + path.join(siteRoot, pageFile) });
  if (!await waitFor(`document.querySelector("#ordStart") && window.ORD && /^(done|failed)$/.test(window.__ordAltState || "done") && /^(done|failed)$/.test(window.__ordPicState || "done") && /^(done|failed)$/.test(window.__ordPackState || "done")`, 15000)) check("harness: the page did not load " + pageFile, false);
  // the seed script runs for this load only; reloads and later loads keep just the stub
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  scriptId = (await send("Page.addScriptToEvaluateOnNewDocument", { source: hookStr + STUB + (fakeVVOn ? FAKEVV : "") })).result.identifier;
  if (!ORD) ORD = await ev(`window.ORD`);
  await sleep(200);
}
async function reload() {
  await ev(`window.__marker = 1; 1`);
  await send("Page.reload");
  await waitFor(`window.__marker === undefined`, 15000);
  if (!await waitFor(`document.querySelector("#ordStart") && window.ORD && /^(done|failed)$/.test(window.__ordAltState || "done") && /^(done|failed)$/.test(window.__ordPicState || "done") && /^(done|failed)$/.test(window.__ordPackState || "done")`, 15000)) check("harness: the page did not reload", false);
  await sleep(200);
}
const card = () => ev(`(() => { const c = document.querySelector("#ordCard"); if (!c || c.hidden) return null; const h = c.querySelector("h2.ord-kind"); return { kind: c.dataset.kind || "", word: c.dataset.word || "", step: c.dataset.step ?? null, retry: c.dataset.retry === "1", h: h ? h.textContent.trim() : null }; })()`);
const progress = () => ev(`(() => { const p = document.querySelector("#ordProg"); return p ? Number(p.getAttribute("aria-valuenow")) : null; })()`);
const streakNow = async () => { const t = await txt("#ordStreak"); const m = /\d+/.exec(t || ""); return m ? Number(m[0]) : null; };
const allItems = () => [...ORD.words, ...(ORD.phrases || []), ...(ORD.oral || []), ...(ORD.reading || []), ...(ORD.own || [])];
const enOf = wid => allItems().find(p => p.id === wid)?.en;
const sheetOpen = () => vis("#ordSheet");
const markCard = () => ev(`window.__h2 = document.querySelector("#ordCard h2.ord-kind"); window.__sig = (document.querySelector("#ordCard") || {}).outerHTML ? (document.querySelector("#ordCard").dataset.kind + "|" + document.querySelector("#ordCard").dataset.word + "|" + document.querySelector("#ordCard").dataset.retry) : ""; 1`);
/** wait for the next card (a new heading element or another kind/word/retry), or for the end screen */
const nextCard = () => waitFor(`${V}(document.querySelector("#ordEnd")) || (document.querySelector("#ordCard h2.ord-kind") && !document.querySelector("#ordCard").hidden && (document.querySelector("#ordCard h2.ord-kind") !== window.__h2 || (document.querySelector("#ordCard").dataset.kind + "|" + document.querySelector("#ordCard").dataset.word + "|" + document.querySelector("#ordCard").dataset.retry) !== window.__sig))`, 5000);
const choices = () => ev(`[...document.querySelectorAll("#ordCard button.ord-choice")].map(b => ({ n: Number(b.dataset.n), t: (b.querySelector(".ord-choice-t") || b).textContent.trim(), state: b.dataset.state || "", disabled: b.disabled }))`);
const tiles = side => ev(`[...document.querySelectorAll('#ordCard button.ord-tile[data-side="${side}"]')].map(b => ({ w: b.dataset.word, t: b.textContent.trim(), state: b.dataset.state || "", disabled: b.disabled }))`);
const EXPECT_MARKS = ["længe", "hyggeligt", "weekenden", "glæder mig til", "ferien"];
const ALL_IDS = ["laenge", "hyggelig", "weekend", "glaede_sig_til", "ferie", "sidst", "forstaa", "gentage", "spoergsmaal", "langsom", "mene", "lyde", "taenke_over", "komme_an_paa", "vejr", "forkoelet", "passe_paa"];
const IDS = ALL_IDS.slice(0, 5);
const ALL_MARKS = ["længe", "hyggeligt", "weekenden", "glæder mig til", "ferien", "sidst", "forstod", "gentage", "spørgsmålet", "langsommere", "mener", "lyder", "tænkt over", "kommer an på", "vejret", "forkølet", "Pas godt på"];
const addDays = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const T1 = addDays(T, 1), T2 = addDays(T, 2), T3 = addDays(T, 3);
const stored = async () => { const r = await lsGet(KEY); try { return JSON.parse(r); } catch { return r; } };
const mk = o => ({ box: 0, due: T, run: 0, seen: addDays(T, -10), last: addDays(T, -10), fejl: null, n: 1, w: 0, ...o });
const seedP = items => ({ [KEY]: { v: 1, items } });
const goLine = () => txt("#ordGoLine");
const deq = (a, b) => { try { deepStrictEqual(a, b); return true; } catch { return false; } };
const sub = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));
// PD3-14 helpers: typing, the Byg sætningen tiles, the ladder words
const INT = [0, 1, 3, 7, 14, 30, 60];
const KINDS_NEW = ["sense", "build", "fill", "dict", "recall"];
const wd = id => allItems().find(w => w.id === id);
const typedAnswer = (kind, wid) => { const w = wd(wid); return kind === "fill" ? w.ex.da.slice(w.ex.hl[0], w.ex.hl[1]) : w.bare; };
async function typeIn(text) {
  await ev(`(() => { const i = document.querySelector("#ordType"); i.focus(); return document.activeElement === i; })()`);
  await send("Input.insertText", { text });
  await sleep(60);
}
const clearType = () => ev(`(() => { const i = document.querySelector("#ordType"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`);
const bankTexts = () => ev(`[...document.querySelectorAll("#ordBank button.ord-wt")].map(b => b.textContent.trim())`);
const builtTexts = () => ev(`[...document.querySelectorAll("#ordBuilt button.ord-wt")].map(b => b.textContent.trim())`);
async function tapBank(text) {
  const ok = await ev(`(() => { const b = [...document.querySelectorAll("#ordBank button.ord-wt")].find(x => x.textContent.trim() === ${J(text)} && !x.disabled); if (!b) return false; b.setAttribute("data-tt", "1"); return true; })()`);
  if (!ok) return false;
  await tap('#ordBank button[data-tt="1"]', 70);
  await ev(`document.querySelectorAll("[data-tt]").forEach(e => e.removeAttribute("data-tt")); 1`);
  return true;
}
const curPhrase = async c => { const pr = await txt("p.ord-prompt"); const w = wd(c.word); return w.build.find(b => b.en === pr) || w.build[0]; };
const swap01 = tl => [tl[1], tl[0], ...tl.slice(2)];
const RULE = {
  v2: ["Ordstilling: subjektet først, så verbet på plads 2.", "Word order: the subject first, then the verb in second place."],
  inversion: ["Inversion: står et andet led først, kommer verbet før subjektet.", "Inversion: when another part comes first, the verb comes before the subject."],
  question_wh: ["Spørgsmål: spørgeord, så verbum, så subjekt.", "Question: question word, then verb, then subject."],
  question_yn: ["Ja/nej-spørgsmål: verbet først, så subjektet.", "Yes/no question: the verb first, then the subject."],
  ikke_main: ["I en hovedsætning står ikke efter verbet – og efter et lille pronomen (det, mig, dig).", "In a main clause ikke comes after the verb – and after a small pronoun (det, mig, dig)."],
  at_subj: ["Efter at kommer subjektet først: …, at du skal.", "After at the subject comes first: …, at du skal."],
  sub_ikke: ["I en ledsætning står ikke før verbet: …, fordi han ikke har.", "In a subordinate clause ikke comes before the verb: …, fordi han ikke har."],
  fixed: ["Fast udtryk: lær ordene i netop denne rækkefølge.", "Fixed phrase: learn the words in exactly this order."],
};
const KIND_H = { sense: ["Hvilken betydning?", "Which meaning?"], build: ["Byg sætningen", "Build the sentence"], fill: ["Udfyld", "Fill in"], dict: ["Hør og skriv", "Hear and write"], recall: ["Sig det / skriv det", "Say it / write it"] };
/** one word alone at a ladder step (box 2, due T): its first card is the one under test */
const solo = async (id, o = {}, ld = {}) => { await load(seedP({ [id]: mk({ box: 2, due: T, step: 2, ...o }) }), ld); await goTap(); return card(); };
const sheetRead = async () => ({ result: await attr("#ordSheet", "data-result"), h: await txt("#ordSheetH"), answer: await txt(".ord-sheet-answer"), typed: await txt(".ord-typed"), rule: await txt(".ord-rule"), trap: await txt(".ord-trap"), trapwhy: await txt(".ord-trapwhy"), almost: await txt(".ord-almost") });
const waitSheet = async () => { const ok = await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000); await sleep(450); return ok; };

/** Play one session with real taps and keys.
    opt.hear(c, i): { right: bool, via: "tap"|"key", pick: "first"|"high"|"key2" (which wrong choice) }, default right by tap
    opt.matchMiss: on the first base match card do one wrong pair before the right ones (word index to miss, default none)
    opt.onCard(c, log) (before the action), opt.onSheet(c, info, log) (sheet open, after the slide), opt.onMatch(c, log), opt.onEnd(log)
    opt.contVia: "tap" | "enter" for the sheet's Fortsæt; opt.meetEnter(i): use Enter on the i-th meet card
    PD3-14: opt.sense(c, i): { right, via }, opt.build(c, i): { right, order? } (order = the tile texts to tap; default the key, or the key with the first two
    swapped when wrong), opt.typed(c, i): { right?, text?, via: "tap"|"enter", dunno? } for fill, dict and recall (default the right answer from window.ORD).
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
    } else if (c.kind === "pic") {
      log.pics = (log.pics || 0) + 1;
      await waitFor(`[...document.querySelectorAll("#ordCard .ord-pic img")].every(i => i.complete)`, 3000);
      log.decoded = (log.decoded ?? true) && await ev(`(() => { const im = [...document.querySelectorAll("#ordCard .ord-pic img")]; return im.length === 4 && im.every(i => i.naturalWidth > 0); })()`);
      await tap(`#ordCard button.ord-pic[data-id="${c.word}"]`, 120);
      if (!await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000)) { check("driver: the sheet opens after a picture", false, c); log.bad = "no sheet"; break; }
      await sleep(450);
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
    } else if (KINDS_NEW.includes(c.kind)) {
      const i = (log.news = (log.news || 0) + 1) - 1;
      const w = wd(c.word);
      const info = { kind: c.kind, word: c.word, retry: c.retry };
      if (c.kind === "sense") {
        const want = (opt.sense && opt.sense(c, i)) || { right: true, via: "tap" };
        const shown = await txt("p.ord-ex");
        const real = w.senses.find(x => x.real && x.ex.da === shown);
        const cs = await choices();
        const rightN = cs.find(x => x.t === (real && real.da))?.n;
        const n = want.right ? rightN : cs.find(x => x.n !== rightN).n;
        Object.assign(info, { n, rightN });
        if (want.via === "key") await key(String(n), 120); else await tap(`#ordCard button.ord-choice[data-n="${n}"]`, 120);
      } else if (c.kind === "build") {
        const want = (opt.build && opt.build(c, i)) || { right: true };
        const b = await curPhrase(c);
        const order = want.order || (want.right === false ? swap01(b.tiles) : b.tiles);
        for (const t of order) await tapBank(t);
        await tap("#ordCheck", 120);
      } else {
        const want = (opt.typed && opt.typed(c, i)) || { right: true };
        if (want.dunno) await tap("#ordDunno", 120);
        else {
          await typeIn(want.text ?? (want.right === false ? "qqqq xxx" : typedAnswer(c.kind, c.word)));
          if (want.via === "enter") await key("Enter", 120); else await tap("#ordCheck", 120);
        }
      }
      if (!await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000)) { check("driver: the sheet opens after a " + c.kind + " answer", false, c); log.bad = "no sheet"; break; }
      await sleep(450);
      info.result = await attr("#ordSheet", "data-result");
      info.right = info.result === "right";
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

// ── PD3-15: a hand-made v4 data object, used only while the built data is still v3 ─────────────────────────────
// Shape and ids follow the spec's Shared contract: words keep their v3 fields and ids (+ src "f"); phrases are p:<key>; oral words
// o:<id> in topic order; reading words r:<card key>, connectors first. The phrases are the 27 Unit 1 phrases.
const PHR = [
  ["hvordan_gaar_det", 1, "Hvordan går det?", "How are you?", []], ["det_gaar_fint", 1, "Det går fint, tak. Hvad med dig?", "I'm fine, thanks. And you?", ["Det går godt, tak. Hvad med dig?", "Fint, tak. Hvad med dig?"]],
  ["laenge_siden", 1, "Det er længe siden!", "Long time no see!", ["Det er lang tid siden!"]], ["hyggeligt_at_se", 1, "Det var hyggeligt at se dig.", "It was nice to see you.", ["Det var dejligt at se dig."]],
  ["hvad_lavede_du", 2, "Hvad lavede du i weekenden?", "What did you do at the weekend?", []], ["hvad_skal_du", 2, "Hvad skal du i aften?", "What are you doing tonight?", []],
  ["glaeder_mig_ferien", 2, "Jeg glæder mig til ferien.", "I'm looking forward to the holiday.", []], ["god_weekend", 2, "Hav en god weekend!", "Have a nice weekend!", ["God weekend!"]],
  ["i_lige_maade", 2, "I lige måde!", "Same to you!", ["Tak, i lige måde!"]], ["tak_for_i_dag", 3, "Tak for i dag.", "Thanks for today.", []],
  ["tak_for_sidst", 3, "Tak for sidst.", "Thanks for last time.", []], ["tak_for_mad", 3, "Tak for mad.", "Thanks for the meal.", []],
  ["velbekomme", 3, "Velbekomme.", "You're welcome (after a meal).", []], ["selv_tak", 3, "Selv tak.", "Thank you too / You're welcome.", []],
  ["det_var_saa_lidt", 3, "Det var så lidt.", "Don't mention it.", []], ["forstod_det_ikke", 4, "Undskyld, jeg forstod det ikke.", "Sorry, I didn't understand.", ["Undskyld, jeg forstår det ikke."]],
  ["gentage_spoergsmaalet", 4, "Undskyld, vil du gentage spørgsmålet?", "Sorry, could you repeat the question?", ["Undskyld, kan du gentage spørgsmålet?", "Vil du gentage spørgsmålet?"]],
  ["lidt_langsommere", 4, "Kan du sige det lidt langsommere?", "Could you say it a bit more slowly?", ["Kan du tale lidt langsommere?"]], ["hvad_betyder_det", 4, "Hvad betyder det?", "What does that mean?", []],
  ["hvad_mener_du_med", 5, "Hvad mener du med det?", "What do you mean by that?", []], ["lyder_godt", 5, "Det lyder godt.", "That sounds good.", ["Det lyder rigtig godt."]],
  ["ikke_taenkt_over", 5, "Det har jeg ikke tænkt over.", "I haven't thought about that.", ["Jeg har ikke tænkt over det."]], ["ved_ikke_rigtig", 5, "Det ved jeg ikke rigtig.", "I don't really know.", ["Jeg ved det ikke rigtig.", "Det ved jeg ikke rigtigt."]],
  ["kommer_an_paa_vejret", 6, "Det kommer an på vejret.", "It depends on the weather.", []], ["lidt_forkoelet", 6, "Jeg er lidt forkølet.", "I have a bit of a cold.", ["Jeg er forkølet."]],
  ["pas_godt_paa", 6, "Pas godt på dig selv.", "Take good care of yourself.", ["Pas på dig selv."]], ["vi_ses", 6, "Vi ses i morgen.", "See you tomorrow.", []],
];
const buildOf = (id, da, en) => {
  const toks = da.replace(/[.,!?]/g, "").split(" ").filter(Boolean);
  if (toks.length < 3 || toks.length > 7) return [];
  return [{ id, da, en, tiles: toks.map(x => x.toLowerCase()), traps: ["har", "du"], accept: [], end: /[.!?]$/.test(da) ? da.slice(-1) : "", rule: "fixed", trap_why: {} }];
};
function makeV4(base) {
  const phrases = PHR.map(([key, lesson, da, en, accept]) => ({ id: "p:" + key, src: "p", da, en, forms: key === "hvordan_gaar_det" ? "Spørgeord, verbum, subjekt" : "", chunk: "", bare: da.replace(/[.?!]$/, ""), accept, lesson, unit: 1,
    ex: { id: key, da, en, hl: key === "laenge_siden" ? [7, 12] : null }, build: buildOf(key, da, en), senses: [] }));
  const TOPICS = ["t1", "t2", "t3", "t4", "t5"];
  const oral = [];
  TOPICS.forEach((tp, ti) => {
    for (let i = 0; i < 12; i++) {
      const first = ti === 0 && i < 3 ? [["hjaelpe_andre", "at hjælpe andre", "to help others", "Man kan hjælpe andre.", "hjælpe andre"], ["goere_noget_nyttigt_for", "at gøre noget nyttigt for", "to do something useful for", "Jeg vil gøre noget nyttigt for byen.", "gøre noget nyttigt for"], ["faa_erfaring_med", "at få erfaring med", "to gain experience of", "Jeg vil få erfaring med børn.", "få erfaring med"]][i] : null;
      const [key, da, en, sent, span] = first || [`${tp}_ord${i}`, `at prøve${tp}${i}`, i === 5 && ti === 1 ? "to help others (again)" : `meaning ${tp}-${i}`, `Jeg vil gerne prøve${tp}${i} i dag.`, `prøve${tp}${i}`];
      const a = sent.indexOf(span);
      oral.push({ id: "o:" + key, src: "o", da, en, forms: "at gøre · gør · gjorde", chunk: "", bare: da.replace(/^at /, ""), accept: [], topic: tp,
        ex: { id: "o:" + key, da: sent, en: i % 3 === 0 ? "" : "English of " + key, hl: [a, a + span.length] }, build: buildOf("o:" + key, sent, i % 3 === 0 ? "" : "English of " + key), senses: [] });
    }
  });
  const reading = [];
  const R0 = [["ellers", "ellers", "otherwise", "Gør det nu, ellers bliver du forsinket.", "ellers", "", "", []], ["om_hvorvidt", "om (hvorvidt)", "whether", "Han spurgte, om hun kom.", "om", "", "", ["hvorvidt", "om hvorvidt"]],
    ["ikke_kun_men_også", "ikke kun … men også", "not only … but also", "Hun er ikke kun sød, men også klog.", "ikke kun", "", "", ["ikke kun men også"]], ["fordi", "fordi", "because", "Jeg bliver hjemme, fordi jeg er syg.", "fordi", "fordi · fordi", "fordi + ledsætning", []]];
  for (let i = 0; i < 30; i++) { const k = i < 4 ? R0[i] : [`kort${i}`, `ord${i}`, `reading meaning ${i}`, `Her står ord${i} i en sætning nu.`, `ord${i}`, "", i % 4 === 0 ? "ord + noget" : "", []]; 
    reading.push({ id: "r:" + k[0], src: "r", da: k[1], en: k[2], forms: k[5], chunk: k[6], bare: k[0] === "om_hvorvidt" ? "om" : k[0] === "ikke_kun_men_også" ? "ikke kun men også" : k[1], accept: k[7], group: i < 12 ? "g1" : "g2", pri: i < 12 ? 1 : 2,
      ex: { id: "r:" + k[0], da: k[3], en: "", hl: [k[3].indexOf(k[4]), k[3].indexOf(k[4]) + k[4].length] }, build: i === 0 ? buildOf("r:ellers", k[3], "") : [], senses: [] }); }
  const audio = { ...(base.audio || {}) };
  const anyFile = Object.values(audio)[0];
  audio["at hjælpe andre"] = anyFile; audio["Man kan hjælpe andre."] = anyFile;
  return { v: 4, unit: base.unit, units: [base.unit], words: base.words.map(w => ({ ...w, src: "f", unit: 1 })), phrases, oral, reading, topics: TOPICS.map(k => ({ key: k, title: k, title_en: k, family: "arbejde", n: 12 })), pool: base.pool, audio, slow: { ...(base.slow || {}) } };
}

// ── R-1 the replay: a seeded run gives the same cards and the same stored values (PD3-28 AC-4) ────────────
// The driver runs on the page before and after a change of look, so it uses only ids, data-* and ord-* hooks, and element.click().
const REPLAY_FILE = path.resolve(here, "../fixtures/ord-replay.json");
async function playReplay() {
  await load({}, { ordData: null });
  const base = await ev(`window.ORD`);
  const v4 = makeV4(base);
  const prog = {};
  ["laenge", "hyggelig", "weekend", "gentage", "ferie", "sidst", "forstaa", "glaede_sig_til"].forEach((wid, step) => { prog[wid] = mk({ box: Math.min(6, step), step }); });
  prog.spoergsmaal = mk({ box: 1, step: 1, due: addDays(T, 5), fejl: addDays(T, -1), w: 1 });
  await load({ ...seedP(prog), "pd3-ord:mute:v1": "1" }, { src: null, ordData: v4, ordSeed: 4242, rand: 20270104 });
  const data = await ev(`window.ORD`);
  const items = new Map([...data.words, ...data.phrases, ...data.oral, ...data.reading].map(w => [w.id, w]));
  const click = async (sel, wait = 60) => { const ok = await ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return false; e.click(); return true; })()`); await sleep(wait); return ok; };
  const state = () => ev(`(() => { const g = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return localStorage.getItem(k); } }; return { items: (g("pd3-ord:progress:v1") || {}).items || {}, repeat: g("pd3-ord:repeat:v1"), open: g("pd3-ord:open:v1") }; })()`);
  const steps = [], used = new Set();
  let prev = await state(), n = 0;
  const answer = async c => {
    const turn = ["right", "wrong", "almost", "slow", "dunno", "right"][n % 6], wrong = turn === "wrong" || turn === "dunno";
    await ev(`window.__ordSlowMs = ${turn === "slow" ? -1 : 600000}; 1`);
    const w = items.get(c.word);
    if (c.kind === "meet") return click("#ordNext");
    if (c.kind === "match") {
      const pairs = await tiles("da");
      if (wrong && pairs.length > 1) {
        await click(`#ordCard button.ord-tile[data-side="da"][data-word="${pairs[0].w}"]`);
        await click(`#ordCard button.ord-tile[data-side="en"][data-word="${pairs[1].w}"]`, 400);
      }
      for (const p of pairs) {
        used.add(p.w);
        await click(`#ordCard button.ord-tile[data-side="da"][data-word="${p.w}"]`);
        await click(`#ordCard button.ord-tile[data-side="en"][data-word="${p.w}"]`);
      }
      return true;
    }
    if (c.kind === "hear") {
      const cs = await choices(), rightN = cs.find(x => x.t === w.en)?.n;
      return click(`#ordCard button.ord-choice[data-n="${wrong ? cs.find(x => x.n !== rightN).n : rightN}"]`);
    }
    if (c.kind === "sense") {
      const shown = await txt("p.ord-ex"), real = w.senses.find(x => x.real && x.ex.da === shown), cs = await choices(), rightN = cs.find(x => x.t === (real && real.da))?.n;
      return click(`#ordCard button.ord-choice[data-n="${wrong ? cs.find(x => x.n !== rightN).n : rightN}"]`);
    }
    if (c.kind === "build") {
      const pr = await txt("p.ord-prompt"), ph = w.build.find(b => b.en === pr) || w.build[0];
      for (const t of wrong ? swap01(ph.tiles) : ph.tiles) await ev(`(() => { const b = [...document.querySelectorAll("#ordBank button.ord-wt")].find(x => x.textContent.trim() === ${J(t)} && !x.disabled); if (b) b.click(); return !!b; })()`);
      return click("#ordCheck");
    }
    if (turn === "dunno") return click("#ordDunno");
    const right = c.kind === "fill" ? w.ex.da.slice(w.ex.hl[0], w.ex.hl[1]) : w.bare || w.da;
    const text = turn === "wrong" ? "qqqq xxx" : turn === "almost" && right.length >= 4 ? right.slice(0, -1) + (right.endsWith("x") ? "q" : "x") : right;
    await ev(`(() => { const i = document.querySelector("#ordType"); i.value = ${J(text)}; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`);
    return click("#ordCheck");
  };
  for (const [name, start] of [["Øv nu", "#ordGo"], ["Gentag", "#ordRepeat"], ["Øv mere", "#ordMore"]]) {
    await click(start, 150);
    for (let i = 0; i < 90 && !await vis("#ordEnd"); i++, n++) {
      const c = await card();
      if (!c) break;
      if (c.word) used.add(c.word);
      await markCard();
      await answer(c);
      if (c.kind !== "meet" && !await waitSheetFast()) { steps.push({ session: name, stuck: c }); break; }
      const now = await state(), step = { session: name, kind: c.kind, word: c.word, step: c.step, retry: c.retry };
      const changed = Object.fromEntries(Object.entries(now.items).filter(([k, v]) => !deq(v, prev.items[k])));
      if (Object.keys(changed).length) step.items = changed;
      if (!deq(now.repeat, prev.repeat)) step.repeat = now.repeat;
      if (!deq(now.open, prev.open)) step.open = now.open;
      steps.push(step);
      prev = now;
      if (c.kind !== "meet") await click("#ordCont");
      if (!await nextCard()) { steps.push({ session: name, stuck: c }); break; }
    }
    if (!await vis("#ordEnd")) steps.push({ session: name, noEnd: true });
    await click("#ordExit", 150);
  }
  const alt = await ev(`window.ORD_ALT || {}`);
  const hash = createHash("sha256").update(JSON.stringify({ words: base.words, pool: base.pool, alt: [...used].sort().map(k => [k, alt[k] || null]) })).digest("hex");
  return { hash, steps, progress: await ev(`JSON.parse(localStorage.getItem("pd3-ord:progress:v1"))`) };
}
const waitSheetFast = () => waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000);
async function replayCheck(file) {
  const e0 = consoleErrors.length, got = await playReplay();
  const sane = got.steps.length > 25 && !got.steps.some(s => s.stuck || s.noEnd) && ["meet", "hear", "match", "sense", "build", "fill", "dict", "recall"].every(k => got.steps.some(s => s.kind === k));
  check("R-1 the replay plays Øv nu, Gentag and Øv mere to their ends, with all 8 card kinds", sane, { cards: got.steps.length, kinds: [...new Set(got.steps.map(s => s.kind))], stuck: got.steps.find(s => s.stuck || s.noEnd) });
  if (file) {
    if (!existsSync(file)) { check("R-1 the recorded replay file exists", false, file); return; }
    const want = JSON.parse(readFileSync(file, "utf8"));
    if (want.hash !== got.hash) console.log("SKIP R-1: the words, pool or close choices changed since the replay was recorded: re-record from the page before your change (--record-replay).");
    else {
      const at = want.steps.findIndex((s, i) => !deq(s, got.steps[i]));
      check(`R-1 same card order and same stored values after every card (${want.steps.length} cards)`, at < 0 && got.steps.length === want.steps.length, at < 0 ? [want.steps.length, got.steps.length] : { at, want: want.steps[at], got: got.steps[at] });
      check("R-1 the same stored progress at the end", deq(want.progress, got.progress));
    }
  }
  check("R-1 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 4));
  return got;
}
if (recordTo || replayFrom) {
  const got = await replayCheck(replayFrom ? path.resolve(replayFrom) : null);
  if (recordTo) { writeFileSync(path.resolve(recordTo), JSON.stringify(got, null, 1) + "\n"); console.log(`recorded ${got.steps.length} cards to ${recordTo}`); }
  chrome.kill();
  console.log(failures ? `${failures} FAIL` : "all ok");
  process.exit(failures ? 1 : 0);
}

// bootstrap: while the built data is v3, every check below runs on a hand-made v4 object (see the header)
{
  await load();
  if (!(ORD.v >= 4)) { await load({}, { audio: true }); defaultOrd = makeV4(await ev(`window.ORD`)); await load(); ORD = await ev(`window.ORD`); }
  else ORD = await ev(`window.ORD`);
  check("M-0 the page has v4 data: words, phrases (27), oral and reading items, all with ids, `src` and an example", ORD.v === 4 && ORD.phrases.length === 27 && ORD.oral.length > 50 && ORD.reading.length > 20
    && allItems().every(w => w.id && w.src && w.da && w.en && w.ex && w.ex.da) && new Set(allItems().map(w => w.id)).size === allItems().length, [ORD.v, ORD.phrases && ORD.phrases.length, ORD.oral && ORD.oral.length, ORD.reading && ORD.reading.length]);
}


// ══ PD3-82: the sentence banks (B-1 … ). ONLY=B runs just the bootstrap and this block. ════════════════════════════════════
// load(…, { banks: true }) keeps ORD.banks and the bk marks (every other check runs without them); breakBanks points them at
// files that are not there. The checks read the tasks from window.ORD_BANKS, so they hold on the fixture build and on the real one.
{
  const B_IDS = ["e:henvise", "e:undersoegelse", "e:have_brug_for", "e:besvaerlig", "e:afgoerende"];
  const e0 = consoleErrors.length;
  const lb = (seed = {}, o = {}) => load(seed, { src: null, own: true, banks: true, ...o });
  await lb();
  const data = await ev(`({ banks: window.ORD.banks, own: window.ORD.own.map(w => ({ id: w.id, src: w.src, word: w.word, bk: w.bk || 0, da: w.da, bare: w.bare, en: w.en })), all: ["own","words","phrases","oral","reading"].flatMap(k => window.ORD[k] || []).length })`);
  const own = Object.fromEntries(data.own.map(w => [w.id, w]));
  const bk = data.own.filter(w => w.bk);
  check("B-1 the five words have a bank and their phrases are marked bk", B_IDS.every(id => data.banks?.[id]) && B_IDS.every(id => bk.filter(w => w.word === id).length === 4), { bk: bk.length, banks: Object.keys(data.banks || {}).length });
  const bankOf = id => ev(`new Promise(r => { if (window.ORD_BANKS?.[${J(id)}]) return r(window.ORD_BANKS[${J(id)}]); const s = document.createElement("script"); s.src = window.ORD.banks[${J(id)}]; s.onload = () => r(window.ORD_BANKS[${J(id)}]); s.onerror = () => r(null); document.head.append(s); })`);
  const BANK = {}; for (const id of B_IDS) BANK[id] = await bankOf(id);
  const taskOf = (w, t) => BANK[w].tasks.find(x => x.id === t);
  const whole = t => (t.da || "").replace("___", t.a);
  const dt = () => attr("#ordCard", "data-task");
  const sayOf = t => t.ok[0].replace(/\(([^()|]*)[^()]*\)/g, "$1");      // the first accepted answer of the first pattern
  const item = async id => (await stored())?.items?.[id];
  const tapChoice = async text => { const n = (await choices()).find(c => c.t === text)?.n; await tap(`#ordCard button.ord-choice[data-n="${n}"]`); return n; };
  /** answer the card on screen, right or not; returns after the sheet (or, for Mød, on the next card) */
  async function answer(c, right = true) {
    if (c.kind === "meet") { await markCard(); await tap("#ordNext"); await nextCard(); return; }
    const t = await dt();
    if (t) {
      BANK[c.word] ||= await bankOf(c.word);
      const task = taskOf(c.word, t);
      if (task.type === "type") { await typeIn(right ? task.a : "xxxx"); await key("Enter"); }
      else if (task.type === "tr") { await typeIn(right ? sayOf(task) : "xxxx"); await key("Enter"); }
      else await tapChoice(right ? task.a : task.o.find(o => o !== task.a));
    } else if (c.kind === "recall") { await typeIn(right ? own[c.word].bare || own[c.word].da : "xxxx"); await key("Enter"); }
    else if (c.kind === "match") {
      for (const w of (await tiles("da")).map(x => x.w)) { await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${w}"]`, 60); await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${w}"]`, 60); }
    } else check("B harness: unknown card", false, c);
    await waitSheet();
  }
  const go = async () => { await markCard(); await tap("#ordCont"); await nextCard(); };
  const OWN_IDS = data.own.filter(w => w.src === "f").map(w => w.id);
  // only these words are due; every other own word is stored as learnt and far away, and the day's new cap is used up
  const CAP = await ev(`window.ORD.oral.slice(0, 15).map(w => w.id)`);   // real ids: only those count toward the day's new items
  const seedOnly = (items, today = T) => {
    const all = {};
    for (const x of CAP) all[x] = mk({ box: 3, due: addDays(today, 30), seen: today, last: today });
    return seedP({ ...all, ...items });
  };
  const at = (id, o, ld = {}) => lb(seedOnly({ [id]: mk({ box: 2, due: T, ...o }) }), ld).then(goTap).then(card);

  // B-2 (AC-6, AC-8) Mød ordet and the card of each step
  const WANT = [["kend", ["sit"]], ["kend", ["hear", "mean"]], ["form", ["pick"]], ["makker", ["pick"]], ["brug", ["mean", "sense", "pick"]], ["brug", ["type"]], [null, ["type"]]];
  for (const id of B_IDS) {
    const got = [];
    let leak = null;
    for (let step = 0; step <= 7; step++) {
      let c = await at(id, { step });
      const t = await dt();
      if (step === 7) { got.push(c.kind === "btr" && taskOf(id, t).step === "sig" ? "ok" : c.kind); continue; }
      const task = t && taskOf(id, t);
      // a word with no task at a step moves to the next one
      const x = c.step != null ? Number(c.step) : -1;
      // step 0 without a drawing or a situation takes any recognising task
      got.push(step === 0 && x === 0 && task?.step === "kend" && !BANK[id].tasks.some(q => q.type === "sit") ? "ok" : task && x >= step && WANT[x][1].includes(task.type) && (!WANT[x][0] || task.step === WANT[x][0]) && (x === step || !BANK[id].tasks.some(q => q.step === WANT[step][0] && WANT[step][1].includes(q.type))) ? "ok" : step + ":" + c.kind + "@" + x);
      if (task && task.type !== "sit") {
        const seen = await ev(`(() => { const c = document.querySelector("#ordCard").cloneNode(true); c.querySelectorAll(".ord-choices, .ord-ex-en").forEach(e => e.remove()); return c.textContent + " " + [...c.querySelectorAll("[aria-label], [title]")].map(e => (e.getAttribute("aria-label") || "") + " " + (e.title || "")).join(" "); })()`);
        const hidden = task.type === "hear" || task.type === "mean" ? whole(task) : task.type === "sense" ? task.a : null;
        if (hidden && seen.includes(hidden)) leak = { t, seen: seen.slice(0, 200) };
        if ((task.type === "pick" || task.type === "type") && task.da.includes("___") && seen.includes(whole(task))) leak = { t, seen: seen.slice(0, 200) };
      }
    }
    check(`B-2 ${id}: steps 0 to 7 give the table's card (step 7: a sentence to translate)`, got.every(x => x === "ok"), got);
    check(`B-2 ${id}: before the answer the card and its labels do not give the answer`, !leak, leak);
  }

  // B-2b several words in one round (a round holds about 20 questions, so 3 and then 2 words): each gets its own step's card, whatever ids the other words used
  for (const [step, types] of [[1, ["hear", "mean"]], [3, ["pick"]]]) {
    const got = {};
    for (const part of [B_IDS.slice(0, 3), B_IDS.slice(3)]) {
      await lb(seedOnly(Object.fromEntries(part.map(id => [id, mk({ box: 2, due: T, step })]))));
      await goTap();
      for (let i = 0; i < 60 && !(await vis("#ordEnd")); i++) {
        const c = await card(); if (!c) break;
        const t = await dt();
        if (t && !got[c.word]) got[c.word] = { step: c.step, type: taskOf(c.word, t).type, taskStep: taskOf(c.word, t).step };
        await answer(c, true);
        if (c.kind !== "meet") await go();
      }
    }
    // a word without a task (or a recording) for the step takes the next one, as it does alone
    const alone = {};
    for (const id of B_IDS) { await at(id, { step }); alone[id] = { step: (await card()).step, type: taskOf(id, await dt()).type, taskStep: taskOf(id, await dt()).step }; }
    check(`B-2b step ${step}: words together get the same cards as one at a time`, B_IDS.every(id => got[id] && got[id].step === alone[id].step && types.concat(alone[id].type).includes(got[id].type) && got[id].taskStep === alone[id].taskStep), { got, alone });
  }

  // B-3 the whole ladder of one new word, a day at a time, with the stored progress carried over: never a sentence twice
  for (const id of B_IDS) {
    let prog = seedOnly({ [id]: mk({ box: 0, due: T, step: 0, n: 1 }) }), day = T, shown = [], kinds = [], again = [], bad = null;
    const usable = BANK[id].tasks;
    for (let d = 0; d < 26; d++) {
      await lb(prog, { today: day });
      await goTap();
      for (let i = 0; i < 12 && !(await vis("#ordEnd")); i++) {
        const c = await card(); if (!c) { bad = "no card day " + d; break; }
        const t = await dt();
        if (c.word === id && c.kind !== "meet" && c.kind !== "match") kinds.push(t ? taskOf(id, t).type : c.kind);
        if (c.word && c.word.startsWith(id + "_")) bad = "phrase card " + c.word;
        if (t && c.word === id) {
          if (shown.includes(t)) { again.push(t); const left = usable.filter(q => !shown.includes(q.id) && (q.step === "igen")); if (left.length) bad = { repeated: t, while: left.map(q => q.id) }; }
          shown.push(t);
        }
        await answer(c, true);
        if (c.kind !== "meet") await go();
      }
      const all = await stored(); day = addDays(day, 1);
      all.items[id].due = day;
      for (const x of CAP) Object.assign(all.items[x], { seen: day, last: day, due: addDays(day, 30) });
      prog = { [KEY]: all };
    }
    const it = prog[KEY].items[id], distinct = new Set(shown).size;
    check(`B-3 ${id}: the ladder runs to Igen, each sentence once until all are used, also over reloads`, !bad && distinct >= 8 && (!again.length || shown.indexOf(again[0]) >= 0) && kinds.includes("tr") && !kinds.includes("recall") && it.step === 7, { bad, kinds: kinds.join(","), distinct, of: usable.length, again: again.length });
    check(`B-3 ${id}: sx holds the used tasks, the last used at the end, and a choice card at step 7 leaves rs alone`, it.sx.at(-1) === shown.at(-1) && new Set(it.sx).size === it.sx.length && it.sx.length === distinct && it.rs === 7 && (again.length ? it.sxr === again.length : !it.sxr), { sx: it.sx, rs: it.rs, sxr: it.sxr, again: again.length });
  }

  // B-4 a wrong answer: the sheet, the scheduler as before, and another sentence of a lower step in the same round
  {
    const id = "e:henvise";
    let c = await at(id, { step: 3, box: 3, run: 2, rs: 2 });
    const first = await dt(), task = taskOf(id, first);
    check("B-4 step 3 is the partner word", task.step === "makker", { first, step: task.step });
    await answer(c, false);
    const sheet = await txt("#ordSheet"), it = await item(id);
    check("B-4 the sheet shows the whole sentence, its English, the reason, the partner word and where it is from", sheet.includes(whole(task)) && sheet.includes(task.en) && sheet.includes(task.why.da) && sheet.includes(task.why.en) && sheet.includes(BANK[id].partner) && !!(await txt("#ordSheet .ord-src")), sheet.slice(0, 300));
    check("B-4 a wrong answer: box 0 and due tomorrow as before, the step stays (PD3-88), the task is remembered", it.box === 0 && it.step === 3 && it.run === 0 && it.rs === null && it.due === T1 && deq(it.sx, [first]), it);
    await go();
    const r = await card(), rt = await dt();
    check("B-4 the same step comes back in the round", r.word === id && r.retry && taskOf(id, rt).step === "makker", { r, rt });
    c = await at(id, { step: 3, box: 3, run: 2, rs: 2 });
    await answer(c, true);
    const ok = await item(id);
    check("B-4 a right answer moves one box and one step", ok.box === 4 && ok.step === 4 && ok.rs === 3 && ok.run === 3, ok);
    c = await at(id, { step: 3, box: 3 }, { slowMs: 0 });
    await answer(c, true);
    const slow = await item(id);
    check("B-4 a slow right answer keeps the box and goes on to the next step (PD3-88)", slow.box === 3 && slow.step === 4, slow);
  }

  // B-6b a choice of another card that is no form of the word: wrong, and no "it is a form" note
  {
    const id = "e:undersoegelse", t = BANK[id].tasks.find(q => q.step === "brug" && q.type === "type");
    const forms = [...BANK[id].words, ...BANK[id].forms.map(f => f.form)].join(" ").toLowerCase();
    const other = BANK[id].tasks.filter(q => q.type === "pick" || q.type === "hear").flatMap(q => q.o || []).find(o => !forms.includes(o.toLowerCase()));
    await at(id, { step: 5 }); await typeIn(other); await key("Enter"); await waitSheet();
    check("B-6b another card's choice is wrong and is not called a form of the word", (await attr("#ordSheet", "data-result")) === "wrong" && !(await exists("#ordSheet .ord-formnote")), { other, a: t.a });
  }

  // B-4b a mistake in Igen comes back with a sentence, and so does the next day; no sheet shows the word's old fixed sentence
  {
    const id = "e:undersoegelse", every = BANK[id].tasks.map(t => t.id);
    await at(id, { step: 7, rs: 7, ig: 1, sx: every });
    const first = await dt();
    await answer(await card(), false); await go();
    const r = await card(), rt = await dt();
    check("B-4b a wrong answer in Igen, with every sentence used, comes back with another sentence", r.retry && !!rt && rt !== first && r.kind !== "recall", { first, r, rt });
    const after = await item(id);
    await lb(seedOnly({ [id]: { ...after, due: T1 } }, T1), { today: T1 }).then(goTap);
    if ((await card()).kind === "meet") { await markCard(); await tap("#ordNext"); await nextCard(); }
    check("B-4b the next day it is a sentence again, not writing from the English", !!(await dt()) && (await card()).kind !== "recall", { card: await card(), t: await dt() });
    const ex = await ev(`window.ORD.own.find(w => w.id === ${J(id)}).ex?.da || null`);
    await at(id, { step: 7 });
    await answer(await card(), false);
    const sheet = await txt("#ordSheet");
    check("B-4b the writing card's sheet shows the partner word, not the old fixed sentence", sheet.includes(BANK[id].partner) && (!ex || !sheet.includes(ex)), { ex, sheet: sheet.slice(0, 200) });
  }

  // B-5 (AC-4) Lægernes ___ takes only «undersøgelser» and gives the plural reason
  {
    const id = "e:undersoegelse", want = BANK[id].tasks.find(t => (t.da || "").startsWith("Lægernes ___"));
    const others = BANK[id].tasks.filter(t => t.step === "form" && t.id !== want.id).map(t => t.id);
    await at(id, { step: 2, sx: others });
    const shownT = await dt(), cs = await choices();
    await tapChoice(want.a);
    await waitSheet();
    check("B-5 the Lægernes card: only «undersøgelser» is right, with the plural reason", shownT === want.id && want.a === "undersøgelser" && (await attr("#ordSheet", "data-result")) === "right" && (await txt("#ordSheet")).includes(want.why.da), { shownT, cs: cs.map(x => x.t), why: want.why.da });
  }

  // B-6 the typed card: the word's typo rule, but another form is wrong; a gap inside a word takes the whole word too
  {
    const id = "e:undersoegelse", t = BANK[id].tasks.find(q => q.step === "brug" && q.type === "type");
    const run = async text => { await at(id, { step: 5 }); await typeIn(text); await key("Enter"); await waitSheet(); return attr("#ordSheet", "data-result"); };
    check("B-6 the right form is right", (await run(t.a)) === "right", t.a);
    const form = BANK[id].words.find(w => w !== t.a && Math.abs(w.length - t.a.length) <= 2);
    check("B-6 another form of the word is wrong, one letter off or not", (await run(form)) === "wrong" && !!(await txt("#ordSheet .ord-formnote")), form);
    check("B-6 a typing slip is almost right", (await run(t.a.slice(0, 2) + t.a[3] + t.a[2] + t.a.slice(4))) === "almost", t.a);
    const s = await bankOf("e:stadigvaek");
    const g = s && s.tasks.find(q => q.type === "type" && /\p{L}___/u.test(q.da || ""));
    if (g) {
      const stem = g.da.match(/(\p{L}*)___/u)[1];
      for (const [label, text] of [["the missing part", g.a], ["the whole word", stem + g.a]]) {
        await at("e:stadigvaek", { step: g.step === "igen" ? 6 : 5, sx: s.tasks.filter(q => q.type === "type" && q.id !== g.id).map(q => q.id) });
        const shownT = await dt();
        const tight = await exists("#ordCard .ord-gap.tight");
        await typeIn(text); await key("Enter"); await waitSheet();
        check(`B-6 a gap inside a word: ${label} is right and the gap has no space before it`, shownT === g.id && tight && (await attr("#ordSheet", "data-result")) === "right", { shownT, want: g.id, text });
      }
    } else console.log("skip B-6: this build has no gap inside a word");
  }

  // B-7 no recording: no listening task is offered, and nothing asks for a sentence that cannot be heard
  {
    for (const id of B_IDS) {
      const c = await lb({ ...seedOnly({ [id]: mk({ box: 2, due: T, step: 1 }) }), "test.nofile": "all" }).then(goTap).then(card);
      const t = await dt(), task = t && taskOf(id, t);
      check(`B-7 ${id}: without recordings step 1 gives a task that needs no sound`, !!c && (!task || (task.type !== "hear" && task.type !== "mean")) && !(await exists("#ordCard [data-voice]:not([hidden])")), { kind: c?.kind, t });
    }
  }

  // B-8 (AC-7) a bank file that does not come: the round runs with today's cards
  {
    const id = "e:henvise", errs = consoleErrors.length;
    const c = await at(id, { step: 1 }, { breakBanks: true });
    check("B-8 a blocked bank file: today's card, no phrase card", c?.word === id && ["hear", "recall", "pic"].includes(c.kind) && !(await dt()), c);
    consoleErrors.splice(errs, consoleErrors.length - errs, ...consoleErrors.slice(errs).filter(x => !/ERR_FILE_NOT_FOUND|bank\./.test(x)));
  }

  // B-9 a word without a bank has today's cards, and the phrases of a banked word are no card, not counted and not lost
  {
    const free = OWN_IDS.find(id => !data.banks[id]);
    if (free) check("B-9 an own word without a bank gets today's card", ["hear", "pic", "recall"].includes((await at(free, { step: 0 }))?.kind), free);
    else console.log("skip B-9: every own word of this build has a bank");
    const ph = "e:henvise_1", old = mk({ box: 3, due: T, step: 3 });
    const c = await lb(seedOnly({ [ph]: old })).then(goTap).then(card);
    check("B-9 a due phrase of a banked word is not asked, and its progress stays", !(c && c.word === ph) && deq(sub((await item(ph)), ["box", "due", "step"]), { box: 3, due: T, step: 3 }), { c, it: await item(ph) });
    await lb(seedOnly({ [ph]: old }));
    const ring = await txt("#ordRing .k-ringtxt span");
    check("B-9 the ring counts no phrase of a banked word", ring?.endsWith("/ " + (data.all - bk.length)), { ring, all: data.all, bk: bk.length });
    await ev(`document.querySelector("#ordList").open = true`);
    check("B-9 the word list has no such phrase", !(await exists(`#ordList tr[data-word="${ph}"]`)) && await exists(`#ordList tr[data-word="e:henvise"]`));
  }

  // C (PD3-83) Sig: translate a sentence
  {
    const all = B_IDS.flatMap(id => BANK[id].tasks.filter(t => t.type === "tr").map(t => ({ id, t })));
    const marks = await ev(`(${J(all.map(x => ({ ok: x.t.ok, words: BANK[x.id].words })))}).flatMap(q => q.ok.flatMap(p => { const ex = s => { const m = /\\(([^()]*)\\)/.exec(s); return m ? m[1].split("|").flatMap(x => ex(s.slice(0, m.index) + x + s.slice(m.index + m[0].length))) : [s]; }; return ex(p); }).map(a => [a, window.__ordTranslate(a, q.ok, q.words).kind]))`);
    check("C-1 every accepted answer of every sentence of the five words is right", all.length >= 10 && marks.length >= all.length && marks.every(m => m[1] === "right"), { sentences: all.length, bad: marks.filter(m => m[1] !== "right").slice(0, 3) });
    const id = "e:henvise", ok = ["I går henviste kommunen mig til (en sprogskole|et sprogcenter)"], words = BANK[id].words;
    const kind = async s => (await ev(`window.__ordTranslate(${J(s)}, ${J(ok)}, ${J(words)})`));
    const cases = [["i gaar henviste kommunen mig til en sprogskole.", "right"], ["I går henviste komunen mig til en sprogskole", "spelling"], ["I går henviste komunen mig til en sprogskol", "spelling"],
      ["I går henviste komune mig til en sprogskol", "wrong"], ["I går henvise kommunen mig til en sprogskole", "wrong"], ["I går henviste kommunen mig til et sprogskole", "wrong"],
      ["I går henviste kommunen mig på en sprogskole", "wrong"], ["I går kommunen henviste mig til en sprogskole", "order"]];
    const got = []; for (const [s, want] of cases) got.push([s, want, (await kind(s)).kind]);
    check("C-2 1 or 2 wrong letters are spelling, 3 are wrong; word form, en/et, preposition wrong; word order", got.every(g => g[1] === g[2]), got.filter(g => g[1] !== g[2]));
    const off = (await kind("I går henviste kommunen mig på en sprogskole")).yours.filter(w => !w[1]).map(w => w[0]);
    check("C-2 the wrong word is marked", deq(off, ["på"]), off);

    const more = [["I gaar henviste komunen mig til en sprogskole", "spelling"], ["I gaar kommunen henviste mig til en sprogskole", "order"]];
    const got2 = []; for (const [s, want] of more) got2.push([s, want, (await kind(s)).kind]);
    check("C-2b ae/oe/aa never count, also next to a slip or a wrong order", got2.every(g => g[1] === g[2]), got2);
    const task = () => dt().then(t => taskOf(id, t));
    const start = async () => { const c = await at(id, { step: 7, box: 3, run: 2, rs: 6 }); return c; };
    let c = await start();
    let t = await task();
    check("C-3 step 7 is a sentence to translate: English, the word to use, a text box", c.kind === "btr" && t.step === "sig" && (await txt("#ordCard .ord-ex")).includes(t.en) && await exists("#ordCard textarea#ordType") && !(await txt("#ordCard")).includes(t.da), { c, da: t.da });
    await typeIn(sayOf(t)); await key("Enter"); await waitSheet();
    const right = await item(id);
    check("C-3 Enter sends it; right: box and step as always, and it counts as typed", (await attr("#ordSheet", "data-result")) === "right" && right.box === 4 && right.rs === 7 && right.run === 3 && right.sx.at(-1) === t.id && !right.ig, right);
    await start(); t = await task();
    const long = sayOf(t).split(" ").sort((a, b) => b.length - a.length)[0];
    await typeIn(sayOf(t).replace(long, long.slice(0, -2) + long.at(-1) + long.at(-2))); await key("Enter"); await waitSheet();
    const near = await item(id);
    check("C-3 a spelling slip counts as right and says to check the spelling", (await txt("#ordSheetH")).includes("Næsten, tjek stavningen") && near.box === 4 && near.rs === 7 && !(await exists("#ordSheet .ord-almost")), { near, h: await txt("#ordSheetH") });
    await start(); t = await task();
    await typeIn("noget helt andet"); await key("Enter"); await waitSheet();
    const wrong = await item(id);
    check("C-4 wrong: today's rules, the right answer, the reason and the button", wrong.box === 0 && wrong.step === 7 && (await exists("#ordMine")) && (await txt("#ordSheet")).includes(t.why.da) && (await exists("#ordSheet .ord-comes")), { wrong, sheet: (await txt("#ordSheet")).slice(0, 200) });
    await tap("#ordMine", 300);
    const mine = await item(id);
    check("C-4 «Mit svar er også rigtigt» gives the same box, step and due date as a right answer", deq(sub(mine, ["box", "step", "due", "run", "rs", "fejl", "w", "n", "sx", "sxr", "ig"]), sub(right, ["box", "step", "due", "run", "rs", "fejl", "w", "n", "sx", "sxr", "ig"])) && (await attr("#ordSheet", "data-result")) === "right" && !(await exists("#ordMine")) && !(await exists("#ordSheet .ord-comes")), { mine, right });
    await go();
    check("C-4 the retry is gone: the round ends", await vis("#ordEnd"), await card());
    await start(); t = await task();
    const w = sayOf(t).replace(/[.]$/, "").split(" ");
    await typeIn([w[1], w[0], ...w.slice(2)].join(" ")); await key("Enter"); await waitSheet();
    check("C-5 right words in the wrong order: its own line, wrong, and no button", (await txt("#ordSheetH")).includes("Rigtige ord, forkert rækkefølge") && !(await exists("#ordMine")) && (await item(id)).box === 0, await txt("#ordSheetH"));
  }

  // C-8 Claude is asked when the list says no (PD3Lektier replaced: the page is a file here, so the real one is off)
  {
    const id = "e:henvise", fake = reply => ev(`window.__asked = []; window.PD3Lektier = { enabled: () => true, code: () => "AAAABBBBCCCCDDDD", call: async (op, a) => { window.__asked.push({ op, ...a }); return ${J(reply)}; } }; 1`);
    const send1 = async (reply, text) => { await at(id, { step: 7, box: 3, run: 2, rs: 6 }); await fake(reply); await typeIn(text); await key("Enter"); await waitSheet(); };
    await send1({ ok: true, data: { correct: true, corrected: "noget helt andet", why: { da: "", en: "" } } }, "noget helt andet");
    const asked = await ev(`window.__asked`);
    check("C-8 a sentence the list refuses goes to sig.check and counts as right when Claude says so", asked.length === 1 && asked[0].op === "sig.check" && asked[0].answer === "noget helt andet" && asked[0].ok.length > 0 && (await attr("#ordSheet", "data-result")) === "right" && (await item(id)).box === 4, { asked, item: await item(id) });
    await send1({ ok: true, data: { correct: false, corrected: "noget helt nyt", why: { da: "Skriv nyt.", en: "Write new." } } }, "noget helt andet");
    const marked = await ev(`[...document.querySelectorAll("#ordSheet .ord-off, #ordSheet .ord-missing")].map(e => e.textContent)`);
    check("C-8 wrong by Claude: its correction, only the changed words marked, its reason, and the button stays", deq(marked, ["andet", "nyt"]) && (await txt("#ordSheet")).includes("Skriv nyt.") && await exists("#ordMine") && (await item(id)).box === 0, { marked, sheet: (await txt("#ordSheet")).slice(0, 200) });
    await send1({ ok: false, error: "down" }, "noget helt andet");
    check("C-8 no answer from Claude: the list's verdict stands", (await attr("#ordSheet", "data-result")) === "wrong" && (await item(id)).box === 0, await txt("#ordSheet"));
  }

  // C-6 the English page names the word to use
  {
    const c = await at("e:henvise", { step: 7 }, { lang: "en" });
    check("C-6 the English card says which word to use", c.kind === "btr" && (await txt("#ordCard .ord-truse")).includes(data.own.find(w => w.id === "e:henvise").da), await txt("#ordCard .ord-truse"));
  }

  // C-7 (AC-8) with the keyboard up (half the height) the English, the box and Tjek are all visible
  for (const id of B_IDS) {
    await at(id, { step: 7 }, { width: 375, height: 812 });
    await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 406, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    const m = await ev(`(() => { const b = s => document.querySelector(s).getBoundingClientRect(); return { h: innerHeight, bar: b("#ordTop").bottom, en: b("#ordCard .ord-sent .ord-ex").top, field: b("#ordType").bottom, chk: b("#ordCheck").bottom }; })()`);
    check(`C-7 ${id}: English, box and Tjek visible with the keyboard up`, m.h === 406 && m.en >= m.bar - 1 && m.chk <= m.h + 1 && m.field <= m.h, m);
  }

  // D (PD3-88): all steps in one sitting, the step bar and «Hvad kan du?»
  const bar = () => ev(`(() => { const li = [...document.querySelectorAll("#ordCard .ord-steps li")]; return li.length ? { n: li.length, cur: li.findIndex(l => l.getAttribute("aria-current") === "step"), done: li.filter(l => l.classList.contains("is-done")).length } : null; })()`);
  const count = () => ev(`(document.querySelector("#ordProg .k-count")?.textContent || "").split("/")[1]?.trim()`);
  const holes = () => ev(`[...document.querySelectorAll("#ordCard .ord-holes")].map(h => h.querySelectorAll("i.is-ok").length + "/" + h.querySelectorAll("i.is-bad").length)`);
  // plays the round to its end; miss(c) says whether to answer this card wrong
  async function play(miss = () => false) {
    const seen = [];
    for (let i = 0; i < 80 && !(await vis("#ordEnd")); i++) {
      const c = await card(); if (!c) break;
      const right = !miss(c);
      seen.push({ word: c.word, kind: c.kind, step: Number(c.step), retry: !!c.retry, right, bar: await bar(), of: await count() });
      await answer(c, right);
      if (c.kind !== "meet") { seen.at(-1).sheetOf = await count(); await go(); }
    }
    return seen;
  }
  {
    await lb(seedP({}));
    await goTap();
    const seen = await play(), words = [...new Set(seen.map(s => s.word).filter(w => B_IDS.includes(w)))], banked = new Set(seen.map(s => s.word).filter(w => data.banks[w]));
    const bars = w => seen.filter(s => s.word === w).map(s => s.bar?.cur).join("");
    check("D-1 a new word goes Mød, Kend, Form, Makker, Brug, Sig in one round", words.length > 0 && words.every(w => bars(w) === "012345"), words.map(w => [w, bars(w)]));
    check("D-1 other words come between the steps", banked.size > 1 && seen.some((s, i) => i && s.word !== seen[i - 1].word && s.kind !== "meet"), seen.map(s => s.word).join(" "));
    check("D-1 the strip's total never grows (it shrinks by one when a word has no task for a step)", seen.every((s, i) => (!i || +s.of <= +(seen[i - 1].sheetOf || seen[i - 1].of)) && (!s.sheetOf || +s.sheetOf <= +s.of)), seen.map(s => s.of + "/" + s.sheetOf).join(" "));
    const after = [];
    for (const w of words) after.push(await item(w));
    check("D-1 one box and one review for the sitting; step 7, typed", after.every(it => it.box === 1 && it.n === 1 && it.run === 1 && it.step === 7 && it.rs === 7), after);
    check("D-1 every skill got an answer", after.every(it => ["b", "l", "f", "m"].every(k => /^1+$/.test(it.kn?.[k] || ""))), after.map(it => it.kn));
  }
  {
    const id = "e:henvise";
    await lb(seedOnly({ [id]: mk({ box: 2, due: T, step: 3 }) })); await goTap();
    const seen = (await play()).filter(s => s.word === id && s.kind !== "meet");
    check("D-2 a word saved at Makker gets Makker, Brug, Sig and no more", seen.map(s => s.bar.cur).join("") === "345", seen.map(s => [s.step, s.bar?.cur]));
  }
  {
    const id = "e:henvise";
    await lb(seedOnly({ [id]: mk({ box: 3, due: T, step: 2 }) })); await goTap();
    let n = 0;
    const seen = (await play(c => c.word === id && Number(c.step) === 2 && n++ === 0)).filter(s => s.word === id && s.kind !== "meet"), it = await item(id);
    check("D-3 a wrong Form comes back as Form, then the sitting goes on", seen.map(s => s.bar.cur).join("") === "22345" && seen[1].retry, seen.map(s => [s.step, s.retry]));
    check("D-3 box 0 and due tomorrow, the steps still done", it.box === 0 && it.due === T1 && it.step === 7 && it.rs === 7 && it.w === 1, it);
    await lb(seedOnly({ [id]: mk({ box: 3, due: T, step: 2 }) })); await goTap();
    const lost = (await play(c => c.word === id)).filter(s => s.word === id && s.kind !== "meet"), stuck = await item(id);
    check("D-3 wrong every time: three tries, then the word stays at that step", lost.length === 3 && lost.every(s => s.bar.cur === 2) && stuck.step === 2 && stuck.box === 0, { n: lost.length, stuck });
    await lb(seedOnly({ [id]: { ...stuck, due: T1 } }, T1), { today: T1 }).then(goTap);
    if ((await card()).kind === "meet") { await markCard(); await tap("#ordNext"); await nextCard(); }
    check("D-3 the next day it starts at the step it waits at", (await bar())?.cur === 2, { bar: await bar(), c: await card() });
  }
  {
    // five words at Form: 20 questions, and Sig of the first ones comes before the Match par
    await lb(seedOnly(Object.fromEntries(B_IDS.map(id => [id, mk({ box: 2, step: 2, due: T })]))));
    await goTap();
    const seen = [];
    let missed = null, after = 0;
    for (let i = 0; i < 80 && !(await vis("#ordEnd")); i++) {
      const c = await card(); if (!c) break;
      seen.push({ word: c.word, cur: (await bar())?.cur });
      if (c.kind === "match" && !missed) {
        // a banked word whose Sig card is already behind it
        const ws = (await tiles("da")).map(x => x.w), done = ws.find(w => seen.some(s => s.word === w && s.cur === 5));
        if (done) {
          missed = done; after = seen.length;
          await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${done}"]`, 60); await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${ws.find(w => w !== done)}"]`, 400);
        }
      }
      await answer(c, true);
      if (c.kind !== "meet") await go();
    }
    const later = seen.slice(after).filter(s => s.word === missed);
    check("D-5 a missed Match par pair of a finished word brings exactly one more card, not the ladder again", !!missed && later.length === 1, { missed, later, all: seen.map(s => s.word + ":" + (s.cur ?? "m")).join(" ") });
  }
  {
    const id = "e:henvise";
    let c = await at(id, { step: 3 });
    check("D-4 the step bar: seven steps, three done, Makker current", deq(await bar(), { n: 7, cur: 3, done: 3 }), await bar());
    await answer(c, false);
    const kept = await item(id);
    await lb(seedOnly({ [id]: { ...kept, due: T1 } }, T1), { today: T1 }).then(goTap);
    if ((await card()).kind === "meet") { await markCard(); await tap("#ordNext"); await nextCard(); }
    check("D-4 the panel: four skills, the wrong Makker answer still there after a reload", deq(await holes(), ["0/0", "0/0", "0/0", "0/1"]), await holes());
    c = await at(id, { step: 7, rs: 7, ig: 1 });
    check("D-4 a word that has been through Sig shows Igen", (await bar()).cur === 6, await bar());
    await lb(seedOnly({ [id]: mk({ box: 0, due: T, step: 7, rs: 7, ig: 1 }) })); await goTap();
    check("D-4 the Mød card of a word that comes back keeps its ticks", (await card()).kind === "meet" && deq(await bar(), { n: 7, cur: 0, done: 5 }), { c: await card(), bar: await bar() });
    await at("laenge", { step: 3 });
    check("D-4 a word without a bank has no bar and no panel", !(await bar()) && !(await exists("#ordCard .ord-skills")));
  }

  // B-10 (AC-9) the new cards at 375 and 1280, light and dark
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    const tag = `${width} ${dark ? "dark" : "light"}`, bad = [];
    const look = async name => {
      const r = await ev(`(() => ({ side: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll("#ordCard button, #ordSheet:not([hidden]) button, #ordSheet:not([hidden]) a")].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()).filter(b => b.height < 43.5 || b.width < 43.5).length }))()`);
      if (r.side || r.small) bad.push({ name, ...r });
      await shot(`${width}-${dark ? "dark" : "light"}-b-${name}`);
    };
    await lb(seedOnly({ "e:undersoegelse": mk({ box: 0, due: T, step: 0 }) }), { width, dark });
    await goTap(); await look("meet");
    for (const [name, step, sx] of [["sit", 0, []], ["hear", 1, []], ["form", 2, []], ["mean", 4, []], ["type", 5, []], ["tr", 7, []]]) {
      const c = await at("e:undersoegelse", { step, sx }, { width, dark });
      await look(name);
      await answer(c, false); await look(name + "-sheet");
    }
    check(`B-10 ${tag}: the new cards and sheets have no sideways scroll and no target under 44 px`, !bad.length, bad);
  }
  // B-11 a round is at most about 20 questions, however many banked words are due
  {
    const count = async () => +(await txt("#ordProg .k-count")).split("/")[1];
    const banked = OWN_IDS.filter(id => data.banks[id]).slice(0, 20);
    for (const [name, step, box, words] of [["20 due at step 0, box 1", 0, 1, 3], ["20 due at step 7, box 3", 7, 3, 20]]) {
      const items = Object.fromEntries(banked.map(id => [id, mk({ box, step, due: T })]));
      await lb(seedOnly(items));
      const pl = await ev(`window.__ordPlan(JSON.parse(localStorage.getItem("pd3-ord:progress:v1")), ${J(T)}, null, { choice: "egne" })`);
      check(`B-11 ${name}: ${words} words in the round, no new ones`, pl.reviews.length === words && !pl.fresh.length, [pl.reviews.length, pl.fresh.length]);
      await goTap();
      const n = await count();
      check(`B-11 ${name}: the strip counts at most 24 questions (Match par on top of 20)`, n >= words && n <= 24, n);
    }
    await lb({});
    const p0 = await ev(`window.__ordPlan({ v: 1, items: {} }, ${J(T)}, null, { choice: "egne" })`), m0 = await ev(`window.__ordPlanMore({ v: 1, items: {} }, ${J(T)}, { choice: "egne" })`);
    check("B-11 only new banked words: 3 in the round, in Øv mere too, about 5 minutes", p0.fresh.length === 3 && m0.fresh.length === 3 && p0.minutes >= 4 && p0.minutes <= 6, [p0.fresh.length, m0.fresh.length, p0.minutes]);
  }
  check("B no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  if (process.env.ONLY === "B") { console.log(failures ? `\n${failures} check(s) FAILED (ONLY=B). Screenshots in ${out}` : `\nall B checks passed (ONLY=B). Screenshots in ${out}`); process.exit(failures ? 1 : 0); }
}

// ══ Topic files (P): without the load-everything hook the page fetches only what a round needs. ONLY=P runs just this. ═══
{
  const state = () => ev(`({ all: Object.keys(window.ORD.packs).length, scripts: [...document.scripts].filter(s => /ord\\/pack\\./.test(s.getAttribute("src") || "")).length })`);
  await load({}, { lazy: true, src: ["f", "p", "o", "r"], audio: true });
  await sleep(600);
  const a = await state();
  check("P-1 the start screen asks only for the topic files of the next rounds", a.all > 30 && a.scripts >= 1 && a.scripts <= 6, a);
  await tap("#ordStart #ordGo", 600);
  const c = await card();
  check("P-2 a round starts and its first card shows its sentence", !!c && !!(await ev(`(() => { const w = [...window.ORD.words, ...window.ORD.phrases, ...window.ORD.oral, ...window.ORD.reading].find(x => x.id === ${J(c && c.word || "")}); return w && w.ex && window.ORD.audio[w.da]; })()`)), c);
  await send("Network.enable"); await send("Network.setBlockedURLs", { urls: ["*ord/pack.*"] });
  await load({}, { lazy: true, src: ["f", "p", "o", "r"] });
  await sleep(600);
  await tap("#ordStart #ordGo", 600);
  check("P-3 when a topic file cannot be loaded, no card opens and the start screen says so", !(await card()) && /kunne ikke hentes/.test(await txt("#ordGoLine") || ""), await txt("#ordGoLine"));
  await send("Network.setBlockedURLs", { urls: [] });
  await tap("#ordStart #ordGo", 900);
  check("P-4 the next tap tries again and the round starts", !!(await card()), await txt("#ordGoLine"));
  if (process.env.ONLY === "P") { console.log(failures ? `\n${failures} check(s) FAILED (ONLY=P).` : "\nall P checks passed (ONLY=P)."); process.exit(failures ? 1 : 0); }
}

// ══ PD3-18: Forklar mere (X-1 … X-9) ═══════════════════════════════════════════════════════════════════════════════
// A small hand-made ORD_MORE with real ids is injected by load(…, { ordMore }); `xm` marks the items; the real more file is loaded in one check
// (X-4) when the built data names one. ONLY=X runs only the bootstrap and this block.
const ONLY_X = process.env.ONLY === "X";
const httpPort = Number(port) - 1000;
const hangServer = http.createServer(() => { /* never answers: a more file that does not arrive */ });
await new Promise(r => hangServer.listen(httpPort, "127.0.0.1", r));
const HANG = `http://127.0.0.1:${httpPort}/hang.js`;
const mp3s = existsSync(path.join(siteRoot, "audio", "ord")) ? readdirSync(path.join(siteRoot, "audio", "ord")).filter(f => f.endsWith(".mp3")) : [];
const AUDIO_FILE = mp3s.length ? "audio/ord/" + mp3s[0] : "audio/ord/none.mp3";
const hlOf = (da, span) => { const a = da.indexOf(span); return a < 0 ? null : [a, a + span.length]; };
const xr = (da, en, src, ref, span) => ({ da, en, src, ref, hl: span ? hlOf(da, span) : null });
const DDO = q => "https://ordnet.dk/ddo/ordbog?query=" + encodeURIComponent(q);
const HJ = [xr("Mange unge vil gerne hjælpe andre, når de har tid.", "Many young people want to help others when they have time.", "exam", "2023v L2A", "hjælpe andre"),
  xr("Jeg synes, det er dejligt at hjælpe andre.", "I think it is lovely to help others.", "answer", "2018s-A-1A", "hjælpe andre"),
  xr("Min nabo hjælper andre med indkøb.", "My neighbour helps others with shopping.", "ai", "", "hjælper andre")];
const MORE = {
  v: 1,
  items: {
    "o:hjaelpe_andre": { senses: [{ da: "at give nogen en hånd, så de kan klare noget", en: "to give someone a hand so they can manage something" }, { da: "at gøre noget godt for folk, der har brug for det", en: "to do something good for people who need it" }],
      ddo: DDO("hjælpe"), ex: HJ, gram: { pos: "verbum", gender: "", forms: ["hjælper", "hjalp", "hjulpet"], cons: ["hjælpe nogen med noget"], brug: ["Man kan hjælpe andre."] },
      tips: [{ da: "Husk: hjælpe + nogen, ikke hjælpe til nogen.", en: "Remember: hjælpe + someone.", ai: true }] },
    "laenge": { senses: [{ da: "i lang tid", en: "for a long time" }], ddo: DDO("længe"),
      ex: [xr("Vi har ikke set hinanden længe.", "We have not seen each other for a long time.", "exam", "2019v L2B", "længe"), xr("Hun har boet her længe.", "She has lived here for a long time.", "ai", "", "længe")],
      gram: { pos: "adverbium", gender: "", forms: [], cons: [], brug: [] }, tips: [] },
    "hyggelig": { senses: [{ da: "rar og afslappet at være sammen om", en: "pleasant and relaxed to share" }], ddo: DDO("hyggelig"),
      ex: [xr("Det var en hyggelig aften.", "It was a cosy evening.", "ai", "", "hyggelig"), xr("Vi har det hyggeligt sammen.", "We have a nice time together.", "ai", "", "hyggeligt")], gram: { pos: "adjektiv", gender: "", forms: [], cons: [], brug: [] }, tips: [] },
    "p:hvordan_gaar_det": { senses: [{ da: "en høflig måde at spørge, hvordan en anden har det", en: "a polite way to ask how someone is" }], ddo: null,
      ex: [xr("Hej Anna, hvordan går det med dig?", "Hi Anna, how are you doing?", "ai", "", null), xr("Hvordan går det på arbejdet?", "How is it going at work?", "ai", "", null)],
      gram: { pos: "fast udtryk", gender: "", forms: [], cons: ["Spørgeord, verbum, subjekt"], brug: [] }, tips: [] },
    "r:ellers": { gram: { pos: "adverbium", gender: "", forms: ["ellers"], cons: [], brug: [] } },
    "r:fordi": { senses: [{ da: "bruges, når man giver en grund", en: "used when you give a reason" }], ddo: DDO("fordi"),
      ex: [xr("Jeg bliver hjemme, fordi jeg er syg.", "I am staying at home because I am ill.", "exam", "2021v L2A", "fordi"), xr("Han kom for sent, fordi bussen holdt stille.", "He was late because the bus stood still.", "ai", "", "fordi")],
      gram: { pos: "konjunktion", gender: "", forms: [], cons: ["fordi + ledsætning"], brug: ["Efter fordi står ikke før verbet."] }, tips: [{ da: "fordi ≠ for at", en: "fordi is not for at", ai: true }] },
    "gentage": { senses: [{ da: "at sige eller gøre noget en gang til", en: "to say or do something again" }, { da: "at læse eller øve noget igen for at huske det", en: "to go over something again to remember it" }, { da: "at fortælle det samme en gang til", en: "to tell the same thing once more" }], ddo: DDO("gentage"),
      ex: [xr("Kan du gentage spørgsmålet?", "Can you repeat the question?", "ai", "", "gentage"), xr("Vi skal gentage ordene i morgen.", "We will go over the words tomorrow.", "ai", "", "gentage")],
      gram: { pos: "verbum", gender: "", forms: ["gentager", "gentog", "gentaget"], cons: [], brug: [] }, tips: [] },
  },
  audio: { [HJ[0].da]: AUDIO_FILE }, slow: {},
};
{
  const e0 = consoleErrors.length;
  const has = id => allItems().some(w => w.id === id);
  const FOUR = ["laenge", "p:hvordan_gaar_det", "o:hjaelpe_andre", "r:ellers"];
  // the tallest reading card: the longest ex.da among reading items with a Brug chip, that have an English sentence (patched in while the data has none)
  const withEn = ORD.reading.filter(w => w.chunk && w.ex && w.ex.en), pool = withEn.length ? withEn : ORD.reading.filter(w => w.chunk);
  const tall = [...pool].sort((a, b) => b.ex.da.length - a.ex.da.length)[0];
  const PATCH = tall && !withEn.length ? { [tall.id]: { ex: { en: Array(Math.ceil(tall.ex.da.length / 5)).fill("word").join(" ") + "." } } } : null;
  if (tall) MORE.items[tall.id] = { senses: [{ da: "en kort forklaring på dansk", en: "a short explanation" }], ddo: null, ex: [xr("Her er en kort sætning.", "Here is a short sentence.", "ai", "", null)], gram: { pos: "konjunktion", gender: "", forms: [], cons: [], brug: [] }, tips: [] };
  const XM = ["laenge", "hyggelig", "p:hvordan_gaar_det", "o:hjaelpe_andre", "r:ellers", "r:fordi", "gentage", ...(tall ? [tall.id] : [])].filter(has);
  check("X-0 the ids of the fixture exist in the data, and a tall reading card with a Brug chip was found", FOUR.every(has) && has("r:fordi") && !!tall, [FOUR.filter(x => !has(x)), tall && tall.id]);
  // an item with no explanation at all (the built data may give xm to every Fraser item, so take it from the data, not by name)
  const NOXM = allItems().find(w => !w.xm && !XM.includes(w.id) && w.src !== "r") || allItems().find(w => !w.xm && !XM.includes(w.id));
  const xLoad = (seed = {}, o = {}) => load(seed, { src: null, xm: XM, ordMore: MORE, patch: PATCH, ...o });
  const rev = (ids, o = {}) => seedP(Object.fromEntries(ids.map(id => [id, mk({ box: 0, due: T, step: 0, ...o })])));
  const noScr = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);
  const lsSnap = () => ev(`JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)]))`);
  const secs = () => ev(`[...document.querySelectorAll("#ordCard .ord-x > section")].map(s => s.className)`);
  const openX = async () => { await tap("details.ord-explain summary", 150); return waitFor(`document.querySelector("#ordCard .ord-x section")`, 4000); };
  // a tap with the target in the middle of the screen: the sticky Videre bar must not cover it
  const tapC = async (sel, wait = 150) => { await ev(`(() => { const e = document.querySelector(${J(sel)}); if (e) e.scrollIntoView({ block: "center" }); return 1; })()`); await sleep(60); return tap(sel, wait); };
  const NET = x => /does-not-exist|Failed to load resource|ERR_FILE_NOT_FOUND|ERR_CONNECTION|ERR_ABORTED/.test(x);

  // ── X-1 .. X-3, X-5 on the four sources, 1280 light ───────────────────────────────────────────
  {
    await xLoad(rev([...FOUR, "r:fordi"]), {});
    await goTap();
    const seen = {};
    for (let i = 0; i < 6; i++) {
      const c = await card();
      if (!c || c.kind !== "meet") break;
      const w = wd(c.word), id = c.word;
      seen[id] = true;
      const pos = await ev(`(() => { const all = [...document.querySelectorAll("#ordCard .ord-body *")]; const sel = [".ord-word", ".ord-wordrow", ".ord-forms", ".ord-chunk", "p.ord-mean", ".ord-sent", "details.ord-explain"]; return sel.map(s => { const e = document.querySelector("#ordCard .ord-body " + s); return e ? all.indexOf(e) : -1; }); })()`);
      const present = pos.filter(x => x >= 0);
      if (FOUR.includes(id)) {
        check(`X-1 ${id}: p.ord-mean holds the English, after the word row, the forms line and the Brug chip, before the sentence box`,
          (await ev(`document.querySelector("p.ord-mean").firstChild.textContent`)) === w.en && pos[0] >= 0 && pos[1] >= 0 && pos[4] >= 0 && present.every((x, k) => k === 0 || x > present[k - 1]), pos);
        check(`X-1 ${id}: the AI tag on the English only for Fraser words and phrases`, (await exists("p.ord-mean .ai")) === (id === "laenge" || id.startsWith("p:")), await exists("p.ord-mean .ai"));
        check(`X-2 ${id}: Forklar mere is a closed details with the summary text; no Andre betydninger`, await ev(`(() => { const d = document.querySelector("details.ord-explain#ordExplainD"); return !!d && d.open === false && d.querySelector("summary").textContent.trim() === "Forklar mere"; })()`) && !await exists("details.ord-more:not(.ord-explain)"), await txt("details.ord-explain summary"));
        check(`X-10 (P-6) ${id}: the summary has a chevron`, await ev(`!!document.querySelector('details.ord-explain summary .k-i[data-i="chev"]')`), null);
        check(`X-2 ${id}: the summary is at least 48 px high`, (await rect("details.ord-explain summary")).h >= 48, await rect("details.ord-explain summary"));
      }
      if (id === "laenge") {
        // X-3 a tap on the summary plays and stores nothing
        const before = { sp: (await spokenAll()).length, au: await ev(`window.__audios.length`), aev: await ev(`(window.__aev || []).length`), ls: await lsSnap(), fx: (await fxAll()).length };
        const chev0 = await ev(`getComputedStyle(document.querySelector("details.ord-explain summary .k-i")).transform`);
        await tap("details.ord-explain summary", 150);
        await sleep(300);
        check("X-10 (P-6) the chevron turns when the section opens", await ev(`getComputedStyle(document.querySelector("details.ord-explain summary .k-i")).transform`) !== chev0, chev0);
        await waitFor(`document.querySelector("#ordCard .ord-x section")`, 4000);
        const fx = (await fxAll()).length;
        check("X-3 opening Forklar mere plays nothing: no utterance, no <audio> played or created", (await spokenAll()).length === before.sp && await ev(`window.__audios.length`) === before.au && await ev(`(window.__aev || []).length`) === before.aev, [before, (await spokenAll()).length]);
        check("X-3 and saves nothing: the localStorage keys and values are unchanged", await lsSnap() === before.ls, null);
        check("X-4 with a valid window.ORD_MORE the page loads no file: state ok, no request for ord/more.", await ev(`window.__ordMoreState()`) === "ok" && !requests.some(u => u.includes("ord/more.")), await ev(`window.__ordMoreState()`));
        void fx;
        check("X-5 laenge: Betydning (1 li, AI tags, DDO link), Flere eksempler (2 rows), Grammatik (word class)", JSON.stringify(await secs()) === JSON.stringify(["ord-x-mean", "ord-x-ex", "ord-x-gram"]) && await count("#ordCard .ord-x-mean li") === 1 && await count("#ordCard .ord-x-row") === 2, await secs());
      }
      if (id === "p:hvordan_gaar_det") {
        await openX();
        check("X-5 a null ddo has no link; the phrase's two AI examples have the AI tag on the Danish and no source line", !await exists("a.ord-x-ddo") && await count("#ordCard .ord-x-row p.ord-ex .ai") === 2 && await count("#ordCard .ord-x-src") === 0, await secs());
      }
      if (id === "o:hjaelpe_andre") {
        await openX();
        check("X-5 o:hjaelpe_andre: sections in order Betydning, Flere eksempler, Grammatik", JSON.stringify(await secs()) === JSON.stringify(["ord-x-mean", "ord-x-ex", "ord-x-gram"]), await secs());
        check("X-5 two senses, each Danish line with the AI tag and a small English line", await count("#ordCard .ord-x-mean ol li") === 2 && await ev(`[...document.querySelectorAll("#ordCard .ord-x-mean li")].every(li => li.querySelector('span[lang="da"] .ai') && li.querySelector('span.en[lang="en"]'))`), await txt("#ordCard .ord-x-mean"));
        check("X-5 the DDO link: href, target _blank, rel noopener, label then an arrow", await ev(`(() => { const a = document.querySelector("a.ord-x-ddo"); return !!a && a.getAttribute("href") === ${J(MORE.items["o:hjaelpe_andre"].ddo)} && a.target === "_blank" && a.rel === "noopener" && a.textContent.trim() === "Se ordet i Den Danske Ordbog ↗"; })()`), await txt("a.ord-x-ddo"));
        check("X-5 three example rows with the word marked; the English has an AI tag; sources: exam with its ref, model answer, none for AI (the AI tag sits on its Danish)",
          await count("#ordCard .ord-x-row") === 3 && await count("#ordCard .ord-x-row mark.hl") === 3
          && await ev(`[...document.querySelectorAll("#ordCard .ord-x-row")].every(r => r.querySelector(".ord-ex-en .ai"))`)
          && await ev(`(() => { const s = [...document.querySelectorAll("#ordCard .ord-x-row")].map(r => r.querySelector(".ord-x-src")); return !!s[0] && s[0].firstChild.textContent === "Fra en prøve" && s[0].querySelector(".ord-x-ref").textContent === "2023v L2A" && !!s[1] && s[1].textContent === "Fra et modelsvar" && !s[1].querySelector(".ord-x-ref") && s[2] === null; })()`)
          && await count("#ordCard .ord-x-row p.ord-ex .ai") === 1, await txt("#ordCard .ord-x-ex"));
        check("X-5 Grammatik: Ordklasse, Bøjning, Forbindelse, Brug, Tips in this order, with the AI tag on the tip", await ev(`[...document.querySelectorAll("#ordCard .ord-x-gram dt")].map(d => d.textContent).join("|")`) === "Ordklasse|Bøjning|Forbindelse|Brug|Tips" && await exists("#ordCard .ord-x-gram dd .ai"), await txt("#ordCard .ord-x-gram"));
        check("X-5 every example has 🔊 and 🐢 with the ids ordX1Say … ordX3Slow, and nothing played or spoke by itself", await count("#ordCard .ord-x-row .ord-sentrow button") === 6 && await ev(`["ordX1Say", "ordX1Slow", "ordX2Say", "ordX2Slow", "ordX3Say", "ordX3Slow"].every(i => !!document.getElementById(i))`), null);
        // X-6 the voice buttons
        await tapC("#ordX1Say", 200);
        check("X-6 🔊 on an example plays ORD_MORE.audio[text] on the one shared <audio> at rate 1", await ev(`window.__audios.length`) === 1 && await ev(`window.__audios[0].src.endsWith(${J(AUDIO_FILE)}) && window.__audios[0].playbackRate === 1`) === true, await ev(`window.__audios.map(a => [a.src, a.playbackRate])`));
        await tapC("#ordX1Slow", 200);
        check("X-6 🐢 plays it at 0.7", await ev(`window.__audios[0].src.endsWith(${J(AUDIO_FILE)}) && window.__audios[0].playbackRate === 0.7`) === true, await ev(`window.__audios[0].playbackRate`));
        await ev(`window.__audios[0].pause(); 1`);
      }
      if (id === "r:ellers") {
        await openX();
        check("X-5 an entry with only gram shows only Grammatik (after the one line below)", JSON.stringify(await secs()) === JSON.stringify(["ord-x-gram"]), await secs());
        check("X-10 (P-3) a grammar-only panel starts with Betydning og eksempler kommer senere.; a panel with a meaning has no such line", await txt("#ordCard .ord-x > p.ord-x-later") === "Betydning og eksempler kommer senere." && await ev(`document.querySelector("#ordCard .ord-x").firstElementChild.classList.contains("ord-x-later")`), await txt("#ordCard .ord-x"));
      }
      if (i === 0) await shot("X-1280-light-laenge-open");
      await tap("#ordNext", 200);
    }
    check("X-1 all four sources came up as Mød ordet cards", FOUR.every(id => seen[id]), Object.keys(seen));
  }

  // ── X-2 the next card is closed again, and an item without xm has no Forklar mere ────────────────
  {
    await xLoad(rev(["laenge", "hyggelig", NOXM.id]), {});
    await goTap();
    check("X-2 the item without Forklar mere (from the data) is not in the xm list, and the data gives it no xm", !!NOXM && !XM.includes(NOXM.id) && !NOXM.xm, NOXM && NOXM.id);
    await openX();
    check("X-2 laenge: opened by a tap", await ev(`document.querySelector("details.ord-explain").open`) === true, null);
    await tap("#ordNext", 250);
    const c2 = await card();
    check("X-2 the next card (hyggelig) has Forklar mere closed", c2.word === "hyggelig" && await ev(`document.querySelector("details.ord-explain") && document.querySelector("details.ord-explain").open === false`) === true, c2);
    await tap("#ordNext", 250);
    const c3 = await card();
    check("X-2 an item without xm has no Forklar mere at all", c3.word === NOXM.id && !await exists("details.ord-explain") && !await exists("#ordExplainD"), c3);
  }

  // ── X-2 Videre stays inside the viewport at 375 with the section closed: the tallest reading card and o:hjaelpe_andre ──
  {
    await xLoad(rev([...(tall ? [tall.id] : []), "o:hjaelpe_andre"]), { width: 375 });
    await goTap();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const c = await card();
      if (!c || c.kind !== "meet") break;
      if ((tall && c.word === tall.id) || c.word === "o:hjaelpe_andre") {
        const r = await rect("#ordNext"), sy = await ev(`window.scrollY`), ih = await ev(`window.innerHeight`);
        seen.push(c.word);
        check(`X-2 375: ${c.word}${tall && c.word === tall.id ? " (tallest: ex.da " + tall.ex.da.length + " chars, English, Brug chip)" : ""}: Videre is inside the viewport at scrollY 0 with Forklar mere closed`, sy === 0 && !!r && r.b <= ih && r.t >= 0 && await vis("details.ord-explain"), [sy, r, ih]);
      }
      await tap("#ordNext", 250);
    }
    check("X-2 375: both cards were checked", seen.length === (tall ? 2 : 1), seen);
  }

  // ── X-4 the lazy more file ────────────────────────────────────────────────────────────────────
  {
    const realMore = await ev(`window.ORD && window.ORD.more || null`);
    if (realMore) {
      await load(rev(["laenge"]), { src: null, xm: ["laenge"] });
      const r0 = requests.length;
      await goTap();
      check("X-4 (real file) before the tap on Forklar mere no request for ord/more. is made, and the state is idle", !requests.slice(r0).some(u => u.includes("ord/more.")) && await ev(`window.__ordMoreState()`) === "idle", await ev(`window.__ordMoreState()`));
      await tap("details.ord-explain summary", 100);
      check("X-4 (real file) the first tap shows the loading line or the content, then the state is ok and the real entry for laenge is shown", await waitFor(`window.__ordMoreState() === "ok"`, 8000) && await waitFor(`document.querySelector("#ordCard .ord-x section")`, 3000) && requests.some(u => u.includes("ord/more.")) && await count("#ordCard .ord-x-mean li") >= 1 && await count("#ordCard .ord-x-row") >= 2, [await ev(`window.__ordMoreState()`), requests.filter(u => u.includes("ord/more."))]);
      check("X-4 (real file) every item the real file has an entry for matches the main data's xm flags", await ev(`(() => { const M = window.ORD_MORE, all = [...ORD.words, ...ORD.phrases, ...ORD.oral, ...ORD.reading]; return all.filter(w => w.xm).every(w => M.items[w.id]) && Object.keys(M.items).every(k => all.some(w => w.id === k && w.xm)); })()`), null);
    } else check("X-4 (real file) skipped: the built data names no more file yet (ORD.more)", true, null);

    // an error: a missing file, the error line, Prøv igen; Videre works in this state
    const n0 = consoleErrors.length;
    await load(rev(["laenge"]), { src: null, xm: ["laenge"] });
    await goTap();
    await ev(`window.ORD.more = "ord/more.does-not-exist.js"; 1`);
    const r1 = requests.length;
    await tap("details.ord-explain summary", 100);
    check("X-4 the first tap loads ord/more.… with a <script> tag", await waitFor(`window.__ordMoreState() === "error"`, 6000) && requests.slice(r1).some(u => u.includes("ord/more.does-not-exist")) && await ev(`document.querySelectorAll("script[src*='more.does-not-exist']").length`) === 0, await ev(`window.__ordMoreState()`));
    check("X-4 a load error shows the error line and Prøv igen", await txt("#ordCard p.ord-x-err") === "Forklaringen kunne ikke hentes. Prøv igen, eller genindlæs siden." && await txt("#ordXRetry") === "Prøv igen" && await vis("#ordXRetry"), await txt("#ordCard .ord-x"));
    const rn = await rect("#ordNext");
    check("X-4 Videre is in view and enabled in the error state, and so are the card's other buttons", !!rn && rn.b <= await ev(`innerHeight`) && await ev(`!document.querySelector("#ordNext").disabled && !document.querySelector("#ordSay").disabled`), rn);
    await ev(`window.ORD.more = ${J("data:text/javascript;charset=utf-8," + encodeURIComponent("window.ORD_MORE = " + JSON.stringify(MORE) + ";"))}; 1`);
    await tap("#ordXRetry", 100);
    check("X-4 after the path is right, Prøv igen loads it: state ok, the content shows", await waitFor(`window.__ordMoreState() === "ok"`, 6000) && await waitFor(`document.querySelector("#ordCard .ord-x-mean")`, 3000) && !await exists("#ordCard .ord-x-err"), await ev(`window.__ordMoreState()`));
    // a second panel (the dialog, from the sheet) uses the loaded file without a new request
    consoleErrors.splice(n0).filter(x => !NET(x)).forEach(x => consoleErrors.push(x));
    await tap("#ordNext", 250);
    check("X-4 Videre works after the retry (a new card is shown)", (await card()) !== null, await card());

    // Prøv igen with a valid window.ORD_MORE that arrived late: no new request
    await load(rev(["laenge"]), { src: null, xm: ["laenge"] });
    await goTap();
    await ev(`window.ORD.more = "ord/more.does-not-exist.js"; 1`);
    await tap("details.ord-explain summary", 100);
    await waitFor(`window.__ordMoreState() === "error"`, 6000);
    const n1 = consoleErrors.length;
    await ev(`window.ORD_MORE = ${J(MORE)}; 1`);
    const r2 = requests.length;
    await tap("#ordXRetry", 150);
    check("X-4 Prøv igen uses a valid window.ORD_MORE that is already there and requests nothing", await waitFor(`window.__ordMoreState() === "ok"`, 3000) && !requests.slice(r2).some(u => u.includes("more.")) && await waitFor(`document.querySelector("#ordCard .ord-x-mean")`, 2000), requests.slice(r2));
    void n1;
    consoleErrors.splice(n0).filter(x => !NET(x)).forEach(x => consoleErrors.push(x));

    // the timeout: a file that never arrives gives the error state
    await load(rev(["laenge"]), { src: null, xm: ["laenge"] });
    await goTap();
    await ev(`window.ORD.more = ${J(HANG)}; window.__ordMoreTimeoutMs = 700; 1`);
    await tap("details.ord-explain summary", 100);
    check("X-4 while the file loads the section shows Henter …", await ev(`window.__ordMoreState()`) === "loading" && await txt("#ordCard p.ord-x-wait") === "Henter …", await ev(`window.__ordMoreState()`));
    check("X-4 a file that does not arrive in time (the timeout hook) gives the error state with Prøv igen", await waitFor(`window.__ordMoreState() === "error"`, 4000) && await vis("#ordXRetry") && await exists("#ordCard p.ord-x-err"), await ev(`window.__ordMoreState()`));
    // a late load of the stale attempt must not turn the state around: the hung request never answers, so the state stays error
    await sleep(300);
    check("X-4 the state stays error (events of the old attempt are ignored)", await ev(`window.__ordMoreState()`) === "error", null);
    consoleErrors.splice(n0).filter(x => !NET(x)).forEach(x => consoleErrors.push(x));
  }

  // ── X-6 no recording: the button of a text without a file is hidden, the one with a file stays ──────────────
  {
    await xLoad({ ...rev(["o:hjaelpe_andre"]), "test.nofile": J(MORE.items["o:hjaelpe_andre"].ex.slice(1).map(x => x.da)) }, {});
    await goTap();
    await openX();
    check("X-6 the example with a voice file keeps its buttons and the ones without are hidden", await vis("#ordX1Say") && await vis("#ordX1Slow") && !await vis("#ordX2Say") && !await vis("#ordX2Slow") && !await vis("#ordX3Say"), [await vis("#ordX1Say"), await vis("#ordX2Say")]);
  }

  // ── X-7 the answer sheet: the link, the dialog, Escape, focus, keys; Match par "all right" has no link ───────
  const toDialogFromSheet = async () => {
    const c = await card();
    const cs = await choices(), rightN = cs.find(x => x.t === enOf(c.word))?.n, wrong = cs.find(x => x.n !== rightN).n;
    await tap(`#ordCard button.ord-choice[data-n="${wrong}"]`, 150);
    await waitSheet();
  };
  {
    await xLoad(seedP({ laenge: mk({ box: 2, due: T, step: 2 }) }), { src: ["f"] });
    await goTap();
    const c = await card();
    check("X-7 setup: a Hør og vælg card for laenge", c && c.kind === "hear" && c.word === "laenge", c);
    await toDialogFromSheet();
    check("X-7 the wrong-answer sheet has #ordSheetMore Forklar mere as the last child of .ord-sheet-why", await ev(`(() => { const w = document.querySelector("#ordSheet .ord-sheet-why"); const b = document.querySelector("#ordSheetMore"); return !!b && w.lastElementChild === b && b.textContent.trim() === "Forklar mere"; })()`), await txt(".ord-sheet-why"));
    await tap("#ordSheetMore", 250);
    check("X-7 it opens dialog#ordExplain with the Danish word as h2, the English, the panel and a Luk button", await ev(`(() => { const d = document.querySelector("dialog#ordExplain"); return d.open && d.querySelector("h2").textContent === ${J(wd("laenge").da)} && d.querySelector("h2").lang === "da" && !!d.querySelector("p.ord-mean[lang=en]") && !!d.querySelector("#ordExplainClose"); })()`)
      && await waitFor(`document.querySelector("#ordExplain .ord-x-mean")`, 3000) && await txt("#ordExplainClose") === "Luk", await txt("#ordExplain"));
    const prog0 = await progress(), fx0 = (await fxAll()).length, kids0 = await count("#ordSheet .ord-sheet-why");
    await key("Enter", 200); await key("1", 200);
    check("X-7 while the dialog is open Enter does not press Fortsæt and 1 does not pick: the sheet is still there, nothing changed", await sheetOpen() && await progress() === prog0 && (await fxAll()).length === fx0 && await count("#ordSheet .ord-sheet-why") === kids0 && await ev(`document.querySelector("dialog#ordExplain").open`), [prog0, await progress()]);
    await key("Escape", 250);
    check("X-7 Escape closes the dialog and focus returns to #ordSheetMore", await ev(`!document.querySelector("dialog#ordExplain").open && document.activeElement && document.activeElement.id === "ordSheetMore"`), await ev(`document.activeElement && document.activeElement.id`));
    await tap("#ordSheetMore", 250);
    await tap("#ordExplainClose", 250);
    check("X-7 Luk closes it and focus returns to #ordSheetMore", await ev(`!document.querySelector("dialog#ordExplain").open && document.activeElement.id === "ordSheetMore"`), null);
    await ev(`document.querySelector("#ordCont").focus(); 1`);
    await key("Enter", 200);
    check("X-7 with the dialog closed Enter on Fortsæt goes on again (the sheet goes)", !await sheetOpen(), null);
  }
  {
    // Match par: the "all right" sheet has no link; every other sheet of the round has one for the xm items
    await xLoad({}, { src: ["f"], xm: ["laenge", "hyggelig", "weekend", "glaede_sig_til", "ferie"] });
    await goTap();
    const log = { hear: [], matchAll: null };
    await playSession({ onSheet: async (c, info) => { if (info.match) log.matchAll = await exists("#ordSheetMore"); else log.hear.push(await count("#ordSheetMore")); } });
    check("X-7 on the hear sheets of xm items there is exactly one #ordSheetMore; the all-right Match par sheet has none", log.hear.length >= 5 && log.hear.every(n => n === 1) && log.matchAll === false, log);
  }

  // ── X-8 the Ordliste row button ──────────────────────────────────────────────────────────────
  {
    await xLoad(seedP({ laenge: mk({ box: 1 }), "o:hjaelpe_andre": mk({ box: 1 }), "r:fordi": mk({ box: 1 }), [NOXM.id]: mk({ box: 1 }) }), {});
    await ev(`document.querySelector("#ordList").open = true; 1`);
    const da = wd("laenge").da;
    check("X-8 the row of an xm item has .ord-li-more with text Forklar and aria-label Forklar mere: <da>; a row without xm has none", await txt(`#ordList tr[data-word="laenge"] .ord-li-more`) === "Forklar" && await attr(`#ordList tr[data-word="laenge"] .ord-li-more`, "aria-label") === "Forklar mere: " + da && await exists(`#ordList tr[data-word=${J(NOXM.id)}]`) && !await exists(`#ordList tr[data-word=${J(NOXM.id)}] .ord-li-more`), await attr(`#ordList tr[data-word="laenge"] .ord-li-more`, "aria-label"));
    check("X-8 the button is at least 44 px high", (await rect(`#ordList tr[data-word="laenge"] .ord-li-more`)).h >= 44, await rect(`#ordList tr[data-word="laenge"] .ord-li-more`));
    await tap(`#ordList tr[data-word="laenge"] .ord-li-more`, 250);
    check("X-8 it opens the same dialog with the Danish h2 and the panel", await ev(`document.querySelector("dialog#ordExplain").open && document.querySelector("#ordExplainH").textContent === ${J(da)}`) && await waitFor(`document.querySelector("#ordExplain .ord-x-mean")`, 3000), await txt("#ordExplainH"));
    await tap("#ordExplainClose", 250);
    check("X-8 Luk returns focus to that row's button", await ev(`(() => { const a = document.activeElement; return !!a && a.classList.contains("ord-li-more") && a.closest("tr").dataset.word === "laenge"; })()`), await ev(`document.activeElement.outerHTML.slice(0, 80)`));
  }

  // ── X-10 (P-5) the Ordliste buttons sit in one place at 375 px: the same right edge on every row ──
  {
    await xLoad(seedP({ laenge: mk({ box: 1 }), hyggelig: mk({ box: 2, run: 1 }), "o:hjaelpe_andre": mk({ box: 1 }) }), { width: 375 });
    await ev(`document.querySelector("#ordList").open = true; 1`);
    const rights = await ev(`[...document.querySelectorAll("#ordList .ord-li-more")].map(b => Math.round(b.getBoundingClientRect().right))`);
    check("X-10 (P-5) at 375 every Forklar button has the same right edge and the page does not scroll sideways", rights.length >= 3 && rights.every(r => Math.abs(r - rights[0]) <= 1) && await noScr(), rights);
  }

  // ── X-9 the language switch with the details open, and with the dialog open ─────────────────────────
  {
    await xLoad(rev(["o:hjaelpe_andre"]), {});
    await goTap();
    await openX();
    await ev(`window.__marker9 = 1; 1`);
    const cardKey = async () => { const c = await card(); return c && c.kind + "|" + c.word; };
    const c0 = await cardKey(), nav0 = await ev(`performance.getEntriesByType("navigation").length`);
    check("X-10 (P-3) a panel with a meaning has no later line", !await exists("#ordCard .ord-x-later"), null);
    const tip0 = await ev(`[...document.querySelectorAll("#ordCard .ord-x .ai")].map(a => a.title)`);
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
    const tip1 = await ev(`[...document.querySelectorAll("#ordCard .ord-x .ai")].map(a => a.title)`);
    check("X-10 (T-7) the AI tags in the open panel change their tooltip with the language", tip0.length >= 4 && tip1.length === tip0.length && tip0.every(x => x === tip0[0]) && tip1.every(x => x === tip1[0]) && tip0[0] !== tip1[0] && /AI|Claude/i.test(tip1[0]), [tip0[0], tip1[0]]);
    const labels = await ev(`(() => { const x = document.querySelector("#ordCard .ord-x"); return { sum: document.querySelector("details.ord-explain summary").textContent.trim(), h4: [...x.querySelectorAll("h4")].map(h => h.textContent), ddo: x.querySelector("a.ord-x-ddo").textContent.trim(), src: [...x.querySelectorAll(".ord-x-src")].map(e => e.firstChild.textContent), dt: [...x.querySelectorAll("dt")].map(e => e.textContent), open: document.querySelector("details.ord-explain").open, say: x.querySelector("#ordX1Say").textContent.trim() }; })()`);
    check("X-9 the language switch with the section open: every label is English in place, the section stays open", labels.sum === "Explain more" && labels.h4.join("|") === "Meaning|More examples|Grammar" && labels.ddo === "See the word in Den Danske Ordbog ↗" && labels.src.join("|") === "From an exam|From a model answer" && labels.dt.join("|") === "Word class|Forms|Construction|Use|Tips" && labels.open === true && /Hear the sentence/.test(labels.say), labels);
    check("X-9 no reload and the card is unchanged", await ev(`window.__marker9`) === 1 && await cardKey() === c0 && await ev(`performance.getEntriesByType("navigation").length`) === nav0, null);
    check("X-9 the Danish content stays Danish (senses, examples, the Brug line)", await ev(`document.querySelector("#ordCard .ord-x-mean li span[lang=da]").textContent.replace("AI", "")`) === MORE.items["o:hjaelpe_andre"].senses[0].da, null);
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
    check("X-9 and back to Danish in place", await txt("details.ord-explain summary") === "Forklar mere" && await ev(`document.querySelector("details.ord-explain").open`) === true, await txt("details.ord-explain summary"));
    // the dialog from the Ordliste, switched while it is open
    await xLoad(seedP({ laenge: mk({ box: 1 }) }), {});
    await ev(`document.querySelector("#ordList").open = true; 1`);
    await tap(`#ordList tr[data-word="laenge"] .ord-li-more`, 250);
    await waitFor(`document.querySelector("#ordExplain .ord-x-mean")`, 3000);
    await ev(`window.__marker9 = 1; 1`);
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(300);
    const dl = await ev(`(() => { const d = document.querySelector("#ordExplain"); return { open: d.open, close: d.querySelector("#ordExplainClose").textContent.trim(), h4: [...d.querySelectorAll("h4")].map(h => h.textContent), h2: d.querySelector("h2").textContent, ddo: d.querySelector("a.ord-x-ddo").textContent.trim() }; })()`);
    check("X-9 the language switch with the dialog open: labels English in place, still open, the Danish h2 unchanged, no reload", dl.open && dl.close === "Close" && dl.h4.join("|") === "Meaning|More examples|Grammar" && dl.h2 === wd("laenge").da && /^See the word/.test(dl.ddo) && await ev(`window.__marker9`) === 1, dl);
    await tap("#ordExplainClose", 250);
    check("X-9 after the switch the list button has the English aria-label, and Luk still returns focus to it", await attr(`#ordList tr[data-word="laenge"] .ord-li-more`, "aria-label") === "Explain more: " + wd("laenge").da && await ev(`!!document.activeElement && document.activeElement.classList.contains("ord-li-more")`), await attr(`#ordList tr[data-word="laenge"] .ord-li-more`, "aria-label"));
  }

  // ── X-9 / AC-17 screenshots at 375 and 1280, light and dark ────────────────────────────────────────
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    const th = dark ? "dark" : "light", P = `X-9 ${width} ${th}`, nm = v => `X-${width}-${th}-${v}`;
    const shotView = async v => { await sleep(150); check(`${P} ${v}: no horizontal scroll`, await noScr()); await shot(nm(v)); };
    // the cards: closed for f, p, o and r; open for o:hjaelpe_andre and r:fordi
    await xLoad(rev(["laenge", "p:hvordan_gaar_det", "o:hjaelpe_andre", "r:fordi"]), { width, dark });
    await goTap();
    for (let i = 0; i < 5; i++) {
      const c = await card(); if (!c || c.kind !== "meet") break;
      const v = c.word === "laenge" ? "f" : c.word.startsWith("p:") ? "p" : c.word.startsWith("o:") ? "o" : "r";
      await shotView("meet-" + v + "-closed");
      if (c.word === "o:hjaelpe_andre" || c.word === "r:fordi") { await openX(); await ev(`document.querySelector("details.ord-explain").scrollIntoView({ block: "start" }); 1`); await shotView("open-" + v); await ev(`window.scrollTo(0, 0); 1`); }
      await tap("#ordNext", 250);
    }
    // the dialog from the sheet
    await xLoad(seedP({ laenge: mk({ box: 2, due: T, step: 2 }) }), { width, dark, src: ["f"] });
    await goTap(); await toDialogFromSheet();
    if (width === 375) check(`${P} the sheet with the link: Fortsæt is inside the viewport`, (await rect("#ordCont")).b <= await ev(`innerHeight`), await rect("#ordCont"));
    await tap("#ordSheetMore", 250); await waitFor(`document.querySelector("#ordExplain .ord-x-mean")`, 3000);
    await shotView("dialog-sheet");
    check(`${P} the dialog fits the viewport (inside 86 % of its height) and scrolls inside itself`, await ev(`(() => { const r = document.querySelector("#ordExplain").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`), await rect("#ordExplain"));
    // the dialog from the Ordliste
    await xLoad(seedP({ "o:hjaelpe_andre": mk({ box: 1 }) }), { width, dark });
    await ev(`document.querySelector("#ordList").open = true; 1`);
    await tap(`#ordList tr[data-word="o:hjaelpe_andre"] .ord-li-more`, 250); await waitFor(`document.querySelector("#ordExplain .ord-x-mean")`, 3000);
    await shotView("dialog-list");
    // the loading line and the error line
    await xLoad(rev(["laenge"]), { width, dark, ordMore: null });
    await goTap();
    await ev(`window.ORD.more = ${J(HANG)}; window.__ordMoreTimeoutMs = 1500; 1`);
    await tap("details.ord-explain summary", 100);
    await shotView("loading");
    await waitFor(`window.__ordMoreState() === "error"`, 5000);
    await shotView("error");
    consoleErrors.splice(e0).filter(x => !NET(x)).forEach(x => consoleErrors.push(x));
  }
  check("X no console errors in the Forklar mere block (the expected failed file loads left out)", consoleErrors.length === 0, consoleErrors.slice(0, 5));
  void e0;
}
hangServer.close();
if (ONLY_X) {
  console.log(failures ? `\n${failures} check(s) FAILED (ONLY=X). Screenshots in ${out}` : `\nall X checks passed (ONLY=X). Screenshots in ${out}`);
  process.exit(failures ? 1 : 0);
}

// ── O-1 the start screen, and nothing before the first tap ──────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  check("O-1 the data is on the page: 17 words in lesson order, a pool of at least 4 meanings", ORD && ORD.words.length === 17 && ORD.pool.length >= 4 && JSON.stringify(ORD.words.map(w => w.id)) === JSON.stringify(ALL_IDS), ORD && ORD.words.map(w => w.id));
  check("O-1 the first five marks are længe, hyggeligt, weekenden, glæder mig til, ferien", JSON.stringify(ORD.words.slice(0, 5).map(w => w.ex.da.slice(w.ex.hl[0], w.ex.hl[1]))) === JSON.stringify(EXPECT_MARKS), ORD.words.map(w => w.ex.hl));
  check("O-1 title Ord & Fraser, button Øv nu, line 0 at gentage · 5 nye · ca. 4 min., 17 hverdagsord og fraser", /Ord & Fraser/.test(await txt("h1")) && await txt("#ordGo") === "Øv nu" && await goLine() === "0 at gentage · 5 nye · ca. 4 min." && (await txt("#ordSub")).includes("17 hverdagsord og fraser fra Småsnak og høflighed"), [await txt("h1"), await txt("#ordGo"), await goLine(), await txt("#ordSub")]);
  check("O-1 the start screen is shown and nothing else", await vis("#ordStart") && !await vis("#ordCard") && !await vis("#ordEnd") && !await vis("#ordSheet") && !await vis("#ordTop") && await vis("header.topbar"));
  check("O-1 the unit title is shown and Ord is marked in the top bar", /Småsnak og høflighed/.test(await txt("#ordStart")) && await ev(`!!document.querySelector('header.topbar a[aria-current="page"]')`));
  await sleep(1500);
  const fx = await ev(`(window.__ordFx || []).length`), sp = await ev(`window.__spoken.length`), ac = await ev(`window.__ac`);
  check("O-1 after 1.5 s: nothing spoken, no effect, no AudioContext", sp === 0 && fx === 0 && ac === 0, { sp, fx, ac });
  check("O-1 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 4));
}

// ── O-2 focus mode and the one-row bar ──────────────────────────────────────────────────────
{
  await load({}, { width: 375 });
  check("O-2 on the start screen #ordMute sits in #ordStart .ord-soundrow, not in the site top bar", await ev(`(() => { const m = document.querySelector("#ordMute"); return !!m && m.parentElement.matches("#ordStart .ord-soundrow") && !m.closest("header.topbar"); })()`));
  await goTap();
  const focus = await ev(`document.body.classList.contains("ord-focus")`);
  check("O-2 a tap on Øv nu sets body.ord-focus, hides header.topbar, theme and language buttons", focus && await ev(`document.querySelector("header.topbar").hidden`) && !await vis(".langbtn") && !await vis(".themebtn") && !await vis("#ordStart") && await vis("#ordCard"));
  const order = await ev(`[...document.querySelectorAll("#ordTop > *")].map(e => e.id)`);
  check("O-2 #ordTop is shown and holds exactly ✕, bar, 🔥, mute in that order", await vis("#ordTop") && JSON.stringify(order) === JSON.stringify(["ordExit", "ordProg", "ordStreak", "ordMute"]), order);
  const rs = await ev(`["#ordExit", "#ordProg", "#ordStreak", "#ordMute"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })`);
  check("O-2 the four sit left to right on one row (centres within 4 px)", rs.every((r, i) => i === 0 || r.x >= rs[i - 1].x + rs[i - 1].w - 1) && Math.max(...rs.map(r => r.y)) - Math.min(...rs.map(r => r.y)) <= 4, rs);
  check("O-2 #ordMute's parent is #ordTop; ✕ is the x icon with aria-label Afslut øvelsen", await attr("#ordMute", "id") === "ordMute" && await ev(`document.querySelector("#ordMute").parentElement.id`) === "ordTop" && await exists('#ordExit .k-i[data-i="x"]') && await attr("#ordExit", "aria-label") === "Afslut øvelsen");
  check("O-2 #ordProg is a progressbar 0–100", await attr("#ordProg", "role") === "progressbar" && await attr("#ordProg", "aria-valuemin") === "0" && await attr("#ordProg", "aria-valuemax") === "100" && Number.isInteger(Number(await attr("#ordProg", "aria-valuenow"))), await attr("#ordProg", "aria-valuenow"));
  await tap("#ordExit", 250); await tap("#ordConfirmStop", 250);
  check("O-2 ✕ goes through the confirm (Stop) back to the start screen", await vis("#ordStart") && !await vis("#ordCard") && !await vis("#ordTop"), null);
  check("O-2 header.topbar is back with the language and theme buttons", await vis("header.topbar") && await vis(".langbtn") && await vis(".themebtn") && !await ev(`document.body.classList.contains("ord-focus")`));
  check("O-2 #ordMute is back in .ord-soundrow", await ev(`document.querySelector("#ordMute").parentElement.matches(".ord-soundrow")`));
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
        if (log.cards.length === 2) check("O-3 card 2 (hyggelig) keeps the Brug chip and its chunk Det var hyggeligt at …", c.word === "hyggelig" && await txt(".ord-use") === "Brug" && /Det var hyggeligt at/.test(await txt(".ord-chunk")), [c.word, await txt(".ord-use"), await txt(".ord-chunk")]);
        if (log.cards.length === 1) {
          const sp = await spokenAll();
          check("O-3 card 1 is meet/laenge and its first speech is the word, lang da-DK, rate 0.9", c.kind === "meet" && c.word === "laenge" && sp[0] && sp[0].text === "længe" && sp[0].lang === "da-DK" && sp[0].rate === 0.9, sp[0]);
          check("O-3 the word is large, with its forms, the sentence in lang da, the English small with an AI tag; no Brug line (the chunk is the sentence, AC-15)",
            (await txt(".ord-word")).includes("længe") && /længere/.test(await txt(".ord-forms")) && !await exists(".ord-chunk") && !await vis(".ord-use") && await attr("p.ord-ex", "lang") === "da" && await txt("p.ord-ex") === "Det er længe siden!" && await attr(".ord-ex-en", "lang") === "en" && (await txt(".ord-ex-en")).includes("Long time no see!") && await exists("#ordCard .ai"));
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
        check("O-4 the word is spoken when the card appears (spokenOf: the bare word, or the word with at/en/et when only that has a voice file)", (await spokenAll()).slice(-1)[0].text === (w4 => { const au = ORD.audio || {}; return au[w4.bare] ? w4.bare : au[w4.da] ? w4.da : (w4.bare || w4.da); })(ORD.words.find(w => w.id === c.word)));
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
      check("O-6 a match card has 5 Danish and 5 English tiles, the English shuffled over the same words", t.da.length === 5 && t.en.length === 5 && JSON.stringify(t.da.map(x => x.w).sort()) === JSON.stringify(t.en.map(x => x.w).sort()) && t.da.map(x => x.t).join() === ORD.words.slice(0, 5).map(w => w.da).join(), t.da.map(x => x.t));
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
      check("O-8 no missed words: Alle ord rigtige i første forsøg., Næste runde · 5 nye and Til I dag", /Alle ord rigtige i første forsøg\./.test(await txt("#ordEnd")) && !await exists("ul.ord-end-miss") && await txt("#ordAgain") === "Næste runde · 5 nye" && await ev(`!!document.querySelector('#ordEnd a[href="index.html"]')`) && /Til I dag/.test(await txt('#ordEnd a[href="index.html"]')));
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
  check("O-9 every word is spoken at least once, always with lang da-DK", ORD.words.slice(0, 5).every(w => sp.includes(w.da)) && (await spokenAll()).every(s => s.lang === "da-DK"), sp.slice(0, 12));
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
  check("O-9 every word is spoken in the session with a miss", ORD.words.slice(0, 5).every(w => (spokenTexts).includes(w.da)), spokenTexts.slice(0, 10));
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

// ── a card left while its word still plays: no stale sentence from the old card (O-3) ──
{
  await load();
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
  await tap("#ordExit", 200); await tap("#ordConfirmStop", 200);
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
  check("O-10 after a reload the mute button is still pressed", await attr("#ordMute", "aria-pressed") === "true" && await ev(`document.querySelector("#ordMute").parentElement.matches(".ord-soundrow")`) && await lsGet("pd3-ord:mute:v1") === "1");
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
  await load({ "test.nofile": "all" });
  await goTap();
  check("O-12 no recording: no 🔊 or 🐢, no note, nothing plays by itself", !await vis("#ordSay") && !await vis("#ordSlow") && !await vis("#ordSaySent") && !await vis("p.ord-novoice") && (await spokenAll()).length === 0, [await vis("#ordSay"), await vis("p.ord-novoice"), await spokenAll()]);
  const log = await playSession({});
  check("O-12 no recording: no hearing or dictation card is offered, and the session can be completed", !log.bad && log.cards.every(c => c.kind !== "hear" && c.kind !== "dict") && log.cards.some(c => c.kind === "recall") && await vis("#ordEnd"), kindSeq(log));
  check("O-12 no recording: nothing was played in the whole session", (await spokenAll()).length === 0, await spokenAll());
  for (const step of [0, 1, 2, 6]) {
    await load({ ...seedP({ weekend: mk({ box: 2, due: T, step }) }), "test.nofile": "all" });
    await goTap();
    const c = await card();
    check(`O-12 a step ${step} word without a recording is written from the English instead, same step`, c.kind === "recall" && c.step === String(step) && c.word === "weekend" && !await vis("#ordSay"), c);
  }
  await load({ "test.nofile": J([ORD.words[0].da]) });
  await goTap();
  check("O-12 a word without a recording whose sentence has one: only the sentence has buttons, and it is what plays", !await vis("#ordSay") && await vis("#ordSaySent") && (await spokenAll()).map(x => x.text).join("|") === ORD.words[0].ex.da, await spokenAll());
  await load({ ...seedP({ "o:genbrugsbutik": mk({ box: 2, due: T, step: 1 }) }), "test.nofile": "all" }, { src: null, pics: true }); await goTap();
  check("O-12 a step 1 word with a picture and no recording is Vælg billedet, with the word shown", (await card()).kind === "pic" && await vis("#ordCard .ord-picrow .ord-word") && !await vis("#ordSay"), await card());
  for (const step of [1, 6]) {
    await load({ ...seedP({ weekend: mk({ box: 2, due: T, step }) }) }, { audio: true });
    await ev(`Object.keys(window.ORD.audio).forEach(k => { window.ORD.audio[k] = "audio/ord/does-not-exist.mp3"; }); Object.keys(window.ORD.slow || {}).forEach(k => delete window.ORD.slow[k]); 1`);
    const n0 = consoleErrors.length;
    await goTap();
    const turned = await waitFor(`document.querySelector("#ordCard").dataset.kind === "recall"`, 5000);
    await sleep(200);
    consoleErrors.splice(n0).filter(x => !/does-not-exist|Failed to load resource|ERR_FILE_NOT_FOUND/.test(x)).forEach(x => consoleErrors.push(x));
    check(`O-12 a step ${step} listening card whose file does not load becomes writing from the English, with the note`, turned && await vis("p.ord-novoice") && await exists("#ordType") && !await exists("#ordCard .ord-choice"), await card());
  }
  await load({ ...seedP({ weekend: mk({ box: 2, due: T, step: 1 }) }) }, { audio: true });
  await ev(`HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("blocked", "NotAllowedError")); 1`);
  await goTap(); await sleep(400);
  check("O-12 a play the browser refuses leaves the hearing card as it is: no note, the word stays hidden", (await card()).kind === "hear" && !await vis("p.ord-novoice") && !await vis("#ordCard .ord-word") && await vis("#ordSay"), await card());
  check("O-12 no console errors without recordings", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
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
const maxSec = s => Math.max(...String(s).split(",").map(x => parseFloat(x)));
const noScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);
const btnMin = () => ev(`(() => { const hs = [...document.querySelectorAll("#ordCard button, #ordSheet button, #ordTop button")].filter(${V}).map(b => b.getBoundingClientRect().height); return hs.length ? Math.min(...hs) : 0; })()`);
async function layoutPass(width, dark) {
  const T = dark ? "dark" : "light", P = `O-14 ${width} ${T}`;
  const e0 = consoleErrors.length;
  await load({}, { width, dark });
  check(`${P} start: no horizontal scroll`, await noScroll());
  await shot(`${width}-${T}-start`);
  await tap("#ordList summary", 150);
  check(`${P} start with the word list open: 17 rows, no horizontal scroll, export and import buttons at least 48 px high`, await ev(`document.querySelector("#ordList").open`) === true && await count("#ordList tr[data-word]") === 17 && await noScroll()
    && await ev(`["#ordExport", "label[for=ordImportFile], label.ord-btn"].map(s => document.querySelector(s)).every(e => !!e && e.getBoundingClientRect().height >= 47.99)`), [await noScroll(), await rect("#ordExport")]);
  await ev(`document.querySelector("#ordList tr[data-word]:last-child").scrollIntoView(); 1`); await shot(`${width}-${T}-start-list`);
  await tap("#ordList summary", 150);
  await goTap();
  let didHear = false, didMatch = false, didMeet = false, sheetDone = false, didPunch = false;
  const log = await playSession({
    hear: (c, i) => i === 0 ? { right: false, via: "tap", pick: "high" } : { right: true, via: "tap" },
    onCard: async c => {
      await sleep(250);
      if (c.kind === "meet" && c.word === "hyggelig" && !didMeet) {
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
        await tap("#ordExit", 200);
        check(`${P} confirm: both buttons at least 48 px high and inside the viewport, no horizontal scroll`, await ev(`document.querySelector("dialog#ordConfirm").open`) === true && await noScroll()
          && await ev(`["#ordConfirmStay", "#ordConfirmStop"].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.height >= 47.99 && r.left >= 0 && r.right <= window.innerWidth; })`), [await rect("#ordConfirmStay"), await rect("#ordConfirmStop")]);
        await shot(`${width}-${T}-confirm`);
        await tap("#ordConfirmStay", 200);
      }
    },
    onSheet: async (c, info) => {
      if (c.kind === "hear" && info.right && width === 375 && !dark && !didPunch) {
        didPunch = true;
        const f = await durs("#ordProg li.is-punched");
        check(`${P} the slot just earned is punched: one animation of at most 0.5 s`, f && maxSec(f.a) > 0 && maxSec(f.a) <= 0.5, f);
        await setMedia(dark, true); await sleep(80);
        const f2 = await durs("#ordProg li.is-punched");
        check(`${P} prefers-reduced-motion: the punched slot has no animation`, f2 && dursZero(f2.a), f2);
        await setMedia(dark, false); await sleep(80);
      }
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
          await setMedia(dark, true); await sleep(80);
          const s2 = await durs("#ordSheet"), t2 = await durs("button.ord-choice");
          check(`${P} prefers-reduced-motion: no transition or animation on the sheet and the choices`, s2 && dursZero(s2.t) && dursZero(s2.a) && t2 && dursZero(t2.t) && dursZero(t2.a), { s2, t2 });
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

// ══ PD3-13: the Leitner scheduler and progress (L-1 … L-18) ══════════════════════════════════════════════════════
const plan = (obj, day, ids) => ev(`window.__ordPlan(${J(obj)}, ${J(day)}${ids ? ", " + J(ids) : ""})`);
const toStart = async () => { await tap("#ordExit", 250); if (await ev(`!!document.querySelector("dialog#ordConfirm[open]")`)) await tap("#ordConfirmStop", 250); };
const escKey = async (wait = 200) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(wait); };
const confirmOpen = () => ev(`!!document.querySelector("dialog#ordConfirm") && document.querySelector("dialog#ordConfirm").open`);
const sameCard = (a, b) => !!a && !!b && a.kind === b.kind && a.word === b.word && a.retry === b.retry;
const impDir = path.join(out, "imp"); mkdirSync(impDir, { recursive: true });
async function setFile(sel, file) {
  const doc = await send("DOM.getDocument", { depth: 0 });
  const q = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: sel });
  await send("DOM.setFileInputFiles", { nodeId: q.result.nodeId, files: [file] });
  await sleep(500);
}
async function exportNow() {
  const n = downloads.length;
  await tap("#ordExport", 300);
  for (let i = 0; i < 50 && !(downloads.length > n && downloads[downloads.length - 1].done); i++) await sleep(100);
  const d = downloads.length > n ? downloads[downloads.length - 1] : null;
  let file = null;
  if (d) { const f = readdirSync(dlDir).filter(x => x.startsWith(d.name.replace(/\.json$/, ""))).sort().pop(); if (f) file = path.join(dlDir, f); }
  return { name: d && d.name, file, json: file ? JSON.parse(readFileSync(file, "utf8")) : null };
}
/** one session from a seed; the first graded card of any kind (not Mød ordet, not Match par) is answered (right by default) and the sheet is read, then the run stops */
async function firstAnswer(items, { slowMs = 600000, today = T, hear = null, play = {}, ld = {} } = {}) {
  await load(seedP(items), { slowMs, today, ...ld });
  await goTap();
  const o = {};
  await playSession({ hear, ...play, onSheet: async (c, info) => {
    if (c.kind === "meet" || c.kind === "match") return;
    Object.assign(o, { word: c.word, kind: c.kind, retry: c.retry, result: await attr("#ordSheet", "data-result"), dotsT: await txt(`.ord-dots[data-word="${c.word}"] .ord-dots-t`), on: await count(`.ord-dots[data-word="${c.word}"] .ord-dot.on`), dots: await count(`.ord-dots[data-word="${c.word}"] .ord-dot`), slow: await txt("p.ord-slow"), st: await stored() });
    return "stop";
  } });
  return o;
}
const rightAll = () => ({ right: true, via: "tap" });

// ── L-1 fresh start, L-13 the Ord tab and the old link (AC-1, AC-9, AC-12, AC-16) ───────────────────────
{
  const e0 = consoleErrors.length;
  await load();
  check("L-1 fresh: start line 0 at gentage · 5 nye · ca. 4 min. and Runde 1 af 3 med nye ord i dag", await goLine() === "0 at gentage · 5 nye · ca. 4 min." && await txt("#ordRound") === "Runde 1 af 3 med nye ord i dag" && await vis("#ordGo") && !await vis("#ordRest"), [await goLine(), await txt("#ordRound")]);
  check("L-1 #ordList is closed by default, Ordliste (17 ord), 17 rows in lesson order, every row Ny", await ev(`document.querySelector("details#ordList").open`) === false && await txt("#ordList summary") === "Ordliste (17 ord)" && await count("#ordList tr[data-word]") === 17
    && JSON.stringify(await ev(`[...document.querySelectorAll("#ordList tr[data-word]")].map(l => l.dataset.word)`)) === JSON.stringify(ALL_IDS) && await ev(`[...document.querySelectorAll("#ordList .ord-li-box")].every(e => e.textContent.trim() === "Ny")`), await txt("#ordList summary"));
  check("L-1 each list row has the Danish word, its English and no date or Kan udenad for a new word", await ev(`[...document.querySelectorAll("#ordList tr[data-word]")].every(l => !!l.querySelector("b[lang=da]") && !!l.querySelector(".ord-li-en[lang=en]") && l.querySelector(".ord-li-due").textContent.trim() === "" && !l.querySelector(".ord-li-known"))`));
  check("L-13 the top bar's Ord link points to ord-fraser.html and is aria-current=page", await attr('.nav a[data-i18n="nav.words"]', "href") === "ord-fraser.html" && await attr('.nav a[data-i18n="nav.words"]', "aria-current") === "page", [await attr('.nav a[data-i18n="nav.words"]', "href"), await attr('.nav a[data-i18n="nav.words"]', "aria-current")]);
  check("L-13 a#ordOld links to assisted-learning.html: Den gamle Ord-side (Guidet læring)", await attr("a#ordOld", "href") === "assisted-learning.html" && await txt("a#ordOld") === "Den gamle Ord-side (Guidet læring)", await txt("a#ordOld"));
  check("L-1 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── P-1, P-2, P-6, P-7 (review round 1) ──────────────────────────────────────────────────────────────────
{
  await load(seedP({ laenge: mk({ box: 2, run: 1, due: T3, last: T1 }), hyggelig: mk({ box: 0, run: 0, due: T1, fejl: T }) }));
  await tap("#ordList summary", 150);
  const note = await txt("#ordListNote");
  check("P-1 the open list explains the boxes in one line (Kasse 0 = fejl, højere = sjældnere)", await vis("#ordListNote") && /højere kasse/i.test(note) && /Kasse 0/.test(note), note);
  check("P-1 each seen word shows x af 3 rigtige i træk in its row (1 af 3, 0 af 3); new words show none", await ev(`(() => { const r = id => document.querySelector('#ordList tr[data-word="' + id + '"] .ord-li-run'); return !!r("laenge") && r("laenge").textContent.trim() === "1 af 3 rigtige i træk" && r("hyggelig").textContent.trim() === "0 af 3 rigtige i træk" && !r("weekend"); })()`));
  await tap(".langbtn", 250);
  check("P-1 the list line switches to English in place", /higher the box/i.test(await txt("#ordListNote")) && await ev(`document.querySelector('#ordList tr[data-word="laenge"] .ord-li-run').textContent.trim()`) === "1 of 3 right in a row");
  await tap(".langbtn", 250);
  check("P-6 the sound note keeps Øv nu together (no lone nu. on a line)", (await txt(".ord-soundnote")).includes("Øv\u00a0nu."), await txt(".ord-soundnote"));
  await exec7();
  async function exec7() {
    await load(seedP(Object.fromEntries(ALL_IDS.slice(0, 15).map(id => [id, mk({ box: 1, due: T1, run: 1, seen: T, last: T })]))));
    check("P-2 in the rest state the sound note about Øv nu is hidden, the mute button is still there", !await vis(".ord-soundnote") && await vis("#ordMute") && await vis("#ordRest"), [await vis(".ord-soundnote"), await vis("#ordMute")]);
    await load();
    check("P-2 with Øv nu offered the sound note is shown", await vis(".ord-soundnote"));
  }
  const ex = await exportNow();
  check("P-7 the export message is marked ok (✓ from CSS), the text stays Filen er gemt.", await attr("#ordIoMsg", "data-kind") === "ok" && await txt("#ordIoMsg") === "Filen er gemt." && await ev(`getComputedStyle(document.querySelector("#ordIoMsg"), "::before").content`) === '"✓ "' && !!ex, [await attr("#ordIoMsg", "data-kind"), await ev(`getComputedStyle(document.querySelector("#ordIoMsg"), "::before").content`)]);
  writeFileSync(path.join(impDir, "bad2.json"), "nope");
  await setFile("#ordImportFile", path.join(impDir, "bad2.json"));
  check("P-7 the error message is marked bad (⚠ from CSS, a different colour from the ok message)", await attr("#ordIoMsg", "data-kind") === "bad" && await ev(`getComputedStyle(document.querySelector("#ordIoMsg"), "::before").content`) === '"⚠ "' && await ev(`getComputedStyle(document.querySelector("#ordIoMsg")).color`) !== await ev(`getComputedStyle(document.querySelector("#ordList summary")).color`) , await ev(`getComputedStyle(document.querySelector("#ordIoMsg")).color`));
}

// ── L-2 a clean round and a wrong pair in the final Match par (AC-2, AC-11) ───────────────────────────────
{
  await load(); await goTap();
  let firstSheet = null, matchDots = null;
  const log = await playSession({ onSheet: async (c, info) => {
    if (c.kind === "hear" && !firstSheet) firstSheet = { on: await count(".ord-dot.on"), dots: await count(".ord-dot"), t: await txt(".ord-dots-t"), word: c.word, hidden: await ev(`[...document.querySelectorAll(".ord-dot")].every(e => e.getAttribute("aria-hidden") === "true")`) };
    if (c.kind === "match" && !c.retry) matchDots = await count(".ord-dots");
  } });
  const st = await stored();
  check("L-2 the first sheet shows 3 dots, 1 filled, and 1 af 3 rigtige i træk", firstSheet && firstSheet.dots === 3 && firstSheet.on === 1 && firstSheet.t === "1 af 3 rigtige i træk" && firstSheet.hidden, firstSheet);
  check("L-2 the all-right final Match par sheet shows no dots", matchDots === 0, matchDots);
  check("L-2 after a clean round the 5 words are stored {box 1, due T+1, run 1, seen T, last T, fejl null, n 1, w 0}", st && st.v === 1 && IDS.every(id => st.items[id] && JSON.stringify(sub(st.items[id], ["box", "due", "run", "seen", "last", "fejl", "n", "w"])) === JSON.stringify({ box: 1, due: T1, run: 1, seen: T, last: T, fejl: null, n: 1, w: 0 })) && Object.keys(st.items).length === 5, st);
  await toStart();
  check("L-2 the list now shows Kasse 1 and i morgen for those words, Ny for the rest", await ev(`(() => { const r = id => document.querySelector('#ordList tr[data-word="' + id + '"]'); return r("laenge").querySelector(".ord-li-box").textContent.trim() === "Kasse 1" && r("laenge").querySelector(".ord-li-due").textContent.trim() === "i morgen" && r("sidst").querySelector(".ord-li-box").textContent.trim() === "Ny"; })()`) === true);
  void log;
  // second run: hyggelig right on Hør og vælg, then a wrong pair with its Danish tile in the final Match par
  await load(); await goTap();
  const log2 = await playSession({ matchMiss: 1 });
  const st2 = await stored(), h = st2 && st2.items.hyggelig;
  check("L-2 hyggelig right on Hør og vælg, wrong in the final Match par: {box 0, due T+1, fejl T, run 0, n 1, w 1, last T}", h && JSON.stringify(sub(h, ["box", "due", "fejl", "run", "n", "w", "last"])) === JSON.stringify({ box: 0, due: T1, fejl: T, run: 0, n: 1, w: 1, last: T }), h);
  check("L-2 the other four stay at box 1 with no mistake", IDS.filter(id => id !== "hyggelig").every(id => st2.items[id].box === 1 && st2.items[id].fejl === null), log2.missWord);
}

// ── L-3 rounds of 5, the rest state, ✕ on the end screen (AC-3, AC-6, AC-19) ─────────────────────────────
{
  await load(); await goTap();
  await playSession({});
  check("L-3 end screen of round 1: #ordAgain reads Næste runde · 5 nye, no rest line", await txt("#ordAgain") === "Næste runde · 5 nye" && !await exists("p.ord-end-rest"), await txt("#ordAgain"));
  await tap("#ordExit", 250);
  check("L-3 ✕ on the end screen goes straight to the start screen, no dialog", await vis("#ordStart") && !await confirmOpen() && !await vis("#ordEnd"));
  check("L-3 round 2 is offered: 0 at gentage · 5 nye · ca. 4 min., Runde 2 af 3", await goLine() === "0 at gentage · 5 nye · ca. 4 min." && await txt("#ordRound") === "Runde 2 af 3 med nye ord i dag", [await goLine(), await txt("#ordRound")]);
  await goTap();
  const r2 = await playSession({});
  check("L-3 round 2's cards are the words 6–10 only", JSON.stringify([...new Set(r2.cards.filter(c => c.word).map(c => c.word))].sort()) === JSON.stringify(ALL_IDS.slice(5, 10).slice().sort()) && r2.cards.length === 11, kindSeq(r2));
  await tap("#ordAgain", 300);
  const r3 = await playSession({});
  check("L-3 round 3 (started from #ordAgain) is the words 11–15", JSON.stringify([...new Set(r3.cards.filter(c => c.word).map(c => c.word))].sort()) === JSON.stringify(ALL_IDS.slice(10, 15).slice().sort()), kindSeq(r3));
  check("L-3 after round 3: no #ordAgain, p.ord-end-rest says Godt gået – du er færdig for i dag.", !await exists("#ordAgain") && (await txt("p.ord-end-rest")) === "Godt gået – du er færdig for i dag.", await txt("#ordEnd"));
  await tap("#ordExit", 250);
  const rest = async () => ({ rest: await vis("#ordRest"), t: await txt("#ordRest"), go: await vis("#ordGo"), line: await vis("#ordGoLine") });
  let r = await rest();
  check("L-3 the rest state: Godt gået – du er færdig for i dag. and Næste gentagelse: i morgen., no Øv nu, no start line", r.rest && r.t.includes("Godt gået – du er færdig for i dag.") && r.t.includes("Næste gentagelse: i morgen.") && !r.go && !r.line, r);
  await reload();
  r = await rest();
  check("L-3 a reload on T keeps the rest state", r.rest && !r.go && r.t.includes("Næste gentagelse: i morgen."), r);
}

// ── L-4 a word is not offered before its due day (AC-3) ──────────────────────────────────────────────────
{
  const seed = seedP({ hyggelig: mk({ box: 2, due: T3, seen: T, last: T, run: 1 }) });
  for (const day of [T, T1, T2]) {
    await load(seed, { today: day });
    const pl = await plan(await stored(), day);
    check(`L-4 on ${day} the box-2 word due ${T3} is in no plan`, !pl.reviews.includes("hyggelig") && !pl.fresh.includes("hyggelig"), pl);
  }
  await load(seed, { today: T1 }); await goTap();
  const bad = [];
  const l1 = await playSession({ onMatch: async (c, log, t) => { if (t.da.some(x => x.w === "hyggelig")) bad.push("match"); } });
  if (l1.cards.some(c => c.word === "hyggelig")) bad.push("card");
  check("L-4 a whole session on T+1 never names hyggelig (no card, no Match par tile)", bad.length === 0 && l1.cards.length === 11, bad);
  await load(seed, { today: T3 });
  const pl3 = await plan(await stored(), T3);
  check("L-4 on T+3 it is the first review", pl3.reviews[0] === "hyggelig", pl3.reviews);
  await goTap();
  const l3 = await playSession({ onCard: async (c, log) => { if (log.cards.length === 3) return "stop"; } });
  check("L-4 on T+3 its first card is a Hør og vælg (box 2: no Mød ordet), then the new words start with Mød ordet", l3.cards[0].kind === "hear" && l3.cards[0].word === "hyggelig" && l3.cards[1].kind === "meet" && l3.cards[1].word === "laenge", kindSeq(l3));
}

// ── L-5 a mistake comes back, the Fejl pile (AC-4, AC-5, AC-11) ───────────────────────────────────────────
{
  await load(); await goTap();
  let weekendDots = null;
  const log = await playSession({
    hear: c => ({ right: c.word !== "weekend", via: "tap", pick: "first" }),
    onSheet: async (c, info) => { if (c.kind === "hear" && c.word === "weekend") weekendDots = { on: await count('.ord-dots[data-word="weekend"] .ord-dot.on'), dots: await count('.ord-dots[data-word="weekend"] .ord-dot'), t: await txt('.ord-dots[data-word="weekend"] .ord-dots-t') }; },
  });
  const mi = log.cards.findIndex(c => c.kind === "hear" && c.word === "weekend");
  check("L-5 the missed word comes back as the PD3-12 retry Match par two cards later", mi >= 0 && log.cards[mi + 3] && log.cards[mi + 3].kind === "match" && log.cards[mi + 3].retry === true, kindSeq(log));
  check("L-5 the wrong sheet shows 0 of 3 dots filled", weekendDots && weekendDots.dots === 3 && weekendDots.on === 0 && weekendDots.t === "0 af 3 rigtige i træk", weekendDots);
  const st = await stored();
  check("L-5 weekend is {box 0, due T+1, fejl T, run 0} even after the retry and the final Match par were answered right", st.items.weekend && JSON.stringify(sub(st.items.weekend, ["box", "due", "fejl", "run"])) === JSON.stringify({ box: 0, due: T1, fejl: T, run: 0 }), st.items.weekend);
  const raw = await lsGet(KEY);
  await load({ [KEY]: raw }, { today: T1 });
  const pl = await plan(await stored(), T1);
  check("L-5 on T+1 the start line says 5 reviews; the reviews end with weekend (due T+1 and unfixed mistake: Fejl pile, after the other due words)", /^5 at gentage · 5 nye · ca\. \d+ min\.$/.test(await goLine()) && JSON.stringify(pl.reviews) === JSON.stringify(["laenge", "hyggelig", "glaede_sig_til", "ferie", "weekend"]), [await goLine(), pl.reviews]);
  check("L-5 a mistake from T whose only right answer was the retry on T is still in the pile on T+1 (listed last)", pl.reviews[pl.reviews.length - 1] === "weekend");
  await goTap();
  const l = await playSession({});
  const meets = l.cards.filter(c => c.kind === "meet").slice(0, 5).map(c => c.word);
  const iMeetW = l.cards.findIndex(c => c.kind === "meet" && c.word === "weekend"), iHearW = l.cards.findIndex(c => c.kind === "hear" && c.word === "weekend");
  check("L-5 in the review chunk weekend's Mød ordet is the last Mød ordet card and its Hør og vælg comes after it", JSON.stringify(meets) === JSON.stringify(pl.reviews) && iMeetW === 4 && iHearW > iMeetW, kindSeq(l).slice(0, 12));
  check("L-5 the new round (words 6–10) follows the review chunk of 11 cards", l.cards[11] && l.cards[11].kind === "meet" && l.cards[11].word === ALL_IDS[5] && l.cards.length === 22, kindSeq(l).slice(10, 14));
  const st2 = await stored();
  check("L-5 answering weekend right on T+1 clears the mistake: fejl null, box 1, due T+2", st2.items.weekend.fejl === null && st2.items.weekend.box === 1 && st2.items.weekend.due === T2, st2.items.weekend);
}

// ── L-6 boxes, slow answers, Kan udenad (AC-2, AC-11, AC-12) ──────────────────────────────────────────────
{
  let o = await firstAnswer({ laenge: mk({ box: 3, run: 1, step: 1 }) });
  check("L-6 box 3 right: box 4, due T+14, run + 1", o.word === "laenge" && o.st.items.laenge.box === 4 && o.st.items.laenge.due === addDays(T, 14) && o.st.items.laenge.run === 2 && !o.slow, o.st && o.st.items.laenge);
  o = await firstAnswer({ laenge: mk({ box: 6, step: 1 }) });
  check("L-6 box 6 right: stays 6, due T+60", o.st.items.laenge.box === 6 && o.st.items.laenge.due === addDays(T, 60), o.st && o.st.items.laenge);
  o = await firstAnswer({ laenge: mk({ box: 3, run: 1, step: 1 }) }, { slowMs: 0 });
  check("L-6 box 3 right but slow: box 3, due T+7, run unchanged, the slow note on the sheet", o.st.items.laenge.box === 3 && o.st.items.laenge.due === addDays(T, 7) && o.st.items.laenge.run === 1 && /^Rigtigt, men langsomt/.test(o.slow || ""), [o.st && o.st.items.laenge, o.slow]);
  o = await firstAnswer({ laenge: mk({ box: 2, run: 2, step: 5, rs: 5 }) });
  check("L-6 run 2 right, typed (step 5): the sheet says Kan udenad and shows 3 filled dots", o.kind === "fill" && o.dotsT === "Kan udenad" && o.on === 3, o);
  await toStart();
  await tap("#ordList summary", 150);
  check("L-6 the list marks it Kan udenad (box 3, typed right)", await ev(`(() => { const l = document.querySelector('#ordList tr[data-word="laenge"]'); return !!l.querySelector(".ord-li-known") && l.querySelector(".ord-li-known").textContent.trim() === "Kan udenad" && l.querySelector(".ord-li-box").textContent.trim() === "Kasse 3"; })()`));
  o = await firstAnswer({ laenge: mk({ box: 2, run: 2, step: 1 }) });
  check("L-6 twin: run 2 right on step 1 (a pick, not typed): 3 filled dots and 3 af 3 – nu mangler en skriveøvelse, not Kan udenad", o.kind === "hear" && o.on === 3 && o.dotsT === "3 af 3 – nu mangler en skriveøvelse", o);
}

// ── L-7 exercises by box (AC-8; PD3-14: box-3 words with no step derive step 3 and get Byg sætningen) ──────────────
{
  const five = ["laenge", "hyggelig", "weekend", "glaede_sig_til", "ferie"];
  await load(seedP({ laenge: mk({ box: 1 }), hyggelig: mk({ box: 1 }), weekend: mk({ box: 3 }), glaede_sig_til: mk({ box: 3 }), ferie: mk({ box: 3 }) }));
  check("L-7 start line: 5 at gentage · 5 nye", /^5 at gentage · 5 nye · ca\. \d+ min\.$/.test(await goLine()), await goLine());
  await goTap();
  const l = await playSession({ onCard: async (c, log) => { if (log.cards.length === 8) return "stop"; } });
  const mid = l.cards.slice(2, 7);
  check("L-7 two Mød ordet cards (the box-1 words), then 2 Hør og vælg (box 1) and 3 Byg sætningen (box 3, derived step 3, no senses) in any order, no Match par (only 2 words have eff ≤ 2), then the new round",
    JSON.stringify(l.cards.slice(0, 2).map(c => c.kind + ":" + c.word)) === JSON.stringify(["meet:laenge", "meet:hyggelig"])
    && JSON.stringify(mid.map(c => c.word).sort()) === JSON.stringify(five.slice().sort())
    && mid.filter(c => c.kind === "hear").map(c => c.word).sort().join() === "hyggelig,laenge" && mid.filter(c => c.kind === "build").map(c => c.word).sort().join() === "ferie,glaede_sig_til,weekend"
    && !l.cards.some(c => c.kind === "match") && l.cards[7].kind === "meet" && l.cards[7].word === ALL_IDS[5], kindSeq(l));
}

// ── L-8 caps, the safety valve, start line, plan edges (AC-5, AC-6, AC-7, AC-9) ───────────────────────────
{
  const seen = id => mk({ box: 1, due: T1, run: 1, seen: T, last: T });
  await load(seedP(Object.fromEntries(ALL_IDS.slice(0, 10).map(id => [id, seen(id)]))));
  check("L-8 10 words first graded on T: 5 new are offered, Runde 3 af 3", await goLine() === "0 at gentage · 5 nye · ca. 4 min." && await txt("#ordRound") === "Runde 3 af 3 med nye ord i dag", [await goLine(), await txt("#ordRound")]);
  await load(seedP(Object.fromEntries(ALL_IDS.slice(0, 15).map(id => [id, seen(id)]))));
  check("L-8 15 words first graded on T: the rest state, no new words", await vis("#ordRest") && !await vis("#ordGo"));
  await load(seedP(Object.fromEntries(ALL_IDS.slice(0, 15).map(id => [id, mk({ box: 1, due: T })]))));
  check("L-8 15 words in box 1 due on T with 2 unseen: 10 now (20 questions), the new ones wait: 10 at gentage · 0 nye · ca. 3 min.", await goLine() === "10 at gentage · 0 nye · ca. 3 min.", await goLine());
  const xs = n => Array.from({ length: n }, (_, i) => "x" + i), ids = xs(130);
  const due = n => Object.fromEntries(xs(n).map(id => [id, mk({ box: 1, due: T })]));
  const P = items => ({ v: 1, items });
  const cap = async items => (await plan(P(items), T, ids)).cap;
  check("L-8 valve: 60 due → cap 15; 61 → 5; 100 → 5; 101 → 0", await cap(due(60)) === 15 && await cap(due(61)) === 5 && await cap(due(100)) === 5 && await cap(due(101)) === 0, [await cap(due(60)), await cap(due(61)), await cap(due(100)), await cap(due(101))]);
  const mixed = { ...Object.fromEntries(xs(30).map(id => [id, mk({ box: 1, due: addDays(T, 3), last: T })])), ...Object.fromEntries(xs(61).slice(30).map(id => [id, mk({ box: 1, due: T })])) };
  check("L-8 valve: 61 due of which 30 already reviewed today (31 still due) → cap 5", await cap(mixed) === 5, await cap(mixed));
  const p21 = await plan(P(Object.fromEntries(xs(21).map(id => [id, mk({ box: 2, due: T })]))), T, ids);
  check("L-8 21 due: no new words, 20 reviews in the session", p21.fresh.length === 0 && p21.reviews.length === 20, [p21.fresh.length, p21.reviews.length]);
  const p0 = await plan(P({}), T);
  check("L-8 an empty progress: 5 new words in lesson order, 4 minutes, round 1 of 3", JSON.stringify(p0.fresh) === JSON.stringify(IDS) && p0.reviews.length === 0 && p0.minutes === 4 && p0.round === 1 && p0.rounds === 3, p0);
  const rv = async items => (await plan(P(items), T)).reviews;
  const d = n => addDays(T, n);
  check("L-8 edges: a mistake from T−7 is in the pile, one from T−8 is not (still due if its due day passed)",
    JSON.stringify(await rv({ laenge: mk({ fejl: d(-7), due: d(5), last: d(-7) }) })) === '["laenge"]' && JSON.stringify(await rv({ laenge: mk({ fejl: d(-8), due: d(5), last: d(-8) }) })) === "[]"
    && JSON.stringify(await rv({ laenge: mk({ fejl: d(-8), due: d(-7), last: d(-8) }) })) === '["laenge"]');
  check("L-8 edges: the pile is ordered by mistake date, then lesson order", JSON.stringify(await rv({ laenge: mk({ fejl: d(-2), due: d(5) }), weekend: mk({ fejl: d(-5), due: d(5) }) })) === '["weekend","laenge"]'
    && JSON.stringify(await rv({ weekend: mk({ fejl: d(-3), due: d(5) }), laenge: mk({ fejl: d(-3), due: d(5) }) })) === '["laenge","weekend"]');
  check("L-8 edges: a record with a bad due date sorts first among the due words", (await rv({ laenge: mk({ due: d(-3) }), hyggelig: mk({ due: "bad" }) }))[0] === "hyggelig", await rv({ laenge: mk({ due: d(-3) }), hyggelig: mk({ due: "bad" }) }));
  check("L-8 edges: an unknown id with a nearer due date does not change nextDue", (await plan(P({ laenge: mk({ due: d(5) }), zzz: mk({ due: d(1) }) }), T)).nextDue === d(5));
  check("L-8 edges: a word graded on T is never in a plan on T", (await plan(P({ laenge: mk({ due: d(-1), last: T, seen: T }) }), T)).reviews.length === 0 && !(await plan(P({ laenge: mk({ due: d(-1), last: T, seen: T }) }), T)).fresh.includes("laenge"));
}

// ── L-9 old and broken stored values (AC-10) ──────────────────────────────────────────────────────────────
{
  const BIG = `{"v":1,"items":{"laenge":null,"hyggelig":{"box":"3"},"weekend":{"box":9,"due":"2026-13-45"},"__proto__":{"box":1},"zzz":{"box":2,"x":1}}}`;
  const V2 = `{"v":2,"items":{"laenge":{"box":1,"due":"${T}","foo":1}}}`;
  const seeds = [["garbage", "garbage"], ["[]", "[]"], ["v1 only", `{"v":1}`], ["mixed bad items", BIG], ["future v2", V2]];
  for (const [name, seed] of seeds) {
    const e0 = consoleErrors.length;
    await load({ [KEY]: seed });
    const rendered = await vis("#ordGo") && /^\d+ at gentage · \d+ nye · ca\. \d+ min\.$/.test(await goLine());
    await goTap();
    let word = null;
    await playSession({ onSheet: async (c, info) => { if (c.kind !== "meet" && c.kind !== "match") { word = c.word; return "stop"; } } });
    const st = await stored(), it = st && st.items;
    let ok = rendered && it && !Object.prototype.hasOwnProperty.call(it, "__proto__") && !Object.keys(it).includes("constructor") && !!it[word];
    if (name === "mixed bad items") ok = ok && it.zzz && it.zzz.box === 2 && it.zzz.x === 1 && !it.laenge && it.hyggelig && it.weekend && (word === "hyggelig" ? it.hyggelig.box === 3 || it.hyggelig.box === 4 || it.hyggelig.box === 0 : it.hyggelig.box === 3 && it.hyggelig.due === null) && (word === "weekend" ? it.weekend.box === 6 || it.weekend.box === 0 : it.weekend.box === 6 && it.weekend.due === null);
    if (name === "future v2") ok = ok && it.laenge.foo === 1;
    check(`L-9 ${name}: no console error, the start screen renders, a session starts and the first answer is saved`, ok && consoleErrors.length === e0, [rendered, word, consoleErrors.slice(e0, e0 + 2), it && Object.keys(it)]);
    if (name === "garbage") {
      check("L-9 garbage: the broken text was copied to pd3-ord:progress:v1.bak before the first write", await lsGet(KEY + ".bak") === "garbage", await lsGet(KEY + ".bak"));
      const before = await lsGet(KEY);
      await reload();
      check("L-9 garbage: a reload keeps the saved progress", await lsGet(KEY) === before && await lsGet(KEY + ".bak") === "garbage" && /^\d+ at gentage/.test(await goLine()), await goLine());
    }
  }
}

// ── L-10 export and import (AC-13) ─────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load(); await goTap(); await playSession({});
  await toStart();
  const lineBefore = await goLine(), stBefore = await stored();
  const ex = await exportNow();
  const blob = await ev(`window.__blobs.length ? window.__blobs[window.__blobs.length - 1].text() : null`);
  let bj = null; try { bj = JSON.parse(blob); } catch { /* checked below */ }
  const same = (a, b) => { try { deepStrictEqual(a, b); return true; } catch { return false; } };
  check("L-10 the download is ord-fraser-fremskridt-2027-01-04.json", ex.name === "ord-fraser-fremskridt-2027-01-04.json" && !!ex.file, ex.name);
  check("L-10 the file and the Blob hold {app, v 1, exported T, progress = the stored value}", ex.json && bj && ex.json.app === "pd3-ord-fraser" && ex.json.v === 1 && ex.json.exported === T && same(ex.json.progress, stBefore) && same(bj, ex.json), ex.json && Object.keys(ex.json));
  check("L-10 #ordIoMsg says Filen er gemt.", await txt("#ordIoMsg") === "Filen er gemt.", await txt("#ordIoMsg"));
  if (ex.file) {
    const keep = path.join(impDir, "export.json"); writeFileSync(keep, readFileSync(ex.file));
    await load({});
    await setFile("#ordImportFile", keep);
    const stAfter = await stored();
    check("L-10 importing it in a browser with nothing stored restores the same items and the same start line, Importeret: 5 ord opdateret.", stAfter && same(stAfter.items, stBefore.items) && await goLine() === lineBefore && await txt("#ordIoMsg") === "Importeret: 5 ord opdateret.", [await txt("#ordIoMsg"), await goLine(), lineBefore]);
    // merge: the newer last wins
    const old = { app: "pd3-ord-fraser", v: 1, exported: T, progress: { v: 1, items: { laenge: mk({ box: 1, last: "2026-12-20", due: "2026-12-21" }) } } };
    writeFileSync(path.join(impDir, "old.json"), JSON.stringify(old));
    await load(seedP({ laenge: mk({ box: 2, last: T, due: T3, seen: T }) }));
    await setFile("#ordImportFile", path.join(impDir, "old.json"));
    check("L-10 merge: an import whose word has an earlier last does not replace the newer stored one (box 2 kept)", (await stored()).items.laenge.box === 2 && /^Importeret: 0 ord/.test(await txt("#ordIoMsg")), [(await stored()).items.laenge, await txt("#ordIoMsg")]);
  }
  for (const [name, body] of [["not JSON", "this is not json"], ["no items", `{"foo":1}`], ["items is an array", `{"items":[]}`]]) {
    writeFileSync(path.join(impDir, "bad.json"), body);
    for (const stored0 of [null, "garbage"]) {
      await load(stored0 === null ? {} : { [KEY]: stored0 });
      const raw0 = await lsGet(KEY);
      await setFile("#ordImportFile", path.join(impDir, "bad.json"));
      check(`L-10 ${name}${stored0 ? " (stored value is garbage)" : ""}: Filen kunne ikke læses. Intet er ændret., stored value untouched, no .bak`, await txt("#ordIoMsg") === "Filen kunne ikke læses. Intet er ændret." && await lsGet(KEY) === raw0 && await lsGet(KEY + ".bak") === null, [await txt("#ordIoMsg"), await lsGet(KEY + ".bak")]);
    }
  }
  check("L-10 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── L-11 the list in the other language, in place (AC-12, AC-20) ───────────────────────────────────────────
{
  await load(seedP({ forstaa: mk({ box: 2, due: addDays(T, 15), last: addDays(T, -5) }), sidst: mk({ box: 1, due: T1, last: T }) }));
  await tap("#ordList summary", 150);
  const row = id => ev(`(() => { const l = document.querySelector('#ordList tr[data-word="${id}"]'); return { box: l.querySelector(".ord-li-box").textContent.trim(), due: l.querySelector(".ord-li-due").textContent.trim() }; })()`);
  const f1 = await row("forstaa"), s1 = await row("sidst");
  check("L-11 a box-2 word due 19 Jan reads Kasse 2 and 19. jan; a word due tomorrow reads i morgen", f1.box === "Kasse 2" && f1.due === "19. jan" && s1.due === "i morgen", [f1, s1]);
  await ev(`window.__mark = 1; 1`);
  await tap(".langbtn", 250);
  const f2 = await row("forstaa"), s2 = await row("sidst");
  check("L-11 .langbtn: the line reads … to review · … new · about … min, rows read Box 2 and tomorrow, list still open, no reload", /^\d+ to review · \d+ new · about \d+ min$/.test(await goLine()) && f2.box === "Box 2" && f2.due === "19 Jan" && s2.due === "tomorrow" && await ev(`document.querySelector("#ordList").open`) === true && await ev(`window.__mark`) === 1, [await goLine(), f2, s2]);
}

// ── L-12 data v2 and the Brug line (AC-14, AC-15) ──────────────────────────────────────────────────────────
{
  await load();
  check("L-12 ORD.v is 3 or more; the 17 highlights read as in the spec", ORD.v >= 3 && JSON.stringify(ORD.words.map(w => w.ex.da.slice(w.ex.hl[0], w.ex.hl[1]))) === JSON.stringify(ALL_MARKS) && ORD.words.map(w => w.lesson).join() === "1,1,2,2,2,3,4,4,4,4,5,5,5,6,6,6,6", ORD.words.map(w => w.lesson).join());
  await goTap();
  const first = { chunk: await exists(".ord-chunk"), use: await vis(".ord-use"), word: (await card()).word };
  await tap("#ordNext", 200);
  const second = { chunk: await exists(".ord-chunk"), word: (await card()).word };
  check("L-12 the længe card has no Brug line, the hyggelig card has one", first.word === "laenge" && !first.chunk && !first.use && second.word === "hyggelig" && second.chunk, [first, second]);
  await toStart();
}

// ── L-14 the common JS carries the PAGE_KEYS entry (AC-17) ───────────────────────────────────────────────
{
  await load();
  const srcs = await ev(`[...document.scripts].map(s => s.getAttribute("src") || "").filter(x => /(^|\\/)common\\.[0-9a-f]+\\.js$/.test(x))`);
  const text = srcs.map(x => { try { return readFileSync(path.join(siteRoot, x), "utf8"); } catch { return ""; } }).join("\n");
  check("L-14 the common JS bundle named in the page has PAGE_KEYS \"ord-fraser.html\": [] (a sync answer never reloads it, PD3-19)", srcs.length >= 1 && /"ord-fraser\.html":\s*\[\]/.test(text), srcs);
}

// ── L-15 the start screen's top bar is as high as index.html's (AC-18) ─────────────────────────────────────
{
  async function loadOther(file, width, height) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
    await send("Page.navigate", { url: "about:blank" }); await sleep(40);
    await send("Page.navigate", { url: "file://" + path.join(siteRoot, file) });
    await waitFor(`document.readyState === "complete" && !!document.querySelector("header.topbar .langbtn")`, 15000); await sleep(500);
  }
  const m = () => ev(`(() => { const h = document.querySelector("header.topbar").getBoundingClientRect(), l = document.querySelector(".langbtn").getBoundingClientRect(), t = document.querySelector(".themebtn").getBoundingClientRect(); return { h: h.height, langTop: l.top, themeTop: t.top }; })()`);
  for (const [w, h] of [[320, 640], [375, 812]]) {
    await loadOther("index.html", w, h); const a = await m();
    await load({}, { width: w, height: h }); const b = await m();
    check(`L-15 ${w}px: header.topbar on ord-fraser.html is as high as on index.html (±1 px), the language button on the first row`, Math.abs(a.h - b.h) <= 1 && Math.abs(b.langTop - b.themeTop) <= 4 && await noScroll(), [a, b]);
  }
}

// ── L-16 ✕ asks first (AC-19) ───────────────────────────────────────────────────────────────────────────────
{
  await load({}, { width: 375 }); await goTap();
  const c0 = await card();
  await tap("#ordExit", 250);
  check("L-16 ✕ on a card opens dialog#ordConfirm with Stop øvelsen?, Dine svar indtil nu er gemt., focus on Fortsæt øvelsen", await confirmOpen() && await txt("#ordConfirm h2") === "Stop øvelsen?" && (await txt("#ordConfirm")).includes("Dine svar indtil nu er gemt.") && await txt("#ordConfirmStay") === "Fortsæt øvelsen" && await txt("#ordConfirmStop") === "Stop" && await ev(`document.activeElement.id`) === "ordConfirmStay", await ev(`document.activeElement.id`));
  await key("Enter", 200);
  check("L-16 with the dialog open Enter does not advance the card", sameCard(await card(), c0));
  await tap("#ordConfirmStay", 250);
  check("L-16 Fortsæt øvelsen closes it and the same card is still there", !await confirmOpen() && sameCard(await card(), c0), await card());
  await tap("#ordExit", 250); await escKey();
  check("L-16 ✕ then Escape: closed, the same card", !await confirmOpen() && sameCard(await card(), c0) && await vis("#ordCard"), await card());
  await tap("#ordNext", 160); await tap("#ordNext", 160); await tap("#ordNext", 200);
  const c = await card(), cs = await choices();
  await tap(`#ordCard button.ord-choice[data-n="${cs.find(x => x.t === enOf(c.word)).n}"]`, 150);
  await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000); await sleep(450);
  await tap("#ordExit", 250);
  check("L-16 ✕ with the sheet showing opens the confirm; Fortsæt øvelsen leaves the sheet and puts the focus on Fortsæt", await confirmOpen(), null);
  await tap("#ordConfirmStay", 250);
  check("L-16 the sheet is still there, focus on #ordCont", await sheetOpen() && !await confirmOpen() && await ev(`document.activeElement.id`) === "ordCont", await ev(`document.activeElement.id`));
  await tap("#ordExit", 250); await tap("#ordConfirmStop", 250);
  check("L-16 Stop: the start screen, the answer so far is on the list (Kasse 1)", await vis("#ordStart") && !await vis("#ordCard") && !await confirmOpen()
    && await ev(`document.querySelector('#ordList tr[data-word="${c.word}"] .ord-li-box').textContent.trim()`) === "Kasse 1" && /^0 at gentage · 5 nye/.test(await goLine()), [await goLine()]);
  await load({}, { width: 320, height: 640 }); await goTap();
  await tap("#ordExit", 250);
  check("L-16 at 320 px both confirm buttons fit inside the viewport, at least 48 px high, no horizontal scroll", await confirmOpen() && await noScroll() && await ev(`["#ordConfirmStay", "#ordConfirmStop"].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.height >= 47.99 && r.left >= 0 && r.right <= window.innerWidth; })`), [await rect("#ordConfirmStay"), await rect("#ordConfirmStop")]);
  await tap("#ordConfirmStay", 200);
}

// ── L-17 the extra words of a retry Match par are never changed (AC-2, AC-3, AC-6) ─────────────────────────
{
  const seedItems = { weekend: mk({ box: 3, due: T, step: 1 }), sidst: mk({ box: 2, due: addDays(T, 5), step: 2, rs: null }), forstaa: mk({ box: 2, due: addDays(T, 5), step: 2, rs: null }) };
  await load(seedP(seedItems)); await goTap();
  let snap = null;
  await playSession({
    hear: c => ({ right: c.word !== "weekend", via: "tap", pick: "first" }),
    onSheet: async (c, info) => { if (c.kind === "match" && c.retry) { snap = await stored(); return "stop"; } },
  });
  const w = snap && snap.items.weekend;
  check("L-17 after the retry Match par: only weekend changed ({box 0, due T+1, fejl T}, seen still T−10)", !!snap && w && w.box === 0 && w.due === T1 && w.fejl === T && w.seen === addDays(T, -10)
    && JSON.stringify(Object.keys(snap.items).sort()) === JSON.stringify(["forstaa", "sidst", "weekend"]) && deq(snap.items.sidst, seedItems.sidst) && deq(snap.items.forstaa, seedItems.forstaa)
    && Object.values(snap.items).filter(x => x.seen === T).length === 0, snap);
}

// ── L-17b a wrong tap on an extra word of a retry Match par stores nothing and queues no retry (T-1) ──────
{
  const seedItems = { weekend: mk({ box: 3, due: T, step: 1 }), sidst: mk({ box: 2, due: addDays(T, 5), step: 2, rs: null }), forstaa: mk({ box: 2, due: addDays(T, 5), step: 2, rs: null }) };
  await load(seedP(seedItems)); await goTap();
  let snap = null, extra = null;
  const log = await playSession({
    hear: c => ({ right: c.word !== "weekend", via: "tap", pick: "first" }),
    onMatch: async (c, lg, t) => {
      if (!c.retry || extra) return;
      extra = t.da.find(x => x.w !== "weekend").w;
      const other = t.en.find(x => x.w !== extra && x.w !== "weekend").w;
      await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${extra}"]`, 80);
      await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${other}"]`, 80);
      await sleep(350);
    },
    onSheet: async (c) => { if (c.kind === "match" && c.retry) snap = await stored(); },
  });
  const st = await stored();
  check("L-17b a wrong tap on an extra word of the retry Match par: its record is unchanged (or still absent), it is not counted as new", !!snap && !!extra && extra !== "weekend"
    && (seedItems[extra] ? deq(snap.items[extra], seedItems[extra]) : !snap.items[extra]) && snap.items.weekend.w === 1 && snap.items.weekend.n === 2, [extra, snap && snap.items[extra]]);
  check("L-17b and no retry card is queued for it (the only retry Hør og vælg/Match par belongs to weekend)", log.cards.filter(c => c.retry).every(c => c.kind === "match" || c.word === "weekend") && log.cards.filter(c => c.retry && c.kind === "hear" && c.word === extra).length === 0 && !!st, log.cards.filter(c => c.retry));
}

// ── L-18 the date: DST and the local calendar day (AC-2, AC-13) ────────────────────────────────────────────
{
  const DST = "2027-10-30";
  await load(seedP({ hyggelig: mk({ box: 1, due: DST, seen: "2027-10-20", last: "2027-10-29" }) }), { today: DST, tz: "Europe/Copenhagen" }); await goTap();
  let n = 0, checked = null;
  await playSession({ onSheet: async (c) => {
    if (c.kind !== "hear") return;
    n++;
    if (n === 2) { const st = await stored(); checked = { hyg: st.items.hyggelig, fresh: st.items[c.word], word: c.word }; return "stop"; }
  } });
  check("L-18a DST night (Europe/Copenhagen, 2027-10-30): a new word right is due 2027-10-31, a box-1 word right (box 2) is due 2027-11-02", checked && checked.word !== "hyggelig" && checked.fresh.due === "2027-10-31" && checked.hyg.box === 2 && checked.hyg.due === "2027-11-02", checked);
  const utc = new Date().toISOString().slice(0, 10);
  const tz = ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find(z => new Date().toLocaleDateString("sv-SE", { timeZone: z }) !== utc) || "Pacific/Kiritimati";
  await load({}, { today: null, tz });
  await goTap();
  let word = null;
  await playSession({ onSheet: async (c) => { if (c.kind === "hear") { word = c.word; return "stop"; } } });
  const local = await ev(`(() => { const d = new Date(), p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })()`);
  const st = await stored();
  await toStart();
  const ex = await exportNow();
  check(`L-18b ${tz} (no hook): stored last and the export's exported are the page's local date (${local}, UTC ${utc})`, st && st.items[word] && st.items[word].last === local && ex.json && ex.json.exported === local, [st && st.items[word], ex.json && ex.json.exported, local]);
  await send("Emulation.setTimezoneOverride", { timezoneId: "" });
}

// ═══ PD3-14 ladder checks K-1 … K-14 ═══════════════════════════════════════════════════════════════════
const omit = (o, ks) => Object.fromEntries(Object.entries(o).filter(([k]) => !ks.includes(k)));
const derivedStep = box => box >= 3 ? 3 : box;
const noHScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);

// ── K-1 PD3-13 progress with no step or rs (AC-9) ───────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const items = {
    laenge: mk({ box: 0, due: T3, z: "keep" }), hyggelig: mk({ box: 1, due: T3 }), weekend: mk({ box: 2, due: T3, z: { k: 1 } }),
    glaede_sig_til: mk({ box: 3, due: T3, run: 3 }), ferie: mk({ box: 5, due: T3, run: 3 }),
  };
  const o = await firstAnswer(items);
  const st = o.st && o.st.items;
  const lines = [];
  for (const [id, it] of Object.entries(items)) {
    const got = st && st[id];
    if (!got) { lines.push(id + ": missing"); continue; }
    if (got.step !== derivedStep(it.box)) lines.push(`${id}: step ${got.step}`);
    if (got.rs !== null) lines.push(`${id}: rs ${got.rs}`);
    if (!deq(omit(got, ["step", "rs"]), it)) lines.push(`${id}: other fields changed`);
  }
  check("K-1 after one answer every stored PD3-13 item has the derived step (box 0→0, 1→1, 2→2, 3+→3) and rs null, all other fields equal, z kept", !!st && lines.length === 0 && st.laenge.z === "keep" && deq(st.weekend.z, { k: 1 }) && Number.isInteger(st[o.word] && st[o.word].step), lines.concat([o.word]));
  await toStart();
  await tap("#ordList summary", 150);
  check("K-1 the list shows no Kan udenad for the two run-3 words (no typed right answer yet)", await count("#ordList .ord-li-known") === 0 && await count("#ordList tr[data-word]") === 17, await count("#ordList .ord-li-known"));
  check("K-1 the list note carries the new rule: the last right answer in a typing exercise", (await txt("#ordListNote")).includes("det sidste i en skriveøvelse = Kan udenad."), await txt("#ordListNote"));
  const ex = await exportNow();
  const exItems = ex.json && ex.json.progress && ex.json.progress.items;
  check("K-1 the export JSON carries step and rs on every item", !!exItems && Object.values(exItems).every(x => Number.isInteger(x.step) && "rs" in x) && exItems.laenge.step === 0 && exItems.ferie.step === 3, exItems && exItems.laenge);
  if (ex.json) {
    const bare = { ...ex.json, progress: { v: 1, items: Object.fromEntries(Object.entries(exItems).map(([k, v]) => [k, omit(v, ["step", "rs"])])) } };
    writeFileSync(path.join(impDir, "nostep.json"), JSON.stringify(bare));
    await load({});
    await setFile("#ordImportFile", path.join(impDir, "nostep.json"));
    const after = await stored();
    check("K-1 importing a PD3-13 file without step works: Importeret message, the words are stored and plan", await attr("#ordIoMsg", "data-kind") === "ok" && /^Importeret: \d+ ord/.test(await txt("#ordIoMsg")) && !!after && Object.keys(after.items).length === Object.keys(exItems).length && /^\d+ at gentage/.test(await goLine()), [await txt("#ordIoMsg"), await goLine()]);
  }
  check("K-1 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── K-2 the card by effective step (AC-1) ───────────────────────────────────────────────────────────────
{
  await load();
  const bad = [];
  for (const id of ALL_IDS) for (let step = 0; step <= 7; step++) {
    const want = step <= 2 ? "hear" : step === 3 ? (id === "gentage" ? "sense" : "build") : ["build", "fill", "dict", "recall"][step - 4];
    const got = await ev(`window.__ordCardKind(${J(id)}, ${J(mk({ box: 2, step }))})`);
    if (got !== want) bad.push(`${id}@${step}: ${got} ≠ ${want}`);
  }
  check("K-2 __ordCardKind over all 17 ids × steps 0–7: 0–2 hear, 3 sense (gentage) or build, 4 build, 5 fill, 6 dict, 7 recall", bad.length === 0, bad.slice(0, 4));
  check("K-2 __ordEff skips the steps without content: laenge 3→4, gentage 3→3, laenge 7→7, laenge 0→0", await ev(`[window.__ordEff("laenge", 3), window.__ordEff("gentage", 3), window.__ordEff("laenge", 7), window.__ordEff("laenge", 0)].join()`) === "4,3,7,0");
  await load(seedP({ laenge: mk({ box: 2, due: T, step: 4 }), hyggelig: mk({ box: 2, due: T, step: 5 }), weekend: mk({ box: 2, due: T, step: 6 }), ferie: mk({ box: 2, due: T, step: 7 }), gentage: mk({ box: 2, due: T, step: 3 }) }));
  await goTap();
  const l = await playSession({ onCard: async (c, log) => { if (log.cards.length === 6) return "stop"; } });
  const first5 = l.cards.slice(0, 5);
  check("K-2 five words at steps 4, 5, 6, 7, 3 (box 2): the first five cards are exactly build, fill, dict, recall, sense, with no Mød ordet and no Match par before the new round",
    JSON.stringify(first5.map(c => c.kind).sort()) === JSON.stringify(["build", "dict", "fill", "recall", "sense"]) && l.cards[5].kind === "meet" && !l.cards.some(c => c.kind === "match")
    && first5.every(c => ({ laenge: "build", hyggelig: "fill", weekend: "dict", ferie: "recall", gentage: "sense" })[c.word] === c.kind) && first5.every(c => !c.retry), kindSeq(l));
  check("K-2 every card has data-step = its effective step (laenge 4, hyggelig 5, weekend 6, ferie 7, gentage 3)", first5.every(c => c.step === ({ laenge: "4", hyggelig: "5", weekend: "6", ferie: "7", gentage: "3" })[c.word]), first5.map(c => c.word + ":" + c.step));
  await toStart();
}

// ── K-3 Hvilken betydning? (AC-4) ───────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const g = wd("gentage");
  const real = g.senses.filter(x => x.real);
  let c = await solo("gentage", { step: 3, n: 1 });
  const shown = await txt("p.ord-ex"), mark = await txt("p.ord-ex mark"), sp = await spokenAll(), cs = await choices();
  check("K-3 gentage step 3, n 1: kind sense, the sentence is 'Vi håber ikke, at det gentager sig.' with gentager marked, lang da, the English under it", c.kind === "sense" && c.step === "3" && shown === "Vi håber ikke, at det gentager sig." && mark === "gentager" && await attr("p.ord-ex", "lang") === "da" && (await txt(".ord-ex-en")).includes(real[1].ex.en), [c, shown, mark]);
  check("K-3 the sentence is spoken when the card opens (and nothing else)", sp.length === 1 && sp[0].text === shown && sp[0].lang === "da-DK", sp);
  check("K-3 three choices numbered 1–3, with the follow distractor 'Bevæge sig …', each with a Danish and an English line, keys line shown", cs.length === 3 && cs.map(x => x.n).join() === "1,2,3" && cs.some(x => x.t.startsWith("Bevæge sig")) && await count("#ordCard .ord-choice-t[lang=da]") === 3 && await count("#ordCard .ord-choice-en[lang=en]") === 3 && await exists("#ordCard .ord-keys") && /Hvad betyder «gentage» her\?/.test(await txt("p.ord-q")) && await exists("#ordSaySent"), cs);
  const rightN = cs.find(x => x.t === real[1].da).n;
  await key(String(rightN), 150);
  await waitSheet();
  let st = await stored();
  check("K-3 key for '(gentage sig) Ske igen.' is right: stored step 4, rs 3, box 3, run 1", await attr("#ordSheet", "data-result") === "right" && st.items.gentage.step === 4 && st.items.gentage.rs === 3 && st.items.gentage.box === 3 && st.items.gentage.run === 1, st.items.gentage);
  const ans = await txt(".ord-sheet-answer");
  check("K-3 the sheet's biggest line is the right Danish definition, a dash and the English one", ans.includes("(gentage sig) Ske igen.") && ans.includes("To happen again; to recur.") && /–|—/.test(ans), ans);
  c = await solo("gentage", { step: 3, n: 0 });
  const cs0 = await choices();
  check("K-3 with n 0 the sentence is 'Hun gentog spørgsmålet.'", await txt("p.ord-ex") === "Hun gentog spørgsmålet." && await txt("p.ord-ex mark") === "gentog", await txt("p.ord-ex"));
  await tap(`#ordCard button.ord-choice[data-n="${cs0.find(x => x.t === real[0].da).n}"]`, 150);
  await waitSheet();
  check("K-3 a tap on 'Gøre eller sige noget igen.' is right too", await attr("#ordSheet", "data-result") === "right", await attr("#ordSheet", "data-result"));
  c = await solo("gentage", { step: 3, n: 1 });
  const cs2 = await choices(); const wrongN = cs2.find(x => x.t !== real[1].da).n;
  await tap(`#ordCard button.ord-choice[data-n="${wrongN}"]`, 150);
  await waitSheet();
  st = await stored();
  check("K-3 a wrong meaning is wrong: stored box 0, step 1, rs null; the right choice is shown ✓ and the wrong one ✕, all disabled", await attr("#ordSheet", "data-result") === "wrong" && st.items.gentage.box === 0 && st.items.gentage.step === 1 && st.items.gentage.rs === null
    && (await choices()).every(x => x.disabled) && await ev(`document.querySelectorAll('#ordCard button.ord-choice[data-state="right"]').length === 1 && document.querySelectorAll('#ordCard button.ord-choice[data-state="wrong"]').length === 1`), st.items.gentage);
  check("K-3 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── K-4 Byg sætningen (AC-5) ────────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const bad = { card: [], tiles: [], right: [], spoken: [], wrong: [], wrongEn: [] };
  for (const id of ALL_IDS) {
    const w = wd(id), b = w.build[1 % w.build.length];
    const c = await solo(id, { step: 4 }, { width: 375 });
    const bank = await bankTexts(), hs = await ev(`[...document.querySelectorAll("#ordBank button.ord-wt")].map(x => x.getBoundingClientRect().height)`);
    if (!(c.kind === "build" && c.step === "4" && c.word === id)) bad.card.push(id + ":" + JSON.stringify(c));
    if (!(bank.length === b.tiles.length + 2 && JSON.stringify(bank.slice().sort()) === JSON.stringify([...b.tiles, ...b.traps].sort()) && await txt("p.ord-prompt") === b.en && await attr("p.ord-prompt", "lang") === "en"
      && await count("#ordBuilt button.ord-wt") === 0 && await ev(`document.querySelector("#ordCheck").disabled`) === true)) bad.tiles.push(id + ":" + bank.join("|"));
    if (!hs.every(h => h >= 47.99)) bad.tiles.push(id + ": tile heights " + hs.join());
    if ((await spokenAll()).length !== 0) bad.spoken.push(id + ": spoken before Check");
    for (const t of b.tiles) await tapBank(t);
    const built = await builtTexts();
    const en = await ev(`document.querySelector("#ordCheck").disabled`);
    if (built.join() !== b.tiles.join() || en) bad.right.push(id + ": built " + built.join("|"));
    if ((await spokenAll()).length !== 0) bad.spoken.push(id + ": spoken while building");
    await tap("#ordCheck", 120); await waitSheet();
    const sp = await spokenAll();
    if (await attr("#ordSheet", "data-result") !== "right") bad.right.push(id + ": not right");
    if (!(sp.length === 1 && sp[0].text === b.da)) bad.spoken.push(id + ": " + JSON.stringify(sp.map(x => x.text)));
  }
  check("K-4 each of the 17 words at step 4: a build card, tiles = tokens + 2 traps (the bank's text multiset), the prompt is the phrase's English, the line empty with Tjek disabled", bad.card.length === 0 && bad.tiles.length === 0, bad.card.concat(bad.tiles).slice(0, 3));
  check("K-4 the tiles in key order are right (all 17), and nothing was spoken before Tjek, the phrase after it", bad.right.length === 0 && bad.spoken.length === 0, bad.right.concat(bad.spoken).slice(0, 3));
  // wrong order of the right tiles: the rule line, in Danish and in English
  for (const [lang, li] of [["da", 0], ["en", 1]]) {
    const badW = [];
    for (const id of ALL_IDS) {
      const w = wd(id), b = w.build[1 % w.build.length];
      if (lang === "en" && !["taenke_over", "weekend", "forstaa", "laenge", "mene"].includes(id)) continue;
      await solo(id, { step: 4 }, { width: 375, lang });
      for (const t of swap01(b.tiles)) await tapBank(t);
      await tap("#ordCheck", 120); await waitSheet();
      const r = await sheetRead(), sp = await spokenAll();
      const typed = swap01(b.tiles).join(" ");
      if (!(r.result === "wrong" && r.answer === b.da && r.rule === RULE[b.rule][li] && r.trap === null && r.typed && r.typed.includes(typed) && sp.length === 1 && sp[0].text === b.da)) badW.push(id + ": " + JSON.stringify(r));
    }
    check(`K-4 swapped first two tiles → wrong${lang === "en" ? " (English mode: the rule line is English)" : ""}: the sheet shows the right sentence, 'Du byggede …', the rule line of the key's rule, no trap line, and speaks the phrase`, badW.length === 0, badW.slice(0, 2));
  }
  // taking tiles back
  await solo("laenge", { step: 4 }, { width: 375 });
  const b0 = wd("laenge").build[0];
  await tapBank(b0.tiles[0]); await tapBank(b0.tiles[1]);
  const mid = [await builtTexts(), (await bankTexts()).length];
  await tap("#ordBuilt button.ord-wt", 100);
  const back = [await builtTexts(), await bankTexts()];
  check("K-4 a tap on a placed tile sends it back to the bank", mid[0].join() === b0.tiles.slice(0, 2).join() && mid[1] === b0.tiles.length && back[0].join() === b0.tiles[1] && back[1].length === b0.tiles.length + 1 && back[1].includes(b0.tiles[0]), { mid, back });
  // accept order
  await solo("taenke_over", { step: 4 }, { width: 375 });
  const acc = wd("taenke_over").build[0].accept[0];
  for (const t of acc) await tapBank(t === "jeg" ? "jeg" : t);
  await tap("#ordCheck", 120); await waitSheet();
  check("K-4 taenke_over with the accept order 'Jeg har ikke tænkt over det' is right", await attr("#ordSheet", "data-result") === "right", [acc, await builtTexts()]);
  // traps
  await solo("langsom", { step: 4 }, { width: 375 });
  let b = wd("langsom").build[0];
  for (const t of b.tiles) await tapBank(t);
  await tapBank("mere");
  await tap("#ordCheck", 120); await waitSheet();
  let r = await sheetRead();
  check("K-4 langsom, the right order plus the trap 'mere': wrong, .ord-trap names «mere», .ord-trapwhy reads 'Ikke mere langsom.', no rule line", r.result === "wrong" && r.trap === "«mere» hører ikke til her." && (r.trapwhy || "").includes("Ikke mere langsom.") && r.rule === null && r.answer === b.da, r);
  await solo("forstaa", { step: 4 }, { width: 375 });
  b = wd("forstaa").build[0];
  for (const t of b.tiles) await tapBank(t);
  await tapBank("har");
  await tap("#ordCheck", 120); await waitSheet();
  r = await sheetRead();
  check("K-4 forstaa with the trap 'har': .ord-trap shows, no .ord-trapwhy, no rule line", r.result === "wrong" && r.trap === "«har» hører ikke til her." && r.trapwhy === null && r.rule === null, r);
  await solo("langsom", { step: 4 }, { width: 375, lang: "en" });
  b = wd("langsom").build[0];
  for (const t of b.tiles) await tapBank(t);
  await tapBank("langsom");
  await tap("#ordCheck", 120); await waitSheet();
  r = await sheetRead();
  check("K-4 English mode: the trap line and the tip are English", r.trap === "“langsom” does not belong here." && (r.trapwhy || "").includes("Not mere langsom."), r);
  // too few tiles: neither rule nor trap
  await solo("laenge", { step: 4 }, { width: 375 });
  await tapBank(wd("laenge").build[0].tiles[0]);
  await tap("#ordCheck", 120); await waitSheet();
  r = await sheetRead();
  check("K-4 too few tiles: wrong, the right sentence and 'Du byggede', neither rule nor trap line", r.result === "wrong" && r.rule === null && r.trap === null && !!r.typed && r.answer === wd("laenge").build[0].da, r);
  // the retry
  await solo("laenge", { step: 4 }, { width: 375 });
  const l = await playSession({ build: () => ({ right: false }), onCard: async (c, log) => { if (log.cards.length === 4) return "stop"; } });
  const r3 = l.cards[3];
  check("K-4 wrong build → the retry card is hear (step 4 → 2) as the third card after it, marked Igen", !!r3 && r3.kind === "hear" && r3.word === "laenge" && r3.retry === true && r3.step === "2" && l.cards[0].kind === "build" && l.cards.slice(1, 3).every(c => c.kind === "meet") && await exists("#ordCard .ord-again"), kindSeq(l));
  await toStart();
  check("K-4 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── K-5 Udfyld (AC-6) ───────────────────────────────────────────────────────────────────────────────────
{
  const cases = [["  FERIEN ", "right"], ["erien", "right"], ["ferein", "almost"], ["ferie", "almost"], ["sommer", "wrong"]];
  const got = [];
  let gap = null, spokenAfter = [], fillOk = true;
  for (const [text, want] of cases) {
    const c = await solo("ferie", { step: 5 });
    if (!gap) { gap = await txt(".ord-gap"); fillOk = c.kind === "fill" && c.step === "5" && await exists("#ordCard .ord-ex-en") && /Skriv det manglende ord\./.test(await txt("p.ord-q")); }
    await typeIn(text);
    await tap("#ordCheck", 120); await waitSheet();
    got.push([text, await attr("#ordSheet", "data-result")]);
    spokenAfter.push((await spokenAll()).length);
  }
  check("K-5 ferie step 5: a fill card, the gap shows 'f…', the English sentence follows", fillOk && gap === "f…", gap);
  check("K-5 '  FERIEN ' and 'erien' are right, 'ferein' and 'ferie' are almost, 'sommer' is wrong", JSON.stringify(got) === JSON.stringify(cases), got);
  check("K-5 nothing is spoken on the fill card, before or after Tjek", spokenAfter.every(n => n === 0), spokenAfter);
  const sheet = await sheetRead();
  check("K-5 the fill sheet: the biggest line is the sentence with the answer in mark, then 'Du skrev «sommer».'", /ferien/.test(sheet.answer) && await exists(".ord-sheet-answer mark") && sheet.typed === "Du skrev «sommer».", sheet);
}

// ── K-6 Hør og skriv (AC-6, AC-2) ───────────────────────────────────────────────────────────────────────
{
  const seed = { step: 6, rs: 4, run: 1 };
  let c = await solo("glaede_sig_til", seed);
  const sp0 = await spokenAll();
  check("K-6 glaede_sig_til step 6: a dict card that speaks 'glæde sig til' when it opens, with the speaker and slow buttons", c.kind === "dict" && c.step === "6" && sp0.length === 1 && sp0[0].text === "glæde sig til" && await vis("#ordSay") && await vis("#ordSlow") && /Skriv det ord, du hører\./.test(await txt("p.ord-q")), [c, sp0]);
  await typeIn("glaede sig til");
  await tap("#ordCheck", 120); await waitSheet();
  const r = await sheetRead(), st = await stored(), it = st.items.glaede_sig_til;
  check("K-6 'glaede sig til' is almost: data-result almost, the header Næsten, the typed line and the almost note shown", r.result === "almost" && /Næsten/.test(r.h) && r.typed === "Du skrev «glaede sig til»." && /Næsten rigtigt/.test(r.almost || "") && /glæde sig til/.test(r.answer), r);
  check("K-6 almost stores no move: box, run, step and rs unchanged, due T + max(1, INT[box])", it.box === 2 && it.run === 1 && it.step === 6 && it.rs === 4 && it.due === addDays(T, Math.max(1, INT[2])) && it.fejl === null, it);
  const cases = [["at glæde sig til", "right"], ["glæd sig til", "almost"], ["glæde sig", "wrong"]];
  const got = [];
  for (const [text] of cases) { await solo("glaede_sig_til", seed); await typeIn(text); await tap("#ordCheck", 120); await waitSheet(); got.push([text, await attr("#ordSheet", "data-result")]); }
  check("K-6 'at glæde sig til' is right, 'glæd sig til' is almost, 'glæde sig' is wrong", JSON.stringify(got) === JSON.stringify(cases), got);
}

// ── K-7 Sig det / skriv det (AC-6) ──────────────────────────────────────────────────────────────────────
{
  const mene = wd("mene");
  let c = await solo("mene", { step: 7 });
  check("K-7 mene step 7: a recall card whose prompt is the English, nothing spoken, no sentence, no forms", c.kind === "recall" && c.step === "7" && await txt("p.ord-prompt") === mene.en && await attr("p.ord-prompt", "lang") === "en" && (await spokenAll()).length === 0 && !await exists("#ordCard .ord-ex") && !await exists("#ordCard .ord-forms") && /Skriv det på dansk:/.test(await txt("p.ord-q")), [c, await txt("p.ord-prompt")]);
  await typeIn("Mene.");
  await tap("#ordCheck", 120); await waitSheet();
  const sp = await spokenAll();
  check("K-7 'Mene.' is right, and 'at mene' is spoken only after Tjek", await attr("#ordSheet", "data-result") === "right" && sp.length === 1 && sp[0].text === "at mene", sp);
  await solo("mene", { step: 7 });
  await tap("#ordDunno", 120); await waitSheet();
  const r = await sheetRead(), spd = await spokenAll();
  check("K-7 Jeg ved det ikke is wrong, with no 'Du skrev' line, and speaks the word like Tjek", r.result === "wrong" && r.typed === null && /mene/.test(r.answer) && spd.length === 1 && spd[0].text === "at mene", [r, spd]);
}

// ── K-8 ladder moves (AC-2, AC-3) ───────────────────────────────────────────────────────────────────────
{
  let o = await firstAnswer({ laenge: mk({ box: 2, due: T, step: 2 }) });
  const stl = o.st.items.laenge;
  check("K-8 laenge at step 2, right: stored step 3 and rs 2, __ordEff 4, so its next card is build (step 3 is skipped: no senses)", o.kind === "hear" && stl.step === 3 && stl.rs === 2 && await ev(`window.__ordEff("laenge", 3)`) === 4 && await ev(`window.__ordCardKind("laenge", ${J(stl)})`) === "build", stl);
  o = await firstAnswer({ laenge: mk({ box: 2, due: T, step: 7, rs: 7 }) });
  check("K-8 step 7, right: stays 7", o.kind === "recall" && o.st.items.laenge.step === 7 && o.st.items.laenge.rs === 7, o.st && o.st.items.laenge);
  // step 5 wrong: step 3, the retry is build at +3, and a right retry stores nothing
  await load(seedP({ laenge: mk({ box: 2, due: T, step: 5, rs: 4 }) })); await goTap();
  let snap1 = null, snap2 = null;
  const l = await playSession({
    typed: c => ({ right: false }),
    onSheet: async (c, info) => { if (!c.retry && !snap1) snap1 = await stored(); else if (c.retry) { snap2 = await stored(); return "stop"; } },
    onCard: async (c, log) => { if (c.retry) log.retryCard = c; },
  });
  check("K-8 step 5 wrong: stored step 3, rs null, box 0; the retry card is build, at +3, marked Igen", !!snap1 && snap1.items.laenge.step === 3 && snap1.items.laenge.rs === null && snap1.items.laenge.box === 0 && l.cards[0].kind === "fill" && l.cards[3] && l.cards[3].kind === "build" && l.cards[3].retry === true && l.cards[3].word === "laenge", kindSeq(l));
  check("K-8 a right answer on the retry leaves the stored item byte-equal to after the first grade", !!snap2 && JSON.stringify(snap2.items.laenge) === JSON.stringify(snap1.items.laenge), [snap1 && snap1.items.laenge, snap2 && snap2.items.laenge]);
  // step 1 wrong: step 0 and the retry Match par as before
  await load(seedP({ laenge: mk({ box: 2, due: T, step: 1 }) })); await goTap();
  const l2 = await playSession({ hear: c => c.word === "laenge" && !c.retry ? { right: false, via: "tap", pick: "first" } : { right: true, via: "tap" } });
  const st2 = await stored();
  check("K-8 step 1 wrong: step 0 (never below), box 0; a step 0–2 wrong still gets the retry Match par three cards later", st2.items.laenge.step === 0 && st2.items.laenge.box === 0 && l2.cards[3] && l2.cards[3].kind === "match" && l2.cards[3].retry === true, [st2.items.laenge, kindSeq(l2).slice(0, 5)]);
  o = await firstAnswer({ laenge: mk({ box: 2, due: T, step: 5, rs: 4 }) }, { slowMs: 0 });
  check("K-8 step 5 right but slow: the step stays 5 and rs stays 4, box stays", o.kind === "fill" && o.st.items.laenge.step === 5 && o.st.items.laenge.rs === 4 && o.st.items.laenge.box === 2 && /^Rigtigt, men langsomt/.test(o.slow || ""), [o.st && o.st.items.laenge, o.slow]);
  await toStart();
}

// ── K-9 Kan udenad needs a typed right answer (AC-8) ────────────────────────────────────────────────────
{
  let o = await firstAnswer({ laenge: mk({ box: 2, due: T, run: 2, step: 5 }) });
  check("K-9 run 2, step 5 (fill) right: the dots read Kan udenad", o.kind === "fill" && o.dotsT === "Kan udenad" && o.on === 3 && o.st.items.laenge.rs === 5, o);
  await toStart(); await tap("#ordList summary", 150);
  check("K-9 and the list badge shows", await exists('#ordList tr[data-word="laenge"] .ord-li-known'));
  o = await firstAnswer({ laenge: mk({ box: 2, due: T, run: 2, step: 4 }) });
  const it = o.st.items.laenge;
  check("K-9 run 2, step 4 (build) right: 3 dots and the typing line, no Kan udenad", o.kind === "build" && o.on === 3 && o.dotsT === "3 af 3 – nu mangler en skriveøvelse" && it.run === 3 && it.rs === 4 && it.step === 5, [o.dotsT, it]);
  await toStart(); await tap("#ordList summary", 150);
  check("K-9 and the list shows no badge", !await exists('#ordList tr[data-word="laenge"] .ord-li-known'));
  o = await firstAnswer({ laenge: { ...it, due: T1 } }, { today: T1 });
  check("K-9 the next day at step 5 right: Kan udenad", o.kind === "fill" && o.dotsT === "Kan udenad" && o.st.items.laenge.rs === 5 && o.st.items.laenge.run === 4, [o.kind, o.dotsT, o.st && o.st.items.laenge]);
  await toStart();
}

// ── K-10 the typed input, the keyboard and the sheet (AC-7) ─────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  for (const [kind, id, step] of [["fill", "ferie", 5], ["dict", "glaede_sig_til", 6], ["recall", "mene", 7]]) for (const h of [667, 812]) {
    const P = `K-10 ${kind} 375×${h}`;
    const c = await solo(id, { step }, { width: 375, height: h });
    const a = await ev(`(() => { const i = document.querySelector("#ordType"); const cs = getComputedStyle(i); return { lang: i.getAttribute("lang"), ac: i.getAttribute("autocapitalize"), acr: i.getAttribute("autocorrect"), sp: i.getAttribute("spellcheck"), auto: i.getAttribute("autocomplete"), ekh: i.getAttribute("enterkeyhint"), type: i.type, fs: parseFloat(cs.fontSize), focused: document.activeElement === i, label: i.getAttribute("aria-label") }; })()`);
    check(`${P}: the input has lang da, autocapitalize off, autocorrect off, spellcheck false, autocomplete off, enterkeyhint done, a font of at least 16 px, an aria-label, and the focus`, c.kind === kind && a.lang === "da" && a.ac === "off" && a.acr === "off" && a.sp === "false" && a.auto === "off" && a.ekh === "done" && a.fs >= 16 && a.focused && a.type === "text" && a.label === "Dit svar", a);
    await key("Enter", 200);
    check(`${P}: Enter on an empty input does nothing`, !await vis("#ordSheet") && await ev(`document.querySelector("#ordCheck").disabled`) === true, null);
    await key("1", 60); await key("2", 60); await key("3", 60); await key("4", 60);
    check(`${P}: keys 1–4 go into the field and pick nothing`, await ev(`document.querySelector("#ordType").value`) === "1234" && !await vis("#ordSheet"), await ev(`document.querySelector("#ordType").value`));
    await clearType(); await typeIn("   ");
    check(`${P}: spaces alone leave Tjek disabled`, await ev(`document.querySelector("#ordCheck").disabled`) === true);
    await clearType(); await typeIn(typedAnswer(kind, id));
    check(`${P}: a typed answer enables Tjek`, await ev(`document.querySelector("#ordCheck").disabled`) === false);
    await key("Enter", 150); await waitSheet();
    const r = await ev(`(() => { const rc = s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom }; }; const i = document.querySelector("#ordType"); const cs = getComputedStyle(i); return { active: document.activeElement && document.activeElement.id, dis: i.disabled, st: i.dataset.state, val: i.value, op: cs.opacity, fill: cs.webkitTextFillColor, color: cs.color, type: rc("#ordType"), top: rc("#ordTop"), sheet: rc("#ordSheet") }; })()`);
    check(`${P}: after Enter the focus is on #ordCont, the input is disabled and shows the answer with data-state right`, r.active === "ordCont" && r.dis === true && r.st === "right" && r.val.length > 0, r);
    check(`${P}: #ordCheck and #ordDunno are hidden`, !await vis("#ordCheck") && !await vis("#ordDunno"));
    check(`${P}: #ordType sits fully between the bottom of #ordTop and the top of #ordSheet`, r.type.t >= r.top.b - 0.5 && r.type.b <= r.sheet.t + 0.5, r);
    check(`${P}: the disabled input stays readable: opacity 1 and the text fill is the text colour`, r.op === "1" && r.fill === r.color, [r.op, r.fill, r.color]);
  }
  await solo("ferie", { step: 5 }, { width: 375, height: 667 });
  await tap("#ordExit", 250);
  check("K-10 ✕ on an unanswered fill card opens the confirm", await confirmOpen());
  await tap("#ordConfirmStay", 250);
  check("K-10 Fortsæt øvelsen on an unanswered fill card puts the focus back on #ordType", !await confirmOpen() && await ev(`document.activeElement && document.activeElement.id`) === "ordType", await ev(`document.activeElement && document.activeElement.id`));
  check("K-10 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── K-10b a keyboard reported by visualViewport (AC-7) ─────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const setVV = (h, top = 0, type = "resize") => ev(`(() => { const v = window.visualViewport; v.height = ${h}; v.offsetTop = ${top}; v.dispatchEvent(new Event(${J(type)})); return 1; })()`);
  await solo("ferie", { step: 5 }, { width: 375, height: 812, fakeVV: true });
  await typeIn("ferien");
  await key("Enter", 150); await waitSheet();
  const geo = () => ev(`(() => { const rc = s => { const r = document.querySelector(s).getBoundingClientRect(); return { t: r.top, b: r.bottom }; }; return { bottom: getComputedStyle(document.querySelector("#ordSheet")).bottom, kb: getComputedStyle(document.documentElement).getPropertyValue("--kb").trim(), type: rc("#ordType"), top: rc("#ordTop"), sheet: rc("#ordSheet") }; })()`);
  const fits = g => g.type.t >= g.top.b - 0.5 && g.type.b <= g.sheet.t + 0.5;
  let g = await geo();
  check("K-10b with no keyboard the sheet's bottom is 0px and the input sits above it", g.bottom === "0px" && fits(g), g);
  await setVV(512); await sleep(350); g = await geo();
  check("K-10b a 300 px keyboard (height 512, resize): the sheet's bottom is 300px and #ordType sits between #ordTop and #ordSheet", g.bottom === "300px" && fits(g), g);
  await setVV(812); await sleep(350); g = await geo();
  check("K-10b the keyboard closes (height 812, resize): bottom 0px and the input still fits", g.bottom === "0px" && fits(g), g);
  await setVV(512, 40, "scroll"); await sleep(350); g = await geo();
  check("K-10b a scroll event with offsetTop 40 and height 512: --kb is 260px", g.kb === "260px", g);
  await setVV(812); await sleep(200);
  check("K-10b no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  // T-1 a pinch-zoomed page is not a keyboard: vv.scale 2 halves vv.height, --kb must stay 0
  await solo("ferie", { step: 5 }, { width: 375, height: 812, fakeVV: true });
  await typeIn("ferien"); await key("Enter", 150); await waitSheet();
  await ev(`(() => { const v = window.visualViewport; v.scale = 2; v.height = 406; v.dispatchEvent(new Event("resize")); return 1; })()`); await sleep(300);
  g = await geo();
  check("K-10b T-1 zoomed page (scale 2, height 406): --kb is 0px, the sheet's bottom is 0px", g.bottom === "0px" && g.kb === "0px", g);
  await ev(`(() => { const v = window.visualViewport; v.scale = 1; v.height = 512; v.dispatchEvent(new Event("resize")); return 1; })()`); await sleep(300);
  g = await geo();
  check("K-10b T-1 back to scale 1 with a 300 px keyboard: bottom 300px", g.bottom === "300px", g);
}

// ── PD3-14 fix round 1: P-1 .. P-7 ─────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  // P-1, P-7: Byg sætningen
  await solo("laenge", { step: 4, n: 0 }, { width: 375, height: 812 });
  const markHid = () => ev(`(() => { const m = document.querySelector(".ord-endmark"); return m.hidden || getComputedStyle(m).display === "none"; })()`);
  check("P-7 the empty line shows no end mark", await markHid() === true);
  const phr = ORD.words.find(w => w.id === "laenge").build[0];
  for (const tk of phr.tiles) await ev(`[...document.querySelectorAll("#ordBank button.ord-wt")].find(b => b.textContent === ${J(tk)}).click()`);
  check("P-7 with tiles placed the end mark shows again (when the phrase has one)", await markHid() === !phr.end);
  await tap("#ordCheck", 200); await waitSheet();
  check("P-1 after the check the Tjek bar is hidden while the sheet is open", await vis(".ord-bar") === false && await vis("#ordCheck") === false);
  // P-6: multi-word hint
  await solo("glaede_sig_til", { step: 5 }, { width: 375, height: 812 });
  check("P-6 'glæder mig til' shows the first letter of each word", await txt(".ord-gap") === "g… m… t…", await txt(".ord-gap"));
  // P-2: a known form of the word, but not the one the gap needs
  await solo("forstaa", { step: 5 }, { width: 375, height: 812 });
  await typeIn("forstå"); await key("Enter", 150); await waitSheet();
  check("P-2 'forstå' for 'forstod': wrong, with one form line (Danish)", await attr("#ordSheet", "data-result") === "wrong" && (await txt(".ord-formnote")) === "«forstå» er en form af ordet, men sætningen skal have en anden form.", await txt(".ord-formnote"));
  await solo("forstaa", { step: 5 }, { width: 375, height: 812, lang: "en" });
  await typeIn("forstå"); await key("Enter", 150); await waitSheet();
  check("P-2 the same line in English", /is a form of the word, but the sentence needs a different form/.test(await txt(".ord-formnote")), await txt(".ord-formnote"));
  await solo("forstaa", { step: 5 }, { width: 375, height: 812 });
  await typeIn("zzzz"); await key("Enter", 150); await waitSheet();
  check("P-2 an unrelated wrong answer gets no form line", !await exists(".ord-formnote"));
  await solo("forstaa", { step: 5 }, { width: 375, height: 812 });
  await typeIn("forstod"); await key("Enter", 150); await waitSheet();
  check("P-2 the right form is right with no form line", await attr("#ordSheet", "data-result") === "right" && !await exists(".ord-formnote"));
  // P-5: a held Enter does not skip the sheet
  await solo("forstaa", { step: 5 }, { width: 375, height: 812 });
  await typeIn("zzzz"); await key("Enter", 150); await waitSheet();
  for (let i = 0; i < 3; i++) await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", autoRepeat: true });
  await sleep(300);
  check("P-5 key-repeat Enter leaves the sheet open on the same card", await sheetOpen() && (await card()).kind === "fill", await card());
  // P-3, P-4: Hvilken betydning?
  await solo("gentage", { step: 3, n: 1 }, { width: 375, height: 812 });
  check("P-3 the English sentence is not shown before the answer; the option English lines are", await vis(".ord-sent .ord-ex-en") === false && await vis(".ord-choice-en") === true);
  const cs = await choices(); const real = ORD.words.find(w => w.id === "gentage").senses;
  const wrongN = cs.find(x => x.t === real.find(s => !s.real).da).n;
  await tap(`#ordCard button.ord-choice[data-n="${wrongN}"]`, 200); await waitSheet();
  const chose = await txt(".ord-chose");
  check("P-4 the wrong sheet says what the pick means not here", /^Du valgte «Bevæge sig .*»: den betydning passer ikke her\.$/.test(chose || ""), chose);
  check("P-3 the English sentence shows once answered (on the card and the sheet)", (await ev(`[...document.querySelectorAll(".ord-ex-en")].filter(e => !e.hidden && e.getClientRects().length).length`)) >= 1);
  check("P-4 answered options wrap: no clamp or hidden overflow", await ev(`[...document.querySelectorAll("#ordCard .ord-choice-body .ord-choice-t")].every(e => getComputedStyle(e).overflow === "visible")`) === true);
  check("fix round 1: no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── K-11 the judge (AC-6) ───────────────────────────────────────────────────────────────────────────────
{
  const J2 = (id, kind, text) => ev(`window.__ordJudge(${J(id)}, ${J(kind)}, ${J(text)})`);
  const table = [
    ["ferie", "fill", "ferien", "right"], ["ferie", "fill", "  FERIEN. ", "right"], ["ferie", "fill", "Ferien!", "right"], ["ferie", "fill", "erien", "right"],
    ["ferie", "fill", "ferein", "almost"], ["ferie", "fill", "feien", "almost"], ["ferie", "fill", "feriien", "almost"], ["ferie", "fill", "feruen", "almost"], ["ferie", "fill", "fe", "wrong"], ["ferie", "fill", "sommer", "wrong"],
    ["glaede_sig_til", "dict", "glaede  sig til", "almost"], ["glaede_sig_til", "dict", "glæde  sig   til", "right"], ["glaede_sig_til", "dict", "glæde sig til?", "right"], ["glaede_sig_til", "dict", "at glæde sig til", "right"], ["glaede_sig_til", "dict", "glæd sig til", "almost"], ["glaede_sig_til", "dict", "glæde til", "wrong"],
    ["forkoelet", "recall", "forkoelet", "almost"], ["forkoelet", "recall", "forkølet", "right"], ["passe_paa", "dict", "passe paa", "almost"], ["passe_paa", "recall", "passe på", "right"],
    ["mene", "recall", "mene", "right"], ["mene", "recall", "mnee", "almost"], ["mene", "recall", "men", "almost"], ["mene", "recall", "at mene", "right"], ["mene", "recall", "mener", "almost"], ["mene", "recall", "mnnn", "wrong"], ["mene", "recall", "me", "wrong"],
    ["vejr", "dict", "vejr", "right"], ["vejr", "dict", "veyr", "almost"], ["vejr", "dict", "ve", "wrong"],
  ];
  const bad = [];
  for (const [id, kind, text, want] of table) { const got = await J2(id, kind, text); if (got !== want) bad.push(`${id}/${kind} ${JSON.stringify(text)}: ${got} ≠ ${want}`); }
  check(`K-11 __ordJudge: ${table.length} cases (case, spaces, final mark, OSA swap and one edit, æ/ae ø/oe å/aa, too far)`, bad.length === 0, bad.slice(0, 4));
  check("K-11 the shortest answers on the page are 4 letters, so 'one edit' always applies from 4 letters up (the under-4 rule has no Unit 1 case)", ORD.words.every(w => w.bare.length >= 4), ORD.words.filter(w => w.bare.length < 4).map(w => w.bare));
}

// ── K-13 no recording: dict becomes recall (AC-1, AC-12) ─────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await load({ ...seedP({ weekend: mk({ box: 2, due: T, step: 6 }) }), "test.nofile": "all" });
  await goTap();
  const c = await card();
  check("K-13 with no recording a step 6 card is recall (data-kind recall, data-step 6), with no speaker buttons", c.kind === "recall" && c.step === "6" && c.word === "weekend" && !await vis("#ordSay"), c);
  await typeIn("weekend");
  await tap("#ordCheck", 120); await waitSheet();
  const st = await stored();
  check("K-13 'weekend' is graded right: stored step 7, rs 6, box 3", await attr("#ordSheet", "data-result") === "right" && st.items.weekend.step === 7 && st.items.weekend.rs === 6 && st.items.weekend.box === 3, st.items.weekend);
  check("K-13 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── K-14 grading gaps (AC-3) ────────────────────────────────────────────────────────────────────────────
{
  await load(seedP({ laenge: mk({ box: 2, due: T, step: 4 }) })); await goTap();
  const l = await playSession({ build: () => ({ right: false }), hear: c => ({ right: !c.retry, via: "tap", pick: "first" }) });
  const retries = l.cards.filter(c => c.retry);
  check("K-14 laenge wrong build → hear retry; wrong on it → no retry Match par is queued (the only retry card is that hear)", retries.length === 1 && retries[0].kind === "hear" && retries[0].word === "laenge", kindSeq(l));
  const st = await stored();
  check("K-14 the later wrong on the retry keeps box 0 and the step at max(0, start − 2) = 2", st.items.laenge.box === 0 && st.items.laenge.step === 2 && st.items.laenge.rs === null, st.items.laenge);
  await load(seedP({ ferie: mk({ box: 2, due: T, step: 5 }), mene: mk({ box: 2, due: T, step: 7 }), glaede_sig_til: mk({ box: 2, due: T, step: 6 }) })); await goTap();
  const l2 = await playSession({
    typed: c => c.retry ? { right: true } : c.word === "ferie" ? { right: false } : c.word === "mene" ? { dunno: true } : { text: "glaede sig til", via: "enter" },
    onEnd: async () => {
      const miss = await txt("ul.ord-end-miss");
      check("K-14 a wrong fill and a Jeg ved det ikke on recall are in the end screen's miss list, a Næsten word is not", !!miss && miss.includes(wd("ferie").da) && miss.includes(wd("mene").da) && !miss.includes(wd("glaede_sig_til").da), miss);
    },
  });
  check("K-14 the Næsten dict card was almost and the session finished", l2.sheets.some(s => s.kind === "dict" && s.result === "almost") && l2.sheets.some(s => s.kind === "fill" && s.result === "wrong") && l2.sheets.some(s => s.kind === "recall" && s.result === "wrong"), l2.sheets.map(s => s.kind + ":" + s.result));
  const stm = await stored();
  check("K-14 the Næsten word kept its box (no fejl) and the two misses went to box 0 with fejl T", stm.items.glaede_sig_til.box === 2 && stm.items.glaede_sig_til.fejl === null && stm.items.ferie.box === 0 && stm.items.ferie.fejl === T && stm.items.mene.box === 0 && stm.items.mene.fejl === T, [stm.items.glaede_sig_til, stm.items.ferie]);
}

// ── K-12 screenshots of every new card and sheet, 375 and 1280, light and dark, and the headings (AC-13) ──
{
  const e0 = consoleErrors.length;
  const bad = [];
  for (const [width, height] of [[375, 812], [1280, 800]]) for (const dark of [false, true]) {
    const T2 = dark ? "dark" : "light", P = `K-12-${width}-${T2}`;
    const ld = { width, height, dark };
    const scroll0 = async name => { if (!await noHScroll()) bad.push(name + " h-scroll"); await ev(`window.scrollTo(0, 0); 1`); await sleep(120); await shot(`${P}-${name}`); };
    let c = await solo("gentage", { step: 3, n: 1 }, ld);
    if (c.kind !== "sense") bad.push("sense card " + c.kind);
    await scroll0("sense");
    const cs = await choices(); const rn = cs.find(x => x.t === wd("gentage").senses[1].da).n;
    await key(String(rn), 150); await waitSheet(); await scroll0("sheet-right");
    c = await solo("taenke_over", { step: 4 }, ld);
    await scroll0("build-empty");
    const b = wd("taenke_over").build[0];
    for (const t of swap01(b.tiles).slice(0, 4)) await tapBank(t);
    await scroll0("build-filled");
    for (const t of swap01(b.tiles).slice(4)) await tapBank(t);
    await tap("#ordCheck", 120); await waitSheet(); await scroll0("sheet-wrong-rule");
    await solo("langsom", { step: 4 }, ld);
    const bl = wd("langsom").build[0];
    for (const t of bl.tiles) await tapBank(t);
    await tapBank("mere");
    await tap("#ordCheck", 120); await waitSheet(); await scroll0("sheet-wrong-trap");
    await solo("ferie", { step: 5 }, ld);
    await scroll0("fill");
    await typeIn("ferein"); await tap("#ordCheck", 120); await waitSheet(); await scroll0("sheet-almost");
    c = await solo("glaede_sig_til", { step: 6 }, ld);
    await scroll0("dict");
    c = await solo("mene", { step: 7 }, ld);
    await scroll0("recall");
  }
  check("K-12 screenshots of sense, build (empty, filled), fill, dict, recall and the right, almost, wrong-rule and wrong-trap sheets at 375×812 and 1280×800, light and dark: no horizontal scroll, no card of the wrong kind", bad.length === 0, bad.slice(0, 4));
  const hb = [];
  for (const [lang, li] of [["da", 0], ["en", 1]]) {
    for (const [kind, id, step] of [["sense", "gentage", 3], ["build", "laenge", 4], ["fill", "ferie", 5], ["dict", "glaede_sig_til", 6], ["recall", "mene", 7]]) {
      const c = await solo(id, { step }, { width: 375, lang });
      if (c.kind !== kind || c.h !== KIND_H[kind][li]) hb.push(`${lang}/${kind}: ${c.kind} "${c.h}"`);
    }
    await ev(`document.querySelector("#ordCard") ? 1 : 0`);
  }
  check("K-12 the heading of each kind in Danish and in English (Hvilken betydning? / Which meaning?, Byg sætningen / Build the sentence, Udfyld / Fill in, Hør og skriv / Hear and write, Sig det / skriv det / Say it / write it)", hb.length === 0, hb);
  check("K-12 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  await toStart();
}

// ── A: voice files (PD3-15a) ──────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const au = ev0 => ev(`(() => { const a = window.__audios[0]; return a ? (${ev0}) : null; })()`);
  const spoken = async () => (await spokenAll()).map(x => x.text);
  const lenge = ORD.words[0];
  await load({}, { audio: true });
  check("A-0 the built data has ORD.audio with a file for every word and its example (Unit 1)", ORD.words.length === 17, null);
  const hasAudio = await ev(`!!window.ORD.audio && typeof window.ORD.audio === "object"`);
  const cover = await ev(`window.ORD.words.every(w => typeof window.ORD.audio[w.da] === "string" && typeof window.ORD.audio[w.ex.da] === "string" && w.build.every(b => typeof window.ORD.audio[b.da] === "string"))`);
  check("A-0 ORD.audio covers every word, example and build phrase", hasAudio && cover === true, [hasAudio, cover]);
  check("A-0 nothing plays before the first tap: no <audio> element yet, nothing spoken", await ev(`window.__audios.length`) === 0 && (await spoken()).length === 0, await ev(`window.__audios.length`));
  const file0 = await ev(`window.ORD.audio[${J(lenge.da)}]`), fileEx = await ev(`window.ORD.audio[${J(lenge.ex.da)}]`);
  await goTap();
  await waitFor(`window.__audios.length === 1`, 3000);
  check("A-1 Mød ordet's auto-speak plays the word's file on one <audio> (preload auto, playsInline), not speechSynthesis", await ev(`window.__audios.length`) === 1
    && await au(`a.src.endsWith(${J(file0)})`) === true && await au(`a.preload`) === "auto" && await au(`a.playsInline`) === true && (await spoken()).length === 0, [await au(`a.src`), file0, await spoken()]);
  check("A-1 the file really starts (not paused, or already ended)", await waitFor(`window.__audios[0].paused === false || window.__audios[0].ended || window.__aev.includes("ended")`, 4000), await ev(`window.__aev`));
  const chained = await waitFor(`window.__audios[0].src.endsWith(${J(fileEx)})`, 15000);
  check("A-1 when the word ends the example sentence follows on the same element (chain on ended)", chained && await ev(`window.__audios.length`) === 1 && (await spoken()).length === 0, [await au(`a.src`), fileEx]);
  await tap("#ordSay", 150);
  check("A-2 🔊 plays the word's file at rate 1", await au(`a.src.endsWith(${J(file0)}) && a.playbackRate === 1`) === true, await au(`[a.src, a.playbackRate]`));
  check("A-2 the effects duck while a file plays (the tap effect is ducked)", (await fxAll()).slice(-1)[0]?.name === "tap" && (await fxAll()).slice(-1)[0].ducked === true, (await fxAll()).slice(-2));
  await tap("#ordSlow", 150);
  check("A-2 🐢 plays the same file with playbackRate 0.7 and preservesPitch", await au(`a.src.endsWith(${J(file0)}) && a.playbackRate === 0.7 && a.preservesPitch === true`) === true, await au(`[a.src, a.playbackRate, a.preservesPitch]`));
  const sr = await rect("#ordSlowSent");
  check("A-2 the example sentence has its own 🐢 next to its 🔊, at least 48 px", !!sr && sr.h >= 48 && sr.w >= 48 && await vis("#ordSlowSent") && await exists('#ordSlowSent .k-i[data-i="slow"]') && (await txt("#ordSlowSent")).length > 0, sr);
  await tap("#ordSlowSent", 150);
  const slowEx = await ev(`(window.ORD.slow || {})[${J(lenge.ex.da)}] || null`);   // "Det er længe siden!" is a Fraser phrase: it has a slow recording
  check("A-2 the sentence 🐢 plays the sentence's slow file at rate 1 when it has one, else its file at 0.7", slowEx
    ? await au(`a.src.endsWith(${J(slowEx)}) && a.playbackRate === 1`) === true
    : await au(`a.src.endsWith(${J(fileEx)}) && a.playbackRate === 0.7`) === true, [slowEx, await au(`[a.src, a.playbackRate]`)]);
  await tap("#ordSaySent", 150);
  check("A-2 the sentence 🔊 plays it at rate 1 again", await au(`a.src.endsWith(${J(fileEx)}) && a.playbackRate === 1`) === true, await au(`[a.src, a.playbackRate]`));
  await tap("#ordSay", 150);
  const sp0 = (await spoken()).length;
  await ev(`window.__aev = []; 1`);
  await tap("#ordMute", 150); await tap("#ordSay", 150);
  const fxN = (await fxAll()).length;
  await tap("#ordSay", 150);
  check("A-2 mute still mutes only the effects: the file still plays, the effects add nothing", await au(`a.src.endsWith(${J(file0)})`) === true && (await fxAll()).length === fxN && (await spoken()).length === sp0, [fxN, (await fxAll()).length]);
  await tap("#ordMute", 150);
  await ev(`window.__audios[0].pause(); 1`);
  await ev(`window.__aev = []; 1`);
  await tap("#ordSay", 150);
  const playing = await au(`!a.paused`);
  await toStart();
  check("A-5 leaving the session (stop) pauses the playing file", playing === true && await au(`a.paused`) === true, [playing, await au(`a.paused`)]);
  // a card change pauses it too, and the new card plays its own file
  await goTap(); await waitFor(`window.__audios[0] && !window.__audios[0].paused`, 3000);
  const srcA = await au(`a.src`);
  await ev(`document.querySelector("#ordNext").click(); 1`); await sleep(300);
  const c2 = await card();
  check("A-5 after the card change the element carries the next word's file (or is paused)", await au(`a.src !== ${J(srcA)} || a.paused`) === true, [srcA, await au(`a.src`)]);
  check("A-1 a stop with a file playing leaves one element only", await ev(`window.__audios.length`) === 1, await ev(`window.__audios.length`));

  // a text without a file: no button, no sound for it; its sentence has a file and plays
  await load({}, { audio: true });
  await ev(`delete window.ORD.audio[${J(lenge.da)}]; 1`);
  await goTap(); await sleep(300);
  check("A-3 a text without a file has no 🔊 and is not played; its sentence's file is", !await vis("#ordSay") && await vis("#ordSaySent") && await au(`a.src.endsWith(${J(fileEx)})`) === true && !await vis("p.ord-novoice"), [await vis("#ordSay"), await au(`a.src`)]);

  // a file that fails (404): the note, no other voice
  await load({}, { audio: true });
  await ev(`window.ORD.audio[${J(lenge.da)}] = "audio/ord/does-not-exist.mp3"; 1`);
  const n0 = consoleErrors.length;
  await goTap();
  const fb = await waitFor(`(() => { const p = document.querySelector("p.ord-novoice"); return !!p && !p.hidden; })()`, 5000);
  await sleep(400);
  const nets = consoleErrors.splice(n0).filter(x => /does-not-exist|Failed to load resource|ERR_FILE_NOT_FOUND/.test(x));
  check("A-3 a file that 404s shows the note that the sound could not be played", fb && (await spoken()).length === 0, await txt("p.ord-novoice"));
  check("A-3 the page keeps working after the failed file: the card is still Mød ordet, 🔊 still plays a good file after the entry is fixed", (await card()).kind === "meet", await card());
  await ev(`window.ORD.audio[${J(lenge.da)}] = ${J(file0)}; 1`);
  await tap("#ordSay", 200);
  check("A-3 and then the real file plays", await au(`a.src.endsWith(${J(file0)})`) === true, await au(`a.src`));

  await load({ ...seedP({ weekend: mk({ box: 2, due: T, step: 6 }) }) }, { audio: true });
  await goTap();
  const dc = await card();
  check("A-4 Hør og skriv stays a dictation card when the word has a file: speaker shown, no note", dc.kind === "dict" && dc.step === "6" && await vis("#ordSay") && !await vis("p.ord-novoice"), dc);
  await waitFor(`window.__audios.length === 1`, 3000);
  check("A-4 the dictation plays the file of the word (the bare form has none, so the file with the article)", await au(`a.src.endsWith(window.ORD.audio[${J(wd("weekend").da)}])`) === true && (await spoken()).length === 0, [await au(`a.src`), await spoken()]);
  await load({ ...seedP({ weekend: mk({ box: 2, due: T, step: 6 }) }) }, { audio: true });
  await ev(`delete window.ORD.audio[${J(wd("weekend").da)}]; 1`);
  await goTap();
  const rc = await card();
  check("A-4 with no file the card is Sig det / skriv det (recall), not a dictation", rc.kind === "recall" && !await vis("#ordSay"), rc);
  // layout of the sentence row at 375
  await load({}, { audio: true, width: 375 });
  await goTap(); await sleep(300);
  const ov = await ev(`document.documentElement.scrollWidth > innerWidth`);
  const r1 = await rect("#ordSaySent"), r2 = await rect("#ordSlowSent");
  check("A-2 at 375 px the sentence row fits: no horizontal scroll, both buttons at least 48 px high", ov === false && r1.h >= 48 && r2.h >= 48 && r2.r <= 375, [ov, r1, r2]);
  await shot("375-light-voicefiles");
  check("A-6 no console errors in the voice-file checks (the 404 is expected and removed)", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  void nets;
  await toStart();
}

// ── A-7: guards on stop and halt, ducking, OS pause, 404 without a voice (PD3-15a fixes) ────────────
{
  const e0 = consoleErrors.length;
  const au = x => ev(`(() => { const a = window.__audios[0]; return a ? (${x}) : null; })()`);
  const lenge = ORD.words[0];
  const spoken = async () => (await spokenAll()).map(x => x.text);
  const lastTap = async () => (await fxAll()).filter(f => f.name === "tap").slice(-1)[0];
  await load({}, { audio: true });
  const file0 = await ev(`window.ORD.audio[${J(lenge.da)}]`), fileEx = await ev(`window.ORD.audio[${J(lenge.ex.da)}]`);
  // a halt (Næste) in the same turn as the start: the chained sentence must never start, and the file is paused
  await ev(`document.querySelector("#ordGo").click(); Object.keys(window.ORD.audio).forEach(k => delete window.ORD.audio[k]); document.querySelector("#ordNext").click(); 1`);
  await sleep(400);
  await ev(`window.__audios[0].dispatchEvent(new Event("ended")); 1`);
  await sleep(400);
  check("A-7 a halt while the word file plays pauses the element (guard: pauseFile in halt)", await au(`a.paused`) === true, await au(`[a.paused, a.src]`));
  check("A-7 a halt while the word file plays: the chained sentence never starts (not as file, not as speech), even when ended arrives late", await au(`a.src.endsWith(${J(file0)})`) === true && !(await spoken()).includes(lenge.ex.da), [await au(`a.src`), await spoken()]);
  // ducking ends after stop
  await load({}, { audio: true });
  await goTap(); await waitFor(`window.__audios.length === 1`, 3000);
  await tap("#ordSlow", 150);
  check("A-7 (setup) the file plays and the tap effect is ducked", (await lastTap())?.ducked === true && await au(`!a.paused`) === true, await lastTap());
  await ev(`Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; 1`);
  await sleep(100);
  check("A-7 stop (page hidden) pauses the file", await au(`a.paused`) === true, await au(`a.paused`));
  await tap("#ordNext", 150);
  check("A-7 the effects are not ducked after stop", (await lastTap())?.ducked === false, await lastTap());
  // the OS pauses the file: ducking ends, no ended needed
  await load({}, { audio: true });
  await goTap(); await waitFor(`window.__audios.length === 1`, 3000);
  await tap("#ordSlow", 150);
  await ev(`window.__audios[0].pause(); 1`); await sleep(100);
  await tap("#ordNext", 150);
  check("A-7 a file paused from outside (OS) ends the ducking", (await lastTap())?.ducked === false, await lastTap());
  // 404: the note appears, nothing is silent
  await load({}, { audio: true });
  await ev(`window.ORD.audio[${J(lenge.da)}] = "audio/ord/does-not-exist.mp3"; 1`);
  const n0 = consoleErrors.length;
  await goTap(); await sleep(800);
  consoleErrors.splice(n0).filter(x => /does-not-exist|Failed to load resource|ERR_FILE_NOT_FOUND/.test(x));
  check("A-7 a file that 404s shows the note (and the word stays readable)", await vis("p.ord-novoice") && await vis(".ord-word") && (await spoken()).length === 0, [await vis("p.ord-novoice"), await spoken()]);
  void fileEx;
  check("A-7 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  await toStart();
}

// ── G: Gentag, the repeat round (PD3-15a fixes) ───────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const allDone = Object.fromEntries(ALL_IDS.map(id => [id, mk({ box: 3, due: addDays(T, 3), last: T, seen: addDays(T, -4), step: 3 })]));
  await load(seedP(allDone));
  check("G-1 rest state: #ordRepeat (Gentag ord, solid big) and its line are shown below #ordRest", await vis("#ordRest") && await vis("#ordRepeat") && await txt("#ordRepeat") === "Gentag ord" && /solid/.test(await attr("#ordRepeat", "class")) && /big/.test(await attr("#ordRepeat", "class")) && await txt("#ordRepeatLine") === "17 ord, du har lært – de svageste først", [await txt("#ordRepeat"), await txt("#ordRepeatLine"), await attr("#ordRepeat", "class")]);
  check("G-1 #ordRepeat comes after #ordRest in the page", await ev(`!!(document.querySelector("#ordRest").compareDocumentPosition(document.querySelector("#ordRepeat")) & Node.DOCUMENT_POSITION_FOLLOWING)`));
  await tap(".langbtn", 250);
  check("G-1 English: Repeat words, 17 words you have learnt – weakest first", await txt("#ordRepeat") === "Repeat words" && await txt("#ordRepeatLine") === "17 words you have learnt – weakest first", [await txt("#ordRepeat"), await txt("#ordRepeatLine")]);
  await load({});
  check("G-1 a brand new learner (nothing stored) has no Gentag button", !await vis("#ordRepeat") && !await vis("#ordRepeatLine"));
  // the plan: box asc, w desc, due asc, source order; at most 8; the previous round goes last
  const items = {
    laenge: mk({ box: 4, seen: T }), hyggelig: mk({ box: 1, w: 0, due: addDays(T, 5), seen: T }), weekend: mk({ box: 1, w: 2, due: addDays(T, 5), seen: T }),
    glaede_sig_til: mk({ box: 1, w: 2, due: addDays(T, 2), seen: T }), ferie: mk({ box: 0, seen: T }), sidst: mk({ box: 1, w: 0, due: addDays(T, 5), seen: T }),
    forstaa: mk({ box: 2, seen: T }), gentage: mk({ box: 6, seen: T }), spoergsmaal: mk({ box: 3, seen: T }), langsom: mk({ box: 5, seen: T }), mene: mk({ box: 6, seen: null }),
  };
  const pr = await ev(`window.__ordPlanRepeat(${J({ v: 1, items })}, ${J(T)}, [])`);
  check("G-2 __ordPlanRepeat: box asc, wrong count desc, due asc, source order; first 8; unseen items left out", deq(pr.reviews, ["ferie", "glaede_sig_til", "weekend", "hyggelig", "sidst", "forstaa", "spoergsmaal", "laenge"]) && pr.fresh.length === 0, pr.reviews);
  const pr2 = await ev(`window.__ordPlanRepeat(${J({ v: 1, items })}, ${J(T)}, ["ferie", "glaede_sig_til", "weekend"])`);
  check("G-2 the previous round's words go last (rotation)", deq(pr2.reviews, ["hyggelig", "sidst", "forstaa", "spoergsmaal", "laenge", "langsom", "gentage", "ferie"]), pr2.reviews);
  // non-rest state: the smaller second button
  await load(seedP({ ferie: mk({ box: 2, due: T, step: 2, seen: addDays(T, -3) }) }));
  check("G-3 with a plan left, #ordRepeat is a smaller second button under Øv nu (not solid, not big)", await vis("#ordGo") && await vis("#ordRepeat") && !/solid|big/.test(await attr("#ordRepeat", "class")), await attr("#ordRepeat", "class"));
  const answer = async right => {
    const w = (await card()).word, want = enOf(w), ch = await choices();
    const n = ch.find(c => (c.t === want) === right).n;
    await tap(`#ordCard button.ord-choice[data-n="${n}"]`, 150); await waitSheet();
  };
  const seed1 = { ferie: mk({ box: 2, due: addDays(T, 5), run: 2, step: 2, seen: addDays(T, -3), last: addDays(T, -3) }) };
  // Øv nu runs the normal plan: a right answer moves the box
  await load(seedP({ ferie: mk({ box: 2, due: T, run: 2, step: 2, seen: addDays(T, -3), last: addDays(T, -3) }) }));
  await goTap();
  const c1 = await card();
  await answer(true);
  const s1 = (await stored()).items.ferie;
  check("G-5 Øv nu still starts the normal plan: the due word comes up and a right answer moves it to box 3", c1.kind === "hear" && c1.word === "ferie" && s1.box === 3, [c1, sub(s1, ["box", "due", "step"])]);
  // Gentag: right answer changes nothing
  await load(seedP(seed1));
  await tap("#ordRepeat", 250);
  const c2 = await card();
  await answer(true);
  const s2 = (await stored()).items.ferie;
  check("G-4 Gentag: the stored word comes up, a right answer leaves box, due, step, run, last and seen unchanged", c2 && c2.word === "ferie" && deq(sub(s2, ["box", "due", "step", "run", "last", "seen"]), sub(seed1.ferie, ["box", "due", "step", "run", "last", "seen"])), [c2, s2]);
  await tap("#ordCont", 250);
  check("G-6 the end screen shows #ordRepeatEnd above Til I dag", await vis("#ordEnd") && await vis("#ordRepeatEnd") && await ev(`!!(document.querySelector("#ordRepeatEnd").compareDocumentPosition(document.querySelector("#ordEnd a.ord-btn")) & Node.DOCUMENT_POSITION_FOLLOWING)`), await txt("#ordEnd .ord-end-acts"));
  const rk = JSON.parse((await lsGet("pd3-ord:repeat:v1")) || "null");
  check("G-2 the round is remembered for the rotation (new key, versioned)", rk && rk.v === 1 && deq(rk.last, ["ferie"]), rk);
  await tap("#ordRepeatEnd", 250);
  check("G-6 #ordRepeatEnd starts another round", (await card())?.word === "ferie" && !await vis("#ordEnd"), await card());
  // Gentag: a wrong answer is graded as today
  await load(seedP(seed1));
  await tap("#ordRepeat", 250);
  await answer(false);
  const s3 = (await stored()).items.ferie;
  check("G-4 Gentag: a wrong answer sets box 0, due tomorrow and fejl today", s3.box === 0 && s3.due === T1 && s3.fejl === T && s3.w === 1 && s3.step === 0, sub(s3, ["box", "due", "fejl", "w", "step"]));
  check("G-4 and the in-session retry follows as in a normal session (a match card)", (await ev(`!!document.querySelector("#ordSheet")`)), null);
  await tap("#ordCont", 250);
  check("G-4 the retry card comes next", (await card())?.kind === "match" && (await card()).retry === true, await card());
  check("G-7 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  await toStart();
}

// ══ PD3-15: the mixed plan, new item cards, Øv mere (M-1 … M-9) ═══════════════════════════════════════════════════
const loadM = (seed = {}, o = {}) => load(seed, { src: null, ...o });
const SRCOF = id => (id.includes(":") ? id[0] : "f");
const pat = ids => ids.map(id => ({ f: "F", p: "F", o: "O", r: "R" })[SRCOF(id)]).join("");
const itemsOf = (ids, day, o = {}) => Object.fromEntries(ids.map(id => [id, mk({ box: 2, due: addDays(day, 30), seen: addDays(day, -5), last: addDays(day, -5), step: 2, ...o })]));
const FP_IDS = () => [...ORD.words, ...ORD.phrases].map(w => w.id);
/** plan round after round on `day`, storing each round's fresh ids as seen that day (nothing due), returns the rounds */
async function walkDay(items, day, nRounds = 4) {
  const rounds = [];
  for (let r = 0; r < nRounds; r++) {
    const pl = await plan({ v: 1, items }, day);
    rounds.push(pl.fresh);
    for (const id of pl.fresh) items[id] = mk({ box: 2, due: addDays(day, 30), seen: day, last: day, step: 2 });
  }
  return rounds;
}
const fraserOrder = () => [...ORD.words, ...ORD.phrases].map((w, i) => [w, i]).sort((a, b) => (a[0].lesson - b[0].lesson) || ((a[0].src === "p") - (b[0].src === "p")) || (a[1] - b[1])).map(x => x[0].id);

// ── M-1 the first day (AC-4) and the picker fallbacks ────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length, D = "2026-12-20";
  await loadM({}, { today: D });
  const p0 = await plan({ v: 1, items: {} }, D);
  check("M-1 on 2026-12-20 with empty progress the first round is laenge, o:hjaelpe_andre, hyggelig, o:goere_noget_nyttigt_for, p:hvordan_gaar_det", deq(p0.fresh, ["laenge", "o:hjaelpe_andre", "hyggelig", "o:goere_noget_nyttigt_for", "p:hvordan_gaar_det"]), p0.fresh);
  const rounds = await walkDay({}, D);
  const all = rounds.flat();
  check("M-1 the day is FOFOF, OFOFO, FOFOF: 8 Fraser items, 7 oral items, no reading, and a 4th round of 0 (the 15 cap)", deq(rounds.slice(0, 3).map(pat), ["FOFOF", "OFOFO", "FOFOF"]) && all.filter(i => ["f", "p"].includes(SRCOF(i))).length === 8
    && all.filter(i => SRCOF(i) === "o").length === 7 && !all.some(i => SRCOF(i) === "r") && rounds[3].length === 0 && all.length === 15, [rounds.map(pat), rounds[3]]);
  // M-1b the picker falls back to the other stream when the chosen one is empty
  await ev(`window.__ordSrc = ["o"]; 1`);
  const po = await plan({ v: 1, items: {} }, D);
  check("M-1b with only the oral source, an empty plan gives 5 oral items in round 1", po.fresh.length === 5 && po.fresh.every(i => SRCOF(i) === "o") && deq(po.fresh, ORD.oral.slice(0, 5).map(w => w.id)), po.fresh);
  await ev(`window.__ordSrc = ["f", "r"]; 1`);
  const pr = await plan({ v: 1, items: itemsOf(ORD.words.map(w => w.id), D) }, D);
  check("M-1b with f and r and every f word started, the plan gives 5 reading items", pr.fresh.length === 5 && pr.fresh.every(i => SRCOF(i) === "r") && deq(pr.fresh, ORD.reading.slice(0, 5).map(w => w.id)), pr.fresh);
  await ev(`window.__ordSrc = null; 1`);
  check("M-1 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-2 oral items one topic at a time (AC-5) ────────────────────────────────────────────────────────────────────
{
  await loadM({}, { today: "2026-12-20" });
  const items = {}, oralSeq = [];
  for (let d = 0; d < 7; d++) { const day = addDays("2026-12-20", d); for (const r of await walkDay(items, day, 4)) oralSeq.push(...r.filter(i => SRCOF(i) === "o")); }
  const order = ORD.oral.map(w => w.id), topicOf = Object.fromEntries(ORD.oral.map(w => [w.id, w.topic]));
  const tseq = oralSeq.map(i => topicOf[i]), done = [];
  for (const tp of tseq) if (done[done.length - 1] !== tp) done.push(tp);
  check("M-2 over 7 fresh days the oral ids come in ORD.oral order and every topic is finished before the next starts", deq(oralSeq, order.slice(0, oralSeq.length)) && oralSeq.length >= 40 && new Set(done).size === done.length, [oralSeq.length, done]);
}

// ── M-3 reading words from 4 Jan (AC-6) and the fill-in mode (AC-6b) ────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await loadM({}, { today: "2027-01-03" });
  const d3 = await walkDay({}, "2027-01-03");
  check("M-3 on 2027-01-03 no reading item is in the plan while Fraser items remain", !d3.flat().some(i => SRCOF(i) === "r") && d3.flat().length === 15, d3.map(pat));
  const d4items = {}, d4 = await walkDay(d4items, "2027-01-04");
  check("M-3 on 2027-01-04 the rounds are FOFOR, FOFOR, FOFOF; the first r item is r:ellers; exactly 2 reading items in the 15", deq(d4.slice(0, 3).map(pat), ["FOFOR", "FOFOR", "FOFOF"]) && d4[0][4] === "r:ellers" && SRCOF(d4[1][4]) === "r"
    && d4.flat().filter(i => SRCOF(i) === "r").length === 2 && d4.flat().length === 15 && d4[3].length === 0, [d4.map(pat), d4[0], d4[1]]);
  const readIds = ORD.reading.map(w => w.id);
  check("M-3 the 2 reading words of the day are the first two in reading order", deq(d4.flat().filter(i => SRCOF(i) === "r"), readIds.slice(0, 2)), d4.flat().filter(i => SRCOF(i) === "r"));
  const d5 = await walkDay({ ...d4items }, "2027-01-05");
  check("M-3 on 2027-01-05 two more reading items come, the next two in order", deq(d5.flat().filter(i => SRCOF(i) === "r"), readIds.slice(2, 4)), d5.flat().filter(i => SRCOF(i) === "r"));
  check("M-3 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}
{
  // M-3b fill-in mode: no Fraser item left
  const e0 = consoleErrors.length, fp = FP_IDS();
  const readIds = ORD.reading.map(w => w.id);
  for (const day of ["2026-12-27", "2027-01-04"]) {
    await loadM({}, { today: day });
    const r = await walkDay(itemsOf(fp, day), day);
    check(`M-3b ${day}, all 44 Fraser items started: ROROR, ORORO, ROROR; 8 reading + 7 oral; the reading ids are the first 8 in order; no 2-a-day limit; the 4th round is empty`,
      deq(r.slice(0, 3).map(pat), ["ROROR", "ORORO", "ROROR"]) && deq(r.flat().filter(i => SRCOF(i) === "r"), readIds.slice(0, 8)) && r.flat().filter(i => SRCOF(i) === "o").length === 7 && r[3].length === 0, [r.map(pat), r.flat().filter(i => SRCOF(i) === "r")]);
  }
  // transition: 2 Fraser items unstarted
  await loadM({}, { today: "2026-12-27" });
  const last2 = fraserOrder().slice(-2), rest = fp.filter(i => !last2.includes(i));
  const tr = await walkDay(itemsOf(rest, "2026-12-27"), "2026-12-27");
  check("M-3b transition day with 2 Fraser items unstarted: round 1 is F O F O R, then reading takes the everyday half", pat(tr[0]) === "FOFOR" && tr[0].slice(0, 1).concat(tr[0][2]).every(i => last2.includes(i)) && SRCOF(tr[0][4]) === "r" && tr.slice(1, 3).every(rd => !rd.some(i => last2.includes(i))), tr.map(pat));
  // a reading item started in fill-in mode stays in the reviews on later days, also when Fraser items are unstarted again
  const rItems = { "r:ellers": mk({ box: 1, due: "2026-12-28", seen: "2026-12-27", last: "2026-12-27", step: 0 }) };
  const rv = await plan({ v: 1, items: rItems }, "2026-12-28");
  const rv2 = await plan({ v: 1, items: { ...itemsOf(fp.slice(0, 40), "2026-12-28"), ...rItems } }, "2026-12-28");
  check("M-3b a reading item started on 2026-12-27 and due on 2026-12-28 is in the reviews, with Fraser items unstarted too", rv.reviews.includes("r:ellers") && rv2.reviews.includes("r:ellers"), [rv.reviews, rv2.reviews]);
  // the start screen
  await loadM(seedP(itemsOf(fp, "2026-12-27")), { today: "2026-12-27" });
  const sub1 = await txt("#ordSub");
  check("M-3b the sub line shows the reading count", sub1.includes(`${ORD.reading.length} læse-ord`) && sub1.includes("44 hverdagsord og fraser fra Småsnak og høflighed") && sub1.includes(" mundtlig-ord i "), sub1);
  check("M-3b Øv nu starts the fill-in round: its first card is the first reading item", await (async () => { await goTap(); const c = await card(); return c && c.kind === "meet" && c.word === readIds[0]; })(), await card());
  check("M-3b no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-3c Øv nu runs plan(), not Øv mere ─────────────────────────────────────────────────────────────────────────────
{
  await loadM({}, { today: "2026-12-20" });
  const p0 = await plan({ v: 1, items: {} }, "2026-12-20");
  await goTap();
  const got = [];
  for (let i = 0; i < 3; i++) { const c = await card(); got.push(c.kind + ":" + c.word); await markCard(); await tap("#ordNext"); await nextCard(); }
  check("M-3c a tap on Øv nu starts exactly plan()'s fresh ids as its first meet cards (a click Event never means Øv mere)", deq(got, p0.fresh.slice(0, 3).map(i => "meet:" + i)), got);
}

// ── M-4 every new item can be learnt (AC-7) ─────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await loadM({}, { today: "2026-12-20" });
  const kindsOf = async id => { const k = []; for (let st = 0; st <= 7; st++) k.push(await ev(`window.__ordCardKind(${J(id)}, ${J(mk({ box: 2, step: st }))})`)); return k; };
  const okKinds = (id, ks) => { const w = wd(id); return ks.length === 8 && ks.every((k, i) => (k !== "sense" || w.senses.length) && (k !== "build" || w.build.length) && (k !== "fill" || Array.isArray(w.ex.hl))) && ks[7] === "recall" && ks.slice(0, 3).every(k => k === "hear"); };
  const rid = ORD.reading[0].id;
  for (const id of ["p:hvad_mener_du_med", "p:velbekomme", "o:hjaelpe_andre", rid]) {
    const ks = await kindsOf(id);
    check(`M-4 __ordCardKind for ${id}, steps 0–7, only gives cards whose content exists`, okKinds(id, ks), ks);
  }
  check("M-4 o:hjaelpe_andre has a Udfyld card (its span is the highlight); p:velbekomme has no Byg sætningen", (await kindsOf("o:hjaelpe_andre"))[5] === "fill" && !(await kindsOf("p:velbekomme")).includes("build") && wd("p:velbekomme").build.length === 0, await kindsOf("p:velbekomme"));
  // a real session with one mixed fresh round
  await loadM({}, { today: "2026-12-20" }); await goTap();
  const log = await playSession({});
  check("M-4 a real mixed round (3 Fraser, 2 oral) runs to the end screen, 5 words, no console error", !log.bad && await vis("#ordEnd") && await txt(".ord-fig-words b") === "5" && log.cards.some(c => c.word.startsWith("o:")) && log.cards.some(c => c.word.startsWith("p:")), [log.bad, log.cards.length]);
  const answerSheet = async () => { await tap("#ordCheck", 150); await waitSheet(); return attr("#ordSheet", "data-result"); };
  // a phrase Byg sætningen card built right
  let c = await solo("p:hvad_mener_du_med", { step: 4 }, { src: null });
  const ph = await curPhrase(c);
  for (const t of ph.tiles) await tapBank(t);
  check("M-4 a phrase Byg sætningen card can be built right", c.kind === "build" && await answerSheet() === "right", [c, await sheetRead()]);
  // a phrase Sig det / skriv det: an `accept` sentence, and the text without commas
  const dp = wd("p:det_gaar_fint");
  c = await solo("p:det_gaar_fint", { step: 7 }, { src: null });
  await typeIn(dp.accept[0]);
  check("M-4 Sig det / skriv det on a phrase accepts one of its accept sentences", c.kind === "recall" && await answerSheet() === "right", [c, await sheetRead()]);
  c = await solo("p:det_gaar_fint", { step: 7 }, { src: null });
  await typeIn("det går fint tak hvad med dig");
  check("M-4 and accepts the phrase without commas, full stops and the question mark", await answerSheet() === "right", await sheetRead());
  // an oral Udfyld grades its span right
  c = await solo("o:hjaelpe_andre", { step: 5 }, { src: null });
  await typeIn(typedAnswer("fill", "o:hjaelpe_andre"));
  check("M-4 an oral Udfyld card grades its span right", c.kind === "fill" && await answerSheet() === "right", [c, await sheetRead()]);
  // Byg sætningen with no English: the prompt names the word and shows its English small, and there is no lone AI tag
  const ow = ORD.oral.find(w => w.build.length && !w.build[0].en);       // an oral item whose Byg sætningen sentence has no English
  c = await solo(ow.id, { step: 4 }, { src: null });
  check("M-4 an oral build card with no sentence English says «Byg en sætning med «…»» and shows the word's English small; no AI tag", c.kind === "build" && ow.build[0].en === "" && (await txt("p.ord-q")) === `Byg en sætning med «${ow.da}»` && (await txt("p.ord-prompt")) === ow.en && await count("#ordCard .ai") === 0, [c, await txt("p.ord-q"), await txt("p.ord-prompt")]);
  const bph = ow.build[0];
  for (const t of bph.tiles) await tapBank(t);
  check("M-4 and it can be built right; the sheet has no empty English line", await answerSheet() === "right" && await count("#ordSheet .ord-ph-en") === 0, await sheetRead());
  // a wrong pick on an oral Hør og vælg names the chosen item in Danish
  c = await solo("o:hjaelpe_andre", { step: 0, box: 2 }, { src: null });
  const cs = await choices(), rightEn = enOf("o:hjaelpe_andre"), wrong = cs.find(x => x.t !== rightEn);
  await tap(`#ordCard button.ord-choice[data-n="${wrong.n}"]`, 150); await waitSheet();
  const chose = await txt(".ord-chose"), chosenItem = allItems().find(w => w.en === wrong.t);
  check("M-4 a wrong pick on an oral Hør og vælg shows «Du valgte «…» – det er <the Danish of the chosen item>»", c.kind === "hear" && !!chosenItem && chose.includes(`«${wrong.t}»`) && chose.includes(chosenItem.da) && !/det er \.$/.test(chose), [chose, chosenItem && chosenItem.da]);
  // reading typed answers
  for (const [id, typed] of [["r:om_hvorvidt", "om"], ["r:om_hvorvidt", "hvorvidt"], ["r:ikke_kun_men_også", "ikke kun men også"]]) {
    c = await solo(id, { step: 7 }, { src: null });
    await typeIn(typed);
    check(`M-4 reading ${id}: «${typed}» is right`, c.kind === "recall" && await answerSheet() === "right", [c, await sheetRead()]);
  }
  check("M-4 Hør og skriv on a phrase asks «Skriv det, du hører.»", await (async () => { c = await solo("p:hvordan_gaar_det", { step: 6 }, { src: null, audio: true }); return c.kind === "dict" && (await txt("p.ord-q")) === "Skriv det, du hører."; })(), await txt("p.ord-q"));
  // a Match par never holds two items of equal English
  const dupOral = ORD.oral.slice(0, 5).map((w, i) => ({ ...w, en: i === 1 || i === 3 ? "same meaning" : w.en }));
  const mini = { ...ORD, phrases: [], reading: [], oral: dupOral };
  const savedOrd = ORD; ORD = mini;
  await load({}, { src: ["o"], ordData: mini, today: "2026-12-20" }); await goTap();
  const matches = [];
  const lg = await playSession({ onMatch: (cc, l, t) => { matches.push({ da: t.da.map(x => x.w), en: t.en.map(x => x.t) }); } });
  ORD = savedOrd;
  check("M-4 a Match par with two oral items of equal English is built without the second one (4 words, all English different)", !lg.bad && matches.length >= 1 && matches[0].da.length === 4 && !(matches[0].da.includes(dupOral[1].id) && matches[0].da.includes(dupOral[3].id)) && new Set(matches[0].en).size === 4, matches);
  check("M-4 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-5 Mød ordet (AC-8) ────────────────────────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const meet = async (id, ld = {}) => { await loadM(seedP({ [id]: mk({ box: 0, due: T, step: 0 }) }), ld); await goTap(); return card(); };
  let c = await meet("p:hvordan_gaar_det");
  const ph = wd("p:hvordan_gaar_det");
  check("M-5 phrase Mød ordet: 🔊 🐢, the phrase, its construction line, the English (.ord-mean) with an AI tag, no sentence box, no Andre betydninger", c.kind === "meet" && c.word === ph.id && await vis("#ordSay") && await vis("#ordSlow") && await txt(".ord-word") === ph.da
    && !(await txt(".ord-forms") || "").includes(ph.da) && !(await txt(".ord-forms") || "").includes(":") && (await txt("p.ord-mean")).startsWith(ph.en) && await exists("p.ord-mean .ai") && !await exists("#ordCard .ord-sent") && !await exists("details.ord-more:not(.ord-explain)"), [c, await txt("p.ord-mean")]);
  check("M-5 the phrase is spoken once by the auto-speak (the sentence is not chained after it)", await (async () => { await ev(`window.__endSpeech(); 1`); await sleep(150); return (await spokenAll()).filter(s => s.text === ph.da).length === 1 && (await spokenAll()).length === 1; })(), await spokenAll());
  c = await meet("o:hjaelpe_andre");
  const ow = wd("o:hjaelpe_andre");
  check("M-5 oral Mød ordet: the word, its forms, the English, the sentence box with its 🔊 🐢; no AI tag on the English", c.word === ow.id && await txt(".ord-word") === ow.da && (await txt("p.ord-mean")) === ow.en && !await exists("p.ord-mean .ai") && await vis("#ordSaySent") && await vis("#ordSlowSent") && (await txt(".ord-forms")) === ow.forms, [await txt("p.ord-mean")]);
  const rw = ORD.reading.find(w => w.chunk);
  if (rw) { await meet(rw.id); check("M-5 a reading item with a construction shows the Brug chip with it", await txt(".ord-use") === "Brug" && (await txt(".ord-chunk")).includes(rw.chunk), await txt(".ord-chunk")); }
  const rn = ORD.reading.find(w => !w.chunk && !w.forms);
  if (rn) { await meet(rn.id); check("M-5 a reading item without forms or construction shows neither line", !await exists(".ord-forms") && !await exists(".ord-chunk"), null); }
  await meet("gentage", { xm: ["gentage"], ordMore: MORE });
  check("M-5 f gentage: Forklar mere is a closed details (it replaces Andre betydninger)", await ev(`(() => { const d = document.querySelector("details.ord-explain"); return !!d && d.open === false && d.querySelector("summary").textContent.trim() === "Forklar mere"; })()`) && !await exists("details.ord-more:not(.ord-explain)"), await txt("details.ord-explain"));
  await tap("details.ord-explain summary", 250);
  check("M-5 and it opens on a tap: the senses are in the panel's list, at least 2 of them, each Danish with small English", await ev(`(() => { const lis = [...document.querySelectorAll("details.ord-explain .ord-x-mean ol li")]; return lis.length >= 2 && lis.every(li => li.querySelector('span[lang="da"]') && li.querySelector('span.en[lang="en"]')); })()`) && await vis("details.ord-explain .ord-x-mean li"), await txt("details.ord-explain"));
  const nx5 = [...ORD.words, ...ORD.phrases, ...ORD.oral, ...ORD.reading].find(w => !w.xm);   // an item of the real data without a Forklar mere entry
  await meet(nx5.id);
  check("M-5 an item without xm in the real data (" + nx5.id + ") has no Andre betydninger and no Forklar mere, but the English line", !await exists("details.ord-more:not(.ord-explain)") && !await exists("details.ord-explain") && (await txt("p.ord-mean")).startsWith(nx5.en), await txt("p.ord-mean"));
  await load({});
  check("M-5 #ordSub with only the Fraser source: 17 everyday words and phrases, no oral or reading part", await txt("#ordSub") === "17 hverdagsord og fraser fra Småsnak og høflighed", await txt("#ordSub"));
  await loadM({}, { today: "2026-12-20" });
  check("M-5 #ordSub with every source before the reading date: 44 Fraser items, the oral words and topics, no reading part", /^44 hverdagsord og fraser fra Småsnak og høflighed · \d+ mundtlig-ord i \d+ emner$/.test(await txt("#ordSub")), await txt("#ordSub"));
  await loadM({});
  check("M-5 from 2027-01-04 the sub line also has the reading count", /læse-ord$/.test(await txt("#ordSub")) && (await txt("#ordSub")).includes(`${ORD.reading.length} læse-ord`), await txt("#ordSub"));
  const nrows = await count("#ordList tr[data-word]");
  check("M-5 the word list holds the 44 Fraser rows (oral and reading items only once they have progress); its heading counts them", nrows === 44 && (await txt("#ordList summary")) === "Ordliste (44 ord)", [nrows, await txt("#ordList summary")]);
  await loadM(seedP({ "o:hjaelpe_andre": mk({ box: 1 }), [ORD.reading[0].id]: mk({ box: 1 }) }));
  check("M-5 an oral and a reading item with progress are listed after the Fraser items", await count("#ordList tr[data-word]") === 46 && await ev(`[...document.querySelectorAll("#ordList tr[data-word]")].slice(-2).map(l => l.dataset.word).join()`) === "o:hjaelpe_andre," + ORD.reading[0].id, await count("#ordList tr[data-word]"));
  check("M-5 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-6 the voice files and the fallback (AC-9) ─────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const meetA = async (id, ld = {}) => { await loadM(seedP({ [id]: mk({ box: 0, due: T, step: 0 }) }), { audio: true, ...ld }); await goTap(); return card(); };
  const au0 = x => ev(`(() => { const a = window.__audios[0]; return a ? (${x}) : null; })()`);
  await loadM({}, { audio: true });
  const aud = await ev(`window.ORD.audio`);
  check("M-6 ORD.audio holds a file for a phrase text and for an oral word", typeof aud["Det er længe siden!"] === "string" && typeof aud[wd("o:hjaelpe_andre").da] === "string", Object.keys(aud).length);
  await meetA("p:laenge_siden"); await waitFor(`window.__audios.length === 1`, 3000);
  check("M-6 a phrase's Mød ordet 🔊 plays ORD.audio[text] on the one <audio>, not speechSynthesis", await au0(`a.src.endsWith(${J(aud["Det er længe siden!"])})`) === true && (await spokenAll()).length === 0, await au0(`a.src`));
  await meetA("o:hjaelpe_andre"); await waitFor(`window.__audios.length === 1`, 3000);
  check("M-6 an oral word's Mød ordet plays its file", await au0(`a.src.endsWith(${J(aud[wd("o:hjaelpe_andre").da])})`) === true, await au0(`a.src`));
  const rd = ORD.reading.find(w => !aud[w.da]);
  await meetA(rd.id);
  check("M-6 a reading item whose text has no file has no 🔊 and its text is not played", !await vis("#ordSay") && await au0(`a.src.endsWith(${J(aud[rd.da] || "no-such-file")})`) !== true, await spokenAll());
  // Hør og skriv: the bare text has no file, the da text has one (the data's bare equals da for some items, so the bare text is made different here)
  const ow = wd("o:hjaelpe_andre");
  const full = await ev(`window.ORD`);
  const mod = { ...full, oral: full.oral.map(w => (w.id === ow.id ? { ...w, bare: "zzz hjælpe" } : w)) };
  await load(seedP({ [ow.id]: mk({ box: 2, due: T, step: 6 }) }), { src: null, audio: true, ordData: mod }); await goTap();
  await waitFor(`window.__audios.length === 1`, 3000);
  check("M-6 Hør og skriv on an item whose bare text has no file but whose da text has one plays the da file", (await card()).kind === "dict" && !aud["zzz hjælpe"] && await au0(`a.src.endsWith(${J(aud[ow.da])})`) === true, [await card(), await au0(`a.src`)]);
  // slow recordings (ORD.slow): 🐢 on a phrase plays its slow file at rate 1, 🔊 the normal file; no slow file: the normal file at 0.7
  await loadM({}, { audio: true });
  const slw = await ev(`window.ORD.slow`), LS = "Det er længe siden!";
  check("M-6 ORD.slow holds a slow file for each of the 27 phrases, and each also has a normal file", !!slw && Object.keys(slw).length >= 27 && ORD.phrases.every(p => typeof slw[p.da] === "string" && slw[p.da] !== aud[p.da] && /\.slow\./.test(slw[p.da])), slw && Object.keys(slw).length);
  await meetA("p:laenge_siden"); await waitFor(`window.__audios.length === 1`, 3000);
  await tap("#ordSlow", 150);
  check("M-6 a phrase's 🐢 plays its slow file at rate 1 (not the normal file at 0.7)", await au0(`a.src.endsWith(${J(slw[LS])}) && a.playbackRate === 1 && a.defaultPlaybackRate === 1`) === true && (await spokenAll()).length === 0, await au0(`[a.src, a.playbackRate]`));
  await tap("#ordSay", 150);
  check("M-6 the phrase's 🔊 still plays the normal file at rate 1", await au0(`a.src.endsWith(${J(aud[LS])}) && a.playbackRate === 1`) === true, await au0(`[a.src, a.playbackRate]`));
  await tap("#ordSlow", 150); await tap("#ordSlow", 150);
  check("M-6 🐢 twice in a row: the slow file again, one <audio>", await au0(`a.src.endsWith(${J(slw[LS])}) && a.playbackRate === 1`) === true && await ev(`window.__audios.length`) === 1, await au0(`a.src`));
  await meetA("o:hjaelpe_andre"); await waitFor(`window.__audios.length === 1`, 3000);
  await tap("#ordSlow", 150);
  check("M-6 a text without a slow file: 🐢 plays its normal file at 0.7 (today's fallback)", !slw[ow.da] && await au0(`a.src.endsWith(${J(aud[ow.da])}) && a.playbackRate === 0.7`) === true, await au0(`[a.src, a.playbackRate]`));
  await tap("#ordSlowSent", 150);
  check("M-6 and the sentence 🐢 of that item also plays its normal file at 0.7", await au0(`a.src.endsWith(${J(aud[ow.ex.da])}) && a.playbackRate === 0.7`) === true, await au0(`[a.src, a.playbackRate]`));
  // Hør og vælg on a phrase: 🐢 plays the slow file of the text it speaks (spokenOf = the phrase)
  await loadM(seedP({ "p:laenge_siden": mk({ box: 3, run: 1, due: T, step: 1 }) }), { audio: true }); await goTap();
  const hc = await card();
  if (hc.kind === "hear") {
    await waitFor(`window.__audios.length === 1`, 3000);
    check("M-6 Hør og vælg on a phrase speaks the normal file when it opens", await au0(`a.src.endsWith(${J(aud[LS])}) && a.playbackRate === 1`) === true, await au0(`a.src`));
    await tap("#ordSlow", 150);
    check("M-6 Hør og vælg's 🐢 on a phrase plays its slow file at rate 1", await au0(`a.src.endsWith(${J(slw[LS])}) && a.playbackRate === 1`) === true, await au0(`[a.src, a.playbackRate]`));
  } else check("M-6 the step-1 phrase card is Hør og vælg", false, hc);
  // a slow file that fails: the normal file at 0.7, no speech
  await loadM(seedP({ "p:laenge_siden": mk({ box: 0, due: T, step: 0 }) }), { audio: true });
  await ev(`window.ORD.slow[${J(LS)}] = "audio/ord/does-not-exist.slow.mp3"; 1`);
  await goTap(); await waitFor(`window.__audios.length === 1`, 3000);
  const n1 = consoleErrors.length;
  await tap("#ordSlow", 150);
  const fbN = await waitFor(`window.__audios[0].src.endsWith(${J(aud[LS])})`, 5000);
  await sleep(200);
  consoleErrors.splice(n1).filter(x => !/does-not-exist|Failed to load resource|ERR_FILE_NOT_FOUND/.test(x)).forEach(x => consoleErrors.push(x));
  check("M-6 a slow file that does not load falls back to the normal file at 0.7, not speechSynthesis", fbN && await au0(`a.playbackRate === 0.7`) === true && (await spokenAll()).filter(s => s.text === LS).length === 0, [await au0(`[a.src, a.playbackRate]`), await spokenAll()]);
  // the existing (browser-voice) checks load without ORD.audio, and then without ORD.slow too
  await loadM({});
  check("M-6 a load without the voice files has no ORD.slow either (🐢 plays the normal file at 0.7)", await ev(`Object.keys(window.ORD.slow || {}).length === 0`) === true, null);
  check("M-6 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-7 Øv mere (AC-10) ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await loadM({});
  const day15 = (await walkDay({}, T)).flat();
  const rest15 = Object.fromEntries(day15.map(id => [id, mk({ box: 2, due: addDays(T, 30), seen: T, last: T, step: 2 })]));
  await loadM(seedP(rest15));
  check("M-7 rest state: the rest box, #ordRepeat «Gentag ord» first, then #ordMore «5 nye ord» (both solid big) with the honest line under it; Øv nu is gone", await vis("#ordRest") && !await vis("#ordGo") && await txt("#ordMore") === "5 nye ord" && await vis("#ordMore") && !await exists("#ordMoreLine") && /solid/.test(await attr("#ordMore", "class")) && /solid/.test(await attr("#ordRepeat", "class")) && /big/.test(await attr("#ordRepeat", "class")) && /big/.test(await attr("#ordMore", "class")) && await attr("#ordMore", "aria-describedby") === "ordMoreHonest" && await attr("#ordRepeat", "aria-describedby") === "ordRepeatLine"
    && await txt("p.ord-morenote#ordMoreHonest") === "Flere nye ord i dag giver flere gentagelser i morgen." && await vis("#ordRepeat") && await ev(`!!(document.querySelector("#ordRepeat").compareDocumentPosition(document.querySelector("#ordMore")) & Node.DOCUMENT_POSITION_FOLLOWING)`)
    && await ev(`!!(document.querySelector("#ordMore").compareDocumentPosition(document.querySelector("#ordMoreHonest")) & Node.DOCUMENT_POSITION_FOLLOWING)`) && await ev(`!!(document.querySelector("#ordRest").compareDocumentPosition(document.querySelector("#ordRepeat")) & Node.DOCUMENT_POSITION_FOLLOWING)`), [await txt("#ordMore"), await attr("#ordRepeat", "class")]);
  check("M-7 the .ord-soundnote stays hidden in the rest state (checks P-2 / P-6 depend on it)", !await vis(".ord-soundnote") && await ev(`document.querySelectorAll(".ord-soundnote").length`) === 1, null);
  check("M-7 __ordPlanMore gives kind new with 5 ids, none of them already started", await (async () => { const pm = await ev(`window.__ordPlanMore(${J({ v: 1, items: rest15 })}, ${J(T)})`); return pm.kind === "new" && pm.fresh.length === 5 && pm.reviews.length === 0 && pm.fresh.every(i => !rest15[i]); })(), null);
  // Gentag in the same state: a right answer changes nothing
  await tap("#ordRepeat", 250);
  const first = await card(), seedItem = rest15[first.word];
  const chs = await choices();
  const rightN = first.kind === "hear" ? chs.find(x => x.t === enOf(first.word))?.n : null;
  if (rightN) { await tap(`#ordCard button.ord-choice[data-n="${rightN}"]`, 150); await waitSheet(); }
  const after = (await stored()).items[first.word];
  check("M-7 Gentag works over every active source and a right answer leaves box, due, step, run, last and seen unchanged", first.kind === "hear" && !!seedItem && deq(sub(after, ["box", "due", "step", "run", "last", "seen"]), sub(seedItem, ["box", "due", "step", "run", "last", "seen"])), [first, after]);
  const gl = await ev(`window.__ordPlanRepeat(${J({ v: 1, items: rest15 })}, ${J(T)}, [], ${J(null)})`);
  check("M-7 a Gentag round holds items from more than one source (f/p, o, r)", new Set(gl.reviews.map(SRCOF)).size >= 2, gl.reviews.map(SRCOF));
  // Øv mere: 5 new items past the cap, normal grading, end screen
  await loadM(seedP(rest15));
  const pm = await ev(`window.__ordPlanMore(${J({ v: 1, items: rest15 })}, ${J(T)})`);
  await tap("#ordMore", 250);
  const got = [];
  for (let i = 0; i < 3; i++) { const c = await card(); got.push(c.kind + ":" + c.word); await markCard(); await tap("#ordNext"); await nextCard(); }
  check("M-7 a tap on Øv mere starts a round of the 5 new items __ordPlanMore names (its first 3 as meet cards)", deq(got, pm.fresh.slice(0, 3).map(i => "meet:" + i)), [got, pm.fresh]);
  await toStart(); await loadM(seedP(rest15)); await tap("#ordMore", 250);
  const lg = await playSession({});
  const st = await stored(), seenToday = Object.values(st.items).filter(x => x.seen === T).length;
  check("M-7 the round runs to the end: 20 words seen today (past the 15 cap), normal grading in the boxes", !lg.bad && await vis("#ordEnd") && seenToday === 20 && pm.fresh.every(i => st.items[i] && st.items[i].box >= 1), [seenToday, lg.bad]);
  check("M-7 the end screen shows #ordRepeatEnd first and #ordMoreEnd «5 nye ord» under it, both solid (new items remain), and no Øv nu round", await vis("#ordMoreEnd") && await txt("#ordMoreEnd") === "5 nye ord" && /solid/.test(await attr("#ordMoreEnd", "class")) && /solid/.test(await attr("#ordRepeatEnd", "class")) && await vis("#ordRepeatEnd") && !await exists("#ordAgain")
    && await ev(`!!(document.querySelector("#ordRepeatEnd").compareDocumentPosition(document.querySelector("#ordMoreEnd")) & Node.DOCUMENT_POSITION_FOLLOWING)`) && /Flere nye ord i dag/.test(await txt("#ordEnd")), await txt("#ordEnd .ord-end-acts"));
  await tap("#ordMoreEnd", 250);
  check("M-7 #ordMoreEnd starts another Øv mere round (offered again while new items remain)", (await card())?.kind === "meet" && !await vis("#ordEnd"), await card());
  await toStart();
  // no new items left in the active source: Øv mere is hidden, Gentag stays
  const all17 = itemsOf(ORD.words.map(w => w.id), T, { seen: T, last: T });
  await load(seedP(all17));
  check("M-7 with every Fraser word started (only Fraser active): no #ordMore, #ordRepeat stays, __ordPlanMore is kind none", !await vis("#ordMore") && !await vis("#ordMoreHonest") && await vis("#ordRepeat") && (await ev(`window.__ordPlanMore(${J({ v: 1, items: all17 })}, ${J(T)})`)).kind === "none", [await vis("#ordMore"), await vis("#ordRepeat")]);
  const part = itemsOf(ORD.words.slice(0, 12).map(w => w.id), T);
  await load(seedP(part)); await goTap();
  const lg2 = await playSession({});
  check("M-7 the end screen with no new item left hides #ordMoreEnd and still shows #ordRepeatEnd", !lg2.bad && await vis("#ordEnd") && !await exists("#ordMoreEnd") && await vis("#ordRepeatEnd"), await txt("#ordEnd .ord-end-acts"));
  // due reviews: Øv nu, no Øv mere
  await loadM(seedP({ ...rest15, [ORD.words[0].id]: mk({ box: 1, due: T, seen: addDays(T, -3), last: addDays(T, -3) }) }));
  check("M-7 with a review due the start screen shows Øv nu and no Øv mere", await vis("#ordGo") && !await vis("#ordMore") && !await vis("#ordMoreHonest"), null);
  // language switch in place on the rest state
  await loadM(seedP(rest15));
  await ev(`window.__m = 1; 1`);
  await tap(".langbtn", 250);
  check("M-7 the language switch changes Øv mere in place (no reload)", await txt("#ordMore") === "5 new words" && await txt("#ordMoreHonest") === "More new words today mean more reviews tomorrow." && await ev(`window.__m`) === 1, [await txt("#ordMore"), await txt("#ordMoreLine")]);
  // T-9 practice mode: a slow right answer and an almost answer leave the item untouched
  const seedF = { ferie: mk({ box: 2, due: addDays(T, 5), run: 2, step: 7, seen: addDays(T, -3), last: addDays(T, -3) }) };
  const keep = ["box", "due", "step", "run", "last", "seen", "w", "fejl", "n"];
  await load(seedP(seedF), { slowMs: 1 });
  await tap("#ordRepeat", 250);
  await typeIn("ferei"); await tap("#ordCheck", 150); await waitSheet();
  check("T-9 Gentag: an almost answer (typo) leaves the stored item untouched", await attr("#ordSheet", "data-result") === "almost" && deq(sub((await stored()).items.ferie, keep), sub(seedF.ferie, keep)), (await stored()).items.ferie);
  await load(seedP({ ferie: mk({ box: 2, due: addDays(T, 5), run: 2, step: 2, seen: addDays(T, -3), last: addDays(T, -3) }) }), { slowMs: 1 });
  await tap("#ordRepeat", 250);
  { const w = (await card()).word, n = (await choices()).find(c => c.t === enOf(w)).n; await tap(`#ordCard button.ord-choice[data-n="${n}"]`, 150); await waitSheet(); }
  check("T-9 Gentag: the slow right answer shows its sheet", await sheetOpen(), null);
  check("T-9 and the item is unchanged (box, due, step, run, last, seen)", deq(sub((await stored()).items.ferie, keep), sub(mk({ box: 2, due: addDays(T, 5), run: 2, step: 2, seen: addDays(T, -3), last: addDays(T, -3) }), keep)), (await stored()).items.ferie);
  // T-8 an abandoned Gentag round does not count as practised
  await load(seedP(seedF));
  await tap("#ordRepeat", 250); await toStart();
  check("T-8 a Gentag round left before any answer does not save the rotation", await lsGet("pd3-ord:repeat:v1") === null, await lsGet("pd3-ord:repeat:v1"));
  // T-9 375 px: Øv mere and Gentag fit
  await loadM(seedP(rest15), { width: 375 });
  { const a = await rect("#ordMore"), b = await rect("#ordRepeat"); check("T-9 at 375 px #ordMore and #ordRepeat fit: inside the viewport, one or two lines, no overlap", a.l >= 0 && a.r <= 375 && b.l >= 0 && b.r <= 375 && a.h <= 100 && b.h <= 100 && b.b <= a.t && await noScroll(), [a, b]); }
  check("M-7 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-8 old progress loads (AC-11) ──────────────────────────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const fi = Object.fromEntries(ORD.words.slice(0, 4).map((w, i) => [w.id, { box: i, due: i < 2 ? T : addDays(T, 5), run: i, seen: addDays(T, -3), last: addDays(T, -3), fejl: null, n: 2, w: i % 2, step: Math.min(i + 2, 5), rs: i ? i : null, legacy: "x" }]));
  writeFileSync(path.join(impDir, "pd314.json"), JSON.stringify({ app: "pd3-ord-fraser", v: 1, exported: T, progress: { v: 1, items: fi } }));
  await loadM({});
  await setFile("#ordImportFile", path.join(impDir, "pd314.json"));
  const st = await stored();
  check("M-8 a PD3-14 export imports: 4 words stored with ids, step, rs and the unknown field unchanged", /^Importeret: 4 ord/.test(await txt("#ordIoMsg")) && ORD.words.slice(0, 4).every(w => st.items[w.id] && st.items[w.id].step === fi[w.id].step && st.items[w.id].rs === fi[w.id].rs && st.items[w.id].legacy === "x"), st && Object.keys(st.items));
  const plAll = await plan(st, T);
  await ev(`window.__ordSrc = ["f"]; 1`);
  const plF = await plan(st, T);
  await ev(`window.__ordSrc = null; 1`);
  check("M-8 the reviews for those words are the same as with only the Fraser source (the PD3-14 plan)", deq(plAll.reviews, plF.reviews) && plAll.reviews.length === 2, [plAll.reviews, plF.reviews]);
  const un = fraserOrder().filter(id => !fi[id]);
  check("M-8 the first fresh Fraser item is the first Fraser item not started yet", plAll.fresh[0] === un[0], [plAll.fresh, un[0]]);
  const keys0 = await ev(`Object.keys(localStorage).sort()`);
  await goTap(); await playSession({});
  const keys1 = await ev(`Object.keys(localStorage).sort()`);
  check("M-8 a finished session adds only the klip key pd3.klip.v1 (PD3-28)", deq(keys1.filter(k => !keys0.includes(k)), ["pd3.klip.v1"]) && keys0.every(k => keys1.includes(k)) && keys1.includes("pd3-ord:progress:v1"), [keys0, keys1]);
  check("M-8 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── M-9 screenshots and layout at 375 and 1280, light and dark (AC-13) ──────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  await loadM({});
  const d15 = (await walkDay({}, T)).flat();
  const rest15 = Object.fromEntries(d15.map(id => [id, mk({ box: 2, due: addDays(T, 30), seen: T, last: T, step: 2 })]));
  const part12 = Object.fromEntries(d15.slice(0, 12).map(id => [id, mk({ box: 2, due: addDays(T, 30), seen: T, last: T, step: 2 })]));
  const rc = ORD.reading.find(w => w.chunk);
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    const th = dark ? "dark" : "light", P = `M-9 ${width} ${th}`, nm = v => `M9-${width}-${th}-${v}`;
    const view = async (name, seed, ld, act) => { await loadM(seed, { width, dark, ...ld }); if (act) await act(); await sleep(200); check(`${P} ${name}: no horizontal scroll`, await noScroll()); await shot(nm(name)); };
    const review = (id, o = {}) => seedP({ [id]: mk({ box: 0, due: T, step: 0, ...o }) });
    await view("phrase-meet", review("p:hvordan_gaar_det"), {}, goTap);
    await view("oral-meet", review("o:hjaelpe_andre"), {}, goTap);
    if (rc) await view("reading-meet-brug", review(rc.id), {}, goTap);
    await view("oral-fill", seedP({ "o:hjaelpe_andre": mk({ box: 2, due: T, step: 5 }) }), {}, goTap);
    await view("senses-open", review("gentage"), { xm: ["gentage"], ordMore: MORE }, async () => { await goTap(); await tap("details.ord-explain summary", 150); });
    await view("start-more", seedP(rest15), {});
    check(`${P} start-more: Øv mere and Gentag are visible and at least 48 px high`, await vis("#ordMore") && await vis("#ordRepeat") && (await rect("#ordMore")).h >= 48 && (await rect("#ordRepeat")).h >= 48, [await rect("#ordMore"), await rect("#ordRepeat")]);
    await loadM(seedP(part12), { width, dark }); await goTap();
    await playSession({});
    await sleep(200); check(`${P} end-more: #ordMoreEnd visible, no horizontal scroll`, await vis("#ordMoreEnd") && await noScroll()); await shot(nm("end-more"));
    if (width === 375 && !dark) {
      await view("build-7", seedP({ "p:det_gaar_fint": mk({ box: 2, due: T, step: 4 }) }), {}, goTap);
      check(`${P} the 7-token phrase Byg sætningen fits: every tile inside the viewport`, await ev(`[...document.querySelectorAll("#ordBank button")].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })`) && await count("#ordBank button") === 9, await count("#ordBank button"));
      await loadM({}, { width, today: "2026-12-20" }); await goTap();
      await playSession({ onMatch: async () => { await sleep(100); await shot("M9-375-light-match-mixed"); check("M-9 375 mixed Match par (Fraser, phrase and oral tiles): no horizontal scroll, the tiles are mixed sources", await noScroll() && await ev(`new Set([...document.querySelectorAll("#ordCard button.ord-tile[data-side=da]")].map(b => (b.dataset.word.includes(":") ? b.dataset.word[0] : "f"))).size >= 3`)); return null; } });
    }
  }
  check("M-9 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── N Gentag goes through every learnt item (T-1 / P-1), button weight (P-2), notes (P-5 / P-6 / P-7, T-4) ─────────────
{
  const e0 = consoleErrors.length;
  await loadM({});
  const pool = [...ORD.words, ...ORD.phrases, ...ORD.oral].map(w => w.id);
  const rr = (items, state, ids) => ev(`window.__ordPlanRepeat(${J({ v: 1, items })}, ${J(T)}, ${J(state)}, ${J(ids)})`);
  for (const N of [9, 17, 20, 44, 60]) {
    const ids = pool.slice(0, N), items = Object.fromEntries(ids.map((id, i) => [id, mk({ box: i % 5, due: addDays(T, 3), seen: addDays(T, -3), last: addDays(T, -3), w: i % 3 })]));
    const need = Math.ceil(N / 8), rounds = [], met = new Set();
    let state = null;
    for (let r = 0; r < need; r++) { const pl = await rr(items, state, ids); rounds.push(pl.reviews); pl.reviews.forEach(i => met.add(i)); state = { last: pl.reviews, cycle: [...new Set([...pl.cycle, ...pl.reviews])] }; }
    const boxes = rounds.map(rd => rd.map(i => items[i].box)), full = Math.floor(N / 8);
    const strongest = ids.filter(i => items[i].box === 4);
    check(`N-1 N = ${N}: every learnt item is met within ceil(N/8) = ${need} rounds, the strongest too`, met.size === N && strongest.every(i => met.has(i)), [met.size, N, rounds.map(r => r.length)]);
    const others = ids.filter(i => !rounds[0].includes(i)).map(i => items[i].box);
    check(`N-1 N = ${N}: round 1 holds the weakest items, and inside every full round the box never goes down (weakest first)`, boxes.slice(0, full).every(b => b.every((x, i) => i === 0 || x >= b[i - 1])) && (!others.length || Math.max(...boxes[0]) <= Math.min(...others)), boxes[0]);
    const nx = await rr(items, state, ids);
    check(`N-1 N = ${N}: after the cycle a new one starts with the weakest items again`, deq(nx.reviews, rounds[0]) && nx.cycle.length === 0, nx.reviews);
  }
  { const ids = pool.slice(0, 17), items = Object.fromEntries(ids.map((id, i) => [id, mk({ box: i % 5, due: addDays(T, 3), seen: addDays(T, -3), last: addDays(T, -3) })]));
    const a = await rr(items, ids.slice(0, 3), ids), b = await rr(items, { last: ids.slice(0, 3) }, ids), c = await rr(items, { last: "x", cycle: 5 }, ids), d = await rr(items, null, ids);
    check("N-1 old saved shapes load: a plain array and {last} (no cycle) count as met; odd values are ignored", !a.reviews.some(i => ids.slice(0, 3).includes(i)) && deq(a.reviews, b.reviews) && c.reviews.length === 8 && d.reviews.length === 8, [a.reviews, c.reviews]); }
  // the real page: two Gentag rounds, all answered, share no item while others remain; T-4: answering 3 saves exactly those 3
  const ids17 = ORD.words.map(w => w.id);
  const seed17 = seedP(Object.fromEntries(ids17.map((id, i) => [id, mk({ box: 2, due: addDays(T, 5), run: 1, step: 2, seen: addDays(T, -3), last: addDays(T, -3), w: i % 2 })])));
  await load(seed17);
  await tap("#ordRepeat", 250);
  const answered = [];
  for (let i = 0; i < 3; i++) {
    const w = (await card()).word, n = (await choices()).find(x => x.t === enOf(w)).n;
    await markCard(); await tap(`#ordCard button.ord-choice[data-n="${n}"]`, 150); await waitSheet(); answered.push(w); await tap("#ordCont", 200); await nextCard();
  }
  await toStart();
  const rk = JSON.parse((await lsGet("pd3-ord:repeat:v1")) || "null");
  check("N-2 (T-4) answering 3 of 8 Gentag words and leaving saves exactly those 3, in `last` and in `cycle`", !!rk && rk.v === 1 && deq(rk.last, answered) && deq([...rk.cycle].sort(), [...answered].sort()), rk);
  await tap("#ordRepeat", 250);
  const first2 = (await card()).word;
  check("N-2 the next Gentag round starts with an item that was not met yet", !answered.includes(first2), [first2, answered]);
  await load(seed17); await tap("#ordRepeat", 250);
  const l1 = await playSession({});
  const r1 = new Set(l1.cards.map(c => c.word).filter(Boolean));
  await tap("#ordRepeatEnd", 250);
  const l2 = await playSession({});
  const r2 = new Set(l2.cards.map(c => c.word).filter(Boolean));
  check("N-2 two Gentag rounds through the UI (17 learnt words, all answered): 8 + 8 different words, the second shares none with the first", !l1.bad && !l2.bad && r1.size === 8 && r2.size === 8 && ![...r2].some(w => r1.has(w)), [[...r1], [...r2]]);
  // P-5: no phrase repeated in its own form line
  const ph = ORD.phrases.find(p => /^Længere: /.test(p.forms || ""));
  if (ph) { await loadM(seedP({ [ph.id]: mk({ box: 0, due: T, step: 0 }) })); await goTap(); check("N-3 (P-5) a phrase whose form line is «Længere: <phrase>» shows no form line", !await exists(".ord-forms"), await txt(".ord-forms")); }
  // P-6: the main sense is not listed again
  await loadM(seedP({ gentage: mk({ box: 0, due: T, step: 0 }) }), { xm: ["gentage"], ordMore: MORE }); await goTap();
  await tap("details.ord-explain summary", 250);
  const lis = await ev(`[...document.querySelectorAll("details.ord-explain .ord-x-mean ol li")].map(li => li.textContent)`);
  check("N-3 (P-6) the panel's Betydning list (it replaces Andre betydninger) holds the senses in our own words, none of them the card's English line", lis.length >= 2 && !lis.some(x => /To repeat\.?$/i.test(x)), lis);
  check("N-3 (P-7) #ordGo describes itself by its line", await attr("#ordGo", "aria-describedby") === "ordGoLine", null);
  check("N-3 no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ══ PD3-21: shuffled rounds and Vælg selv (S-1 … S-9) ═════════════════════════════════════════════════════════════
{
  const e0 = consoleErrors.length;
  const CKEY = "pd3-ord:choice:v1", OKEY = "pd3-ord:open:v1", RKEY = "pd3-ord:repeat:v1";
  const FAMS = ["arbejde", "uddannelse", "klima", "sundhed", "unge_born", "medier", "samfund"];
  const P1 = items => ({ v: 1, items });
  const plan2 = (p, day, o) => ev(`window.__ordPlan(${J(p)}, ${J(day)}, null, ${J(o || {})})`);
  const more2 = (p, day, o) => ev(`window.__ordPlanMore(${J(p)}, ${J(day)}, ${J(o || {})})`);
  const rep2 = (p, day, st, o) => ev(`window.__ordPlanRepeat(${J(p)}, ${J(day)}, ${J(st)}, null, ${J(o || {})})`);
  // against the device width: with mobile emulation window.innerWidth grows with content that is too wide
  const fits = width => ev(`document.documentElement.scrollWidth <= ${width} && window.innerWidth <= ${width}`);
  const many = async (n, expr) => ev(`Array.from({ length: ${n} }, (_, i) => (${expr})(i + 1))`);
  const fpOf = id => /^(p:|[^:]+$)/.test(id);
  await loadM({});
  const ORAL = ORD.oral, TOPS = ORD.topics, famOfT = Object.fromEntries(TOPS.map(x => [x.key, x.family]));
  const W = Object.fromEntries(allItems().map(w => [w.id, w]));
  const orderFirst = (await plan2(P1({}), "2026-12-19")).fresh;

  // S-1 the seeded planner
  {
    const none = await plan2(P1({}), "2026-12-19"), plain = await plan({ v: 1, items: {} }, "2026-12-19");
    check("S-1 no seed: the old fixed order, the same every time", deq(none, plain) && deq(none.fresh, orderFirst), none.fresh);
    check("S-1 the same seed gives the same plan", deq(await plan2(P1({}), "2027-01-05", { seed: 7 }), await plan2(P1({}), "2027-01-05", { seed: 7 })));
    const runs = day => many(20, `s => window.__ordPlan(${J(P1({}))}, ${J(day)}, null, { seed: s }).fresh`);
    const early = await runs("2026-12-19"), late = await runs("2027-01-05");
    check("S-1 20 seeds give several different first items", new Set(early.map(f => f[0])).size >= 4, [...new Set(early.map(f => f[0]))]);
    check("S-1 the mix pattern stays FOFOF, and FOFOR with reading words", early.every(f => pat(f) === "FOFOF") && late.every(f => pat(f) === "FOFOR"), [early.map(pat), late.map(pat)]);
    check("S-1 every oral pick is from the first unfinished topic", [...early, ...late].flat().filter(i => i.startsWith("o:")).every(i => W[i].topic === ORAL[0].topic));
    check("S-1 reading picks are all pri 1, and vary", late.every(f => W[f[4]].pri === 1) && new Set(late.map(f => f[4])).size > 1, late.map(f => f[4]));
    const two = JSON.parse(JSON.stringify(ORD)); delete two.audio; delete two.slow;
    const fp = [...two.words, ...two.phrases]; fp.forEach((w, i) => { w.unit = i < fp.length / 2 ? 1 : 2; });
    const unit2 = new Set(fp.filter(w => w.unit === 2).map(w => w.id));
    await loadM({}, { ordData: two });
    const u = await runs("2026-12-19");
    check("S-1 no unit 2 item while unit 1 has enough left", u.every(f => !f.some(i => unit2.has(i))) && new Set(u.map(f => f[0])).size > 1, u[0]);
    await loadM({});
  }

  // S-2 reviews: cut first, then shuffled
  {
    const ids = [...ORD.words, ...ORD.phrases].slice(0, 25).map(w => w.id);
    const items = Object.fromEntries(ids.map((id, i) => [id, mk({ box: 2, due: addDays(T, -i), step: 2 })]));
    const r = await many(12, `s => window.__ordPlan(${J(P1(items))}, ${J(T)}, null, { seed: s })`);
    const want = J(ids.slice(5).sort());
    check("S-2 25 due: every seed holds the 20 most overdue, no new words", r.every(p => J([...p.reviews].sort()) === want && !p.fresh.length), r[0].reviews.length);
    check("S-2 … in different orders", new Set(r.map(p => J(p.reviews))).size > 6);
    const due = IDS.slice(0, 3), fejl = IDS.slice(3, 5);
    const seed = Object.fromEntries([...due.map(id => [id, mk({ box: 2, due: T, step: 2 })]), ...fejl.map(id => [id, mk({ box: 0, due: T, step: 1, fejl: addDays(T, -1) })])]);
    await loadM(seedP(seed), { ordSeed: 5 }); await goTap();
    const log = await playSession({});
    const isNew = w => !seed[w];
    const words = log.cards.map(c => c.word).filter(Boolean);
    check("S-2 UI: 3 due + 2 Fejl + 5 new: no new word's card before the last review's", !log.bad && words.filter(isNew).length >= 10 && words.findIndex(isNew) > Math.max(...[...due, ...fejl].map(id => words.lastIndexOf(id))), words);
  }

  // S-3 a round does not open with the previous round's item
  {
    const open = async sel => { await tap(sel, 250); const c = await card(); await toStart(); return c && c.word; };
    const firstQuestion = async () => { for (let i = 0; i < 8; i++) { const c = await card(); if (c.kind !== "meet") return c.word; await markCard(); await tap("#ordNext", 150); await nextCard(); } return null; };
    const alt = a => a.length > 1 && a.every((w, i) => w && (i === 0 || w !== a[i - 1]));
    const series = async (sel, name, seed, o = {}) => {
      await loadM(seed, { ordSeed: 1, ...o });
      const a = [];
      for (let i = 0; i < 6; i++) a.push(await open(sel));
      for (let i = 0; i < 3; i++) { await reload(); a.push(await open(sel)); }
      check(`S-3 ${name}: 6 starts with ✕ and 3 after a reload never open with the item before`, alt(a), a);
      return a;
    };
    await series("#ordGo", "Øv nu (5 new)", {});
    const seen15 = [...ORD.words].slice(0, 15).map(w => w.id);
    await series("#ordMore", "Øv mere", seedP(itemsOf(seen15, T, { seen: T, last: T })));
    await series("#ordRepeat", "Gentag", seedP(itemsOf(IDS, T)));
    const pair = { [IDS[0]]: mk({ box: 1, due: T, step: 1 }), [IDS[1]]: mk({ box: 3, due: T, step: 2 }) };
    const rest = Object.fromEntries(seen15.filter(id => !pair[id]).map(id => [id, mk({ box: 2, due: addDays(T, 9), seen: T, last: T, step: 2 })]));
    await series("#ordGo", "a chunk of one box-1 and one box-3 word", seedP({ ...pair, ...rest }));
    for (const box of [2, 1]) {
      const due = { [IDS[0]]: mk({ box, due: T, step: 2 }) };
      await series("#ordGo", `1 due (box ${box}) + 5 new`, seedP(due));
      await tap("#ordGo", 250);
      const q = await firstQuestion(); await toStart();
      check(`S-3 1 due (box ${box}) + 5 new: the first question is still the due word`, q === IDS[0], q);
    }
    const one = { [IDS[0]]: mk({ box: 3, due: T, step: 2 }), ...Object.fromEntries([...ORD.words].slice(1, 16).map(w => [w.id, mk({ box: 2, due: addDays(T, 9), seen: T, last: T, step: 2 })])) };
    await loadM(seedP(one), { ordSeed: 1 });
    const a = [await open("#ordGo"), await open("#ordGo"), await open("#ordGo")];
    check("S-3 a round with a single item repeats its opening", a.every(w => w === IDS[0]), a);
    await loadM({}, { ordSeed: null });
    const b = [];
    for (let i = 0; i < 6; i++) b.push(await open("#ordGo"));
    check("S-3 with __ordSeed unset (as for a user) openings alternate too", alt(b), b);
    check("S-3 the previous opening is stored under its own key", JSON.parse(await lsGet(OKEY)).id === b[5], await lsGet(OKEY));
    await loadM({ [OKEY]: "{broken" }, { ordSeed: 2 });
    check("S-3 a broken stored opening is ignored", !!await open("#ordGo"));
  }

  // S-4 every kind of choice holds only its own items
  {
    await loadM({});
    const day = "2027-01-05";
    const all = allItems().map(w => w.id);
    const items = {};
    all.forEach((id, i) => {
      if (i % 3 === 0) items[id] = mk({ box: 2, due: i % 2 ? T : addDays(day, 20), step: 2 });
      if (i % 12 === 0) items[id] = mk({ box: 0, due: day, step: 1, fejl: addDays(day, -1) });
    });
    const member = c => id => {
      const w = W[id];
      if (c === "hverdag") return fpOf(id);
      if (c === "fejl") return !!items[id] && items[id].fejl !== null && items[id].fejl >= addDays(day, -7);
      if (c.startsWith("fam:")) return id.startsWith("o:") && famOfT[w.topic] === c.slice(4);
      return id.startsWith("o:") && w.topic === c.slice(6);
    };
    check("S-4 every topic's family has a label (7 families, 37 topics)", TOPS.length === 37 && TOPS.every(x => FAMS.includes(x.family)) && FAMS.every(f => TOPS.some(x => x.family === f)), TOPS.length);
    for (const c of ["hverdag", ...FAMS.map(f => "fam:" + f), "topic:medier", "topic:" + TOPS[0].key, "topic:" + TOPS[20].key, "fejl"]) {
      const o = { choice: c, seed: 3 }, p = await plan2(P1(items), day, o), m = await more2(P1(items), day, o), g = await rep2(P1(items), day, null, o);
      const ids = [...p.reviews, ...p.fresh, ...m.fresh, ...g.reviews];
      check(`S-4 ${c}: every id of the three planners is a member`, ids.length > 0 && g.reviews.length > 0 && ids.every(member(c)) && (c !== "fejl" || (!p.fresh.length && !m.fresh.length)), ids.filter(i => !member(c)(i)));
    }
  }

  // S-5 the day's caps in a choice
  {
    const c = { choice: "topic:medier", seed: 2 };
    const seen = [...ORD.words, ...ORD.phrases].slice(0, 15).map(w => w.id);
    const s15 = itemsOf(seen, T, { seen: T, last: T });
    const p = await plan2(P1(s15), T, c), m = await more2(P1(s15), T, c);
    check("S-5 15 new today: no new words in a topic, Øv mere gives 5 of the topic", p.fresh.length === 0 && m.fresh.length === 5 && m.fresh.every(i => W[i].topic === "medier"), [p.fresh, m.fresh]);
    const dueAway = n => Object.fromEntries(ORD.oral.filter(w => w.topic !== "medier").slice(0, n).map(w => [w.id, mk({ box: 2, due: T, step: 2 })]));
    const a = await plan2(P1(dueAway(61)), T, c), b = await plan2(P1(dueAway(101)), T, c);
    check("S-5 61 due elsewhere: cap 5; 101: cap 0 and nothing new", a.cap === 5 && a.fresh.length === 5 && a.outside === 61 && b.cap === 0 && b.fresh.length === 0 && b.outside === 101, [a.cap, a.fresh.length, b.cap, b.fresh.length]);
    const round = (await plan2(P1({}), T, c)).fresh;
    const after = itemsOf(round, T, { seen: T, last: T });
    const next = (await plan2(P1(after), T, { seed: 2 })).fresh;
    check("S-5 after a topic round the next Alt blandet round evens out with Fraser items", round.length === 5 && next.length === 5 && pat(next) === "FFFFR", pat(next));
  }

  // S-6 Mine fejl and the Gentag cycle
  {
    const [a, b, c, d] = IDS;
    const items = { [a]: mk({ box: 0, due: T, step: 1, fejl: addDays(T, -8) }), [b]: mk({ box: 0, due: T, step: 1, fejl: addDays(T, -7) }),
      [c]: mk({ box: 0, due: T, step: 1, fejl: addDays(T, -1) }), [d]: mk({ box: 0, due: T1, step: 1, fejl: T, last: T }) };
    const p = await plan2(P1(items), T, { choice: "fejl" }), g = await rep2(P1(items), T, null, { choice: "fejl" });
    check("S-6 Mine fejl: T−8 out, T−7 and T−1 in, today's mistake only in Gentag", deq(p.reviews, [b, c]) && deq([...g.reviews].sort(), [b, c, d].sort()), [p.reviews, g.reviews]);
    await loadM({ ...seedP({ [c]: items[c] }), [CKEY]: "fejl" });
    await goTap(); const log = await playSession({});
    const st = (await stored()).items[c];
    check("S-6 a right answer on a later day removes it from Mine fejl", !log.bad && st.fejl === null && !(await plan2(P1({ [c]: st }), T1, { choice: "fejl" })).reviews.length, st);
    const topicWords = ORD.oral.filter(w => w.topic === "medier").slice(0, 3).map(w => w.id), away = [a, b];
    await loadM({ ...seedP(itemsOf([...topicWords, ...away], T)), [CKEY]: "topic:medier", [RKEY]: { v: 1, last: away, cycle: away } });
    await tap("#ordRepeat", 250);
    const l = await playSession({});
    const rk = JSON.parse(await lsGet(RKEY));
    check("S-6 a Gentag round in a topic keeps the ids outside the choice in the cycle", !l.bad && away.every(i => rk.cycle.includes(i)) && topicWords.every(i => rk.cycle.includes(i)), rk);
  }

  // S-7 choosing, remembering, going back
  {
    await loadM(seedP(itemsOf(IDS, T)));
    const name = () => txt("#ordPickBtn .ord-pick-name b");
    const before = await lsGet(KEY);
    check("S-7 Alt blandet by default: «Vælg selv ▾», no ✕", await name() === "Alt blandet" && await txt(".ord-pick-r") === "Vælg selv ▾" && !await vis("#ordPickAll"), await txt("#ordPickBtn"));
    await tap("#ordPickBtn", 200);
    check("S-7 the picker: 3 rows, 7 closed families, the current row marked", await ev(`document.querySelector("#ordPick").open`) && await count("#ordPickBody > .ord-prow") === 3 && await count("#ordPickBody details.ord-fam") === 7 && await count("#ordPickBody details[open]") === 0 && await count('#ordPick [data-choice^="topic:"]') === 37 && await attr('#ordPick [data-choice="all"]', "aria-current") === "true");
    check("PD3-33 no own words: the picker prints no null", await ev(`(() => { const w = document.createTreeWalker(document.querySelector("#ordPickBody"), NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.nodeValue.trim() === "null") return false; return true; })()`) === true);
    await tap('#ordPick details[data-fam="medier"] summary', 150);
    await tap('#ordPick [data-choice="topic:medier"]', 250);
    check("S-7 a tap saves, closes, re-renders and returns the focus", !await ev(`document.querySelector("#ordPick").open`) && await lsGet(CKEY) === "topic:medier" && await name() === "Medier" && await vis("#ordPickAll") && await ev(`document.activeElement.id`) === "ordPickBtn", [await lsGet(CKEY), await name()]);
    check("S-7 the progress value is byte-identical after choosing", await lsGet(KEY) === before);
    const keys = () => ev(`Object.keys(localStorage).sort()`);
    const k0 = await keys(); await goTap(); const c = await card(); await toStart(); const k1 = await keys();
    check("S-7 the round holds only the topic's words; with the fixed order no key is added", W[c.word].topic === "medier" && deq(k1, k0), [c.word, k0, k1]);
    await reload();
    check("S-7 the choice survives a reload", await name() === "Medier", await name());
    await tap("#ordPickBtn", 200);
    check("S-7 the current choice's family starts open", await count("#ordPickBody details[open]") === 1 && await attr('#ordPick [data-choice="topic:medier"]', "aria-current") === "true");
    await tap("#ordPickClose", 200);
    await tap("#ordPickAll", 250);
    check("S-7 ✕ goes back to Alt blandet in one tap", await name() === "Alt blandet" && await lsGet(CKEY) === "all" && !await vis("#ordPickAll"), await lsGet(CKEY));
    await loadM(seedP(itemsOf(IDS, T)), { ordSeed: 4 });
    const s0 = await keys(); await goTap(); await toStart(); const s1 = await keys();
    check("S-7 with shuffle on, a round adds only the open key", deq(s1.filter(k => !s0.includes(k)), [OKEY]), [s0, s1]);
    for (const v of ["topic:nope", "fam:", "{}"]) {
      await loadM({ [CKEY]: v });
      check(`S-7 stored «${v}» acts as Alt blandet and stays stored`, await name() === "Alt blandet" && await lsGet(CKEY) === v && await vis("#ordGo"), await name());
    }
  }

  // S-8 the hint and the empty states
  {
    const med = ORD.oral.filter(w => w.topic === "medier").map(w => w.id);
    const choose = v => ({ [CKEY]: v });
    for (const n of [0, 1, 3]) {
      await loadM({ ...seedP(Object.fromEntries(IDS.slice(0, n).map(id => [id, mk({ box: 2, due: T, step: 2 })]))), ...choose("topic:medier") });
      const want = n === 0 ? null : n === 1 ? "1 ord uden for dit valg venter på gentagelse." : "3 ord uden for dit valg venter på gentagelse.";
      check(`S-8 hint for ${n} words due outside the choice`, n === 0 ? !await vis("#ordOutside") : await vis("#ordOutside") && await txt("#ordOutside") === want, await txt("#ordOutside"));
    }
    await loadM({ ...seedP(Object.fromEntries(IDS.slice(0, 1).map(id => [id, mk({ box: 2, due: T, step: 2 })]))), ...choose("topic:medier") }, { lang: "en" });
    check("S-8 English hint for 1 word", await txt("#ordOutside") === "1 word outside your choice is waiting for review.", await txt("#ordOutside"));
    const rest = () => ev(`[...document.querySelectorAll("#ordRest p")].map(p => p.textContent)`);
    const shown = () => ev(`["#ordGo", "#ordRepeat", "#ordMore", "#ordAll"].filter(s => ${V}(document.querySelector(s)))`);
    const cls = () => attr("#ordAll", "class");
    await loadM({ ...seedP(itemsOf(med, T)), ...choose("topic:medier") });
    check("S-8 a finished topic: the rest text with the next review, Gentag and «Skift til Alt blandet»", deq(await shown(), ["#ordRepeat", "#ordAll"]) && (await rest())[0] === "Ikke mere i «Medier» lige nu." && /^Næste gentagelse/.test((await rest())[1]) && !/solid/.test(await cls()), [await shown(), await rest()]);
    await shot("S8-topic-rest");
    await tap("#ordAll", 250);
    check("S-8 «Skift til Alt blandet» sets all and focuses the main button", await lsGet(CKEY) === "all" && await vis("#ordGo") && await ev(`document.activeElement.id`) === "ordGo");
    const seen15 = itemsOf([...ORD.words].slice(0, 15).map(w => w.id), T, { seen: T, last: T });
    await loadM({ ...seedP(seen15), ...choose("topic:medier") });
    check("S-8 cap reached in an unstarted topic: «5 nye ord» and Alt blandet", deq(await shown(), ["#ordMore", "#ordAll"]) && !/solid/.test(await cls()), await shown());
    await loadM(choose("fejl"));
    check("S-8 no mistakes at all: the text and a solid «Skift til Alt blandet»", deq(await shown(), ["#ordAll"]) && deq(await rest(), ["Ingen fejl at rette lige nu."]) && /solid/.test(await cls()), [await shown(), await rest()]);
    await shot("S8-fejl-empty");
    await loadM({ ...seedP({ [IDS[0]]: mk({ box: 0, due: T1, step: 1, fejl: T, last: T }) }), ...choose("fejl") });
    check("S-8 only today's mistake: the two lines and Gentag", deq(await shown(), ["#ordRepeat", "#ordAll"]) && deq(await rest(), ["Ingen fejl at rette lige nu.", "Fejl fra i dag, som kommer igen i morgen: 1."]) && (await txt("#ordRepeatLine")) === "1 ord med fejl de sidste 7 dage" && await (async () => { await tap(".langbtn", 200); const one = await txt("#ordRepeatLine"); await tap(".langbtn", 200); return one === "1 word with mistakes in the last 7 days"; })(), [await rest(), await txt("#ordRepeatLine")]);
    // end screens
    await loadM({ ...seedP({ [IDS[0]]: mk({ box: 0, due: T, step: 1, fejl: addDays(T, -1) }) }), ...choose("fejl") });
    await goTap(); await playSession({});
    check("S-8 end of Mine fejl, the mistake fixed: the rest text, a solid «Skift til Alt blandet», no Øv mere", await vis("#ordAllEnd") && /solid/.test(await attr("#ordAllEnd", "class")) && !await exists("#ordRepeatEnd") && !await exists("#ordMoreEnd") && !await exists("#ordAgain") && /Ingen fejl/.test(await txt(".ord-end-rest")), await txt(".ord-end-rest"));
    await tap("#ordAllEnd", 250);
    check("S-8 the end screen's button returns to the start screen on Alt blandet", await vis("#ordStart") && await lsGet(CKEY) === "all");
    await loadM({ ...seedP({ ...seen15, [med[0]]: mk({ box: 2, due: T, step: 2 }) }), ...choose("topic:medier") });
    await goTap(); await playSession({});
    check("S-8 end of a topic with nothing left: rest text, Gentag, Øv mere of the topic and the way back", await vis("#ordAllEnd") && await vis("#ordRepeatEnd") && await vis("#ordMoreEnd") && /Ikke mere i «Medier»/.test(await txt(".ord-end-rest")), await txt(".ord-end-rest"));
    await tap("#ordMoreEnd", 250);
    check("S-8 Øv mere from that end screen stays in the topic", W[(await card()).word].topic === "medier", await card());
    await toStart();
  }

  // S-9 layout, picker sizes, keyboard, language
  {
    const longest = "topic:" + [...TOPS].sort((a, b) => b.title.length - a.title.length)[0].key;
    const choices9 = ["all", longest, "fejl"];
    const state = day => seedP({ [IDS[0]]: mk({ box: 0, due: day, step: 1, fejl: addDays(day, -1), seen: addDays(day, -5), last: addDays(day, -1) }) });
    const goB = async () => { const r = await rect("#ordGo"); return r ? Math.round(r.b) : null; };
    const worst = [];
    for (const day of ["2026-12-19", "2027-01-05"]) for (const c of choices9) {
      for (let s = 1; s <= 10; s++) {
        await loadM({ ...state(day), [CKEY]: c }, { width: 375, today: day, ordSeed: s });
        worst.push([day, c, s, await goB(), await fits(375)]);
      }
    }
    check("S-9 375×812: Øv nu ends at or above 667 for Alt blandet, the longest topic and Mine fejl on two days over 10 seeds", worst.every(x => x[3] !== null && x[3] <= 667 && x[4]), worst.filter(x => !(x[3] !== null && x[3] <= 667 && x[4])).slice(0, 3).concat([["max", Math.max(...worst.map(x => x[3]))]]));
    await loadM(state(T), { width: 375 });
    const every = ["all", "hverdag", "fejl", ...FAMS.map(f => "fam:" + f), ...TOPS.map(x => "topic:" + x.key)];
    const bad = await ev(`${J(every)}.filter(c => { localStorage.setItem(${J(CKEY)}, c); window.dispatchEvent(new StorageEvent("storage", { key: ${J(CKEY)} })); const b = document.querySelector("#ordGo"); return (!b.hidden && b.getBoundingClientRect().bottom > 667) || [...document.querySelectorAll("#ordFan span")].some(s => s.scrollWidth > s.clientWidth || s.scrollHeight > s.clientHeight) || document.documentElement.scrollWidth > 375 || innerWidth > 375 || document.querySelector("#ordPickBtn").getBoundingClientRect().height < 48; })`);
    check("S-9 every one of the 47 choices at 375: Øv nu ≤ 667, no sideways scroll, the row at least 48 px", deq(bad, []), bad);
    check("S-9 the fan shows 3 tiles on the phone", await ev(`[...document.querySelectorAll("#ordFan span")].filter(${V}).length`) <= 3);
    // the fan shows whole words: nothing clipped, no ellipsis, every tile inside the screen
    const cut = () => ev(`[...document.querySelectorAll("#ordFan span")].filter(${V}).filter(s => { const r = s.getBoundingClientRect(); return s.scrollWidth > s.clientWidth || s.scrollHeight > s.clientHeight || getComputedStyle(s).textOverflow === "ellipsis" || r.left < 0 || r.right > 375; }).map(s => s.textContent)`);
    const longWords = [...allItems()].sort((a, b) => b.da.length - a.da.length).slice(0, 3);
    const fanBad = [], fanEnds = [];
    for (const lang of ["da", "en"]) for (const c of ["all", "fejl"]) {
      const its = Object.fromEntries(longWords.map(w => [w.id, mk({ box: 2, due: T, step: 2, fejl: addDays(T, -1) })]));
      await loadM({ ...seedP(its), [CKEY]: c }, { width: 375, lang, ordSeed: 1 });
      const words = await ev(`[...document.querySelectorAll("#ordFan span")].filter(${V}).map(s => s.textContent)`);
      fanEnds.push(await goB());
      if (words.length !== 3 || !longWords.every(w => words.includes(w.da)) || (await cut()).length || !await fits(375)) fanBad.push([lang, c, words, await cut()]);
      await shot(`S9-375-fan-longest-${c}-${lang}`);
    }
    check("S-9 the three longest words in the data show whole in da and en, and Øv nu still ends at or above 667", !fanBad.length && fanEnds.every(b => b !== null && b <= 667), [fanBad.slice(0, 2), fanEnds, longWords.map(w => w.da)]);
    const seeds = [];
    for (let s = 1; s <= 10; s++) for (const lang of ["da", "en"]) {
      await loadM({}, { width: 375, lang, ordSeed: s, today: "2027-01-05" });
      const c = await cut(); if (c.length || !(await goB() <= 667)) seeds.push([s, lang, c, await goB()]);
    }
    check("S-9 no fan word is truncated over 10 random rounds in both languages", !seeds.length, seeds.slice(0, 3));
    for (const width of [375, 1280]) for (const dark of [false, true]) for (const lang of ["da", "en"]) {
      const P = `S9-${width}-${dark ? "dark" : "light"}-${lang}`;
      await loadM({ ...state(T), [CKEY]: longest }, { width, dark, lang });
      check(`${P} start: Øv nu in reach, no sideways scroll, ✕ 48 px`, (width > 599 || await goB() <= 667) && await fits(width) && (await rect("#ordPickAll")).w >= 48 && (await rect("#ordPickAll")).h >= 48, [await goB()]);
      await shot(P + "-start");
      await tap("#ordPickBtn", 200);
      await ev(`document.querySelectorAll("#ordPick details").forEach(d => { d.open = true; }); 1`);
      const small = await ev(`[...document.querySelectorAll("#ordPick button, #ordPick summary")].filter(${V}).filter(b => b.getBoundingClientRect().height < 48).map(b => b.textContent)`);
      check(`${P} picker: every row at least 48 px, no sideways scroll, inside 86dvh`, deq(small, []) && await ev(`(() => { const d = document.querySelector("#ordPick"); return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().height <= innerHeight * 0.86 + 1; })()`), small.slice(0, 3));
      await shot(P + "-picker");
      await tap("#ordPickClose", 200);
      await loadM({ ...seedP(Object.fromEntries(IDS.map(id => [id, mk({ box: 2, due: T, step: 2 })]))), [CKEY]: longest }, { width, dark, lang });
      check(`${P} hint: no sideways scroll`, await fits(width)); await shot(P + "-hint");
      await loadM({ [CKEY]: "fejl" }, { width, dark, lang });
      check(`${P} empty: no sideways scroll`, await fits(width)); await shot(P + "-empty");
    }
    const press = async (k, code, vk, text) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, text }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk }); await sleep(200); };
    await loadM({}, { width: 375 });
    const isOpen = () => ev(`document.querySelector("#ordPick").open`), focused = () => ev(`document.activeElement.id || document.activeElement.dataset.choice || document.activeElement.tagName`);
    await ev(`document.querySelector("#ordPickBtn").focus(); 1`);
    await press("Enter", "Enter", 13, "\r");
    check("S-9 Enter opens the picker on the current row", await isOpen() && await focused() === "all", await focused());
    await escKey();
    check("S-9 Esc closes it and the focus returns", !await isOpen() && await focused() === "ordPickBtn", await focused());
    await press(" ", "Space", 32, " ");
    check("S-9 Space opens it too", await isOpen());
    await ev(`document.querySelector('#ordPick [data-choice="hverdag"]').focus(); 1`);
    await press("Enter", "Enter", 13, "\r");
    check("S-9 Enter on a row chooses it", !await isOpen() && await lsGet(CKEY) === "hverdag" && await focused() === "ordPickBtn", await lsGet(CKEY));
    await ev(`window.__marker2 = 1; 1`);
    await tap(".langbtn", 200);
    check("S-9 the language switch changes the row in place", await ev(`window.__marker2`) === 1 && /^Choose: /.test(await attr("#ordPickBtn", "aria-label")) && await txt("#ordAll") === "Switch to Everything mixed" && await txt(".ord-pick-name b") === "Hverdag & fraser", await attr("#ordPickBtn", "aria-label"));
  }
  check("S no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ══ PD3-22: Egne ord (E-1 … E-8) ═════════════════════════════════════════════════════════════════════════════════════
{
  const e0 = consoleErrors.length;
  const CKEY = "pd3-ord:choice:v1";
  const P1 = items => ({ v: 1, items });
  const plan2 = (p, day, o) => ev(`window.__ordPlan(${J(p)}, ${J(day)}, null, ${J(o || {})})`);
  const loadE = (seed = {}, o = {}) => load(seed, { src: null, own: true, ...o });
  await loadE({}, { audio: true });
  const OWN = await ev(`window.ORD.own`), AUD = await ev(`window.ORD.audio || {}`);
  const ownWords = OWN.filter(w => w.src === "f"), ownPh = OWN.filter(w => w.src === "p");
  const SLW = await ev(`window.ORD.slow || {}`);
  ORD.own = OWN;      // the harness helpers (enOf, allItems) must know the own items for this section; removed at its end
  const famOfT = Object.fromEntries(ORD.topics.map(x => [x.key, x.family]));
  // E-1 the data
  check("E-1 own items: words (src f) and phrases (src p), all own, ids start e:, 4 phrases per word (2 hverdag, 2 nyhed)",
    ownWords.length >= 1 && OWN.every(w => w.own === true && /^e:/.test(w.id)) && ownWords.every(w => ownPh.filter(p => p.word === w.id).length === 4 && ownPh.filter(p => p.word === w.id && p.reg === "h").length === 2),
    [ownWords.length, ownPh.length]);
  check("E-1 each own phrase has Danish and English, and a trap tile when it can be built", ownPh.every(p => p.da && p.en && p.build.every(b => b.traps.length >= 1)), ownPh.find(p => !(p.da && p.en)));
  check("E-1 each own word has a form line or chunk-free card, a meaning and at least one tip", ownWords.every(w => w.en && w.tips.length >= 1), ownWords.find(w => !w.tips.length));
  check("E-1 every own item carries its topics (oral topic keys or []) and a batch date", OWN.every(w => Array.isArray(w.topics) && w.topics.every(k => famOfT[k]) && /^\d{4}-\d{2}-\d{2}$/.test(w.batch)));
  // E-2 Øv nu: own items first among the new ones, inside the cap
  {
    const pl = await plan2(P1({}), "2027-01-05");
    check("E-2 with nothing started the 5 new items are all own, in file order", pl.fresh.length === 5 && deq(pl.fresh, OWN.slice(0, 5).map(w => w.id)), pl.fresh);
    const ten = Object.fromEntries(OWN.slice(0, 10).map(w => [w.id, mk({ box: 0, due: addDays("2027-01-05", 3), seen: "2027-01-05", last: "2027-01-05", step: 0 })]));
    const p10 = await plan2(P1(ten), "2027-01-05");
    check("E-2 10 own items seen today: 5 more new ones, own again (cap 15)", p10.fresh.length === 5 && p10.fresh.every(id => /^e:/.test(id)), p10.fresh);
    const fifteen = Object.fromEntries(OWN.slice(0, 15).map(w => [w.id, mk({ box: 0, due: addDays("2027-01-05", 3), seen: "2027-01-05", last: "2027-01-05", step: 0 })]));
    check("E-2 15 own items seen today use up the day's cap: no new item", (await plan2(P1(fifteen), "2027-01-05")).fresh.length === 0);
    const dueOne = P1({ "p:hvordan_gaar_det": mk({ box: 1, due: "2027-01-05", step: 1 }) });
    const pd = await plan2(dueOne, "2027-01-05");
    check("E-2 a due Fraser review still comes first, new own items follow", pd.reviews[0] === "p:hvordan_gaar_det" && pd.fresh.every(id => /^e:/.test(id)), pd);
  }
  // E-3 Vælg selv
  {
    await loadE({}); await tap("#ordPickBtn", 300);
    const rows = await ev(`[...document.querySelectorAll("#ordPick [data-choice]")].map(b => b.dataset.choice)`);
    const ownTopics = [...new Set(OWN.flatMap(w => w.topics))], ownFams = [...new Set(ownTopics.map(k => famOfT[k]))];
    check("E-3 the picker lists Alle egne ord right after Alt blandet", rows[0] === "all" && rows[1] === "egne", rows.slice(0, 3));
    check("E-3 an Egne ord row for each family that has own words, and none for the others", ownFams.every(f => rows.includes("egne:fam:" + f)) && rows.filter(r => r.startsWith("egne:fam:")).length === ownFams.length, rows.filter(r => r.startsWith("egne:")));
    check("E-3 Generelle ord: the own words with no topic have their own row", rows.includes("generelt") && /Generelle ord/.test(await txt('#ordPick [data-choice="generelt"]')), rows.slice(0, 6));
    check("E-3 an Egne ord row for each topic that has own words, and none for the others", ownTopics.every(k => rows.includes("egne:topic:" + k)) && rows.filter(r => r.startsWith("egne:topic:")).length === ownTopics.length, rows.filter(r => r.startsWith("egne:topic:")));
    check("E-3 the Egne ord row of a topic sits right under that topic's row", await ev(`(() => { const r = [...document.querySelectorAll("#ordPick [data-choice]")].map(b => b.dataset.choice); return ${J(ownTopics)}.every(k => r.indexOf("egne:topic:" + k) === r.indexOf("topic:" + k) + 1); })()`));
    await tap('#ordPick [data-choice="egne"]', 300);
    check("E-3 choosing Alle egne ord stores it and the start screen names it", await lsGet(CKEY) === "egne" && /Alle egne ord/.test(await txt("#ordPickBtn")), await lsGet(CKEY));
  }
  // E-4 what each choice holds
  {
    const day = "2027-01-05", due = Object.fromEntries(OWN.map(w => [w.id, mk({ box: 1, due: day, step: 1 })]));
    const all = (await plan2(P1(due), day, { choice: "egne" }));
    check("E-4 Alle egne ord: only own items, due ones as reviews", all.reviews.length > 0 && all.reviews.every(id => /^e:/.test(id)), all.reviews.length);
    const noTopic = OWN.find(w => w.src === "f" && !w.topics.length), topical = OWN.find(w => w.src === "f" && w.topics.some(k => famOfT[k] === "sundhed"));
    const hv = new Set((await plan2(P1(due), day, { choice: "hverdag" })).reviews);
    check("E-4 an own word with no topic is in Hverdag & fraser (and in Alle egne ord), a word with a topic is not in Hverdag", !!noTopic && hv.has(noTopic.id) && !hv.has(topical.id), [noTopic && noTopic.id, topical && topical.id]);
    const sf = await plan2(P1(due), day, { choice: "egne:fam:sundhed" });
    const okS = sf.reviews.every(id => { const w = OWN.find(x => x.id === id); return w.topics.some(k => famOfT[k] === "sundhed"); });
    check("E-4 Egne ord in Sundhed: only own items tagged with a Sundhed topic", sf.reviews.length > 0 && okS && sf.reviews.includes(topical.id) && !sf.reviews.includes(noTopic.id));
    const tk = topical.topics.find(k => famOfT[k] === "sundhed");
    const st = await plan2(P1(due), day, { choice: "egne:topic:" + tk });
    check("E-4 Egne ord in one topic: only items with that topic (a word in two topics shows in both)", st.reviews.length > 0 && st.reviews.every(id => OWN.find(x => x.id === id).topics.includes(tk)), tk);
    const two = OWN.find(w => w.src === "f" && w.topics.length >= 2);
    if (two) { const a = await plan2(P1(due), day, { choice: "egne:topic:" + two.topics[0] }), b = await plan2(P1(due), day, { choice: "egne:topic:" + two.topics[1] }); check("E-4 a word with two topics is in both topics' Egne ord", a.reviews.includes(two.id) && b.reviews.includes(two.id)); }
    const bad = await plan2(P1(due), day, { choice: "egne:topic:finnes-ikke" });
    check("E-4 an unknown Egne ord choice falls back to Alt blandet", bad.reviews.length > 0);
  }
  // E-5 the mark and the tips on the cards
  {
    const w = ownWords[0];
    await loadE(seedP({ [w.id]: mk({ box: 0, due: T, step: 0 }) })); await goTap();
    const c = await card();
    check("E-5 Mød ordet of an own word shows «Eget ord»", c && c.kind === "meet" && c.word === w.id && await txt("#ordCard .ord-own") === "Eget ord", await txt("#ordCard .ord-own"));
    check("E-5 … and its tips as bullets", await count("#ordCard ul.ord-tips li") === w.tips.length, [await count("#ordCard ul.ord-tips li"), w.tips.length]);
    await loadE(seedP({ [w.id]: mk({ box: 0, due: T, step: 0 }) }), { lang: "en" }); await goTap();      // a session has no language button: it starts in the page language
    check("E-5 a session started in English shows «Own word»", await txt("#ordCard .ord-own") === "Own word", await txt("#ordCard .ord-own"));
    await loadE(seedP({ "p:hvordan_gaar_det": mk({ box: 0, due: T, step: 0 }) })); await goTap();
    check("E-5 a Fraser card has no «Eget ord» mark", (await card()).word === "p:hvordan_gaar_det" && await count("#ordCard .ord-own") === 0);
  }
  // E-6 a whole session of own items runs: every ladder step shows, no console error, progress keys unchanged
  {
    await loadE(seedP({}), { ordSeed: 3 }); await goTap();
    const keys0 = await ev(`Object.keys(localStorage).sort()`);
    const log = await playSession({});
    const keys1 = await ev(`Object.keys(localStorage).sort()`);
    const words = log.cards.map(x => x.word).filter(Boolean);
    check("E-6 a first session (Mød ordet, Hør og vælg, Match par) plays only own items (5 new ones, own first)", !log.bad && words.length > 0 && words.every(x => /^e:/.test(x)), words.slice(0, 6));
    check("E-6 it adds no localStorage key besides the known ones, and stores the own ids as progress", !keys1.some(k => /own|egne/i.test(k)) && (await stored()) && Object.keys((await stored()).items).every(k => /^e:/.test(k)), [keys0, keys1]);
  }
  // E-6b own items at the higher ladder steps: one with every step, one with no Byg sætningen, one with no highlight
  {
    const noBuild = ownPh.find(p => !p.build.length && Array.isArray(p.ex.hl)), noHl = ownPh.find(p => !Array.isArray(p.ex.hl) && p.build.length);
    const full = ownWords.find(w => w.build.length && Array.isArray(w.ex.hl));
    const plan3 = [[full, 4, ["build"]], [full, 5, ["fill"]], [full, 6, ["dict", "recall"]], [full, 7, ["recall"]],
      [noBuild, 4, ["fill", "dict", "recall"]], [noHl, 5, ["dict", "recall"]]];
    for (const [w, step, kinds] of plan3) {
      if (!w && w === noHl) continue;       // every own phrase has a highlight in the current batch: nothing to test for that case
      if (!w) { check("E-6b the data has an own item for every case", false, step); continue; }
      await loadE(seedP({ [w.id]: mk({ box: 2, due: T, step }) })); await goTap();
      const c = await card();
      check(`E-6b ${w.id} at step ${step}: the card is one of ${kinds.join("/")} (not Mød ordet)`, kinds.includes(c.kind), c.kind);
      const log = await playSession({});
      check(`E-6b ${w.id} at step ${step}: the session plays through, right answers, no driver problem`, !log.bad && await vis("#ordEnd"), log.bad);
    }
  }
  // E-7 the picker at 375 px, light and dark: no overflow, targets at least 48 px
  for (const dark of [false, true]) {
    await loadE({}, { width: 375, dark }); await tap("#ordPickBtn", 300);
    await ev(`document.querySelectorAll("#ordPick details.ord-fam").forEach(d => { d.open = true; }); 1`);
    await sleep(150);
    const small = await ev(`[...document.querySelectorAll("#ordPick [data-choice^='egne']")].filter(b => b.getBoundingClientRect().height < 47.5 && b.getBoundingClientRect().height > 0).length`);
    check(`E-7 375 ${dark ? "dark" : "light"}: no horizontal scroll with Egne ord rows, every row at least 48 px high`, await noScroll() && small === 0, small);
    await shot(`E7-375-${dark ? "dark" : "light"}-picker`);
  }
  // E-8 voice files
  {
    const miss = OWN.filter(w => !AUD[w.da]);
    check("E-8 every own word and phrase has a voice file", miss.length === 0, miss.slice(0, 3).map(w => w.da));
    check("E-8 every own phrase has a slower recording too", ownPh.every(w => SLW[w.da]), ownPh.filter(w => !SLW[w.da]).slice(0, 3).map(w => w.da));
  }
  delete ORD.own;
  check("E no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── C: close choices in Hør og vælg, Danish or English (PD3-23) ─────────────────────────────────
{
  const e0 = consoleErrors.length;
  const hearOf = async (id, lang, o = {}) => { await loadM(seedP({ [id]: mk({ box: 2, due: T, step: 1 }) }), { choiceLang: lang, ...o }); await goTap(); return card(); };
  const choiceLangs = () => ev(`[...document.querySelectorAll("#ordCard .ord-choice-t")].map(e => e.lang)`);
  const fp = [...ORD.words, ...ORD.phrases];
  check("C-1 every Fraser word and phrase has 3 Danish and 3 English close choices (alt)", fp.every(w => w.alt && w.alt.da.length === 3 && w.alt.en.length === 3), fp.filter(w => !w.alt).map(w => w.id).slice(0, 5));
  for (const [id, lang] of [["p:hvordan_gaar_det", "da"], ["p:hvordan_gaar_det", "en"], ["weekend", "da"], ["weekend", "en"]]) {
    const w = wd(id), c = await hearOf(id, lang), cs = await choices(), want = [lang === "da" ? w.da : w.en, ...w.alt[lang]];
    check(`C-2 ${id} ${lang}: a Hør og vælg card with the 4 stored choices (answer + 3), all lang ${lang}, the question fits`, c.kind === "hear" && c.word === id && cs.length === 4
      && JSON.stringify(cs.map(x => x.t).sort()) === JSON.stringify(want.slice().sort()) && (await choiceLangs()).every(l => l === lang)
      && await txt("p.ord-q") === (lang === "da" ? "Hvad hørte du?" : "Hvad betyder ordet?"), [c, cs.map(x => x.t), await txt("p.ord-q")]);
    if (id === "p:hvordan_gaar_det" && lang === "da") {
      const wrong = cs.find(x => x.t !== w.da);
      await tap(`#ordCard button.ord-choice[data-n="${wrong.n}"]`, 150);
      await waitFor(`${V}(document.querySelector("#ordSheet"))`, 3000); await sleep(300);
      const right = cs.find(x => x.t === w.da), after = await choices();
      check("C-4 a wrong Danish pick: that choice is wrong, the answer right, the sheet says what you chose and what you heard, the different words in bold",
        after.find(x => x.n === wrong.n).state === "wrong" && after.find(x => x.n === right.n).state === "right"
        && (await txt("#ordSheet .ord-chose")) === `Du valgte «${wrong.t}», men du hørte «${w.da}».` && await ev(`document.querySelectorAll("#ordSheet .ord-chose b").length >= 1`), [await txt("#ordSheet .ord-chose")]);
    }
  }
  // both languages turn up when nothing pins them
  {
    const seen = new Set();
    for (let i = 0; i < 12 && seen.size < 2; i++) { await hearOf("p:hvordan_gaar_det", null); seen.add(...(await choiceLangs()).slice(0, 1)); }
    check("C-3 with the language not pinned, cards come with Danish and with English choices", seen.has("da") && seen.has("en"), [...seen]);
  }
  // the language switch keeps the card's choices
  {
    // the language button is hidden during a session (O-2), so a tap cannot reach it: click it from script to switch for real
    await hearOf("p:hvordan_gaar_det", "da");
    const before = (await choices()).map(x => x.t).join("|");
    const flip = () => ev(`(() => { const b = document.querySelector(".langbtn"); b.click(); return localStorage.getItem("pd3.lang"); })()`);
    const hidden = !await vis(".langbtn"), l1 = await flip(); await sleep(200);
    check("C-3 during a session the language really switches (da → en) and the card keeps the same choices in the same order, still Danish",
      hidden && l1 === "en" && await ev(`document.documentElement.lang`) === "en" && (await choices()).map(x => x.t).join("|") === before && (await choiceLangs()).every(l => l === "da") && (await card()).kind === "hear",
      [hidden, l1, before, (await choices()).map(x => x.t).join("|")]);
    const l2 = await flip(); await sleep(200);
    check("C-3 switching back (en → da) keeps them too", l2 === "da" && (await choices()).map(x => x.t).join("|") === before, [l2]);
  }
  // fallback: an oral word has no stored choices
  for (const lang of ["da", "en"]) {
    const ow = ORD.oral[0];
    await loadM(seedP({ [ow.id]: mk({ box: 2, due: T, step: 1 }) }), { choiceLang: lang });
    await goTap();
    const c = await card(), cs = await choices();
    check(`C-5 ${lang}: an oral word without stored choices still gets 4 distinct choices in ${lang}, with the answer among them`, !ow.alt && c.kind === "hear" && cs.length === 4 && new Set(cs.map(x => x.t)).size === 4
      && cs.filter(x => x.t === (lang === "da" ? ow.da : ow.en)).length === 1 && (await choiceLangs()).every(l => l === lang), [c, cs.map(x => x.t)]);
  }
  // the Danish fallback never offers the same word with at / en / et as a wrong choice (o:klare must not get "at klare")
  {
    const strip = x => x.toLowerCase().replace(/^(at|en|et) /, "").replace(/[^\p{L}\p{N} ]/gu, "").trim();
    for (const id of ["o:klare", "o:livskvalitet", "o:interesse", "o:kraeve"].filter(wd)) {
      const w = wd(id);
      for (let i = 0; i < 3; i++) {
        await loadM(seedP({ [id]: mk({ box: 2, due: T, step: 1 }) }), { choiceLang: "da" }); await goTap();
        const cs = await choices();
        check(`C-5 ${id} da: no wrong choice is the answer with or without at / en / et`, cs.length === 4 && cs.filter(x => strip(x.t) === strip(w.bare || w.da)).length === 1, cs.map(x => x.t));
      }
    }
  }
  check("C no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// ── C-6 the close choices load after the page has opened (PD3-24) ──────────────────────────────
{
  const q0 = requests.length;
  await loadM();
  // file:// scripts are not in Resource Timing: the page notes when it adds the script (window.__ordAltAt)
  const r = await ev(`(() => { const nav = performance.getEntriesByType("navigation")[0];
    return { state: window.__ordAltState, start: window.__ordAltAt ?? null, loaded: nav ? nav.loadEventStart : null, inHtml: !!document.querySelector('script[src^="ord/choices."]:not([async])'), n: Object.keys(window.ORD_ALT || {}).length }; })()`);
  r.req = requests.slice(q0).filter(u => /\/ord\/choices\.[0-9a-f]+\.js$/.test(u)).length;
  check("C-6 the choices file is fetched once, only after the page's load event, by a script the page adds, and all 234+ entries arrive",
    r.state === "done" && r.req === 1 && r.start !== null && r.loaded !== null && r.loaded > 0 && r.start >= r.loaded && !r.inHtml && r.n >= 234, r);
  // a choices file that does not arrive: the session still runs and the card falls back to the pool
  await send("Network.setBlockedURLs", { urls: ["*ord/choices.*"] });
  const e1 = consoleErrors.length;
  await loadM(seedP({ "p:hvordan_gaar_det": mk({ box: 2, due: T, step: 1 }) }), { choiceLang: "da" });
  const st = await ev(`window.__ordAltState`), hasAlt = await ev(`!!window.ORD.phrases.find(w => w.id === "p:hvordan_gaar_det").alt`);
  const q1 = requests.length;
  await goTap();
  const c = await card(), cs = await choices(), w = wd("p:hvordan_gaar_det");
  await waitFor(`window.__ordAltState === "failed"`, 3000);
  check("C-6 a session start tries the failed choices file once more", requests.slice(q1).filter(u => u.includes("/ord/choices.")).length === 1, requests.slice(q1));
  check("C-6 with the choices file blocked: state failed, a session starts, the card has 4 distinct choices with the answer, from the pool",
    st === "failed" && !hasAlt && c && c.kind === "hear" && cs.length === 4 && new Set(cs.map(x => x.t)).size === 4 && cs.some(x => x.t === w.da || x.t === w.en) && !w.alt.da.every(x => cs.some(y => y.t === x)), [st, hasAlt, c, cs.map(x => x.t)]);
  // the only console lines of this load are the blocked request's own
  const mine = consoleErrors.splice(e1);
  check("C-6 the blocked file logs nothing but its own failed request", mine.every(x => /choices\./.test(x) && /ERR_BLOCKED|Failed to load/.test(x)), mine.slice(0, 3));
  await send("Network.setBlockedURLs", { urls: [] });
  await loadM();
}

await replayCheck(REPLAY_FILE);

// ── PD3-28 Klip: the strip, the feedback block, the underline, klipDay, the ring, a11y and the tallest sheets ─────
// the contrast audit of test-klip.mjs (K-5), copied
const AUDIT = `(() => { if (window.__k) return 1;
  const parse = c => { const m = c.match(/[\\d.]+/g).map(Number), k = c.startsWith('color(') ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m.length > 3 ? m[3] : 1 }; };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  // the colour a node sits on: opaque backgrounds of its ancestors blended top-down; null when a gradient or image is involved
  const bgOf = el => { const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e); let bg = { r: 255, g: 255, b: 255, a: 1 }, skip = false;
    for (const e of chain) { const cs = getComputedStyle(e); if (cs.backgroundImage !== "none") skip = true; const c = parse(cs.backgroundColor); if (c.a > 0) { bg = blend(c, bg); if (cs.backgroundImage === "none") skip = false; } } return skip ? null : bg; };
  const opacityOf = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return o; };
  const sel = el => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "");
  window.__k = { parse, blend, ratio, bgOf, opacityOf, sel };
  window.__k.audit = () => { const bad = [], seen = new Set(); let n = 0, skipped = 0;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) { const txt = t.nodeValue.trim(); if (!txt) continue; const el = t.parentElement; if (!el || el.closest("script,style,noscript,[hidden],.sr-only,option,svg")) continue;
      const r = document.createRange(); r.selectNodeContents(t); const rc = r.getBoundingClientRect(); if (rc.width < 1 || rc.height < 1) continue;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.closest(":disabled,[aria-disabled=true]") || el.closest("dialog:not([open])")) continue;
      let hid = false; for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === "none" || c.visibility === "hidden") hid = true; } if (hid) continue;
      const bg = bgOf(el); if (!bg) { skipped++; continue; }
      const fg0 = parse(cs.color), op = opacityOf(el), fg = blend({ ...fg0, a: fg0.a * op }, bg), ratioV = ratio(fg, bg);
      const px = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700, large = px >= 24 || (px >= 18.66 && bold), need = large ? 3 : 4.5; n++;
      if (ratioV < need) { const key = sel(el) + "|" + cs.color + "|" + bg.r + bg.g + bg.b; if (!seen.has(key)) { seen.add(key); bad.push({ el: sel(el), text: txt.slice(0, 30), ratio: +ratioV.toFixed(2), need }); } } }
    return { n, skipped, bad }; };
  return 1; })()`;
const fastAnswer = async (c, wrong = false) => {
  if (c.kind === "meet") await ev(`document.querySelector("#ordNext").click(); 1`);
  else if (c.kind === "hear") {
    const cs = await choices(), rightN = cs.find(x => x.t === enOf(c.word))?.n;
    await ev(`document.querySelector('#ordCard button.ord-choice[data-n="${wrong ? cs.find(x => x.n !== rightN).n : rightN}"]').click(); 1`);
  } else if (c.kind === "match") {
    for (const p of await tiles("da")) await ev(`document.querySelector('#ordCard button.ord-tile[data-side="da"][data-word="${p.w}"]').click(); document.querySelector('#ordCard button.ord-tile[data-side="en"][data-word="${p.w}"]').click(); 1`);
  }
};
const strip = () => ev(`(() => { const p = document.querySelector("#ordProg"), ol = p.querySelector("ol.k-klip"), lis = [...ol.children], count = p.querySelector(".k-count"), r = p.getBoundingClientRect(), more = ol.querySelector(".ord-klip-more");
  const [i, n] = count.textContent.split("/").map(Number);
  return { cells: lis.length, i, n, w: lis[0].offsetWidth, gap: parseFloat(getComputedStyle(ol).columnGap) || 0, prog: p.clientWidth, cw: count.offsetWidth ? count.offsetWidth + (parseFloat(getComputedStyle(p).columnGap) || 0) : 0,
    inside: lis.every(l => { const b = l.getBoundingClientRect(); return b.left >= r.left - .5 && b.right <= r.right + .5; }), now: !!ol.querySelector(".is-now"), more: more ? Number(more.textContent) : 0, vt: p.getAttribute("aria-valuetext"),
    classes: lis.map(l => l.className), last: lis.filter(l => l.className.includes("is-done") || l.className.includes("is-again") || l.className.includes("is-almost")).map(l => l.className).pop() || "" }; })()`);
const stripOk = s => {
  const c = Math.max(2, Math.floor((s.prog - s.cw + s.gap) / (s.w + s.gap)));
  const from = s.n > c ? Math.min(Math.max(0, s.i - 1 - (c < 5 ? 1 : 2)), s.n - c) : 0;
  const more = s.n > c && from < s.n - c ? s.n - from - (c - 1) : 0;
  return s.inside && s.cells === Math.min(s.n, c) && s.more === more && s.vt === `Kort ${s.i} af ${s.n}`;
};
const twenty = () => allItems().filter(w => w.src === "f" || w.src === "p").slice(0, 20).map(w => w.id);
const due = ids => Object.fromEntries(ids.map(i => [i, mk({ box: 0, step: 0 })]));
// plus 15 items introduced and done today: the day's new words are used up, so the session holds the reviews only
const only = ids => ({ ...due(ids), ...Object.fromEntries(allItems().filter(w => (w.src === "f" || w.src === "p") && !ids.includes(w.id)).slice(0, 15).map(w => [w.id, mk({ box: 1, due: addDays(T, 1), seen: T, last: T })])) });

// U-1 the strip
for (const width of [320, 375, 1280]) {
  const e0 = consoleErrors.length;
  await load({}, { width, src: null });
  await ev(`window.dispatchEvent(new Event("resize")); 1`);
  await load(seedP(only(twenty())), { width, src: null });
  await goTap();
  const seen = [];
  let total = 0, k = 0;
  for (; k < 60 && !await vis("#ordEnd"); k++) {
    const c = await card();
    if (!c) break;
    const s = await strip();
    total = total || s.n;
    if (k === 0 || k === 14 || k >= total - 3) seen.push({ card: k + 1, s, ok: stripOk(s) && s.now });
    await markCard();
    await fastAnswer(c);
    if (c.kind !== "meet") {
      await waitSheetFast();
      const a = await strip();
      if (k === 20) check(`U-1 ${width}: a right answer turns the current slot into is-done is-punched while the sheet is open`, /is-done is-punched/.test(a.last), a.classes);
      if (k === 14) check(`U-1 ${width}: the strip with a two-digit streak still fits`, await streakNow() >= 10 && stripOk(await strip()), [await streakNow(), await strip()]);
      await ev(`document.querySelector("#ordCont").click(); 1`);
    } else if (k === 0) {
      await nextCard();
      const a = await strip();
      check(`U-1 ${width}: a Mød ordet card fills its slot without the punch`, a.classes[0] === "is-done", a.classes);
    }
    await nextCard();
  }
  check(`U-1 ${width}: 22 cards; card 1, 15 and the last ones: nothing wider than the bar, the current card visible, +n and aria-valuetext right`, total === 22 && seen.length >= 4 && seen.every(x => x.ok), [total, seen.map(x => [x.card, x.ok, x.s.cells, x.s.more, x.s.i, x.s.n])]);
  check(`U-1 ${width}: no console errors`, consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}
{
  await load(seedP(only(twenty())), { width: 375, src: null });
  await goTap();
  for (let i = 0; i < 8 && (await card()).kind !== "hear"; i++) { await markCard(); await fastAnswer(await card()); await nextCard(); }
  const before = await strip(), c = await card();
  await fastAnswer(c, true); await waitSheet();
  const a = await strip();
  check("U-1 a wrong answer is is-again, and the retry adds a slot at once", /is-again/.test(a.last) && a.n === before.n + 1 && await exists('#ordProg li.is-again .k-i[data-i="again"]'), [before.n, a.n, a.classes]);
  await solo("glaede_sig_til", { step: 6, box: 2, run: 1, rs: 4 });
  await typeIn("glaede sig til"); await tap("#ordCheck", 120); await waitSheet();
  check("U-1 an almost-right answer is is-almost with the almost icon", await exists('#ordProg li.is-almost .k-i[data-i="almost"]'), await strip());
}

// U-2 one feedback block and one session bar for all seven kinds with an answer
{
  const parts = () => ev(`(() => { const q = s => document.querySelector(s); return { bar: !!q("#ordTop.k-session #ordProg ol.k-klip"), head: !!q("#ordCard .ord-head .k-tag.zone.z-ord") && !!q("#ordCard .ord-head h2.ord-kind"),
    fb: !!q(".ord-sheet-in.k-fb.wrong"), h: !!q("#ordSheetH .k-fb-ico .k-i[data-i=x]") && q("#ordSheetH").textContent.trim(), answer: (q(".ord-sheet-answer") || {}).textContent, why: ((q(".ord-sheet-why") || {}).textContent || "").trim().length, cont: !!q("#ordCont"), comes: !!q(".ord-comes") }; })()`);
  const cases = [["hear", "laenge", { step: 0 }], ["sense", "gentage", { step: 3 }], ["build", "laenge", { step: 4 }], ["fill", "laenge", { step: 5 }], ["dict", "laenge", { step: 6 }], ["recall", "laenge", { step: 7 }], ["match", null, null]];
  for (const [kind, wid, o] of cases) {
    let c;
    if (wid) c = await solo(wid, o);
    else {
      await load(seedP(due(IDS.slice(0, 3)))); await goTap();
      for (let i = 0; i < 12 && (await card()).kind !== "match"; i++) { await markCard(); const x = await card(); await fastAnswer(x); if (x.kind !== "meet") { await waitSheetFast(); await ev(`document.querySelector("#ordCont").click(); 1`); } await nextCard(); }
      c = await card();
    }
    if (kind === "match") {
      const t = await tiles("da");
      await tap(`#ordCard button.ord-tile[data-side="da"][data-word="${t[0].w}"]`, 60);
      await tap(`#ordCard button.ord-tile[data-side="en"][data-word="${t[1].w}"]`, 400);
      await fastAnswer(c);
    } else if (kind === "hear") await fastAnswer(c, true);
    else if (kind === "sense") {
      const w = wd(wid), shown = await txt("p.ord-ex"), right = w.senses.find(x => x.real && x.ex.da === shown).da;
      await tap(`#ordCard button.ord-choice[data-n="${(await choices()).find(x => x.t !== right).n}"]`, 100);
    } else if (kind === "build") { for (const tk of swap01((await curPhrase(c)).tiles)) await tapBank(tk); await tap("#ordCheck", 100); }
    else await tap("#ordDunno", 100);
    await waitSheet();
    const p = await parts();
    check(`U-2 ${kind}: the same session bar and feedback block, x icon and word, answer line, a why`, c.kind === kind && p.bar && p.head && p.fb && p.h === "Ikke helt" && !!p.answer && p.why > 0 && p.cont, [c.kind, p]);
    check(`U-2 ${kind}: «Kortet kommer igen» shows, with a retry queued`, p.comes, p);
    if (kind === "build") {
      await tap("#ordCont", 200);
      for (let i = 0; i < 6 && !(await card()).retry; i++) { await markCard(); const x = await card(); await fastAnswer(x); if (x.kind !== "meet") { await waitSheetFast(); await ev(`document.querySelector("#ordCont").click(); 1`); } await nextCard(); }
      const r = await card();
      await fastAnswer(r, true); await waitSheet();
      check("U-2 a wrong answer on a retry that queues no new retry has no «comes back» line", r.retry && r.kind === "hear" && await attr("#ordSheet", "data-result") === "wrong" && !await exists(".ord-comes"), [r, await parts()]);
    }
  }
}

// U-3 the underline
{
  let c = await solo("glaede_sig_til", { step: 0, box: 0 });
  const meet = await ev(`(() => { const m = document.querySelector("#ordCard .ord-ex mark.hl"); return m ? [m.textContent, getComputedStyle(m).textDecorationLine, getComputedStyle(m).backgroundColor] : null; })()`);
  check("U-3 glaede_sig_til: «glæder mig til» underlined in the sentence, no fill", meet && meet[0] === "glæder mig til" && meet[1] === "underline" && meet[2] === "rgba(0, 0, 0, 0)", meet);
  c = await solo("glaede_sig_til", { step: 7 });
  await tap("#ordDunno", 100); await waitSheet();
  const under = () => ev(`[...document.querySelectorAll(".ord-sheet-answer.k-rule b")].map(b => b.textContent)`);
  check("U-3 the rule line underlines «til»", deq(await under(), ["til"]), [await under(), await txt(".ord-sheet-answer")]);
  for (const [wid, why] of [["o:paa_landet", "starts with a preposition"], ["o:skrive_paa_sit_cv", "preposition in the middle"], ["laenge", "one word"]]) {
    await solo(wid, { step: 7 }, { src: null }); await tap("#ordDunno", 100); await waitSheet();
    check(`U-3 no underline in the rule line of ${wid} (${why})`, deq(await under(), []) && !!await txt(".ord-sheet-answer"), [await under(), await txt(".ord-sheet-answer")]);
  }
  const e0 = consoleErrors.length;
  await load();
  const v4 = makeV4(await ev(`window.ORD`));
  await load(seedP({ "p:hvordan_gaar_det": mk({ box: 0, step: 0 }) }), { src: null, ordData: v4 }); await goTap();
  check("U-3 an item without hl renders with no underline and no error", (await card()).word === "p:hvordan_gaar_det" && !await exists("#ordCard mark.hl") && consoleErrors.length === e0, [await card(), consoleErrors.slice(e0)]);
}

// U-4 klipDay
{
  const days = () => ev(`(() => { try { return JSON.parse(localStorage.getItem("pd3.klip.v1")).days; } catch (e) { return []; } })()`);
  const finish = async () => { for (let i = 0; i < 40 && !await vis("#ordEnd"); i++) { const c = await card(); await markCard(); await fastAnswer(c); if (c.kind !== "meet") { await waitSheetFast(); await ev(`document.querySelector("#ordCont").click(); 1`); } await nextCard(); } return vis("#ordEnd"); };
  for (const [name, sel, seed] of [["Øv nu", "#ordGo", due(IDS.slice(0, 3))], ["Gentag", "#ordRepeat", Object.fromEntries(IDS.slice(0, 3).map(i => [i, mk({ box: 4, step: 0, due: addDays(T, 9) })]))],
    ["Øv mere", "#ordMore", Object.fromEntries(IDS.slice(0, 3).map(i => [i, mk({ box: 4, step: 0, due: addDays(T, 9), seen: T, last: T })]))]]) {
    await load(seedP(seed));
    await ev(`document.querySelector("${sel}").click(); 1`); await sleep(250);
    const ended = await finish();
    check(`U-4 the end of ${name} stores one day`, ended && (await days()).length === 1, [ended, await days()]);
  }
  await load(seedP(due(IDS.slice(0, 3)))); await goTap();
  let c = await card(); await markCard(); await fastAnswer(c); await nextCard(); c = await card(); await fastAnswer(c); await sleep(200);
  await tap("#ordExit", 200); await tap("#ordConfirmStop", 200);
  check("U-4 ✕ after an answer stores no day", await lsGet("pd3.klip.v1") === null, await lsGet("pd3.klip.v1"));
  const e0 = consoleErrors.length;
  await load(seedP(due(IDS.slice(0, 3)))); await goTap();
  await ev(`Storage.prototype.setItem = () => { throw new Error("blocked"); }; 1`);
  const ended = await finish();
  check("U-4 with setItem throwing the end screen still shows and nothing is logged", ended && consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

// U-5 the ring
{
  const ring = () => ev(`(() => { const q = s => document.querySelector(s); return { pct: q("#ordRing .k-ringtxt b").textContent, of: q("#ordRing .k-ringtxt span").textContent, n: [...document.querySelectorAll("#ordRing .k-ringnums dd")].map(d => Number(d.textContent)),
    arc: getComputedStyle(q("#ordRing .arc")).display !== "none", labels: [...document.querySelectorAll("#ordRing .k-ringnums dt")].map(d => [...d.children].map(x => x.textContent).join("|")), aria: q("#ordRing .k-ringpic").getAttribute("aria-label"),
    badges: document.querySelectorAll("#ordList .ord-li-known").length }; })()`);
  const all = () => allItems().length;
  const known = mk({ box: 4, run: 3, rs: 5, step: 6, due: addDays(T, 9) }), going = mk({ box: 1, step: 2 });
  for (const [name, seed, k, g] of [["empty", {}, 0, 0], ["mixed", { laenge: known, hyggelig: known, weekend: going }, 2, 1], ["all known", null, null, 0]]) {
    await load({}, { src: null });
    const items = seed === null ? Object.fromEntries(allItems().map(w => [w.id, known])) : seed;
    const K = seed === null ? all() : k;
    for (const lang of ["da", "en"]) {
      await load(seedP(items), { src: null, lang });
      const r = await ring(), pct = Math.floor(100 * K / all());
      check(`U-5 ${name} (${lang}): known ${K}, started ${g}, the rest, the percentage, the arc and both label languages`, r.n.join() === [K, g, all() - K - g].join() && r.of === `${K} / ${all()}` && r.pct === `${pct} %` && r.arc === (K > 0) && r.labels[0] === "Kan udenad|Known by heart"
        && r.aria === (lang === "da" ? `${pct} % – du kan ${K} af ${all()} ord og fraser udenad` : `${pct} % – you know ${K} of ${all()} words and phrases by heart`) && r.badges === K, r);
    }
  }
  await load({}, { width: 375, height: 667, src: null });
  const b = await ev(`[document.querySelector("#ordGo").getBoundingClientRect().bottom, innerHeight - parseFloat(getComputedStyle(document.body).paddingBottom), scrollY]`);
  check("U-5 at 375×667 Øv nu sits fully above the bottom bar", b[0] <= b[1] && b[2] === 0, b);
}

// U-6 contrast, target size, Tab outline, radius, reduced motion and the language switch
{
  const audit = async name => {
    await ev(AUDIT);
    const a = await ev(`window.__k.audit()`);
    check(`U-6 ${name}: text contrast (${a.n} nodes)`, a.n > 3 && a.bad.length === 0, a.bad.slice(0, 6));
    const small = await ev(`[...document.querySelectorAll("#ordStart button, #ordStart summary, #ordStart label.btn, #ordStart a.btn, #ordCard button, #ordCard summary, #ordSheet button, #ordTop button, #ordEnd button, #ordEnd a, #ordPick button, #ordPick summary")].filter(${V}).map(e => [e.id || e.className, Math.round(e.getBoundingClientRect().width), e.getBoundingClientRect().height]).filter(x => x[1] < 44 || x[2] < 47.9)`);
    check(`U-6 ${name}: targets at least 48 px high and 44 px wide, no sideways scroll`, small.length === 0 && await noScroll(), small.slice(0, 5));
  };
  const tabOutline = async (name, sel) => {
    const list = await ev(`(() => { const r = []; for (const e of document.querySelectorAll(${J(sel)})) { if (!(${V})(e) || e.disabled || e.closest("details:not([open]) > :not(summary)")) continue; document.activeElement.blur(); const before = getComputedStyle(e).borderRadius; e.focus({ focusVisible: true }); const s = getComputedStyle(e); r.push({ e: e.id || e.className, w: parseFloat(s.outlineWidth), style: s.outlineStyle, same: s.borderRadius === before }); e.blur(); } return r; })()`);
    check(`U-6 ${name}: every control shows an outline of at least 2 px when focused and keeps its corner radius`, Array.isArray(list) && list.length > 0 && list.every(x => x.w >= 2 && x.style !== "none" && x.same), Array.isArray(list) ? list.filter(x => !(x.w >= 2 && x.style !== "none" && x.same)).slice(0, 4) : list);
  };
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    const tag = `${width} ${dark ? "dark" : "light"}`;
    await load(seedP({ laenge: mk({ box: 4, run: 3, rs: 5, step: 6, due: addDays(T, 9) }), hyggelig: mk({ box: 1, step: 2 }) }), { width, dark });
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await tap("#ordList summary", 100); await audit(`start ${tag}`); await shot(`u6-${width}-${dark ? "dark" : "light"}-start`);
    await tabOutline(`start ${tag}`, "#ordStart button, #ordStart summary, #ordStart a.btn");
    await tap("#ordPickBtn", 200); await ev(`document.querySelector("#ordPick details summary").click(); 1`); await sleep(150);
    await audit(`picker ${tag}`); await shot(`u6-${width}-${dark ? "dark" : "light"}-picker`);
    await tabOutline(`picker ${tag}`, "#ordPick button, #ordPick summary");
    await ev(`document.querySelector("#ordPick").close(); 1`);
    for (const [kind, wid, o] of [["hear", "laenge", { step: 0 }], ["sense", "gentage", { step: 3 }], ["build", "laenge", { step: 4 }], ["fill", "laenge", { step: 5 }], ["dict", "laenge", { step: 6 }], ["recall", "laenge", { step: 7 }], ["meet", "gentage", { step: 0, box: 0 }]]) {
      await solo(wid, o, { width, dark });
      await audit(`${kind} ${tag}`); await shot(`u6-${width}-${dark ? "dark" : "light"}-${kind}`);
      await tabOutline(`${kind} ${tag}`, "#ordCard button, #ordTop button, #ordCard input");
    }
    for (const res of ["right", "almost", "wrong"]) {
      await solo("glaede_sig_til", { step: 6, box: 2, run: 1, rs: 4 }, { width, dark });
      await typeIn(res === "right" ? "glæde sig til" : res === "almost" ? "glaede sig til" : "xx"); await tap("#ordCheck", 100); await waitSheet();
      await audit(`sheet ${res} ${tag}`); await shot(`u6-${width}-${dark ? "dark" : "light"}-sheet-${res}`);
      await tabOutline(`sheet ${res} ${tag}`, "#ordCont, #ordTop button");
      check(`U-6 sheet ${res} ${tag}: an icon and a word`, await exists(`#ordSheetH .k-i[data-i="${res === "wrong" ? "x" : res === "right" ? "check" : "almost"}"]`) && (await txt("#ordSheetH")).length > 3, await txt("#ordSheetH"));
    }
    await load(seedP(due(IDS.slice(0, 1))), { width, dark }); await goTap();
    for (let i = 0; i < 30 && !await vis("#ordEnd"); i++) { const c = await card(); await markCard(); await fastAnswer(c); if (c.kind !== "meet") { await waitSheetFast(); await ev(`document.querySelector("#ordCont").click(); 1`); } await nextCard(); }
    await sleep(200); await audit(`end ${tag}`); await shot(`u6-${width}-${dark ? "dark" : "light"}-end`);
    await tabOutline(`end ${tag}`, "#ordEnd button, #ordEnd a");
  }
  await solo("laenge", { step: 7 }, { reduce: true }); await tap("#ordDunno", 100); await waitSheet();
  const anim = () => ev(`[...document.querySelectorAll(".is-punched, .k-shake, #ordSheet")].map(e => getComputedStyle(e).animationName)`);
  check("U-6 reduced motion: no animation on a punched slot, a shake or the sheet", (await anim()).every(a => a === "none"), await anim());
  const e0 = consoleErrors.length, icons = () => ev(`[...document.querySelectorAll("#ordSheet .k-i, #ordTop .k-i, #ordCard .k-i")].map(i => i.dataset.i).join()`), ic = await icons(), w0 = (await card()).word;
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(200);
  check("U-6 a language switch with a sheet open keeps every icon and the card", await icons() === ic && (await card()).word === w0 && /Not quite/.test(await txt("#ordSheetH")) && await vis("#ordSheet") && consoleErrors.length === e0, [ic, await icons(), await txt("#ordSheetH")]);
  await ev(`document.querySelector(".langbtn").click(); 1`);
}

// U-7 the tallest sheets at 375×667: Fortsæt stays in view
{
  await load();
  const inView = () => ev(`(() => { const b = document.querySelector("#ordCont").getBoundingClientRect(); return [b.top, b.bottom, innerHeight, document.querySelector("#ordSheet").offsetHeight]; })()`);
  const ok = r => r[0] >= 0 && r[1] <= r[2] + .5;
  await load(seedP(due(IDS)), { width: 375, height: 667 }); await goTap();
  for (let i = 0; i < 20 && (await card()).kind !== "match"; i++) { const c = await card(); await markCard(); await fastAnswer(c); if (c.kind !== "meet") { await waitSheetFast(); await ev(`document.querySelector("#ordCont").click(); 1`); } await nextCard(); }
  const c = await card(), t = await tiles("da");
  for (const n of [0, 1, 2]) {
    await ev(`document.querySelector('#ordCard button.ord-tile[data-side="da"][data-word="${t[n].w}"]').click(); document.querySelector('#ordCard button.ord-tile[data-side="en"][data-word="${t[(n + 1) % t.length].w}"]').click(); 1`);
    await sleep(300);
  }
  await fastAnswer(c); await waitSheet();
  let r = await inView();
  check("U-7 a Match par with 3 missed words: Fortsæt fully inside the viewport", await count("#ordSheet .ord-sheet-answer") === 3 && ok(r), r);
  await shot("u7-375-match3");
  await solo("langsom", { step: 4 }, { width: 375, height: 667 });
  const ph = await curPhrase(await card()), trap = ph.traps.find(x => ph.trap_why && ph.trap_why[x]);
  for (const tk of [...ph.tiles, trap].filter(Boolean)) await tapBank(tk);
  await tap("#ordCheck", 100); await waitSheet();
  r = await inView();
  check("U-7 Byg sætningen with a trap and its why: Fortsæt fully inside the viewport", !!trap && await exists(".ord-trapwhy") && ok(r), [trap, r]);
  await shot("u7-375-trap");
}


// U-8 a disabled button looks the same under the pointer (Q-1)
for (const [width, dark] of [[1280, false], [375, true]]) {
  await solo("laenge", { step: 4 }, { width, dark });
  const look = () => ev(`(() => { const s = getComputedStyle(document.querySelector("#ordCheck")); return [s.backgroundColor, s.color, document.querySelector("#ordCheck").disabled]; })()`);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await sleep(300);
  const rest = await look();
  const at = await ev(`(() => { const b = document.querySelector("#ordCheck"); b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] }); await sleep(300);
  const over = await look(), hovered = await ev(`document.querySelector("#ordCheck").matches(":hover")`);
  check(`U-8 ${width} ${dark ? "dark" : "light"}: the disabled Tjek keeps its colours under the pointer`, hovered && rest[2] === true && deq(rest, over), { hovered, rest, over });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
  // an enabled word tile keeps its box under the pointer, in the bank and in the built strip
  for (const [where, sel] of [["the bank", "#ordCard .ord-wt"], ["#ordBuilt", "#ordBuilt .ord-wt"]]) {
    if (where === "#ordBuilt") { await ev(`document.querySelector("#ordCard .ord-wt").click(); 1`); await sleep(300); }
    const tile = () => ev(`(() => { const e = document.querySelector(${J(sel)}), s = getComputedStyle(e); return [s.backgroundColor, s.borderTopColor, s.color, !!e.closest("#ordBuilt"), e.disabled]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await sleep(300);
    const r0 = await tile();
    const p = await ev(`(() => { const r = document.querySelector(${J(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p[0], y: p[1] }); await sleep(300);
    const r1 = await tile(), h = await ev(`document.querySelector(${J(sel)}).matches(":hover")`);
    check(`U-8 ${width} ${dark ? "dark" : "light"}: an enabled word tile in ${where} keeps its background and border under the pointer`, h && r0[3] === (where === "#ordBuilt") && r0[4] === false && deq(r0, r1), { h, r0, r1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
  }
}

// U-9 a long Egne ord sentence: both marked choices stay between the session row and the sheet (Q-2)
{
  await load({}, { src: null, own: true });
  const id = await ev(`(window.ORD.own || []).filter(w => w.src === "p").sort((a, b) => (b.da + b.en).length - (a.da + a.en).length)[0]?.id`);
  for (const height of [812, 667]) {
    await load(seedP({ [id]: mk({ box: 2, due: T, step: 1 }) }), { width: 375, height, src: null, own: true });
    await goTap();
    const c = await card(), en = await ev(`window.ORD.own.find(w => w.id === ${J(id)}).en`);
    const wrong = (await choices()).filter(x => x.t !== en).pop();
    await tap(`#ordCard button.ord-choice[data-n="${wrong.n}"]`, 100); await waitSheet();
    const r = await ev(`(() => { const top = document.querySelector("#ordTop").getBoundingClientRect().bottom, sh = document.querySelector("#ordSheet").getBoundingClientRect().top;
      return { top, sh, b: [...document.querySelectorAll("#ordCard .ord-choice[data-state]")].map(e => { const x = e.getBoundingClientRect(); return [x.top, x.bottom]; }), cont: document.querySelector("#ordCont").getBoundingClientRect().bottom, long: !!document.querySelector(".ord-sheet-answer.long") }; })()`);
    check(`U-9 375×${height}: ${id} answered wrong: both marked choices in view, Fortsæt in view, the sentence set smaller`, c.kind === "hear" && r.b.length === 2 && r.b.every(([a, b]) => a >= r.top - .5 && b <= r.sh + .5) && r.cont <= height + .5 && r.long, { kind: c.kind, ...r });
    await shot(`u9-375-${height}-long`);
  }
  await solo("laenge", { step: 7 }, { width: 375 }); await tap("#ordDunno", 100); await waitSheet();
  check("U-9 a short word keeps the large answer line", !await exists(".ord-sheet-answer.long"), await txt(".ord-sheet-answer"));
}

// ── V: Vælg billedet (PD3-32) ───────────────────────────────────────────────────────────────
{
  const e0 = consoleErrors.length;
  const lp = (seed = {}, o = {}) => load(seed, { pics: true, src: null, own: true, ...o });
  const one = async (id, step, o = {}) => { await lp(seedP({ [id]: mk({ box: 2, due: T, step }) }), o); await goTap(); return card(); };
  const imgs = async () => { await waitFor(`[...document.querySelectorAll("#ordCard .ord-pic img")].every(i => i.complete)`, 3000);
    return ev(`[...document.querySelectorAll("#ordCard .ord-pic img")].map(i => ({ id: i.dataset.id, ok: i.complete && i.naturalWidth > 0, alt: i.alt, lang: i.lang }))`); };
  const wordShown = () => vis("#ordCard .ord-picrow .ord-word");
  const names = () => ev(`[...document.querySelectorAll("#ordCard *")].flatMap(e => [e.getAttribute("alt"), e.getAttribute("aria-label"), e.getAttribute("title")]).filter(Boolean)`);
  await lp();
  const PICS = await ev(`window.ORD_PICS`), ids = Object.keys(PICS);
  ORD.own = await ev(`window.ORD.own`);      // wd and enOf must know the own items here; removed at the end
  check("V-0 252 pictures arrived after the page had opened, each with its four parts", ids.length === 252 && await ev(`window.__ordPicState`) === "done" && !await exists('script[src^="ord/pics."]:not([async])')
    && ids.every(i => PICS[i].svg && PICS[i].desc.da && PICS[i].phrase.en && PICS[i].why.da && Array.isArray(PICS[i].no)), [ids.length, await ev(`window.__ordPicState`)]);
  // V-1 which card at which step
  for (const id of ["ferie", "o:genbrugsbutik"]) {
    for (const step of [0, 1, 2, 3]) {
      const c = await one(id, step), pic = step === 0 || step === 2;
      check(`V-1 ${id} step ${step}: ${pic ? "Vælg billedet" : step === 1 ? "Hør og vælg" : "no picture card"}`, c.word === id && (pic ? c.kind === "pic" : step === 1 ? c.kind === "hear" : c.kind !== "pic"), c);
      if (pic) {
        const im = await imgs(), h = await ev(`(() => { const h = document.querySelector("#ordCard h2.ord-kind"); return [...h.children].map(x => [x.lang, x.textContent]); })()`);
        check(`V-1 ${id} step ${step}: four decoded pictures, the word's own among them, letters A to D`, im.length === 4 && im.every(x => x.ok) && new Set(im.map(x => x.id)).size === 4 && im.some(x => x.id === id)
          && await ev(`[...document.querySelectorAll("#ordCard .ord-letter")].map(e => e.textContent).join("")`) === "ABCD", im.map(x => [x.id, x.ok]));
        check(`V-1 ${id} step ${step}: the title is Vælg billedet with small Choose the picture`, deq(h, [["da", "Vælg billedet"], ["en", "Choose the picture"]]), h);
      }
    }
  }
  for (const step of [0, 1, 2]) { const c = await one("laenge", step); check(`V-1 laenge (no picture) step ${step}: today's Hør og vælg`, c.kind === "hear" && !await exists("#ordCard .ord-pic"), c); }
  // V-2 the word at step 2
  {
    await one("o:genbrugsbutik", 0);
    check("V-2 step 0 shows the word", await wordShown() && (await txt("#ordCard .ord-picrow .ord-word")) === wd("o:genbrugsbutik").da, await txt("#ordCard .ord-picrow .ord-word"));
    await one("o:genbrugsbutik", 2);
    const w = wd("o:genbrugsbutik"), seen = (await names()).concat(await ev(`document.querySelector("#ordCard").innerText`)).join(" | ").toLowerCase();
    check("V-2 step 2: the word is hidden, and no alt text, label, title or visible text holds it", !await wordShown() && await attr("#ordCard .ord-picrow .ord-word", "hidden") !== null && !seen.includes(w.bare.toLowerCase()) && !seen.includes(w.en.toLowerCase()), seen.slice(0, 250));
    await tap('#ordCard button.ord-pic[data-id="o:genbrugsbutik"]', 100); await waitSheet();
    check("V-2 step 2: the word appears after the answer and the small title line goes", await wordShown() && !await vis("#ordCard h2.ord-kind .en"));
    await lp({ ...seedP({ "o:genbrugsbutik": mk({ box: 2, due: T, step: 2 }) }), "test.nofile": "all" }); await goTap();
    check("V-2 step 2 with no voice file: the word shows", (await card()).kind === "pic" && await wordShown(), await card());
  }
  // V-3 every word drawn 20 times, seeded
  {
    await lp({}, { rand: 3232 });
    const bad = await ev(`(() => { const P = window.ORD_PICS, all = [...window.ORD.words, ...window.ORD.phrases, ...window.ORD.oral, ...window.ORD.reading, ...(window.ORD.own || [])], by = Object.fromEntries(all.map(w => [w.id, w])), bad = []; let n = 0;
      for (const id of Object.keys(P)) for (let k = 0; k < 20; k++) {
        const d = window.__ordPicDraw(id); n++;
        const ok = d && d.length === 4 && new Set(d).size === 4 && d.includes(id) && new Set(d.map(x => P[x].svg)).size === 4 && d.every(a => d.every(b => a === b || !P[a].no.includes(b)));
        const w = by[id], said = d && d.some(x => ["da", "en"].some(l => (" " + P[x].desc[l].toLowerCase() + " ").includes(" " + (w.bare || w.da).toLowerCase() + " ")));
        if (!ok || said) bad.push([id, d, said]);
      }
      return { n, bad: bad.slice(0, 5) }; })()`);
    check("V-3 every word drawn 20 times: 4 different pictures, all allowed together, no alt text holds the word", bad.n === 252 * 20 && bad.bad.length === 0, bad);
  }
  // V-3b the wrong pictures vary: no word is stuck with one set, and no other picture is nearly always beside it
  {
    await lp({}, { rand: 1212 });
    const v = await ev(`(() => { let sets = 1e9, share = 0, worst = []; for (const id of Object.keys(window.ORD_PICS)) { const seen = new Set(), count = {};
        for (let k = 0; k < 200; k++) { const d = window.__ordPicDraw(id); seen.add([...d].sort().join()); for (const x of d) if (x !== id) count[x] = (count[x] || 0) + 1; }
        const top = Math.max(...Object.values(count)) / 200; if (seen.size < sets || top > share) worst.push([id, seen.size, top]); sets = Math.min(sets, seen.size); share = Math.max(share, top); }
      return { sets, share, worst: worst.slice(-4) }; })()`);
    console.log("V-3b fewest different sets in 200 draws:", v.sets, " highest share of one wrong picture:", v.share, JSON.stringify(v.worst));
    check("V-3b every word gets at least 50 different sets in 200 draws, and no wrong picture is in more than half", v.sets >= 50 && v.share <= .5, v);
  }
  // V-4 the two sheets
  {
    await one("o:genbrugsbutik", 0);
    const other = await ev(`document.querySelector('#ordCard button.ord-pic:not([data-id="o:genbrugsbutik"])').dataset.id`);
    await tap(`#ordCard button.ord-pic[data-id="${other}"]`, 100); await waitSheet();
    const r = { h: await txt("#ordSheetH"), phrase: await txt(".ord-picphrase"), under: await txt(".ord-picphrase b"), chose: await txt(".ord-chose"), why: await txt("p.ord-why"), ai: await count("#ordSheet .ai"), ex: await exists("#ordSheet .ord-exrow"), comes: await exists("#ordSheet .ord-comes"), dots: await exists("#ordSheet .ord-dots") };
    check("V-4 wrong: phrase with its construction = English, what was chosen, the reason, AI tags, dots, comes back, no example row", /Ikke helt/.test(r.h) && r.phrase.startsWith(`${PICS["o:genbrugsbutik"].phrase.da.replace(/\*/g, "")}=${PICS["o:genbrugsbutik"].phrase.en}`) && r.under === (PICS["o:genbrugsbutik"].phrase.da.match(/\*([^*]+)\*/) || [, ""])[1]
      && r.chose === `Du valgte billedet af «${wd(other).da}».` && r.why.startsWith(PICS["o:genbrugsbutik"].why.da) && r.ai === 2 && !r.ex && r.comes && r.dots, r);
    const marks = await ev(`[...document.querySelectorAll("#ordCard button.ord-pic")].map(b => ({ id: b.dataset.id, s: b.dataset.state || "", icon: b.querySelector(".ord-letter .k-i")?.dataset.i || "", note: b.querySelector(".k-note").textContent, da: b.querySelector(".ord-pic-da")?.textContent, en: b.querySelector(".ord-pic-en")?.textContent, off: b.disabled }))`);
    check("V-4 wrong: every tile says its word; right has a check and Rigtigt, the chosen one an x and Dit svar", marks.every(m => m.off && m.da === wd(m.id).da && m.en === wd(m.id).en)
      && marks.filter(m => m.s === "right" && m.id === "o:genbrugsbutik" && m.icon === "check" && m.note === "Rigtigt").length === 1 && marks.filter(m => m.s === "wrong" && m.id === other && m.icon === "x" && m.note === "Dit svar").length === 1, marks);
    await one("o:genbrugsbutik", 0);
    await tap('#ordCard button.ord-pic[data-id="o:genbrugsbutik"]', 100); await waitSheet();
    check("V-4 right: the sheet is that of Hør og vælg (word = meaning, example)", /Rigtigt/.test(await txt("#ordSheetH")) && await exists("#ordSheet .k-rule .k-eq") && await exists("#ordSheet .ord-exrow") && !await exists(".ord-picphrase"));
  }
  // V-5 the same stored item as Hør og vælg
  for (const step of [0, 2]) for (const how of ["right", "slow", "wrong"]) {
    const got = [];
    for (const pics of [false, true]) {
      await one("ferie", step, { pics });
      const c = await card();
      await ev(`window.__ordSlowMs = ${how === "slow" ? -1 : 600000}; 1`);
      if (pics) await tap(how === "wrong" ? '#ordCard button.ord-pic:not([data-id="ferie"])' : '#ordCard button.ord-pic[data-id="ferie"]', 100);
      else { const cs = await choices(), r = cs.find(x => x.t === enOf("ferie")).n; await tap(`#ordCard button.ord-choice[data-n="${how === "wrong" ? cs.find(x => x.n !== r).n : r}"]`, 100); }
      await waitSheet();
      got.push({ kind: c.kind, item: (await stored()).items.ferie, keys: await ev(`Object.keys(localStorage).sort()`) });
      if (pics && how === "wrong") {
        let retry = null;
        for (let i = 0; i < 4 && !retry; i++) {
          await markCard(); if (await sheetOpen()) await tap("#ordCont", 120);
          await nextCard(); const x = await card();
          if (x.retry) retry = x; else { await markCard(); await fastAnswer(x); if (x.kind === "pic") await ev(`document.querySelector('#ordCard button.ord-pic[data-id="${x.word}"]').click(); 1`); await sleep(120); }
        }
        check(`V-5 step ${step}: the retry after a wrong picture is a Match par`, !!retry && retry.kind === "match" && retry.word === "ferie", retry);
      }
    }
    check(`V-5 step ${step} ${how}: the stored item and the storage keys equal those of Hør og vælg`, got[0].kind === "hear" && got[1].kind === "pic" && deq(got[0].item, got[1].item) && deq(got[0].keys, got[1].keys), got);
  }
  // V-6 the file blocked, then late
  {
    await send("Network.setBlockedURLs", { urls: ["*ord/pics.*"] });
    const e1 = consoleErrors.length;
    await load({}, { pics: true });
    check("V-6 the blocked file: state failed", await ev(`window.__ordPicState`) === "failed");
    const q1 = requests.length;
    await goTap();
    const log = await playSession({});
    await waitFor(`window.__ordPicState === "failed"`, 3000);
    check("V-6 blocked: a whole session runs to its end with Hør og vælg cards, and the start tries the file once more", !log.bad && await vis("#ordEnd") && !log.pics && log.hears > 0 && requests.slice(q1).filter(u => u.includes("/ord/pics.")).length === 1, { bad: log.bad, hears: log.hears, pics: log.pics });
    await load({}, { pics: true });
    await send("Network.setBlockedURLs", { urls: [] });
    await goTap();
    await waitFor(`window.__ordPicState === "done"`, 5000);
    const late = await playSession({});
    check("V-6 late: the file arrives after the start, later cards are Vælg billedet", !late.bad && late.pics > 0, { bad: late.bad, pics: late.pics, hears: late.hears });
    const mine = consoleErrors.splice(e1);
    check("V-6 the blocked file logs nothing but its own failed requests", mine.every(x => /pics\./.test(x) && /ERR_BLOCKED|Failed to load/.test(x)), mine.slice(0, 3));
  }
  // V-7 keys, language and theme
  {
    await one("o:genbrugsbutik", 2);
    const before = await imgs();
    await ev(`window.__h2 = document.querySelector("#ordCard .ord-pics"); 1`);
    // the site's top bar is hidden in a session: the switches are pressed by script
    await ev(`document.querySelector(".langbtn").click(); document.querySelector(".themebtn").click(); 1`); await sleep(250);
    const after = await imgs();
    check("V-7 a language and theme switch keeps the card, its four pictures and their order; the alt texts change language", await ev(`window.__h2 === document.querySelector("#ordCard .ord-pics")`)
      && deq(before.map(x => x.id), after.map(x => x.id)) && before.every((x, i) => x.lang === "da" && x.alt === PICS[x.id].desc.da && after[i].lang === "en" && after[i].alt === PICS[x.id].desc.en && after[i].ok)
      && await txt(".ord-pickeys") === "Keys: 1–4 choose A–D · Enter continues" && await attr("#ordSlow", "aria-label") === "Slowly", [before.map(x => x.lang), after.map(x => x.lang), await txt(".ord-pickeys")]);
    const n = before.findIndex(x => x.id === "o:genbrugsbutik") + 1;
    await markCard(); await key(String(n)); await waitSheet();
    check("V-7 the digit of the right letter answers right", await attr("#ordSheet", "data-result") === "right", [n, await attr("#ordSheet", "data-result")]);
    await ev(`document.activeElement.blur(); 1`); await key("Enter", 200);
    check("V-7 Enter goes on", await nextCard() && !await sheetOpen());
  }
  // V-8 layout
  {
    const size = id => wd(id).da.length + wd(id).en.length;
    const long = [...ids].sort((a, b) => size(b) - size(a))[0], why = [...ids].sort((a, b) => (PICS[b].why.da + PICS[b].why.en).length - (PICS[a].why.da + PICS[a].why.en).length)[0];
    for (const [width, height] of [[375, 812], [375, 667], [1280, 800]]) for (const dark of [false, true]) for (const id of [long, why]) {
      const tag = `${width}×${height} ${dark ? "dark" : "light"} ${id}`;
      await one(id, 0, { width, height, dark }); await imgs(); await ev(AUDIT);
      const noScroll = () => ev(`document.documentElement.scrollWidth <= innerWidth`);
      const small = () => ev(`[...document.querySelectorAll("#ordCard button, #ordTop button, #ordSheet:not([hidden]) button")].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(); return [b.id || b.className, r.width, r.height]; }).filter(x => x[1] < 44 || x[2] < 44)`);
      let a = await ev(`window.__k.audit()`);
      const low = await ev(`Math.max(...[...document.querySelectorAll("#ordCard .ord-pic")].map(b => b.getBoundingClientRect().bottom))`);
      check(`V-8 ${tag}: before the answer contrast, 44 px targets, no sideways scroll${height > 700 ? ", all four pictures in view" : ""}`, a.bad.length === 0 && (await small()).length === 0 && await noScroll() && (height < 700 || low <= height + .5), { bad: a.bad.slice(0, 3), small: await small(), low });
      if (!dark) await shot(`v8-${width}-${height}-${id.replace(/\W/g, "_")}-q`);
      // the chosen picture diagonally opposite the right one, so the two marked tiles are in different rows
      const at = await ev(`[...document.querySelectorAll("#ordCard .ord-pic")].findIndex(b => b.dataset.id === ${J(id)})`);
      await tap(`#ordCard button.ord-pic[data-n="${4 - at}"]`, 100); await waitSheet(); await ev(AUDIT);
      a = await ev(`window.__k.audit()`);
      await new Promise(r => setTimeout(r, 450));
      const r = await ev(`(() => { const row = document.querySelector("#ordCard .ord-picrow").getBoundingClientRect(), top = document.querySelector("#ordTop").getBoundingClientRect().bottom, sh = document.querySelector("#ordSheet").getBoundingClientRect().top;
        const txt = document.querySelector("#ordSheetTxt").getBoundingClientRect().bottom, why = document.querySelector("#ordSheet .ord-why").getBoundingClientRect().top;
        return { txt, why, top, sh, row: [row.top, row.bottom], play: document.querySelector("#ordCard .ord-picrow .k-play").getBoundingClientRect().top, b: [...document.querySelectorAll("#ordCard .ord-pic[data-state]")].map(e => { const x = e.getBoundingClientRect(); return [x.top, x.bottom]; }), cont: document.querySelector("#ordCont").getBoundingClientRect().bottom }; })()`);
      await shot(`v8-${width}-${height}-${dark ? "dark" : "light"}-${id.replace(/\W/g, "_")}-a`);
      check(`V-8 ${tag}: after a wrong answer both marked tiles between the session row and the sheet, Fortsæt in view`, r.b.length === 2 && r.b.every(([x, y]) => x >= r.top - .5 && y <= r.sh + .5) && r.cont <= height + .5, r);
      check(`V-8 ${tag}: after a wrong answer the word row and play button are fully below the top bar and above the sheet`, r.row[0] >= r.top - .5 && r.play >= r.top - .5 && r.row[1] <= r.sh + .5, r);
      check(`V-8 ${tag}: after a wrong answer the reason's first line shows in the sheet`, r.why + 18 <= r.txt, r);
      // every word's phrase and reason in this sheet: the reason's first line must show (the text box is at its smallest here)
      if (height < 700 && !dark && id === long) {
        const hidden = await ev(`(() => { const txt = document.querySelector("#ordSheetTxt"), ph = txt.querySelector(".ord-picphrase"), why = txt.querySelector(".ord-why"), keep = [ph.innerHTML, why.innerHTML], h = txt.style.maxHeight, bad = [];
          const spans = ph.querySelectorAll("span[lang]"); txt.style.maxHeight = "140px";
          for (const [k, e] of Object.entries(window.ORD_PICS)) { spans[0].textContent = e.phrase.da.replace(/\\*/g, ""); spans[1].firstChild.textContent = e.phrase.en.replace(/\\*/g, ""); why.firstChild.textContent = e.why.da; txt.scrollTop = 0;
            const over = why.getBoundingClientRect().top + 18 - txt.getBoundingClientRect().bottom; if (over > 0) bad.push([k, Math.round(over)]); }
          [ph.innerHTML, why.innerHTML] = keep; txt.style.maxHeight = h; return { n: Object.keys(window.ORD_PICS).length, bad: bad.slice(0, 8), count: bad.length }; })()`);
        check(`V-8 ${tag}: for every one of the 252 words the reason's first line shows`, hidden.n === 252 && hidden.count === 0, hidden);
      }
      check(`V-8 ${tag}: after the answer contrast, 44 px targets, no sideways scroll, a check and an x with their words`, a.bad.length === 0 && (await small()).length === 0 && await noScroll()
        && await exists('#ordCard .ord-pic.is-right .k-i[data-i="check"]') && await exists('#ordCard .ord-pic.is-wrong .k-i[data-i="x"]'), { bad: a.bad.slice(0, 3), small: await small() });
    }
  }
  // V-9 a whole session with pictures on, own words included
  {
    await lp();
    await goTap();
    const log = await playSession({});
    check("V-9 a whole session with own words and pictures on runs to its end, every picture decodes", !log.bad && await vis("#ordEnd") && log.pics > 0 && log.decoded === true, { bad: log.bad, pics: log.pics, hears: log.hears, decoded: log.decoded });
  }
  delete ORD.own;
  check("V no console errors", consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
}

check("O-16 the page's source never names the device voice", !/speechSynthesis|SpeechSynthesisUtterance/.test(readFileSync(path.join(siteRoot, pageFile), "utf8")));

// ── O-15 console errors and requests ─────────────────────────────────────────────────────────
{
  check("O-15 no console errors in the whole run", consoleErrors.length === 0, consoleErrors.slice(0, 5));
  const root = "file://" + siteRoot;
  const bad = requests.filter(u => !(u.startsWith(root) || /^(data:|blob:|about:)/.test(u)) && !/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//.test(u) && !u.startsWith(`http://127.0.0.1:${httpPort}/`));
  check("O-15 every request is a file under the site root or Google Fonts", bad.length === 0, bad.slice(0, 5));
}

console.log(failures ? `\n${failures} check(s) FAILED. Screenshots in ${out}` : `\nall checks passed. Screenshots in ${out}`);
process.exit(failures ? 1 : 0);
