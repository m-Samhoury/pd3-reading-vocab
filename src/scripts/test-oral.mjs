// Whole-page test for mundtlig.html (headless Chrome over CDP, Node 22+), modelled on
// .claude/skills/pd3-coach/app/test-page.mjs.
//   node src/scripts/test-oral.mjs [path-to-mundtlig.html] [scratch-dir] [port]
// The recordings, Lyt først (PD3-1), Emneord and Billeder blocks need the fixture build (README, "Mundtlig": build_oral.py with the --audio-map,
// --vocab, --vocab-images and --qwords samples from src/fixtures); on the real build those blocks fail by design. Every older block runs with the
// Lyt først switch off (setViewport seeds "0"), the Lyt først block passes "1" or null. On the real build that block prints one "skip" line.
// The rescue block (PD3-2, card "Hvis du ikke forstår spørgsmålet": five phrases with speakers, the highlight after 3 Lyt først plays, one stored open/closed
// choice) runs on BOTH builds: it needs only question 2018s-A-1A and stubs the browser voice where it matters.
// The Lyt block (PD3-6, tab "Lyt" = #lyt: question → pause → recorded answer, on the one <audio>, Media Session) also runs on BOTH builds: it computes the list it
// expects from ORAL.audio, seeks every clip to its last 50 ms, and stubs navigator.mediaSession.setActionHandler to read the lock-screen handlers. Only its check Y3
// (the exact fixture list) needs the fixture build and prints one "skip" line on the real one.
// The Præsentation link block (PD3-10: the "Delprøve 1: præsentation" link on the Lær start screen) also runs on BOTH builds: it uses only the start screen.
// Topbar at 375, 768, 1024 and 1280 px; the page (v3, "Trin for trin") at 375 and 1280 px in light and dark, the Emneord tab (PLAN-3) at 375 and 1280, a layout pass at 768 and 1024, and an English-UI pass. Prints one "ok"/"FAIL" line per check, the
// console errors, and writes screenshots of the main views into the scratch dir. Exit code 1 on any failure.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const page = "file://" + path.resolve(process.argv[2] || path.resolve(here, "../../mundtlig.html"));
const out = process.argv[3] || path.join(tmpdir(), "mundtlig-test");
const port = process.argv[4] || "9364";
mkdirSync(out, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => { console.log("SAFETY TIMEOUT"); process.exit(2); }, 2400000);

const profile = path.join(out, "profile"); rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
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
  console.log((ok ? "ok   " : "FAIL ") + name + (detail !== undefined ? ": " + JSON.stringify(detail).slice(0, 240) : ""));
};
const clickText = async (text, sel = "button") => ev(`(async () => {
  let b = null;
  for (let i = 0; i < 30 && !b; i++) {
    b = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim() === ${JSON.stringify(text)}) || null;
    if (!b) await new Promise(r => setTimeout(r, 100));
  }
  if (!b) return false; b.click(); await new Promise(r => setTimeout(r, 150)); return true; })()`);
const shot = async name => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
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
const SAMPLE = {
  clean: "En årsag er, at mange har brug for penge, fordi huslejen er høj. Fx kender jeg en studerende. Så derfor tror jeg, at økonomi er vigtigst.",
  wo1: "Jeg tror, er det fordi de vil spare penge.",
  wo2: "De kan at hjælpe os med det.",
  spell: "Det er vigtigt med velvlre på arbejdet.",
};

// lf = the Lyt først switch (pd3-oral:lytforst:v1): "0" = off (default here, so every older check still proves "off = today"), "1" = on, null = key removed (the page default, on)
async function setViewport(width, dark, lang = "da", height = width < 600 ? 812 : 900, lf = "0") {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: Math.min(width, height) < 600 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  await ev(`try { localStorage.setItem("pd3.theme", ${JSON.stringify(dark ? "dark" : "light")}); localStorage.setItem("pd3.lang", ${JSON.stringify(lang)}); `
    + (lf === null ? `localStorage.removeItem("pd3-oral:lytforst:v1");` : `localStorage.setItem("pd3-oral:lytforst:v1", ${JSON.stringify(lf)});`) + ` } catch (e) {}`);
}
async function open(hash) {
  await send("Page.navigate", { url: "about:blank" });
  await sleep(60);
  await send("Page.navigate", { url: page + hash });
  await waitFor(`document.querySelector("#app") && document.querySelector("#app").children.length > 0`, 6000);
  await sleep(250);
}

const sittings = ["2018s", "2018v", "2019s", "2019v", "2020s", "2020v", "2021s", "2021v", "2022s", "2022v", "2023s", "2023v", "2024s"];

// ── topbar (B2): the language button stays on the nav row and does not move when the language changes ──
const siteRoot = path.dirname(path.resolve(process.argv[2] || path.resolve(here, "../../mundtlig.html")));
const topbarMetrics = `(() => { const b = document.querySelector(".langbtn").getBoundingClientRect();
  const n = document.querySelector(".nav").getBoundingClientRect(), br = document.querySelector(".brand").getBoundingClientRect();
  const desktop = window.innerWidth >= 641;
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), label: document.querySelector(".langbtn").textContent.trim(),
    rowOK: desktop ? Math.abs(b.y + b.height / 2 - (n.y + n.height / 2)) < 8 : Math.abs(b.y + b.height / 2 - (br.y + br.height / 2)) < 8,
    overflow: document.documentElement.scrollWidth > window.innerWidth }; })()`;
const NAV5 = `(async () => { await document.fonts.ready; const n = document.querySelector(".nav"), as = [...n.querySelectorAll("a")], r = n.getBoundingClientRect();
  return { t: as.map(a => a.textContent.trim()).join("|"), h: as.map(a => a.getAttribute("href")).join("|"), cur: as.map(a => a.getAttribute("aria-current") || "").join("|"),
    oneRow: new Set(as.map(a => Math.round(a.getBoundingClientRect().top))).size === 1,
    fits: innerWidth <= 640   // phone: the bar is fixed to the bottom, every link inside the viewport and at least 44 px high (PD3-26)
      ? getComputedStyle(n).position === "fixed" && Math.abs(r.bottom - innerHeight) <= 1 && as.every(a => { const q = a.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.height >= 44; })
      : n.scrollWidth <= n.clientWidth && Math.max(...as.map(a => a.getBoundingClientRect().right)) <= r.right - 28 }; })()`;
for (const file of ["index.html", "mundtlig.html"]) {
  for (const width of [375, 768, 1024, 1280]) {
    await setViewport(width, false);
    await send("Page.navigate", { url: "about:blank" }); await sleep(60);
    await send("Page.navigate", { url: "file://" + path.join(siteRoot, file) });
    await waitFor(`!!document.querySelector(".langbtn")`, 6000); await sleep(200);
    const before = await ev(topbarMetrics);
    const nav5 = await ev(NAV5);
    await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(300);
    const after = await ev(topbarMetrics);
    const nav5en = await ev(NAV5);
    check(`topbar · ${file} ${width}px: lang button on the nav row`, before.rowOK && after.rowOK, [before, after]);
    check(`topbar · ${file} ${width}px: lang button does not move or change size when switching`,
      before.x === after.x && before.y === after.y && before.w === after.w, [before, after]);
    check(`topbar · ${file} ${width}px: no horizontal scroll`, !before.overflow && !after.overflow);
    check(`topbar · ${file} ${width}px: five links I dag · Mundtlig · Skriv · Læs · Ord, the page marked`,
      nav5.t === "I dag|Mundtlig|Skriv|Læs|Ord" && nav5.h === "index.html|mundtlig.html|index.html#door-skriv|index.html#door-laes|ord-fraser.html"
      && nav5.cur === (file === "index.html" ? "page||||" : "|page|||"), nav5);
    check(`topbar · ${file} ${width}px: in English Today · Oral · Write · Read · Words`, nav5en.t === "Today|Oral|Write|Read|Words", nav5en);
    if (width === 375) check(`topbar · ${file} 375px: the five links fit in one row, no sideways scroll`, nav5.oneRow && nav5.fits && nav5en.oneRow && nav5en.fits, [nav5, nav5en]);
  }
}

// ── v3 (Trin for trin) ─────────────────────────────────────────────────────────────
const KEYS36 = sittings.flatMap(s => ["A", "B", "C"].map(L => `${s}-${L}`));
const DEMO = "Jeg tror, er det fordi de vil spare penge. En årsag er, at de har ikke råd til det. Det er vigtigt med velvlre for børn.";
const noHScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);
const typeAnswer = text => ev(`(() => { const ta = document.querySelector("#ta"); ta.value = ${JSON.stringify(text)}; ta.dispatchEvent(new Event("input")); return 1; })()`);
const goBtn = () => ev(`(async () => { const b = document.querySelector(".actionbar button.go"); if (!b) return null;
  const l = b.textContent.trim(); b.click(); await new Promise(r => setTimeout(r, 250)); return l; })()`);
const hashNow = () => ev(`location.hash`);
const setProg = obj => ev(`(() => { localStorage.setItem("pd3.oral.v1", ${JSON.stringify(JSON.stringify(obj))}); return 1; })()`);
const visibleEn = `[...document.querySelectorAll("#app .en")].filter(e => getComputedStyle(e).display !== "none").length`;
const stepClasses = `[...document.querySelectorAll("ol.steps > li.step")].map(li => li.className.replace("step ", "")).join(",")`;
const FB_STATE = `({
  secs: [...document.querySelectorAll("ol.fbsteps > li")].map(li => li.dataset.sec).join(","),
  woOld: [...document.querySelectorAll(".wo-fix .old")].map(x => x.textContent),
  woNew: [...document.querySelectorAll(".wo-fix .new")].map(x => x.textContent),
  woWhy: [...document.querySelectorAll(".wo-fix .why .da")].map(x => x.textContent),
  woNone: /Ingen sikre ordstillingsfejl/.test((document.querySelector('[data-sec="wo"]') || {}).textContent || ""),
  spOld: [...document.querySelectorAll(".sp-fix .old")].map(x => x.textContent),
  spNew: [...document.querySelectorAll(".sp-fix .new")].map(x => x.textContent),
  spHead: ((document.querySelector('[data-sec="sp"] h3') || {}).textContent) || "",
  stOk: document.querySelectorAll(".fsteps li.ok").length, stNo: document.querySelectorAll(".fsteps li.no").length,
  stFix: [...document.querySelectorAll(".st-fix")].map(x => x.textContent),
  kw: document.querySelectorAll(".fkw li").length, kwUse: [...document.querySelectorAll(".fkw li .use")].every(x => x.textContent.trim().length > 0),
  chips: [...document.querySelectorAll(".verdict li")].map(x => (x.querySelector(".da") || x).textContent),
  model: document.querySelectorAll(".cmp .seg").length, yours: ((document.querySelector(".cmp .yours") || {}).textContent) || "",
  rate: document.querySelectorAll('[data-sec="rate"] .ratebtn').length })`;

// a whole Test: choose a sitting (or "random"), answer 6 questions, rate "Kunne", reach #test/done
async function runTest(sit, answers) {
  await open("#test");
  await ev(`Math.random = () => 0.1; 1`);
  await ev(`(async () => { document.querySelector('.chipbtn[data-sit="${sit}"]').click(); await new Promise(r => setTimeout(r, 120));
    document.querySelector("#tstart").click(); await new Promise(r => setTimeout(r, 250)); return 1; })()`);
  const seen = [];
  for (let k = 0; k < 6; k++) {
    if (!await waitFor(`location.hash === "#test/q" && !!document.querySelector("#ta")`)) { seen.push({ k, stuck: await hashNow() }); break; }
    const info = await ev(`({ count: document.querySelector(".tbar .count .da").textContent, src: document.querySelector(".qhead .src .da").textContent,
      pic: !!document.querySelector(".side figure.pic img"), q: document.querySelector(".tq .qtext").textContent.length })`);
    await typeAnswer(answers[Math.min(k, answers.length - 1)]);
    const check1 = await goBtn();
    await waitFor(`location.hash === "#test/fb" && !!document.querySelector(".verdict")`);
    const fb = await ev(FB_STATE);
    await ev(`document.querySelector('[data-sec="rate"] .ratebtn.r-k').click(); 1`); await sleep(80);
    const next = await goBtn();
    seen.push({ k, ...info, check1, ...fb, next });
  }
  const end = await waitFor(`location.hash === "#test/done" && /Testen er færdig/.test(document.querySelector("#app").textContent)`);
  return { seen, end, rows: await ev(`document.querySelectorAll(".endrow").length`), noScroll: await noHScroll() };
}

async function danishRun(tag, width, dark) {
  const P = `${width}-${dark ? "dark" : "light"}`;
  await open("#laer");
  await ev(`localStorage.removeItem("pd3.oral.v1"); localStorage.removeItem("pd3.oral.en"); localStorage.removeItem("pd3-oral:group:v1"); sessionStorage.clear(); 1`);
  await open("#laer");

  // A. start screen
  const start = await ev(`(() => { const n = document.querySelector("#app > .next"), a = n && n.querySelector("a.go");
    return { href: a && a.getAttribute("href"), btn: a && a.textContent.trim(), lab: n && n.querySelector(".lab .da").textContent,
      first: !!n && n.getBoundingClientRect().top < document.querySelector(".choose").getBoundingClientRect().top,
      line: document.querySelector(".prog .line .da").textContent, legend: document.querySelectorAll(".prog .legend li").length,
      legendEn: [...document.querySelectorAll(".prog .legend li")].every(li => li.querySelector(".en")),
      chips: [...document.querySelectorAll(".years .chipbtn")].map(c => c.dataset.sit), pressed: (document.querySelector('.years .chipbtn[aria-pressed="true"]') || {}).dataset?.sit,
      rows: document.querySelectorAll(".topics .trow").length,
      tabs: [...document.querySelectorAll("#tabs button")].map(b => b.textContent.trim()).join("|") }; })()`);
  check(`${tag} · start: "Dit næste spørgsmål" card first → 2025v-A-1A`, start.href === "#q/2025v-A-1A" && start.btn === "Start spørgsmålet" && start.lab === "Dit næste spørgsmål" && start.first, start);
  check(`${tag} · start: progress line and 3-item legend with English`, /^0 af 126 spørgsmål er sikre/.test(start.line) && start.legend === 3 && start.legendEn, start);
  check(`${tag} · start: 16 sitting chips, newest first, 2025v chosen, its 1 topic row`, start.chips.length === 16 && start.chips[0] === "2025v" && start.chips[15] === "2017v" && start.pressed === "2025v" && start.rows === 1, start);
  check(`${tag} · 2022s sits between 2022v and 2021v (newest first), 9 questions`, await ev(`(() => { const o = [...document.querySelectorAll(".years .chipbtn")].map(b => b.dataset.sit); const i = o.indexOf("2022s"); const c = document.querySelector('.years .chipbtn[data-sit="2022s"]'); return i > 0 && o[i - 1] === "2022v" && o[i + 1] === "2021v" && c && c.textContent.includes("/9"); })()`));
  check(`${tag} · tabs are Lær, Lyt, Emneord, Billeder and Test`, start.tabs === "Lær|Lyt|Emneord|Billeder|Test", start.tabs);
  const theme = await ev(`[document.documentElement.dataset.theme, localStorage.getItem("pd3.theme")]`);
  check(`${tag} · theme applied`, theme[0] === (dark ? "dark" : "light"), theme);
  check(`${tag} · no horizontal scroll (Lær start)`, await noHScroll(), await ev(`[document.documentElement.scrollWidth, window.innerWidth]`));
  if (width < 600) {
    const dots = await ev(`[...document.querySelectorAll(".trow")].map(r => { const t = [...r.querySelectorAll(".sdot")].map(d => Math.round(d.getBoundingClientRect().top));
      return new Set(t).size === 1 && t[0] < r.querySelector("h3").getBoundingClientRect().bottom && r.querySelector(".dots").getBoundingClientRect().right <= r.getBoundingClientRect().right; })`);
    check(`${tag} · phone: topic-row dots on one line, top right`, dots.length >= 1 && dots.every(Boolean), dots);
  }
  await shotFull(`${P}-laer`);

  // B. every sitting chip shows its 3 topics
  const sitBad = await ev(`(async () => { const bad = [];
    for (const s of ${JSON.stringify(sittings)}) { document.querySelector('.years .chipbtn[data-sit="' + s + '"]').click(); await new Promise(r => setTimeout(r, 80));
      const h = [...document.querySelectorAll(".topics .trow")].map(a => a.getAttribute("href")).join(",");
      if (h !== ["A","B","C"].map(L => "#q/" + s + "-" + L + "-1A").join(",")) bad.push([s, h]); } return bad; })()`);
  check(`${tag} · every sitting shows its 3 topics`, Array.isArray(sitBad) && sitBad.length === 0, sitBad);

  // C. all 117 questions: picture, 3 pills, source label, question text, type card
  const qBad = await ev(`(async () => { const bad = [];
    for (const k of ${JSON.stringify(KEYS36)}) for (const slot of ["1A", "1B", "2"]) {
      location.hash = "#q/" + k + "-" + slot; await new Promise(r => setTimeout(r, 90));
      const img = document.querySelector(".side figure.pic img");
      const pic = !!img && (img.complete && img.naturalWidth > 0 ? true : await new Promise(res => { img.onload = () => res(true); img.onerror = () => res(false); setTimeout(() => res(img.naturalWidth > 0), 3000); }));
      const pills = document.querySelectorAll(".qpills a").length, src = ((document.querySelector(".qhead .src .da") || {}).textContent) || "";
      const q = ((document.querySelector("#s1 .qtext") || {}).textContent) || "", order = document.querySelectorAll("#s1 .typecard ol.order li").length;
      const hasAns = !!(window.ORAL.questions.find(x => x.id === k + "-" + slot) || {}).answer;
      if (!pic || pills !== 3 || !/Emne [ABC]:/.test(src) || q.length < 10 || (hasAns && order < 4)) bad.push([k, slot, pic, pills, src.slice(0, 30), order]);
    } return bad; })()`);
  check(`${tag} · 117 questions: picture loads, 3 pills, source label, question, type card`, Array.isArray(qBad) && qBad.length === 0, qBad);
  const soonBad = await ev(`(async () => { const bad = []; for (const q of window.ORAL.questions.filter(x => !x.answer)) {
    location.hash = "#q/" + q.id + "/2"; await new Promise(r => setTimeout(r, 90)); if (!document.querySelector("#s2 .soon")) bad.push(q.id); } return bad; })()`);
  check(`${tag} · a question without a model answer shows "Svar kommer snart"`, Array.isArray(soonBad) && soonBad.length === 0, soonBad);

  await open("#q/2018s-A-1A");
  const pills = await ev(`[...document.querySelectorAll(".qpills a")].map(a => Math.round(a.getBoundingClientRect().height))`);
  check(`${tag} · question pills: each on one line`, pills.length === 3 && pills.every(h => h <= 44), pills);
  const src = await ev(`document.querySelector(".qhead .src").textContent`);
  check(`${tag} · source label Danish + English`, /Maj–juni 2018 · Emne A: .* · 1\. obligatorisk spørgsmål, situation A/.test(src) && /May–June 2018/.test(src), src);
  await shotFull(`${P}-q1`);

  // D. English under the question, every segment, tip, follow-up answer, part chip and step heading (2018s A)
  const enBad = await ev(`(async () => { const bad = [];
    for (const q of window.ORAL.questions.filter(x => x.sitting === "2018s" && x.letter === "A")) {
      location.hash = "#q/" + q.id + "/3"; await new Promise(r => setTimeout(r, 150));
      const e = q.en || {}, a = q.answer;
      const wantQ = (e.question ? 1 : 0) + (q.intro && e.intro ? 1 : 0), gotQ = document.querySelectorAll("#s1 .qtext .en").length;
      if (gotQ !== wantQ) bad.push([q.id, "question", gotQ, wantQ]);
      if (!document.querySelector(".qhead .src .en")) bad.push([q.id, "source label"]);
      if ([...document.querySelectorAll(".step .sh h3")].some(h => !h.querySelector(".en"))) bad.push([q.id, "step heading"]);
      if (a) {
        const seg = document.querySelectorAll("#s2 .seg .line.a .en").length, wantSeg = e.answer ? e.answer.length : 0;
        if (seg !== wantSeg) bad.push([q.id, "segments", seg, wantSeg]);
        const tips = document.querySelectorAll("#s3 .tips li > .en").length, wantTips = e.tips ? e.tips.length : 0;
        if (tips !== wantTips) bad.push([q.id, "tips", tips, wantTips]);
        if (a.followup && e.followup_answer && !document.querySelector("#s3 .fua > .en")) bad.push([q.id, "follow-up answer"]);
        if (![...document.querySelectorAll("#s2 .seg .line .da")].every(s => s.getAttribute("lang") === "da")) bad.push([q.id, "segment lang"]);
        if ([...document.querySelectorAll("#s1 .order li, #s2 .smap button")].some(x => !x.querySelector(".en"))) bad.push([q.id, "part chip"]);
        if (![...document.querySelectorAll("#s3 .kws .kw")].every(k => k.querySelector("b").textContent.trim() && k.querySelector(".use").textContent.trim())) bad.push([q.id, "keyword without its pattern"]);
      }
    } return bad; })()`);
  check(`${tag} · English under question, segments, tips, follow-up, chips, headings; keywords with pattern (2018s A)`, Array.isArray(enBad) && enBad.length === 0, enBad);

  // E. the 4 steps and the action button
  await open("#q/2018s-A-1A");
  const st1 = await ev(`({ cls: ${stepClasses}, hidden: getComputedStyle(document.querySelector("#s3 .sb")).display })`);
  check(`${tag} · step 1: now,later,later,later; later steps hidden`, st1.cls === "now,later,later,later" && st1.hidden === "none", st1);
  const labels = [], hashes = [];
  for (let k = 0; k < 4; k++) { labels.push(await goBtn()); await sleep(150); hashes.push(await hashNow()); }
  check(`${tag} · action button: Vis modelsvar → Se ord og tips → Hvordan gik det? → Næste spørgsmål`,
    labels.join("|") === "Vis modelsvar|Se ord og tips|Hvordan gik det?|Næste spørgsmål"
    && hashes.join(",") === "#q/2018s-A-1A/2,#q/2018s-A-1A/3,#q/2018s-A-1A/4,#q/2018s-A-1B", [labels, hashes]);
  await open("#q/2018s-A-1A/3");
  check(`${tag} · step 3: done,done,now,later`, await ev(stepClasses) === "done,done,now,later");
  await open("#q/2018s-A-2/4");
  const nt = [await goBtn(), await hashNow()];
  check(`${tag} · last question of a topic: "Næste emne" → next topic`, nt[0] === "Næste emne" && nt[1] === "#q/2018s-B-1A", nt);
  await open("#q/2017v-A-2/4");
  const al = [await goBtn(), await hashNow()];
  check(`${tag} · very last topic: "Alle emner" → #laer`, al[0] === "Alle emner" && al[1] === "#laer", al);

  // F. structure map lights its segment
  await open("#q/2018s-A-1A/2");
  const smap = await ev(`(async () => { const segs = [...document.querySelectorAll("#s2 .seg")];
    const cols = new Set(segs.map(s => getComputedStyle(s).backgroundColor)).size, chips = document.querySelectorAll("#s2 ol.smap li").length;
    document.querySelector("#s2 ol.smap li.p-fordi button").click(); await new Promise(r => setTimeout(r, 60));
    const lit = [...document.querySelectorAll("#s2 .seg.hi")].map(s => s.dataset.part), focus = document.querySelector("#s2 .segs").classList.contains("focus");
    document.querySelector("#s2 ol.smap li.p-fordi button").click(); await new Promise(r => setTimeout(r, 60));
    return { segs: segs.length, cols, chips, lit, focus, off: document.querySelectorAll("#s2 .seg.hi").length }; })()`);
  check(`${tag} · structure map: 6 parts, 6 coloured segments, "Fordi" lights only its segment`, smap.segs === 6 && smap.cols >= 4 && smap.chips === 6 && smap.lit.join() === "fordi" && smap.focus && smap.off === 0, smap);

  // G. English switch: hides in place, stays on the same step, remembered
  const sw0 = await ev(visibleEn);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
  const sw1 = await ev(`[${visibleEn}, document.body.classList.contains("hide-en"), document.querySelector("#enToggle").textContent.trim(),
    localStorage.getItem("pd3.oral.en"), location.hash, document.querySelector("#s2").classList.contains("now")]`);
  check(`${tag} · English switch hides every English line in place and is remembered`,
    sw0 > 0 && sw1[0] === 0 && sw1[1] && /Vis engelsk/.test(sw1[2]) && sw1[3] === "0" && sw1[4] === "#q/2018s-A-1A/2" && sw1[5], [sw0, sw1]);
  await open("#q/2018s-A-1A/2");
  check(`${tag} · English stays off after a reload`, await ev(`document.body.classList.contains("hide-en") && document.querySelector("#enToggle").getAttribute("aria-pressed") === "false"`));
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
  check(`${tag} · English switch back on`, await ev(`${visibleEn} > 0 && localStorage.getItem("pd3.oral.en") === "1"`));

  // H. Dansk/English button: UI swaps in place, content stays Danish, typed text kept
  await open("#laer");
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  const ui = await ev(`[[...document.querySelectorAll("#tabs button")].map(b => b.textContent.trim()).join("|"), document.querySelector(".next a.go").textContent.trim(),
    document.querySelector(".next .lab .da").textContent, document.querySelector("#enToggle").textContent.trim()]`);
  check(`${tag} · language button: UI in English, Danish content unchanged`, ui[0] === "Study|Listen|Topic words|Pictures|Test" && ui[1] === "Start the question" && ui[2] === "Dit næste spørgsmål" && /Hide English/.test(ui[3]), ui);
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  await open("#test");
  await ev(`(async () => { document.querySelector('.chipbtn[data-sit="2024s"]').click(); await new Promise(r => setTimeout(r, 80)); document.querySelector("#tstart").click(); return 1; })()`);
  await waitFor(`!!document.querySelector("#ta")`);
  await typeAnswer("Jeg tror, at det er godt.");
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  const kept = await ev(`[document.querySelector("#ta").value, document.querySelector(".actionbar button.go").textContent.trim(), location.hash]`);
  check(`${tag} · language button in a test: typed text kept, button "Check my answer"`, kept[0] === "Jeg tror, at det er godt." && kept[1] === "Check my answer" && kept[2] === "#test/q", kept);
  await ev(`document.querySelector(".langbtn").click(); 1`); await sleep(250);
  check(`${tag} · language button back: "Tjek mit svar"`, await ev(`document.querySelector(".actionbar button.go").textContent.trim()`) === "Tjek mit svar");
  await ev(`try { localStorage.setItem("pd3.lang", "da"); } catch (e) {} 1`);

  // I. rating and progress
  await ev(`localStorage.removeItem("pd3.oral.v1"); 1`);
  await open("#q/2018s-A-1A/4");
  const r1 = await ev(`(async () => { document.querySelector("#s4 .ratebtn.r-k").click(); await new Promise(r => setTimeout(r, 80));
    return [document.querySelector("#s4 .ratebtn.r-k").getAttribute("aria-pressed"), document.querySelector("#s4 .ratemsg").textContent,
      (JSON.parse(localStorage.getItem("pd3.oral.v1") || "{}")["2018s-A-1A"] || { ratings: [] }).ratings.length]; })()`);
  check(`${tag} · self-rating saved (Kunne) with a confirmation`, r1[0] === "true" && /Gemt/.test(r1[1]) && r1[2] === 1, r1);
  check(`${tag} · rating buttons explain themselves (hint + English)`, await ev(`!!document.querySelector("#s4 .rating > .hint") && [...document.querySelectorAll("#s4 .ratebtn")].every(b => b.querySelector(".en") && b.querySelector(".hint"))`));
  await setProg({ "2018s-A-1A": { ratings: [{ d: new Date().toLocaleDateString("sv-SE"), r: "k" }] }, "2018s-A-2": { ratings: [{ d: "2000-01-01", r: "k" }] } });
  await open("#q/2018s-A-2/4");
  const r2 = await ev(`(async () => { document.querySelector("#s4 .ratebtn.r-k").click(); await new Promise(r => setTimeout(r, 80)); return document.querySelector("#s4 .ratemsg").textContent; })()`);
  check(`${tag} · second "Kunne" on another day makes the question secure`, /nu sikkert/.test(r2), r2);
  await open("#q/2018s-A-2");
  check(`${tag} · secure question shows a green dot in its pill`, await ev(`!!document.querySelector('.qpills a[aria-current="true"] .sdot.s-sure')`));
  await open("#laer");
  const prog = await ev(`document.querySelector(".prog .line .da").textContent`);
  check(`${tag} · progress line counts the secure question`, /^1 af 126 spørgsmål er sikre/.test(prog), prog);
  check(`${tag} · progress persists after reload`, await ev(`(JSON.parse(localStorage.getItem("pd3.oral.v1") || "{}"))["2018s-A-2"].ratings.length`) === 2);
  await setProg({ "2025v-A-1A": { ratings: [{ d: "2000-01-01", r: "k" }, { d: "2000-01-02", r: "k" }] } });
  await open("#laer");
  check(`${tag} · next-question card moves on to 2025v-A-1B`, await ev(`document.querySelector(".next a.go").getAttribute("href")`) === "#q/2025v-A-1B");

  // sticky picture (wide) / picture on top (phone)
  await open("#q/2018s-A-1A/4"); await sleep(700);
  const side = await ev(`(() => { const s = document.querySelector(".side"), m = document.querySelector(".main"), r = s.querySelector("img").getBoundingClientRect();
    return { pos: getComputedStyle(s).position, right: s.getBoundingClientRect().left > m.getBoundingClientRect().left, inView: r.top >= 0 && r.top < innerHeight,
      above: s.getBoundingClientRect().top < m.getBoundingClientRect().top }; })()`);
  if (width >= 960) check(`${tag} · picture sticky on the right, visible at step 4`, side.pos === "sticky" && side.right && side.inView, side);
  else check(`${tag} · phone: picture on top of the question`, side.pos === "static" && side.above, side);
  check(`${tag} · no horizontal scroll (question, step 4)`, await noHScroll());
  await shotFull(`${P}-q4`);

  // reduced motion: the step jump is instant (once, at 1280 light)
  if (width === 1280 && !dark) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
    await open("#q/2018s-A-1A");
    await ev(`location.hash = "#q/2018s-A-1A/3"; 1`); await sleep(150);
    const top = await ev(`Math.round(document.querySelector("#s3").getBoundingClientRect().top)`);
    check(`${tag} · reduced motion: step 3 is in view at once`, top >= -2 && top <= 40, top);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  }

  // J. Test: the prototype's demo answer on 2024s-A-1A (for the screenshot), then a sitting test and a random test
  await ev(`localStorage.removeItem("pd3.oral.v1"); 1`);
  await open("#test");
  check(`${tag} · Test setup: random + 16 sittings, Start testen`, await ev(`document.querySelectorAll(".tsetup .chipbtn").length === 17 && document.querySelector(".tsetup .chipbtn").dataset.sit === "random" && document.querySelector("#tstart").textContent.trim() === "Start testen"`));
  check(`${tag} · no horizontal scroll (Test setup)`, await noHScroll());
  await ev(`Math.random = () => 0.1; 1`);
  await ev(`(async () => { document.querySelector('.chipbtn[data-sit="2024s"]').click(); await new Promise(r => setTimeout(r, 80)); document.querySelector("#tstart").click(); return 1; })()`);
  await waitFor(`!!document.querySelector("#ta")`);
  check(`${tag} · test question: count, picture, question, timer`, await ev(`/^Spørgsmål 1 af 6$/.test(document.querySelector(".tbar .count .da").textContent) && !!document.querySelector(".side figure.pic img") && !!document.querySelector(".tq .qtext") && /mål 45–90 s/.test(document.querySelector(".timer").textContent)`));
  check(`${tag} · no horizontal scroll (test question)`, await noHScroll());
  await shotFull(`${P}-test-q`);
  await typeAnswer(DEMO); await goBtn();
  await waitFor(`!!document.querySelector(".verdict")`);
  const demo = await ev(FB_STATE);
  check(`${tag} · feedback order: Ordstilling, Opbygning, Nøgleord, Stavning, Sammenlign, Rating`, demo.secs === "wo,st,kw,sp,cmp,rate", demo.secs);
  check(`${tag} · demo: "at de har ikke" → "at de ikke har"`, demo.woOld.includes("at de har ikke") && demo.woNew.some(x => x.includes("at de ikke har")), demo);
  check(`${tag} · no horizontal scroll (feedback)`, await noHScroll());
  await shotFull(`${P}-test-fb`);

  const T = await runTest("2018s", [SAMPLE.wo1, SAMPLE.wo2, SAMPLE.spell, SAMPLE.clean]);
  const [a, b, c, d] = T.seen;
  check(`${tag} · sitting test: 6 questions with count, picture, source label`, T.seen.length === 6 && T.seen.every((x, i) => x.count === `Spørgsmål ${i + 1} af 6` && x.pic && /Maj–juni 2018 · Emne [ABC]/.test(x.src) && x.check1 === "Tjek mit svar" && x.model > 0 && x.rate === 3), T.seen.map(x => [x.count, x.src, x.check1, x.model, x.rate]));
  check(`${tag} · word order: "tror, er det" → "tror, at det er", with Hvorfor?`, a.woOld.includes("tror, er det") && a.woNew.some(x => x.includes("tror, at det er")) && /^Hvorfor\? /.test(a.woWhy[0] || ""), a);
  check(`${tag} · structure: one "Mangler" fix per missing part`, a.stNo > 0 && a.stFix.length === a.stNo && a.stFix.every(x => /Mangler: /.test(x)), [a.stNo, a.stFix]);
  check(`${tag} · keywords listed with their pattern`, a.kw > 0 && a.kwUse, [a.kw, a.kwUse]);
  check(`${tag} · modal + at flagged ("kan at")`, b.woOld.some(x => x.includes("kan at")), b.woOld);
  check(`${tag} · spelling: "velvlre" → "velvære", "tæller ikke" in heading and verdict`, c.spOld.includes("velvlre") && c.spNew.includes("velvære") && /tæller ikke/.test(c.spHead) && /tæller ikke/.test(c.chips[3] || ""), c);
  check(`${tag} · clean answer: no word-order flag, structure ticks`, d.woOld.length === 0 && d.woNew.length === 0 && d.woNone && d.stOk >= 1 && d.stOk + d.stNo >= 4, [d.woOld, d.woNone, d.stOk, d.stNo]);
  check(`${tag} · sitting test ends on "Testen er færdig" with 6 rows`, T.end && T.rows === 6 && T.seen[5].next === "Se resultatet" && T.seen[0].next === "Næste spørgsmål", [T.end, T.rows, T.seen.map(x => x.next)]);
  check(`${tag} · no horizontal scroll (test end)`, T.noScroll);
  await shotFull(`${P}-test-done`);
  const R = await runTest("random", [SAMPLE.clean]);
  check(`${tag} · random test: 6 questions, reaches the end`, R.seen.length === 6 && R.end && R.rows === 6 && R.seen.every(x => /af 6$/.test(x.count)), [R.end, R.rows, R.seen.map(x => x.count + " " + x.src)]);

  await ev(`localStorage.removeItem("pd3.oral.v1"); sessionStorage.clear(); 1`);
}


