// Klip base test (PD3-26): palette and fonts, the bottom bar and top bar, the shared k- parts, contrast and 44 px, klipDay. Headless Chrome over CDP
// (Node 22+), same harness as test-index.mjs.
//   node src/scripts/test-klip.mjs [site-root] [scratch-dir] [port] [evidence-dir]
// K-1 static: no old colour or font in the six pages and the shared assets; klipDay is defined only in common.js.
// K-2 tokens in light and dark equal NOTES.md, body font, every var(--x) used is defined.
// K-3 at 375: the bottom bar (fixed, five links, 44 px, mark), the page end above it, Mundtlig's action bar flush on it with safe-area insets 0 and 34, left/right 47, Ord focus mode.
// K-4 at 768/1024/1100/1280: the links sit in the top bar on one row with the tools.
// K-5 each page at 375 and 1280, light and dark: no sideways scroll, no console errors, text contrast, 44 px controls, keyboard focus on the top bar.
// K-6 the parts fixture (src/fixtures/klip-parts.html): every part and state, icon plus word on right/almost/wrong, reduced motion stops the punch.
// K-7 klipDay and klipDays. Prints one "ok"/"FAIL"/"SKIP"/"INFO" line per check; exit 1 on any FAIL. Chrome is always muted and killed.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(process.argv[2] || path.resolve(here, "../.."));
const out = process.argv[3] || path.join(tmpdir(), "klip-test");
const port = process.argv[4] || "9401";
const evidence = process.argv[5] || null;
mkdirSync(out, { recursive: true }); if (evidence) mkdirSync(evidence, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAGES = ["index.html", "mundtlig.html", "ord-fraser.html", "praesentation.html", "study-sheet.html", "flashcards.html"];
const read = f => readFileSync(path.join(siteRoot, f), "utf8");
let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 300) : ""));
};
const info = (name, detail) => console.log("INFO " + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 300) : ""));

// ── K-1 static ───────────────────────────────────────────────────────────────────────────
const OLD_HEX = ["#00677e", "#7bd2f0", "#b5ebff", "#004e60", "#fff8f8", "#fee9ed", "#fff0f3", "#1b1114", "#23191c"];
const assetsDir = path.join(siteRoot, "assets");
const shared = readdirSync(assetsDir).filter(f => /^common\..*\.(css|js)$/.test(f)).map(f => "assets/" + f);
{
  for (const f of [...PAGES, ...shared]) {
    const s = read(f).toLowerCase();
    const hits = [...OLD_HEX.filter(h => s.includes(h)), ...["gabarito", "roboto flex"].filter(h => s.includes(h))];
    check(`K-1 ${f}: no old token hex, no Gabarito or Roboto Flex`, hits.length === 0, hits);
  }
  check("K-1 the common css and js are built (one each)", shared.filter(f => f.endsWith(".css")).length === 1 && shared.filter(f => f.endsWith(".js")).length === 1, shared);
  const tpl = path.join(siteRoot, "src/templates");
  const defs = readdirSync(tpl).filter(f => /\.(html|js|css)$/.test(f)).filter(f => /function\s+klipDay\b|const\s+klipDay\b/.test(readFileSync(path.join(tpl, f), "utf8")));
  check("K-1 klipDay is defined only in common.js", defs.length === 1 && defs[0] === "common.js", defs);
}
// Guidet læring (PD3-30) is one self-contained page built in the data project: it carries copies of the Klip block and klipDay
{
  const page = read("assisted-learning.html"), css = readFileSync(path.join(siteRoot, "src/templates/common.css"), "utf8"), js = readFileSync(path.join(siteRoot, "src/templates/common.js"), "utf8");
  const low = page.toLowerCase(), hits = [...OLD_HEX, "gabarito", "roboto flex", "system-ui"].filter(h => low.includes(h));
  check("K-1 assisted-learning.html: no old token hex, no Gabarito, Roboto Flex or system-ui", hits.length === 0, hits);
  const end = "@media print { body { padding-bottom: 0; } }", block = css.slice(0, css.indexOf(end) + end.length);
  check("K-1 assisted-learning.html: the pasted Klip CSS equals common.css", block.length > 1000 && page.includes("<style>\n" + block + "\n"));
  const from = js.indexOf("/* Klippekort day helper"), klip = js.slice(from, js.indexOf("\n}\n", js.indexOf("function klipDay(", from)) + 3);
  check("K-1 assisted-learning.html: the pasted klippekort functions equal common.js", from >= 0 && klip.length > 500 && page.includes(klip));
  const own = page.slice(page.indexOf(block) + block.length, page.indexOf("</style>"));
  const again = own.match(/(^|[}\n,])\s*(\.topbar|\.nav|\.brand|\.iconbtn|\.langbtn|\.btn)\s*[{,:][^{}\n]*/g);
  check("K-1 assisted-learning.html: its own CSS does not style the top bar, the links, the icon and language buttons or a bare .btn again", !again, again);
  const copy = read("pd3-coach/assisted-learning.html");
  check("K-1 assisted-learning.html and the pd3-coach/ copy are identical", page === copy);
  for (const dir of ["", "pd3-coach/"]) {
    const files = readdirSync(path.join(siteRoot, dir)).filter(f => /^assisted-learning-(core|extra)\.[0-9a-f]+\.js$/.test(f)).sort();
    const named = [...page.matchAll(/(?:src|data-extra)="(assisted-learning-(?:core|extra)\.[0-9a-f]+\.js)"/g)].map(m => m[1]).sort();
    check(`K-1 ${dir || "root"}: one core and one extra script, the ones the page names`, named.length === 2 && String(files) === String(named), { files, named });
  }
}

