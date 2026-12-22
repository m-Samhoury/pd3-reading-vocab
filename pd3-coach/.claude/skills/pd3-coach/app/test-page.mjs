// Whole-page regression test for the Assisted Learning page (headless Chrome over CDP, Node 22+).
//   node .claude/skills/pd3-coach/app/test-page.mjs "file:///…/assisted-learning.html" <scratch-dir> [port]
// Prints one "ok"/"FAIL" line per check and "errors: [...]" with any uncaught page exception.
// Covers Find ord, Forklar mere + translate, lesson cards (tips, pairs, "Med:"), all exercise types,
// the confusables drill, Øvelse, random sessions, sentence lengths and the translate-after-answer row, the Læsning 2B labels,
// the five-link top bar, Find ord under Mere, the dropped drills' URLs.
// Exit code 0 only if no check printed FAIL and the page threw no uncaught exception. Chrome runs muted.
// Run it after every change to the page: a past edit silently deleted Find ord / Forklar mere.
import { spawn } from "node:child_process";
import { writeFileSync, rmSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
const [, , url, out, port = "9363"] = process.argv;
const profile = out + "/profr8"; rmSync(profile, { recursive: true, force: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--no-first-run", "--mute-audio", "about:blank"], { stdio: "ignore" });
setTimeout(() => { console.log("SAFETY TIMEOUT"); try { chrome.kill(); } catch {} process.exit(2); }, 600000);
let tabs; for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pending = {}; const errs = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.exception?.description?.slice(0,700)); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push("console: " + d.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300)); if (pending[d.id]) { pending[d.id](d); delete pending[d.id]; } };
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); return r.result.exceptionDetails ? "ERR " + r.result.exceptionDetails.exception?.description?.slice(0,200) : r.result.result.value; };
await send("Runtime.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: url + "#find" }); await sleep(4000); await ev(`window.alert = () => {}`);
let failed = 0;
const ok = (name, v) => { const bad = typeof v === "string" && v.startsWith("ERR"); if (bad) failed++; console.log((bad ? "FAIL " : "ok   ") + name + ": " + JSON.stringify(v).slice(0, 260)); };
const chk = (name, cond, detail) => { if (!cond) failed++; console.log((cond ? "ok   " : "FAIL ") + name + (cond ? "" : ": " + JSON.stringify(detail).slice(0, name.startsWith("PD3-35") || name.startsWith("PD3-33 fault 9 answered") ? 6000 : 400))); };
ok("find view", await ev(`(()=>{ const i=$("#fq"); i.value="blandet andet"; i.oninput(); return [$("#fmeta").textContent, [...document.querySelectorAll(".hit .gname")].map(x=>x.textContent).slice(0,2)]; })()`));
ok("find → explain", await ev(`(()=>{ const i=$("#fq"); i.value="imidlertid"; i.oninput(); $("[data-explain]").click(); return [$("#explain").open, $("#explain .big").textContent, !!$("#explain .tipbox"), [...document.querySelectorAll("#explain .warnbox")].map(x=>x.innerText.slice(0,60))]; })()`));
ok("translate button", await ev(`(async()=>{ const b=$("#explain button.tr"); b.click(); await new Promise(r=>setTimeout(r,2500)); return b.parentElement.querySelector(".trl")?.textContent; })()`));
await ev(`$("#exClose").click(); location.hash=""`); await sleep(300);
ok("find bar from #find", await ev(`[$("#findbar").classList.contains("open"), location.hash, !!$("#go")]`));
ok("find bar close/open", await ev(`(async()=>{ $("#fqClose").click(); await new Promise(r=>setTimeout(r,500)); const shut=[$("#findbar").classList.contains("open"), $("#findbar").inert, $("#fq").value];
  S={queue:[{kind:"teach",id:"fordi"}],i:0,results:[],graded:new Set(),title:"t"}; step(); const before=$("#app").innerHTML; findOpen(); const i=$("#fq"); i.value="fordi"; i.oninput();
  const open=[$("#findbar").classList.contains("open"), !$("#findbar").inert, document.querySelectorAll("#hits .hit").length, $("#app").innerHTML===before];
  i.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true})); await new Promise(r=>setTimeout(r,500)); const r=[shut, open, $("#findbar").classList.contains("open"), !!S]; home(); return r; })()`));
await ev(`$("#findLink").click(); $("#fq").value="medføre"; $("#fq").oninput()`); await sleep(700); writeFileSync(`${out}/findbar.png`, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
await ev(`$("#fqClose").click()`); await sleep(600);
ok("home", await ev(`[$("#go").textContent, $("#conf").textContent, document.querySelectorAll(".pchip").length]`));
// PD3-4 T-P1: the top bar has five links, I dag · Mundtlig · Skriv · Læs · Ord (hrefs, marking, language switch in place)
const S0 = "https://m-samhoury.github.io/pd3-reading-vocab/";
const NAV5 = `(async () => { await document.fonts.ready; const n = document.querySelector(".nav"), as = [...n.querySelectorAll("a")], r = n.getBoundingClientRect();
  return { t: as.map(a => a.textContent.trim()).join("|"), h: as.map(a => (a.getAttribute("href") || "").split(${JSON.stringify(S0)}).join("")).join("|"), cur: as.map(a => a.getAttribute("aria-current") || "").join("|"),
    oneRow: new Set(as.map(a => Math.round(a.getBoundingClientRect().top))).size === 1,
    fits: n.scrollWidth <= n.clientWidth && Math.max(...as.map(a => a.getBoundingClientRect().right)) <= r.right + .5,
    page: document.documentElement.scrollWidth <= window.innerWidth,
    nofind: !document.querySelector("#navFind") && !document.querySelector('.nav a[href*="#find"]') }; })()`;
{ await ev(`home()`);
  const da = await ev(NAV5); await ev(`$(".langbtn").click()`); await sleep(150);
  const en = await ev(NAV5), findEn = await ev(`$("#findLink")?.textContent`); await ev(`$(".langbtn").click()`); await sleep(150);
  const da2 = await ev(NAV5), findDa = await ev(`$("#findLink")?.textContent`);
  chk("top bar: five links I dag · Mundtlig · Skriv · Læs · Ord", da.t === "I dag|Mundtlig|Skriv|Læs|Ord" && da.h === "index.html|mundtlig.html|index.html#door-skriv|index.html#door-laes|ord-fraser.html" && da.cur === "||||true" && da.nofind, da);
  chk("top bar: in English Today · Oral · Write · Read · Words, Find ord link follows", en.t === "Today|Oral|Write|Read|Words" && String(findEn).startsWith("Find a word"), [en, findEn]);
  chk("top bar: back in Danish", da2.t === "I dag|Mundtlig|Skriv|Læs|Ord" && String(findDa).startsWith("Find ord"), [da2, findDa]); }
const teach = id => `(()=>{ S={queue:[{kind:"teach",id:${JSON.stringify(id)}}],i:0,results:[],graded:new Set(),title:"t"}; step(); return [$(".q .prepline")?.innerText||null, $(".q .tipbox")?.innerText.replace(/\\n+/g," | ").slice(0,170)||null, document.querySelectorAll(".q .warnbox").length]; })()`;
for (const id of ["at_skyldes", "imidlertid", "at_resultere_i", "et_ansvar", "da", "fordi"]) ok("teach " + id, await ev(teach(id)));
await ev(teach("imidlertid")); writeFileSync(`${out}/tip.png`, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
ok("teach → explain", await ev(`(()=>{ $("#more").click(); return [$("#explain").open, !!$("#explain .tipbox"), document.querySelectorAll("#explain .ex").length]; })()`));
await ev(`$("#exClose").click()`);
for (const [cid, type] of [["at_medføre","meaning"],["da","sense"],["fordi","relation"],["da","cloze"],["at_skyldes","produce"],["fordi","order"],["mens","odd"]])
  ok(`ex ${cid}/${type}`, await ev(`(()=>{ S={queue:[{kind:"ex",id:${JSON.stringify(cid)},type:${JSON.stringify(type)},practice:true}],i:0,results:[],graded:new Set(),title:"t"}; step(); return $(".kind").textContent; })()`));
ok("feedback prepline", await ev(`(async()=>{ S={queue:[{kind:"ex",id:"at_resultere_i",type:"meaning",practice:true}],i:0,results:[],graded:new Set(),title:"t"}; step(); $(".opt").click(); await new Promise(r=>setTimeout(r,30)); return $("#fb .prepline")?.innerText; })()`)); ok("omvendt explain", await ev(`(()=>{ explain(DB.cards.omvendt); const t=$("#explain .ddo").innerText.replace(/\\n+/g," | ").slice(0,330); $("#exClose").click(); return t; })()`)); ok("feedback explain", await ev(`(async()=>{ S={queue:[{kind:"ex",id:"fordi",type:"relation",practice:true}],i:0,results:[],graded:new Set(),title:"t"}; step(); $(".opt").click(); await new Promise(r=>setTimeout(r,30)); $("#fb #more").click(); return [$("#explain").open, $("#explain .big").textContent]; })()`));
await ev(`$("#exClose").click()`);
ok("new pairs", await ev(`(()=>{ const ps=CONFUSABLES.filter(p=>DB.cards[p[0]]&&DB.cards[p[1]]); return [CONFUSABLES.length, ps.length, ps.filter(p=>SAME_MEANING.has(p[0]+"|"+p[1])).length]; })()`));
ok("pair eftersom/efter_at", await ev(`pairItems(["eftersom","efter_at"],3).map(x=>x.id+":"+x.s.slice(x.span[0],x.span[1]))`));
ok("pair imidlertid/dog", await ev(`(()=>{ S={queue:[{kind:"pairsame",pair:["imidlertid","dog"]}],i:0,results:[],graded:new Set(),title:"t",drill:true}; step(); return [...document.querySelectorAll(".opt")].map(b=>b.innerText.split("\\n").pop()); })()`));
ok("drill all groups", await ev(`(async()=>{ setPicked([]); home(); $("#conf").click(); const n=S.queue.length; const w=ms=>new Promise(r=>setTimeout(r,ms));
  for (let k=0;k<60 && S && S.queue && S.i<S.queue.length;k++){ if($("#ans")){ $("#ans").value="x"; $("#chk").click(); } else if($(".opt")){ const b=[...document.querySelectorAll(".opt")]; b[0].click(); b[1].click(); } await w(8); if($("#nx")&&!$("#nx").disabled) $("#nx").click(); await w(8); }
  return [n, $("#app").innerText.slice(0,60).replace(/\\n+/g," | ")]; })()`));
ok("random sessions", await ev(`(async()=>{ localStorage.clear(); const w=ms=>new Promise(r=>setTimeout(r,ms)); let n=0;
  for (let r=0;r<3;r++){ home(); startSession({}); for (let k=0;k<50 && S && S.queue && S.i<S.queue.length;k++){ if($(".opt")&&!$(".opt").disabled){ const b=[...document.querySelectorAll(".opt")]; b[0].click(); b[1]?.click(); } else if($("#idk")) $("#idk").click(); await w(5); if($("#skip")) $("#skip").click(); if($("#nx")&&!$("#nx").disabled) $("#nx").click(); n++; await w(5);} }
  return n; })()`));
ok("øvelse none", await ev(`(()=>{ localStorage.clear(); location.hash=""; setPicked(["årsag"]); home(); return [$("#exer").textContent, $("#exer").disabled]; })()`));
ok("øvelse with learned", await ev(`(async()=>{ ["fordi","da","eftersom","at_skyldes","nemlig"].forEach(id=>grade(id,4)); grade("idet",2); home(); const before=JSON.stringify(["fordi","da","idet"].map(id=>[DB.cards[id].due,DB.cards[id].history.length])); const lbl=[$("#exer").textContent,$("#exer").disabled]; $("#exer").click(); const q=S.queue.map(x=>x.id); const w=ms=>new Promise(r=>setTimeout(r,ms)); const types=[];
  for (let k=0;k<30 && S && S.queue && S.i<S.queue.length;k++){ types.push(S.queue[S.i].type||"?"); await w(5); types[types.length-1]=S.queue[S.i]?.type; if($(".opt")&&!$(".opt").disabled){ $(".opt").click(); [...document.querySelectorAll(".opt")][1]?.click(); } else if($("#idk")) $("#idk").click(); await w(8); if($("#skip")) $("#skip").click(); if($("#nx")&&!$("#nx").disabled) $("#nx").click(); await w(8); }
  const after=JSON.stringify(["fordi","da","idet"].map(id=>[DB.cards[id].due,DB.cards[id].history.length]));
  return [lbl, q, types, before===after, $("#app").innerText.slice(0,260).replace(/\\n+/g," | ")]; })()`));
ok("sentence lengths", await ev(`(()=>{ const L=[]; for (const id of Object.keys(DB.cards)) { const x=ctxSentence(DB.cards[id]); if (x) L.push(x.s.length); } L.sort((a,b)=>a-b); return {n:L.length, median:L[L.length>>1], max:L[L.length-1], over110:L.filter(x=>x>110).length}; })()`));
ok("translate after answer", await ev(`(async()=>{ S={queue:[{kind:"ex",id:"da",type:"sense",practice:true}],i:0,results:[],graded:new Set(),title:"t"}; step(); const before=!!$(".q button.tr"); $(".opt").click(); await new Promise(r=>setTimeout(r,30)); const b=$("#fb .trrow button.tr"); const label=b?.textContent; b.click(); await new Promise(r=>setTimeout(r,2500)); return [before, label, $("#fb .trrow .trl")?.textContent]; })()`));
ok("sense options", await ev(`[...document.querySelectorAll(".opt")].map(b=>b.innerText.replace(/\\n/g," "))`));
ok("base form ok", await ev(`(async()=>{ const s="Forsinkelsen skyldtes sne."; const it={kind:"ex",id:"at_skyldes",type:"produce",practice:true}; S={queue:[it],i:0,results:[],graded:new Set(),title:"t"}; step(); const gap=$(".q .gap")?true:false; $("#ans").value="skyldes"; $("#chk").click(); await new Promise(r=>setTimeout(r,30)); return [gap, S.pending.q, $("#fb h3").innerText, $("#fb .why").innerText.slice(0,80)]; })()`));
// flashcards: batches of 20, the wrong pile drilled to empty, resume, type mode, pictures, chunk, Tankegang, keys
await ev(`DB.images.fordi = { kind: "svg", svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><circle cx="60" cy="45" r="30" fill="var(--pic-a)"/></svg>', alt_da: "test", alt_en: "test" }; DB.images.da = { kind: "photo", file: "flash-img/__missing__.jpg", w: 480, h: 320, credit: "Foto: X · CC0", source: "https://example.org", license: "cc0", alt_da: "t", alt_en: "t" }; window.confirm = () => true; window.FCT = { fresh: (groups, ids, bi) => { localStorage.clear(); startFlash(groups, ids); fcEnter(bi || 0); }, ans: k => { if (!FC.flipped) fcFlip(); fcAnswer(k); } }`);
ok("fc batches", await ev(`(()=>{ localStorage.clear(); setPicked(["l3_ord"]); home(); $("#flash").click(); const s=[FC.screen, FC.st.order.length, document.querySelectorAll(".fcbat").length]; $(".fcbat[data-bi='0']").click(); return s.concat([FC.screen, FC.queue.length, new Set(FC.queue).size, fcIds(1).length]); })()`));
ok("fc wrong pile", await ev(`(()=>{ FCT.fresh(["l3_ord"], null, 0); for (let i=0;i<5;i++) FCT.ans(false); for (let i=0;i<15;i++) FCT.ans(true); const a=[FC.screen, document.querySelectorAll("#fcwrong li").length];
  $("#fcPractice").click(); FCT.ans(true); FCT.ans(true); FCT.ans(false); FCT.ans(false); FCT.ans(false); const b=[FC.screen, FC.pile.length, FC.loop]; for (let i=0;i<3;i++) FCT.ans(true);
  return a.concat(b, [FC.screen, FC.st.score[0] && FC.st.score[0].ok, FC.st.done.includes(0), document.querySelector("#fcdone .score")?.textContent]); })()`));
ok("fc resume", await ev(`(()=>{ FCT.fresh(["l3_ord"], null, 1); FCT.ans(true); FCT.ans(true); FCT.ans(false); home(); $("#flash").click(); $("#fcGo").click(); return [FC.bi, FC.queue.length, FC.st.cur && FC.st.cur.bi, FC.screen]; })()`));
ok("fc no grading", await ev(`(()=>{ const snap=()=>JSON.stringify(Object.values(DB.cards).map(c=>[c.due,c.history.length])); const before=snap(); let calls=0; const g0=grade; grade=(...a)=>{ calls++; return g0(...a); };
  FCT.fresh(["l3_ord"], null, 0); for (let i=0;i<20;i++) FCT.ans(true); grade=g0; return [FC.screen, FC.st.done.includes(0), calls, snap()===before]; })()`));
ok("fc type mode", await ev(`(()=>{ const out=[]; const run = v => { FCT.fresh(null, ["fordi"], 0); FC.dir="en"; FC.mode="type"; fcRender(); const i=$("#fcAns"); i.value=v; i.dispatchEvent(new Event("input")); $("#fcCheck").click(); return FC.result ? FC.result.kind : null; };
  out.push(run("fordi"), run("fordy"), run("hvorfor")); out.push(!!$("#fcard .face.back .prepline"), FC.screen, FC.queue.length); return out; })()`));
ok("fc pictures", await ev(`(()=>{ const out=[]; FCT.fresh(null, ["fordi"], 0); FC.dir="da"; fcRender(); out.push(!$("#fcard .face.front .fcpic"), !!$("#fcard .face.back .fcpic svg"));
  FC.dir="en"; FC.flipped=false; fcRender(); out.push(!!$("#fcard .face.front .fcpic svg"), !$("#fcard .face.back .fcpic")); return out; })()`));
ok("fc missing photo", await ev(`(async()=>{ FCT.fresh(null, ["da"], 0); FC.dir="da"; fcRender(); const before=!!$("#fcard .fcpic img"); await new Promise(r=>setTimeout(r,400)); return [before, !!$("#fcard .fcpic img"), !!$("#fcard .fcpic")]; })()`));
ok("fc chunk", await ev(`(()=>{ const id=Object.keys(DB.info).find(k=>DB.cards[k]&&DB.info[k].forms&&DB.info[k].forms.length); FCT.fresh(null,[id],0); FC.dir="da"; fcRender(); return [id, !!$("#fcard .face.back .fcchunk"), $("#fcard .fcchunk .lbl")?.textContent]; })()`));
ok("fc from tankegang", await ev(`(()=>{ localStorage.clear(); home(); tankegang(); const n=lgRows("ulogisk").reduce((a,r)=>a+r[1].length,0); $("[data-lgfc=ulogisk]").click(); return [FC.screen, FC.kind, FC.st.order.length===n, document.querySelectorAll(".fcbat").length]; })()`));
ok("fc keys", await ev(`(()=>{ FCT.fresh(null, ["fordi","da"], 0); const k=key=>document.dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true}));
  k(" "); const a=FC.flipped; k("2"); const q1=FC.queue.length; k(" "); const b=FC.flipped; k("1"); return [a, q1, b, Object.values(FC.first), FC.queue.length, FC.screen]; })()`));
await ev(`home()`);
ok("flashcards", await ev(`(()=>{ localStorage.clear(); setPicked(["årsag"]); home(); const lbl=$("#flash").textContent; $("#flash").click(); return [FC.screen, FC.st.order.length, lbl]; })()`));
await ev(`FCT.fresh(null, ["fordi","da","imidlertid"], 0); FC.dir="da"; fcRender()`); await sleep(500); writeFileSync(`${out}/fc-front.png`, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
await ev(`fcFlip()`); await sleep(800); writeFileSync(`${out}/fc-back.png`, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
await ev(`home(); setPicked(["l3_ord"]); home(); $("#flash").click()`); await sleep(300); writeFileSync(`${out}/fc-setup.png`, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
// Tankegang board + "Hvilken slags?" drill: chips for every logic card, practice only (no grading), real gaps keep the exam's options
ok("tankegang", await ev(`(()=>{ localStorage.clear(); home(); const link=!!$("#tkLink"), row=$("#logic")?.textContent; $("#tkLink").click();
  const cols=[...document.querySelectorAll(".lgcol")].map(c=>[c.querySelector("h2").textContent, c.querySelectorAll(".lgchip").length]);
  const men=[...document.querySelectorAll(".lgchip")].find(b=>b.dataset.id==="men"), derfor=[...document.querySelectorAll(".lgchip")].find(b=>b.dataset.id==="derfor");
  const ids=Object.keys(LG).length, cov=Object.keys(LG).filter(id=>DB.cards[id]).length; const noscroll=document.documentElement.scrollWidth<=document.documentElement.clientWidth;
  derfor.click(); const ex=[$("#explain").open, $("#explain .big").textContent]; $("#exClose").click();
  document.querySelector("[data-lgfc=ulogisk]").click(); const fc=FC.total; home();
  return [link, row, cols, men.textContent.replace(/\\s+/g," "), derfor.textContent.replace(/\\s+/g," "), ids, cov, noscroll, ex, fc]; })()`));
ok("logic items", await ev(`(()=>{ const it=lgItems(), by={}; it.forEach(x=>{ by[x.cat]=(by[x.cat]||0)+1; });
  const noGap=it.filter(x=>x.s.slice(x.at,x.at+x.w.length)!==x.w).length;
  return [it.length, by, "gaps not at their place:", noGap]; })()`));
ok("logic drill", await ev(`(async()=>{ localStorage.clear(); const w=ms=>new Promise(r=>setTimeout(r,ms)); const due0=JSON.stringify(Object.values(DB.cards).map(c=>[c.due,c.history.length]));
  startLogic(); const q=GS.queue, x=q[0], kinds=[...new Set(q.map(y=>y.cat))].length, texts=()=>[...document.querySelectorAll(".lgopt")].map(b=>b.textContent.replace(/^\\d/,"").trim());
  const other=LG_CATS.map(c=>c[0]).find(k=>k!==x.cat), pick=k=>$(".lgcat[data-c='"+k+"']").click();
  pick(x.cat); const right1=texts(), rightN=document.querySelectorAll(".lgopt").length;
  pick(x.cat); const right2=texts();
  pick(other); const wrong1=texts(), wrongN=document.querySelectorAll(".lgopt").length;
  pick(other); const wrong2=texts();
  pick(x.cat); const again=texts();
  [...document.querySelectorAll(".lgopt")].find(b=>b.textContent.replace(/^\\d/,"").trim().toLowerCase()===x.w.toLowerCase()).click(); await w(10);
  const h3=$("#fb h3")?.textContent, same=JSON.stringify(Object.values(DB.cards).map(c=>[c.due,c.history.length]))===due0;
  return [["queue", q.length, "kinds", kinds], ["right kind", rightN, right1, "same on re-click", JSON.stringify(right1)===JSON.stringify(right2), JSON.stringify(again)===JSON.stringify(right1)], ["wrong kind", wrongN, wrong1, "same on re-click", JSON.stringify(wrong1)===JSON.stringify(wrong2)], ["answer", x.w, h3===t("gm.right"), h3], ["SM-2 unchanged", same]]; })()`));
ok("logic give up + keys", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); startLogic(); $("#idk").click(); await w(10); const g=[$("#fb h3").textContent, document.querySelectorAll(".lgcat.right").length];
  $("#nx").click(); await w(10); const k=key=>document.dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true})); const picks=[];
  for (const n of ["1","2","3","4"]) { grLogic(GS.queue[0]); k(n); await w(5); picks.push([document.querySelector(".lgcat.sel")?.dataset.c, document.querySelectorAll(".lgopt").length]); }
  grLogic(GS.queue[0]); k("4"); await w(5); k("2"); await w(10); const k3=[$("#fb h3")?.textContent, !!$("#fb .feedback")];
  $("#gquit").click(); await w(10); const q=[$("#app").innerText.slice(0,40).replace(/\\n+/g," | ")]; home(); return [g, picks, k3, q]; })()`));
// Hvilken slags? rounds: no word twice, a wrong sentence comes back until right (the score is the first try), one kind at a time, phone width
const lgSolve = `const solve=async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); while (GS.i < GS.queue.length) { const y=GS.queue[GS.i]; $(".lgcat[data-c='"+y.cat+"']").click(); [...document.querySelectorAll(".lgopt")].find(b=>b.textContent.replace(/^\\d/,"").trim().toLowerCase()===y.w.toLowerCase()).click(); await w(5); $("#nx").click(); await w(5); } };`;
ok("logic no repeats", await ev(`(()=>{ localStorage.clear(); startLogic(); const cards=GS.queue.map(x=>x.card), distinct=new Set(cards).size, pool=new Set(lgItems().map(x=>x.card)).size;
  const twice=cards.some((c,i)=>i && c===cards[i-1]);
  return [GS.queue.length, "distinct cards in round", distinct, "distinct cards in pool", pool, "same card as neighbour", twice, "kinds", new Set(GS.queue.map(x=>x.cat)).size]; })()`));
ok("logic retry", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); ${lgSolve} localStorage.clear(); startLogic(); const n0=GS.queue.length, x=GS.queue[0];
  const wrongCat=LG_CATS.map(c=>c[0]).find(k=>k!==x.cat); $(".lgcat[data-c='"+wrongCat+"']").click(); document.querySelectorAll(".lgopt")[0].click(); await w(10);
  const afterWrong=[GS.queue.length-n0, GS.queue[GS.queue.length-1].retry, GS.queue[GS.queue.length-1].id===x.id, GS.results.length, GS.results[0].ok];
  $("#nx").click(); await w(10); await solve(); await w(10);
  return afterWrong.concat(["results at the end", GS.results.length, "queue", GS.queue.length, "first try score", GS.results.filter(r=>r.ok).length, "summary", $("#app h2")?.textContent]); })()`));