// ── Emneord (PLAN-3): the third tab. Runs on the fixture build (src/fixtures/oral-vocab.sample.json) ──
const VK = "pd3-oral-vocab:known:v1", VC = "pd3-oral-vocab:cloze:v1";
const vocabRun = async (tag, width, dark) => {
  const P = `${width}-${dark ? "dark" : "light"}`;
  await ev(`try { localStorage.removeItem("${VK}"); localStorage.removeItem("${VC}"); } catch (e) {} 1`);
  await open("#laer");
  await ev(`document.querySelector('#tabs button[data-go="#ord"]').click(); 1`); await sleep(200);
  const tab = await ev(`[location.hash, document.querySelector('#tabs button[data-go="#ord"]').getAttribute("aria-pressed")]`);
  check(`${tag} · Emneord tab opens #ord`, tab[0] === "#ord" && tab[1] === "true", tab);
  check(`${tag} · Emneord: two topic cards, families, start-screen order`,
    await ev(`[...document.querySelectorAll("#app .vtopic")].map(a => a.getAttribute("href")).join(",") === "#ord/frivilligt-arbejde,#ord/transport-og-miljoe"`));
  check(`${tag} · Emneord: each card shows word count and known / total`,
    await ev(`[...document.querySelectorAll("#app .vtopic")].every(a => /4 ord/.test(a.textContent) && /0 af 4 kan/.test(a.textContent))`));
  // exam sources on the cards: frivilligt-arbejde has 2023v-B and 2018s-A (newest first), transport 2018s-B only
  const cardOf = `k => [...document.querySelectorAll("#app .vtopic")].find(a => a.getAttribute("href") === "#ord/" + k)`;
  check(`${tag} · Emneord cards: exam sources, Danish, newest first (two-source and one-source topic)`,
    await ev(`(() => { const c = ${cardOf}; const da = k => [...c(k).querySelectorAll(".vexam .da")].map(x => x.textContent);
      return da("frivilligt-arbejde").join("|") === "November–december 2023 · Emne B|Maj–juni 2018 · Emne A" && da("transport-og-miljoe").join("|") === "Maj–juni 2018 · Emne B"; })()`));
  check(`${tag} · Emneord cards: English line under each exam ("Topic")`,
    await ev(`(() => { const c = ${cardOf}; return [...c("frivilligt-arbejde").querySelectorAll(".vexam .en")].map(x => x.textContent).join("|") === "November–December 2023 · Topic B|May–June 2018 · Topic A"; })()`));
  check(`${tag} · Emneord overview: no horizontal scroll`, await noHScroll());
  await shotFull(`${P}-ord`);

  await open("#ord/frivilligt-arbejde");
  await waitFor(`[...document.querySelectorAll("#app img.vpic")].every(i => i.complete)`, 5000);
  check(`${tag} · topic page: 4 rows, pictures on 4, none missing`,
    await ev(`[document.querySelectorAll("#app .vw").length, document.querySelectorAll("#app img.vpic").length, document.querySelectorAll("#app .vnopic").length].join() === "4,4,0"`));
  check(`${tag} · topic page: every <mark> equals the sentence span`, await ev(`(() => { const t = window.ORAL.vocab.topics.find(x => x.key === "frivilligt-arbejde");
    return [...document.querySelectorAll("#app .vw")].every((r, i) => { const w = t.words[i], m = r.querySelector(".vsent mark");
      return !!m && m.textContent === w.sentence.slice(w.span[0], w.span[1]); }); })()`));
  check(`${tag} · written example carries the "eget eksempel" tag`, await ev(`[...document.querySelectorAll("#app .vw")].some(r => r.querySelector(".vtag") && /de fleste/.test(r.textContent))`));
  check(`${tag} · picture alt text from alt_da`, await ev(`document.querySelector("#app img.vpic").alt === "En ung kvinde hjælper en ældre mand."`));
  check(`${tag} · link to the question (#q/<id>/2)`, await ev(`document.querySelector("#app .vw a.vsrc").getAttribute("href") === "#q/2018s-A-1A/2"`));
  check(`${tag} · topic page header: each exam links to its first question (#q/<sitting>-<letter>-1A), newest first`,
    await ev(`[...document.querySelectorAll("#app header.vtophead a.vexam")].map(a => a.getAttribute("href")).join() === "#q/2023v-B-1A,#q/2018s-A-1A"`));
  check(`${tag} · no horizontal scroll (topic page)`, await noHScroll());
  await shotFull(`${P}-ord-topic`);

  // the picture dialog: opens large, Escape closes it
  await ev(`document.querySelector("#app .vpicbtn").click(); 1`); await sleep(150);
  check(`${tag} · picture opens in the dialog with its credit`, await ev(`document.querySelector("dialog.vdlg").open && /Testbillede/.test(document.querySelector("dialog.vdlg").textContent)`));
  if (width >= 375) await shot(`${P}-ord-dialog`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(150);
  check(`${tag} · Escape closes the picture dialog`, await ev(`!document.querySelector("dialog.vdlg").open`));

  // a topic without a picture: its rows have a blank cell, no <img>
  await open("#ord/transport-og-miljoe");
  check(`${tag} · missing picture: blank cell, no broken <img>`, await ev(`[document.querySelectorAll("#app .vnopic").length, document.querySelectorAll("#app img.vpic").length, [...document.querySelectorAll("#app img.vpic")].filter(i => i.complete && i.naturalWidth === 0).length].join() === "2,2,0"`));
  check(`${tag} · one-source topic header: one exam, linked (#q/2018s-B-1A)`,
    await ev(`[...document.querySelectorAll("#app header.vtophead a.vexam")].map(a => a.getAttribute("href")).join() === "#q/2018s-B-1A" && /Maj–juni 2018 · Emne B/.test(document.querySelector("#app header.vtophead").textContent)`));
  check(`${tag} · last topic has no "Næste emne" link`, await ev(`document.querySelector("#app .vtools a.go") === null || document.querySelector("#app .vtools a.go").getAttribute("href") === "#ord"`));

  // Kan den: saved per browser, survives a reload
  await open("#ord/frivilligt-arbejde");
  await ev(`document.querySelector("#app .vknow").click(); 1`); await sleep(120);
  check(`${tag} · "Kan den" toggles, counted in the topic`, await ev(`document.querySelector("#app .vknow").getAttribute("aria-pressed") === "true" && /1 af 4 kan/.test(document.querySelector(".vcount").textContent)`));
  await open("#ord/frivilligt-arbejde");
  check(`${tag} · "Kan den" persists after a reload (topic|id)`, await ev(`document.querySelector("#app .vknow").getAttribute("aria-pressed") === "true" && JSON.parse(localStorage.getItem("${VK}")).join() === "frivilligt-arbejde|hjaelpe_andre"`));
  await ev(`document.querySelector("#app .vknow").click(); 1`); await sleep(100);

  // Skjul ordene: cloze, remembered; English off in cloze mode; a tap reveals the gap
  await open("#ord/frivilligt-arbejde");
  await ev(`document.querySelector("#app .vtools .enbtn").click(); 1`); await sleep(150);
  check(`${tag} · "Skjul ordene" blanks every <mark>, hides the word line and the English sentence`,
    await ev(`[document.querySelectorAll("#app .gap").length, document.querySelectorAll("#app mark").length, document.querySelectorAll("#app .vsent .en").length, getComputedStyle(document.querySelector("#app .gap .ga")).display].join() === "4,0,0,none"`));
  await ev(`document.querySelector("#app .gap").click(); 1`); await sleep(100);
  check(`${tag} · tapping a gap reveals the word`, await ev(`document.querySelectorAll("#app .gap.open").length === 1`));
  await open("#ord/frivilligt-arbejde");
  check(`${tag} · "Skjul ordene" is remembered per browser`, await ev(`document.querySelectorAll("#app .gap").length === 4 && document.querySelector("#app .vtools .enbtn").getAttribute("aria-pressed") === "true"`));
  await shotFull(`${P}-ord-cloze`);
  await ev(`document.querySelector("#app .vtools .enbtn").click(); 1`); await sleep(120);
  check(`${tag} · switching cloze off restores the marks`, await ev(`document.querySelectorAll("#app mark").length === 4 && document.querySelectorAll("#app .gap").length === 0`));

  // the English switch hides the English lines on this page too
  const enVis = `[...document.querySelectorAll("#app .en")].filter(e => getComputedStyle(e).display !== "none").length`;
  const en0 = await ev(enVis);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
  check(`${tag} · English switch hides the English lines on the word pages`, en0 > 0 && (await ev(enVis)) === 0, en0);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);

  // the phone: rows and the cloze switch fit the width
  check(`${tag} · no horizontal scroll (topic page, cloze off)`, await noHScroll());
  await ev(`try { localStorage.removeItem("${VK}"); localStorage.removeItem("${VC}"); } catch (e) {} 1`);
};

// ── Billeder (PLAN-7): the fourth tab. Runs on the fixture build (src/fixtures/oral-question-words.sample.json) ──
const BK = "pd3-oral:bilgroup:v1";
const bilRun = async (tag, width, dark) => {
  const P = `${width}-${dark ? "dark" : "light"}`;
  await ev(`try { localStorage.removeItem("${BK}"); localStorage.setItem("pd3.oral.en", "1"); } catch (e) {} 1`);
  await open("#laer");
  await ev(`document.querySelector('#tabs button[data-go="#bil"]').click(); 1`); await sleep(200);
  const tab = await ev(`[location.hash, document.querySelector('#tabs button[data-go="#bil"]').getAttribute("aria-pressed")]`);
  check(`${tag} · Billeder tab opens #bil`, tab[0] === "#bil" && tab[1] === "true", tab);

  // Efter dag: one card per exam day of the board, then the extra card; topics not built on the site (fixture 2025v) shown, not linked
  const day = await ev(`({ cards: document.querySelectorAll("#app .bday").length,
    heads: [...document.querySelectorAll("#app .bday > h2 .da")].map(h => h.textContent.trim()),
    links: document.querySelectorAll("#app a.bitem").length, off: document.querySelectorAll("#app .bitem.off").length,
    pressed: document.querySelector('#app .gbtn[data-mode="day"]').getAttribute("aria-pressed") })`);
  check(`${tag} · Efter dag: a card per exam day + the extra card; topics not built are shown as coming soon`,
    day.cards === 4 && day.heads.join("|") === "2. december|3. december|13. december|Ekstra (ikke trukket dec 2024)" && day.links === 7 && day.off === 3 && day.pressed === "true", day);
  check(`${tag} · no horizontal scroll (Billeder, by day)`, await noHScroll());
  if (width >= 375 && !dark) await shotFull(`${P}-bil-days`);
  // every topic line (day view and topic view) shows its exam: "Maj–juni 2018 · Emne A" / "May–June 2018 · Topic A"
  const bilExamOk = items => items.every(i => {
    const [sid, L] = i.k.split("-"), y = sid.slice(0, 4), W = { s: ["Maj–juni", "May–June"], v: ["November–december", "November–December"] }[sid[4]];
    return i.da === `${W[0]} ${y} · Emne ${L}` && i.en === `${W[1]} ${y} · Topic ${L}`;
  });
  const dayItems = await ev(`[...document.querySelectorAll("#app .bitem")].map(e => ({ k: e.dataset.key, da: (e.querySelector(".bexam .da") || {}).textContent, en: (e.querySelector(".bexam .en") || {}).textContent }))`);
  check(`${tag} · Efter dag: every topic shows its exam in Danish and English (${dayItems.length} topics)`, dayItems.length === 10 && bilExamOk(dayItems), dayItems);

  // Efter emne: every topic once (3 built, 2 not yet), and the switch is remembered after a reload
  await ev(`document.querySelector('#app .gbtn[data-mode="topic"]').click(); 1`); await sleep(150);
  const top = await ev(`({ cards: document.querySelectorAll("#app .vtopic").length, off: document.querySelectorAll("#app .vtopic.off").length,
    pressed: document.querySelector('#app .gbtn[data-mode="topic"]').getAttribute("aria-pressed"), saved: localStorage.getItem("${BK}") })`);
  check(`${tag} · Efter emne: each topic once (3 built + 2 coming soon), the switch saved`, top.cards === 5 && top.off === 2 && top.pressed === "true" && top.saved === "topic", top);
  await open("#bil");
  check(`${tag} · Efter emne is still on after a reload`, await ev(`document.querySelector('#app .gbtn[data-mode="topic"]').getAttribute("aria-pressed") === "true"`));
  check(`${tag} · no horizontal scroll (Billeder, by topic)`, await noHScroll());
  const topItems = await ev(`[...document.querySelectorAll("#app .vtopic")].map(e => ({ k: e.dataset.key, da: (e.querySelector(".bexam .da") || {}).textContent, en: (e.querySelector(".bexam .en") || {}).textContent }))`);
  check(`${tag} · Efter emne: every topic shows its exam in Danish and English (${topItems.length} topics)`, topItems.length === 5 && bilExamOk(topItems), topItems);
  // Efter emne: exactly the three board columns, each topic in the column it is drawn in (fixture board: 2018s-A in
  // column 1; 2018s-B, 2025v-A and the extra 2025v-B in column 2; 2019v-B in column 3). Same colours as the day dots.
  const cols = await ev(`[...document.querySelectorAll("#app .vcol")].map(s => ({ h: s.querySelector(".vfam .da").textContent.trim(), dot: s.className.match(/bdot-(\\d)/)[1], keys: [...s.querySelectorAll(".vtopic")].map(a => a.dataset.key) }))`);
  const want = [["Arbejde & økonomi", "0", ["2018s-A"]], ["Uddannelse & samfund", "1", ["2018s-B", "2025v-A", "2025v-B"]], ["Sundhed & medier", "2", ["2019v-B"]]];
  check(`${tag} · Efter emne: three board columns (Arbejde & økonomi, Uddannelse & samfund, Sundhed & medier), topics in them`,
    cols.length === 3 && cols.every((c, i) => c.h === want[i][0] && c.dot === want[i][1] && JSON.stringify(c.keys) === JSON.stringify(want[i][2])), cols);
  if (width >= 375 && !dark) await shotFull(`${P}-bil-topics`);
  await ev(`try { localStorage.setItem("${BK}", "day"); } catch (e) {} 1`);

  // topic page: picture, three questions with the key words highlighted (3 + 0 + 3 words), English under each question
  await open("#bil/2018s-A");
  const pg = await ev(`({ blocks: document.querySelectorAll("#app .bq").length,
    heads: [...document.querySelectorAll("#app .bq h2 .da")].map(h => h.textContent.trim()),
    marks: [...document.querySelectorAll("#app .bq")].map(b => b.querySelectorAll("mark.bkw").length),
    marksText: [...document.querySelectorAll("#app mark.bkw")].map(m => m.textContent),
    pic: !!document.querySelector("#app .bpic figure.pic img"),
    en: [...document.querySelectorAll("#app .bq .qtext .en")].filter(e => e.textContent.trim()).length,
    words: document.querySelectorAll("#app .bwords li").length,
    next: document.querySelector("#app .vtools a.go") ? document.querySelector("#app .vtools a.go").getAttribute("href") : null })`);
  check(`${tag} · topic page: picture, Situation A, Situation B, Spørgsmål 2; key words marked 3,0,3; English under each question`,
    pg.blocks === 3 && pg.pic && pg.heads.join("|") === "Situation A|Situation B|Spørgsmål 2" && pg.marks.join() === "3,0,3" && pg.en === 3 && pg.words === 6, pg);
  check(`${tag} · every mark is a key word of its question`, pg.marksText.join("|") === "bruger tid på|frivilligt ulønnet arbejde|har travlt med|institutioner|plejehjem|udover", pg.marksText);
  check(`${tag} · "Næste emne" follows the day order (2018s-A → 2018s-B)`, pg.next === "#bil/2018s-B", pg.next);
  const lay = await ev(`({ cols: getComputedStyle(document.querySelector("#app .bflow")).gridTemplateColumns.split(" ").length,
    pos: getComputedStyle(document.querySelector("#app .bpic")).position,
    picAbove: document.querySelector("#app .bpic").getBoundingClientRect().bottom <= document.querySelector("#app .bq").getBoundingClientRect().top + 1 })`);
  if (width >= 900) check(`${tag} · desktop: two columns, picture sticky on the left`, lay.cols === 2 && lay.pos === "sticky", lay);
  else check(`${tag} · phone: one column, picture above the questions`, lay.cols === 1 && lay.picAbove, lay);
  check(`${tag} · no horizontal scroll (topic page)`, await noHScroll());
  if (width >= 375) await shotFull(`${P}-bil-topic`);

  // the English switch hides the English lines on the topic page too
  const enVis0 = await ev(visibleEn);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
  check(`${tag} · English switch hides the English under the questions and words`, enVis0 > 0 && (await ev(visibleEn)) === 0, [enVis0, await ev(visibleEn)]);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);

  // a topic that is not built yet opens the list again
  await open("#bil/2025v-B");
  check(`${tag} · a topic not built on the site goes back to #bil`, await hashNow() === "#bil", await hashNow());
  await ev(`try { localStorage.removeItem("${BK}"); } catch (e) {} 1`);
};

// 768 and 1024: layout only
async function layoutRun(tag, width) {
  await open("#laer");
  check(`${tag} · no horizontal scroll (Lær start)`, await noHScroll(), await ev(`[document.documentElement.scrollWidth, window.innerWidth]`));
  await open("#ord");
  check(`${tag} · no horizontal scroll (Emneord)`, await noHScroll());
  await open("#ord/frivilligt-arbejde");
  check(`${tag} · no horizontal scroll (Emneord topic)`, await noHScroll());
  await open("#bil");
  check(`${tag} · no horizontal scroll (Billeder)`, await noHScroll());
  await open("#bil/2018s-A");
  check(`${tag} · no horizontal scroll (Billeder topic)`, await noHScroll());
  await open("#q/2018s-A-1A/4");
  check(`${tag} · no horizontal scroll (question)`, await noHScroll());
  await open("#test");
  check(`${tag} · no horizontal scroll (Test setup)`, await noHScroll());
  const T = await runTest("2024s", [SAMPLE.clean]);
  check(`${tag} · test runs to the end, no horizontal scroll`, T.end && T.noScroll, [T.end, T.noScroll]);
  await ev(`localStorage.removeItem("pd3.oral.v1"); sessionStorage.clear(); 1`);
}

// Step 2, two versions per part (A = model answer, B = teacher's template; PLAN-teacher-template)
const V2 = `(() => { const w = document.querySelector("#s2 .v2"); if (!w) return null;
  const vis = n => !!n && getComputedStyle(n).display !== "none" && n.getClientRects().length > 0;
  const cards = [...w.querySelectorAll(".seg")];
  return { show: w.dataset.show, hide: w.dataset.hide, end: w.dataset.end,
    cards: cards.length, visCards: cards.filter(vis).length, parts: cards.map(c => c.dataset.part).join(","),
    noB: cards.filter(c => c.classList.contains("no-b")).map(c => c.dataset.part).join(","),
    aLines: w.querySelectorAll(".line.a").length, visA: [...w.querySelectorAll(".line.a")].filter(vis).length,
    bLines: w.querySelectorAll(".line.b").length, visB: [...w.querySelectorAll(".line.b")].filter(vis).length,
    visMarks: [...w.querySelectorAll("mark.tfx")].filter(m => vis(m) && !m.closest(".vlegend")).length,
    visBlanks: [...w.querySelectorAll(".blank")].filter(vis).length,
    visBEn: [...w.querySelectorAll(".line.b .en")].filter(vis).length,
    rows: [...w.querySelectorAll(".vrow")].filter(vis).map(r => r.dataset.ctl).join(","),
    legend: w.querySelectorAll(".vlegend li").length, legendEn: w.querySelectorAll(".vlegend li .en").length,
    tips: w.querySelectorAll(".vtips li").length, tipsEn: w.querySelectorAll(".vtips li > .en").length,
    hint: vis(w.querySelector(".vhh")) }; })()`;
const vClick = (ctl, v) => ev(`(async () => { const b = document.querySelector('#s2 .vrow[data-ctl="${ctl}"] button[data-v="${v}"]'); if (!b) return false;
  b.click(); await new Promise(r => setTimeout(r, 60)); return b.getAttribute("aria-pressed") === "true"; })()`);
// the spoken text of a B line: its pieces without the hidden "··· vis" buttons
const SAY = `const say = da => [...da.querySelectorAll(".pc")].map(p => p.lastElementChild.textContent).join(" ").replace(/\\s+/g, " ").trim();`;
const bText = part => ev(`(() => { ${SAY} const c = document.querySelector('#s2 .seg[data-part="${part}"] .line.b:not(.end-mine) .da'); return c ? say(c) : null; })()`);

