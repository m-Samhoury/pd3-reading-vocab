// Flashcards and Studieark (flashcards.html, study-sheet.html), headless Chrome over CDP (Node 22+).
//   node src/scripts/test-flash-study.mjs [site-root] [scratch-dir] [port]
// Covers: grading and spacing as stored, the klip strip, the 10-question test (share bar, feedback block, ✕), klipDay()
// at the end of a round and of a test only, the language switch mid-test, Studieark search, print and word-group links, and layout, contrast,
// target size, reduced motion and console errors at 375 and 1280 px, light and dark. Chrome is muted and killed.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));
const out = process.argv[3] || path.join(tmpdir(), "flash-study-test");
const port = process.argv[4] || "9368";
mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)) { console.log(`port ${port} in use. Nothing was run.`); process.exit(2); }
const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
process.on("exit", () => { try { chrome.kill(); } catch { /* gone */ } });
setTimeout(() => { console.log("SAFETY TIMEOUT"); process.exit(2); }, 420000);
let tabs;
for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = {}; const errors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") errors.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").slice(0, 200));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 200));
  if (pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
};
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || "").slice(0, 200);
  return r.result.result.value;
};
let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 260) : "")); };
await send("Runtime.enable"); await send("Page.enable");

const url = f => "file://" + path.join(root, f);
const size = async (w, dark) => {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: w < 600 ? 812 : 800, deviceScaleFactor: 1, mobile: w < 600 });
  await send("Emulation.setEmulatedMedia", { media: "", features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
};
const load = async (f, store = {}) => {
  await send("Page.navigate", { url: url(f) }); await sleep(300);
  await ev(`localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); 1`);
  await send("Page.navigate", { url: "about:blank" }); await sleep(80); await send("Page.navigate", { url: url(f) }); await sleep(900);
};
const click = sel => ev(`document.querySelector(${JSON.stringify(sel)}).click(); 1`);
const get = k => ev(`JSON.parse(localStorage.getItem(${JSON.stringify(k)}))`);
const days = async () => (await get("pd3.klip.v1"))?.days.length || 0;
const shot = async name => {
  const h = await ev(`Math.ceil(document.documentElement.scrollHeight)`), w = await ev(`window.innerWidth`);
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 3000), scale: 1 } });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
};
// every visible text against the nearest painted background, and every control's size
const AUDIT = `(() => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = s => { c.clearRect(0, 0, 1, 1); c.fillStyle = "#000"; c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, bot) => [0, 1, 2].map(i => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1);
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const b = rgba(getComputedStyle(e).backgroundColor); if (b[3] > 0) { stack.push(b); if (b[3] === 1) break; } }
    return stack.reverse().reduce((a, b) => over(b, a), rgba(getComputedStyle(document.body).backgroundColor)); };
  const lum = ([r, g, b]) => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const low = [], small = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest(".sr-only, .logo, .gap, [disabled], dialog:not([open])")) continue;   // .logo and .gap hide their text on purpose
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own && el.getBoundingClientRect().width > 1) {
      const s = getComputedStyle(el), bg = bgOf(el), fg = over(rgba(s.color), bg), a = lum(fg), b = lum(bg);
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
      if (ratio < (large ? 3 : 4.5)) low.push([el.tagName + "." + el.className, el.textContent.trim().slice(0, 30), ratio.toFixed(2)]);
    }
  }
  for (const el of document.querySelectorAll("main button, main summary, .tools button, .tools select, .tools input[type=search], .toc a")) {
    if (!el.checkVisibility() || el.closest(".sr-only") || (el.closest(".entry") && el.tagName !== "SUMMARY")) continue;
    const r = el.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) small.push([el.className || el.id, Math.round(r.width), Math.round(r.height)]);
  }
  return { wide: document.documentElement.scrollWidth - window.innerWidth, low: low.slice(0, 6), small: small.slice(0, 6) };
})()`;
const audit = async name => {
  const a = await ev(AUDIT);
  check(`${name}: no sideways scroll`, a.wide <= 0, a.wide);
  check(`${name}: text contrast`, a.low?.length === 0, a.low);
  check(`${name}: targets 44 px`, a.small?.length === 0, a.small);
  await shot(name.replace(/[^\w-]+/g, "-"));
};