ok("logic one kind", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); ${lgSolve} localStorage.clear(); startLogic(null, "ulogisk");
  const q=GS.queue, first=[q.every(x=>x.cat==="ulogisk"), GS.title, GS.kind, q.length, new Set(q.map(x=>x.card)).size];
  await solve(); await w(10); const again=$("#gagain"); again.click(); await w(20);
  return first.concat(["after again", GS.kind, GS.queue.every(x=>x.cat==="ulogisk"), GS.title, GS.queue.length]); })()`));
ok("tankegang one-kind buttons", await ev(`(()=>{ home(); tankegang(); return [document.querySelectorAll("[data-lgdrill]").length, [...document.querySelectorAll("[data-lgdrill]")].map(b=>b.dataset.lgdrill).join(","), document.querySelector("[data-lgdrill]")?.textContent.trim()]; })()`));
await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
ok("tankegang 375px no horizontal scroll", await ev(`(()=>{ home(); tankegang(); return [document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth]; })()`));
await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200);
await ev(`home()`);
// Sortér ordene (Tankegang): both sets, a right and a wrong answer by button, the wrong pile back, keys 1–4, a real mouse drag,
// the tap fallback, the score screen, no SM-2 change, and no horizontal scroll at phone width
ok("sort start", await ev(`(()=>{ localStorage.clear(); home(); tankegang(); const btn=!!$("#soGo"); window.__snap0=JSON.stringify(Object.values(DB.cards).map(c=>[c.due,c.history.length,c.ef,c.interval]));
  $("#soGo").click(); return [btn, !!$("#soWord"), SO.set, SO.queue.length, document.querySelectorAll(".sob").length, $(".sowrd").textContent]; })()`));
ok("sort order set", await ev(`(()=>{ document.querySelector("[data-set=order]").click(); const w=SO.queue.map(id=>LG[id][1]);
  return [SO.set, SO.queue.length, [...document.querySelectorAll(".sob")].map(b=>b.dataset.b).join(","), w.every(x=>["ADV","SUB","KOO","PRAEP"].includes(x)), !!document.querySelector("[data-set=order][aria-pressed=true]")]; })()`));
ok("sort right answer", await ev(`(()=>{ document.querySelector("[data-set=logic]").click(); const id=SO.queue[SO.i], k=LG[id][0]; document.querySelector('.sob[data-b="'+k+'"]').click();
  const r=[!!$(".feedback.ok"), $(".sob.right")?.dataset.b===k, SO.first[id], soStore().words[id]]; $("#nx").click(); return r.concat(SO.i); })()`));
ok("sort wrong answer", await ev(`(()=>{ const id=SO.queue[SO.i], k=LG[id][0], wrong=SO_SETS.logic.map(b=>b[0]).find(x=>x!==k); window.__soWrong=id; document.querySelector('.sob[data-b="'+wrong+'"]').click();
  return [!!$(".feedback.bad"), $(".sob.wrong")?.dataset.b===wrong, $(".sob.right")?.dataset.b===k, $("#fb").innerText.includes("er ikke"), SO.pile.length, soStore().words[id]]; })()`));
ok("sort round, pile, score", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); const out=[];
  $("#nx").click(); await w(20);
  while (SO.pass===1 && !SO.done) { const id=SO.queue[SO.i]; document.querySelector('.sob[data-b="'+soKey(SO.set,id)+'"]').click(); await w(5); $("#nx").click(); await w(5); }
  out.push(SO.pass, SO.queue.length, SO.queue[0]===window.__soWrong, SO.i, SO.pile.length);
  document.querySelector('.sob[data-b="'+soKey(SO.set,SO.queue[0])+'"]').click(); await w(5); $("#nx").click(); await w(20);
  out.push(SO.done, $(".score")?.textContent, !!$("#soAgain"), $("#app").innerText.includes(DB.cards[window.__soWrong].word), JSON.stringify(Object.values(DB.cards).map(c=>[c.due,c.history.length,c.ef,c.interval]))===window.__snap0);
  return out; })()`));