async function teacherRun(tag, width, dark) {
  const P = `${width}-${dark ? "dark" : "light"}`;
  // 1. aarsag question (the approved mockup example): 6 cards, A on all, B on 5 (aarsag2 has none)
  await open("#q/2021s-C-1A/2");
  let s = await ev(V2);
  check(`${tag} · A/B: aarsag question has 6 part cards, 6 A lines, 5 B lines; aarsag2 has no B`,
    s && s.cards === 6 && s.aLines === 6 && s.bLines === 5 && s.noB === "aarsag2" && s.show === "both", s);
  check(`${tag} · A/B: B reuses A with the teacher's lead (aarsag, fordi, eksempel, konklusion)`,
    (await bText("aarsag")) === "En af årsagerne kan være, at børn ikke tænker på konsekvenserne."
    && (await bText("fordi")) === "Fordi de er unge, og de vil gerne prøve grænser eller vise sig over for vennerne."
    && (await bText("eksempel")) === "For eksempel: En 12-årig kan stjæle slik, fordi vennerne siger, at det er sjovt."
    && (await bText("konklusion")) === "Alt i alt tror jeg, at gruppepres og opdragelse kan spille en rolle.",
    [await bText("aarsag"), await bText("fordi"), await bText("eksempel"), await bText("konklusion")]);
  const marks = await ev(`[...document.querySelectorAll('#s2 .seg[data-part="konklusion"] .line.b mark.tfx')].map(m => m.textContent).join("|")`);
  check(`${tag} · A/B: fixed phrases are yellow marks, the filler is plain text`, marks === "Alt i alt tror jeg, at|kan spille en rolle.", marks);
  check(`${tag} · A/B: legend (A, B, yellow mark) and teacher tips, each with English`,
    s.legend === 3 && s.legendEn === 3 && s.tips >= 3 && s.tips === s.tipsEn, s);
  check(`${tag} · A/B: rows Vis + Skjul, no ending switch on a "Hvorfor" question`, s.rows === "show,hide", s.rows);
  const tagBg = await ev(`getComputedStyle(document.querySelector("#s2 mark.tfx")).backgroundColor`);
  check(`${tag} · A/B: yellow mark colour follows the theme`, tagBg === (dark ? "rgb(74, 63, 18)" : "rgb(255, 241, 184)"), tagBg);
  await shotFull(`${P}-ab-aarsag`);

  // 2. Vis: Kun A / Kun B / A + B (no re-render: the same card node stays)
  await ev(`window.__card = document.querySelector('#s2 .seg[data-part="aarsag2"]'); 1`);
  await vClick("show", "a"); s = await ev(V2);
  check(`${tag} · A/B: "Kun A" hides every B line and the Skjul row`, s.visB === 0 && s.visA === 6 && s.rows === "show", s);
  await vClick("show", "b"); s = await ev(V2);
  check(`${tag} · A/B: "Kun B" hides every A line and the part with no B (aarsag2)`, s.visA === 0 && s.visB === 5 && s.visCards === 5, s);
  await vClick("show", "both"); s = await ev(V2);
  check(`${tag} · A/B: back to "A + B", nothing re-rendered`, s.visA === 6 && s.visB === 5 && await ev(`document.contains(window.__card)`), s);

  // 3. Skjul faste sætninger / Skjul indhold: tap-to-reveal, B English hidden until revealed
  await vClick("hide", "fixed"); s = await ev(V2);
  check(`${tag} · A/B: "Skjul faste sætninger" blanks every yellow mark and B's English, shows the hint`,
    s.visMarks === 0 && s.visBlanks === 6 && s.visBEn === 0 && s.hint, s);
  await shotFull(`${P}-ab-hidefixed`);
  const rv = await ev(`(async () => { const l = document.querySelector('#s2 .seg[data-part="aarsag"] .line.b'); l.querySelector(".blank").click();
    await new Promise(r => setTimeout(r, 60)); const m = l.querySelector("mark.tfx");
    return [getComputedStyle(m).display !== "none", getComputedStyle(l.querySelector(".en")).display !== "none", document.activeElement === m]; })()`);
  check(`${tag} · A/B: tapping a blank shows that phrase, its English and moves focus to it`, rv.every(Boolean), rv);
  await vClick("hide", "fill"); s = await ev(V2);
  check(`${tag} · A/B: "Skjul indhold" shows all marks again and blanks the 4 fillers; intro keeps its English`,
    s.visMarks === 6 && s.visBlanks === 4 && s.visBEn === 1, s);
  await vClick("hide", "none"); s = await ev(V2);
  check(`${tag} · A/B: "Vis alt" restores everything`, s.visMarks === 6 && s.visBlanks === 0 && s.visBEn === 5 && !s.hint, s);
  check(`${tag} · A/B: no horizontal scroll (aarsag)`, await noHScroll());

  // 4. missing parts: no B for aarsag (2020v-C-1A: "En årsag er socialt pres.") and no B conclusion (2018s-A-1A)
  await open("#q/2020v-C-1A/2"); s = await ev(V2);
  check(`${tag} · A/B: a part B cannot reuse shows A only (2020v-C-1A aarsag)`, s.noB === "aarsag,aarsag2" && s.bLines === 4, s);
  await open("#q/2018s-A-1A/2"); s = await ev(V2);
  check(`${tag} · A/B: no B conclusion when A has no noun phrase (2018s-A-1A)`, s.noB === "aarsag2,konklusion" && s.bLines === 4, s);

  // 5. fordele/ulemper: 5 cards, ending switch
  await open("#q/2021s-A-2/2"); s = await ev(V2);
  check(`${tag} · A/B: pros/cons question has 5 cards, eksempel without B, ending switch shown`,
    s.cards === 5 && s.noB === "eksempel" && s.rows === "show,hide,end" && s.end === "open", s);
  check(`${tag} · A/B: side1/side2 reuse A ("at" + subject, "Men på den anden side" + verb)`,
    (await bText("side1")) === "På den ene side kan man sige, at det giver økonomisk tryghed, fordi man har tid til at finde et job, der passer til ens uddannelse."
    && (await bText("side2")) === "Men på den anden side kan det mindske motivationen for at søge job, og det koster samfundet mange penge.",
    [await bText("side1"), await bText("side2")]);
  const endTxt = () => ev(`(() => { ${SAY} return [...document.querySelectorAll('#s2 .seg[data-part="stilling"] .line.b')].filter(l => getComputedStyle(l).display !== "none").map(l => say(l.querySelector(".da"))).join("|"); })()`);
  check(`${tag} · A/B: open ending by default`, (await endTxt()) === "For mig er det umiddelbart svært at vurdere, om fordelene eller ulemperne skal vægtes højest.", await endTxt());
  await vClick("end", "mine");
  check(`${tag} · A/B: "Min mening" shows A's own position after the teacher's lead`, (await endTxt()) === "Min egen personlige mening er, at hjælpen er god, men den skal have klare krav.", await endTxt());
  await vClick("hide", "fixed");
  check(`${tag} · A/B: no horizontal scroll (pros/cons, Min mening, Skjul faste)`, await noHScroll());
  await shotFull(`${P}-ab-fu-mine`);
  await vClick("hide", "none"); await vClick("end", "open");

  // 6. English switch hides A and B English in place (same nodes, no reload)
  await ev(`window.__card = document.querySelector("#s2 .seg"); 1`);
  const before = await ev(`[...document.querySelectorAll("#s2 .line .en")].filter(e => getComputedStyle(e).display !== "none").length`);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
  const after = await ev(`[[...document.querySelectorAll("#s2 .line .en")].filter(e => getComputedStyle(e).display !== "none").length, document.contains(window.__card), location.hash]`);
  check(`${tag} · A/B: English switch hides every A and B English line in place`, before >= 9 && after[0] === 0 && after[1] && after[2] === "#q/2021s-A-2/2", [before, after]);
  await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);

  // 7. all 117: every filler is on its card, with the template lead
  const all = await ev(`(async () => { ${SAY} const bad = [];
    for (const q of window.ORAL.questions) { const a = q.answer; if (!a) continue;
      location.hash = "#q/" + q.id + "/2"; await new Promise(r => setTimeout(r, 40));
      const tp = window.ORAL.teacherTemplates[a.frame];
      for (const [k, f] of Object.entries(a.teacher || {})) {
        const card = document.querySelector('#s2 .seg[data-part="' + (k === "mine" ? "stilling" : k) + '"]');
        const line = card && card.querySelector(k === "mine" ? ".line.b.end-mine" : ".line.b:not(.end-mine)");
        const t = line ? say(line.querySelector(".da")) : "";
        const lead = k === "mine" ? tp.find(x => x.part === "konklusion").mine.lead : tp.find(x => x.part === k).lead;
        if (!t.startsWith(lead + " ") || !t.includes(f.da) || !line.querySelector(".en")) bad.push([q.id, k, t.slice(0, 60)]);
      }
      if (document.querySelectorAll("#s2 .line.a").length !== a.answer.length) bad.push([q.id, "A lines"]);
    } return bad; })()`);
  check(`${tag} · A/B: all 117 questions show every B filler on its card with the lead and English`, Array.isArray(all) && all.length === 0, all);
}

// English UI (pd3.lang = en): buttons in English, content still Danish + English
async function englishRun(tag, width, dark) {
  await open("#laer");
  check(`${tag} · no horizontal scroll`, await noHScroll());
  check(`${tag} · UI in English: tabs Study|Listen|Topic words|Pictures|Test`, await ev(`[...document.querySelectorAll("#tabs button")].map(b => b.textContent.trim()).join("|")`) === "Study|Listen|Topic words|Pictures|Test");
  check(`${tag} · next-question button "Start the question", label still Danish first`, await ev(`document.querySelector(".next a.go").textContent.trim() === "Start the question" && document.querySelector(".next .lab .da").textContent === "Dit næste spørgsmål"`));
  check(`${tag} · English switch label in English`, await ev(`/Hide English|Show English/.test(document.querySelector("#enToggle").textContent)`));
  check(`${tag} · English lines on the page`, await ev(`document.querySelectorAll("#app .en").length > 0`));
  await shotFull(`${width}-${dark ? "dark" : "light"}-laer-en`);
  await open("#q/2018s-A-1A/4");
  check(`${tag} · question: action button "Next question"`, await ev(`document.querySelector(".actionbar button.go").textContent.trim()`) === "Next question");
  check(`${tag} · no horizontal scroll (question)`, await noHScroll());
  await open("#test");
  check(`${tag} · Test: "Start the test"`, await ev(`document.querySelector("#tstart").textContent.trim()`) === "Start the test");
  check(`${tag} · no horizontal scroll (Test)`, await noHScroll());
}

for (const [width, dark, lang] of [[375, false, "da"], [375, true, "da"], [1280, false, "da"], [1280, true, "da"], [768, false, "da"], [1024, false, "da"],
                                   [375, false, "en"], [375, true, "en"], [1280, false, "en"], [1280, true, "en"]]) {
  const tag = `${width}px ${dark ? "dark" : "light"} ${lang}`;
  console.log(`\n== ${tag} ==`);
  consoleErrors.length = 0;
  await setViewport(width, dark, lang);
  if (lang === "en") await englishRun(tag, width, dark);
  else if (width === 768 || width === 1024) await layoutRun(tag, width);
  else { await danishRun(tag, width, dark); await teacherRun(tag, width, dark); await vocabRun(tag, width, dark); await bilRun(tag, width, dark); }
  if (width !== 768 && width !== 1024) await groupRun(tag, width, dark, lang);
  check(`${tag} · no console errors`, consoleErrors.length === 0, consoleErrors.slice(0, 5));
}

// ── Lær · "Vælg emne" grouping switch (Efter prøve / Efter emne), PLAN-5 ──
async function groupRun(tag, width, dark, lang) {
  const isEn = lang === "en";
  await open("#laer");
  await ev(`localStorage.removeItem("pd3-oral:group:v1"); localStorage.removeItem("pd3-oral:famopen:v1"); 1`);
  await open("#laer");
  const def = await ev(`({ pressed: [...document.querySelectorAll(".gbtn")].map(b => b.dataset.mode + ":" + b.getAttribute("aria-pressed")).join(","),
    chips: document.querySelectorAll(".years .chipbtn").length, fams: document.querySelectorAll(".fam").length, rows: document.querySelectorAll(".topics .trow").length,
    exams: document.querySelectorAll(".trow .exam").length })`);
  check(`${tag} · group: default is "exam" (year chips, 1 row for 2025v, no exam line)`, def.pressed === "exam:true,topic:false" && def.chips === 16 && def.fams === 0 && def.rows === 1 && def.exams === 0, def);
  check(`${tag} · group: switch is a labelled group of two buttons`, await ev(`(() => { const g = document.querySelector(".gseg");
    return !!g && g.getAttribute("role") === "group" && !!g.getAttribute("aria-label") && g.querySelectorAll("button.gbtn").length === 2; })()`));

  // pick a sitting first, so the return trip can be checked
  await ev(`document.querySelector('.years .chipbtn[data-sit="2019s"]').click(); 1`); await sleep(120);
  // keep the switch where it is on screen
  await ev(`window.scrollTo(0, document.querySelector(".gseg").getBoundingClientRect().top + window.scrollY - 260); 1`); await sleep(120);
  const topBefore = await ev(`document.querySelector(".gseg").getBoundingClientRect().top`);
  await ev(`document.querySelector('.gbtn[data-mode="topic"]').click(); 1`); await sleep(200);
  const topAfter = await ev(`document.querySelector(".gseg").getBoundingClientRect().top`);
  check(`${tag} · group: switch stays on screen (no jump to the top)`, Math.abs(topAfter - topBefore) <= 2, [topBefore, topAfter]);
  check(`${tag} · group: focus stays on the switch button`, await ev(`document.activeElement && document.activeElement.dataset.mode === "topic"`));

  // families start collapsed: only the headers show, each with its sure count and its topic count
  const visRows = `[...document.querySelectorAll(".fam .trow")].filter(r => r.checkVisibility()).length`;
  const closed = await ev(`(() => { const fams = [...document.querySelectorAll(".fam")];
    return { fams: fams.length, open: fams.filter(f => f.open).length, visRows: ${visRows},
      headOk: fams.every(f => { const c = [...f.querySelectorAll("summary .count")];
        return c.length === 2 && /^\\d+\\/\\d+ sikre$/.test(c[0].querySelector(".da").textContent.trim()) && /^\\d+ emner?$/.test(c[1].querySelector(".da").textContent.trim())
          && /^\\d+ topics?$/.test(c[1].querySelector(".en").textContent.trim())
          && parseInt(c[1].querySelector(".da").textContent, 10) === f.querySelectorAll(".trow").length; }) }; })()`);
  check(`${tag} · group "Efter emne": families start collapsed (no topic row shown), each header has its sure and topic count`, closed.fams >= 7 && closed.open === 0 && closed.visRows === 0 && closed.headOk, closed);
  if (width === 375) check(`${tag} · group "Efter emne": collapsed headers, no horizontal scroll at 375 px`, await noHScroll());
  await shotFull(`${width}-${dark ? "dark" : "light"}-${lang}-group-topic-closed`);

  // a click on a header opens only that family, and the open set is saved
  const one = await ev(`(() => { const f = document.querySelector(".fam"); f.querySelector("summary").click();
    const nt = parseInt(f.querySelectorAll("summary .count")[1].querySelector(".da").textContent, 10);
    return { open: f.open, nt, key: f.querySelector(".trow").dataset.key, famVis: [...f.querySelectorAll(".trow")].filter(r => r.checkVisibility()).length, visRows: ${visRows} }; })()`);
  await sleep(120);
  const saved1 = await ev(`JSON.parse(localStorage.getItem("pd3-oral:famopen:v1") || "[]")`);
  const wantFam = await ev(`window.ORAL.topics[${JSON.stringify(one.key)}].family || ""`);
  check(`${tag} · group "Efter emne": a header click opens only its family (its rows, saved in the browser)`, one.open && one.nt >= 1 && one.famVis === one.nt && one.visRows === one.nt && saved1.length === 1 && saved1[0] === wantFam, { one, saved1, wantFam });
  await shotFull(`${width}-${dark ? "dark" : "light"}-${lang}-group-topic-one-open`);

  // keyboard: Enter and Space on the focused header toggle it
  await ev(`document.querySelector(".fam > summary").focus(); 1`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await sleep(150);
  const enterOff = await ev(`document.activeElement.tagName === "SUMMARY" && document.querySelector(".fam").open === false`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 }); await sleep(150);
  const spaceOn = await ev(`document.querySelector(".fam").open === true`);
  check(`${tag} · group "Efter emne": Enter closes the focused family header`, enterOff, enterOff);
  check(`${tag} · group "Efter emne": Space opens it again`, spaceOn, spaceOn);

  // the open set survives a reload and a round trip through "Efter prøve"
  await open("#laer");
  const reload = await ev(`({ topic: document.querySelector('.gbtn[data-mode="topic"]').getAttribute("aria-pressed") === "true",
    open: [...document.querySelectorAll(".fam")].filter(f => f.open).length, visRows: ${visRows} })`);
  check(`${tag} · group "Efter emne": the open family is still open after a reload`, reload.topic && reload.open === 1 && reload.visRows === one.nt, reload);
  await ev(`document.querySelector('.gbtn[data-mode="exam"]').click(); 1`); await sleep(150);
  await ev(`document.querySelector('.years .chipbtn[data-sit="2019s"]').click(); 1`); await sleep(120);
  await ev(`document.querySelector('.gbtn[data-mode="topic"]').click(); 1`); await sleep(150);
  const trip = await ev(`[...document.querySelectorAll(".fam")].filter(f => f.open).length`);
  check(`${tag} · group "Efter emne": the open family survives a round trip through "Efter prøve"`, trip === 1, trip);

  // open every family by clicking the remaining headers (exercises the toggle handler)
  await ev(`[...document.querySelectorAll(".fam > summary")].forEach(s => { if (!s.parentElement.open) s.click(); }); 1`); await sleep(150);

  const top = await ev(`(() => { const fams = [...document.querySelectorAll(".fam")], rows = [...document.querySelectorAll(".fam .trow")];
    const keys = rows.map(r => r.dataset.key);
    const fam = Object.values(window.ORAL.topics).map(t => t.family || "");
    const famCount = new Set(fam.filter(f => f)).size + (fam.some(f => !f) ? 1 : 0);
    const exam = rows.map(r => { const e = r.querySelector(".exam"); if (!e) return false; const L = r.dataset.key.split("-")[1];
      const da = e.querySelector(".da").textContent.trim(), en = e.querySelector(".en").textContent.trim();
      return da.includes(r.dataset.key.slice(0, 4)) && new RegExp("Emne " + L + "$").test(da) && new RegExp("Topic " + L + "$").test(en); });
    const counts = fams.map(f => /^\\d+\\/\\d+ sikre$/.test(((f.querySelector(".fhead .count .da") || {}).textContent || "").trim()) && !!f.querySelector(".fhead .count .en"));
    return { pressed: [...document.querySelectorAll(".gbtn")].map(b => b.dataset.mode + ":" + b.getAttribute("aria-pressed")).join(","),
      chips: document.querySelectorAll(".years .chipbtn").length, fams: fams.length, famCount, rows: rows.length, uniq: new Set(keys).size,
      first: keys[0], examOk: exam.length > 0 && exam.every(Boolean), countsOk: counts.length === fams.length && counts.every(Boolean),
      famsCountable: fams.map(f => f.querySelectorAll(".trow").length).reduce((a, b) => a + b, 0),
      // every topic of "Efter prøve" (ORAL.topics) is in a named family; none is missing or left under "Andet"
      missing: Object.keys(window.ORAL.topics).filter(k => !keys.includes(k)),
      other: keys.filter(k => !window.ORAL.topics[k].family) }; })()`);
  check(`${tag} · group "Efter emne": every topic of "Efter prøve" is listed, each in a named family (none missing, none under Andet)`,
    top.missing.length === 0 && top.other.length === 0, { missing: top.missing, other: top.other });
  check(`${tag} · group "Efter emne": year chips gone, one section per family`, top.pressed === "exam:false,topic:true" && top.chips === 0 && top.fams === top.famCount && top.fams >= 7 && top.fams <= 8, top);
  check(`${tag} · group "Efter emne": all 42 topics, once each, newest exam first`, top.rows === 42 && top.uniq === 42 && top.famsCountable === 42 && top.first === "2025v-A", top);
  check(`${tag} · group "Efter emne": each row has its exam line (sitting and letter)`, top.examOk, top);
  check(`${tag} · group "Efter emne": each family heading has a sure count`, top.countsOk, top);
  if (!isEn) {
    await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
    const hidden = await ev(`(() => { const e = document.querySelector(".trow .exam .en"); return !!e && getComputedStyle(e).display === "none"; })()`);
    check(`${tag} · group: English toggle hides the English exam line`, hidden);
    await ev(`document.querySelector("#enToggle").click(); 1`); await sleep(120);
  }
  if (width === 375) check(`${tag} · group "Efter emne": no horizontal scroll at 375 px`, await noHScroll());
  await shotFull(`${width}-${dark ? "dark" : "light"}-${lang}-group-topic`);

  // back to "Efter prøve" in this page: the chips and the sitting chosen before the switch are back
  await ev(`document.querySelector('.gbtn[data-mode="exam"]').click(); 1`); await sleep(150);
  const back = await ev(`({ chips: document.querySelectorAll(".years .chipbtn").length, pressed: (document.querySelector('.years .chipbtn[aria-pressed="true"]') || {}).dataset?.sit,
    rows: document.querySelectorAll(".topics .trow").length, fams: document.querySelectorAll(".fam").length, exams: document.querySelectorAll(".trow .exam").length })`);
  check(`${tag} · group: back to "Efter prøve" restores the chips, the chosen sitting (2019s) and its 3 topics`, back.chips === 16 && back.pressed === "2019s" && back.rows === 3 && back.fams === 0 && back.exams === 0, back);
  check(`${tag} · group: no horizontal scroll (Lær start, both groupings)`, await noHScroll());

  // remembered across a reload (the page itself reloads to the newest sitting)
  await ev(`document.querySelector('.gbtn[data-mode="topic"]').click(); 1`); await sleep(120);
  await open("#laer");
  check(`${tag} · group: "Efter emne" survives a reload`, await ev(`document.querySelector('.gbtn[data-mode="topic"]').getAttribute("aria-pressed") === "true" && document.querySelectorAll(".fam").length >= 7`));
  await ev(`localStorage.removeItem("pd3-oral:group:v1"); 1`);
}

// ── picture viewer (tap a picture sheet): the whole picture is visible on open (fit), − / % / + / ✕ toolbar,
//    zoom to 400 %, pan to every edge, ctrl+wheel, double-tap, keyboard, Escape and ✕ close, focus back ──
const VIEW_PROBE = `(() => {
  const d = document.querySelector("dialog.pv");
  if (!d || !d.open) return { open: false, body: document.body.style.overflow };
  const s = d.querySelector(".pv-stage"), img = d.querySelector(".pv-wrap img"), r = img.getBoundingClientRect(), sr = s.getBoundingClientRect();
  const b = [...d.querySelectorAll(".pv-bar button")];
  return { open: true, nat: img.naturalWidth + "x" + img.naturalHeight, vw: innerWidth, vh: innerHeight,
    img: { t: r.top, l: r.left, b: r.bottom, r: r.right, w: r.width, h: r.height },
    stage: { t: sr.top, l: sr.left, b: sr.bottom, r: sr.right, w: sr.width, h: sr.height },
    sl: s.scrollLeft, st: s.scrollTop, maxL: s.scrollWidth - s.clientWidth, maxT: s.scrollHeight - s.clientHeight,
    pct: d.querySelector(".pv-pct").textContent, outOff: b[0].disabled, inOff: b[2].disabled,
    bg: getComputedStyle(d).backgroundColor, body: document.body.style.overflow,
    focusIn: d.contains(document.activeElement) };
})()`;
const PV_PICBTN = `document.querySelector(".side .picbtn")`;
const pvOpenNow = async () => {
  await ev(`${PV_PICBTN}.click(); 1`);
  await waitFor(`document.querySelector("dialog.pv[open] .pv-wrap img") && document.querySelector("dialog.pv[open] .pv-wrap img").naturalWidth > 0`, 4000);
  await sleep(120);
};
const pvBtn = i => `document.querySelectorAll("dialog.pv .pv-bar button")[${i}].click(); 1`;   // 0 −, 1 %, 2 +, 3 ✕
const vshot = async name => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path.join(out, name + ".png"), Buffer.from(r.result.data, "base64"));
};
console.log(`\n== picture zoom ==`);
const VIEWS = [[375, 812, false, "da"], [375, 812, true, "en"], [844, 390, false, "da"], [768, 1024, true, "da"],
  [1280, 720, false, "en"], [1440, 900, true, "da"], [1920, 1080, false, "da"]];