// ── K-2 static: every var(--x) used is defined ──────────────────────────────────────────
{
  const tpl = path.join(siteRoot, "src/templates"), common = readFileSync(path.join(tpl, "common.css"), "utf8");
  const defined = s => new Set([...s.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map(m => m[1]).concat([...s.matchAll(/["'](--[a-zA-Z0-9-]+)["']/g)].map(m => m[1])));
  const baseDefs = defined(common);
  const used = s => [...new Set([...s.matchAll(/var\((--[a-zA-Z0-9-]+)\s*\)/g)].map(m => m[1]))];
  const missing = {};
  for (const f of ["common.css", "index.html", "mundtlig.html", "ord-fraser.html", "praesentation.html", "study.html", "flash.html"]) {
    const s = readFileSync(path.join(tpl, f), "utf8"), own = new Set([...baseDefs, ...defined(s)]);
    const m = used(s).filter(v => !own.has(v)); if (m.length) missing[f] = m;
  }
  check("K-2 every var(--x) without a fallback is defined in common.css or in the template itself", Object.keys(missing).length === 0, missing);
}

// ── Chrome ──────────────────────────────────────────────────────────────────────────────
if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) { console.log(`port ${port} in use. Nothing was run.`); process.exit(2); }
const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
process.on("exit", () => { try { chrome.kill(); } catch { /* gone */ } });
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
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") consoleErrors.push("log: " + d.params.entry.text.slice(0, 200) + " " + (d.params.entry.url || ""));
  if (pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
};
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || "").slice(0, 300);
  return r.result.result.value;
};
const waitFor = async (expr, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(`!!(${expr})`) === true) return true; await sleep(80); } return false; };
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");

// helpers that run in the page
const HELPERS = `(() => { if (window.__k) return 1;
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
// Text-contrast exceptions: [page substring, selector substring, reason]. None needed so far; add one only with its reason.
const CONTRAST_ALLOW = [];

async function view(width, dark, extra = {}) {
  await send("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 812 : 900, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: extra.reduce ? "reduce" : "no-preference" }] });
}
let visited = false;
async function load(file, { width = 1280, dark = false, lang = "da", seed = {}, hash = "", rawUrl = null, theme = true } = {}) {
  await view(width, dark);
  const url = rawUrl || ("file://" + path.join(siteRoot, file) + hash);
  const base = "file://" + path.join(siteRoot, "index.html");
  if (!visited) { await send("Page.navigate", { url: base }); await sleep(500); visited = true; }
  const entries = Object.entries({ ...(theme ? { "pd3.theme": dark ? "dark" : "light" } : {}), "pd3.lang": lang, "pd3-ord:intro:v1": "1", ...seed }).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
  await ev(`try { localStorage.clear(); for (const [k, v] of ${JSON.stringify(entries)}) localStorage.setItem(k, v); } catch (e) {} 1`);
  await send("Page.navigate", { url: "about:blank" }); await sleep(40);
  await send("Page.navigate", { url });
  await waitFor(`document.querySelector(".langbtn") || document.querySelector(".k-card")`, 8000);
  await sleep(350);
  await ev(HELPERS);
}
const shot = async name => {
  const w = await ev(`innerWidth`), h = await ev(`Math.min(Math.ceil(document.documentElement.scrollHeight), 8000)`);
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  writeFileSync(path.join(evidence || out, name + ".png"), Buffer.from(r.result.data, "base64"));
};

// ── K-2 tokens (NOTES.md) ───────────────────────────────────────────────────────────────
const NOTES = {
  light: { "--paper": "#F3F2FA", "--sheet": "#FFFFFF", "--sunk": "#E8E7F5", "--ink": "#15173D", "--soft": "#4B4E78", "--rule-strong": "#8785B4", "--kobolt": "#2A3BD6", "--accent-text": "#2A3BD6", "--gul": "#FFC83A", "--gul-tint": "#FFF2CC", "--fuchsia": "#BF2380", "--turkis": "#0A7482", "--right": "#0A7550", "--almost": "#8A5300", "--wrong": "#C3263F" },
  dark: { "--paper": "#0E102B", "--sheet": "#181B42", "--sunk": "#090A1E", "--ink": "#EEF0FF", "--soft": "#B5B9E0", "--rule-strong": "#7277B4", "--kobolt": "#3547E4", "--accent-text": "#A9B2FF", "--gul": "#FFCF52", "--gul-tint": "#3F3210", "--fuchsia": "#C42C88", "--turkis": "#0B7F8E", "--right": "#5EDDB0", "--almost": "#FFC870", "--wrong": "#FF97A7" },
};
for (const file of PAGES) for (const dark of [false, true]) for (const how of ["system", "data-theme"]) {
  await load(file, { dark, theme: how === "data-theme" });
  const r = await ev(`(() => { const cs = getComputedStyle(document.documentElement), o = {}; for (const k of ${JSON.stringify(Object.keys(NOTES.light))}) o[k] = cs.getPropertyValue(k).trim().toUpperCase();
    o.num = cs.getPropertyValue("--num"); o.font = getComputedStyle(document.body).fontFamily; o.dt = document.documentElement.dataset.theme || ""; return o; })()`);
  const want = NOTES[dark ? "dark" : "light"], bad = Object.keys(want).filter(k => r[k] !== want[k].toUpperCase());
  check(`K-2 ${file} ${dark ? "dark" : "light"} (${how}): root tokens equal NOTES, --num is Big Shoulders, body is Schibsted Grotesk`, !bad.length && r.num.includes("Big Shoulders Display") && /^"?Schibsted Grotesk/.test(r.font), { bad: bad.map(k => [k, r[k]]), num: r.num, font: r.font });
}

// ── K-3 the phone: bottom bar ───────────────────────────────────────────────────────────
const MARKS = { "index.html": "page||||", "mundtlig.html": "|page|||", "praesentation.html": "|true|||", "ord-fraser.html": "||||page", "study-sheet.html": "||||", "flashcards.html": "||||" };
const NAVFACTS = `(() => { const n = document.querySelector(".nav"), as = [...n.querySelectorAll("a")], r = n.getBoundingClientRect(), cs = getComputedStyle(n);
  return { pos: cs.position, bottomGap: Math.round(innerHeight - r.bottom), h: Math.round(r.height), top: r.top, n: as.length, oneRow: new Set(as.map(a => Math.round(a.getBoundingClientRect().top))).size === 1,
    minH: Math.min(...as.map(a => a.getBoundingClientRect().height)), inside: as.every(a => { const q = a.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth; }),
    cur: as.map(a => a.getAttribute("aria-current") || "").join("|"), navh: getComputedStyle(document.documentElement).getPropertyValue("--k-navh").trim(), pad: getComputedStyle(document.body).paddingBottom }; })()`;
const PAGEEND = `(() => { scrollTo(0, 1e7); const n = document.querySelector(".nav").getBoundingClientRect(); let low = 0, who = "";
  for (const e of document.body.querySelectorAll("*")) { if (e.closest(".nav,.syncpop,.k-toast,.sr-only,script,style,[hidden],dialog:not([open])") || e.children.length) continue; const dt = e.closest("details:not([open])"); if (dt && !e.closest("summary")) continue; const cs = getComputedStyle(e);
    if (cs.visibility === "hidden" || cs.display === "none" || cs.position === "fixed") continue; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.top + scrollY > document.documentElement.scrollHeight + 1) continue;
    if (e.closest("[hidden]")) continue; let clipped = false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const ac = getComputedStyle(a); if (ac.overflowY !== "visible" && r.bottom > a.getBoundingClientRect().bottom + 1) clipped = true; } if (clipped) continue;
    if (r.bottom > low) { low = r.bottom; who = e.tagName + "." + e.className; } }
  return { navTop: n.top, low, who, doc: document.documentElement.scrollHeight, y: Math.round(scrollY) }; })()`;
const insets = async (b = 0, l = 0, r = 0) => { const res = await send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, left: l, bottom: b, right: r } }); return !res.error; };
let insetsOk = await insets(0);
if (!insetsOk) console.log("SKIP K-3 safe-area insets: Emulation.setSafeAreaInsetsOverride is not available in this Chrome. By hand on an iPhone: the bar sits above the home indicator, the page end and Mundtlig's action bar rise with it.");
for (const file of PAGES) {
  await load(file, { width: 375 });
  const f = await ev(NAVFACTS);
  check(`K-3 ${file} 375: the nav is fixed to the bottom, five links in one row, each inside the screen and at least 44 px high`, f.pos === "fixed" && f.bottomGap === 0 && f.n === 5 && f.oneRow && f.inside && f.minH >= 44, f);
  check(`K-3 ${file} 375: the current area is marked as T-12 expects`, f.cur === MARKS[file], f.cur);
  const e = await ev(PAGEEND);
  check(`K-3 ${file} 375: after scrolling to the end the last content sits above the bar`, e.low <= e.navTop + 1, e);
}
// Mundtlig: the sticky action bar sits flush on the bar, with and without a safe-area inset
{
  await load("mundtlig.html", { width: 375, hash: "#laer" });
  const q = await ev(`(() => { const a = document.querySelector('a[href^="#q/"]'); return a && a.getAttribute("href"); })()`);
  check("K-3 mundtlig: a Lær question link was found", typeof q === "string" && q.startsWith("#q/"), q);
  const GEO = `(() => { const ab = document.querySelector(".actionbar"), n = document.querySelector(".nav"); if (!ab) return null; scrollTo(0, 0); const a = ab.getBoundingClientRect(), r = n.getBoundingClientRect(); return { gap: +(r.top - a.bottom).toFixed(1), navH: +r.height.toFixed(1), doc: document.documentElement.scrollHeight, padB: getComputedStyle(ab).paddingBottom }; })()`;
  await ev(`location.hash = ${JSON.stringify(q)}; 1`); await waitFor(`document.querySelector(".actionbar")`, 5000); await sleep(300);
  const g0 = await ev(GEO);
  check("K-3 mundtlig 375 inset 0: the action bar sits flush on the bottom bar (gap 0 ±1)", g0 && Math.abs(g0.gap) <= 1, g0);
  if (insetsOk) {
    await insets(34); await sleep(300); await ev(`scrollTo(0, 0); 1`); const g34 = await ev(GEO);
    check("K-3 mundtlig 375 inset 34: still flush (gap 0 ±1), the bar is exactly 34 px taller and the page end exactly 34 px longer", g34 && Math.abs(g34.gap) <= 1 && Math.abs(g34.navH - g0.navH - 34) <= .6 && Math.abs(g34.doc - g0.doc - 34) <= 1, { g0, g34 });
    const e34 = await ev(PAGEEND); check("K-3 mundtlig 375 inset 34: the page end is above the raised bar", e34.low <= e34.navTop + 1, e34);
    await insets(0);
  }
}
if (insetsOk) {
  for (const file of PAGES) {
    await load(file, { width: 375 }); await insets(0, 47, 47); await sleep(250);
    const r = await ev(`(() => { const first = [...document.querySelectorAll("h1,main p,.wrap > *")].find(e => e.getBoundingClientRect().width > 0 && !e.closest(".nav")), a = document.querySelector(".nav a").getBoundingClientRect(), w = getComputedStyle(document.querySelector(".wrap"));
      let left = 1e9, right = 0; for (const e of document.querySelectorAll(".wrap h1,.wrap h2,.wrap p,.wrap label")) { const r = e.getBoundingClientRect(); if (r.width < 1) continue; left = Math.min(left, r.left); right = Math.max(right, r.right); }
      return { padL: parseFloat(w.paddingLeft), padR: parseFloat(w.paddingRight), left, right, navLeft: a.left, iw: innerWidth }; })()`);
    check(`K-3 ${file} left/right inset 47: .wrap padding and the nav keep their content out of the inset`, r.padL >= 47 && r.padR >= 47 && r.left >= 47 && r.right <= r.iw - 47 && r.navLeft >= 47, r);
    await insets(0);
  }
}
// Ord & Fraser focus mode: the bar is gone and leaves no gap
{
  await load("ord-fraser.html", { width: 375 });
  const before = await ev(`getComputedStyle(document.documentElement).getPropertyValue("--k-navh").trim()`);
  const started = await ev(`(() => { const g = document.querySelector("#ordGo"); if (!g) return false; g.click(); return true; })()`);
  await sleep(700);
  const r = await ev(`(() => ({ hidden: document.querySelector("header.topbar").hidden, navh: getComputedStyle(document.documentElement).getPropertyValue("--k-navh").trim(), pad: getComputedStyle(document.body).paddingBottom, navShown: (() => { const n = document.querySelector(".nav"); return n.getBoundingClientRect().height > 0; })(),
    ordSheet: !!document.querySelector("#ordSheet"), bar: (() => { const b = document.querySelector(".ord-bar"); return b ? getComputedStyle(b).bottom : null; })() }))()`);
  check("K-3 ord-fraser start screen: the bar's room is reserved (--k-navh not 0)", before !== "0px" && before !== "", before);
  check("K-3 ord-fraser focus mode (Øv nu): the top bar and nav are hidden, --k-navh is 0 and the page keeps no gap", started === true && r.hidden === true && r.navh === "0px" && r.pad === "0px" && r.navShown === false, r);
  check("K-3 ord-fraser focus mode: no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3));
}

// ── K-4 the computer: links in the top bar ──────────────────────────────────────────────
for (const width of [641, 667, 700, 739, 768, 859, 860, 1024, 1100, 1280]) for (const lang of width < 860 ? ["da", "en"] : ["da"]) for (const file of width === 1280 ? PAGES : ["index.html", "mundtlig.html", "ord-fraser.html"]) {
  await load(file, { width, lang });
  const r = await ev(`(async () => { await document.fonts.ready; const n = document.querySelector(".nav"), as = [...n.querySelectorAll("a")], cs = getComputedStyle(n), tb = document.querySelector(".topbar-in").getBoundingClientRect();
    const mid = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }, tool = [...document.querySelectorAll(".topbar .langbtn, .topbar .ord-menubtn")].find(e => e.offsetParent), ys = [n, document.querySelector(".brand"), tool, [...document.querySelectorAll(".topbar .themebtn, .topbar .syncbtn")].find(e => e.offsetParent)].filter(Boolean).map(mid);
    const nr = n.getBoundingClientRect();
    return { pos: cs.position, inBar: nr.top >= tb.top - 1 && nr.bottom <= tb.bottom + 1, oneRow: new Set(as.map(a => Math.round(a.getBoundingClientRect().top))).size === 1, rowOK: Math.max(...ys) - Math.min(...ys) < 10,
      fits: n.scrollWidth <= n.clientWidth && as.every(a => a.getBoundingClientRect().right <= nr.right + 0.5), linkMid: Math.max(...as.map(a => Math.abs(mid(a) - mid(tool)))), over: document.documentElement.scrollWidth > innerWidth, minH: Math.min(...as.map(a => a.getBoundingClientRect().height)), icons: getComputedStyle(as[0], "::after").display }; })()`);
  check(`K-4 ${file} ${width} ${lang}: five links in the top bar on one row with the tools, every link fully visible, centred with the tools, no sideways scroll`, r.pos !== "fixed" && r.inBar && r.oneRow && r.rowOK && r.fits && r.linkMid <= 6 && !r.over && r.minH >= 44 && (width >= 1100) === (r.icons !== "none"), r);
}

// ── K-5 every page: sideways scroll, errors, contrast, 44 px, focus ─────────────────────
const CONTROLS = `(() => { const sel = 'header a, header button, header input, header select, .nav a, .btn, .pick button, .chipbtn, [class*="k-"] a, [class*="k-"] button, [class*="k-"] input, [class*="k-"] textarea';
  const small = [], page = []; for (const e of document.querySelectorAll(sel)) { if (e.closest("[hidden],dialog:not([open]),.sr-only")) continue; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue; if (r.width < 43.5 || r.height < 43.5) small.push(window.__k.sel(e) + " " + Math.round(r.width) + "x" + Math.round(r.height) + " " + (e.textContent || "").trim().slice(0, 16)); }
  return small; })()`;
const FOCUSROW = `(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e), k = window.__k, bg = k.bgOf(e.parentElement || e);
  const oc = k.parse(cs.outlineColor); return { sel: k.sel(e), w: parseFloat(cs.outlineWidth), style: cs.outlineStyle, ratio: bg ? +k.ratio(k.blend(oc, bg), bg).toFixed(2) : null }; })()`;
const key = async (k, code) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: code || k, windowsVirtualKeyCode: k === "Tab" ? 9 : 0 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: code || k, windowsVirtualKeyCode: k === "Tab" ? 9 : 0 }); };
for (const file of PAGES) for (const width of [375, 1280]) for (const dark of [false, true]) {
  const tag = `${file} ${width} ${dark ? "dark" : "light"}`, e0 = consoleErrors.length;
  await load(file, { width, dark });
  await sleep(300);
  check(`K-5 ${tag}: no sideways scroll, no console errors`, await ev(`document.documentElement.scrollWidth <= innerWidth`) === true && consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
  const a = await ev(`window.__k.audit()`);
  const bad = a.bad.filter(b => !CONTRAST_ALLOW.some(([p, s]) => tag.includes(p) && b.el.includes(s)));
  check(`K-5 ${tag}: text contrast (${a.n} nodes, ${a.skipped} on gradients skipped)`, bad.length === 0, bad.slice(0, 6));
  const small = await ev(CONTROLS);
  check(`K-5 ${tag}: shared controls (top bar, .nav a, .btn, .pick button, .chipbtn) are at least 44 x 44; `, small.length === 0, small.slice(0, 6));
  if (width === 375 || dark === false) {
    await ev(`document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); 1`);
    const rows = [];
    for (let i = 0; i < 16; i++) { await key("Tab"); const r = await ev(FOCUSROW); if (r && /brand|nav|iconbtn|langbtn|themebtn|syncbtn|\ba\b/.test(r.sel) && rows.length < 9) rows.push(r); }
    const top = rows.filter(r => /brand|iconbtn|langbtn|themebtn|syncbtn|^a(\.|$)/.test(r.sel));
    check(`K-5 ${tag}: Tab focus on the top bar controls shows an outline of at least 2 px and 3:1`, top.length >= 4 && top.every(r => r.w >= 2 && r.style !== "none" && (r.ratio === null || r.ratio >= 3)), top.slice(0, 9));
  }
  if (evidence && file === "index.html") await shot(`after-idag-${width}-${dark ? "dark" : "light"}`);
}

await send("Emulation.setFocusEmulationEnabled", { enabled: true });
// K-5c deeper Mundtlig views (the first view audit does not reach them): the model answer and the Test feedback, light and dark
for (const dark of [false, true]) {
  const tag = dark ? "dark" : "light";
  await load("mundtlig.html", { width: 375, dark, hash: "#laer" });
  const q = await ev(`(() => { const a = document.querySelector('a[href^="#q/"]'); return a && a.getAttribute("href"); })()`);
  await ev(`location.hash = ${JSON.stringify(q + "/4")}; 1`); await sleep(500);
  let a = await ev(`window.__k.audit()`);
  check(`K-5c mundtlig model answer (${q}/4) ${tag}: text contrast (${a.n} nodes)`, a.n > 20 && a.bad.length === 0, a.bad.slice(0, 6));
  for (const n of [1, 2, 3]) { await ev(`location.hash = ${JSON.stringify(q + "/" + n)}; 1`); await sleep(400); a = await ev(`window.__k.audit()`);
    check(`K-5c mundtlig ${q}/${n} ${tag}: text contrast (${a.n} nodes)`, a.n > 10 && a.bad.length === 0, a.bad.slice(0, 6)); }
  await ev(`location.hash = "#samtale/2025v-A"; 1`); await sleep(500); await ev(`[...document.querySelectorAll("button")].find(b => /start/i.test(b.textContent)) && [...document.querySelectorAll("button")].find(b => /start/i.test(b.textContent)).click(); 1`); await sleep(500);
  a = await ev(`window.__k.audit()`); check(`K-5c mundtlig Fri samtale ${tag}: text contrast (${a.n} nodes)`, a.n > 10 && a.bad.length === 0, a.bad.slice(0, 6));
  const hint = await ev(`(() => { const h = document.querySelector(".sam-step .hint"); return h ? getComputedStyle(h).fontVariantNumeric : null; })()`);
  check(`K-5c mundtlig Fri samtale ${tag}: the hint text has no tabular figures (they space out punctuation)`, hint === null || !hint.includes("tabular"), hint);
  await load("mundtlig.html", { width: 375, dark, hash: "#test" });
  await ev(`document.querySelector("#tstart") && document.querySelector("#tstart").click(); 1`);
  await waitFor(`document.querySelector("#ta")`, 4000);
  await ev(`(() => { const t = document.querySelector("#ta"); t.value = "Jeg synes at jeg kan ikke lide det fordi jeg kan ikke komme i morgen. Derfor jeg bliver hjemme."; t.dispatchEvent(new Event("input")); document.querySelector(".actionbar .go").click(); return 1; })()`);
  await waitFor(`location.hash === "#test/fb"`, 4000); await sleep(500);
  a = await ev(`window.__k.audit()`);
  check(`K-5c mundtlig Test feedback ${tag}: text contrast (${a.n} nodes)`, a.n > 20 && a.bad.length === 0, a.bad.slice(0, 6));
}

// K-5d Ord & Fraser in a session: the first card and the answer sheet, light and dark
for (const dark of [false, true]) {
  await load("ord-fraser.html", { width: 375, dark });
  await ev(`document.querySelector("#ordGo") && document.querySelector("#ordGo").click(); 1`); await sleep(700);
  let a = await ev(`window.__k.audit()`);
  check(`K-5d ord-fraser session card ${dark ? "dark" : "light"}: text contrast (${a.n} nodes)`, a.n > 5 && a.bad.length === 0, a.bad.slice(0, 6));
  const picked = await ev(`(() => { const c = document.querySelector(".ord-choice, .ord-tile"); if (!c) return false; c.click(); return true; })()`); await sleep(700);
  if (picked) { a = await ev(`window.__k.audit()`); check(`K-5d ord-fraser answer sheet ${dark ? "dark" : "light"}: text contrast (${a.n} nodes)`, a.bad.length === 0, a.bad.slice(0, 6)); }
}

// K-5b keyboard focus on text fields in dark: a 2 px outline with 3:1 (textarea.ans, the I dag date fields)
for (const [file, prep, sel] of [["index.html", `document.querySelector("#cdEdit").click()`, "#cdWritten"], ["praesentation.html", `1`, "textarea.ans"]]) {
  await load(file, { width: 375, dark: true }); await ev(prep); await sleep(200);
  const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.focus(); const cs = getComputedStyle(e), k = window.__k, bg = k.bgOf(e.parentElement), oc = k.parse(cs.outlineColor);
    return { w: parseFloat(cs.outlineWidth), style: cs.outlineStyle, ratio: bg ? +k.ratio(k.blend(oc, bg), bg).toFixed(2) : null }; })()`);
  check(`K-5b ${file} dark: focus on ${sel} shows an outline of at least 2 px and 3:1`, !!r && r.w >= 2 && r.style !== "none" && (r.ratio === null || r.ratio >= 3), r);
}