ok("sort keys 1-4 + Enter", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); soStart("logic"); const k=key=>document.dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true}));
  k("5"); const none=SO.ans; k("2"); const a=SO.ans&&SO.ans.b, i0=SO.i; k("3"); const same=SO.ans.b===a; k("Enter"); await w(20);
  return [none, a===SO_SETS.logic[1][0], same, SO.i===i0+1]; })()`));
const mouse = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
const dr = await ev(`(()=>{ soStart("logic"); const id=SO.queue[SO.i], k=LG[id][0], r=$("#soWord").getBoundingClientRect(), b=document.querySelector('.sob[data-b="'+k+'"]').getBoundingClientRect();
  return {from:[r.x+r.width/2, r.y+r.height/2], to:[b.x+b.width/2, b.y+b.height/2]}; })()`);
const [fx, fy] = dr.from, [tx, ty] = dr.to;   // a real mouse drag: the word card to its right bucket
await mouse("mouseMoved", fx, fy); await mouse("mousePressed", fx, fy);
for (let s = 1; s <= 6; s++) await mouse("mouseMoved", fx + (tx - fx) * s / 6, fy + (ty - fy) * s / 6);
const mid = await ev(`[!!document.querySelector(".sogh"), document.querySelectorAll(".sob.over").length]`);
await mouse("mouseReleased", tx, ty); await sleep(200);
ok("sort drag with mouse", [mid, await ev(`[!!$(".feedback.ok"), !document.querySelector(".sogh"), SO.ans && SO.ans.ok]`)]);
await ev(`$("#nx").click(); soStart("logic")`); await sleep(100);
const t0 = await ev(`(()=>{ const r=$("#soWord").getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()`);
await mouse("mouseMoved", t0[0], t0[1]); await mouse("mousePressed", t0[0], t0[1]); await mouse("mouseReleased", t0[0], t0[1]); await sleep(100);
ok("sort tap picks up", await ev(`[SO.picked, !!$("#soWord.picked"), SO.ans]`));
ok("sort tap then bucket", await ev(`(()=>{ document.querySelector(".sob").click(); return [!!SO.ans, !!$(".feedback")]; })()`));
ok("sort phone width", await ev(`(async()=>{ soStart("order"); return document.documentElement.scrollWidth <= document.documentElement.clientWidth; })()`));
await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
// Mock Læsning 3: hand-written items, 4 options that never share kind of logic + word type, fixed order on re-render, review explains every option
ok("mock options", await ev(`(()=>{ localStorage.clear(); picked = []; startMock(); const all=[MK.example, ...MK.items];
  const sig = o => { const i=Object.keys(LG).find(i=>DB.cards[i] && (lowFirst(DB.cards[i].word)===o || variants(DB.cards[i].word).includes(norm(o)))); return i ? LG[i].join(".") : "?"+o; };
  const bad = all.filter(x => x.opts.length!==4 || new Set(x.opts.map(sig)).size!==4 || x.opts[x.right]!==lowFirst(x.w));
  const before = MK.items.map(x=>x.opts.join("/")).join("|"); document.querySelector('.mkcell[data-r="0"][data-o="1"]').click(); const same = MK.items.map(x=>x.opts.join("/")).join("|")===before;
  const lis = [...document.querySelectorAll(".mksents li")], shown = MK.items.filter((x,i) => { const tx = lis[i].textContent; return tx.includes(x.s) || !tx.includes(x.s.slice(0, x.at) + "(" + (i+1) + ")\\u00a0…" + x.s.slice(x.at + x.w.length)); });
  return [MK.items.length, "bad sets", bad.map(x=>x.s), "same after click", same, document.querySelectorAll(".mkrow").length, "answer shown or gap misplaced", shown.map(x=>x.s)]; })()`));
ok("mock review", await ev(`(()=>{ MK.items.forEach((x,i)=>MK.ans[i]=x.right); MK.ans[0]=(MK.items[0].right+1)%4; mockView(); $("#mkdone").click();
  return [$(".mkresult .score").textContent, document.querySelectorAll(".mkrev").length, document.querySelectorAll(".mkrev .mkok").length, $(".mkrev").innerText.includes("Svarmulighederne")]; })()`));
ok("sort 375px no horizontal scroll",await ev(`(()=>{ soStart("logic"); return [document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth]; })()`));
await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200);
await ev(`home()`);

// Læsning 2B · Indsæt tekststykket: home, data, level 1 (piece, reason, feedback, misses), level 2 (hooks),
// level 3 (letters, the review and the extras), the phone width, and screenshots of the states the plan asks for
const shot = async name => writeFileSync(`${out}/${name}`, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
ok("l2b home", await ev(`(()=>{ localStorage.clear(); l2bHome(); return [document.querySelectorAll(".lbcard").length, document.querySelectorAll(".lbtrow").length, !!$("#lbheld"), document.querySelectorAll("[data-lv]").length]; })()`));
await shot("l2b-home.png");
ok("l2b data", await ev(`(()=>{ const D=DB.l2b, bad=[];
  for (const g of D.gaps) { if (g.traps.length!==2 || g.traps[0].trap===g.traps[1].trap) bad.push("traps "+g.id); if (g.reasons.length!==3) bad.push("reasons "+g.id); if (g.src.startsWith("2022v")) bad.push("2022v gap "+g.id); }
  for (const h of D.hooks) if (h.src.startsWith("2022v")) bad.push("2022v hook "+h.id);
  for (const s of D.sets) { const letters=Object.values(s.key), uniq=new Set(letters).size===letters.length; const extras=Object.keys(s.pieces).filter(l=>!letters.includes(l)).sort().join(""); if(!uniq||extras!==Object.keys(s.extra).sort().join("")) bad.push("set "+s.id); if (s.src.startsWith("2022v")!==!!s.hold) bad.push("hold "+s.id); }
  return [D.gaps.length, D.gaps.filter(g=>!g.ai).length, D.hooks.length, D.hooks.filter(h=>!h.ai).length, D.sets.length, D.sets.filter(s=>s.hold).map(s=>s.id), "bad", bad]; })()`));
ok("l2b level 1", await ev(`(()=>{ localStorage.clear(); lbStart(1); const it=LB.queue[0];
  const b0=[...document.querySelectorAll(".lbopt")].map(b=>b.textContent).join("|"); lbRender(); const orderKept=b0===[...document.querySelectorAll(".lbopt")].map(b=>b.textContent).join("|");
  const w=it.opts.findIndex(o=>!o.ok); document.querySelector('[data-pk="'+w+'"]').click(); document.querySelector('[data-rs="0"]').click();
  const fb=!!document.querySelector(".lbfb"), pills=[...document.querySelectorAll(".lbfbt .lbpill")].map(x=>x.textContent), hl=document.querySelectorAll(".lbfull mark.hl").length;
  const miss=(JSON.parse(localStorage.getItem("pd3-assisted-learning:l2b:v1")||"{}").miss||[]).includes(it.id);
  return [orderKept, fb, pills.length>=1, hl>=1, miss, LB.phase]; })()`));
await shot("l2b-level1-feedback.png");
ok("l2b level 2", await ev(`(()=>{ localStorage.clear(); lbStart(2); const it=LB.queue[0];
  it.hooks.forEach(i=>document.querySelector('[data-tap="'+i+'"]').click()); document.querySelector("#lbcheck").click();
  const right=LB.res.at(-1).ok, shownRight=!!document.querySelector(".lbfb.ok");
  lbStart(2); const it2=LB.queue[0], wrong=it2.tokens.findIndex((x,i)=>x.trim() && !it2.hooks.includes(i));
  document.querySelector('[data-tap="'+wrong+'"]').click(); document.querySelector("#lbcheck").click();
  return [right, shownRight, LB.res.at(-1).ok, document.querySelectorAll(".lbw.bad").length]; })()`));
await shot("l2b-level2-check.png");
ok("l2b level 3", await ev(`(()=>{ localStorage.clear(); lbSetStart("s-2023s", false); const s=LB.set;
  document.querySelector('.lbcell[data-g="1"][data-l="A"]').click(); document.querySelector('.lbcell[data-g="2"][data-l="A"]').click();
  const oneRow=document.querySelectorAll('.lbcell.sel[data-l="A"]').length;
  lbSetStart("s-2023s", false);
  for (let g=1; g<=5; g++) document.querySelector('.lbcell[data-g="'+g+'"][data-l="'+s.key[g]+'"]').click();
  document.querySelector("#lbhand").click();
  return [oneRow, document.querySelector(".lbresult .score")?.textContent, document.querySelectorAll(".lbrev").length, document.querySelectorAll("[data-x]").length]; })()`));
await shot("l2b-level3-review.png");
await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
{ const r = await ev(`(()=>{ localStorage.clear(); lbSetStart("s-2023s", false); const a=[document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.documentElement.scrollWidth];
  document.querySelector('.lbcell[data-g="1"][data-l="A"]').click(); lbHand(); return a.concat([document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth]); })()`);
  chk("l2b 375px", Array.isArray(r) && r[0] === true && r[2] === true, r); }
await shot("l2b-level3-375.png");
{ const r = await ev(`(()=>{ l2bHome(); return [document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth]; })()`);
  chk("l2b home 375px", Array.isArray(r) && r[0] === true, r); }
await shot("l2b-home-375.png");
await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200);
ok("l2b home banner", await ev(`(()=>{ home(); return [!!$("#l2bGo"), document.querySelectorAll(".l2bbanner").length]; })()`));
await ev(`$("#l2bGo").scrollIntoView({ block: "center" })`); await sleep(200); await shot("l2b-home-banner.png");
await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
{ const r = await ev(`(()=>{ home(); return [!!$("#l2bGo"), document.documentElement.scrollWidth <= document.documentElement.clientWidth]; })()`);
  chk("l2b home banner 375px", Array.isArray(r) && r[0] === true && r[1] === true, r); }
await ev(`$("#l2bGo").scrollIntoView({ block: "center" })`); await sleep(200); await shot("l2b-home-banner-375.png");
{ const r = await ev(`(()=>{ localStorage.clear(); lbStart(1); const c=document.querySelector(".lbcount"); return [document.documentElement.scrollWidth <= document.documentElement.clientWidth, Math.round(c.getBoundingClientRect().right), document.documentElement.clientWidth, Math.round(c.querySelector(".mkpill").getBoundingClientRect().right)]; })()`);
  chk("l2b round counter 375px", Array.isArray(r) && r[0] === true && r[1] <= r[2], r); }
// PD3-4 T-P2: the five links sit in one row on a phone, in Danish and in English, with no sideways scroll
{ await ev(`localStorage.clear(); home()`); const da = await ev(NAV5); await ev(`$(".langbtn").click()`); await sleep(150); const en = await ev(NAV5); await ev(`$(".langbtn").click()`); await sleep(150);
  chk("top bar 375px: five links fit in one row, no sideways scroll (Danish)", da.fits === true && da.oneRow === true && da.page === true, da);
  chk("top bar 375px: five links fit in one row, no sideways scroll (English)", en.fits === true && en.oneRow === true && en.page === true && en.t === "Today|Oral|Write|Read|Words", en); }
await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200);
await ev(`home()`);

// Læsning 2B labels (PD3-7): every screen that names the drill says which 2B, in Danish and in English (clicking the language button)
const BARE2B = `/(?<![\\p{L}\\d])(?<!Læsning |LÆSNING |Reading |READING |Skriv |Writing |Delprøve |delprøve |Læseforståelse |part |Part |· )2B(?!\\d)/u`;
const visText = `(()=>{ const out=[]; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); for(let n;(n=w.nextNode());){ const e=n.parentElement; if(!e||e.closest("script,style")) continue; out.push(n.nodeValue); } return out.join(" "); })()`;
const l2bScreens = [
  ["home", `localStorage.clear(); home()`, `[$(".l2bbanner .mkpill")?.textContent, $(".l2bbanner b")?.textContent, $("#l2bGo")?.textContent.trim()]`, ["LÆSNING 2B", "Læsning 2B · Indsæt tekststykket", "Åbn Læsning 2B"], ["READING 2B", "Reading 2B · Insert the text piece", "Open Reading 2B"]],
  ["l2bHome", `localStorage.clear(); l2bHome()`, `[$$(".lbcard h3")[2]?.textContent]`, ["Niveau 3 · Mini-sæt og fulde sæt"], ["Level 3 · Mini sets and full sets"]],
  ["round counter", `localStorage.clear(); lbStart(1)`, `[$(".lbcount .mkpill")?.textContent]`, ["LÆSNING 2B"], ["READING 2B"]],
  ["round result", `localStorage.clear(); lbStart(1); LB.i = LB.queue.length; lbRender()`, `[$(".lbround .mkpill")?.textContent]`, ["LÆSNING 2B"], ["READING 2B"]],
  ["set list", `localStorage.clear(); lbSets()`, `[]`, [], []],
  ["set screen", `localStorage.clear(); lbSetStart("s-2023s", false)`, `[$(".mkpill")?.textContent]`, ["LÆSNING 2B"], ["READING 2B"]],
];
await ev(`window.$$ = window.$$ || (s => [...document.querySelectorAll(s)])`);
for (const [name, setup, probe, da, en] of l2bScreens) {
  await ev(setup); await sleep(120);
  const gotDa = await ev(probe), bareDa = await ev(`${visText}.search(${BARE2B})`);
  await ev(`$(".langbtn").click()`); await sleep(150);
  const gotEn = await ev(probe), bareEn = await ev(`${visText}.search(${BARE2B})`);
  await ev(`$(".langbtn").click()`); await sleep(120);
  chk("l2b labels da: " + name, JSON.stringify(gotDa) === JSON.stringify(da), [gotDa, da]);
  chk("l2b labels en: " + name, JSON.stringify(gotEn) === JSON.stringify(en), [gotEn, en]);
  chk("l2b no bare 2B: " + name, bareDa === -1 && bareEn === -1, [bareDa, bareEn]);
}
await ev(`home()`);

// language button: swaps texts in place, keeps the screen; "left" = interface texts still in the old language
const leftover = `(()=>{ const old=new Set(Object.values(I18N).filter(v=>v[0]!==v[1]&&!/[{<]/.test(v[0])).map(v=>(LANG==="en"?v[0]:v[1]).trim())); const out=[];
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); for(let n;(n=w.nextNode());){ const e=n.parentElement; if(!e||e.closest("script,style")) continue; const l=e.closest("[lang]"); if(l&&l!==document.documentElement) continue; if(e.closest("[inert]")) continue; const k=n.nodeValue.trim(); if(old.has(k)) out.push(k); } return out; })()`;
for (const [name, setup, probe] of [
  ["home", `localStorage.clear(); setPicked([]); home()`, `$("#go").textContent`],
  ["teach", `S={queue:[{kind:"teach",id:"fordi"},{kind:"teach",id:"da"}],i:0,results:[],graded:new Set(),title:"t"}; step()`, `[S.i, $(".q .big")?.textContent]`],
  ["feedback", `S={queue:[{kind:"ex",id:"fordi",type:"relation",practice:true}],i:0,results:[],graded:new Set(),title:"t"}; step(); $(".opt").click()`, `[!!$("#fb"), !!S.pending]`],
  ["flash setup", `localStorage.clear(); setPicked([]); startFlash(["årsag"])`, `[FC.screen, document.querySelectorAll(".fcbat").length]`],
  ["flash card", `startFlash(["årsag"]); fcEnter(0); FC.flipped = false; fcRender()`, `[FC.screen, FC.queue[0], FC.flipped]`],
  ["flash wrong pile", `startFlash(["årsag"]); fcEnter(0); const id = fcIds(0)[0]; FC.phase = "first"; FC.queue = []; FC.first = { [id]: false }; fcAdvance()`, `[FC.screen, FC.pile.length]`],
  ["flash batch done", `FC.screen = "batchDone"; FC.st.score[0] = { ok: 1, n: 2, wrong: [] }; fcRender()`, `[FC.screen, $("#fcdone .score")?.textContent]`],
  ["flash all done", `FC.screen = "allDone"; fcRender()`, `[FC.screen, !!$("#fcalldone")]`],
  ["find", `home(); $("#findLink").click(); $("#fq").value="fordi"; $("#fq").oninput()`, `[$("#findbar").classList.contains("open"), $("#fq").value, document.querySelectorAll("#hits .hit").length]`],
  ["explain", `explain(DB.cards.imidlertid)`, `[$("#explain").open]`],
  ["tankegang", `home(); tankegang()`, `[document.querySelectorAll(".lgchip").length, !!$("#lgboard")]`],
  ["logic drill", `startLogic(); $(".lgcat").click()`, `[GS.i, document.querySelectorAll(".lgopt").length]`],
  ["sort", `soStart("order")`, `[SO.i, SO.set, SO.queue.length, !!$("#soWord"), document.querySelectorAll(".sob").length]`],
  ["match", `startMatch(["årsag"])`, `[MT.i, MT.ids.length, document.querySelectorAll(".mtt").length]`],
  ["l2b home", `l2bHome()`, `[document.querySelectorAll(".lbcard").length, !!$("#lbheld")]`],
  ["l2b level 1", `localStorage.clear(); lbStart(1)`, `[LB.i, document.querySelectorAll(".lbopt").length]`],
  ["l2b level 3", `lbSetStart("s-2023s", false)`, `[LB.n, document.querySelectorAll(".lbcell").length]`],
]) {
  await ev(setup); await sleep(150);
  const before = await ev(probe);
  await ev(`$(".langbtn").click()`); await sleep(150);
  const after = await ev(probe), left = await ev(leftover), lang = await ev(`[LANG, $(".langbtn").textContent]`);
  await ev(`$(".langbtn").click()`); await sleep(100);
  const back = await ev(leftover);
  const kept = JSON.stringify(before) === JSON.stringify(after);
  ok("lang " + name, [kept ? "kept" : ["CHANGED", before, after], lang, "left:", left, "back:", back]);
  if (["l2b home", "l2b level 1", "l2b level 3"].includes(name)) chk("lang " + name + " (in place, fully translated)", kept && Array.isArray(left) && left.length === 0 && Array.isArray(back) && back.length === 0, [kept, left, back]);
  await ev(`document.querySelector("dialog[open]")?.close(); if ($("#findbar").classList.contains("open")) findClose()`); await sleep(450);
}
ok("mine create", await ev(`(()=>{ localStorage.clear(); MINE=[]; mineIndex(); mineView(null); $("#mnName").value="Test ord"; $("#mnNew").requestSubmit(); return [MINE.length, !!$("#mnq"), GROUPS[MINE[0].id][2]]; })()`));
ok("mine search+add", await ev(`(()=>{ $("#mnq").value="medføre"; mnHits(); document.querySelector("[data-mn-tog]").click(); $("#mnq").value="fordi"; mnHits(); document.querySelector('[data-mn-tog="fordi"]').click(); return [MINE[0].ids, document.querySelectorAll("#mnwords .pchip").length, groupsOf(DB.cards.fordi).includes(MINE[0].id), $("#mnhits .mnprep") ? $("#mnhits .mnprep").textContent : null]; })()`));
ok("mine as topic", await ev(`(()=>{ home(); const r=[!!$("#mineLink"), byGroup()[MINE[0].id].length]; startSession({groups:[MINE[0].id], reviews:0}); r.push(S.title, S.queue.length>0); home(); return r; })()`));
ok("mine reload", await ev(`(()=>{ MINE=mineRead(); mineIndex(); return [MINE.length, MINE[0].ids.length]; })()`));
ok("mine topics tier", await ev(`(()=>{ topicsView(); return [...document.querySelectorAll(".tvset h2")].map(h=>h.textContent); })()`));
ok("mine remove+delete", await ev(`(()=>{ mineView(MINE[0].id); $("[data-mn-rm]").click(); const n=MINE[0].ids.length; window.confirm=()=>true; $("#mnDel").click(); return [n, MINE.length, GROUP_ORDER.some(g=>g.startsWith("mine_")), !!$("#mnbox")]; })()`));
const mkG = `MINE.find(g=>g.id==="mine_mock")`;
ok("mine mock setup", await ev(`(()=>{ window.alert=()=>{}; MINE=MINE.filter(g=>g.id!=="mine_mock"); MINE.push({id:"mine_mock", name:"Mock test", ids:["at_medføre","fordi","desuden","at_betyde","at_opleve","derfor","at_forhindre"]}); mineSave(); ${mkG}.avoid = mnGuessYear(${mkG}); mineSave(); return [${mkG}.avoid, mnYears(${mkG})]; })()`));
ok("mine mock build", await ev(`(()=>{ const m=${mkG}, b=mnMockBuild(m); if(!b) return "null"; const all=[b.example,...b.items]; const cnt={}; all.forEach(x=>cnt[x.card]=(cnt[x.card]||0)+1);
  return { items: b.items.length, avoid: b.avoid, noAvoidYear: all.every(x=>x.src.slice(0,4)!==b.avoid), fourOpts: all.every(x=>new Set(x.opts).size===4), rightIsW: all.every(x=>x.opts[x.right]===lowFirst(x.w)), inGroup: all.every(x=>m.ids.includes(x.card)), maxTwo: Object.values(cnt).every(n=>n<=2) }; })()`));
ok("mine mock screen", await ev(`(()=>{ startMineMock(${mkG}.id); return [document.querySelectorAll(".mkrow").length, MK.items.length + 2]; })()`));
ok("mine mock hand in", await ev(`(()=>{ const sc0=JSON.stringify(mkStore().scores||null); startMineMock(${mkG}.id); MK.items.forEach((x,i)=>document.querySelector('.mkcell[data-r="'+i+'"][data-o="'+x.right+'"]').click()); $("#mkdone").click(); const st=mkStore(); return [st.mine["mine_mock"].length, st.mine["mine_mock"][0][1], st.mine["mine_mock"][0][3], JSON.stringify(st.scores||null)===sc0, (st.mineUsed||[]).length>0]; })()`));
ok("mine year select", await ev(`(()=>{ mineView("mine_mock"); const s=document.querySelector('[data-mn-year="mine_mock"]'); s.value=""; s.dispatchEvent(new Event("change")); return [${mkG}.avoid, document.querySelector('[data-mn-year="mine_mock"]').value]; })()`));
ok("mine level select", await ev(`(()=>{ mineView("mine_mock"); const s=document.querySelector('[data-mn-level="mine_mock"]'); s.value="medium"; s.dispatchEvent(new Event("change")); return [${mkG}.level, document.querySelector('[data-mn-level="mine_mock"]').value]; })()`));
ok("mine medium build", await ev(`(()=>{ const b=mnMockBuild(${mkG}); if(!b) return "null"; const all=[b.example,...b.items], lim=b.relaxed?140:110, cl=b.relaxed?2:1;
  return { level: b.level, relaxed: b.relaxed, items: b.items.length, shortEnough: all.every(x=>x.s.length<=lim), commas: all.every(x=>(x.s.match(/,/g)||[]).length<=cl), noBadMarks: all.every(x=>!/[;:–]/.test(x.s)) }; })()`));
ok("mine medium clean", await ev(`(()=>{ const m=${mkG}, b=mnMockBuild(m); if(!b) return "null"; const caps=mnCaps(m.ids.map(id=>DB.cards[id]).filter(Boolean)); const bad=[b.example,...b.items].filter(x=>!mnClean(x.s,caps)).map(x=>x.s); return { relaxed: b.relaxed, bad }; })()`));
ok("mine medium hand in",await ev(`(()=>{ startMineMock("mine_mock"); MK.items.forEach((x,i)=>document.querySelector('.mkcell[data-r="'+i+'"][data-o="'+x.right+'"]').click()); $("#mkdone").click(); const s=mkStore().mine["mine_mock"].slice(-1)[0]; return [s[3], s[1], s[2]]; })()`));
ok("mine mock clean-up",await ev(`(()=>{ MINE=MINE.filter(g=>g.id!=="mine_mock"); mineSave(); mineView(null); return [MINE.length, GROUP_ORDER.some(g=>g==="mine_mock")]; })()`));
ok("no daily limit", await ev(`(()=>{ const cs=cards().slice(0,20), old=cs.map(c=>c.introduced); cs.forEach(c=>c.introduced=DB.today); home(); const k=counts(), btns=[...document.querySelectorAll("[data-learn]")]; const r=[k.newLeft, k.fresh, k.newLeft===k.fresh, btns.length>0, btns.every(b=>!b.disabled)]; cs.forEach((c,i)=>c.introduced=old[i]); home(); return r; })()`));
// Dine fejl: ikke + skal/vil (grammar topic "mine": 19 pick + 17 order, incl. 8 AI-written mail items)
ok("grammar mine items", await ev(`(()=>{ const xs=grItems("mine"); return [xs.length, xs.filter(x=>x.mode==="pick").length, xs.filter(x=>x.mode==="order").length]; })()`));
ok("grammar mine board", await ev(`(()=>{ const prev=homeView; grammarHome(); const has=!!document.querySelector('[data-gt="mine"]'); document.querySelector('[data-gt="mine"]').click(); const ty=GS.type; setHomeView(prev); return [has, ty, !!document.querySelector(".q .prompt")]; })()`));
ok("grammar mine pick", await ev(`(()=>{ const x=grItems("mine").find(x=>x.mode==="pick"&&x.rule==="modal"); startGrammar("mine",[x]); document.querySelector('.opt[data-o="'+x.w+'"]').click(); return [!!document.querySelector(".feedback.ok"), (document.querySelector(".gwhy")?.textContent||"").includes("navnemåde")]; })()`));
ok("grammar mine order q", await ev(`(()=>{ const x=grItems("mine").find(x=>x.mode==="order"&&x.rule==="q"); startGrammar("mine",[x]); x.tiles.forEach((_,i)=>document.querySelector('#bank .tile[data-k="'+i+'"]').click()); $("#chk").click(); return [!!document.querySelector(".feedback.ok"), (document.querySelector(".gwhy")?.textContent||"").includes("spørgsmål")]; })()`));
ok("grammar mine ai", await ev(`(()=>{ const x=grItems("mine").find(x=>x.ai); startGrammar("mine",[x]); return [(document.querySelector(".q .kind")?.textContent||"").includes("Din mail"), !!document.querySelector(".q .kind .ai")]; })()`));
ok("grammar mine wrong order", await ev(`(()=>{ const x=grItems("mine").find(x=>x.mode==="order"&&x.rule==="sub"); startGrammar("mine",[x]); for (let i=x.tiles.length-1;i>=0;i--) document.querySelector('#bank .tile[data-k="'+i+'"]').click(); $("#chk").click(); return [!!document.querySelector(".feedback.bad"), !!document.querySelector(".feedback del")]; })()`));
await ev(`home()`);
ok("group chooser opens", await ev(`(()=>{ home(); const b=$("[data-learn]:not([disabled])"), g=b.dataset.learn; b.click(); const d=$("#gact"), r=[d.open, d.querySelectorAll(".gacts .btn").length, S===null, $("#gactTitle").textContent===glabel(g)]; d.close(); return r; })()`));
ok("chooser learn starts session", await ev(`(()=>{ home(); const g=$("[data-learn]:not([disabled])").dataset.learn; $("[data-learn='"+g+"']").click(); $("#gaLearn").click(); return [$("#gact").open, !!S, !!S && S.title.includes(gname(g))]; })()`));
ok("chooser flashcards", await ev(`(()=>{ home(); const g=$("[data-learn]:not([disabled])").dataset.learn; $("[data-learn='"+g+"']").click(); $("#gaFlash").click(); return [$("#gact").open, FC?.groups?.[0]===g]; })()`));
ok("chooser no learnt words", await ev(`(()=>{ home(); const by=byGroup(), g=GROUP_ORDER.find(x=>by[x]), cs=by[g], old=cs.map(c=>c.history); cs.forEach(c=>c.history=[]); groupActions(g); const r=[$("#gaRev").disabled, $("#gaTest").disabled, $("#gaLearn").disabled, $("#gaFlash").disabled]; cs.forEach((c,i)=>c.history=old[i]); $("#gact").close(); home(); return r; })()`));
ok("pick bar flashcards", await ev(`(()=>{ home(); const g=GROUP_ORDER.find(x=>byGroup()[x]); setPicked([g]); home(); const has=!!$("#selFlash"); $("#selFlash").click(); const r=[has, FC?.groups?.[0]===g]; setPicked([]); home(); return r; })()`));
// Match ord: the three entry points, the play rules, the summary and the 375px layout (practice only, no SM-2)
ok("match pick bar", await ev(`(()=>{ localStorage.clear(); const g=GROUP_ORDER.find(x=>byGroup()[x]); setPicked([g]); home(); const has=!!$("#selMatch"); $("#selMatch").click();
  const L=[...document.querySelectorAll('.mtt[data-col="l"]')], R=[...document.querySelectorAll('.mtt[data-col="r"]')];
  const r=[has, MT?.groups?.[0]===g, L.length>0, L.length<=6, R.length<=6, L.every(b=>groupsOf(DB.cards[b.dataset.id]).includes(g))]; setPicked([]); home(); return r; })()`));
ok("match chooser", await ev(`(()=>{ home(); const g=$("[data-learn]:not([disabled])").dataset.learn; $("[data-learn='"+g+"']").click(); $("#gaMatch").click(); return [$("#gact").open, MT?.groups?.[0]===g, !!$("#mtroot")]; })()`));
ok("match untouched group", await ev(`(()=>{ localStorage.clear(); home(); const g=$("[data-learn]:not([disabled])").dataset.learn, cs=byGroup()[g], old=cs.map(c=>c.history); cs.forEach(c=>c.history=[]);
  setPicked([g]); home(); const r=[!!$("#selMatch")]; $("#selMatch").click(); r.push(MT?.groups?.[0]===g, MT.pool.length===cs.length, !!$("#mtroot"));
  learnAll = true; home(); $("[data-learn='"+g+"']").click(); $("#gaMatch").click(); r.push(MT?.groups?.[0]===g, !!$("#mtroot"));
  learnAll = false; cs.forEach((c,i)=>c.history=old[i]); setPicked([]); home(); return r; })()`));
ok("match home", await ev(`(()=>{ localStorage.clear(); setPicked([]); home(); const b=$("#match"); const label=b?.textContent; b.click(); return [label, MT.groups, MT.pool.length===cards().filter(c=>c.meaning).length, MT.ids.length, !!$("#mtroot")]; })()`));
ok("match play", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); const tile=(c,id)=>document.querySelector('.mtt[data-col="'+c+'"][data-id="'+id+'"]');
  const pairOf=X=>MT.ids.find(y=>!MT.doneR.has(y)&&DB.cards[y].meaning===DB.cards[X].meaning);
  setPicked([]); home(); startMatch(null);
  const X=MT.ids[0]; tile("l",X).click(); tile("r",X).click();
  const locked=[tile("l",X).disabled, tile("r",X).disabled, tile("l",X).classList.contains("right"), MT.doneL.has(X), MT.doneR.has(X)];
  const A=MT.ids.find(x=>!MT.doneL.has(x)), B=MT.ids.find(y=>!MT.doneR.has(y)&&DB.cards[y].meaning!==DB.cards[A].meaning);
  tile("l",A).click(); tile("r",B).click();
  const flashing=[MT.busy, MT.doneL.size, MT.errs, tile("l",A).classList.contains("wrong"), tile("r",B).classList.contains("wrong")];
  await w(700);
  const after=[MT.busy, MT.doneL.size, MT.errs, MT.sel, !!document.querySelector(".mtt.wrong"), tile("l",A).getAttribute("aria-pressed")];
  while (MT.doneL.size < MT.ids.length) { const L=MT.ids.find(x=>!MT.doneL.has(x)); tile("l",L).click(); tile("r",pairOf(L)).click(); }
  return {locked, flashing, after, done:[MT.roundDone, !!$("#mtNext"), document.querySelector(".counter").textContent]}; })()`));