for (const [width, height, dark, lang] of VIEWS) {
  const tag = `${width}×${height} ${dark ? "dark" : "light"} ${lang} · picture viewer`;
  await setViewport(width, dark, lang, height);
  await open("#q/2024s-B-2/2"); await sleep(400);
  consoleErrors.length = 0;
  await ev(`window.scrollTo(0, document.documentElement.scrollHeight * 0.35); 1`); await sleep(150);
  await pvOpenNow();
  const fit = await ev(VIEW_PROBE);
  const inside = fit.open && fit.img.t >= -0.5 && fit.img.l >= -0.5 && fit.img.b <= fit.vh + 0.5 && fit.img.r <= fit.vw + 0.5;
  const fills = fit.open && fit.img.w <= fit.stage.w + 0.5 && fit.img.h <= fit.stage.h + 0.5 &&
    (fit.img.w >= fit.stage.w * 0.9 || fit.img.h >= fit.stage.h * 0.9);
  check(`${tag}: opens with the whole picture visible (fit, inside the screen)`, inside && fills, fit);
  check(`${tag}: picture keeps its proportions (721 × 1000)`, fit.open && Math.abs(fit.img.w / fit.img.h - 0.721) < 0.01, fit.img);
  check(`${tag}: fit shows 'Tilpas' label, − disabled, body scroll locked`, fit.open && fit.outOff && fit.body === "hidden" && fit.focusIn, { pct: fit.pct, outOff: fit.outOff, body: fit.body });
  const fitW = fit.img.w, fitPct = fit.pct;
  if (width === 375 || width === 1440) await vshot(`${width}-${dark ? "dark" : "light"}-picture-viewer-fit`);

  // zoom in to the maximum (400 %) with the + button
  await ev(`for (let i = 0; i < 14; i++) document.querySelectorAll("dialog.pv .pv-bar button")[2].click(); 1`); await sleep(120);
  const max = await ev(VIEW_PROBE);
  check(`${tag}: + zooms to 400 % and then stops (+ disabled), picture larger, scrollable`, max.pct === "400%" && max.inOff && max.img.w > fitW && (max.maxL > 0 || max.maxT > 0), { pct: max.pct, inOff: max.inOff, w: max.img.w, maxL: max.maxL, maxT: max.maxT });
  await ev(`(() => { const s = document.querySelector("dialog.pv .pv-stage"); s.scrollLeft = 0; s.scrollTop = 0; return 1; })()`); await sleep(60);
  const tl = await ev(VIEW_PROBE);
  check(`${tag}: pan reaches the top-left corner of the picture`, tl.img.t >= tl.stage.t - 0.5 && tl.img.l >= tl.stage.l - 0.5 && tl.img.t <= tl.stage.t + 12 && tl.img.l <= tl.stage.l + 12, tl);
  await ev(`(() => { const s = document.querySelector("dialog.pv .pv-stage"); s.scrollLeft = 1e9; s.scrollTop = 1e9; return 1; })()`); await sleep(60);
  const br = await ev(VIEW_PROBE);
  check(`${tag}: pan reaches the bottom-right corner of the picture`, br.img.b >= br.stage.b - 9.5 && br.img.r >= br.stage.r - 9.5 && br.img.b <= br.stage.b + 0.5, br);
  if (width === 375 || width === 1440) await vshot(`${width}-${dark ? "dark" : "light"}-picture-viewer-zoomed`);

  // Tilpas (fit) button returns to the fitted size
  await ev(pvBtn(1)); await sleep(100);
  const back = await ev(VIEW_PROBE);
  check(`${tag}: Tilpas returns to the fitted size`, Math.abs(back.img.w - fitW) < 1 && back.pct === fitPct && back.outOff, { w: back.img.w, fitW });

  // − zooms out (after one +), and keyboard + 0 − work too
  await ev(pvBtn(2)); await sleep(60);
  await ev(`document.querySelector("dialog.pv").dispatchEvent(new KeyboardEvent("keydown", { key: "+", bubbles: true })); 1`); await sleep(60);
  const kin = await ev(VIEW_PROBE);
  check(`${tag}: keyboard + zooms in`, kin.img.w > fitW * 1.5, { w: kin.img.w, fitW });
  await ev(`document.querySelector("dialog.pv").dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true })); 1`); await sleep(60);
  const k0 = await ev(VIEW_PROBE);
  check(`${tag}: keyboard 0 fits again`, Math.abs(k0.img.w - fitW) < 1, { w: k0.img.w, fitW });
  await ev(pvBtn(0)); await sleep(60);
  const outFit = await ev(VIEW_PROBE);
  check(`${tag}: − at fit stays at fit`, Math.abs(outFit.img.w - fitW) < 1 && outFit.outOff, { w: outFit.img.w, fitW });

  // ctrl + wheel zooms about the pointer (trackpad pinch arrives the same way)
  const cx = Math.round(fit.stage.l + fit.stage.w / 2), cy = Math.round(fit.stage.t + fit.stage.h / 2);
  await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cx, y: cy, deltaX: 0, deltaY: -120, modifiers: 2 }); await sleep(120);
  const wz = await ev(VIEW_PROBE);
  check(`${tag}: ctrl + wheel zooms in`, wz.img.w > fitW * 1.05, { w: wz.img.w, fitW });

  // double-click toggles fit ↔ 200 %
  await ev(pvBtn(1)); await sleep(60);
  await ev(`document.querySelector("dialog.pv .pv-stage").dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: ${cx}, clientY: ${cy} })); 1`); await sleep(60);
  const d200 = await ev(VIEW_PROBE);
  check(`${tag}: double-click fits → 200 %`, d200.pct === "200%", d200.pct);
  await ev(`document.querySelector("dialog.pv .pv-stage").dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: ${cx}, clientY: ${cy} })); 1`); await sleep(60);
  const dfit = await ev(VIEW_PROBE);
  check(`${tag}: double-click 200 % → fit`, dfit.pct === fitPct, dfit.pct);

  // mouse drag pans (drag up = scroll down)
  await ev(pvBtn(2)); await ev(pvBtn(2)); await sleep(80);
  await ev(`(() => { const s = document.querySelector("dialog.pv .pv-stage"); s.scrollLeft = 0; s.scrollTop = 0; return 1; })()`); await sleep(40);
  const pre = await ev(VIEW_PROBE);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx - 30, y: cy - 90, button: "left", buttons: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx - 30, y: cy - 90, button: "left", buttons: 0, clickCount: 1 });
  await sleep(60);
  const drag = await ev(VIEW_PROBE);
  // (drag 90 px up and 30 px left: scrolls down and right, as far as the picture is larger than the stage)
  check(`${tag}: mouse drag pans the zoomed picture`, drag.st >= Math.min(60, pre.maxT - 1) && (pre.maxL < 2 || drag.sl >= Math.min(15, pre.maxL - 1)), { st: drag.st, sl: drag.sl, maxT: pre.maxT, maxL: pre.maxL });
  await ev(pvBtn(1)); await sleep(60);   // fit again
  check(`${tag}: viewer still open after drags`, (await ev(VIEW_PROBE)).open);

  // Escape closes it and focus goes back to the picture
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(150);
  const esc = await ev(VIEW_PROBE);
  const back2 = await ev(`document.activeElement === ${PV_PICBTN}`);
  check(`${tag}: Escape closes it, unlocks scroll, focus back on the picture`, !esc.open && esc.body === "" && back2 === true, { esc, back2 });

  // ✕ closes it; the stage's empty margin closes it too
  await pvOpenNow(); await ev(pvBtn(3)); await sleep(150);
  check(`${tag}: ✕ closes it`, !(await ev(VIEW_PROBE)).open);
  await pvOpenNow();
  const pc = await ev(`(() => { const r = document.querySelector("dialog.pv .pv-wrap img").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: pc.x, y: pc.y, button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pc.x, y: pc.y, button: "left", buttons: 0, clickCount: 1 }); await sleep(120);
  check(`${tag}: a tap on the picture itself keeps the viewer open`, (await ev(VIEW_PROBE)).open);
  const mg = await ev(`(() => { const r = document.querySelector("dialog.pv .pv-stage").getBoundingClientRect(); return { x: r.left + 3, y: r.top + r.height / 2 }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: mg.x, y: mg.y, button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: mg.x, y: mg.y, button: "left", buttons: 0, clickCount: 1 }); await sleep(150);
  check(`${tag}: tap on the empty margin closes it`, !(await ev(VIEW_PROBE)).open);
  check(`${tag} · no console errors`, consoleErrors.length === 0, consoleErrors.slice(0, 5));
}

// ── recordings (PLAN-8 step 6): buttons from the fixture, the browser-voice fallback, one shared player, pause / switch / leave,
//    and nothing plays by itself. Fixture: src/fixtures/oral-audio.sample.json (2018s-A-1A, 2018s-A-1B, 2018s-B-1A, 2019v-B-2; the Lyt block adds
//    2022v-A-1A, 2022v-A-1B, 2022v-A-2 and 2021v-A-1A with a question and an answer clip, which no check here uses) ──
{
  const tagA = "recordings";
  const errorsBefore = consoleErrors.length;
  const AUDIO = `document.querySelector("body > audio")`;
  const player = `(() => { const a = ${AUDIO}; return { paused: a.paused, src: a.getAttribute("src") || "", on: document.querySelectorAll(".au.on").length }; })()`;
  const buttons = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(x => ({ tts: x.classList.contains("tts"), label: x.textContent.trim(), pressed: x.getAttribute("aria-pressed") }))`);
  await setViewport(1280, false);

  await open("#q/2018s-A-1A");
  const q1 = await buttons("#s1 .card .au");
  check(`${tagA} · question button from the recording (not the browser voice)`, q1.length === 1 && !q1[0].tts && /Hør spørgsmålet/.test(q1[0].label) && q1[0].pressed === "false", q1);
  check(`${tagA} · nothing plays on open`, (await ev(player)).paused === true && (await ev(player)).src === "");

  await ev(`document.querySelector("#s1 .card .au").click(); 1`); await sleep(300);
  let p = await ev(player);
  check(`${tagA} · a click plays the question clip, one button on`, !p.paused && p.src === "oral/audio/tone-q.m4a" && p.on === 1, p);
  check(`${tagA} · the playing button has a progress bar and aria-pressed=true`, (await buttons("#s1 .card .au"))[0].pressed === "true" && await ev(`!!document.querySelector("#s1 .card .au .bar")`));

  await ev(`document.querySelector("#s1 .card .au").click(); 1`); await sleep(150);
  p = await ev(player);
  check(`${tagA} · a second click pauses`, p.paused === true && p.on === 0, p);

  await ev(`document.querySelector("#s1 .card .au").click(); 1`); await sleep(150);
  check(`${tagA} · a click after a pause resumes the same clip`, (await ev(player)).paused === false);

  await open("#q/2018s-A-1A/3");
  const fu = await buttons("#s3 .fu .au");
  check(`${tagA} · follow-up button from the recording`, fu.length === 1 && !fu[0].tts, fu);
  await ev(`document.querySelector("#s1 .card .au").click(); 1`); await sleep(150);
  await ev(`document.querySelector("#s3 .fu .au").click(); 1`); await sleep(150);
  p = await ev(player);
  check(`${tagA} · starting the follow-up stops the question`, p.src === "oral/audio/tone-fu.m4a" && !p.paused && p.on === 1, p);

  await ev(`location.hash = "#laer"; 1`); await sleep(250);
  p = await ev(player);
  check(`${tagA} · leaving the question stops the audio`, p.paused === true && p.on === 0, p);

  // "Vis modelsvar" moves to step 2: the answer recording is never started
  await open("#q/2018s-A-1A");
  await ev(`document.querySelector("#s1 .card .au").click(); 1`); await sleep(150);
  await clickText("Vis modelsvar");
  await sleep(250);
  p = await ev(player);
  check(`${tagA} · after "Vis modelsvar" the answer clip is paused (step 2 has its button, not playback)`, p.paused === true && p.on === 0 && (await ev(`location.hash`)) === "#q/2018s-A-1A/2", p);
  const ansBtn = await buttons("#s2 .au");
  check(`${tagA} · answer button "Hør svaret fra optagelsen" in the model answer card`, ansBtn.length === 1 && !ansBtn[0].tts && ansBtn[0].label.includes("Hør svaret fra optagelsen"), ansBtn);

  // no clip → no answer button; no clip → the browser voice (or nothing when the device has no Danish voice)
  await open("#q/2018s-A-1B/2");
  check(`${tagA} · no answer clip → no answer button`, (await buttons("#s2 .au")).length === 0);
  await open("#q/2018s-B-1A");
  const q18 = await buttons("#s1 .card .au");
  check(`${tagA} · no question clip → browser voice or no button`, q18.every(x => x.tts) && q18.length <= 1, q18);
  check(`${tagA} · no question clip → the answer clip is still offered`, (await buttons("#s2 .au")).length === 1);
  await open("#q/2019v-B-1A");
  const q19 = await buttons("#s1 .card .au"), a19 = await buttons("#s2 .au");
  check(`${tagA} · topic without any clip: browser-voice buttons only, no answer button`, q19.every(x => x.tts) && a19.length === 0, { q19, a19 });
  check(`${tagA} · no empty buttons anywhere`, await ev(`[...document.querySelectorAll(".au")].every(b => b.textContent.trim().length > 0)`) === true);

  // layout: desktop and 375 px, light and dark
  for (const [width, dark] of [[1280, false], [1280, true], [375, false], [375, true]]) {
    await setViewport(width, dark);
    await open("#q/2018s-A-1A");
    const nm = `recordings-${width}-${dark ? "dark" : "light"}`;
    check(`${tagA} · ${nm}: no horizontal scroll`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`) === true);
    await shotFull(nm);
    await open("#q/2018s-A-1A/3");
    await shotFull(nm + "-step3");
  }
  await setViewport(1280, false);
  check(`${tagA} · no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
}

// ── Fri samtale (PLAN-8 step 7): one click moves 1A → follow-up → 1B with the right clip; the answer never plays; the switch
//    off means no autoplay; a key press advances once; leaving the route stops audio; the run reaches the end screen ──
{
  const tagS = "samtale";
  const errorsBefore = consoleErrors.length;
  const AUDIO = `document.querySelector("body > audio")`;
  const player = `(() => { const a = ${AUDIO}; return { paused: a.paused, src: a.getAttribute("src") || "", on: document.querySelectorAll(".au.on").length }; })()`;
  const heads = () => ev(`[...document.querySelectorAll(".sam-step")].map(s => ({ n: s.dataset.n, cls: s.className, h: s.querySelector("h3").textContent.trim() }))`);
  const clickGo = () => ev(`(() => { const b = document.querySelector(".samgo"); if (!b) return false; b.click(); return true; })()`);
  await setViewport(1280, false);

  // switch on (default): the start screen has no audio; Start plays the first question
  await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "1"); } catch (e) {} 1`);
  await open("#samtale/2018s-A");
  check(`${tagS} · start screen: switch on, Start button, nothing plays yet`, await ev(`document.querySelector(".samcb").checked === true && !!document.querySelector(".samstart")`) === true && (await ev(player)).paused === true);
  await ev(`document.querySelector(".samstart").click(); 1`); await sleep(300);
  let p = await ev(player), hs = await heads();
  check(`${tagS} · Start: first step is 1A and its question plays`, hs.length === 1 && /1A/.test(hs[0].h) && p.src === "oral/audio/tone-q.m4a" && !p.paused, { hs, p });
  check(`${tagS} · the current step's answer is not shown yet`, await ev(`!document.querySelector(".sam-step.now .card.v2")`) === true);
  check(`${tagS} · the current 1A step offers "Vis modelsvar" (it has an answer)`, await ev(`/Vis modelsvar/.test(document.querySelector(".samgo").textContent)`) === true);

  // one click: reveal 1A (its answer is shown, never played), append the follow-up and play it
  await clickGo(); await sleep(300);
  hs = await heads(); p = await ev(player);
  check(`${tagS} · one click: 1A shows its answer and the follow-up is appended`, hs.length === 2 && /1A/.test(hs[0].h) && /Opfølgning/.test(hs[1].h) && hs[0].cls.includes("done"), hs);
  check(`${tagS} · one click plays the follow-up clip, the answer clip is never requested`, p.src === "oral/audio/tone-fu.m4a" && !p.paused && p.src !== "oral/audio/tone-a.m4a", p);
  check(`${tagS} · the answer section has its answer button, not playback`, await ev(`!!document.querySelector('.sam-step[data-n="0"] .card.v2 .au')`) === true);

  // the next click: the follow-up has an answer only in the data; then 1B is appended and its question plays
  await clickGo(); await sleep(300);
  hs = await heads(); p = await ev(player);
  check(`${tagS} · next click: 1B is the new step and its question clip plays`, hs.length === 3 && /1B/.test(hs[2].h) && p.src === "oral/audio/tone-q.m4a" && !p.paused, { hs, p });

  // a Space press (target: the page) advances exactly once; the replay button is not a step
  await ev(`document.activeElement && document.activeElement.blur && document.activeElement.blur(); 1`);
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); 1`); await sleep(250);
  hs = await heads();
  check(`${tagS} · Space advances exactly once`, hs.length === 4, hs.map(x => x.h));

  // R on a step without a clip (1B follow-up in the fixture) does nothing and does not advance
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); 1`); await sleep(200);
  check(`${tagS} · R on a step with no clip: nothing plays, the run does not move`, (await heads()).length === 4 && (await ev(player)).paused === true);
  // R on a step with a clip (the first question, after a fresh Start) replays it from the start
  await open("#samtale/2018s-A");
  await ev(`document.querySelector(".samstart").click(); 1`); await sleep(250);
  await ev(`document.querySelector(".samcb") && (document.querySelector(".samcb").checked = true); 1`);
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); 1`); await sleep(200);
  p = await ev(player);
  check(`${tagS} · R replays the current question clip`, p.src === "oral/audio/tone-q.m4a" && !p.paused && p.on === 1, p);

  // a running topic, then another topic: the new start screen must not carry the old run
  await open("#samtale/2018s-A");
  await ev(`document.querySelector(".samstart").click(); 1`); await sleep(150);
  await ev(`location.hash = "#samtale/2019v-B"; 1`); await sleep(250);
  check(`${tagS} · a different topic opens a clean start screen (no old run)`, await ev(`!!document.querySelector(".samstart") && document.querySelectorAll(".sam-step").length === 0`) === true);

  // leaving the route stops audio and clears the run
  await ev(`location.hash = "#laer"; 1`); await sleep(250);
  p = await ev(player);
  check(`${tagS} · leaving the route stops audio`, p.paused === true && p.on === 0, p);
  check(`${tagS} · after leaving, Space does nothing on Lær`, await ev(`(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); return location.hash; })()`) === "#laer");

  // switch off: no autoplay; the next question stays silent
  await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "0"); } catch (e) {} 1`);
  await open("#samtale/2018s-A");
  await ev(`document.querySelector(".samstart").click(); 1`); await sleep(300);
  p = await ev(player);
  check(`${tagS} · switch off: Start does not play the question`, p.paused === true && p.on === 0, p);
  await clickGo(); await sleep(300);
  p = await ev(player);
  check(`${tagS} · switch off: the follow-up does not play either`, p.paused === true && p.on === 0, p);
  await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "1"); } catch (e) {} 1`);
  await ev(`location.hash = "#laer"; 1`); await sleep(150);

  // a 1B step with no answer shows "Næste spørgsmål" (no reveal) and never throws
  await open("#samtale/2018s-A");
  await ev(`document.querySelector(".samstart").click(); 1`); await sleep(200);
  await clickGo(); await sleep(150); await clickGo(); await sleep(150);   // 1A, fu, now 1B
  check(`${tagS} · 1B (has a model answer) offers "Vis modelsvar"`, await ev(`!!document.querySelector(".samgo") && /Vis modelsvar/.test(document.querySelector(".samgo").textContent)`) === true);

  // run to the end: every button click moves on; the end screen lists the main questions with their rating buttons
  for (let i = 0; i < 40 && !(await ev(`!!document.querySelector(".sam-end")`)); i++) { await clickGo(); await sleep(60); }
  check(`${tagS} · the run reaches the end screen`, await ev(`!!document.querySelector(".sam-end")`) === true);
  check(`${tagS} · end screen: rating buttons for the main questions`, await ev(`document.querySelectorAll(".sam-rate .ratebtn").length === 9`) === true, await ev(`document.querySelectorAll(".sam-rate .ratebtn").length`));
  check(`${tagS} · no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));

  // entry points: a Fri samtale link on each topic row in Lær, in the question header, and the blend link
  await open("#laer");
  check(`${tagS} · Lær: a Fri samtale link under each topic row`, await ev(`document.querySelectorAll(".trow-wrap .samlink").length > 0`) === true);
  await open("#q/2018s-A-1A");
  check(`${tagS} · question header: Fri samtale link`, await ev(`!!document.querySelector(".qtop .samlink")`) === true);
  await open("#laer");
  check(`${tagS} · Lær: blend entry`, await ev(`!!document.querySelector("a.samblend")`) === true);
  await open("#samtale/blandet"); await sleep(200);
  check(`${tagS} · #samtale/blandet resolves to a topic start screen`, /^#samtale\/[0-9]{4}[sv]-[ABC]$/.test(await ev(`location.hash`)), await ev(`location.hash`));

  // layout: desktop and 375 px, light and dark (start screen and a running step)
  for (const [width, dark] of [[1280, false], [1280, true], [375, false], [375, true]]) {
    await setViewport(width, dark);
    const nm = `samtale-${width}-${dark ? "dark" : "light"}`;
    await open("#samtale/2018s-A");
    check(`${tagS} · ${nm}: no horizontal scroll (start)`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`) === true);
    await shotFull(nm + "-start");
    await ev(`document.querySelector(".samstart").click(); 1`); await sleep(250);
    await clickGo(); await sleep(250);
    check(`${tagS} · ${nm}: no horizontal scroll (running)`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`) === true);
    await shotFull(nm + "-run");
  }
  await setViewport(1280, false);
  await ev(`location.hash = "#laer"; 1`); await sleep(150);
  check(`${tagS} · no console errors (layout)`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
  await ev(`try { localStorage.removeItem("pd3.oral.samtale.read"); } catch (e) {} 1`);
}