// ── K-6 the parts fixture ───────────────────────────────────────────────────────────────
{
  const css = readdirSync(assetsDir).find(f => /^common\..*\.css$/.test(f));
  const fx = readFileSync(path.join(siteRoot, "src/fixtures/klip-parts.html"), "utf8").replaceAll("{{CSS_HREF}}", "file://" + path.join(assetsDir, css));
  const fxPath = path.join(out, "klip-parts.html"); writeFileSync(fxPath, fx);
  const cssText = readFileSync(path.join(assetsDir, css), "utf8");
  const PARTS = [".z-ord", ".z-mundtlig", ".z-skriv", ".z-laes", ".k-num", ".k-en", ".k-i", ".k-tag", ".today", ".zone", ".right", ".almost", ".wrong", ".line", ".k-back", ".k-field", ".k-input", ".k-help", ".err",
    ".k-choices", ".two", ".k-choice", ".k-key", ".k-note", ".is-picked", ".is-right", ".is-wrong", ".is-off", ".is-locked", ".k-shake", ".k-card", ".k-door", ".k-tile", ".k-seen", ".k-why", ".k-chev", ".is-today",
    ".k-ticket", ".kobolt", ".gul", ".soft", ".k-side", ".k-part", ".k-perf", ".k-stub", ".k-klip", ".lg", ".is-done", ".is-again", ".is-now", ".is-punched", ".k-meter", ".k-bar", ".full", ".k-ringrow", ".k-ringpic", ".k-ringtxt", ".k-ringnums",
    ".k-on-kobolt", ".k-toast", ".k-play", ".sm", ".playing", ".k-bars", ".k-played", ".k-fb", ".k-fb-ico", ".k-fb-body", ".k-fb-act", ".k-rule", ".k-eq", ".k-phrase", ".k-session", ".k-count", ".k-subnav", ".k-empty", ".k-tbl-wrap", ".k-tbl", ".k-dlg", ".k-dlg-in", ".k-dlg-head", ".k-dlg-foot"];
  // every part must be both styled and shown (the ring row included)
  const notShown = [], notStyled = [];
  for (const p of PARTS) { const cls = p.slice(1); if (!cssText.includes(p)) notStyled.push(p); if (!new RegExp(`class="[^"]*\\b${cls}\\b`).test(fx)) notShown.push(p); }
  check("K-6 every part of the list is styled in the built common.css", notStyled.length === 0, notStyled);
  check("K-6 every part of the list is shown in the fixture", notShown.length === 0, notShown);
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    const tag = `${width} ${dark ? "dark" : "light"}`, e0 = consoleErrors.length;
    await load("", { width, dark, rawUrl: "file://" + fxPath, theme: false }); await sleep(300);
    const r = await ev(`(() => { const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && (cs.maskImage !== "none" || cs.webkitMaskImage !== "none"); };
      const fb = [...document.querySelectorAll(".k-fb")].map(f => ({ k: f.className, icon: vis(f.querySelector(".k-fb-ico .k-i")), word: f.querySelector("h3").firstChild.textContent.trim().length > 0 }));
      const tg = [...document.querySelectorAll(".k-tag.right, .k-tag.almost, .k-tag.wrong")].map(f => ({ k: f.className, icon: vis(f.querySelector(".k-i")), word: f.textContent.trim().length > 0 }));
      const ch = [...document.querySelectorAll(".k-choice.is-right, .k-choice.is-wrong")].map(f => ({ k: f.className, icon: vis(f.querySelector(".k-key .k-i")), word: f.querySelector(".k-note").textContent.trim().length > 0 }));
      const nav = [...document.querySelectorAll(".k-klip .is-done .k-i[data-i=check]")].every(e => vis(e));
      return { fb, tg, ch, nav, over: document.documentElement.scrollWidth > innerWidth }; })()`);
    check(`K-6 ${tag}: right, almost and wrong each show an icon and a word (feedback blocks, tags, choices)`, r.fb.length === 3 && r.tg.length >= 3 && r.ch.length === 2 && [...r.fb, ...r.tg, ...r.ch].every(x => x.icon && x.word) && r.nav, r);
    check(`K-6 ${tag}: no sideways scroll, no console errors`, !r.over && consoleErrors.length === e0, consoleErrors.slice(e0, e0 + 3));
    const a = await ev(`window.__k.audit()`); check(`K-6 ${tag}: fixture text contrast (${a.n} nodes)`, a.bad.length === 0, a.bad.slice(0, 6));
    const smallFx = await ev(CONTROLS); check(`K-6 ${tag}: every fixture control (.btn, .k- links, buttons and fields) is at least 44 x 44`, smallFx.length === 0, smallFx.slice(0, 6));
    if (dark === false) {
      await key("Tab");
      const rad = await ev(`(() => { const out = {}; for (const [n, s] of [["btn", ".btn"], ["play", ".k-play"], ["choice", ".k-choice:not([disabled])"], ["door", ".k-door"]]) { const e = document.querySelector(s); const before = getComputedStyle(e).borderRadius; e.focus(); out[n] = [before, getComputedStyle(e).borderRadius, e.matches(":focus-visible")]; e.blur(); } return out; })()`);
      check(`K-6 ${tag}: .btn, .k-play, .k-choice and .k-door keep their corner radius when focused`, Object.values(rad).every(([a, b, fv]) => a === b && fv), rad);
    }
    const kids = await ev(`document.querySelectorAll(".k-fb, .k-choice, .k-ticket, .k-door, .k-klip, .k-play, .k-ringpic").length`);
    check(`K-6 ${tag}: the fixture renders its parts`, kids >= 25, kids);
    await shot(`parts-${width}-${dark ? "dark" : "light"}`);
  }
  await load("", { width: 375, rawUrl: "file://" + fxPath, theme: false });
  const m1 = await ev(`getComputedStyle(document.querySelector("#punched")).animationName`);
  await view(375, false, { reduce: true }); await send("Page.reload"); await sleep(500);
  const m2 = await ev(`getComputedStyle(document.querySelector("#punched")).animationName + "|" + getComputedStyle(document.querySelector("#punched"), "::after").animationName + "|" + getComputedStyle(document.querySelector("#punched"), "::after").display`);
  check("K-6 the punch animates, and with reduced motion .k-klip li.is-punched has animation-name none (and no falling dot)", m1 === "k-punch" && m2.startsWith("none|none|none"), [m1, m2]);
  await view(375, false);
}