ok("match finish", await ev(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); const tile=(c,id)=>document.querySelector('.mtt[data-col="'+c+'"][data-id="'+id+'"]');
  const pairOf=X=>MT.ids.find(y=>!MT.doneR.has(y)&&DB.cards[y].meaning===DB.cards[X].meaning);
  const g=GROUP_ORDER.find(x=>byGroup()[x]); home(); startMatch([g]);
  const A=MT.ids.find(x=>!MT.doneL.has(x)), B=MT.ids.find(y=>!MT.doneR.has(y)&&DB.cards[y].meaning!==DB.cards[A].meaning);
  if (B) { tile("l",A).click(); tile("r",B).click(); await w(700); }
  const rounds=MT.rounds, shown=[];
  for (let k=0;k<rounds;k++) { while (MT.doneL.size < MT.ids.length) { const L=MT.ids.find(x=>!MT.doneL.has(x)); tile("l",L).click(); tile("r",pairOf(L)).click(); }
    shown.push(MT.roundDone); if (k<rounds-1) $("#mtNext").click(); }
  const li=[...document.querySelectorAll("#mtroot .list li")].map(x=>x.innerText.replace(/\\n/g," ")), wrong=MT.pool.filter(id=>MT.wrong.has(id));
  return {rounds, shown: shown.every(Boolean), summary: !!$("#mtAgain"), items: li.length, expect: wrong.length, line: li[0]?.includes(" = ") ?? null, lang: [...document.querySelectorAll("#mtroot .list li b")].every(b=>b.closest("[lang]")?.getAttribute("lang")==="da")}; })()`));
await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
ok("match 375px", await ev(`(()=>{ startMatch(null); return [document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth, document.querySelectorAll(".mtgrid .mtt").length]; })()`));
await shot("match-375-light.png");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] }); await sleep(200);
await shot("match-375-dark.png");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200);
await ev(`home()`);
// PD3-4 T-P3: Find ord is the first link under "Mere": opens the bar with the cursor in the field, Esc brings focus back to the link
{ const a = await ev(`(()=>{ localStorage.clear(); home(); const l = document.querySelector(".tvlinks a"); return [l?.id, l?.getAttribute("href"), l?.textContent.startsWith("Find ord"), l?.getAttribute("aria-expanded")]; })()`);
  chk("Find ord is the first link under Mere", a[0] === "findLink" && a[1] === "#find" && a[2] === true && a[3] === "false", a);
  const b = await ev(`(async()=>{ $("#findLink").focus(); $("#findLink").click(); await new Promise(r=>setTimeout(r,50)); const r={ open: $("#findbar").classList.contains("open"), inert: $("#findbar").inert, exp: $("#findLink").getAttribute("aria-expanded"), focus: document.activeElement.id };
    $("#fq").value="fordi"; $("#fq").oninput(); await new Promise(r=>setTimeout(r,300)); r.hits = document.querySelectorAll("#hits .hit").length; return r; })()`);
  chk("Find ord link opens the find bar with the cursor in the search field", b.open === true && b.inert === false && b.exp === "true" && b.focus === "fq" && b.hits > 0, b);
  const c = await ev(`(async()=>{ $("#fq").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true})); await new Promise(r=>setTimeout(r,500)); return { open: $("#findbar").classList.contains("open"), focus: document.activeElement.id, exp: $("#findLink").getAttribute("aria-expanded") }; })()`);
  chk("Esc closes the find bar and puts focus back on Find ord", c.open === false && c.focus === "findLink" && c.exp === "false", c);
  await ev(`document.activeElement.blur(); location.hash = "#find=fordi"`); await sleep(300);
  const d = await ev(`[$("#findbar").classList.contains("open"), $("#fq").value, location.hash]`);
  chk("#find=fordi still opens the find bar with the word", d[0] === true && d[1] === "fordi" && d[2] === "", d);
  const e0 = await ev(`[document.activeElement.id, $("#fq").value]`);
  const e = await ev(`(async()=>{ findClose(); await new Promise(r=>setTimeout(r,500)); return [$("#findbar").classList.contains("open"), document.activeElement.id]; })()`);
  chk("closing a bar opened by URL (no opener focused) puts focus on Find ord", e0[0] === "fq" && e[0] === false && e[1] === "findLink", [e0, e]);
  // the ✕ button closes it the same way, and the link is scrolled into view (it sits at the bottom of the home screen)
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 600, deviceScaleFactor: 1, mobile: false }); await sleep(200);
  const f = await ev(`(async()=>{ window.scrollTo(0, 0); await new Promise(r=>setTimeout(r,50)); $("#findLink").focus(); $("#findLink").click(); await new Promise(r=>setTimeout(r,100)); window.scrollTo(0, 0); await new Promise(r=>setTimeout(r,300)); $("#fqClose").click(); await new Promise(r=>setTimeout(r,600));
    const b = $("#findLink").getBoundingClientRect(); return { open: $("#findbar").classList.contains("open"), focus: document.activeElement.id, exp: $("#findLink").getAttribute("aria-expanded"), inView: b.top >= 0 && b.bottom <= innerHeight + 1, top: Math.round(b.top), h: innerHeight }; })()`);
  chk("✕ closes the find bar, focus back on Find ord, link scrolled into view", f.open === false && f.focus === "findLink" && f.exp === "false" && f.inView === true, f);
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200);
  // Space opens it too (role="button"), with a real key event
  await ev(`$("#findLink").focus()`); await send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 }); await sleep(200);
  const g = await ev(`[$("#findbar").classList.contains("open"), $("#findLink").getAttribute("aria-expanded"), document.activeElement.id]`);
  chk("Space on Find ord opens the find bar", g[0] === true && g[1] === "true" && g[2] === "fq", g);
  await ev(`findClose()`); await sleep(500); }
// the label does not wrap onto two lines on a phone, in Danish and in English
{ await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
  const LINES = `(()=>{ localStorage.clear(); home(); const out=[]; for (const a of document.querySelectorAll(".tvlinks a")) { const r=document.createRange(); r.selectNodeContents(a.firstChild); out.push(r.getClientRects().length); } return out; })()`;
  const da = await ev(LINES); await ev(`$(".langbtn").click()`); await sleep(150); const en = await ev(LINES); await ev(`$(".langbtn").click()`); await sleep(150);
  chk("Mere row 375px: link labels (Find ord first) stay on one line, Danish and English", Array.isArray(da) && da.length >= 3 && da.every(n => n === 1) && Array.isArray(en) && en.every(n => n === 1), [da, en]);
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false }); await sleep(200); }
// PD3-4 T-P4: the drills dropped from the top bar still open by URL and stay on the home screen
{ await ev(`home(); location.hash = "#match"`); await sleep(300);
  const m = await ev(`[typeof MT !== "undefined" && !!MT, document.querySelectorAll(".mtt").length]`);
  chk("#match opens Match ord", m[0] === true && m[1] > 0, m);
  await ev(`home(); location.hash = "#tankegang"`); await sleep(300);
  const t = await ev(`[!!$("#lgboard"), $("#lgGo")?.textContent.trim()]`);
  chk("#tankegang opens Tankegang with its Hvilken slags? button", t[0] === true && String(t[1]).includes("Hvilken slags?"), t);
  const h = await ev(`(()=>{ home(); return [!!$("#logic"), !!$("#match")]; })()`);
  chk("home still has the Hvilken slags? row and the Match ord button", h[0] === true && h[1] === true, h); }
await ev(`home()`);
// PD3-4 T-P5: the Grammatik view remembers itself across a reload and Find ord is still there
{ await ev(`localStorage.clear(); setHomeView("grammar")`); await send("Page.reload"); await sleep(4000);
  const a = await ev(`[homeView, document.querySelector('.tvseg [data-hv="grammar"]')?.getAttribute("aria-pressed"), !!document.querySelector(".tvlinks.tvfind #findLink"), !$("#go"), (() => { const l = $("#findLink"); if (!l) return null; const b = l.getBoundingClientRect(); return [Math.round(b.top), b.height > 0 && b.width > 0, b.bottom <= innerHeight]; })(), $("#findLink")?.textContent.startsWith("Find ord")]`);
  chk("Grammatik view after reload: Find ord is visible", Array.isArray(a) && a[0] === "grammar" && a[1] === "true" && a[2] === true && a[3] === true && Array.isArray(a[4]) && a[4][1] === true && a[4][2] === true && a[5] === true, a);
  const b = await ev(`(async()=>{ $("#findLink").click(); await new Promise(r=>setTimeout(r,100)); const r={ open: $("#findbar").classList.contains("open"), exp: $("#findLink").getAttribute("aria-expanded"), focus: document.activeElement.id }; $("#fq").value="fordi"; $("#fq").oninput(); await new Promise(r=>setTimeout(r,300)); r.hits=document.querySelectorAll("#hits .hit").length;
    $("#fq").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true})); await new Promise(r=>setTimeout(r,500)); r.back=document.activeElement.id; return r; })()`);
  chk("Grammatik view: Find ord opens the find bar, finds a word, Esc returns focus", b.open === true && b.exp === "true" && b.focus === "fq" && b.hits > 0 && b.back === "findLink", b);
  await ev(`setHomeView("words"); localStorage.clear(); home()`); }
await ev(`home()`);
// ---------- PD3-30: the Klip look, site navigation, reading sizes and klippekort ----------
const errsBefore = errs.length;
const size = async (w, h = 812) => { await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await sleep(120); };
const media = async (dark, reduce = false) => send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] });
const reload = async () => { await send("Page.navigate", { url: "about:blank" }); await sleep(80); await send("Page.navigate", { url }); await sleep(2500); await ev(`window.alert = () => {}; window.confirm = () => true`); };
const HELPERS = `(() => { if (window.__k) return 1;
  const parse = c => { const m = c.match(/[\\d.]+/g).map(Number), k = c.startsWith('color(') ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m.length > 3 ? m[3] : 1 }; };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const bgOf = el => { const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e); let bg = { r: 255, g: 255, b: 255, a: 1 }, skip = false;
    for (const e of chain) { const cs = getComputedStyle(e); if (cs.backgroundImage !== "none") skip = true; const c = parse(cs.backgroundColor); if (c.a > 0) { bg = blend(c, bg); if (cs.backgroundImage === "none") skip = false; } } return skip ? null : bg; };
  const opacityOf = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return o; };
  const sel = el => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).slice(0, 3).join(".") : "");
  const shown = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === "none" || c.visibility === "hidden") return false; if (e.tagName === "DIALOG" && !e.open) return false; if (e.inert) return false; } const r = el.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const OLD = ["#00677e", "#7bd2f0", "#b5ebff", "#004e60", "#fff8f8", "#fee9ed", "#fff0f3", "#1b1114", "#23191c"].map(h => "rgb(" + [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(", ") + ")");
  window.__k = { audit() {
    const bad = [], seen = new Set();
    const add = (kind, el, extra) => { const key = kind + sel(el) + (extra || ""); if (!seen.has(key)) { seen.add(key); bad.push([kind, sel(el), extra, (el.textContent || "").trim().slice(0, 24)]); } };
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) add("sideways", document.documentElement, String(document.documentElement.scrollWidth));
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) { const txt = t.nodeValue.trim(); if (!txt) continue; const el = t.parentElement; if (!el || el.closest("script,style,noscript,[hidden],.sr-only,.logo,option,svg,:disabled,[aria-disabled=true]") || !shown(el)) continue;
      const bg = bgOf(el); if (!bg) continue; const cs = getComputedStyle(el), fg0 = parse(cs.color), fg = blend({ ...fg0, a: fg0.a * opacityOf(el) }, bg), v = ratio(fg, bg);
      const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight) >= 700); if (v < (large ? 3 : 4.5)) add("contrast", el, v.toFixed(2)); }
    for (const el of document.querySelectorAll("button, input, select, [role=button], a.btn, a.brand, .nav a, .tvlinks a, .tvback, summary")) {
      if (!shown(el) || el.disabled || el.matches("input[type=checkbox], input[type=radio]")) continue;
      const r = el.getBoundingClientRect(), wordOnly = el.matches(".ew, .lbw");   // a word in a sentence is as wide as the word
      if (r.height < 43.5 || (!wordOnly && r.width < 43.5)) add("target", el, Math.round(r.width) + "x" + Math.round(r.height)); }
    for (const el of document.body.querySelectorAll("*")) { if (el.closest("svg,script,style") || !shown(el)) continue; const cs = getComputedStyle(el);
      if (/gabarito|roboto|system-ui/i.test(cs.fontFamily)) add("font", el, cs.fontFamily);
      for (const p of ["color", "backgroundColor", "borderTopColor"]) if (OLD.includes(cs[p])) add("oldcolour", el, p + " " + cs[p]); }
    // icons keep icon size (a deck drawing and the ring picture are not icons)
    for (const el of document.body.querySelectorAll("svg, .k-i")) { if (el.closest(".fcpic, .k-ringpic") || !shown(el.parentElement) || getComputedStyle(el).display === "none") continue;
      const r = el.getBoundingClientRect(), inBtn = el.closest("button, a, [role=button], summary"), min = inBtn ? 12 : 1, max = inBtn ? 32 : 48;
      if (r.width < min || r.height < min || r.width > max || r.height > max) add("icon", el.parentElement, Math.round(r.width) + "x" + Math.round(r.height)); }
    return bad; } };
  return 1; })()`;
const clickAll = `const $c = s => document.querySelector(s)?.click(); const w = ms => new Promise(r => setTimeout(r, ms));`;
const exS = (id, type) => `S = { queue: [{ kind: "ex", id: ${JSON.stringify(id)}, type: ${JSON.stringify(type)}, practice: true }], i: 0, results: [], lastType: null, graded: new Set(), title: "t" }; step();`;
const answer = `if ($c("#ans"), $("#ans")) { $("#ans").value = "xyzzy"; $c("#chk"); } else if ($(".opt:not(:disabled)")) { $c(".opt"); document.querySelectorAll(".opt:not(:disabled)")[1]?.click(); } else $c("#idk");`;
const gram = (type, done) => `startGrammar(${JSON.stringify(type)}); ${done ? `if ($("#idk")) $c("#idk"); else $c(".ew");` : ""}`;
const VIEWS = {
  home: `home()`, grammarHome: `grammarHome()`, topics: `setHomeView("words"); home(); topicsView()`, mine: `mineView()`, tankegang: `tankegang()`,
  lbHome: `l2bHome()`, lbSets: `lbSets()`,
  teach: `S = { queue: [{ kind: "teach", id: "imidlertid" }], i: 0, results: [], graded: new Set(), title: "t" }; step()`,
  meaning: exS("at_medføre", "meaning"), meaningA: exS("at_medføre", "meaning") + answer, produce: exS("at_skyldes", "produce"), produceA: exS("at_skyldes", "produce") + answer,
  order: exS("fordi", "order"), orderA: exS("fordi", "order") + `$c("#idk")`, odd: exS("mens", "odd"), oddA: exS("mens", "odd") + answer,
  pair: `S = { queue: [{ kind: "pairsame", pair: ["imidlertid", "dog"] }], i: 0, results: [], graded: new Set(), title: "t", drill: true }; step()`,
  summary: `${exS("at_medføre", "meaning")} ${answer} S.i = 1; step()`,
  verbs: gram("verbs"), verbsA: gram("verbs", 1), v2: gram("v2"), v2A: gram("v2", 1), choice: gram("prep"), choiceA: gram("prep", 1), error: gram("error"), errorA: gram("error", 1),
  logic: `startLogic()`, logicA: `startLogic(); $c(".lgcat"); $c(".lgopt")`, grSum: `startGrammar("prep"); $c("#idk"); GS.i = GS.queue.length; grStep()`,
  sort: `soStart("logic")`, sortA: `soStart("logic"); $c(".sob")`, match: `startMatch(null)`,
  matchA: `startMatch(null); const a = MT.ids[0], b = MT.ids.find(x => DB.cards[x].meaning !== DB.cards[a].meaning); mtTap("l", a); mtTap("r", a); mtTap("l", b); mtTap("r", a)`,
  fcSetup: `startFlash(null)`, fcCard: `startFlash(null); $c("#fcGo")`, fcBack: `startFlash(null); $c("#fcGo"); $c("#fcFlip")`,
  lb1: `lbStart(1)`, lb1r: `lbStart(1); $c("[data-pk]")`, lb1f: `lbStart(1); $c("[data-pk]"); $c("[data-rs]")`, lb2: `lbStart(2)`, lb2f: `lbStart(2); $c("[data-tap]"); $c("#lbcheck")`,
  lbDone: `lbStart(1); LB.i = LB.queue.length; lbRender()`, lb3: `lbSetStart("s-2023s", false); $c('.lbcell[data-g="1"][data-l="A"]'); $c("#lbtimer")`, lb3f: `lbSetStart("s-2023s", false); $c('.lbcell[data-g="1"][data-l="A"]'); lbHand()`,
  mock: `picked = []; startMock()`, mockA: `picked = []; startMock(); $c('.mkcell[data-r="0"][data-o="0"]'); $c('.mkcell[data-r="1"][data-o="1"]'); $c("#mkdone")`
};
const setView = name => `(async () => { ${clickAll} lbStop(); localStorage.removeItem("pd3-assisted-learning:fcbatch:v1"); ${VIEWS[name]}; await w(60); return 1; })()`;
await ev(HELPERS);
// G-1: every view, both widths, both themes, both languages
for (const lang of ["da", "en"]) {
  await ev(`localStorage.clear(); if (LANG !== ${JSON.stringify(lang)}) flipLang(); home()`);
  for (const width of [375, 1280]) for (const dark of [false, true]) {
    await size(width, width < 600 ? 812 : 900); await media(dark, true);
    const bad = [];
    for (const name of Object.keys(VIEWS)) {
      const r = await ev(setView(name));
      if (r !== 1) { bad.push([name, r]); continue; }
      await sleep(width < 600 ? 40 : 20);
      const a = await ev(`window.__k.audit()`);
      if (!Array.isArray(a) || a.length) bad.push([name, Array.isArray(a) ? a.slice(0, 3) : a]);
    }
    chk(`G-1 ${lang} ${width} ${dark ? "dark" : "light"}: every view: no sideways scroll, contrast 4.5:1, 44 px targets, no old colour or font`, !bad.length, bad.slice(0, 4));
  }
}
await ev(`if (LANG !== "da") flipLang(); home()`); await size(375); await media(false);
{ await ev(`home()`); await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  const f = await ev(`(() => { const s = getComputedStyle(document.activeElement); return [document.activeElement.tagName, s.outlineStyle, parseFloat(s.outlineWidth)]; })()`);
  chk("G-1 keyboard focus shows a 3 px outline", f[1] === "solid" && f[2] >= 3, f);
  await media(false, true);
  const m = await ev(`(async () => { ${clickAll} startSession({}); startGrammar("prep"); $c("#idk"); await w(50); const li = document.querySelector(".k-klip .is-punched"); return li ? getComputedStyle(li).animationName : "no slot"; })()`);
  chk("G-1 reduced motion turns the punch off", m === "none", m); await media(false); }
// G-2: navigation, theme, last control above the bottom bar, links from pd3-coach/
{ const n = await ev(`(async () => { home(); const n = document.querySelector(".nav"), r = n.getBoundingClientRect(); return { pos: getComputedStyle(n).position, gap: Math.round(innerHeight - r.bottom), cur: document.querySelector('.nav a[aria-current="true"]')?.textContent.trim() }; })()`);
  chk("G-2 375: the five links are the bottom bar and Ord is marked", n.pos === "fixed" && n.gap === 0 && n.cur === "Ord", n);
  const end = `(async () => { scrollTo(0, 1e7); await new Promise(r => setTimeout(r, 80)); const top = document.querySelector(".nav").getBoundingClientRect().top; const c = [...document.querySelectorAll("#app button, #app a, #app input, #foot")].filter(e => e.getBoundingClientRect().height > 0).map(e => e.getBoundingClientRect().bottom); return [Math.round(Math.max(...c)), Math.round(top)]; })()`;
  for (const name of ["home", "lb3", "meaningA"]) { await ev(setView(name)); await sleep(600); const e = await ev(end); chk(`G-2 375 ${name}: the last control ends above the bar`, e[0] <= e[1] + 1, e); }
  await ev(`home(); $(".themebtn").click()`); const t = await ev(`[localStorage.getItem("pd3.theme"), document.documentElement.dataset.theme]`);
  await reload(); const t2 = await ev(`[document.documentElement.dataset.theme, localStorage.getItem("pd3.theme")]`);
  chk("G-2 the theme choice is written to pd3.theme and read on load", t[0] === t[1] && (t[0] === "dark" || t[0] === "light") && t2[0] === t[0], [t, t2]);
  await ev(`localStorage.clear()`); await size(1000, 1400);
  // the pd3-coach/ copy over http: the other pages are one folder up
  const dir = path.dirname(fileURLToPath(url)), httpPort = +port - 1000;
  const server = createServer((q, res) => { const f = path.join(dir, path.basename(decodeURIComponent(q.url.split("?")[0]))); try { res.writeHead(200, { "content-type": f.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }); res.end(readFileSync(f)); } catch (e) { res.writeHead(404); res.end(); } });
  await new Promise((r, j) => { server.once("error", j); server.listen(httpPort, "127.0.0.1", r); });
  await send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/pd3-coach/assisted-learning.html` }); await sleep(2500);
  const h = await ev(`[...document.querySelectorAll("a[data-site]")].map(a => new URL(a.href).pathname + new URL(a.href).hash).join("|")`);
  chk("G-2 from pd3-coach/ every site link goes one folder up", h === "/index.html|/index.html|/mundtlig.html|/index.html#door-skriv|/index.html#door-laes|/ord-fraser.html", h);
  server.close(); await reload(); }