// ── Lyt først (PD3-1): the question plays first with its text hidden; three choices; right / wrong with key words; then the text.
//    Runs on the fixture build (clips: 2018s-A-1A q+fu+a, 2018s-A-1B q only, 2018s-B-1A a only, 2019v-A-* nothing, 2022v-A-* and 2021v-A-1A q+a for Lyt; Billeder words for 2018s-A-1A).
//    On the real build the block prints one "skip" line and does not run (its timing and clips are the fixture's), so the real build shows only the older known failures. ──
if (await ev(`((window.ORAL.audio || {})["2018s-A-1A"] || {}).q === "oral/audio/tone-q.m4a"`) !== true) {
  console.log("skip lyt først: needs the fixture build (README, Mundtlig)");
} else {
  const tagL = "lyt først";
  const errorsBefore = consoleErrors.length;
  const LFKEY = "pd3-oral:lytforst:v1";
  const AUDIO = `document.querySelector("body > audio")`;
  const player = `(() => { const a = ${AUDIO}; return { paused: a.paused, src: a.getAttribute("src") || "", t: a.currentTime, on: document.querySelectorAll(".au.on").length }; })()`;
  const vis = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
    const r = e.getBoundingClientRect(), c = getComputedStyle(e); return c.display !== "none" && c.visibility !== "hidden" && r.width > 0 && r.height > 0; })()`);
  const text = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.trim() : null; })()`);
  const num = sel => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const keys = () => ev(`[...document.querySelectorAll(".lfopt")].map(b => b.dataset.key).sort().join(",")`);
  const click = sel => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
  const flip = async () => { await click(".langbtn"); await sleep(250); };
  const toggleEn = async () => { await click("#enToggle"); await sleep(200); };
  const lfKey = () => ev(`localStorage.getItem(${JSON.stringify(LFKEY)})`);
  const aria = sel => ev(`(document.querySelector(${JSON.stringify(sel)}) || { getAttribute: () => null }).getAttribute("aria-label")`);
  const Q1A = "2018s-A-1A", Q1B = "2018s-A-1B", Q2 = "2018s-A-2";
  const ALL3 = [Q1A, Q1B, Q2].sort().join(",");
  const play1 = async (sel = ".lfplay") => { await click(sel); await sleep(300); };
  // play and wait for the first playback to END: the choices only come then (fixture tones last 2 s and 1.5 s)
  const heard = async (sel = ".lfplay") => { await play1(sel); await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100); };
  // Lær step 1 at "L0" / "L1" (after one play) / "L2" (after a pick), with the switch on
  const toL1 = async (hash = "#q/" + Q1A) => { await open(hash); await heard(); };
  const stub = async src => (await send("Page.addScriptToEvaluateOnNewDocument", { source: src })).result.identifier;
  const unstub = id => send("Page.removeScriptToEvaluateOnNewDocument", { identifier: id });

  // ── L1 · default (key removed) = on: the text is hidden, nothing plays ──
  await setViewport(1280, false, "da", undefined, null);
  await open("#q/" + Q1A);
  check(`${tagL} · L1: default on: "Afspil spørgsmålet" button, text hidden, no choices, no "Vis modelsvar", nothing playing`,
    /Afspil spørgsmålet/.test(await text(".lfplay") || "") && !(await vis("#s1 .qtext")) && (await num(".lfopt")) === 0 && !(await vis(".actionbar button.go"))
    && (await ev(player)).paused === true && (await ev(player)).src === "" && (await ev(`!!document.querySelector(".lfcb") && document.querySelector(".lfcb").checked`)) === true,
    { play: await text(".lfplay"), qtext: await vis("#s1 .qtext"), opts: await num(".lfopt"), go: await vis(".actionbar button.go"), p: await ev(player) });
  check(`${tagL} · L1: the question's English line, the type card and the "say" line are hidden too`,
    !(await vis("#s1 .qtext .en")) && !(await vis("#s1 .typecard")) && !(await vis("#s1 .say")) && (await text("#s1 .sh h3")).startsWith("Lyt til spørgsmålet"), await text("#s1 .sh h3"));
  check(`${tagL} · L1: the old "Hør spørgsmålet" button is not there (the Lyt først button replaces it)`, (await num("#s1 .card .au")) === 1 && (await num("#s1 .card .au.lfplay")) === 1);

  // ── L2 · first play: the choices come when the playback ENDS, never while the voice still reads the question ──
  await play1();
  let p = await ev(player);
  check(`${tagL} · L2: while the clip plays: count 1, no choices, text still hidden, the button still reads "Afspil spørgsmålet" with its play icon`,
    !p.paused && (await text(".lfcount")) === "Afspillet 1 gangPlayed once" && (await num(".lfopt")) === 0 && (await num(".lfask")) === 0 && !(await vis("#s1 .qtext")) && /Afspil spørgsmålet/.test(await text(".lfplay"))
    && await ev(`getComputedStyle(document.querySelector(".lfplay .i-play")).display !== "none" && getComputedStyle(document.querySelector(".lfplay .i-pause")).display === "none"`) === true, { p });
  await play1();
  check(`${tagL} · L2: a restart during the first playback is not an end: count 2, still no choices`, (await text(".lfcount")) === "Afspillet 2 gangePlayed 2 times" && (await num(".lfopt")) === 0 && /Afspil spørgsmålet/.test(await text(".lfplay")));
  await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
  p = await ev(player);
  check(`${tagL} · L2: after the playback ended the player is paused and the choices are there`, p.paused === true && (await num(".lfopt")) === 3, p);
  await open("#q/" + Q1A);
  await play1();
  await ev(`(() => { const a = document.querySelector("body > audio"); a.dispatchEvent(new Event("error")); return 1; })()`); await sleep(150);
  check(`${tagL} · L2: a playback that stops early (here: an audio error) also brings the choices`, (await num(".lfopt")) === 3);
  await open("#q/" + Q1A);
  await heard();
  p = await ev(player);
  check(`${tagL} · L2: a tap plays the recording (tone-q), after it the button reads "Hør igen", "Afspillet 1 gang", three choices`,
    p.src === "oral/audio/tone-q.m4a" && /Hør igen/.test(await text(".lfplay")) && (await text(".lfcount")) === "Afspillet 1 gangPlayed once"
    && (await num(".lfopt")) === 3 && (await keys()) === ALL3, { p, label: await text(".lfplay"), count: await text(".lfcount"), keys: await keys() });
  check(`${tagL} · L2: each choice has a Danish line and a small English line`, await ev(`[...document.querySelectorAll(".lfopt")].every(b => b.querySelector(".da").textContent.length > 10 && b.querySelector(".en").textContent.length > 10)`) === true);
  check(`${tagL} · L2: the text stays hidden until a pick`, !(await vis("#s1 .qtext")) && !(await vis(".actionbar button.go")));

  // ── L3 · replay ──
  await play1();
  p = await ev(player);
  check(`${tagL} · L3: a second tap restarts the clip from the start and counts "Afspillet 2 gange"`, !p.paused && p.t < 1 && (await text(".lfcount")) === "Afspillet 2 gangePlayed 2 times", { p, count: await text(".lfcount") });

  // ── L4a · language button and "Skjul engelsk" before the first play ──
  await open("#q/" + Q1A);
  const h0 = await hashNow();
  await flip();
  check(`${tagL} · L4a: language button before the first play: hash, hidden text and the missing choices stay, button aria-label in English`,
    (await hashNow()) === h0 && !(await vis("#s1 .qtext")) && (await num(".lfopt")) === 0 && (await aria(".lfplay")).startsWith("Play the question"), { h: await hashNow(), a: await aria(".lfplay") });
  await flip();
  check(`${tagL} · L4a: and back to Danish`, (await aria(".lfplay")).startsWith("Afspil spørgsmålet") && (await hashNow()) === h0, await aria(".lfplay"));
  await toggleEn();
  check(`${tagL} · L4a: "Skjul engelsk" before the first play: nothing moves`, (await hashNow()) === h0 && !(await vis("#s1 .qtext")) && (await num(".lfopt")) === 0 && !(await vis(".lfplay .en")));
  await toggleEn();
  check(`${tagL} · L4a: "Vis engelsk" again`, await vis(".lfplay .en"));

  // ── L4 · the same at L1 ──
  await toL1();
  const before = { h: await hashNow(), c: await text(".lfcount"), k: await keys(), q: await vis("#s1 .qtext") };
  await flip();
  check(`${tagL} · L4: language button at L1: hash, count, choices and the hidden text stay; aria-label in English`,
    (await hashNow()) === before.h && (await text(".lfcount")) === before.c && (await keys()) === before.k && (await vis("#s1 .qtext")) === false && (await aria(".lfplay")).startsWith("Listen again"), { a: await aria(".lfplay") });
  await flip();
  check(`${tagL} · L4: and back to Danish: the button label reads "Hør igen" first`, (await aria(".lfplay")).startsWith("Hør igen"), await aria(".lfplay"));
  await toggleEn();
  check(`${tagL} · L4: "Skjul engelsk" at L1: the English lines of the choices go, the state stays`,
    !(await vis(".lfopt .en")) && (await keys()) === before.k && (await text(".lfcount")).startsWith("Afspillet 1 gang") && (await hashNow()) === before.h);
  await toggleEn();

  // ── L5 · a wrong pick ──
  await toL1();
  await click(`.lfopt[data-key="${Q1B}"]`); await sleep(250);
  const wrong = await ev(`({
    disabled: [...document.querySelectorAll(".lfopt")].every(b => b.disabled),
    no: [...document.querySelectorAll(".lfopt.no")].map(b => b.dataset.key + ":" + b.getAttribute("aria-pressed")),
    ok: [...document.querySelectorAll(".lfopt.ok")].map(b => b.dataset.key),
    marks: document.querySelectorAll(".lfopt .lfmark svg").length,
    verdict: (document.querySelector(".lfverdict") || { textContent: "" }).textContent,
    why: (document.querySelector(".lfwhy .da") || { textContent: "" }).textContent,
    pick: (document.querySelector(".lfpick .da") || { textContent: "" }).textContent,
    marksInText: document.querySelectorAll("#s1 .qtext mark.bkw").length })`);
  check(`${tagL} · L5: wrong pick: choices disabled, the pick is ✗ and pressed, the right one ✓, "Ikke helt"`,
    wrong.disabled && wrong.no.join() === `${Q1B}:true` && wrong.ok.join() === Q1A && wrong.marks === 2 && /^Ikke helt/.test(wrong.verdict), wrong);
  check(`${tagL} · L5: key words listed ("frivilligt ulønnet arbejde" is in 1B too, so it is left out) and the pick's own words`,
    wrong.why === "Lyt efter nøgleordene: bruger tid på · har travlt med" && /pension/.test(wrong.pick), wrong);
  check(`${tagL} · L5: after the pick the question text, its marked key words, the type card and "Vis modelsvar" appear`,
    (await vis("#s1 .qtext")) && wrong.marksInText >= 1 && (await vis("#s1 .typecard")) && (await vis("#s1 .say")) && /Vis modelsvar/.test(await text(".actionbar button.go")) && (await vis(".actionbar button.go")));
  const offChoice = await ev(`(() => { const b = document.querySelector(".lfopt:disabled:not(.ok):not(.no)");
    const rgb = c => c.match(/[\\d.]+/g).map(Number), lum = c => rgb(c).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
    let bg = b; while (bg && /rgba\\(.*, 0\\)/.test(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
    const y = lum(getComputedStyle(bg).backgroundColor);
    return { opacity: getComputedStyle(b).opacity, ratios: [...b.querySelectorAll(".da, .en")].map(e => { const x = lum(getComputedStyle(e).color); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }) }; })()`);
  check(`${tagL} · L5: the unpicked, unmarked choice stays readable (opacity 1, contrast ≥ 4.5)`, !!offChoice && offChoice.opacity === "1" && offChoice.ratios.length > 0 && offChoice.ratios.every(r => r >= 4.5), offChoice);
  check(`${tagL} · L5: the verdict has focus (Lær)`, await ev(`document.activeElement === document.querySelector(".lfverdict")`) === true);
  check(`${tagL} · L5: the play button is still there ("Hør igen")`, /Hør igen/.test(await text(".lfplay")));

  // ── L6 · language button at L2, then "Vis modelsvar" ──
  const l2 = { h: await hashNow(), v: await text(".lfverdict .lfres .da"), m: await num("#s1 mark.bkw"), pick: await ev(`document.querySelector(".lfopt.no").dataset.key`), ok: await num(".lfopt.ok") };
  await flip();
  check(`${tagL} · L6: language button at L2: hash, pick, marks and verdict stay`,
    (await hashNow()) === l2.h && (await text(".lfverdict .lfres .da")) === l2.v && (await num("#s1 mark.bkw")) === l2.m && (await ev(`document.querySelector(".lfopt.no").dataset.key`)) === l2.pick && (await num(".lfopt.ok")) === l2.ok);
  await flip();
  await clickText("Vis modelsvar"); await sleep(300);
  check(`${tagL} · L6: "Vis modelsvar" goes to step 2; step 1 keeps its text and the answered block`,
    (await hashNow()) === `#q/${Q1A}/2` && (await vis("#s1 .qtext")) && (await num("#s1 .lfopt.ok")) === 1 && (await num("#s1 .lfopt:not(:disabled)")) === 0 && (await num("#s1 mark.bkw")) >= 1, { h: await hashNow() });

  // ── L7 · a right pick on 1B ──
  await toL1("#q/" + Q1B);
  await click(`.lfopt[data-key="${Q1B}"]`); await sleep(250);
  check(`${tagL} · L7: right pick on 1B: "Rigtigt", key words name "pension"`, /^Rigtigt/.test(await text(".lfverdict")) && /pension/.test(await text(".lfwhy .da")) && (await num(".lfpick")) === 0 && !/null/.test(await text(".lfverdict")), await text(".lfverdict"));

  // ── L8 · stage 2 on a fresh load ──
  await open("#q/" + Q1B + "/2");
  check(`${tagL} · L8: fresh #q/…/2: step 1 shows the text, no choices, no block`, (await vis("#s1 .qtext")) && (await num(".lfopt")) === 0 && (await num(".lf")) === 0);

  // ── L9b · fresh stage 4 ──
  await open("#q/" + Q1A + "/4");
  check(`${tagL} · L9b: fresh #q/…/4: the follow-up is shown plainly, no choices anywhere`, (await vis("#s3 .fuq")) && (await vis("#s3 .fua")) && (await num(".lfopt")) === 0 && (await num(".lf")) === 0);

  // ── L9 · the follow-up in step 3 ──
  await open("#q/" + Q1A + "/3");
  check(`${tagL} · L9: step 3: the follow-up question and its answer are hidden, "Afspil opfølgningen" is offered`,
    !(await vis("#s3 .fuq")) && !(await vis("#s3 .fua")) && /Afspil opfølgningen/.test(await text("#s3 .lfplay") || ""), await text("#s3 .lfplay"));
  await play1("#s3 .lfplay");
  p = await ev(player);
  check(`${tagL} · L9: while the follow-up clip plays there are no choices yet`, !p.paused && p.src === "oral/audio/tone-fu.m4a" && (await num(".lfopt")) === 0 && !(await vis("#s3 .fuq")));
  await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
  check(`${tagL} · L9: after it the three follow-up choices appear`, p.src === "oral/audio/tone-fu.m4a" && (await keys()) === [Q1A, Q1B, Q2].map(x => x + "#fu0").sort().join(","), { p, keys: await keys() });
  await click(`.lfopt[data-key="${Q1A}#fu0"]`); await sleep(250);
  check(`${tagL} · L9: right pick: the follow-up shows with a marked key word and its answer`,
    (await vis("#s3 .fuq")) && (await num("#s3 .fuq mark.bkw")) >= 1 && (await vis("#s3 .fua")) && /^Rigtigt/.test(await text("#s3 .lfverdict")) && !/null/.test(await text("#s3 .lfverdict")));

  // ── L10 · the switch in step 1 ──
  await open("#q/" + Q1A);
  await play1();
  await click(".lfcb"); await sleep(300);
  p = await ev(player);
  check(`${tagL} · L10: switching off stops the clip, writes "0", shows the text and the old "Hør spørgsmålet" button, no Lyt først block`,
    p.paused && p.on === 0 && (await lfKey()) === "0" && (await vis("#s1 .qtext")) && (await num("#s1 .lf")) === 0 && /Hør spørgsmålet/.test(await text("#s1 .card .au") || "") && (await num(".lfcb:checked")) === 0, { p, key: await lfKey() });
  await open("#q/" + Q1A);
  check(`${tagL} · L10: after a reload it is still off`, (await vis("#s1 .qtext")) && (await num(".lf")) === 0 && (await lfKey()) === "0");
  await click(".lfcb"); await sleep(250);
  check(`${tagL} · L10: switching on again writes "1" and hides the text`, (await lfKey()) === "1" && !(await vis("#s1 .qtext")) && (await num("#s1 .lf")) === 1);
  await open("#q/" + Q1A);
  check(`${tagL} · L10: after a reload it is still on (text hidden)`, !(await vis("#s1 .qtext")) && (await vis(".lfplay")));
  check(`${tagL} · L10: an odd stored value counts as on`, await (async () => { await ev(`localStorage.setItem(${JSON.stringify(LFKEY)}, "banan"); 1`); await open("#q/" + Q1A); return (await num("#s1 .lf")) === 1; })());
  await setViewport(1280, false, "da", undefined, null);

  // ── L11 · the Lær start card ──
  await open("#laer");
  check(`${tagL} · L11: start card with the switch on: no question text, the "Lyt først" hint instead`, (await num(".next .qtext")) === 0 && /Lyt først: du ser spørgsmålet/.test(await text(".next .body > p.hint") || ""), await text(".next .body > p.hint"));
  await setViewport(1280, false, "da", undefined, "0");
  await open("#laer");
  check(`${tagL} · L11: with the switch off the start card shows the question as before`, (await num(".next .qtext")) === 1);
  await setViewport(1280, false, "da", undefined, "1");

  // ── L12 · no sound on the device (no recording, no Danish voice) ──
  const NOA = `try { speechSynthesis.getVoices = () => [{ lang: "en-US", name: "X" }]; } catch (e) {}`;
  let sid = await stub(NOA);
  await open("#q/2019v-A-1A");
  check(`${tagL} · L12: no Danish voice, no clip: the text is shown at once with the note, no choices, "Vis modelsvar" there`,
    (await vis("#s1 .qtext")) && /^Ingen lyd på denne enhed – læs spørgsmålet i stedet\./.test(await text("#s1 .lfnote") || "") && (await num(".lfopt")) === 0 && (await num(".lfplay")) === 0 && (await vis(".actionbar button.go")) && (await vis("#s1 .typecard")),
    { note: await text("#s1 .lfnote") });
  await open("#q/2019v-A-1A/3");
  check(`${tagL} · L12: the follow-up the same`, (await vis("#s3 .fuq")) && (await vis("#s3 .fua")) && (await num("#s3 .lfnote")) === 1 && (await num(".lfopt")) === 0);
  await open("#samtale/2019v-A");
  await click(".samstart"); await sleep(300);
  check(`${tagL} · L12: Fri samtale: the step text, the note and the step button are shown`, (await vis(".sam-step.now .qtext")) && (await num(".sam-step.now .lfnote")) === 1 && (await vis(".samgo")) && (await num(".lfopt")) === 0);
  await unstub(sid);
  const WAIT = `try { speechSynthesis.getVoices = () => []; } catch (e) {}`;
  sid = await stub(WAIT);
  await open("#q/2019v-A-1A");
  check(`${tagL} · L12: voice list still empty: the block waits (button there, text hidden)`, (await vis(".lfplay")) && !(await vis("#s1 .qtext")));
  await sleep(2600);
  check(`${tagL} · L12: after 2.5 s without a voice the question is shown in place: text, note, "Vis modelsvar", no play button`,
    (await vis("#s1 .qtext")) && (await vis("#s1 .lfnote")) && (await num(".lfplay")) === 0 && (await vis(".actionbar button.go")) && /Vis modelsvar/.test(await text(".actionbar button.go")) && (await text("#s1 .sh h3")).startsWith("Læs spørgsmålet"));
  await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "1"); } catch (e) {} 1`);
  await open("#samtale/2019v-A");
  await click(".samstart"); await sleep(300);
  check(`${tagL} · L12: Fri samtale with "Læs spørgsmål højt" and an empty voice list: falls back at once (prompt, note, step button)`,
    (await vis(".sam-step.now .qtext")) && (await vis(".sam-step.now .lfnote")) && (await vis(".samgo")) && (await num(".lfopt")) === 0);
  await unstub(sid);
  await open("#laer");

  // ── L13 · a Danish browser voice stands in for a missing recording ──
  sid = await stub(`try { window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    window.__spoken = []; speechSynthesis.getVoices = () => [{ lang: "da-DK", name: "Fake" }];
    speechSynthesis.speak = u => { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 50); }; } catch (e) {}`);
  await open("#q/2018s-B-1A");
  check(`${tagL} · L13: Danish voice, no clip: the play button is there, the text hidden`, (await vis(".lfplay")) && !(await vis("#s1 .qtext")) && /computervoice/.test(await text(".lfplay .au-mark") || ""));
  await play1();
  const spoken = await ev(`window.__spoken`), want = await ev(`(() => { const q = window.ORAL.questions.find(x => x.id === "2018s-B-1A"); return [q.intro, q.question].filter(Boolean).join(" "); })()`);
  check(`${tagL} · L13: a tap speaks the question text (intro + question) with the browser voice, counts 1, shows the choices`,
    spoken.length === 1 && spoken[0] === want && /^Afspillet 1 gang/.test(await text(".lfcount")) && (await num(".lfopt")) === 3, { spoken, want });
  await unstub(sid);

  // ── L14 · Fri samtale ──
  await setViewport(1280, false, "da", undefined, "1");
  await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "1"); } catch (e) {} 1`);
  await open("#samtale/2018s-A");
  check(`${tagL} · L14: start screen has the Lyt først switch under "Læs spørgsmål højt" (on)`, await ev(`(() => { const l = document.querySelector(".lfcb"); return !!l && l.checked && l.className !== "samcb" && !!document.querySelector(".samcb"); })()`) === true);
  await click(".samstart"); await sleep(350);
  p = await ev(player);
  check(`${tagL} · L14: Start with "Læs spørgsmål højt": the question plays (counts 1), no choices while it plays, the prompt and the step button wait`,
    !p.paused && p.src === "oral/audio/tone-q.m4a" && (await text(".sam-step.now .lfcount")) === "Afspillet 1 gangPlayed once" && !(await vis(".sam-step.now .qtext")) && !(await vis(".samgo")) && (await num(".lfopt")) === 0, { p });
  check(`${tagL} · L14: while nothing is picked, focus is on the step itself, not on a button`, await ev(`document.activeElement === document.querySelector(".sam-step.now")`) === true);
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); 1`); await sleep(250);
  check(`${tagL} · L14: Space and Enter do nothing before the pick`, (await num(".sam-step")) === 1);
  await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
  check(`${tagL} · L14: after the clip ended the three choices and the line "Vælg først, hvad der blev spurgt om." are there`, (await num(".lfopt")) === 3 && /^Vælg først, hvad der blev spurgt om\./.test(await text(".lfpickfirst") || ""));
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); 1`); await sleep(200);
  check(`${tagL} · L14: Space still does nothing with the choices shown`, (await num(".sam-step")) === 1 && !(await vis(".samgo")));
  // L14b · language button after one play
  const f0 = { h: await hashNow(), c: await text(".sam-step.now .lfcount"), k: await keys() };
  await flip();
  check(`${tagL} · L14b: language button in a Fri samtale step: hash, count, choices unchanged, the step button still hidden`,
    (await hashNow()) === f0.h && (await text(".sam-step.now .lfcount")) === f0.c && (await keys()) === f0.k && !(await vis(".samgo")));
  await flip();
  await click(`.lfopt[data-key="${Q1A}"]`); await sleep(250);
  check(`${tagL} · L14: the right pick shows the prompt with a marked key word and "Vis modelsvar", which has focus`,
    (await vis(".sam-step.now .qtext")) && (await num(".sam-step.now .qtext mark.bkw")) >= 1 && /Vis modelsvar/.test(await text(".samgo")) && (await ev(`document.activeElement === document.querySelector(".samgo")`)) === true
    && !/null/.test(await text(".sam-step.now .lfverdict")) && (await num(".lfpickfirst")) === 0);
  await click(".samgo"); await sleep(350);
  p = await ev(player);
  check(`${tagL} · L14: the next step is the follow-up: its text waits, its clip plays, count 1, no choices while it plays`,
    !(await vis(".sam-step.now .fuq")) && p.src === "oral/audio/tone-fu.m4a" && !p.paused && (await text(".sam-step.now .lfcount")) === "Afspillet 1 gangPlayed once" && (await num(".lfopt")) === 0, { p });
  await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
  check(`${tagL} · L14: after the follow-up clip ended: three follow-up choices`,
    (await keys()) === [Q1A, Q1B, Q2].map(x => x + "#fu0").sort().join(",") && (await num(".sam-step.done .lf")) === 0, { p, keys: await keys() });
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); 1`); await sleep(300);
  check(`${tagL} · L14: R replays and counts: "Afspillet 2 gange"`, (await text(".sam-step.now .lfcount")) === "Afspillet 2 gangePlayed 2 times" && !(await ev(player)).paused);
  await click(`.lfopt[data-key="${Q1B}#fu0"]`); await sleep(250);
  check(`${tagL} · L14: a wrong pick also reveals the follow-up text and the step button`, (await vis(".sam-step.now .fuq")) && (await vis(".samgo")) && /^Ikke helt/.test(await text(".sam-step.now .lfverdict")));
  // switch read off: the question does not play by itself
  await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "0"); } catch (e) {} 1`);
  await open("#samtale/2018s-A");
  await click(".samstart"); await sleep(300);
  p = await ev(player);
  check(`${tagL} · L14: "Læs spørgsmål højt" off: nothing plays, button "Afspil spørgsmålet", no choices before a tap`, p.paused && p.on === 0 && /Afspil spørgsmålet/.test(await text(".sam-step.now .lfplay")) && (await num(".lfopt")) === 0);
  await ev(`try { localStorage.removeItem("pd3.oral.samtale.read"); } catch (e) {} 1`);

  // L14c · the switch on the start screen
  await open("#samtale/2018s-A");
  await click(".lfcb"); await sleep(150);
  check(`${tagL} · L14c: unchecking the switch on the start screen writes "0"`, (await lfKey()) === "0");
  await click(".samstart"); await sleep(300);
  check(`${tagL} · L14c: Start then runs as today: prompt and step button visible, no Lyt først block`, (await vis(".sam-step.now .qtext")) && (await vis(".samgo")) && (await num(".lf")) === 0);
  await open("#samtale/2018s-A");
  check(`${tagL} · L14c: the start screen shows the switch off`, (await num(".lfcb:checked")) === 0);
  await click(".lfcb"); await sleep(150);
  check(`${tagL} · L14c: checking it again writes "1"`, (await lfKey()) === "1");

  // ── L15 · layout: Lær L0 / L1 / L2, the follow-up, a Fri samtale step before and after the pick; 375 and 1280 px, light and dark ──
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    await setViewport(width, dark, "da", undefined, "1");
    const nm = `lf-${width}-${dark ? "dark" : "light"}`, w = `${tagL} · ${nm}`;
    await open("#q/" + Q1A);
    check(`${w}: L0 has the block, no horizontal scroll`, (await num(".lf")) === 1 && await noHScroll());
    await shotFull(nm + "-L0");
    await heard();
    const hs = await ev(`[...document.querySelectorAll(".lfopt")].map(b => Math.round(b.getBoundingClientRect().height))`);
    check(`${w}: L1 choices are at least 44 px tall, no horizontal scroll`, hs.length === 3 && hs.every(x => x >= 44) && await noHScroll(), hs);
    await shotFull(nm + "-L1");
    await click(`.lfopt[data-key="${Q1B}"]`); await sleep(250);
    check(`${w}: L2 (wrong pick) has the verdict and the text, no horizontal scroll`, (await vis(".lfverdict")) && (await vis("#s1 .qtext")) && await noHScroll());
    await shotFull(nm + "-L2");
    await open("#q/" + Q1A + "/3");
    check(`${w}: follow-up block present before the pick`, (await num("#s3 .lf")) === 1 && await noHScroll());
    await heard("#s3 .lfplay");
    await click(`.lfopt[data-key="${Q1A}#fu0"]`); await sleep(250);
    check(`${w}: follow-up after the pick, no horizontal scroll`, (await vis("#s3 .fuq")) && await noHScroll());
    await shotFull(nm + "-fu");
    await ev(`try { localStorage.setItem("pd3.oral.samtale.read", "0"); } catch (e) {} 1`);
    await open("#samtale/2018s-A");
    await click(".samstart"); await sleep(250);
    check(`${w}: Fri samtale step before the pick`, (await num(".sam-step.now .lf")) === 1 && await noHScroll());
    await heard();
    await shotFull(nm + "-sam-before");
    await click(`.lfopt[data-key="${Q1A}"]`); await sleep(250);
    check(`${w}: Fri samtale step after the pick`, (await vis(".sam-step.now .qtext")) && (await vis(".samgo")) && await noHScroll());
    await shotFull(nm + "-sam-after");
    await ev(`try { localStorage.removeItem("pd3.oral.samtale.read"); } catch (e) {} 1`);
  }
  await setViewport(1280, false);
  await ev(`location.hash = "#laer"; 1`); await sleep(150);
  // ── L17 ──
  check(`${tagL} · no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
}

// ── Rescue phrases (PD3-2): the card "Hvis du ikke forstår spørgsmålet" in Lær (step 1 and the follow-up), Fri samtale and Test; five phrases with a
//    browser-voice speaker each; it lights up ("Nu kan du spørge") when a Lyt først question has been played 3 times; one stored open/closed choice.
//    Runs on BOTH builds (question 2018s-A-1A has a question and a follow-up clip in both); voices are stubbed where it matters. ──
{
  const tagR = "rescue";
  const errorsBefore = consoleErrors.length;
  const RPKEY = "pd3-oral:rescue:v1", Q = "2018s-A-1A";
  // (a no-break space keeps the "…" with the word before it on a phone)
  const PHRASES = ["Undskyld, vil du gentage spørgsmålet?", "Mener du, at\u00a0…?", "Jeg er ikke sikker på, at jeg forstår ordet\u00a0…", "Kan du sige det på en anden måde?", "Må jeg lige tænke et øjeblik?"];
  const AUDIO = `document.querySelector("body > audio")`;
  const player = `(() => { const a = ${AUDIO}; return { paused: a.paused, src: a.getAttribute("src") || "", on: document.querySelectorAll(".au.on").length }; })()`;
  const vis = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
    const r = e.getBoundingClientRect(), c = getComputedStyle(e); return c.display !== "none" && c.visibility !== "hidden" && r.width > 0 && r.height > 0; })()`);
  const text = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.trim() : null; })()`);
  const num = sel => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const click = sel => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
  const tap = async (sel, ms = 300) => { await click(sel); await sleep(ms); };
  const rpKey = () => ev(`localStorage.getItem(${JSON.stringify(RPKEY)})`);
  const setRp = v => ev(v === null ? `localStorage.removeItem(${JSON.stringify(RPKEY)}); 1` : `localStorage.setItem(${JSON.stringify(RPKEY)}, ${JSON.stringify(v)}); 1`);
  const isOpen = sel => ev(`(() => { const d = document.querySelector(${JSON.stringify(sel)}); return d ? d.open : null; })()`);
  const stub = async src => (await send("Page.addScriptToEvaluateOnNewDocument", { source: src })).result.identifier;
  const unstub = id => send("Page.removeScriptToEvaluateOnNewDocument", { identifier: id });
  const setRead = v => ev(v === null ? `localStorage.removeItem("pd3.oral.samtale.read"); 1` : `localStorage.setItem("pd3.oral.samtale.read", ${JSON.stringify(v)}); 1`);
  // AU's "ended" listener calls stop(), which fires the end-of-first-playback watcher on both builds (real recordings last many seconds)
  const endPlay = () => ev('document.querySelector("body > audio").dispatchEvent(new Event("ended")); 1');
  const sendKey = async (key, code, vk, txt) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk, text: txt });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk }); await sleep(200);
  };
  const VOICE = `try { window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    window.__spoken = []; speechSynthesis.getVoices = () => [{ lang: "da-DK", name: "Fake" }];
    speechSynthesis.speak = u => { window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend && u.onend(), 50); }; } catch (e) {}`;
  const startTest = async () => {
    await open("#test");
    await ev(`(async () => { document.querySelector("#tstart").click(); await new Promise(r => setTimeout(r, 250)); return 1; })()`);
    await waitFor(`location.hash === "#test/q" && document.querySelector(".card.tq")`, 4000);
  };
  const startSam = async () => { await open("#samtale/2018s-A"); await click(".samstart"); await sleep(350); };
  await setRp(null);

  // ── R1 · Lær step 1, switch on: one open card right after the question card, five phrases with English, tips and the AI tag ──
  await setViewport(1280, false, "da", undefined, "1");
  await open("#q/" + Q);
  const r1 = await ev(`(() => { const all = [...document.querySelectorAll("#s1 details.rp")], rp = all[0]; if (!rp) return { n: 0 };
    const prev = rp.previousElementSibling, items = [...rp.querySelectorAll("li.rpi")], t = (li, s) => (li.querySelector(s) || {}).textContent || "";
    return { n: all.length, open: rp.open, after: !!prev && prev.matches(".card") && rp.parentElement.parentElement.id === "s1",
      head: rp.querySelector("summary.rphead").textContent.trim(), headEn: !!rp.querySelector("summary .en"), count: items.length,
      das: items.map(li => t(li, ".rpda .da")), ens: items.map(li => t(li, ".rpda .en").length > 0), tipDa: items.map(li => t(li, ".rptip .da").length > 0),
      tipEn: items.map(li => t(li, ".rptip .en").length > 0), ai: items.map(li => !!li.querySelector(".rptip .ai")), tip2: t(items[1], ".rptip .da"), nCard: document.querySelectorAll("#s1 .card .rp").length,
      gap: Math.round(rp.querySelector(".rplist").getBoundingClientRect().top - rp.querySelector(":scope > .hint").getBoundingClientRect().bottom) }; })()`);
  check(`${tagR} · R1: Lær step 1 (switch on): one open card directly after the question card, "Hvis du ikke forstår spørgsmålet" with an English line`,
    r1.n === 1 && r1.open === true && r1.after === true && r1.nCard === 0 && r1.head.startsWith("Hvis du ikke forstår spørgsmålet") && r1.headEn === true, r1);
  check(`${tagR} · R1: five phrases in order, each with English, a construction tip (Danish + English) and the AI tag`,
    r1.count === 5 && JSON.stringify(r1.das) === JSON.stringify(PHRASES) && r1.ens.every(Boolean) && r1.tipDa.every(Boolean) && r1.tipEn.every(Boolean) && r1.ai.every(Boolean), r1);
  check(`${tagR} · R1: the intro line and the first phrase are at least 12 px apart (the intro is a block, so its margin works)`, r1.gap >= 12, r1.gap);
  check(`${tagR} · R1: the tip of "Mener du, at …?" starts "Mener du, at + subjekt + verbum"`, (r1.tip2 || "").startsWith("Mener du, at + subjekt + verbum"), r1.tip2);

  // ── R2 · the card in every Lær state: switch off, and a stage past 1 ──
  await setViewport(1280, false, "da", undefined, "0");
  await open("#q/" + Q);
  check(`${tagR} · R2: Lær step 1 with the switch off: one card`, (await num("#s1 .rp")) === 1 && (await num("#s1 .card + details.rp")) === 1);
  await setViewport(1280, false, "da", undefined, "1");
  await open("#q/" + Q + "/4");
  check(`${tagR} · R2: #q/<id>/4 with the switch on: one card`, (await num("#s1 .rp")) === 1);

  // ── R3 · Fri samtale: one card, in the current step after its button; none in done steps, none on the start screen ──
  await setViewport(1280, false, "da", undefined, "0");
  await setRead("0");
  await open("#samtale/2018s-A");
  check(`${tagR} · R3: Fri samtale start screen: no card`, (await num(".rp")) === 0);
  await click(".samstart"); await sleep(350);
  check(`${tagR} · R3: after Start: one card, inside the current step, right after its button`,
    (await num(".rp")) === 1 && await ev(`(() => { const rp = document.querySelector(".sam-step.now .rp"); return !!rp && !!rp.previousElementSibling && rp.previousElementSibling.classList.contains("samact"); })()`) === true);
  await tap(".samgo", 350); await tap(".samgo", 350);
  check(`${tagR} · R3: two steps later: still exactly one card, in the new current step, none in done steps`,
    (await num(".sam-step.done")) >= 1 && (await num(".rp")) === 1 && (await num(".sam-step.now .rp")) === 1 && (await num(".sam-step.done .rp")) === 0, { done: await num(".sam-step.done") });

  // ── R4 · Test: the card on the question screen after the question card, not on the feedback ──
  await startTest();
  check(`${tagR} · R4: Test question screen: one card right after the question card`, (await num(".rp")) === 1 && await ev(`(() => { const rp = document.querySelector(".rp"); return rp.previousElementSibling.matches(".card.tq"); })()`) === true);
  await typeAnswer(SAMPLE.clean);
  await goBtn(); await sleep(300);
  check(`${tagR} · R4: "Tjek mit svar" reaches #test/fb as before, with no card there`, (await hashNow()) === "#test/fb" && (await num(".rp")) === 0, await hashNow());

  // ── R5 · the speakers: Danish browser voice, "computervoice" mark, nothing on load, the examples for the two "…" phrases, a second tap stops ──
  let sid = await stub(VOICE);
  await setViewport(1280, false, "da", undefined, "0");
  await open("#q/" + Q);
  const r5 = await ev(`(() => { const bs = [...document.querySelectorAll("#s1 .rp .rpau")]; return { n: bs.length, vis: bs.every(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }),
    mark: bs.every(b => /computervoice/.test((b.querySelector(".au-mark") || {}).textContent || "")), spoken: window.__spoken.length,
    labels: bs.map(b => b.getAttribute("aria-label")) }; })()`);
  check(`${tagR} · R5: five speaker buttons with the "computervoice" mark, nothing spoken on load`, r5.n === 5 && r5.vis && r5.mark && r5.spoken === 0, r5);
  check(`${tagR} · R5: each speaker has its own accessible name "Hør: <phrase> · Listen: …"`,
    new Set(r5.labels).size === 5 && r5.labels.every((l, i) => l.startsWith("Hør: " + PHRASES[i] + " · Listen: ") && l.endsWith("(computer voice)")), r5.labels);
  const lastSpoken = () => ev(`window.__spoken[window.__spoken.length - 1] || null`);
  await tap('.rpi[data-i="2"] .rpau', 250);
  let ls = await lastSpoken();
  check(`${tagR} · R5: "Mener du, at …?" reads its example sentence in da-DK`, ls && ls.text === "Mener du, at jeg skal fortælle om mig selv?" && ls.lang === "da-DK", ls);
  await tap('.rpi[data-i="1"] .rpau', 250); ls = await lastSpoken();
  check(`${tagR} · R5: "Undskyld, vil du gentage spørgsmålet?" reads the phrase`, ls && ls.text === "Undskyld, vil du gentage spørgsmålet?" && ls.lang === "da-DK", ls);
  await tap('.rpi[data-i="3"] .rpau', 250); ls = await lastSpoken();
  check(`${tagR} · R5: "Jeg er ikke sikker på …" reads its example sentence`, ls && ls.text === "Jeg er ikke sikker på, at jeg forstår ordet bæredygtig." && ls.lang === "da-DK", ls);
  const p5 = await ev(player);
  check(`${tagR} · R5: the recording player stays paused`, p5.paused === true && p5.src === "", p5);
  await unstub(sid);
  // a voice that never ends: a second tap on the same button stops it
  sid = await stub(`try { window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    window.__spoken = []; window.__cancels = 0; speechSynthesis.getVoices = () => [{ lang: "da-DK", name: "Fake" }];
    speechSynthesis.speak = u => { window.__spoken.push({ text: u.text, lang: u.lang }); }; speechSynthesis.cancel = () => { window.__cancels++; }; } catch (e) {}`);
  await open("#q/" + Q);
  await tap('.rpi[data-i="1"] .rpau', 200);
  const on1 = await ev(`(() => { const b = document.querySelector('.rpi[data-i="1"] .rpau'); return { on: b.classList.contains("on"), pressed: b.getAttribute("aria-pressed"), spoken: window.__spoken.length, cancels: window.__cancels }; })()`);
  await tap('.rpi[data-i="1"] .rpau', 200);
  const on2 = await ev(`(() => { const b = document.querySelector('.rpi[data-i="1"] .rpau'); return { on: b.classList.contains("on"), pressed: b.getAttribute("aria-pressed"), spoken: window.__spoken.length, cancels: window.__cancels }; })()`);
  check(`${tagR} · R5: a tap sets .on and aria-pressed="true"; the second tap stops it (cancel called, nothing new spoken)`,
    on1.on === true && on1.pressed === "true" && on1.spoken === 1 && on2.on === false && on2.pressed === "false" && on2.spoken === 1 && on2.cancels > on1.cancels, { on1, on2 });
  await unstub(sid);   // the never-ending stub must not reach R6 and later

  // ── R6 · no Danish voice: the phrases stay, the speakers are hidden; the no-sound state still has the card ──
  sid = await stub(`try { speechSynthesis.getVoices = () => [{ lang: "en-US", name: "X" }]; } catch (e) {}`);
  const errBefore6 = consoleErrors.length;
  await setViewport(1280, false, "da", undefined, "0");
  await open("#q/" + Q);
  const r6 = await ev(`(() => ({ phr: document.querySelectorAll("#s1 .rp .rpda").length, rows: [...document.querySelectorAll("#s1 .rp .au-row")].length,
    rowsHidden: [...document.querySelectorAll("#s1 .rp .au-row")].every(r => getComputedStyle(r).display === "none"),
    btnsHidden: [...document.querySelectorAll("#s1 .rp .rpau")].every(b => getComputedStyle(b).display === "none" || getComputedStyle(b.parentElement).display === "none") }))()`);
  check(`${tagR} · R6: without a Danish voice the five phrases stay and every speaker row is hidden, no console errors`,
    r6.phr === 5 && r6.rows === 5 && r6.rowsHidden && r6.btnsHidden && consoleErrors.length === errBefore6, r6);
  await setViewport(1280, false, "da", undefined, "1");
  await open("#q/2019v-A-1A");
  check(`${tagR} · R6: Lyt først on, a question with no clip in the fixture build (no-sound state there): the card is on the page`, (await num("#s1 .rp")) === 1);
  await unstub(sid);

  // ── R7 · Lyt først: the card lights up at the third play, opens (without saving) and counts ──
  await setViewport(1280, false, "da", undefined, "1");
  await setRp("0");
  await open("#q/" + Q);
  check(`${tagR} · R7: key "0": the card starts closed`, (await isOpen("#s1 .rp")) === false && (await num("#s1 .rp.hot")) === 0);
  await tap("#s1 .lfplay"); await tap("#s1 .lfplay");
  check(`${tagR} · R7: after 2 plays: no highlight, still closed (count only: no choices checked yet)`,
    (await num("#s1 .rp.hot")) === 0 && (await isOpen("#s1 .rp")) === false && /^Afspillet 2 gange/.test(await text(".lfcount")), await text(".lfcount"));
  await tap("#s1 .lfplay", 400);
  const r7 = await ev(`(() => { const rp = document.querySelector("#s1 .rp"); const n = rp.querySelector(".rpnow"); const r = n.getBoundingClientRect();
    return { hot: rp.classList.contains("hot"), open: rp.open, vis: r.width > 0 && r.height > 0, txt: n.textContent.trim(), key: localStorage.getItem(${JSON.stringify(RPKEY)}) }; })()`);
  check(`${tagR} · R7: the 3rd play: the card is hot, open, shows "Nu kan du spørge" and "3 gange"; the stored choice stays "0"`,
    r7.hot && r7.open && r7.vis && r7.txt.startsWith("Nu kan du spørge") && r7.txt.includes("Du har hørt spørgsmålet 3 gange") && r7.key === "0", r7);
  await tap("#s1 .lfplay", 400);
  check(`${tagR} · R7: the 4th play: "4 gange", still hot`, (await text("#s1 .rp .rpnow")).includes("4 gange") && (await num("#s1 .rp.hot")) === 1);

  // ── R8 · the highlight survives a Lær re-render (the pick, then "Vis modelsvar" → #q/<id>/2) ──
  await endPlay(); await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
  await tap(`.lfopt[data-key="${Q}"]`, 250);
  await tap(".actionbar button.go", 400);
  check(`${tagR} · R8: after the pick and "Vis modelsvar" (#q/<id>/2) the card is still hot`, (await hashNow()) === "#q/" + Q + "/2" && (await num("#s1 .rp.hot")) === 1 && (await isOpen("#s1 .rp")) === true, await hashNow());

  // ── R9 · the follow-up (Lær step 3) has its own card that lights up ──
  await setRp("1");
  await open("#q/" + Q + "/3");
  check(`${tagR} · R9: step 3 with the Lyt først follow-up: a card in the follow-up card, not hot`, (await num("#s3 .fu .rp")) === 1 && (await num("#s3 .rp.hot")) === 0);
  await tap("#s3 .lfplay"); await tap("#s3 .lfplay"); await tap("#s3 .lfplay", 400);
  check(`${tagR} · R9: three plays of the follow-up light its card, not the one of step 1`, (await num("#s3 .rp.hot")) === 1 && (await num("#s1 .rp.hot")) === 0 && /3 gange/.test(await text("#s3 .rpnow")));

  // ── R10 · Fri samtale: the automatic read-aloud is play 1, "R" twice makes 3 ──
  await setViewport(1280, false, "da", undefined, "1");
  await setRead("1");
  await startSam();
  check(`${tagR} · R10: Fri samtale step after Start: one card, not hot`, (await num(".sam-step.now .rp")) === 1 && (await num(".rp.hot")) === 0 && /^Afspillet 1 gang/.test(await text(".sam-step.now .lfcount")), await text(".sam-step.now .lfcount"));
  await ev(`document.activeElement && document.activeElement.blur(); 1`);
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); 1`); await sleep(300);
  check(`${tagR} · R10: after one "R" (2 plays): no highlight`, (await num(".sam-step.now .rp.hot")) === 0 && /^Afspillet 2 gange/.test(await text(".sam-step.now .lfcount")));
  await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); 1`); await sleep(400);
  check(`${tagR} · R10: after the second "R" (3 plays): the current step's card is hot with "3 gange"`, (await num(".sam-step.now .rp.hot")) === 1 && (await text(".sam-step.now .rpnow")).includes("3 gange"), await text(".sam-step.now .rpnow"));
  await endPlay(); await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
  await tap(`.lfopt[data-key="${Q}"]`, 250);
  await tap(".samgo", 400);
  check(`${tagR} · R10: the next step (the follow-up) has a card that is not hot`, (await num(".sam-step.now .rp")) === 1 && (await num(".sam-step.now .rp.hot")) === 0 && (await num(".sam-step.done .rp")) === 0);
  await setRead("0");

  // ── R11 · no highlight without Lyt først, and none in Test ──
  await setViewport(1280, false, "da", undefined, "0");
  await open("#q/" + Q);
  await tap("#s1 .card .au", 250); await tap("#s1 .card .au", 250); await tap("#s1 .card .au", 250);
  check(`${tagR} · R11: switch off, three plays of the old button: no highlight`, (await num(".rp.hot")) === 0 && (await num("#s1 .rp")) === 1);
  await startTest();
  check(`${tagR} · R11: Test question screen: a card, never hot`, (await num(".rp")) === 1 && (await num(".rp.hot")) === 0);

  // ── R12 · one stored choice for every card ──
  await setViewport(1280, false, "da", undefined, "0");
  await setRp(null);
  await open("#q/" + Q);
  check(`${tagR} · R12: key removed: the card is open`, (await isOpen("#s1 .rp")) === true);
  await tap("#s1 .rp summary", 200);
  check(`${tagR} · R12: a tap on the summary closes it and stores "0"`, (await isOpen("#s1 .rp")) === false && (await rpKey()) === "0", await rpKey());
  await open("#q/" + Q);
  check(`${tagR} · R12: after a reload (Lær) it is still closed`, (await isOpen("#s1 .rp")) === false);
  await startSam();
  check(`${tagR} · R12: Fri samtale card starts closed`, (await num(".sam-step.now .rp")) === 1 && (await isOpen(".sam-step.now .rp")) === false);
  await startTest();
  check(`${tagR} · R12: a fresh Test question card starts closed`, (await num(".rp")) === 1 && (await isOpen(".rp")) === false);
  await tap(".rp summary", 200);
  check(`${tagR} · R12: a tap opens it and stores "1"`, (await isOpen(".rp")) === true && (await rpKey()) === "1", await rpKey());
  await open("#q/" + Q);
  check(`${tagR} · R12: after a reload it is open`, (await isOpen("#s1 .rp")) === true);
  await setRp("x");
  await open("#q/" + Q);
  check(`${tagR} · R12: any other stored value means open`, (await isOpen("#s1 .rp")) === true);

  // ── R13 · Fri samtale: Space on the summary toggles the card, it does not advance the step; "R" there does not replay ──
  await setRp("1");
  await setRead("0");
  await startSam();
  await ev(`document.querySelector(".sam-step.now .rp summary").focus(); 1`);
  const stepsBefore = await num(".sam-step"), hadFocus = await ev(`document.activeElement.tagName === "SUMMARY"`);
  await sendKey(" ", "Space", 32, " ");
  const afterSpace = await isOpen(".sam-step.now .rp");
  await sendKey("Enter", "Enter", 13, "\r");
  const afterEnter = await isOpen(".sam-step.now .rp");
  check(`${tagR} · R13: Space then Enter on the focused summary close and reopen the card, the step count stays`, hadFocus && afterSpace === false && afterEnter === true && (await num(".sam-step")) === stepsBefore, { hadFocus, afterSpace, afterEnter, steps: await num(".sam-step") });
  const p13a = await ev(player);
  await sendKey("r", "KeyR", 82, "r");
  const p13b = await ev(player);
  check(`${tagR} · R13: "R" on the summary does not replay: the player state is unchanged`, JSON.stringify(p13a) === JSON.stringify(p13b) && p13b.paused === true, { p13a, p13b });

  // ── R14 · language button and "Skjul engelsk" change the card in place ──
  await setViewport(1280, false, "da", undefined, "1");
  await setRp("0");
  await open("#q/" + Q);
  await tap("#s1 .lfplay"); await tap("#s1 .lfplay"); await tap("#s1 .lfplay", 400);
  const s14 = { h: await hashNow(), c: await text(".lfcount"), hot: await num("#s1 .rp.hot"), open: await isOpen("#s1 .rp") };
  await tap(".langbtn", 300);
  const a14 = { h: await hashNow(), c: await text(".lfcount"), hot: await num("#s1 .rp.hot"), open: await isOpen("#s1 .rp"), headEn: await vis("#s1 .rphead .en") };
  check(`${tagR} · R14: the language button keeps hash, open state, highlight and play count; the summary keeps its two lines`,
    a14.h === s14.h && a14.c === s14.c && a14.hot === 1 && a14.open === true && a14.headEn === true && s14.hot === 1, { s14, a14 });
  await tap(".langbtn", 300);
  await tap("#enToggle", 200);
  const hidden14 = await ev(`[...document.querySelectorAll("#s1 .rp .en")].filter(e => getComputedStyle(e).display !== "none").length`);
  check(`${tagR} · R14: "Skjul engelsk": no English line of the card is visible, the card stays hot and open`, hidden14 === 0 && (await num("#s1 .rp.hot")) === 1 && (await isOpen("#s1 .rp")) === true, hidden14);
  await tap("#enToggle", 200);
  check(`${tagR} · R14: English back on: the card's English lines show again`, (await ev(`[...document.querySelectorAll("#s1 .rp .en")].filter(e => getComputedStyle(e).display !== "none").length`)) > 5);

  // ── R15 · layout at 375 and 1280 px, light and dark (a stubbed Danish voice, so the speakers show) ──
  sid = await stub(VOICE);
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    const nm = `rp-${width}-${dark ? "dark" : "light"}`, w = `${tagR} · ${nm}`;
    const sizes = () => ev(`(() => ({ head: Math.round(document.querySelector(".rp summary").getBoundingClientRect().height),
      au: [...document.querySelectorAll(".rp .rpau")].filter(b => b.getBoundingClientRect().width > 0).map(b => Math.round(b.getBoundingClientRect().height)) }))()`);
    await setViewport(width, dark, "da", undefined, "1");
    await setRp("0");
    await open("#q/" + Q);
    let z = await sizes();
    check(`${w}: Lær closed: summary at least 44 px, no horizontal scroll`, z.head >= 44 && await noHScroll(), z);
    await shotFull(nm + "-laer-closed");
    await setRp("1");
    await open("#q/" + Q);
    z = await sizes();
    check(`${w}: Lær open: five speakers at least 44 px, summary at least 44 px, no horizontal scroll`, z.au.length === 5 && z.au.every(x => x >= 44) && z.head >= 44 && await noHScroll(), z);
    await shotFull(nm + "-laer-open");
    await tap("#s1 .lfplay"); await tap("#s1 .lfplay"); await tap("#s1 .lfplay", 400);
    z = await sizes();
    check(`${w}: Lær hot: the highlight shows, speakers at least 44 px, no horizontal scroll`, (await num("#s1 .rp.hot")) === 1 && (await vis("#s1 .rpnow")) && z.au.every(x => x >= 44) && await noHScroll(), z);
    await shotFull(nm + "-laer-hot");
    await setRead("0");
    await setViewport(width, dark, "da", undefined, "0");
    await startSam();
    z = await sizes();
    check(`${w}: Fri samtale step: card visible, sizes ok, no horizontal scroll`, (await vis(".sam-step.now .rp")) && z.au.every(x => x >= 44) && z.head >= 44 && await noHScroll(), z);
    await shotFull(nm + "-sam-open");
    await startTest();
    z = await sizes();
    check(`${w}: Test question: card visible, sizes ok, no horizontal scroll`, (await vis(".rp")) && z.au.every(x => x >= 44) && z.head >= 44 && await noHScroll(), z);
    await shotFull(nm + "-test-open");
    await setRp("0");
    await open("#test"); await ev(`document.querySelector("#tstart").click(); 1`); await waitFor(`location.hash === "#test/q"`, 3000); await sleep(250);
    await shotFull(nm + "-test-closed");
  }
  await unstub(sid);

  // ── R17 · "Nu kan du spørge ↓": a link next to the play count once the card is hot; a tap brings the card into view and focuses its summary ──
  const inView = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight; })()`);
  const topIn = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= -2 && r.top < window.innerHeight - 40; })()`);
  const focusOn = sel => ev(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`);
  const centre = sel => ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: "center" }); 1`);
  for (const [width, keyState] of [[375, "0"], [1280, "1"]]) {
    const w = `${tagR} · R17 ${width}px`;
    await setViewport(width, false, "da", undefined, "1");
    await setRp(keyState); await setRead("0");
    // Lær step 1: the link appears at the 3rd play, beside the count and in view; a tap scrolls to the card and focuses its summary
    await open("#q/" + Q);
    await centre("#s1 .lfplay");
    await tap("#s1 .lfplay"); await tap("#s1 .lfplay");
    check(`${w}: Lær step 1: no link at 2 plays`, !(await vis("#s1 .rplink")));
    await tap("#s1 .lfplay", 400);
    const h1 = await ev(`Math.round(document.querySelector("#s1 .rplink").getBoundingClientRect().height)`);
    check(`${w}: Lær step 1: after the 3rd play the link is in view, at least 44 px, "Nu kan du spørge ↓" with its English line`,
      (await inView("#s1 .rplink")) && h1 >= 44 && (await text("#s1 .rplink .da")) === "Nu kan du spørge ↓" && (await text("#s1 .rplink .en")) === "Now you can ask ↓", { h1 });
    const hashBefore = await hashNow();
    await tap("#s1 .rplink", 1100);
    check(`${w}: Lær step 1: a tap brings the hot card into view and focuses its summary, hash unchanged, card open`,
      (await topIn("#s1 .rp.hot")) && (await focusOn("#s1 .rp summary")) && (await hashNow()) === hashBefore && (await isOpen("#s1 .rp")) === true, { top: await ev(`Math.round(document.querySelector("#s1 .rp").getBoundingClientRect().top)`) });
    // the follow-up in step 3
    await open("#q/" + Q + "/3");
    await centre("#s3 .lfplay");
    await tap("#s3 .lfplay"); await tap("#s3 .lfplay"); await tap("#s3 .lfplay", 400);
    check(`${w}: follow-up: after the 3rd play the link is in view`, (await inView("#s3 .rplink")));
    await tap("#s3 .rplink", 1100);
    check(`${w}: follow-up: a tap brings its hot card into view and focuses its summary`, (await topIn("#s3 .rp.hot")) && (await focusOn("#s3 .rp summary")));
    // Fri samtale: Start (play 1), the clip ends and the choices show, then "R" twice
    await setRead("1");
    await startSam();
    await endPlay(); await waitFor(`!!document.querySelector(".lfopt")`, 5000); await sleep(100);
    await centre(".sam-step.now .lfplay");
    await ev(`document.activeElement && document.activeElement.blur(); 1`);
    for (let i = 0; i < 2; i++) { await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); 1`); await sleep(350); }
    check(`${w}: Fri samtale: after "R" twice the link is in view`, (await num(".sam-step.now .rp.hot")) === 1 && (await inView(".sam-step.now .rplink")));
    await tap(".sam-step.now .rplink", 1100);
    check(`${w}: Fri samtale: a tap brings the hot card into view and focuses its summary; still one step`, (await topIn(".sam-step.now .rp.hot")) && (await focusOn(".sam-step.now .rp summary")) && (await num(".sam-step")) === 1);
    await setRead("0");
  }
  // the link follows the language button in place
  await setViewport(1280, false, "da", undefined, "1"); await setRp("1");
  await open("#q/" + Q);
  await tap("#s1 .lfplay"); await tap("#s1 .lfplay"); await tap("#s1 .lfplay", 400);
  await tap(".langbtn", 300);
  check(`${tagR} · R17: the language button keeps the link (in place) with both lines`, (await vis("#s1 .rplink")) && (await vis("#s1 .rplink .en")) && (await num("#s1 .rp.hot")) === 1);
  await tap(".langbtn", 300);

  // ── R16 · no console errors ──
  await setViewport(1280, false);
  await setRp(null); await setRead(null);
  await ev(`sessionStorage.clear(); location.hash = "#laer"; 1`); await sleep(150);
  check(`${tagR} · no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
}