// ── flashcards: a small round, one word group ──
await size(375, false);
await load("flashcards.html");
const gid = await ev(`PD3.groups.map(g => [g.id, PD3.words.filter(w => w.groups.includes(g.id)).length]).filter(x => x[1] >= 3 && x[1] <= 8)[0]?.[0] || PD3.groups.slice().sort((a, b) => a.words.length - b.words.length).find(g => g.words.length >= 3).id`);
const ONE = { "pd3.flash.v1": { cards: {}, settings: { groups: [gid] } } };
await load("flashcards.html", ONE);
const strip = () => ev(`[...document.querySelectorAll("#strip li")].map(li => li.className.trim() + "|" + li.textContent)`);
const total = await ev(`PD3_DEBUG.buildSession(), +document.querySelector("#cnt").textContent.match(/(\\d+)\\D*$/)[1]`);
await click("#next"); await click("#next");
check("stepping without grading leaves no klip day", (await days()) === 0);
await load("flashcards.html", ONE);
check("first slot is the current card", (await strip())[0].startsWith("is-now"), (await strip()).slice(0, 3));
await click("#card"); await click("#grade [data-g='5']");
let cards = (await get("pd3.flash.v1")).cards, c = Object.values(cards)[0];
check("Kan den stores the same fields as before", c.ef === 2.6 && c.interval === 1 && c.reps === 1 && c.last === 5 && c.seen === 1 && c.lapses === 0, c);
check("a right card punches its slot", (await strip())[0].startsWith("is-done is-punched"), (await strip()).slice(0, 2));
await click("#card"); await click("#grade [data-g='1']");
check("Kan ikke does not punch", !(await strip())[1].includes("is-punched"), (await strip()).slice(0, 3));
check("Kan ikke shows the repeat sign", (await strip())[1].startsWith("is-again"), (await strip()).slice(0, 3));
check("Kan ikke brings the card back", await ev(`+document.querySelector("#cnt").textContent.match(/(\\d+)\\D*$/)[1]`) === total + 1);
check("no klip day in the middle of a round", (await days()) === 0);
await audit("flash-375-light-front");
await click("#card"); await audit("flash-375-light-back"); await click("#card");
for (let i = 0; i < 60; i++) { if (!(await ev(`!!document.querySelector("#card .done")`))) { await click("#card"); await click("#grade [data-g='5']"); } }
check("the round's end gives one klip day", (await ev(`!!document.querySelector("#card .done")`)) && (await days()) === 1);
const toEnd = async () => { for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector("#card .done")`)) return true; await click("#next"); } return false; };
await load("flashcards.html", ONE);
await click("#card"); await click("#grade [data-g='5']");
check("one graded card, then Næste to the end: one klip day", (await toEnd()) && (await days()) === 1);
await load("flashcards.html", ONE);
check("Næste to the end with nothing graded: no klip day", (await toEnd()) && (await days()) === 0);

// long round: the strip is a window with "+n" and fits
await load("flashcards.html");
const s0 = await strip();
check("a long round ends the strip with +n", /\|\+\d+$/.test(s0.at(-1)), s0.length);
check("the strip fits", await ev(`(() => { const b = document.querySelector("#strip"); return b.scrollWidth <= b.clientWidth; })()`));
await click("#card"); await click("#grade [data-g='5']");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
check("reduced motion stops the punch", await ev(`getComputedStyle(document.querySelector("#strip .is-punched")).animationName`) === "none");

// ── the test ──
await size(375, false);
await load("flashcards.html#test");
await click("#newTest");
check("test strip has a slot per question", await ev(`document.querySelectorAll("#qstrip li").length`) === 10);
const answer = right => ev(`(() => { const q = PD3_DEBUG.quiz.qs[PD3_DEBUG.quiz.i], k = q.options.findIndex(o => o.correct === ${right}); document.querySelectorAll("#qcard .k-choice")[k].click(); return 1; })()`);
await audit("test-375-light-question");
await answer(false);
const fb = await ev(`({ cls: document.querySelector("#qcard .k-fb").className, icon: !!document.querySelector("#qcard .k-fb-ico [data-i=x]"), h: document.querySelector("#qcard .k-fb h3").textContent, why: document.querySelector("#qcard .k-fb-body").textContent.length, notes: [...document.querySelectorAll("#qcard .k-choice.is-wrong .k-note, #qcard .k-choice.is-right .k-note")].map(n => n.textContent), icons: document.querySelectorAll("#qcard .k-key .k-i").length })`);
check("a wrong answer: x icon, a word, why", fb.cls === "k-fb wrong" && fb.icon && /rigtige svar/.test(fb.h) && fb.why > 40, fb);
check("both marked choices have icon and word", fb.icons === 2 && fb.notes.length === 2, fb.notes);
check("a wrong answer does not punch", !(await ev(`!!document.querySelector("#qstrip .is-punched")`)));
check("the question number is there for screen readers on a phone", await ev(`(() => { const e = document.querySelector("#qcnt"); return getComputedStyle(e).display !== "none" && /1/.test(e.textContent); })()`));
check("wrong answer shows the repeat sign", await ev(`document.querySelector("#qstrip li").classList.contains("is-again")`));
await audit("test-375-light-wrong");
await click("#langBtn, .langbtn");
check("language switch keeps the answered question", await ev(`document.querySelector("#qcard .k-choice.is-right .k-note").textContent === "Correct answer" && !!document.querySelector("#qcard .k-fb.wrong")`));
await click(".langbtn");
await ev(`window.confirm = () => false; 1`); await click("#qclose");
check("✕ asks first and stays on no", await ev(`!document.querySelector("#quiz").hidden`));
await ev(`window.confirm = () => true; 1`); await click("#qclose");
check("✕ leaves the test, no klip day, no history", (await ev(`document.querySelector("#quiz").hidden && !document.querySelector("#setup").hidden`)) && (await days()) === 0 && !(await get("pd3.test.v1"))?.history.length);
await click("#newTest");
await click(".langbtn"); await answer(true);
check("language switched before answering: the next button is English", /Next question/.test(await ev(`document.querySelector("#qcard .k-fb .btn").textContent`)));
await click(".langbtn"); await ev(`window.confirm = () => true; 1`); await click("#qclose"); await click("#newTest");
for (let i = 0; i < 10; i++) { await answer(i !== 3); if (i === 0) await audit("test-375-light-right"); await click("#qcard .k-fb .btn"); }
check("finishing the test gives one klip day", (await days()) === 1 && (await get("pd3.test.v1")).history[0].score === 9);
await audit("test-375-light-result");
await click("#result .btn.quiet"); await click("#histBox summary");
await audit("test-375-light-history");
check("all history columns fit at 375 px", await ev(`(() => { const w = document.querySelector("#hist .k-tbl-wrap"); return w.scrollWidth <= w.clientWidth; })()`));

for (const [w, dark] of [[375, true], [1280, false], [1280, true]]) {
  const n = `${w}-${dark ? "dark" : "light"}`;
  await size(w, dark);
  await load("flashcards.html"); await audit(`flash-${n}-front`); await click("#card"); await audit(`flash-${n}-back`);
  await load("flashcards.html#test"); await click("#newTest"); await answer(false); await audit(`test-${n}-wrong`);
}

// ── PD3-33: a language switch in the middle of a test reaches every question and the review ──
const EVERY = await ev(`PD3.groups.map(g => g.id)`);   // with connectors alone there is no "Dansk → engelsk" question
for (const from of ["da", "en"]) {
  await size(375, false); await load("flashcards.html#test", { "pd3.lang": from, "pd3.flash.v1": { cards: {}, settings: { groups: EVERY } } });
  await click("#newTest");
  // one question of every kind behind the first one: the five types and the real Læseforståelse 3 item
  const kinds = await ev(`(() => { const want = {}; for (let i = 0; i < 600 && Object.keys(want).length < 6; i++) { PD3_DEBUG.startTest(); for (const q of PD3_DEBUG.quiz.qs) want[q.type + (q.real ? "r" : "")] ||= q; }
    PD3_DEBUG.startTest(); const qs = PD3_DEBUG.quiz.qs; qs.splice(1, qs.length - 1, ...Object.keys(want).sort().map(k => want[k])); return Object.keys(want).sort().join(); })()`);
  check(`PD3-33 test from ${from}: a question of every kind`, kinds === "1,2,2r,3,4,5", kinds);
  const WANT = `(q => { const g = PD3.groups.find(g => g.id === q.word.primary_group); return {
    prompt: q.type === 1 ? t("q.def") : q.real ? t("q.l3", q.real.exam, q.real.n) : q.type === 2 ? t("q.gap") : q.type === 3 ? t("q.rel") : q.type === 4 ? t("q.en") : t("q.sense", PD3.displayLemma(q.word)),
    type: t("type." + q.type), rel: q.type === 3 ? (LANG === "en" ? g.name_en + " – " + g.name_da : g.name_da + " – " + g.name_en) : null }; })`;
  const opts = () => ev(`JSON.stringify(PD3_DEBUG.quiz.qs.map(q => [q.word.id, q.options.map(o => [o.label, o.correct])]))`);
  const before = await opts();
  await answer(true); await click("#qcard .k-fb .btn");
  await click(".langbtn");
  const bad = [];
  for (let i = 1; i < 7; i++) {
    const r = await ev(`(() => { const q = PD3_DEBUG.quiz.qs[PD3_DEBUG.quiz.i], w = ${WANT}(q); return { w, got: { prompt: document.querySelector("#qcard .prompt").textContent, type: document.querySelector("#qcard .meta").textContent, rel: w.rel === null ? null : document.querySelector("#qcard .stem").textContent } }; })()`);
    if (!r.got || r.got.prompt !== r.w.prompt || r.got.type !== r.w.type || r.got.rel !== r.w.rel) bad.push([i, r]);
    await answer(false); await click("#qcard .k-fb .btn");
  }
  check(`PD3-33 test ${from} switched at question 2: prompt, type and relation lines in the new language`, !bad.length, bad.slice(0, 2));
  const review = await ev(`PD3_DEBUG.quiz.qs.slice(1).map((q, i) => { const w = ${WANT}(q), li = document.querySelectorAll("#result ol.review > li")[i]; return [li?.children[0].textContent === w.prompt, w.rel === null || li?.children[1].textContent === w.rel]; })`);
  check(`PD3-33 test ${from}: the review is in the new language`, Array.isArray(review) && review.length === 6 && review.every(x => x[0] && x[1]), review);
  const h = (await get("pd3.test.v1")).history[0];
  check(`PD3-33 test ${from}: questions, options, order and the saved score are those from before the switch`, (await opts()) === before && h.score === 1 && h.total === 7 && h.mistakes.join() === JSON.parse(before).slice(1).map(x => x[0]).join(), h);
}

// ── study sheet ──
for (const [w, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
  await size(w, dark); await load("study-sheet.html"); await audit(`study-${w}-${dark ? "dark" : "light"}`);
}
await size(375, false); await load("study-sheet.html");
const shown = () => ev(`[...document.querySelectorAll("section.group:not([hidden]) .count")].reduce((a, e) => a + parseInt(e.textContent), 0)`);
const all = await shown();
await ev(`const q = document.querySelector("#q"); q.value = "fordi"; q.dispatchEvent(new Event("input")); 1`); await sleep(300);
const some = await shown();
check("search filters the words", some > 0 && some < all, [all, some]);
await ev(`const q = document.querySelector("#q"); q.value = ""; q.dispatchEvent(new Event("input")); 1`); await sleep(300);
await click(".pick [data-tier='1']");
check("tier filter", (await shown()) < all);
await click("#toggleFilters"); await audit("study-375-light-filters");
await size(1280, true); await load("study-sheet.html");
await send("Emulation.setEmulatedMedia", { media: "print", features: [{ name: "prefers-color-scheme", value: "dark" }] });
await ev(`window.dispatchEvent(new Event("beforeprint")); 1`);
const painted = await ev(`(() => { const bad = []; for (const el of document.querySelectorAll("body, body *")) { if (!el.checkVisibility()) continue; const s = getComputedStyle(el);
  if (!["rgba(0, 0, 0, 0)", "rgb(255, 255, 255)"].includes(s.backgroundColor) || s.color !== "rgb(0, 0, 0)") bad.push([el.tagName + "." + el.className, s.backgroundColor, s.color]); } return bad.slice(0, 5); })()`);
check("print: no coloured background, black text (from dark)", painted.length === 0, painted);
const edges = await ev(`(() => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data; };
  return [...document.querySelectorAll("body *")].filter(e => e.checkVisibility()).flatMap(e => { const s = getComputedStyle(e);
    return ["Top", "Right", "Bottom", "Left"].filter(d => parseFloat(s["border" + d + "Width"]) > 0 && s["border" + d + "Style"] !== "none")
      .map(d => [e.tagName + "." + e.className, s["border" + d + "Color"]]); })
    .filter(([, v]) => { const [r, g, b, a] = rgba(v); return a > 40 && Math.max(r, g, b) - Math.min(r, g, b) > 40; }).slice(0, 4); })()`);
check("print: no area-coloured borders", edges.length === 0, edges);
await shot("study-print");

// ── PD3-33: a jump lands below the toolbar, whatever its height ──
const landing = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), bar: Math.round(document.querySelector(".tools").getBoundingClientRect().bottom), h: innerHeight }; })()`);
for (const w of [375, 1280]) for (const open of [false, true]) {
  await send("Emulation.setEmulatedMedia", { media: "", features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await size(w, false); await load("study-sheet.html"); await sleep(1500);   // every group filled
  const ids = await ev(`[...document.querySelectorAll("#jump option")].slice(1).map(o => o.value)`);
  const setFilters = () => ev(`(() => { const b = document.querySelector("#toggleFilters"); if (document.querySelector("#filters").hidden === ${open}) b.click(); return 1; })()`);
  for (const [name, h] of [["first", ids[0]], ["middle", ids[ids.length >> 1]], ["last", ids.at(-1)]]) {
    await ev(`history.replaceState(null, "", location.pathname); scrollTo(0, 0); 1`); await setFilters(); await sleep(100);
    if (w < 960) await ev(`(() => { const j = document.querySelector("#jump"); j.value = "${h}"; j.dispatchEvent(new Event("change")); return 1; })()`);
    else await click(`#toc a[href="#${h}"]`);
    await sleep(400);
    const p = await landing(`#${h} .ghead h3`);
    check(`PD3-33 studieark ${w} filters ${open ? "open" : "closed"}: a jump to the ${name} group shows its heading below the toolbar`, p.top >= p.bar && p.bottom <= p.h, p);
  }
  if (open) {
    await ev(`history.replaceState(null, "", location.pathname); scrollTo(0, 0); 1`); await setFilters(); await sleep(100);
    const word = await ev(`(() => { const a = document.querySelector(".xref a"); a.click(); return a.getAttribute("href").slice(1); })()`);
    await sleep(400);
    const p = await landing(`#${word}`);
    check(`PD3-33 studieark ${w} filters open: a link to a word is not covered`, p.top >= p.bar && p.top < p.h, p);
  }
}

// ── PD3-34: a word-group link from I dag, the address itself and a reload all land on the group ──
const landed = async (name, h) => {
  await sleep(2500);   // every group filled
  const p = await landing(`#${h} .ghead h3`), wide = await ev(`document.documentElement.scrollWidth - innerWidth`);
  check(`PD3-34 ${name}: the group heading is just below the toolbar`, p.top >= p.bar && p.top <= p.bar + 60 && wide <= 0, { ...p, wide });
};
for (const w of [375, 1280]) {
  await size(w, false); await load("index.html");
  const hrefs = await ev(`[...document.querySelectorAll("#groups a")].map(a => a.getAttribute("href"))`);
  for (const [name, href] of [["first", hrefs[0]], ["middle", hrefs[hrefs.length >> 1]], ["last", hrefs.at(-1)]]) {
    const [file, h] = href.split("#");
    await load("index.html"); await click(`#groups a[href="${href}"]`);
    await landed(`${w} ${name} group from I dag`, h);
    await send("Page.reload"); await sleep(300);
    await landed(`${w} ${name} group after a reload`, h);
    await send("Page.navigate", { url: "about:blank" }); await sleep(100); await send("Page.navigate", { url: url(file) + "#" + h }); await sleep(300);
    await landed(`${w} ${name} group opened by its address`, h);
  }
}

check("no console errors", errors.length === 0, errors.slice(0, 4));
console.log(failures ? `${failures} FAIL` : "all checks passed");
process.exit(failures ? 1 : 0);
