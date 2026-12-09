#!/usr/bin/env python3
"""Build work/oral-audio/review.html, the local page for checking every clip (never published).

  python3 src/scripts/audio_review.py

Needs: pd3-data/oral-audio.json and work/oral-audio/align-report.json (from audio_align.py).
Open work/oral-audio/review.html in Chrome. It plays the MP3 through work/oral-audio/source.mp3 (a symlink
this script makes). "Gem" downloads overrides.json; put it in work/oral-audio/, then rerun audio_align.py
and audio_cut.py. Progress is also kept in the browser (localStorage) while you review.
"""
import json, os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work" / "oral-audio"
MP3 = Path("/Users/moustafasamhoury/StudioProjects/PD3 samples collection (2004-2024)/PD3_cheat_sheet.mp3")
DATA = Path("/Users/moustafasamhoury/StudioProjects/PD3 samples collection (2004-2024)/pd3-data")

HTML = r"""<!doctype html><html lang="da"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review: optagelsen</title>
<style>
:root{--bg:#fafaf7;--fg:#1b1b1b;--mut:#666;--ln:#ddd;--ok:#1a7f37;--bad:#b42318;--acc:#1f4fd8}
@media(prefers-color-scheme:dark){:root{--bg:#161616;--fg:#eee;--mut:#9a9a9a;--ln:#333;--ok:#4cc16b;--bad:#ff7b6b;--acc:#7aa2ff}}
body{margin:0;font:15px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
header{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--ln);padding:10px 16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;z-index:2}
header b{font-size:16px}main{max-width:1000px;margin:0 auto;padding:8px 16px 80px}
.q{border:1px solid var(--ln);border-radius:10px;margin:14px 0;padding:8px 12px}
.q.done{opacity:.55}.q h3{margin:2px 0 6px;font-size:15px;display:flex;gap:10px;align-items:center}
.row{display:grid;grid-template-columns:70px 1fr auto;gap:10px;padding:8px 0;border-top:1px solid var(--ln);align-items:start}
.row.flag{background:color-mix(in srgb,var(--bad) 8%,transparent)}
.lab{font-weight:600}.sc{font-size:12px;color:var(--mut)}.sc.low{color:var(--bad);font-weight:700}
.txt{font-size:14px}.txt .e{color:var(--mut)}.txt .t{margin-top:2px}
.ctl{display:flex;flex-direction:column;gap:4px;align-items:flex-end;font-size:12px}
.ctl div{display:flex;gap:3px;align-items:center}
button{font:inherit;padding:3px 8px;border:1px solid var(--ln);border-radius:6px;background:transparent;color:var(--fg);cursor:pointer}
button:hover{border-color:var(--acc)}button.play{background:var(--acc);color:#fff;border-color:var(--acc)}
.time{font-variant-numeric:tabular-nums;min-width:84px;text-align:center}
.pill{font-size:11px;padding:1px 7px;border-radius:99px;border:1px solid var(--bad);color:var(--bad)}
</style>
<header><b>Review af optagelsen</b><span id="stat"></span>
<label><input type="checkbox" id="onlyflag"> kun markerede</label>
<label><input type="checkbox" id="hidedone" checked> skjul tjekkede</label>
<button id="save">Gem overrides.json</button><span style="color:var(--mut);font-size:12px">Mellemrum = afspil/stop på den række du sidst rørte</span></header>
<main id="m"></main><audio id="au" src="source.mp3" preload="auto"></audio>
<script>
const D=__DATA__, au=document.getElementById('au');
const LS='oral-audio-review-v1';
let ov=Object.assign({},D.overrides,JSON.parse(localStorage.getItem(LS)||'{}'));
const clips=D.clips;
function cur(qid,part,i){const o=ov[qid]||{};if(part==='q'||part==='a')return o[part]||clips[qid][part];
 const arr=o[part];return (arr&&arr[i])||clips[qid][part][i]}
function setT(qid,part,i,se){const o=ov[qid]=ov[qid]||{};
 if(part==='q'||part==='a')o[part]=se;else{o[part]=o[part]||clips[qid][part].map(_=>null);o[part][i]=se}
 localStorage.setItem(LS,JSON.stringify(ov))}
const f=t=>t.toFixed(2);let stopAt=0,last=null;
function play(s,e){au.currentTime=s;stopAt=e;au.play()}
au.addEventListener('timeupdate',()=>{if(stopAt&&au.currentTime>=stopAt){au.pause();stopAt=0}});
function render(){
 const m=document.getElementById('m');m.innerHTML='';
 const only=document.getElementById('onlyflag').checked,hide=document.getElementById('hidedone').checked;
 let ndone=0,nflag=0;
 const ids=Object.keys(clips).sort((a,b)=>(D.flagged[b]?1:0)-(D.flagged[a]?1:0)||a.localeCompare(b));
 for(const qid of ids){
  const c=clips[qid],t=D.texts[qid]||{},done=!!(ov[qid]&&ov[qid].checked)||c.checked;if(done)ndone++;
  if(D.flagged[qid])nflag++;
  if((only&&!D.flagged[qid])||(hide&&done))continue;
  const box=document.createElement('div');box.className='q'+(done?' done':'');
  const h=document.createElement('h3');h.innerHTML=qid+(D.flagged[qid]?' <span class="pill">markeret</span>':'')+
   ` <label style="font-weight:400"><input type="checkbox" ${done?'checked':''}> tjekket</label>`;
  h.querySelector('input').onchange=e=>{(ov[qid]=ov[qid]||{}).checked=e.target.checked;localStorage.setItem(LS,JSON.stringify(ov));render()};
  box.appendChild(h);
  const parts=[];
  if(c.q)parts.push(['q',0,'Spørgsmål',D.qtext[qid]||'',t.qtext||'',c.conf.q]);
  (c.fu||[]).forEach((se,i)=>se&&parts.push(['fu',i,'Opfølgning '+(i+1),(D.fuText[qid]||[])[i]||'',(t.fu||[])[i]||'',c.conf.fu[i]]));
  if(c.a)parts.push(['a',0,'Svar','(optagelsens eget svar, ikke vores modelsvar)',t.atext||'',c.conf.a]);
  for(const [part,i,lab,exp,tr,cf] of parts){
   const row=document.createElement('div');const fl=D.flagParts[qid+'|'+(part==='q'?'q':part==='a'?'a':'fu'+i)];
   row.className='row'+(fl?' flag':'');
   const se=cur(qid,part,i);
   row.innerHTML=`<div><div class="lab">${lab}</div><div class="sc ${cf<0.8?'low':''}">score ${cf}</div>${fl?'<div class="sc low">'+fl+'</div>':''}</div>
    <div class="txt"><div class="e">${exp}</div><div class="t">${tr}</div></div>
    <div class="ctl"><div><button class="play">▶</button><button data-k="pre">▶ start</button><button data-k="post">▶ slut</button></div>
     <div>start <button data-d="s-">−0.1</button><span class="time s"></span><button data-d="s+">+0.1</button></div>
     <div>slut <button data-d="e-">−0.1</button><span class="time e"></span><button data-d="e+">+0.1</button></div></div>`;
   const show=()=>{const x=cur(qid,part,i);row.querySelector('.s').textContent=f(x[0]);row.querySelector('.e').textContent=f(x[1]+0)+' ('+f(x[1]-x[0])+'s)'};
   show();
   const go=()=>{const x=cur(qid,part,i);last=()=>{if(au.paused)play(...cur(qid,part,i));else au.pause()};play(x[0],x[1])};
   row.querySelector('.play').onclick=go;
   row.querySelector('[data-k=pre]').onclick=()=>{const x=cur(qid,part,i);play(x[0],Math.min(x[1],x[0]+2))};
   row.querySelector('[data-k=post]').onclick=()=>{const x=cur(qid,part,i);play(Math.max(x[0],x[1]-2),x[1])};
   row.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{
    const [w,sg]=b.dataset.d.split('');const x=cur(qid,part,i).slice();const d=sg==='+'?0.1:-0.1;
    x[w==='s'?0:1]=Math.round((x[w==='s'?0:1]+d)*100)/100;setT(qid,part,i,x);show();
    if(w==='s')play(x[0],Math.min(x[1],x[0]+1.5));else play(Math.max(x[0],x[1]-1.5),x[1]);last=go});
   row.addEventListener('click',()=>{last=go});
   box.appendChild(row)}
  m.appendChild(box)}
 document.getElementById('stat').textContent=`${ndone}/${ids.length} tjekket · ${nflag} markerede`;
}
document.getElementById('onlyflag').onchange=render;document.getElementById('hidedone').onchange=render;
document.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target.tagName!=='INPUT'){e.preventDefault();if(!au.paused)au.pause();else if(last)last()}});
document.getElementById('save').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(ov,null,1)],{type:'application/json'}));
 a.download='overrides.json';a.click()};
render();
</script></html>
"""


def main():
    oa = json.load(open(DATA / "oral-audio.json"))
    rep = json.load(open(WORK / "align-report.json"))
    qs = {q["id"]: q for q in json.load(open(DATA / "oral-questions.json"))}
    ov_p = WORK / "overrides.json"
    flagged, flag_parts = {}, {}
    for qid, part, why in rep["flags"]:
        flagged[qid] = True
        if not part.startswith("fua"):
            flag_parts[f"{qid}|{part}"] = why
    clips = {k: {x: v for x, v in c.items() if x != "fua"} for k, c in oa["clips"].items()}
    data = {"clips": clips, "texts": rep["texts"], "flagged": flagged, "flagParts": flag_parts,
            "qtext": {k: qs[k]["question"] for k in clips}, "fuText": {k: qs[k]["followups"] for k in clips},
            "overrides": json.load(open(ov_p)) if ov_p.exists() else {}}
    link = WORK / "source.mp3"
    if not link.exists():
        os.symlink(MP3, link)
    (WORK / "review.html").write_text(HTML.replace("__DATA__", json.dumps(data, ensure_ascii=False)))
    print("wrote", WORK / "review.html", f"({len(clips)} questions, {len(flagged)} flagged)")


if __name__ == "__main__":
    main()