// G-3: reading sizes at 375 against the sizes before this change
const BASE = { set: { ".lbtext p": [309, 1.7], ".lbpieces li span": [281, 1.55] }, setdone: { ".lbrev .lbfull": [305, 1.7] }, lv1: { ".lbtext .lbctx": [309, 1.7], ".lbopt span[lang]": [250, 1.55] },
  lv1f: { ".lbfb .lbfull": [304, 1.7] }, lv2: { ".lbpiecebox": [309, 2.1] }, mock: { ".mksents li": [283, 1.7] }, mockdone: { ".mkrev .mkfull": [305, 1.65] } };
{ const setups = { set: "lb3", setdone: "lb3f", lv1: "lb1", lv1f: "lb1f", lv2: "lb2", mock: "mock", mockdone: "mockA" };
  for (const width of [375, 1280]) { await size(width, 900);
    for (const [k, sels] of Object.entries(BASE)) { await ev(setView(setups[k]));
      const got = await ev(`(() => Object.fromEntries(${JSON.stringify(Object.keys(sels))}.map(s => { const e = document.querySelector(s); if (!e) return [s, null]; const c = getComputedStyle(e), p = document.createElement("div"); p.style.cssText = "width:65ch;font:" + c.font; document.body.append(p); const ch = p.getBoundingClientRect().width; p.remove(); const b = e.closest(".lbopt"), wide = e.getBoundingClientRect().width, room = b && s.includes("span[lang]") ? b.getBoundingClientRect().right - parseFloat(getComputedStyle(b).paddingRight) - e.getBoundingClientRect().left : wide; return [s, [parseFloat(c.fontSize), parseFloat(c.lineHeight) / parseFloat(c.fontSize), room, ch, wide]]; })))()`);
      for (const [s, [w, lh]] of Object.entries(sels)) { const g = got[s];
        chk(`G-3 ${width} ${k} ${s}: 17 px, line height and width as before, at most 65ch`, !!g && g[0] >= 17 && g[1] >= lh - .01 && (width > 600 || g[2] >= w - 3) && g[4] <= g[3] + 1, g); } } }
  await size(375);
  await ev(setView("meaning")); const o = await ev(`[parseFloat(getComputedStyle($(".opt")).fontSize), parseFloat(getComputedStyle(document.body).fontSize)]`);
  chk("G-3 answer buttons and body text are not smaller than before", o[0] >= 16.8 && o[1] >= 16, o); }