// ── K-7 klipDay ─────────────────────────────────────────────────────────────────────────
{
  await load("index.html", { width: 375 });
  const R = expr => ev(expr);
  const KEY = "pd3.klip.v1";
  await R(`localStorage.removeItem("${KEY}"); 1`);
  const a = await R(`(() => { const d = new Date(2026, 11, 21, 23, 59); klipDay(d); const r = klipDay(new Date(2026, 11, 21, 0, 1)); return [r, JSON.parse(localStorage.getItem("${KEY}"))]; })()`);
  check("K-7 klipDay twice on one day stores one day, as a local date (23:59 and 00:01 are the same day)", JSON.stringify(a[0]) === '["2026-12-21"]' && JSON.stringify(a[1]) === '{"v":1,"days":["2026-12-21"]}', a);
  const b = await R(`(() => { localStorage.removeItem("${KEY}"); klipDay(new Date(2026, 11, 22, 12)); return klipDay(new Date(2026, 11, 20, 12)); })()`);
  check("K-7 two different days give two days, sorted ascending", JSON.stringify(b) === '["2026-12-20","2026-12-22"]', b);
  for (const [name, raw, want] of [["broken JSON", "{", []], ["null", "null", []], ["an array", "[]", []], ["days not an array", '{"v":1,"days":"x"}', []],
    ["a mixed array", '{"v":1,"days":["2026-01-02","bad",5,null,"2026-01-01","2026-01-02","2026-1-3","2026-13-45","2026-02-31"]}', ["2026-01-01", "2026-01-02"]]]) {
    const r = await R(`(() => { localStorage.setItem("${KEY}", ${JSON.stringify(raw)}); return klipDays(); })()`);
    check(`K-7 klipDays with ${name}: ${JSON.stringify(want)}`, JSON.stringify(r) === JSON.stringify(want), r);
  }
  for (const raw of ['{"v":2,"days":{"2026-01-01":3}}', '{"v":3,"days":"x"}', '{"v":2}', '{"v":2.5,"days":["2026-13-45","2026-01-01"]}']) {
    const r = await R(`(() => { localStorage.setItem("${KEY}", ${JSON.stringify(raw)}); const out = klipDay(new Date(2026, 5, 1)); return [out, localStorage.getItem("${KEY}") === ${JSON.stringify(raw)}]; })()`);
    check(`K-7 a newer shape ${raw} is never rewritten by klipDay`, r[1] === true, r);
  }
  const w = await R(`(() => { localStorage.setItem("${KEY}", "{"); const r = klipDay(new Date(2026, 5, 1)); return [r, localStorage.getItem("${KEY}")]; })()`);
  check("K-7 klipDay replaces an unreadable value with today's day", JSON.stringify(w[0]) === '["2026-06-01"]' && w[1] === '{"v":1,"days":["2026-06-01"]}', w);
  const v2 = await R(`(() => { const raw = '{"v":2,"days":["2026-01-01"],"x":1}'; localStorage.setItem("${KEY}", raw); const r = klipDay(new Date(2026, 5, 1)); return [r, localStorage.getItem("${KEY}") === raw]; })()`);
  check("K-7 a v:2 value is read but never rewritten", JSON.stringify(v2[0]) === '["2026-01-01"]' && v2[1] === true, v2);
  const bad = await R(`(() => { localStorage.removeItem("${KEY}"); const r = klipDay(new Date("x")); return [r, localStorage.getItem("${KEY}")]; })()`);
  check("K-7 klipDay(new Date(\"x\")) writes nothing and returns []", JSON.stringify(bad[0]) === "[]" && bad[1] === null, bad);
  const cap = await R(`(() => { const days = []; for (let i = 0; i < 20005; i++) { const d = new Date(2020, 0, 1 + i); days.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")); }
    localStorage.setItem("${KEY}", JSON.stringify({ v: 1, days })); const r = klipDay(new Date(2100, 0, 1)); return [r.length, r[0], r[r.length - 1]]; })()`);
  check("K-7 at most 20000 days are kept (the oldest drop)", cap[0] === 20000 && cap[2] === "2100-01-01" && cap[1] > "2020-01-06", cap);
  check("K-7 PD3.klipDay and PD3.klipDays are exposed", await R(`typeof PD3.klipDay === "function" && typeof PD3.klipDays === "function"`) === true);
  const blocked = await R(`(() => { const out = {}; const keep = Object.getOwnPropertyDescriptor(window, "localStorage");
    try { Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("blocked"); } }); out.a = [klipDay(new Date(2026, 1, 1)), klipDays()]; } catch (e) { out.err = String(e); }
    Object.defineProperty(window, "localStorage", keep); return out; })()`);
  check("K-7 a blocked localStorage gives [] and nothing throws", JSON.stringify(blocked) === '{"a":[[],[]]}', blocked);
  const thrower = await R(`(() => { const out = {}; const keep = Storage.prototype.setItem; localStorage.removeItem("${KEY}");
    try { Storage.prototype.setItem = function () { throw new Error("quota"); }; out.a = klipDay(new Date(2026, 1, 1)); } catch (e) { out.err = String(e); }
    Storage.prototype.setItem = keep; return out; })()`);
  check("K-7 a setItem that throws gives [] and nothing throws", JSON.stringify(thrower) === '{"a":[]}', thrower);
  for (const f of PAGES) { await load(f, { width: 375 }); await sleep(300); check(`K-7 opening ${f} does not write ${KEY}`, await R(`localStorage.getItem("${KEY}")`) === null); }
}

console.log(failures ? `\n${failures} FAIL` : "\nall ok");
try { chrome.kill(); } catch { /* ignore */ }
process.exit(failures ? 1 : 0);