// ── Lyt (PD3-6): the listen playlist (#lyt): question → pause (a silent clip) → the recording's answer → the next question, on the page's one <audio>.
//    Runs on BOTH builds (it computes the expected list itself from ORAL.audio); only Y3 (the exact fixture list) needs the fixture build and prints one "skip" line on the real one.
//    Clips are seeked to their last 0.6 s, so the long real recordings take no time. ──
{
  const tagY = "lyt";
  const errorsBefore = consoleErrors.length;
  const LKEY = "pd3-oral:lyt:v1";
  const AUDIO = `document.querySelector("body > audio")`;
  const vis = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
    const r = e.getBoundingClientRect(), c = getComputedStyle(e); return c.display !== "none" && c.visibility !== "hidden" && r.width > 0 && r.height > 0; })()`);
  const text = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.trim() : null; })()`);
  const click = sel => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
  const tap = async (sel, ms = 250) => { const ok = await click(sel); await sleep(ms); return ok; };
  const player = () => ev(`(() => { const a = ${AUDIO}; return { paused: a.paused, src: a.getAttribute("src") || "", time: a.currentTime, dur: a.duration, audios: document.querySelectorAll("audio").length }; })()`);
  const ly = () => ev(`(() => { const r = document.querySelector(".lytplayer"); return r ? { ...r.dataset } : null; })()`);
  const lab = () => text(".lytplay .da"), phl = () => text(".lytph .da");
  const stored = () => ev(`localStorage.getItem(${JSON.stringify(LKEY)})`).then(v => { try { return JSON.parse(v); } catch { return v; } });
  const setKey = v => ev(v === null ? `localStorage.removeItem(${JSON.stringify(LKEY)}); 1` : `localStorage.setItem(${JSON.stringify(LKEY)}, ${JSON.stringify(typeof v === "string" ? v : JSON.stringify(v))}); 1`);
  const ms = expr => ev(`(() => { try { return ${expr}; } catch (e) { return "ERR"; } })()`);
  const hasMS = await ev(`"mediaSession" in navigator`);
  const metaNull = () => ms(`navigator.mediaSession ? navigator.mediaSession.metadata === null : true`);
  const pbState = () => ms(`navigator.mediaSession.playbackState`);
  // seek the playing clip to its last 50 ms (waits until this clip's own duration is known); the "ended" event does the rest
  const toEnd = () => ev('(async () => { const a = document.querySelector("body > audio"); for (let k = 0; k < 80 && !(a.duration > 0 && a.readyState >= 1); k++) await new Promise(r => setTimeout(r, 100)); a.currentTime = Math.max(0, a.duration - 0.6); return a.duration; })()');
  // seek to 0.6 s before the end and let the clip end by itself, then wait for `cond` (a seek into the very last frame made headless Chrome freeze now and then)
  const advance = async cond => { await toEnd(); return waitFor(cond, 8000); };
  const phaseIs = ph => `document.querySelector(".lytplayer") && document.querySelector(".lytplayer").dataset.phase === ${JSON.stringify(ph)}`;
  const nextPhase = (ph, ms2 = 5000) => waitFor(`document.querySelector(".lytplayer") && document.querySelector(".lytplayer").dataset.phase === ${JSON.stringify(ph)}`, ms2);
  const stub = async src => (await send("Page.addScriptToEvaluateOnNewDocument", { source: src })).result.identifier;
  const unstub = id => send("Page.removeScriptToEvaluateOnNewDocument", { identifier: id });
  const stubId = await stub(`window.__msh = {}; window.__pbs = []; try { const m = navigator.mediaSession, o = m.setActionHandler.bind(m); m.setActionHandler = (a, h) => { window.__msh[a] = h; return o(a, h); };
    const d = Object.getOwnPropertyDescriptor(MediaSession.prototype, "playbackState");
    Object.defineProperty(m, "playbackState", { configurable: true, get() { return d.get.call(this); }, set(v) { window.__pbs.push(v); d.set.call(this, v); } }); } catch (e) {}`);
  await setViewport(1280, false); await open("#laer");
  // the expected list, worked out here and not by the page: sittings newest first × topics A B C × 1A 1B 2, only ids with a question and an answer clip
  const EXP = await ev(`(() => { const A = ORAL.audio || {}, out = [];
    for (const s of [...ORAL.sittings].reverse()) for (const L of ["A", "B", "C"]) for (const sl of ["1A", "1B", "2"]) {
      const id = s.id + "-" + L + "-" + sl, c = A[id]; if (ORAL.questions.some(q => q.id === id) && c && c.q && c.a) out.push(id); } return out; })()`);
  if (!Array.isArray(EXP)) throw new Error("lyt block: cannot read ORAL: " + EXP);
  const N = EXP.length;
  const clip = (id, k) => ev(`ORAL.audio[${JSON.stringify(id)}][${JSON.stringify(k)}]`);
  const keyOf = id => id.split("-").slice(0, 2).join("-");
  const topicOf = key => ev(`ORAL.topics[${JSON.stringify(key)}].title`);
  const FAMS = ["arbejde", "uddannelse", "klima", "sundhed", "unge_born", "medier", "samfund"];
  const famOfKey = key => ev(`ORAL.topics[${JSON.stringify(key)}].family`).then(f => FAMS.includes(f) ? f : "");
  const SLOTPH = { q: "Hør spørgsmålet", pause: "Din tur – svar højt", a: "Svaret fra optagelsen" };
  const clearAll = async () => { await setKey(null); await ev(`localStorage.removeItem("pd3.oral.en"); 1`); };
  await setViewport(1280, false);
  await clearAll();

  // ── Y1 · the tab: five tabs, "Lyt" second, #lyt, #lyt/x → #lyt ──
  await open("#laer");
  const y1tabs = await ev(`[...document.querySelectorAll("#tabs button")].map(b => b.textContent.trim()).join("|")`);
  await tap('#tabs button[data-go="#lyt"]', 400);
  const y1 = await ev(`({ hash: location.hash, pressed: document.querySelector('#tabs button[data-go="#lyt"]').getAttribute("aria-pressed"),
    others: [...document.querySelectorAll("#tabs button")].filter(b => b.getAttribute("aria-pressed") === "true").length, card: !!document.querySelector(".lytplayer") })`);
  await ev(`location.hash = "#lyt/x"; 1`); await sleep(300);
  const y1b = await ev(`({ hash: location.hash, card: !!document.querySelector(".lytplayer"), pressed: document.querySelector('#tabs button[data-go="#lyt"]').getAttribute("aria-pressed") })`);
  check(`${tagY} · Y1: tabs Lær|Lyt|Emneord|Billeder|Test; a tap on Lyt opens #lyt with that tab pressed; #lyt/x goes back to #lyt`,
    y1tabs === "Lær|Lyt|Emneord|Billeder|Test" && y1.hash === "#lyt" && y1.pressed === "true" && y1.others === 1 && y1.card && y1b.hash === "#lyt" && y1b.card && y1b.pressed === "true", { y1tabs, y1, y1b });

  // ── Y2 · fresh #lyt: nothing plays, the defaults, the count ──
  await clearAll(); await open("#lyt");
  const y2 = await ev(`(() => { const a = ${AUDIO}, d = document.querySelector(".lytplayer").dataset;
    return { paused: a.paused, src: a.getAttribute("src") || "", audios: document.querySelectorAll("audio").length, ...d,
      label: document.querySelector(".lytplay .da").textContent.trim(), allMode: document.querySelector('.lytchoose .gbtn[data-mode="all"]').getAttribute("aria-pressed"),
      chip: document.querySelector('.lytopts .chipbtn[data-sel="alle"]').getAttribute("aria-pressed"), count: document.querySelector(".lytsel .hint").textContent,
      pause20: document.querySelector('.lytpause .pick button[data-s="20"]').getAttribute("aria-pressed"), ph: document.querySelector(".lytph .da").textContent.trim() }; })()`);
  check(`${tagY} · Y2: fresh #lyt: nothing plays, one <audio>, Alle, 20 s, item 1 of ${N}, button "Afspil", count line, no media metadata`,
    N > 0 && y2.paused === true && y2.src === "" && y2.audios === 1 && y2.phase === "ready" && y2.i === "0" && +y2.n === N && y2.id === EXP[0] && y2.sel === "alle" && y2.playing === "0"
    && y2.label === "Afspil" && y2.allMode === "true" && y2.chip === "true" && y2.pause20 === "true" && y2.count.includes(`${N} spørgsmål med optagelse`) && y2.ph === "Klar – tryk Afspil" && (await metaNull()), { N, y2 });

  // ── Y4 (before Y3, which reuses the walk) · order: Afspil, then Næste up to min(n, 12) − 1 times; then Forrige ──
  const steps = Math.min(N, 12) - 1, seq = [];
  await tap(".lytplay", 300); seq.push((await ly()).id);
  for (let k = 0; k < steps; k++) { await tap(".lytnext", 200); seq.push((await ly()).id); }
  const afterWalk = await ly();
  await tap(".lytprev", 250);
  const back = await ly();
  check(`${tagY} · Y4: Afspil then Næste ×${steps} walks the list in Lær's order (newest sitting first, topics A–C, then 1A 1B 2); Forrige goes back and plays`,
    seq.join() === EXP.slice(0, steps + 1).join() && afterWalk.phase === "q" && back.id === EXP[Math.max(0, steps - 1)] && back.phase === "q" && (await player()).paused === false, { seq, exp: EXP.slice(0, steps + 1), back });
  // ── Y3 · fixture only: the exact list (the walk above is the page's own list when n ≤ 12) ──
  if (await ev(`((window.ORAL.audio || {})["2018s-A-1A"] || {}).q === "oral/audio/tone-q.m4a"`) !== true) console.log("skip lyt Y3: needs the fixture build (README, Mundtlig)");
  else check(`${tagY} · Y3: fixture: the list is exactly 2022v-A-1A, 2022v-A-1B, 2022v-A-2, 2021v-A-1A, 2018s-A-1A; 2018s-A-1B, 2018s-B-1A and 2019v-B-2 are not in it`,
    EXP.join() === "2022v-A-1A,2022v-A-1B,2022v-A-2,2021v-A-1A,2018s-A-1A" && seq.join() === EXP.join() && !seq.includes("2018s-A-1B") && !seq.includes("2018s-B-1A") && !seq.includes("2019v-B-2"), { EXP, seq });

  // ── Y5 · the cycle with a 10 s pause: question → pause (silent clip) → answer → next question ──
  await clearAll(); await open("#lyt");
  await tap('.lytpause .pick button[data-s="10"]', 150);
  const y5a = await ev(`document.querySelector('.lytpause .pick button[data-s="10"]').getAttribute("aria-pressed")`);
  const key10 = await stored();
  await tap(".lytplay", 350);
  const y5q = await player(), y5qd = await ly();
  check(`${tagY} · Y5: the 10 s button is pressed and saved; Afspil plays item 1's question clip`, y5a === "true" && key10 && key10.pause === 10 && y5qd.phase === "q" && y5q.src === await clip(EXP[0], "q") && !y5q.paused, { key10, y5qd, y5q });
  await advance(phaseIs("pause")); await waitFor(`${AUDIO}.duration > 0`);
  const y5p = await player(), y5pd = await ly();
  check(`${tagY} · Y5: then the pause: a generated clip of 10 s (playing, "Din tur – svar højt", "{s} s tilbage")`,
    y5pd.phase === "pause" && /^(blob:|data:audio\/wav)/.test(y5p.src) && !y5p.paused && Math.abs(y5p.dur - 10) <= 0.2 && (await vis(".lytleft")) && /s tilbage/.test(await text(".lytleft .da") || "") && (await phl()) === SLOTPH.pause, { y5p, y5pd, left: await text(".lytleft") });
  await ev(`window.__pbs = []; 1`);
  await advance(phaseIs("a"));
  const y5a2 = await player(), pbs = await ev(`window.__pbs`);
  if (hasMS) check(`${tagY} · Y5: the change from the pause to the answer never sets playbackState to "paused" (no flash on the lock screen)`, Array.isArray(pbs) && !pbs.includes("paused"), pbs);
  check(`${tagY} · Y5: then the answer from the recording (item 1's answer clip)`, (await ly()).phase === "a" && y5a2.src === await clip(EXP[0], "a") && !y5a2.paused && (await phl()) === SLOTPH.a, y5a2);
  await advance(`document.querySelector(".lytplayer").dataset.i === "1" && document.querySelector(".lytplayer").dataset.phase === "q"`);
  const y5n = await ly(), y5np = await player(), y5s = await stored();
  check(`${tagY} · Y5: and on to item 2's question by itself, saved as the current item`, y5n.i === "1" && y5n.phase === "q" && y5np.src === await clip(EXP[1], "q") && !y5np.paused && y5s.id === EXP[1] && y5s.done === false, { y5n, y5np, y5s });

  // ── Y6 · the default pause is 20 s ──
  await clearAll(); await open("#lyt");
  await tap(".lytplay", 300); await advance(phaseIs("pause")); await waitFor(`${AUDIO}.duration > 0`);
  const y6 = await player();
  check(`${tagY} · Y6: default pause 20 s: the pause clip lasts 20 s`, Math.abs(y6.dur - 20) <= 0.2 && /^(blob:|data:audio\/wav)/.test(y6.src), y6);

  // ── Y7 · play button pauses and resumes at the same point; the OS pausing the element is followed ──
  await tap(".lytplay", 250);
  const y7p = await player(), y7d = await ly();
  check(`${tagY} · Y7: the play button pauses: paused, data-playing 0, "Fortsæt", "Sat på pause", playbackState paused, phase still the pause`,
    y7p.paused && y7d.playing === "0" && y7d.phase === "pause" && (await lab()) === "Fortsæt" && (await phl()) === "Sat på pause" && (!hasMS || (await pbState()) === "paused"), { y7p, y7d, lab: await lab(), phl: await phl() });
  await tap(".lytplay", 350);
  const y7r = await player();
  check(`${tagY} · Y7: a second tap resumes the same clip at or after the same point`, !y7r.paused && y7r.src === y7p.src && y7r.time >= y7p.time && (await ly()).playing === "1" && (await lab()) === "Pause", { y7p, y7r });
  await ev(`${AUDIO}.pause(); 1`); await waitFor(`document.querySelector(".lytplayer").dataset.playing === "0"`);
  const y7o = await ly();
  check(`${tagY} · Y7: the element paused from outside (a call, Siri, Chrome's media controls): data-playing 0, "Fortsæt", playbackState paused`,
    y7o.playing === "0" && (await lab()) === "Fortsæt" && (await phl()) === "Sat på pause" && (!hasMS || (await pbState()) === "paused"), { y7o, lab: await lab() });
  await tap(".lytplay", 350);
  check(`${tagY} · Y7: one tap is enough to play again (data-playing 1, "Pause")`, !(await player()).paused && (await ly()).playing === "1" && (await lab()) === "Pause");

  // ── Y8 · Media Session: metadata and the four handlers ──
  if (!hasMS) check(`${tagY} · Y8: navigator.mediaSession exists in this browser`, false, "no mediaSession (the lock-screen controls cannot be checked here)");
  else {
    const y8d = await ly(), y8 = await ev(`(() => { const m = navigator.mediaSession.metadata, h = window.__msh;
      return m ? { title: m.title, artist: m.artist, album: m.album, art: m.artwork.length, play: typeof h.play, pause: typeof h.pause, next: typeof h.nexttrack, prev: typeof h.previoustrack } : null; })()`);
    const tt = await topicOf(keyOf(y8d.id));
    check(`${tagY} · Y8: lock screen: title "<topic> · <slot>", artist the phase line, album "PD3 Lyt · i af n"; four handlers set`,
      !!y8 && y8.title === `${tt} · ${y8d.id.split("-")[2]}` && y8.artist === SLOTPH[y8d.phase] && y8.album === `PD3 Lyt · ${+y8d.i + 1} af ${y8d.n}` && y8.play === "function" && y8.pause === "function" && y8.next === "function" && y8.prev === "function", { y8, y8d, tt });
    await ev(`window.__msh.nexttrack(); 1`); await sleep(250);
    const y8n = await ly();
    check(`${tagY} · Y8: nexttrack goes to the next item's question`, y8n.id === EXP[1] && y8n.phase === "q" && (await player()).src === await clip(EXP[1], "q"), y8n);
    await ev(`window.__msh.pause(); 1`); await sleep(250);
    const y8p = await ly();
    check(`${tagY} · Y8: pause (lock screen) pauses; the page follows; playbackState paused`, (await player()).paused && y8p.playing === "0" && (await pbState()) === "paused" && (await lab()) === "Fortsæt", y8p);
    await ev(`window.__msh.play(); 1`); await sleep(250);
    check(`${tagY} · Y8: play (lock screen) plays again; playbackState playing`, !(await player()).paused && (await ly()).playing === "1" && (await pbState()) === "playing");
    await ev(`window.__msh.previoustrack(); 1`); await sleep(250);
    check(`${tagY} · Y8: previoustrack goes back to item 1's question`, (await ly()).id === EXP[0] && (await ly()).phase === "q");
  }

  // ── Y9 · leaving stops it and clears the lock screen; coming back shows the same item, plays nothing, a tap plays that question ──
  const y9id = (await ly()).id;
  await ev(`location.hash = "#laer"; 1`); await sleep(300);
  const y9p = await player();
  check(`${tagY} · Y9: leaving #lyt stops the audio, clears the metadata and the handlers`, y9p.paused && (await metaNull()) && (await ev(`window.__msh.nexttrack == null && window.__msh.play == null`)) === true, y9p);
  await ev(`location.hash = "#lyt"; 1`); await sleep(350);
  const y9d = await ly(), y9b = await player();
  check(`${tagY} · Y9: back on #lyt: the same item, "Fortsæt", "Spørgsmål i af n", nothing playing`,
    y9d.id === y9id && y9d.phase === "ready" && (await lab()) === "Fortsæt" && (await phl()) === "Klar – tryk Fortsæt" && (await text(".lytpos .da")) === `Spørgsmål ${+y9d.i + 1} af ${y9d.n}` && y9b.paused, { y9d, y9b });
  await tap(".lytplay", 350);
  check(`${tagY} · Y9: a tap plays that item from its question`, (await player()).src === await clip(y9id, "q") && !(await player()).paused && (await ly()).phase === "q");

  // ── Y10 · reload: the saved item; a missing, broken or old value gives the defaults ──
  const at = Math.min(2, N - 1);
  await setKey({ sel: "alle", pause: 30, id: EXP[at], done: false }); await open("#lyt");
  const y10 = await ly(), y10p = await player();
  check(`${tagY} · Y10: reload: item ${at + 1} again, "Fortsæt", paused, nothing loaded, the saved 30 s pause pressed`,
    y10.id === EXP[at] && y10.i === String(at) && (await lab()) === "Fortsæt" && y10p.paused && y10p.src === "" && (await ev(`document.querySelector('.lytpause .pick button[data-s="30"]').getAttribute("aria-pressed")`)) === "true", { y10, y10p });
  const errs10 = consoleErrors.length;
  for (const bad of ["{bad", "5", { sel: "t:nope", pause: 7, id: "x" }]) {
    await setKey(bad); await open("#lyt");
    const d = await ly();
    check(`${tagY} · Y10: stored ${JSON.stringify(bad)} gives Alle, 20 s, item 1, no error`, !!d && d.sel === "alle" && d.i === "0" && d.id === EXP[0] && (await lab()) === "Afspil"
      && (await ev(`document.querySelector('.lytpause .pick button[data-s="20"]').getAttribute("aria-pressed")`)) === "true" && consoleErrors.length === errs10, d);
  }

  // ── Y11 · the choice: Efter prøve, Efter emne, Alle ──
  await clearAll(); await open("#lyt");
  const sitsExp = [];
  for (const s of await ev(`[...ORAL.sittings].reverse().map(s => s.id)`)) { const n = EXP.filter(id => id.startsWith(s + "-")).length; if (n) sitsExp.push(`s:${s}=${n}`); }
  await tap('.lytchoose .gbtn[data-mode="exam"]', 200);
  const chipsNow = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(b => b.dataset.sel + "=" + parseInt(b.querySelector(".n").textContent))`);
  const sitsGot = await chipsNow('.lytopts .chipbtn[data-sel^="s:"]');
  check(`${tagY} · Y11: Efter prøve: one chip per sitting that has a recorded question, newest first, each with its count`, sitsGot.join() === sitsExp.join() && sitsExp.length > 0, { sitsGot, sitsExp });
  await tap(".lytplay", 300);                                            // playing, then a new choice must stop it
  const sit0 = sitsExp[0].split("=");
  await tap(`.lytopts .chipbtn[data-sel="${sit0[0]}"]`, 300);
  const y11 = await ly(), y11k = await stored(), y11p = await player();
  check(`${tagY} · Y11: a sitting chip: pressed, ${sit0[1]} questions, the count line says so, item 1, saved, playback stopped`,
    (await ev(`document.querySelector('.lytopts .chipbtn[data-sel="${sit0[0]}"]').getAttribute("aria-pressed")`)) === "true" && y11.n === sit0[1] && (await text(".lytsel .hint .da")).includes(`${sit0[1]} spørgsmål med optagelse`)
    && y11.i === "0" && y11k.sel === sit0[0] && y11k.id === null && y11p.paused && y11.phase === "ready", { y11, y11k, y11p });
  await tap('.lytchoose .gbtn[data-mode="topic"]', 250);
  const famsExp = {};
  for (const id of EXP) { const f = await famOfKey(keyOf(id)); famsExp[f] = (famsExp[f] || 0) + 1; }
  const famsGot = await ev(`[...document.querySelectorAll(".lytfam")].map(f => ({ f: f.dataset.fam, all: parseInt(f.querySelector('.chipbtn[data-sel^="f:"] .n').textContent), topics: [...f.querySelectorAll('.chipbtn[data-sel^="t:"]')].map(b => parseInt(b.querySelector(".n").textContent)) }))`);
  check(`${tagY} · Y11: Efter emne: one block per family that has ids; its "Alle i gruppen" count is the family's; topic chips add up to it`,
    famsGot.length === Object.keys(famsExp).length && famsGot.every(g => g.all === famsExp[g.f] && g.topics.reduce((a, b) => a + b, 0) === g.all), { famsGot, famsExp });
  await tap('.lytfam .chipbtn[data-sel^="f:"]', 300);
  const fam0 = famsGot[0], y11f = await ly(), y11fk = await stored();
  check(`${tagY} · Y11: "Alle i gruppen": ${fam0.all} questions, saved as f:<family>`, +y11f.n === fam0.all && y11fk.sel === "f:" + fam0.f && y11f.i === "0", { y11f, y11fk });
  await tap('.lytfam .chipbtn[data-sel^="t:"]', 300);
  const y11t = await ly(), y11tk = await stored();
  check(`${tagY} · Y11: a topic chip: ${fam0.topics[0]} questions (at most 3), saved as t:<topic>`, +y11t.n === fam0.topics[0] && +y11t.n <= 3 && /^t:/.test(y11tk.sel), { y11t, y11tk });
  await tap('.lytchoose .gbtn[data-mode="all"]', 300);
  const y11a = await ly();
  check(`${tagY} · Y11: Alle: the full list of ${N} again`, +y11a.n === N && y11a.sel === "alle" && (await stored()).sel === "alle", y11a);

  // ── Y12 · the end: Færdig, Start forfra; Næste on the last item ──
  await clearAll(); await open("#lyt");
  const lastKey = keyOf(EXP[N - 1]), inTopic = EXP.filter(id => keyOf(id) === lastKey);
  await tap('.lytchoose .gbtn[data-mode="topic"]', 200);
  await tap(`.lytopts .chipbtn[data-sel="t:${lastKey}"]`, 300);
  await tap(".lytplay", 300);
  for (let k = 0; k < inTopic.length - 1; k++) await tap(".lytnext", 200);
  check(`${tagY} · Y12: the last topic's last item is playing`, (await ly()).id === EXP[N - 1] && +(await ly()).n === inTopic.length, await ly());
  for (const ph of ["pause", "a", "done"]) await advance(phaseIs(ph));
  const y12 = await ly(), y12k = await stored(), y12p = await player();
  check(`${tagY} · Y12: after the last answer: "Færdig – du har hørt alle {n} spørgsmål.", paused, no lock-screen metadata, "Start forfra", done saved`,
    y12.phase === "done" && (await phl()).startsWith("Færdig – du har hørt alle") && (await phl()).includes(String(inTopic.length)) && y12p.paused && (await metaNull()) && (await lab()) === "Start forfra" && y12k.done === true && y12.i === "0", { y12, y12k, y12p, phl: await phl() });
  await tap(".lytplay", 350);
  const y12r = await ly();
  check(`${tagY} · Y12: Start forfra plays item 1 from its question`, y12r.i === "0" && y12r.phase === "q" && !(await player()).paused && (await stored()).done === false, y12r);
  for (let k = 0; k < inTopic.length - 1; k++) await tap(".lytnext", 200);
  await tap(".lytnext", 300);
  const y12n = await ly();
  check(`${tagY} · Y12: Næste on the last item goes straight to the end`, y12n.phase === "done" && (await player()).paused && (await lab()) === "Start forfra", y12n);

  // ── Y13 · the language buttons change the view in place ──
  await clearAll(); await open("#lyt");
  await tap(".lytplay", 300); await tap(".lytplay", 250);   // playing, then paused mid-item
  const before13 = await ev(`({ hash: location.hash, ...document.querySelector(".lytplayer").dataset })`);
  await tap(".langbtn", 300);
  const after13 = await ev(`({ hash: location.hash, ...document.querySelector(".lytplayer").dataset })`);
  const tab13 = await text('#tabs button[data-go="#lyt"]'), tabs13 = await ev(`[...document.querySelectorAll("#tabs button")].map(b => b.textContent.trim()).join("|")`);
  check(`${tagY} · Y13: the language button keeps the hash, item, phase and paused state; the Lyt tab reads "Listen"`, JSON.stringify(before13) === JSON.stringify(after13) && tab13 === "Listen" && tabs13 === "Study|Listen|Topic words|Pictures|Test" && before13.playing === "0", { before13, after13, tabs13 });
  await tap(".langbtn", 300);
  check(`${tagY} · Y13: and back to Danish`, (await text('#tabs button[data-go="#lyt"]')) === "Lyt");
  const en0 = await ev(visibleEn);
  await tap("#enToggle", 250);
  const en1 = await ev(visibleEn), hash13 = await hashNow();
  await tap("#enToggle", 250);
  check(`${tagY} · Y13: "Skjul engelsk" hides every English line in place, and shows them again`, en0 > 0 && en1 === 0 && hash13 === "#lyt" && (await ev(visibleEn)) === en0, { en0, en1 });

  // ── Y14 · layout at 375 and 1280, light and dark ──
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    const w = `${tagY} · Y14 ${width}px ${dark ? "dark" : "light"}`, nm = `lyt-${width}-${dark ? "dark" : "light"}`;
    await setViewport(width, dark); await clearAll(); await open("#lyt");
    const m = await ev(`(() => { const tabs = document.querySelector("#tabs"), bs = [...tabs.querySelectorAll("button")], h = s => [...document.querySelectorAll(s)].map(b => Math.round(b.getBoundingClientRect().height));
      return { hscroll: document.documentElement.scrollWidth > window.innerWidth, tabTops: [...new Set(bs.map(b => b.offsetTop))], tabOver: tabs.scrollWidth > tabs.clientWidth,
        first: document.querySelector("#app > .hello").nextElementSibling.classList.contains("lytplayer"), hello: document.querySelectorAll("#app > .hello").length,
        ctl: h(".lytctl button"), chips: h(".lytopts .chipbtn"), pause: h(".lytpause .pick button"), gseg: h(".lytchoose .gbtn") }; })()`);
    check(`${w}: no horizontal scroll; the five tabs on one row, none overflowing; the player card is right under the title`, !m.hscroll && m.tabTops.length === 1 && !m.tabOver && m.first, m);
    check(`${w}: controls, chips and pause buttons are at least 44 px tall`, [m.ctl, m.chips, m.pause, m.gseg].every(a => a.length > 0 && a.every(v => v >= 44)), m);
    await shotFull(`${nm}-ready`);
    await setKey({ sel: "alle", pause: 10, id: null, done: false }); await open("#lyt");
    await tap(".lytplay", 300); await advance(phaseIs("pause")); await tap(".lytplay", 250);
    check(`${w}: the pause phase (paused) shows the counter and the paused label`, (await ly()).phase === "pause" && (await vis(".lytleft")) && (await phl()) === "Sat på pause", await ly());
    await shotFull(`${nm}-pause`);
    await setKey({ sel: "alle", pause: 10, id: null, done: true }); await open("#lyt");
    check(`${w}: a finished list shows Færdig and "Start forfra", no current item (no position, topic or source); no horizontal scroll`, (await ly()).phase === "done" && (await lab()) === "Start forfra" && await noHScroll()
      && !(await vis(".lytpos")) && !(await vis(".lyttitle")) && !(await vis(".lytsrc")) && (await phl()).startsWith("Færdig"));
    await shotFull(`${nm}-done`);
    if (width === 375) {   // the same five tabs in English
      await setViewport(width, dark, "en"); await clearAll(); await open("#lyt");
      const e = await ev(`(() => { const tabs = document.querySelector("#tabs"), bs = [...tabs.querySelectorAll("button")];
        return { texts: bs.map(b => b.textContent.trim()).join("|"), tops: [...new Set(bs.map(b => b.offsetTop))], over: tabs.scrollWidth > tabs.clientWidth, hscroll: document.documentElement.scrollWidth > window.innerWidth,
          fs: parseFloat(getComputedStyle(bs[0]).fontSize) }; })()`);
      check(`${w} (English UI): Study|Listen|Topic words|Pictures|Test on one row, no overflow, no horizontal scroll`, e.texts === "Study|Listen|Topic words|Pictures|Test" && e.tops.length === 1 && !e.over && !e.hscroll, e);
      await shotFull(`${nm}-ready-en`);
    }
  }
  await setViewport(1280, false);

  // ── Y16 · on a phone Afspil is on the first screen (375×812 and 375×635, Danish and English UI, English lines shown) ──
  for (const [h, lg] of [[812, "da"], [635, "da"], [812, "en"], [635, "en"]]) {
    await setViewport(375, false, lg, h); await clearAll(); await open("#lyt");
    const b = await ev(`(() => { const r = document.querySelector(".lytplay").getBoundingClientRect(); return { bottom: Math.round(r.bottom), top: Math.round(r.top), h: window.innerHeight, sy: window.scrollY }; })()`);
    check(`${tagY} · Y16: 375×${h} (${lg} UI): the Afspil button is fully on the first screen`, b.bottom <= b.h && b.top >= 0 && b.sy === 0, b);
  }
  // after a choice far down the page the player comes back into view and Afspil has focus; nothing plays
  await setViewport(375, false, "da", 635); await clearAll(); await open("#lyt");
  await tap('.lytchoose .gbtn[data-mode="topic"]', 250);
  await ev(`(() => { const c = [...document.querySelectorAll('.lytopts .chipbtn[data-sel^="t:"]')].pop(); c.scrollIntoView({ block: "center" }); return 1; })()`); await sleep(200);
  const y2far = await ev(`window.scrollY`);
  await ev(`[...document.querySelectorAll('.lytopts .chipbtn[data-sel^="t:"]')].pop().click(); 1`);
  const inView = await waitFor(`(() => { const r = document.querySelector(".lytplay").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; })()`, 4000);
  const y2f = await ev(`({ focused: document.activeElement === document.querySelector(".lytplay"), paused: ${AUDIO}.paused, src: ${AUDIO}.getAttribute("src") || "", phase: document.querySelector(".lytplayer").dataset.phase })`);
  check(`${tagY} · Y16: after a topic chip (page scrolled to ${y2far} px) the player is in view, Afspil has focus, nothing plays`, inView && y2f.focused && y2f.paused && y2f.src === "" && y2f.phase === "ready", { inView, y2far, y2f });
  await tap('.lytchoose .gbtn[data-mode="exam"]', 250);
  await ev(`(() => { const c = [...document.querySelectorAll('.lytopts .chipbtn[data-sel^="s:"]')].pop(); c.scrollIntoView({ block: "center" }); return 1; })()`); await sleep(600);
  await ev(`[...document.querySelectorAll('.lytopts .chipbtn[data-sel^="s:"]')].pop().click(); 1`);
  const y16s = await waitFor(`(() => { const r = document.querySelector(".lytplay").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && document.activeElement === document.querySelector(".lytplay"); })()`, 4000);
  check(`${tagY} · Y16: the same after a sitting chip`, y16s && (await player()).paused, { y16s, st: await ev(`(() => { const r = document.querySelector(".lytplay").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, sy: scrollY, h: innerHeight, act: document.activeElement.className, hash: location.hash, mode: document.querySelector(".gbtn[aria-pressed=true]").dataset.mode }; })()`) });
  await setViewport(1280, false);

  // ── Y15 · the rest is unaffected: a Lær speaker button still plays and pauses after the playlist has played ──
  await clearAll(); await open("#lyt");
  await tap(".lytplay", 300);
  await ev(`location.hash = "#q/${EXP[0]}"; 1`); await sleep(400);
  const y15a = await player();
  await tap("#s1 .card .au", 300);
  const y15b = await player(), y15on = await ev(`document.querySelectorAll(".au.on").length`);
  await tap("#s1 .card .au", 250);
  const y15c = await player();
  check(`${tagY} · Y15: after the playlist, the Lær speaker button plays the question clip and a second tap pauses; one <audio>`,
    y15a.paused && y15b.src === await clip(EXP[0], "q") && !y15b.paused && y15on === 1 && y15c.paused && y15c.audios === 1 && (await metaNull()), { y15a, y15b, y15on, y15c });

  // ── done ──
  await unstub(stubId);
  await clearAll();
  await ev(`location.hash = "#laer"; 1`); await sleep(150);
  check(`${tagY} · no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
}

// ── Præsentation link (PD3-10): the Lær start screen links to praesentation.html (Delprøve 1). Uses only the start screen, so it runs on BOTH builds. ──
{
  const tagP = "PD3-10";
  const errorsBefore = consoleErrors.length;
  const PRES = "#app > .hello a.preslink";
  const num = sel => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const click = sel => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
  const tap = async (sel, ms = 300) => { await click(sel); await sleep(ms); };
  const linkState = () => ev(`(() => { const l = document.querySelector(${JSON.stringify(PRES)}); if (!l) return null;
    const da = l.querySelector(".da"), en = l.querySelector(".en"), cs = e => e ? getComputedStyle(e).display : null;
    return { n: document.querySelectorAll(${JSON.stringify(PRES)}).length, href: l.getAttribute("href"), target: l.hasAttribute("target"), da: da ? da.textContent.trim() : null, en: en ? en.textContent.trim() : null,
      daDisplay: cs(da), enDisplay: cs(en), icon: !!l.querySelector("svg"), hash: location.hash }; })()`);
  await ev(`localStorage.removeItem("pd3.oral.en"); 1`);

  // P1 · the link on the start screen, in the first screen, at 375 and 1280 px, light and dark
  for (const [width, dark] of [[375, false], [375, true], [1280, false], [1280, true]]) {
    const w = `${tagP} · P1 ${width}px ${dark ? "dark" : "light"}`;
    await setViewport(width, dark, "da", width < 600 ? 812 : 800); await open("#laer");
    const m = await ev(`(() => { const ls = document.querySelectorAll(${JSON.stringify(PRES)}), l = ls[0];
      if (!l) return { n: ls.length };
      const r = l.getBoundingClientRect(), da = l.querySelector(".da"), en = l.querySelector(".en");
      return { n: ls.length, href: l.getAttribute("href"), target: l.hasAttribute("target"), da: da && da.textContent.trim(), en: en && en.textContent.trim(), icon: !!l.querySelector("svg"),
        h: Math.round(r.height), bottom: Math.round(r.bottom), innerH: innerHeight, hscroll: document.documentElement.scrollWidth > innerWidth }; })()`);
    check(`${w}: one link a.preslink in the title block to praesentation.html (same tab), "Delprøve 1: præsentation" over "Part 1: presentation" and an arrow, at least 40 px tall, inside the first screen, no horizontal scroll`,
      m.n === 1 && m.href === "praesentation.html" && m.target === false && m.da === "Delprøve 1: præsentation" && m.en === "Part 1: presentation" && m.icon && m.h >= 40 && m.bottom <= m.innerH && !m.hscroll, m);
    await shot(`pres-link-${width}-${dark ? "dark" : "light"}`);
  }

  // P2 · only on the Lær start screen
  const none = {};
  for (const h of ["#lyt", "#test", "#q/2018s-A-1A"]) { await open(h); none[h] = await num("a.preslink"); }
  check(`${tagP} · P2: no Præsentation link on #lyt, #test or a question view`, Object.values(none).every(v => v === 0), none);

  // P3 · the language button and "Skjul engelsk" work in place
  await setViewport(375, false, "da", 812); await open("#laer");
  const p3a = await linkState();
  await tap(".langbtn", 300);
  const p3b = await linkState();
  await tap(".langbtn", 300);
  check(`${tagP} · P3: the language button keeps #laer and the link (same href, same Danish and English lines)`,
    !!p3a && !!p3b && p3b.hash === "#laer" && p3b.n === 1 && p3b.href === "praesentation.html" && p3b.da === p3a.da && p3b.en === p3a.en && (await linkState()).hash === "#laer", { p3a, p3b });
  await tap("#enToggle", 300);
  const p3c = await linkState();
  await tap("#enToggle", 300);
  const p3d = await linkState();
  check(`${tagP} · P3: "Skjul engelsk" hides only the English line of the link (Danish stays), and shows it again`,
    !!p3c && !!p3d && p3c.enDisplay === "none" && p3c.daDisplay !== "none" && p3c.hash === "#laer" && p3d.enDisplay !== "none" && p3d.daDisplay !== "none" && p3d.hash === "#laer", { p3c, p3d });

  // P4 · a tap opens praesentation.html in the same tab
  await tap("a.preslink", 100);
  const p4 = await waitFor(`location.pathname.endsWith("/praesentation.html")`, 6000);
  await sleep(300);
  check(`${tagP} · P4: a tap on the link opens praesentation.html in the same tab`, p4, await ev(`location.href`));
  await open("#laer");

  // P5 · no console errors in the block (this includes the praesentation.html load of P4)
  check(`${tagP} · P5: no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
  await setViewport(1280, false);
}

// ── K · the Klip look and the three-step Lyt først (PD3-29): AC-1 to AC-7. Uses only real questions and sittings, so it runs on both builds. ──
{
  const tagK = "K";
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });   // headless: :focus and :focus-visible only match on a focused page
  const errorsBefore = consoleErrors.length;
  const Q = "2018s-A-1A", SAM = "#samtale/2018s-A", HEARD = "pd3-oral:heard:v1", KLIP = "pd3.klip.v1";
  const click = sel => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
  const tap = async (sel, ms = 300) => { const ok = await click(sel); await sleep(ms); return ok; };
  const num = sel => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const ls = k => ev(`localStorage.getItem(${JSON.stringify(k)})`);
  const stub = async src => (await send("Page.addScriptToEvaluateOnNewDocument", { source: src })).result.identifier;
  const unstub = id => send("Page.removeScriptToEvaluateOnNewDocument", { identifier: id });
  const wipe = () => ev(`(() => { ["${HEARD}", "${KLIP}", "pd3.oral.v1", "pd3-oral:rescue:v1", "pd3-oral-vocab:known:v1"].forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); return 1; })()`);
  const todayIs = () => ev(`(() => { const d = new Date(); const t = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    try { return JSON.parse(localStorage.getItem("${KLIP}")).days.includes(t); } catch (e) { return false; } })()`);
  const VOICE = `try { window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    window.__spoken = []; speechSynthesis.getVoices = () => [{ lang: "da-DK", name: "Fake" }];
    speechSynthesis.speak = u => { window.__spoken.push({ text: u.text, rate: u.rate || 1 }); setTimeout(() => u.onend && u.onend(), 50); }; speechSynthesis.cancel = () => {}; } catch (e) {}`;
  // contrast (the audit of test-klip.mjs), target sizes, focus marks and sideways scroll of the view that is open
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
  // right / almost / wrong always come with an icon and a word
  const MARKS = `[...document.querySelectorAll(".k-fb.right, .k-fb.wrong, .k-fb.almost, .lfopt.is-right .lfmark, .lfopt.is-wrong .lfmark, .verdict li.good, .verdict li.bad")]
    .filter(e => !e.closest("[hidden]")).filter(e => !(e.querySelector("svg, .k-i") && e.textContent.trim().length > 1)).map(e => e.className)`;
  const audit = async name => {
    const a = await ev(AUDIT), m = await ev(MARKS);
    check(`${tagK} · AC-6 ${name}: no sideways scroll, contrast ≥ 4.5, targets ≥ 44, visible focus, icon + word`,
      !!a && a.scroll <= 0 && !a.contrast.length && !a.small.length && !a.nofocus.length && Array.isArray(m) && !m.length, { a, m });
  };
  const step = () => ev(`[...document.querySelectorAll(".lfsteps [aria-current=step]")].map(e => e.dataset.step).join()`);
  const order = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel + " .lfstep")})].map(e => e.dataset.step).join()`);
  const playToChoices = async (scope = "") => { await click(scope + " .lfplay"); await waitFor(`!!document.querySelector(${JSON.stringify(scope + " .lfopt")})`, 6000); await sleep(100); };

  await setViewport(1280, false, "da", undefined, "1");
  await open("#laer"); await wipe();

  // AC-1: three steps in order, one current step, in the question, the follow-up and a Fri samtale step
  for (const [name, hash, scope] of [["question", "#q/" + Q, "#s1"], ["follow-up", "#q/" + Q + "/3", ".fu"], ["Fri samtale step", SAM, ".sam-step.now"]]) {
    await open(hash);
    if (name === "Fri samtale step") await tap(".samstart", 500);
    const a = await step(), o = await order(scope);
    const n0 = await num(scope + " .lfsteps [aria-current=step]");
    await playToChoices(scope);
    const b = await step();
    await tap(scope + " .lfopt", 300);
    const c = await step();
    check(`${tagK} · AC-1 ${name}: steps 1, 2, 3 in order; the one current step goes 1 → 2 → 3`,
      o === "1,2,3" && n0 === 1 && a === "1" && b === "2" && c === "3", { o, n0, a, b, c });
  }

  // AC-2: before a pick the question is neither visible nor in the accessibility tree (during step 2 it is one of the three choices)
  const leak = async () => {
    const texts = await ev(`[...document.querySelectorAll("#s1 .qtext .da, #s1 .qtext .en")].map(e => e.textContent.trim()).filter(x => x.length > 12)`);
    const vis = await ev(`(() => { const e = document.querySelector("#s1 .qtext"); return !!e && e.getClientRects().length > 0; })()`);
    await ev(`document.querySelectorAll(".lfopts").forEach(e => e.setAttribute("aria-hidden", "true")); 1`);
    const tree = await send("Accessibility.getFullAXTree");
    await ev(`document.querySelectorAll(".lfopts").forEach(e => e.removeAttribute("aria-hidden")); 1`);
    const names = tree.result.nodes.filter(n => !n.ignored).map(n => String((n.name && n.name.value) || ""));
    return { n: texts.length, vis, hit: texts.filter(x => names.some(v => v.includes(x))) };
  };
  await open("#q/" + Q);
  const l0 = await leak(), c0 = await num(".lfopt");
  await playToChoices("#s1");
  const l1 = await leak();
  check(`${tagK} · AC-2 before the first play and between play and pick the question text is hidden and not in the accessibility tree; before play there are no choices`,
    l0.n > 0 && !l0.vis && !l0.hit.length && c0 === 0 && !l1.vis && !l1.hit.length, { l0, l1, c0 });
  await open("#q/" + Q);
  await tap(".lfshow", 300);
  const shownState = await ev(`({ text: document.querySelector("#s1 .lfstep[data-step='3'] .qtext") && document.querySelector("#s1 .lfstep[data-step='3'] .qtext").getClientRects().length > 0,
    opts: document.querySelectorAll(".lfopt").length, verdict: !!document.querySelector(".lfverdict:not([hidden])"), skip: (document.querySelector(".lfskip .da") || {}).textContent, focus: document.activeElement.dataset.step })`);
  check(`${tagK} · AC-2 "Vis spørgsmålet": the text is in step 3 (focused), step 2 reads "Sprunget over", no choices, no verdict`,
    shownState.text === true && shownState.opts === 0 && !shownState.verdict && shownState.skip === "Sprunget over" && shownState.focus === "3" && (await step()) === "3", shownState);

  // AC-4: "Langsomt" plays the same clip at 0.75 and counts as a play; the next normal play runs at 1
  const rate = () => ev(`document.querySelector("body > audio").playbackRate`);
  const cnt = () => ev(`(document.querySelector(".lfcount .da") || {}).textContent || ""`);
  await open("#q/" + Q);
  await tap(".lfslow", 300);
  const r1 = await rate(), n1 = await cnt(), src1 = await ev(`document.querySelector("body > audio").getAttribute("src")`);
  await tap(".lfplay", 300);
  const r2 = await rate(), n2 = await cnt(), src2 = await ev(`document.querySelector("body > audio").getAttribute("src")`);
  await open("#lyt"); await tap(".lytplay", 400);
  const r3 = await rate();
  check(`${tagK} · AC-4 "Langsomt": rate 0.75 and count 1; the next normal play (same clip) and the playlist run at 1`,
    r1 === 0.75 && /1 gang/.test(n1) && r2 === 1 && /2 gange/.test(n2) && src1 === src2 && !!src1 && r3 === 1, { r1, r2, r3, n1, n2, src1, src2 });

  // AC-3: the rescue phrase and its speaker are in the viewport, above the bottom bar, wherever the page is scrolled
  let sid = await stub(VOICE);
  const inView = () => ev(`(() => { const bar = document.querySelector(".rpbar"), b = bar && bar.querySelector(".au"), nav = document.querySelector(".nav"); if (!b) return "no rescue button";
    const limit = getComputedStyle(nav).position === "fixed" ? nav.getBoundingClientRect().top : innerHeight;
    return [bar, b].every(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= limit + 1; }) || JSON.stringify([bar.getBoundingClientRect(), limit]); })()`);
  const sweep = async () => {
    const bad = [];
    for (const f of [0, 0.5, 1]) {
      await ev(`window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * ${f}, behavior: "instant" }); 1`); await sleep(120);
      const v = await inView(); if (v !== true) bad.push([f, v]);
    }
    return bad;
  };
  const startTest = async () => { await open("#test"); await click("#tstart"); await waitFor(`location.hash === "#test/q" && !!document.querySelector(".card.tq")`, 4000); await sleep(150); };
  for (const [w, h] of [[375, 812], [1280, 800]]) {
    await setViewport(w, false, "da", h, "1");
    for (const [name, go] of [["Lær step 1", () => open("#q/" + Q)], ["Lær step 2", () => open("#q/" + Q + "/2")], ["Lær step 3", () => open("#q/" + Q + "/3")], ["Lær step 4", () => open("#q/" + Q + "/4")],
      ["Test question", startTest], ["Fri samtale step", async () => { await open(SAM); await tap(".samstart", 500); }]]) {
      await go();
      const bad = await sweep();
      await ev(`window.__spoken = []; document.querySelector(".rpbar .au").click(); 1`); await sleep(150);
      const said = await ev(`window.__spoken.map(s => s.text)`);
      check(`${tagK} · AC-3 ${w}px ${name}: rescue phrase and speaker in view at top, middle and end; a tap says the first phrase`,
        !bad.length && said.length === 1 && /gentage spørgsmålet/.test(said[0]), { bad, said });
    }
  }

  // AC-5 and AC-6: every view, 375 and 1280 px, light and dark
  const PARTS = { "#laer": [".next.k-card", ".trow.k-door .k-tile", ".pbar.k-bar", ".heardstrip .k-klip"], "#lyt": [".lytplayer.k-card", ".btn.go.lytplay"], "#ord": [".vtopic.k-door"] };
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    const tg = `${width}px ${dark ? "dark" : "light"}`;
    await setViewport(width, dark, "da", undefined, "1");
    for (const h of ["#laer", "#lyt", "#ord", "#bil", "#test", SAM]) {
      await open(h);
      if (PARTS[h] && width === 375 && !dark) {
        const missing = [];
        for (const p of PARTS[h]) if (!(await num(p))) missing.push(p);
        check(`${tagK} · AC-5 ${h}: the shared Klip parts are used`, !missing.length, missing);
      }
      await audit(`${h} ${tg}`);
    }
    await open("#ord"); const oh = await ev(`(document.querySelector("#app .vtopic:not(.off)") || { getAttribute: () => null }).getAttribute("href")`);
    if (oh) { await open(oh); await audit(`Emneord topic ${tg}`); }
    await open("#bil/frivilligt-arbejde"); await audit(`Billeder topic ${tg}`);
    await open("#q/" + Q); await audit(`question step 1 ${tg}`);
    await playToChoices("#s1"); await audit(`choices ${tg}`);
    await tap(".lfopt:not([data-key='" + Q + "'])", 300); await audit(`wrong answer ${tg}`);
    for (const n of [2, 3, 4]) { await open(`#q/${Q}/${n}`); await audit(`question step ${n} ${tg}`); }
    await tap("#s4 .ratebtn", 200); await audit(`rated ${tg}`);
    await startTest(); await audit(`test question ${tg}`);
    const tree = await send("Accessibility.getFullAXTree");
    const said = tree.result.nodes.filter(n => !n.ignored).map(n => String((n.name && n.name.value) || "")).join(" ");
    const count = await ev(`(() => { const e = document.querySelector(".tbar .count .da"), r = e.getBoundingClientRect(); return { text: e.textContent, shown: r.width > 1 && r.height > 1 && r.right <= innerWidth }; })()`);
    check(`${tagK} · AC-5 test question ${tg}: the position "Spørgsmål 1 af n" is shown and in the accessibility tree`,
      !!count && count.shown && /^Spørgsmål 1 af \d+$/.test(count.text) && said.includes(count.text), count);
    if (width === 375 && !dark) check(`${tagK} · AC-5 Test: session bar with punch slots, answer field, no choices`,
      (await num(".tbar.k-session .k-klip li")) === await ev(`+document.querySelector(".tbar .count .da").textContent.split(" af ")[1]`) && (await num("textarea.k-input")) === 1 && (await num(".k-choice")) === 0);
    await ev(`(() => { const t = document.querySelector("#ta"); t.value = "Jeg tror, er det fordi de vil spare penge."; return 1; })()`);
    await tap(".actionbar button.go", 400); await audit(`test feedback ${tg}`);
    const fbMarks = await ev(`[...document.querySelectorAll(".fbsteps .step")].map(li => getComputedStyle(li, "::before").content)`);
    check(`${tagK} · AC-6 test feedback ${tg}: a section (here with errors) carries its number, not a check mark`,
      Array.isArray(fbMarks) && fbMarks.length >= 3 && fbMarks.every(c => !c.includes("✓")) && (await num(".verdict li.bad")) > 0, fbMarks);
    await open(SAM); await tap(".samstart", 500); await audit(`samtale running ${tg}`);
    if (width === 375 && !dark) check(`${tagK} · AC-5 Fri samtale: the big play disc, the rescue bar, no punch strip`,
      (await num(".sam-step.now .au.lfplay .k-play")) === 1 && (await num(".rp.k-ticket.soft")) >= 1 && (await num("#app .k-klip")) === 0);
    await playToChoices(".sam-step.now"); await tap(".sam-step.now .lfopt:not([data-key='" + Q + "'])", 300); await audit(`samtale answered ${tg}`);
  }
  await setViewport(375, false, "da", undefined, "1");
  await open("#q/" + Q);
  const radius = await ev(`[".au.lfplay", ".lfslow", ".actionbar .rpbar .au"].map(s => { const e = document.querySelector(s); const a = getComputedStyle(e).borderTopLeftRadius; e.focus({ focusVisible: true }); return [a, getComputedStyle(e).borderTopLeftRadius]; })`);
  const look = await ev(`(() => { const s = getComputedStyle(document.querySelector(".lfslow"));
    return { border: [parseFloat(s.borderTopWidth), s.borderTopColor], rings: [...document.querySelectorAll(".steps > .step")].map(li => { const b = getComputedStyle(li, "::before"); return [b.boxSizing, b.width, b.height]; }) }; })()`);
  check(`${tagK} · "Langsomt" is a bordered button`, look.border[0] >= 1 && !/rgba\(.*, 0\)|transparent/.test(look.border[1]), look.border);
  check(`${tagK} · every step ring, the current one too, is 40 px and on the line`, look.rings.length === 4 && look.rings.every(([box, w, h]) => box === "border-box" && w === "40px" && h === "40px"), look.rings);
  check(`${tagK} · AC-6 a focused control keeps its corner radius`, Array.isArray(radius) && radius.every(([a, b]) => a === b), radius);

  // the clock keeps its width and its left edge each second, and the colon gets no extra room
  await open(SAM); await tap(".samstart", 400);
  const clockAt = ms => ev(`(async () => { const c = document.querySelector(".sam-clock"); const t0 = Date.now; Date.now = () => t0.call(Date) + ${ms}; await new Promise(r => setTimeout(r, 1100)); Date.now = t0;
    const r = c.getBoundingClientRect(), [m, s] = c.querySelectorAll(".fig"); return { text: c.textContent, w: r.width, x: r.x, gap: s.getBoundingClientRect().left - m.getBoundingClientRect().right }; })()`);
  const k1 = await clockAt(0), k2 = await clockAt(7000), k3 = await clockAt(10000);
  check(`${tagK} · the samtale clock keeps width and left edge from second to second; the colon gap stays small`,
    Math.abs(k1.w - k2.w) < 0.6 && Math.abs(k1.w - k3.w) < 0.6 && Math.abs(k1.x - k3.x) < 0.6 && k2.gap < 6, { k1, k2, k3 });

  // reduced motion turns the punch off
  await open("#laer"); await wipe();
  await open("#q/" + Q);
  await click(".lfplay"); await waitFor(`!!document.querySelector(".heardstrip .is-punched")`, 6000);
  const moving = await ev(`getComputedStyle(document.querySelector(".heardstrip .is-punched")).animationName`);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const still = await ev(`getComputedStyle(document.querySelector(".heardstrip .is-punched")).animationName`);
  check(`${tagK} · AC-6 the new slot is punched; with reduced motion the animation is off`, moving !== "none" && still === "none", { moving, still });
  await setViewport(375, false, "da", undefined, "1");

  // heard today: only a natural end counts
  const heardRaw = JSON.parse(await ls(HEARD) || "{}");
  check(`${tagK} · a main question heard to the end is in ${HEARD} and on the strip`,
    heardRaw.v === 1 && JSON.stringify(heardRaw.ids) === JSON.stringify([Q]) && (await ev(`document.querySelector(".heardstrip .heardn .da").textContent`)) === "1 hørt i dag", heardRaw);
  for (const [what, act] of [["a tab", () => ev(`location.hash = "#lyt"; 1`)], ["the rescue button", () => click(".rpbar .au")], ["the switch", () => click(".lfcb")]]) {
    await open("#laer"); await wipe();
    await setViewport(375, false, "da", undefined, "1");
    await open("#q/" + Q);
    await click(".lfplay"); await sleep(200); await act(); await sleep(2600);
    check(`${tagK} · AC-7 play, then ${what} at once: nothing counts as heard`, (await ls(HEARD)) === null, await ls(HEARD));
  }
  await ev(`localStorage.setItem("${HEARD}", '{"v":1,"d":5,"ids":"x"}'); 1`);
  await open("#laer");
  check(`${tagK} · AC-7 a wrong-shaped ${HEARD} does not break the page`, (await num(".heardstrip li")) === 6 && (await num(".heardstrip li.is-done")) === 0);

  // AC-7: opening pages is not practice, and it rewrites no saved key
  await wipe();
  const SEED = { "pd3.oral.v1": '{"rate":{"2018s-A-1A":"k"}}', "pd3-oral-vocab:known:v1": '{"a":1}', "pd3-oral:rescue:v1": "0", "pd3.pres.v1": '{"v":1,"text":""}', "pd3.idag.v1": '{"v":1,"oral":"2030-01-01"}' };
  await ev(`(() => { for (const [k, v] of Object.entries(${JSON.stringify(SEED)})) localStorage.setItem(k, v); return 1; })()`);
  for (const h of ["#laer", "#lyt", "#ord", "#bil", "#test", SAM, "#q/" + Q, `#q/${Q}/4`]) await open(h);
  const after = await ev(`Object.fromEntries(${JSON.stringify(Object.keys(SEED))}.map(k => [k, localStorage.getItem(k)]))`);
  check(`${tagK} · AC-7 opening every view writes no day and leaves the saved keys byte for byte`, (await ls(KLIP)) === null && JSON.stringify(after) === JSON.stringify(SEED), { after, klip: await ls(KLIP) });

  // AC-7: each finish writes today
  const answerTest = async text => {
    await startTest();
    for (let i = 0; i < 8; i++) {
      await ev(`(() => { document.querySelector("#ta").value = ${JSON.stringify(text)}; return 1; })()`);
      await tap(".actionbar button.go", 250);
      await waitFor(`location.hash === "#test/fb"`);
      const last = await ev(`/Se resultatet/.test(document.querySelector(".actionbar button.go").textContent)`);
      await tap(".actionbar button.go", 300);
      if (last) return waitFor(`location.hash === "#test/done"`);
      await waitFor(`location.hash === "#test/q" && !!document.querySelector("#ta")`);
    }
    return false;
  };
  await wipe(); const blank = await answerTest("  ");
  check(`${tagK} · AC-7 a Test with only blank answers writes no day`, blank === true && (await ls(KLIP)) === null, await ls(KLIP));
  await wipe(); const done = await answerTest(SAMPLE.clean);
  check(`${tagK} · AC-7 a finished Test writes today`, done === true && await todayIs() === true, await ls(KLIP));
  await wipe(); await open(`#q/${Q}/4`); await tap("#s4 .ratebtn", 200);
  check(`${tagK} · AC-7 rating a question in step 4 writes today`, await todayIs() === true, await ls(KLIP));
  const finishSam = async () => {
    await setViewport(375, false, "da", undefined, "0");
    await open(SAM); await tap(".samstart", 400);
    for (let i = 0; i < 12 && await num(".samgo"); i++) await tap(".samgo", 250);
    return num(".sam-end");
  };
  await wipe(); const end = await finishSam();
  check(`${tagK} · AC-7 moving past the last Fri samtale step writes today`, end === 1 && await todayIs() === true, { end, klip: await ls(KLIP) });
  await wipe(); await open("#laer");
  await ev(`window.klipDay = undefined; 1`);
  await ev(`location.hash = "#q/${Q}/4"; 1`); await sleep(400);
  const nBefore = consoleErrors.length;
  await tap("#s4 .ratebtn", 200);
  check(`${tagK} · AC-7 with klipDay gone nothing throws`, consoleErrors.length === nBefore && (await num('.ratebtn[aria-pressed="true"]')) === 1, consoleErrors.slice(nBefore));

  await setViewport(375, false, "da", undefined, "1");
  await wipe(); await open("#lyt"); await tap(".lytplay", 300);
  for (let i = 0; i < 3; i++) await tap(".lytnext", 300);
  check(`${tagK} · AC-7 the playlist with "Næste" three times writes no day`, (await ls(KLIP)) === null, await ls(KLIP));
  await open("#lyt"); await tap(".lytplay", 300);
  for (let i = 0; i < 12; i++) { await ev(`document.querySelector("body > audio").dispatchEvent(new Event("error")); 1`); await sleep(250); }
  check(`${tagK} · AC-7 a playlist whose clips fail writes no day`, (await ls(KLIP)) === null, await ls(KLIP));
  await open("#lyt"); await tap('.gbtn[data-mode="all"]', 100); await click('.lytpause .pick button[data-s="10"]'); await tap(".lytplay", 300);
  for (let i = 0; i < 240 && await ls(KLIP) === null; i++) {
    await ev(`(() => { const a = document.querySelector("body > audio"); if (!a.paused && isFinite(a.duration) && a.currentTime < a.duration - 0.2) a.currentTime = a.duration - 0.05; return 1; })()`); await sleep(250);
  }
  check(`${tagK} · AC-7 three answers heard to the end in the playlist write today`, await todayIs() === true, await ls(KLIP));

  // AC-7: the language button and the theme keep the current step
  await open("#q/" + Q); await playToChoices("#s1");
  const sBefore = await step();
  await tap(".langbtn", 300); const sLang = await step();
  await tap(".themebtn", 300); const sTheme = await step();
  await tap(".langbtn", 300);
  check(`${tagK} · AC-7 language and theme switches keep the current step`, sBefore === "2" && sLang === "2" && sTheme === "2", { sBefore, sLang, sTheme, theme: await num(".themebtn") });

  await unstub(sid);
  check(`${tagK} · no console errors`, consoleErrors.length === errorsBefore, consoleErrors.slice(errorsBefore, errorsBefore + 5));
  await wipe();
  await setViewport(1280, false);
}

await ev(`try { localStorage.setItem("pd3.lang", "da"); } catch (e) {} 1`);

await send("Emulation.setDeviceMetricsOverride", { width: 0, height: 0, deviceScaleFactor: 0, mobile: false }).catch(() => {});
chrome.kill();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