// G-6: right, almost and wrong always carry an icon and a word
{ const fb = `(() => { const f = document.querySelector(".feedback"); return f ? [f.classList.contains("right") ? "right" : f.classList.contains("almost") ? "almost" : f.classList.contains("wrong") ? "wrong" : "?", f.querySelector(".k-fb-ico .k-i")?.dataset.i, f.querySelector("h3").textContent.trim().length > 0] : null; })()`;
  const typed = v => `(async () => { ${exS("fordi", "produce")} $("#ans").value = ${JSON.stringify(v)}; $("#chk").click(); return 1; })()`;
  await ev(typed("fordi")); const r = await ev(fb); await ev(typed("fordl")); const a = await ev(fb); await ev(typed("xyzzy")); const x = await ev(fb);
  chk("G-6 typed answer: right check, almost, wrong x, each with a heading", String(r) === "right,check,true" && String(a) === "almost,almost,true" && String(x) === "wrong,x,true", [r, a, x]);
  await ev(setView("meaningA")); const mc = await ev(`[...document.querySelectorAll(".opt.right, .opt.wrong")].map(b => [b.querySelector(".k-key .k-i")?.dataset.i, b.querySelector(".k-note").textContent])`);
  chk("G-6 answer buttons: icon and Rigtigt or Dit svar", mc.length >= 1 && mc.every(([i, n]) => (i === "check" && n === "Rigtigt") || (i === "x" && n === "Dit svar")), mc);
  const marks = async (name, sel) => { await ev(setView(name)); return ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e => !!e.querySelector(".k-i") && !!e.querySelector(".sr-only")?.textContent)`); };
  for (const [name, sel] of [["verbsA", ".gmark"], ["v2A", ".gmark"], ["errorA", ".ew.miss, .ew.bad"], ["matchA", ".mtt.right, .mtt.wrong"], ["mockA", ".mkcell.right, .mkcell.wrong"], ["lb2f", ".lbw.ok, .lbw.bad, .lbw.miss"]]) {
    const m = await marks(name, sel); chk(`G-6 ${name}: ${sel} has an icon and a word`, m.length > 0 && m.every(Boolean), m); }
  for (const name of ["verbsA", "v2A", "choiceA", "errorA", "logicA", "sortA"]) { await ev(setView(name)); const f = await ev(fb); chk(`G-6 ${name}: feedback with icon and heading`, !!f && ["right", "wrong"].includes(f[0]) && !!f[1] && f[2], f); }
  await ev(`(async () => { ${exS("fordi", "produce")} $("#ans").value = "xyzzy"; $("#chk").click(); return 1; })()`);
  const ov = await ev(`(() => { const b = $("#ov"); if (!b) return "no override"; b.click(); return ${fb}; })()`);
  chk("G-6 the override swaps class and icon", String(ov) === "right,check,true", ov); }
// G-7: the two drawing colours and every other CSS variable exist; a deck picture is drawn in two colours
{ const src = readFileSync(fileURLToPath(url.split("#")[0]), "utf8"), dir = path.dirname(fileURLToPath(url.split("#")[0]));
  const all = [src, ...[...src.matchAll(/assisted-learning-(?:core|extra)\.[0-9a-f]+\.js/g)].map(m => m[0]).filter((f, i, l) => l.indexOf(f) === i).map(f => readFileSync(path.join(dir, f), "utf8"))].join("\n");
  const defined = [...all.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]);
  // a name finished by the script, like var(--s-${state}), needs at least one definition with that start
  const missing = [...new Set([...all.matchAll(/var\(\s*(--[\w-]+)(\$\{)?\s*(,)?/g)].filter(m => !m[3] && !(m[2] ? defined.some(d => d.startsWith(m[1])) : defined.includes(m[1]))).map(m => m[1]))];
  chk("G-7 every var(--x) without a fallback in the page and the deck is defined", !missing.length, missing);
  for (const dark of [false, true]) {
    await media(dark);
    const r = await ev(`(async () => { home(); for (let i = 0; i < 50 && !DB.images; i++) await new Promise(r => setTimeout(r, 100));
      const id = Object.keys(DB.images || {}).find(k => { const s = DB.images[k].svg || ""; return s.includes('fill="var(--pic-b)"') && s.includes("var(--pic-a)") && DB.cards[k]; });
      if (!id) return "no drawing uses both";
      $("#app").insertAdjacentHTML("afterbegin", picHtml(DB.cards[id]));
      const f = $("#app .fcpic"), shape = f.querySelector('[fill="var(--pic-b)"]');
      const out = [getComputedStyle(f).backgroundColor, getComputedStyle(shape).fill, getComputedStyle(f).color]; f.remove(); return out; })()`);
    chk(`G-7 ${dark ? "dark" : "light"}: a drawing has its panel and both colours`, Array.isArray(r) && r[0] !== "rgba(0, 0, 0, 0)" && r[1] !== "none" && r[1] !== r[2], r);
  }
  await media(false); }
// G-8: after answering, the words Rigtigt and Dit svar follow the language button, also inside Danish text
for (const name of ["meaningA", "oddA", "pairA", "choiceA", "logicA", "sortA", "verbsA", "v2A", "errorA", "matchA", "mockA", "lb2f"]) {
  VIEWS.pairA = VIEWS.pair + ";" + answer;
  await ev(`if (LANG !== "da") flipLang(); 1`); await ev(setView(name));
  const read = words => ev(`(() => { const l = [...document.querySelectorAll(".k-note, #app .sr-only, dialog[open] .sr-only")].filter(e => e.textContent.trim()); return { n: l.length, left: l.filter(e => ${words}.includes(e.textContent.trim())).map(e => e.textContent), wrongLang: l.filter(e => e.closest("[lang]").lang !== LANG).map(e => e.textContent) }; })()`);
  await ev(`flipLang()`); const en = await read(`["Rigtigt", "Dit svar"]`);
  await ev(`flipLang()`); const da = await read(`["Right", "Your answer"]`);
  chk(`G-8 ${name}: answer words follow the language button`, en.n > 0 && da.n > 0 && ![en, da].some(r => r.left.length || r.wrongLang.length), { en, da });
}
// G-9: the session strip is one row at every width, and ends in "+n" when the cards do not fit
for (const width of [320, 375, 859, 860, 1280]) {
  await size(width, width < 600 ? 812 : 800);
  for (const [name, code] of [["flashcards", `startFlash(null); $c("#fcGo")`], ["40 cards", `startSession({}); S.queue = Array.from({ length: 40 }, () => S.queue[0]); S.i = 3; step()`]]) {
    const r = await ev(`(async () => { ${clickAll} lbStop(); localStorage.removeItem("pd3-assisted-learning:fcbatch:v1"); ${code}; await w(80);
      const box = document.querySelector(".k-session .k-klip"), li = [...box.children], bar = box.closest(".k-session").getBoundingClientRect(), x = document.querySelector(".k-session .btn").getBoundingClientRect();
      return { rows: new Set(li.map(e => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2))).size, n: li.length, total: box.dataset.marks.length, last: li.at(-1).textContent, out: li.some(e => e.getBoundingClientRect().right > bar.right + .5 || e.getBoundingClientRect().left < x.right - .5) }; })()`);
    chk(`G-9 ${width} ${name}: the strip is one row inside the bar`, r && r.rows === 1 && !r.out && r.total >= 20 && r.n >= 5 && (r.n >= r.total || r.last.startsWith("+")), r);
  }
}
await size(375);
// G-10: after every kind of answer the next button stands above the bottom bar, with the feedback in view
const press = sel => `{ const e = document.querySelector(${JSON.stringify(sel)}); if (e) { e.scrollIntoView({ block: "center" }); await w(30); e.click(); await w(30); } }`;
const typed = (inp, chk, text) => `{ const i = document.querySelector("${inp}"); i.value = "${text}"; i.dispatchEvent(new Event("input", { bubbles: true })); } ${press(chk)}`;
const gramKinds = await ev(`[...new Set([...GR_TOPICS, "mine", "logic"])].filter(k => grItems(k).length)`);
const ANSWERS = [
  ["meaning", exS("at_medføre", "meaning"), press(".opt"), "#nx"],
  ["produce, retype", exS("at_skyldes", "produce"), typed("#ans", "#chk", "xyzzy"), "#nx"],
  ["order", exS("fordi", "order"), press("#idk"), "#nx"],
  ["odd", exS("mens", "odd"), press(".opt") + press(".opt:nth-child(2)") + press("#chk"), "#nx"],
  ["pair", VIEWS.pair, press(".opt") + press(".opt:nth-child(2)"), "#nx"],
  ...gramKinds.map(k => [`grammar ${k}`, `startGrammar("${k}")`, k === "logic" ? press(".lgcat") + press(".lgopt") : `if (document.querySelector("#idk")) ${press("#idk")} else ${press(".ew")}`, "#nx"]),
  ["sort", `soStart("logic")`, press(".sob"), "#nx"],
  ["match round", `startMatch(null)`, `for (const id of [...MT.ids]) { ${press('.mtt[data-col="l"][data-id="\' + id + \'"]')} }`, "#mtNext"],
  ["flashcard", `startFlash(null); document.querySelector("#fcGo").click()`, press("#fcFlip"), "#fcYes"],
  ["flashcard typed", `startFlash(null); FC.mode = "type"; document.querySelector("#fcGo").click()`, typed("#fcAns", "#fcCheck", "xyzzy"), "#fcYes"],
  ["2B level 1", `lbStart(1)`, press("[data-pk]") + press("[data-rs]"), "[data-nx]"],
  ["2B level 2", `lbStart(2)`, press("[data-tap]") + press("#lbcheck"), "[data-nx]"]
];
ANSWERS.find(a => a[0] === "match round")[2] = `for (const id of [...MT.ids]) for (const col of ["l", "r"]) { const e = [...document.querySelectorAll(".mtt")].find(b => b.dataset.col === col && b.dataset.id === id); e.scrollIntoView({ block: "center" }); await w(20); e.click(); await w(20); }`;
for (const [width, height] of [[375, 812], [375, 667], [390, 844]]) {
  await size(width, height);
  const bad = [];
  for (const [name, start, act, next] of ANSWERS) {
    const r = await ev(`(async () => { ${clickAll} lbStop(); localStorage.removeItem("pd3-assisted-learning:fcbatch:v1"); if (typeof FC !== "undefined" && FC) FC.mode = "flip"; ${start}; await w(150); ${act}; await w(900);
      const b = document.querySelector(${JSON.stringify(next)}); if (!b) return "no next button";
      const r = b.getBoundingClientRect(), bar = document.querySelector(".nav").getBoundingClientRect().top, at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const head = document.querySelector("#fb h3, .lbfb p, #fcard .face.back, .mtt.right"), h = head.getBoundingClientRect();
      const inp = document.querySelector("#rt"), ir = inp && inp.getBoundingClientRect(), row = b.closest(".dock");
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), bar: Math.round(bar), covered: !(b === at || b.contains(at)), head: Math.round(h.top), headOut: ${JSON.stringify(name === "match round")} ? false : h.top < 0 || h.top > (row || b).getBoundingClientRect().top - 20, input: !!ir && (ir.top < 0 || ir.bottom > bar) }; })()`);
    if (typeof r !== "object" || r.top < 0 || r.bottom > r.bar || r.covered || r.headOut || r.input) bad.push([name, r]);
  }
  chk(`G-10 ${width}x${height}: after an answer the next button and the feedback are above the bar (${ANSWERS.length} kinds)`, !bad.length, bad.map(b => [b[0], b[1]]).slice(0, 12));
}
// G-11: no sideways scroll at 320 px, with 24 px browser text, or on a Mine ord mock result with long words
const wide = `(() => { const d = document.documentElement; if (d.scrollWidth <= d.clientWidth) return 0; return [d.scrollWidth - d.clientWidth, [...document.body.querySelectorAll("*")].filter(e => e.getBoundingClientRect().right > d.clientWidth + .5 && !e.closest(".findbar, dialog, .k-subnav, .tvlinks, .sr-only")).slice(-3).map(e => e.tagName + "." + e.className)]; })()`;
for (const [label, width, font] of [["320 px", 320, 16], ["24 px text", 375, 24], ["24 px text at 320 px", 320, 24]]) {
  await size(width, 812); await send("Page.enable"); await send("Page.setFontSizes", { fontSizes: { standard: font } });
  for (const lang of ["da", "en"]) {
    await ev(`if (LANG !== "${lang}") flipLang(); 1`);
    const bad = [];
    for (const name of Object.keys(VIEWS)) { await ev(setView(name)); const r = await ev(wide); if (r !== 0) bad.push([name, r]); }
    chk(`G-11 ${label} ${lang}: no sideways scroll on any view`, !bad.length, bad.slice(0, 8));
  }
}
await send("Page.setFontSizes", { fontSizes: { standard: 16 } }); await ev(`if (LANG !== "da") flipLang(); 1`);
for (const width of [320, 360, 375]) {
  await size(width, 812);
  const r = await ev(`(async () => { ${clickAll} home();
    picked = []; startMock(); await w(50);
    const words = ["velfærdssamfund", "sikkerhedspolitik", "arbejdsmarkedet", "uddannelsessystem"];
    MK.items.forEach(x => x.opts = x.opts.map((o, j) => words[j])); mockView();
    MK.items.forEach((x, i) => document.querySelector('.mkcell[data-r="' + i + '"][data-o="' + (i % 4) + '"]')?.click()); await w(50); document.querySelector("#mkdone").click(); await w(300);
    return ${wide}; })()`);
  chk(`G-11 ${width}: a mock result with long words does not scroll sideways`, r === 0, r);
}
await size(375);
// G-12: each half of the Ord / Grammatik switch keeps its label and its number on one line
for (const [width, font] of [[320, 16], [360, 16], [375, 16], [320, 24], [375, 24]]) {
  await size(width, 812); await send("Page.setFontSizes", { fontSizes: { standard: font } });
  for (const lang of ["da", "en"]) for (const view of ["words", "grammar"]) {
    const r = await ev(`(async () => { ${clickAll} lbStop(); if (LANG !== "${lang}") flipLang(); setHomeView("${view}"); home(); await w(60);
      const split = [...document.querySelectorAll(".tvseg button")].map(b => { const rg = document.createRange(); rg.selectNodeContents(b);
        const mids = [...rg.getClientRects()].filter(r => r.width > 1).map(r => r.top + r.height / 2); return [b.textContent.trim(), Math.round(Math.max(...mids) - Math.min(...mids))]; });
      return { split, side: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`);
    chk(`G-12 ${width} px, ${font} px text, ${lang} ${view}: the switch labels stay on one line, no sideways scroll`, r && r.split.length === 2 && r.split.every(x => x[1] < 10) && r.side <= 0, r);
  }
}
await send("Page.setFontSizes", { fontSizes: { standard: 16 } }); await ev(`if (LANG !== "da") flipLang(); setHomeView("words"); 1`);
// G-13: a word on the mock answer sheet breaks only when it is wider than its cell
for (const width of [360, 375, 390, 1280]) {
  await size(width, 812);
  for (const handIn of [false, true]) {
    const r = await ev(`(async () => { ${clickAll} lbStop(); picked = []; startMock(); await w(50);
      const words = ["diskrimination", "arbejdsmarked", "uddannelse", "velfærdssamfund"];
      MK.items.forEach(x => x.opts = x.opts.map((o, j) => words[j])); mockView();
      MK.items.forEach((x, i) => document.querySelector('.mkcell[data-r="' + i + '"][data-o="' + (i % 4) + '"]')?.click()); await w(50);
      if (${handIn}) document.querySelector("#mkdone").click(); await w(300);
      return [...document.querySelectorAll(".mkcell span[lang]")].map(e => { const cell = e.parentElement, c = getComputedStyle(cell), room = cell.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
        const probe = e.cloneNode(true); probe.style.cssText = "position:absolute;white-space:nowrap"; cell.appendChild(probe); const need = probe.getBoundingClientRect().width; probe.remove();
        const rg = document.createRange(); rg.selectNodeContents(e); const lines = new Set([...rg.getClientRects()].map(r => Math.round(r.top))).size;
        return need <= room && lines > 1 ? [e.textContent, Math.round(need), Math.round(room)] : null; }).filter(Boolean); })()`);
    chk(`G-13 ${width} ${handIn ? "handed in" : "answering"}: no word that fits its cell is broken`, Array.isArray(r) && !r.length, r && r.slice(0, 4));
  }
}
await size(375);
// G-4: klippekort from saved history; the page's own keys stay byte for byte
await send("Page.enable");
const before = await ev(`KLIP_FILL_BEFORE`);
const dayBefore = d => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() - 1); return x.toLocaleDateString("sv-SE"); };
const shift = await send("Page.addScriptToEvaluateOnNewDocument", { source: `{ const R = Date, at = new R(2027, 2, 1, 12).getTime(); window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(at); } static now() { return at; } }; }` });
const load = async seed => { await ev(`localStorage.clear(); for (const [k, v] of ${JSON.stringify(Object.entries(seed))}) localStorage.setItem(k, v); 1`); await reload(); };
const klip = () => ev(`JSON.parse(localStorage.getItem("pd3.klip.v1") || "null")`);
const own = () => ev(`JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith("pd3-assisted-learning:")).sort().map(k => [k, localStorage.getItem(k)]))`);
const P = "pd3-assisted-learning:";
const card = { [P + "progress:v1"]: JSON.stringify({ cards: { fordi: { history: [["2026-01-05", 4], [before, 4], [dayBefore(before), 3], ["1969-12-31", 1], ["2026-02-30", 1]], introduced: "2026-01-04", due: "2026-03-01" } } }) };
const l2b = { [P + "l2b:v1"]: JSON.stringify({ last: ["2026-02-01", "x", "1/2"], scores: { 1: [["2026-02-02", 1, 8]] }, sets: { "s-2023s": [1, 5, "2026-02-03"] } }) };
const mock = { [P + "mock:v1"]: JSON.stringify({ scores: [["2026-03-01", 4]], mine: { g: [["2026-03-02", 4, 8, "hard"]] } }) };
{ await load(card); const k = await klip(); chk("G-4 cards alone: saved dates get a hole, not one from the day the fill stops or a broken date", JSON.stringify(k?.days) === JSON.stringify(["2026-01-04", "2026-01-05", dayBefore(before)].sort()), k);
  await load(l2b); const l = await klip(); chk("G-4 Læsning 2B alone", JSON.stringify(l?.days) === '["2026-02-01","2026-02-02","2026-02-03"]', l);
  await load(mock); const m = await klip(); chk("G-4 mock alone", JSON.stringify(m?.days) === '["2026-03-01","2026-03-02"]', m);
  const all = { ...card, ...l2b, ...mock };
  await load(all); const first = await own(), k1 = await klip(); await reload(); const second = await own(), k2 = await klip();
  const want = JSON.stringify(Object.entries(all).sort());
  chk("G-4 the page's own keys are byte for byte after load, and a reload changes nothing", JSON.stringify(JSON.parse(first).filter(([key]) => key in all)) === want && first === second && JSON.stringify(k1) === JSON.stringify(k2) && k1.days.length === 8, [k1, first.slice(0, 200)]);
  await ev(`localStorage.removeItem("${P}progress:v1")`); await reload(); const kept = await klip(); chk("G-4 clearing history removes no hole", kept.days.length === 8, kept);
  await load({ ...mock, "pd3.klip.v1": JSON.stringify({ v: 1, days: ["2026-03-01", "2025-01-01"] }) }); const e = await klip(); chk("G-4 with klip already saved the missing days are added", JSON.stringify(e.days) === '["2025-01-01","2026-03-01","2026-03-02"]', e);
  const v2 = '{"v":2,"days":["2026-01-01"],"x":1}'; await load({ ...all, "pd3.klip.v1": v2 }); const same = await ev(`localStorage.getItem("pd3.klip.v1")`); chk("G-4 a newer klip shape is not rewritten", same === v2, same);
  await load({ [P + "progress:v1"]: '{"cards":5}', [P + "l2b:v1"]: '{"last":"x","scores":3,"sets":{"a":null}}', [P + "mock:v1"]: '{"mine":[null,5]}' }); const br = await ev(`[!!$("#go"), localStorage.getItem("pd3.klip.v1")]`);
  chk("G-4 broken shapes: the page starts and writes no hole", br[0] === true && br[1] === null, br);
  await load({ ...l2b, [P + "progress:v1"]: "{" }); const br2 = await klip(); chk("G-4 one broken source does not stop the others", br2?.days.length === 3, br2);
  const blocked = await ev(`(() => { try { Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("blocked"); } }); klipFill(); return "ok"; } catch (e) { return String(e); } })()`);
  chk("G-4 blocked storage: the fill does not throw", blocked === "ok", blocked); }
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: shift.result.identifier });
// G-5: each way a session ends punches today once; X and a language switch punch nothing
{ await ev(`localStorage.clear()`); await reload();
  const count = async (name, code) => { const n = await ev(`(async () => { ${clickAll} lbStop(); localStorage.removeItem("pd3-assisted-learning:fcbatch:v1"); localStorage.removeItem("pd3.klip.v1"); if (!window.__real) { window.__real = klipDay; klipDay = (...a) => { window.__n++; return window.__real(...a); }; } window.__n = 0; ${code}; await w(80); return [window.__n, klipDays().length]; })()`); return n; };
  const ends = {
    "cards session": `${exS("at_medføre", "meaning")} ${answer} S.i = 0; advance()`,
    "grammar round": `startGrammar("prep"); GS.queue.length = 1; $c("#idk"); $c("#nx")`,
    "Hvilken slags?": `startLogic(); GS.queue.length = 1; $c("#idk"); GS.queue.length = 1; $c("#nx")`,
    "Sortér": `soStart("logic"); SO.queue.length = 1; soAnswer(soKey(SO.set, SO.queue[0])); soNext()`,
    "Match round": `startMatch(null); for (const x of MT.ids) { if (MT.doneL.has(x)) continue; mtTap("l", x); mtTap("r", MT.ids.find(y => !MT.doneR.has(y) && DB.cards[y].meaning === DB.cards[x].meaning)); }`,
    "flashcard batch": `startFlash(null); $c("#fcGo"); for (let k = 0; k < 30 && FC.screen === "card"; k++) { $c("#fcFlip"); $c("#fcYes"); }`,
    "mock handed in": `picked = []; startMock(); $c('.mkcell[data-r="0"][data-o="0"]'); $c("#mkdone")`,
    "2B set handed in": `lbSetStart("s-2023s", false); $c('.lbcell[data-g="1"][data-l="A"]'); lbHand()`,
    "2B round": `lbStart(1); $c("[data-pk]"); $c("[data-rs]"); LB.i = LB.queue.length; lbRender(); flipLang(); flipLang()`
  };
  for (const [name, code] of Object.entries(ends)) { const n = await count(name, code); chk(`G-5 ${name}: punches today once`, String(n) === "1,1", n); }
  const quits = {
    "X in a cards session": `${exS("at_medføre", "meaning")} ${answer} $c("#quit")`,
    "X in Grammatik": `startGrammar("prep"); $c("#idk"); $c("#gquit")`,
    "X in Sortér": `soStart("logic"); $c(".sob"); $c("#soquit")`,
    "X in Match": `startMatch(null); $c("#mtHome")`,
    "X in flashcards": `startFlash(null); $c("#fcGo"); $c("#fcFlip"); $c("#fcYes"); $c("#fcHome")`,
    "X in the mock": `picked = []; startMock(); $c('.mkcell[data-r="0"][data-o="0"]'); $c("#mkquit")`,
    "X in a 2B set": `lbSetStart("s-2023s", false); $c('.lbcell[data-g="1"][data-l="A"]'); $c("#lbquit")`,
    "a set handed in empty": `lbSetStart("s-2023s", false); lbHand()`,
    "X in a 2B round": `lbStart(1); $c("[data-pk]"); $c("[data-rs]"); $c("#lbquit")`
  };
  for (const [name, code] of Object.entries(quits)) { const n = await count(name, code); chk(`G-5 ${name}: punches nothing`, String(n) === "0,0", n); }
}
await ev(`localStorage.clear()`);
// ---------- PD3-33: a 2B result saved once, one score, labels after switches, card numbers, no sync button ----------
{ const L2B = "pd3-assisted-learning:l2b:v1";
  const lang = l => ev(`if (LANG !== ${JSON.stringify(l)}) flipLang(); 1`);
  const flips = n => ev(`for (let i = 0; i < ${n}; i++) flipLang(); 1`);
  const store = () => ev(`JSON.parse(localStorage.getItem(${JSON.stringify(L2B)}))`);
  const finish = lvl => `(async () => { ${clickAll} lbStart(${lvl}); for (let k = 0; k < 200 && LB.i < LB.queue.length; k++) { if ($("[data-pk]")) $c("[data-pk]"); else if ($("[data-rs]")) $c("[data-rs]"); else if ($("#lbcheck")) { $c("[data-tap]"); $c("#lbcheck"); } else $c("[data-nx]"); } return !!$(".lbdone"); })()`;
  const hand = `(async () => { ${clickAll} lbSetStart("s-2023s", false); $c('.lbcell[data-g="1"][data-l="A"]'); $c("#lbhand"); return !!$(".lbresult"); })()`;
  const RES = sel => ev(`(() => { const e = $(${JSON.stringify(sel)}), r = e.querySelector(".score").getBoundingClientRect(); return { n: e.querySelectorAll(".score").length, text: e.textContent, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth || r.right > e.getBoundingClientRect().right + .5 }; })()`);
  await size(375); await media(false); await lang("da");
  const seed = { scores: { 1: [["2026-01-01", 3, 8]], 2: [["2026-01-02", 4, 8]] }, sets: {}, last: ["2026-01-02", "x", "4/8"] };
  await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(L2B)}, ${JSON.stringify(JSON.stringify(seed))}); 1`);
  for (const [name, code, sel, lvl] of [["level 1", finish(1), ".lbdone", 1], ["level 2", finish(2), ".lbdone", 2], ["set", hand, ".lbresult", 3]]) {
    await lang("da");
    const before = await store(), done = await ev(code), first = await store();
    const kept = s => lvl === 3 ? Object.keys(s.sets).length === 1 && JSON.stringify(s) === JSON.stringify(first) : s.scores[lvl].length === before.scores[lvl].length + 1 && JSON.stringify(s.scores[lvl].slice(0, -1)) === JSON.stringify(before.scores[lvl]) && JSON.stringify(s.last) === JSON.stringify(first.last);
    const seen = [];
    for (const [sw, more] of [[0, 0], [2, 2], [3, 1]]) { await flips(more); const s = await store(); seen.push([sw, lvl === 3 ? s.sets : s.scores[lvl].length]); chk(`PD3-33 fault 7 ${name}: saved once after ${sw} switches`, done === true && kept(s), seen); }
    for (const l of ["da", "en"]) {
      await lang(l);
      const r = await RES(sel), word = lvl === 3 ? /\d+\/\d+ points?/g : l === "da" ? /\d+ af \d+ rigtige/g : /\d+ of \d+ right/g;
      chk(`PD3-33 fault 8 ${name} ${l}: the score once, readable, no sideways scroll`, r.n === 1 && (r.text.match(word) || []).length === 1 && (r.text.match(/\d+\/\d+/g) || []).length === (lvl === 3 ? 1 : 0) && !r.wide, r);
    }
  }
  // PD3-37: Mock Læsning 3 shows its score once, and a finished mock is saved once
  { const MKS = "pd3-assisted-learning:mock:v1", mk = () => ev(`(JSON.parse(localStorage.getItem(${JSON.stringify(MKS)}) || "{}").scores || []).length`);
    for (const w of [375, 1280]) {
      await size(w); await lang("da");
      const n0 = await mk();
      const done = await ev(`(async () => { ${clickAll} picked = []; startMock(); $c('.mkcell[data-r="0"][data-o="0"]'); $c("#mkdone"); return !!$(".mkresult"); })()`);
      const counts = [await mk()];
      for (const k of [1, 1, 2]) { await flips(k); counts.push(await mk()); }
      chk(`PD3-37 mock ${w}: saved once, also after language switches`, done === true && counts.every(c => c === n0 + 1), { n0, counts });
      for (const l of ["da", "en"]) {
        await lang(l);
        const r = await ev(`(() => { const e = $(".mkresult"), r = e.querySelector(".score").getBoundingClientRect(); return { text: e.textContent.trim(), saved: JSON.parse(localStorage.getItem(${JSON.stringify(MKS)})).scores.at(-1)[1], wide: document.documentElement.scrollWidth > document.documentElement.clientWidth || r.right > e.getBoundingClientRect().right + .5 }; })()`);
        chk(`PD3-37 mock ${w} ${l}: the score once, readable, no sideways scroll`, r.text === `${r.saved}/8 point${l === "en" ? "s" : ""}` && !r.wide, r);
      }
    }
    await size(375);
  }
  // fault 9: labels
  const conf = `setHomeView("words"); setPicked([]); home(); $c("#conf")`;
  const X = {
    home: `setHomeView("words"); setPicked([]); home()`,
    gramDone: `localStorage.setItem(GR_KEY, JSON.stringify(Object.fromEntries(grItems("verbs").map(x => [x.id, [1, 1]])))); grammarHome()`,
    topicsPicked: `setHomeView("words"); setPicked(["årsag"]); home(); topicsView()`,
    gact: `setHomeView("words"); setPicked([]); home(); groupActions("årsag")`,
    conf,
    exercise: `["fordi", "da", "eftersom", "nemlig"].forEach(id => grade(id, 4)); startExercise(["årsag"])`,
    review: `S = { queue: [{ kind: "ex", id: "fordi", type: "relation" }], i: 0, results: [], lastType: null, graded: new Set(), title: "t" }; step()`,
    fcCur: `startFlash(null); $c("#fcGo"); $c("#fcFlip"); $c("#fcYes"); $c("#fcHome"); startFlash(null)`,
    lbAgain: `lbStart(1); LB.queue.push({ ...LB.queue[0] }); LB.i = LB.base; lbRender()`
  };
  const LABELS = `(() => { const out = [], off = e => e.closest("script, style, dialog:not([open])"); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const s = n.nodeValue.replace(/\\s+/g, " ").trim(); if (s && !off(n.parentElement)) out.push(s); }
    for (const e of document.body.querySelectorAll("[title], [aria-label], [placeholder]")) for (const a of ["title", "aria-label", "placeholder"]) { const v = e.getAttribute(a); if (v && !off(e)) out.push(a + "=" + v); }
    return out; })()`;
  const draw = name => ev(`(async () => { ${clickAll} lbStop(); document.querySelectorAll("dialog[open]").forEach(d => d.close()); localStorage.removeItem("pd3-assisted-learning:fcbatch:v1"); setHomeView("words"); setPicked([]); home(); ${X[name] || VIEWS[name]}; await w(60); return 1; })()`);
  const names = [...new Set([...Object.keys(VIEWS), ...Object.keys(X), "pairA"])];
  for (const start of ["da", "en"]) {
    const bad = [];
    for (const name of names) {
      await ev(`localStorage.removeItem(GR_KEY); 1`); await lang(start);
      const r = await draw(name);
      if (r !== 1) { bad.push([name, r]); continue; }
      const a = await ev(LABELS);
      for (const n of [2, 4]) { await flips(2); const b = await ev(LABELS);
        if (JSON.stringify(a) !== JSON.stringify(b)) { const i = a.findIndex((x, k) => x !== b[k]); bad.push([name, n, a[i], b[i]]); break; } }
    }
    chk(`PD3-33 fault 9 started in ${start}: every label the same after 2 and 4 switches (${names.length} screens)`, !bad.length, bad.slice(0, 4));
  }
  // answered and feedback states: group lines like "→ Årsag · Cause", explanations, results
  const ANSWERED = await ev(`(() => { const out = {}, ex = (id, type) => "S = { queue: [{ kind: 'ex', id: " + JSON.stringify(id) + ", type: '" + type + "', practice: true }], i: 0, results: [], lastType: null, graded: new Set(), title: 't' }; step(); ";
    const ways = { a: "", b: "[...document.querySelectorAll('.opt')].at(-1)?.click(); ", idk: "$c('#idk'); " };
    const act = w => w === "a" ? "if ($('#ans')) { $('#ans').value = 'xyzzy'; $c('#chk'); } else if ($('.opt:not(:disabled)')) { $c('.opt'); document.querySelectorAll('.opt:not(:disabled)')[1]?.click(); } else $c('#idk'); "
      : w === "b" ? "if ($('#ans')) { $('#ans').value = DB.cards[S.queue[0].id]?.word.replace(/^at /, '') || 'x'; $c('#chk'); } else { const o = [...document.querySelectorAll('.opt:not(:disabled)')]; o.at(-1)?.click(); o.at(-2)?.click(); } "
      : "$c('#idk'); ";
    const add = (name, code, ws = ["a", "b"]) => { for (const w of ws) out[name + " " + w] = code + act(w); };
    for (const [id, type] of [["at_medføre", "meaning"], ["da", "sense"], ["da", "cloze"], ["mens", "odd"]]) add(type, ex(id, type));
    add("produce", ex("at_skyldes", "produce"), ["a", "b", "idk"]); add("order", ex("fordi", "order"), ["idk"]);
    const seen = new Set();
    for (const c of Object.values(DB.cards)) if (GROUPS[c.group] && GROUPS[c.group][2] === 1 && !seen.has(c.group)) { seen.add(c.group); add("relation " + c.group, ex(c.id, "relation")); }
    add("pairq", "S = { queue: pairItems(['eftersom', 'efter_at'], 1), drill: true, i: 0, results: [], graded: new Set(), title: t('s.conf') }; step(); ", ["a", "b", "idk"]);
    add("pairsame", "S = { queue: [{ kind: 'pairsame', pair: ['imidlertid', 'dog'] }], drill: true, i: 0, results: [], graded: new Set(), title: t('s.conf') }; step(); ");
    for (const type of [...GR_TOPICS, "mine"]) for (let k = 0; k < 6; k++) { out["grammar " + type + " " + k] = "startGrammar('" + type + "'); GS.i = " + k + " % GS.queue.length; grStep(); if ($('#idk')) $c('#idk'); else if ($('.ew')) $c('.ew'); else $c('.opt'); ";
      if (k < 2) out["grammar wrong " + type + " " + k] = "startGrammar('" + type + "'); GS.i = " + k + " % GS.queue.length; grStep(); if ($('.opt')) $c('.opt'); else if ($('.ew')) $c('.ew'); else $c('#idk'); "; }
    for (let k = 0; k < 8; k++) out["logic " + k] = "startLogic(); GS.i = " + k + "; grStep(); $c('.lgcat'); $c('.lgopt'); ";
    for (let k = 0; k < 4; k++) out["sort " + k] = "soStart('" + (k < 2 ? "logic" : "order") + "'); document.querySelectorAll('.sob')[" + (k % 2) + "].click(); ";
    out.summary = ex("at_medføre", "meaning") + act("a") + "S.i = 1; step(); ";
    out.lb1why = "lbStart(1); $c('[data-pk]'); $c('[data-rs]'); ";
    out.lb1pick = "lbStart(1); $c('[data-pk]'); ";
    return out; })()`);
  for (const start of ["da", "en"]) {
    const bad = [];
    for (const [name, code] of Object.entries(ANSWERED)) {
      await ev(`localStorage.removeItem(GR_KEY); 1`); await lang(start);
      const r = await ev(`(async () => { ${clickAll} lbStop(); document.querySelectorAll("dialog[open]").forEach(d => d.close()); setHomeView("words"); setPicked([]); home(); ${code}; await w(30); return ${/^(lb1|summary)/.test(name)} || $(".feedback") ? 1 : "not answered"; })()`);
      if (r !== 1) { bad.push([name, r]); continue; }
      const a = await ev(LABELS);
      for (const n of [2, 4]) { await flips(2); const b = await ev(LABELS);
        if (JSON.stringify(a) !== JSON.stringify(b)) { const i = a.findIndex((x, k) => x !== b[k]); bad.push([name, n, a[i], b[i]]); break; } }
    }
    chk(`PD3-33 fault 9 answered, started in ${start}: every label the same after 2 and 4 switches (${Object.keys(ANSWERED).length} screens)`, !bad.length, [bad.length, bad.slice(0, 40).map(x => x.length > 2 ? [x[0], x[2], x[3]] : x)]);
  }
  // PD3-35: after one switch a screen reads exactly as if it had been drawn in that language, on the screen itself and on
  // the next one. The same random numbers and the same saved state for both, so only the language can differ.
  { await ev(`(() => { const R = Math.random, cards = JSON.stringify(DB.cards), ls = JSON.stringify(Object.entries(localStorage));
      window.__same = () => { for (const [id, c] of Object.entries(JSON.parse(cards))) { for (const k of Object.keys(DB.cards[id])) if (!(k in c)) delete DB.cards[id][k]; Object.assign(DB.cards[id], c); }
        localStorage.clear(); for (const [k, v] of JSON.parse(ls)) localStorage.setItem(k, v);
        let a = 7; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
      window.__rnd = () => { Math.random = R; }; return 1; })()`);
    const run = (code, l) => ev(`(async () => { ${clickAll} lbStop(); document.querySelectorAll("dialog[open]").forEach(d => d.close()); $("#findbar").classList.remove("open"); __same(); if (LANG !== "${l}") flipLang(); setHomeView("words"); setPicked([]); home(); ${code}; await w(40); return 1; })()`);
    const NEXT = `(async () => { ${clickAll} const b = $("#nx") || $("#gnx") || $("#prev"); if (!b) return 0; b.click(); await w(40); return 1; })()`;
    const scenes = { ...Object.fromEntries(names.map(n => [n, X[n] || VIEWS[n]])), ...ANSWERED,
      "session fg": `["fordi", "da"].forEach(id => grade(id, 4)); startSession({ groups: [Object.keys(byGroup()).find(g => g.startsWith("fg_"))] }); if ($("#nx")) $c("#nx")`,
      // the ticket's example: a frequency group's name holds "·"
      ...Object.fromEntries(Object.entries({ gact: "groupActions(FG)", topics: "setPicked([FG]); home(); topicsView()", bar: "setPicked([FG]); home()", cards: "startFlash([FG])", match: "startMatch([FG])" })
        .map(([k, c]) => ["fg " + k, `const FG = Object.keys(byGroup()).filter(g => g.startsWith("fg_")).sort()[0]; ${c}`])),
      // titles that are only written once: a session-done screen, four groups in Match, and a "<" that is only text
      "done one": `${["fordi", "da", "eftersom", "nemlig"].map(id => `grade("${id}", 4);`).join(" ")} startExercise(["årsag"]); summary()`,
      "done two": `["fordi", "da", "eftersom", "nemlig", "når", "inden"].forEach(id => grade(id, 4)); startExercise(["årsag", "tid"]); summary()`,
      "done four": `startSession({ groups: ["årsag", "tid", "formål", "kontrast"] }); summary()`,
      "done dates": `["fordi", "da"].forEach(id => grade(id, 4)); startSession({ groups: ["årsag"] }); S.results = [{ id: "fordi", q: 4 }, { id: "da", q: 1 }]; summary()`,   // the next-review days
      "match four": `startMatch(["årsag", "tid", "formål", "kontrast"])`,
      "match four done": `startMatch(["årsag", "tid", "formål", "kontrast"]); MT.i = MT.rounds - 1; MT.roundDone = true; mtRender()`,
      "search <": `findOpen("a<b")`,
      "session one": `startSession({ groups: ["årsag"] })`, "session two": `startSession({ groups: ["årsag", "tid"] })`,
      "exercise two": `["fordi", "da", "eftersom", "nemlig", "når", "inden"].forEach(id => grade(id, 4)); startExercise(["årsag", "tid"])` };
    for (const n of Object.keys(scenes)) if (/^pair/.test(n) && scenes[n]) scenes[n] = scenes[n].replaceAll("title: t('s.conf')", "get title() { return t('s.conf'); }");   // as the app's own session does
    const SAVED = `JSON.stringify([Object.entries(localStorage).filter(([k]) => k !== "pd3.lang").sort(), S && [S.i, S.results, S.queue.length], GS && [GS.i, GS.results]])`;
    const diff = (a, b) => { const i = a.findIndex((x, k) => x !== b[k]); return i < 0 && a.length === b.length ? null : [a[i < 0 ? b.length : i], b[i < 0 ? a.length : i]]; };
    for (const [from, to] of [["da", "en"], ["en", "da"]]) {
      const bad = [], nextBad = [];
      for (const [name, code] of Object.entries(scenes)) {
        const a0 = await run(code, from), s0 = await ev(SAVED); await flips(1); if (await ev(SAVED) !== s0) bad.push([name, "saved state changed"]); const a = await ev(LABELS), an = await ev(NEXT), a2 = an ? await ev(LABELS) : null;
        const b0 = await run(code, to); const b = await ev(LABELS), bn = await ev(NEXT), b2 = bn ? await ev(LABELS) : null;
        if (a0 !== 1 || b0 !== 1) { bad.push([name, a0, b0]); continue; }
        const d = diff(a, b); if (d) bad.push([name, ...d]);
        if (a2 && b2) { const d2 = diff(a2, b2); if (d2) nextBad.push([name, ...d2]); }
      }
      await run(`findOpen("a<b")`, from); await flips(1);
      chk(`PD3-35 ${from} to ${to}: a "<" typed into the search stays text`, await ev(`!document.body.innerText.includes("data-live")`), "markup shown");
      chk(`PD3-35 ${from} to ${to}: the screen reads as if drawn in ${to} (${Object.keys(scenes).length} screens)`, !bad.length, [bad.length, bad.slice(0, 60)]);
      chk(`PD3-35 ${from} to ${to}: the next screen reads as if drawn in ${to}`, !nextBad.length, [nextBad.length, nextBad.slice(0, 40)]);
    }
    await ev(`__same(); __rnd()`); await lang("da");
  }
  // one switch: the ticket's nine wordings are right
  const ONE = [["teach", "#nx", "Forstået", "Got it"], ["gramDone", ".tvboard", "Kan det", "Got it"], ["gramDone", ".tvboard", "Øv igen", "Again"],
    ["exercise", ".counter > span", "^Øvelse · ", "^Exercise · "], ["meaningA", ".kind", "^Øvelse · ", "^Practice · "], ["review", ".kind", "^Gentagelse · ", "^Review · "],
    ["topicsPicked", "#selRev", "^Gentag$", "^Review$"], ["topicsPicked", "#selClear", "^Ryd valg$", "^Clear$"], ["topicsPicked", ".tvkey", "i gang", "learning"],
    ["gact", "#gaRev", "^Gentag$", "^Review$"], ["mockA", ".mkreview h2", "^Gennemgang$", "^Review$"], ["mock", "#mkdone", "^Aflever$", "^Hand in$"],
    ["order", "#clr", "^Ryd$", "^Clear$"], ["v2", "#gclr", "^Ryd$", "^Clear$"], ["lb3", "#lbhand", "^Lever$", "^Hand in$"], ["lbSets", "#app h1", "^Vælg et sæt$", "^Choose a set$"],
    ["lbAgain", ".lbcount > .soft", "^Igen$", "^Again$"], ["sort", ".tvseg@aria-label", "Vælg sæt", "Choose a set"], ["conf", ".counter > span", "^Forvekslingsord · (?!drill)", "^Confusables · "],
    ["home", "#conf", "Forvekslingsord", "Confusables drill"], ["fcCur", "#app", "i gang", "in progress"]];
  const wrong = [];
  for (const [name, sel, da, en] of ONE) for (const [from, to, want] of [["da", "en", en], ["en", "da", da]]) {
    await lang(from); await draw(name); await flips(1);
    const [q, attr] = sel.split("@");
    const got = await ev(`(() => { const e = $(${JSON.stringify(q)}), a = ${JSON.stringify(attr || null)}; return (a ? e?.getAttribute(a) : e?.textContent)?.replace(/\\s+/g, " ").trim() ?? null; })()`);
    if (got === null || !new RegExp(want).test(got)) wrong.push([name, sel, to, String(got).slice(0, 60)]);
  }
  chk("PD3-33 fault 9: after one switch each shared wording is right", !wrong.length, [wrong.length, wrong]);
  const shared = await ev(`(() => { const out = []; for (const [f, t] of [[0, 1], [1, 0]]) { const m = new Map(); for (const v of Object.values(I18N)) { const k = v[f].trim().replace(/:$/, ""); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v[t].trim().replace(/:$/, "")); }
    for (const [k, s] of m) if (s.size > 1) out.push((f ? "en " : "da ") + k); } return out.sort(); })()`);
  chk("PD3-33 fault 9 guard: the shared wordings in I18N are the known ones", JSON.stringify(shared) === JSON.stringify(["da Forvekslingsord", "da i gang", "da Øvelse", "en Again", "en Choose a set", "en Clear", "en Got it", "en Hand in", "en Review"].sort()), shared);
  // PD3-36: Grammatik is where it was after a switch there and back
  for (const [w, h] of [[375, 812], [1280, 800]]) {
    await size(w, h); const moved = [];
    for (const start of ["da", "en"]) for (const at of [200, 600, "end"]) {
      await lang(start); await ev(`grammarHome()`); await sleep(1200);
      await ev(`window.scrollTo(0, ${at === "end" ? "document.documentElement.scrollHeight - innerHeight - 40" : at})`); await sleep(300);
      // an element in the middle of the screen, found again by its place among the elements
      const i = await ev(`[...document.querySelectorAll("#app :not(svg *)")].findIndex(e => !e.childElementCount && e.getBoundingClientRect().height && e.getBoundingClientRect().top >= 300)`);
      const read = () => ev(`[Math.round(document.querySelectorAll("#app :not(svg *)")[${i}].getBoundingClientRect().top), homeView, document.querySelectorAll("#app *").length]`);
      const a = await read(); await ev(`flipLang()`); await sleep(400); await ev(`flipLang()`); await sleep(400);
      const b = await read();
      if (i < 0 || String(a) !== String(b)) moved.push([start, at, a, b]);
    }
    chk(`PD3-36 ${w}: Grammatik is at the same place after switching language and back`, !moved.length, moved);
  }
  // one switch: the first line on the screen stays where it is, on Grammatik and on I dag
  for (const [w, h] of [[375, 812], [1280, 800]]) {
    await size(w, h); const moved = []; let n = 0;
    for (const [name, open] of [["grammar", "grammarHome()"], ["home", `setHomeView("words"); home()`]]) for (const start of ["da", "en"]) for (const at of [200, 600, 900, 1300]) {
      await lang(start); await ev(open); await sleep(1200); await ev(`window.scrollTo(0, ${at})`); await sleep(300);
      const i = await ev(`[...document.querySelectorAll("#app :not(svg *)")].findIndex(e => !e.childElementCount && !e.closest(".big") && e.getBoundingClientRect().height && e.getBoundingClientRect().top >= 0)`);
      const top = () => ev(`Math.round(document.querySelectorAll("#app :not(svg *)")[${i}].getBoundingClientRect().top)`);
      if (i < 0 || !await ev(`window.scrollY === ${at} && document.documentElement.scrollHeight - innerHeight > ${at + 150}`)) continue;   // too short: a shorter language could not reach it
      n++; const a = await top(); await ev(`flipLang()`); await sleep(900); const b = await top();
      if (Math.abs(a - b) > 2) moved.push([name, start, at, a, b]);
    }
    chk(`PD3-36 ${w}: one switch leaves the first line on the screen where it is`, n >= 4 && !moved.length, { n, moved });
  }
  await size(375); await lang("da");
  // fault 10: the card numbers at the first frame of their animation
  await lang("da"); await ev(HELPERS);
  for (const dark of [false, true]) {
    await media(dark); await draw("home");
    const r = await ev(`(async () => { const l = document.getAnimations().filter(a => a.animationName === "tvrise"); l.forEach(a => { a.pause(); a.currentTime = 0; });
      const low = window.__k.audit().filter(x => x[0] === "contrast" && /^(span\\.big|small)/.test(x[1]));
      const els = [...document.querySelectorAll(".tvcol .big, .tvcol .big small")]; const op = els.map(e => { let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; });
      l.forEach(a => a.finish()); return { anims: l.length, n: els.length, min: Math.min(...op), low }; })()`);
    chk(`PD3-33 fault 10 ${dark ? "dark" : "light"}: card numbers fully opaque and AA at the start of the animation`, r.anims > 0 && r.n > 0 && r.min === 1 && !r.low.length, r);
  }
  await media(false);
  // fault 11: nothing syncs this page
  const sy = await ev(`[!!document.querySelector(".syncbtn"), !!document.querySelector('script[src*="sync"]')]`);
  chk("PD3-33 fault 11: no sync button and no sync script", String(sy) === "false,false", sy);
  await ev(`localStorage.clear(); setHomeView("words"); setPicked([]); home()`); await size(1000, 1400); }
chk("PD3-30: no console errors or page exceptions", errs.length === errsBefore, errs.slice(errsBefore, errsBefore + 5));
console.log("errors:", errs);
await send("Browser.close").catch(() => {}); chrome.kill(); process.exit(failed || errs.length ? 1 : 0);
