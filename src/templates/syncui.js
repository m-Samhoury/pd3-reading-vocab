/* Move the progress from the top bar (PD3-11, PD3-91): a button right before the light/dark button opens a popup that asks one
   thing, which way: "Hent hertil" (camera or a typed code) or "Send herfra" (this device's code and QR code). Also the note
   "Nyt fremskridt fra din anden enhed." Sync logic is in sync.js; this file only builds the interface. Mounts only when PD3Sync.enabled(). */
(() => {
  "use strict";
  if (!window.PD3Sync || !PD3Sync.enabled()) return;
  const themeBtn = document.querySelector(".themebtn");
  if (!themeBtn) return;
  const el = PD3.el;
  const QR_SRC = "{{QR_SRC}}";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const bi = (da, en, tag = "span") => el(tag, { class: "bi" }, el("span", { class: "da", lang: "da" }, da), el("span", { class: "en", lang: "en" }, en));
  Object.assign(I18N, {
    "sync.btn": ["Flyt fremskridt", "Move progress"],
    "sync.btn.on": ["Flyt fremskridt (synkroniseret)", "Move progress (synced)"],
    "sync.btn.new": ["Flyt fremskridt (nyt fremskridt venter)", "Move progress (new progress waiting)"],
  });

  // With a code connected, "only in this browser" is no longer true for the synced pages.
  // The sentence is swapped inside I18N, so a later language switch or repaint keeps the right wording.
  const synced = (da, en) => ({ da: [da, "Fremskridt gemmes i denne browser og synkroniseres med din kode."], en: [en, "Progress is stored in this browser and synced with your code."] });
  const WHERE = {
    "footer": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),
    "or.footer": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),
    "pr.footer": { da: ["Din tekst gemmes kun i denne browser.", "Din tekst gemmes i denne browser og synkroniseres med din kode."],
                   en: ["Your text is stored only in this browser.", "Your text is stored in this browser and synced with your code."] },
    "foot": synced("Fremskridt gemmes kun i denne browser.", "Progress is stored only in this browser."),        // Guidet læring
    "of.footer": { da: ["Dit fremskridt og lydindstillingen gemmes kun i denne browser – brug Eksportér for at flytte dem.", "Dit fremskridt gemmes i denne browser og synkroniseres med din kode. Lydindstillingen gemmes kun her."],
                   en: ["Your progress and the sound setting are stored only in this browser – use Export to move them.", "Your progress is stored in this browser and synced with your code. The sound setting is stored only here."] },
    "info.p3": { da: ["Fremskridt gemmes kun i denne browser på denne enhed.", "Fremskridt gemmes i denne browser og synkroniseres med din kode."],
                 en: ["Progress is stored only in this browser on this device.", "Progress is stored in this browser and synced with your code."] },
    "idx.cd.hint": { da: ["Gemmes kun i denne browser.", "Gemmes i denne browser og synkroniseres med din kode."],
                     en: ["Saved only in this browser.", "Saved in this browser and synced with your code."] },
  };
  const plain = {};   // key → the page's own [da, en]
  function footers() {
    const on = PD3Sync.connected();
    for (const [key, w] of Object.entries(WHERE)) {
      if (!I18N[key]) continue;                 // another page's string
      const own = plain[key] || (plain[key] = I18N[key]);
      const next = on ? [own[0].replace(...w.da), own[1].replace(...w.en)] : own;
      const was = t(key);
      I18N[key] = next;
      const now = t(key);
      if (was === now) continue;
      document.querySelectorAll(`[data-i18n="${key}"]`).forEach(n => { n.textContent = now; });
      // texts a page wrote itself (the footer, the help dialog)
      document.querySelectorAll("#foot, dialog p").forEach(n => { if (n.textContent === was) n.textContent = now; });
    }
  }

  let btn, pop, tab = "menu", scanner = null, qrLoading = null, noteEl = null, copyTimer = null;
  const tabs = {}, panels = {};
  let menuEl, backBtn;
  let delPanel, scanSlot, scanInput, scanConnect, scanRetry, scanMsg, switchLine, delStatus, linkMsg = false;

  const format = c => c.replace(/(.{4})(?=.)/g, "$1-");
  const clock = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const folder = p => p.replace(/[^/]*$/, "");
  const syncLink = c => location.origin + folder(location.pathname) + "index.html#sync=" + c.replace(/-/g, "");

  // ── camera: BarcodeDetector only (no library); other browsers use the phone's camera app ──
  const camOk = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.BarcodeDetector);
  /** a decoded text counts when it is a bare code, or a link into this site's folder with #sync=<code> */
  function codeFrom(text) {
    const s = String(text || "").trim(), RE = /^[A-Z2-9]{16}$/;
    const bare = s.toUpperCase().replace(/-/g, "");
    if (/^[A-Za-z0-9-]+$/.test(s) && RE.test(bare)) return bare;
    try {
      const u = new URL(s), m = /^#sync=([A-Za-z0-9-]+)$/.exec(u.hash);
      if (m && folder(u.pathname) === folder(location.pathname) && RE.test(m[1].toUpperCase().replace(/-/g, ""))) return m[1].toUpperCase().replace(/-/g, "");
    } catch (e) { /* not a link */ }
    return null;
  }
  function errKind(e) {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "denied";
    if (n === "NotFoundError" || n === "OverconstrainedError" || n === "DevicesNotFoundError") return "nocamera";
    if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "busy";
    return "other";
  }
  function startCamera(slot, onCode, onError) {
    const video = el("video", { class: "syncvideo", playsinline: "", muted: "", autoplay: "" });
    video.muted = true;
    slot.replaceChildren(video);
    let stopped = false, stream = null, iv = null;
    const stop = () => {
      stopped = true; clearInterval(iv);
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null; video.srcObject = null; slot.replaceChildren();
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(s => {
      if (stopped) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; video.srcObject = s;
      const p = video.play(); if (p && p.catch) p.catch(() => {});
      let det; try { det = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { stop(); onError("other"); return; }
      let busy = false;
      iv = setInterval(async () => {
        if (busy || stopped) return;
        busy = true;
        try {
          for (const b of await det.detect(video)) { const c = codeFrom(b.rawValue); if (c && !stopped) { stop(); onCode(c); break; } }
        } catch (e) { /* a frame that cannot be read: try the next */ }
        busy = false;
      }, 150);
    }, e => { if (!stopped) { stop(); onError(errKind(e)); } });
    return { stop };
  }
  function stopScan() { if (scanner) { const s = scanner; scanner = null; s.stop(); } }

  // ── QR code ──────────────────────────────────────────────────────────────────────────
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    if (!qrLoading) qrLoading = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = QR_SRC;
      s.onload = () => (window.qrcode ? ok() : no(new Error("qrcode")));
      s.onerror = () => { qrLoading = null; no(new Error("qrcode")); };
      document.head.appendChild(s);
    });
    return qrLoading;
  }
  function qrSvg(text) {
    const qr = qrcode(0, "M"); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, size = n + quiet * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    const svg = document.createElementNS(SVG_NS, "svg");
    for (const [k, v] of [["viewBox", `0 0 ${size} ${size}`], ["width", "200"], ["height", "200"], ["role", "img"], ["aria-label", "QR-kode til synkronisering"]]) svg.setAttribute(k, v);
    const bg = document.createElementNS(SVG_NS, "rect");
    bg.setAttribute("width", String(size)); bg.setAttribute("height", String(size)); bg.setAttribute("fill", "#ffffff");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "#000000"); path.setAttribute("shape-rendering", "crispEdges");
    svg.append(bg, path);
    return svg;
  }

  // ── button ────────────────────────────────────────────────────────────────────────────
  // "synced" = the last attempt succeeded and this code has been synced at least once (a code alone is not enough)
  const syncedOk = () => PD3Sync.connected() && PD3Sync.lastSync() > 0 && !PD3Sync.failed();
  function updateButton() {
    const on = syncedOk(), news = PD3Sync.pending(), label = t(news ? "sync.btn.new" : on ? "sync.btn.on" : "sync.btn");
    btn.title = label; btn.setAttribute("aria-label", label);
    const txt = btn.querySelector(".syncbtn-t"); if (txt) txt.textContent = t("sync.btn");
    btn.classList.toggle("on", on);
    btn.classList.toggle("news", news);
  }
  function statusNode() {
    const last = PD3Sync.lastSync();
    if (PD3Sync.failed()) return bi("Ingen forbindelse. Prøv igen.", "No connection. Try again.");
    return last ? bi("Synkroniseret · sidst " + clock(last), "Synced · last " + clock(last)) : bi("Ikke synkroniseret endnu", "Not synced yet");
  }
  let retryBtn = null, shownSynced = false;
  function refreshStatus() {
    if (delStatus && delStatus.isConnected) delStatus.replaceChildren(statusNode());
    if (retryBtn && retryBtn.isConnected) retryBtn.hidden = !(PD3Sync.failed() || !PD3Sync.lastSync());
  }

  // ── Del ──────────────────────────────────────────────────────────────────────────────
  function createView() {
    const make = el("button", { type: "button", class: "btn solid" }, bi("Opret kode", "Create code"));
    make.addEventListener("click", () => { make.disabled = true; PD3Sync.create().then(() => { updateButton(); renderDel(); }); });
    return el("div", { class: "syncview" },
      bi("Del dit fremskridt med din anden enhed. Den anden enhed scanner QR-koden.", "Share your progress with your other device. The other device scans the QR code.", "p"),
      make,
      el("p", { class: "syncsmall" }, bi("Fremskridtet gemmes også på en server under koden. Kun den, der har koden, kan hente det.", "Your progress is also stored on a server under the code. Only someone with the code can fetch it.")));
  }
  function connectedView() {
    const code = PD3Sync.code();
    shownSynced = PD3Sync.lastSync() > 0;
    delStatus = el("p", { class: "syncmsg", role: "status" }, statusNode());
    retryBtn = el("button", { type: "button", class: "btn", hidden: !(PD3Sync.failed() || !shownSynced) }, bi("Prøv igen", "Try again"));
    retryBtn.addEventListener("click", () => { retryBtn.disabled = true; PD3Sync.syncNow().then(() => { retryBtn.disabled = false; updateButton(); refreshStatus(); }); });
    if (!shownSynced) {   // the code is shown only after the first sync for it succeeded
      return el("div", { class: "syncview" }, bi("Koden er oprettet, men er ikke synkroniseret endnu.", "The code is created, but not synced yet.", "p"), delStatus, el("div", { class: "syncrow" }, retryBtn),
        el("div", { class: "syncfoot" }, disconnectButton()));
    }
    const card = el("div", { class: "syncqr" });
    loadQr().then(() => card.append(qrSvg(syncLink(code))), () => {});
    const copy = el("button", { type: "button", class: "btn" }, bi("Kopiér kode", "Copy code"));
    copy.addEventListener("click", () => {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(PD3Sync.code()).then(() => {
        delStatus.replaceChildren(bi("Koden er kopieret.", "Code copied."));
        clearTimeout(copyTimer); copyTimer = setTimeout(refreshStatus, 2500);
      }, () => {});
    });
    return el("div", { class: "syncview" },
      bi("Scan QR-koden med kameraet på din anden enhed.", "Scan the QR code with the camera on your other device.", "p"),
      card, el("code", { class: "synccode" }, code), delStatus, el("div", { class: "syncrow" }, copy, retryBtn), el("div", { class: "syncfoot" }, disconnectButton()));
  }
  function disconnectButton() {
    const dis = el("button", { type: "button", class: "btn quiet" }, bi("Afbryd", "Disconnect"));
    dis.addEventListener("click", () => {
      const yes = el("button", { type: "button", class: "btn solid" }, bi("Afbryd", "Disconnect"));
      const no = el("button", { type: "button", class: "btn quiet" }, bi("Annullér", "Cancel"));
      const box = el("div", { class: "syncconfirm", role: "group" },
        bi("Afbryd synkronisering på denne enhed? Dit fremskridt bliver her.", "Disconnect sync on this device? Your progress stays here.", "p"),
        el("div", { class: "syncrow" }, yes, no));
      const back = () => { box.replaceWith(dis); dis.focus(); };
      no.addEventListener("click", back);
      yes.addEventListener("click", () => { PD3Sync.disconnect(); updateButton(); renderDel(); });
      box.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); back(); } });
      dis.replaceWith(box); no.focus();
    });
    return dis;
  }
  function renderDel() { delPanel.replaceChildren(PD3Sync.connected() ? connectedView() : createView()); }

  // ── Scan ─────────────────────────────────────────────────────────────────────────────
  const joinMsg = r => r === "notfound" ? bi("Koden findes ikke.", "That code doesn't exist.") : bi("Ingen forbindelse. Prøv igen.", "No connection. Try again.");
  function camMsg(kind) {
    if (kind === "denied") return bi("Kameraet er blokeret. Giv adgang i browserens indstillinger, eller skriv koden.", "The camera is blocked. Allow it in the browser settings, or type the code.");
    if (kind === "nocamera") return bi("Der er intet kamera. Skriv koden.", "No camera found. Type the code.");
    if (kind === "busy") return bi("Kameraet bruges af en anden app.", "Another app is using the camera.");
    return bi("Kameraet kunne ikke startes. Skriv koden.", "The camera couldn't start. Type the code.");
  }
  const setMsg = node => { scanMsg.replaceChildren(...(node ? [node] : [])); };
  function buildScan() {
    scanSlot = el("div", { class: "scanslot" });
    switchLine = el("p", { class: "syncsmall", hidden: true }, bi("Denne enhed skifter fra sin nuværende kode.", "This device switches from its current code."));
    scanInput = el("input", { type: "text", class: "syncinput", placeholder: "XXXX-XXXX-XXXX-XXXX", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", "aria-label": "Synkode · Sync code" });
    scanConnect = el("button", { type: "button", class: "btn solid" }, bi("Forbind", "Connect"));
    scanRetry = el("button", { type: "button", class: "btn", hidden: true }, bi("Prøv igen", "Try again"));
    scanMsg = el("p", { class: "syncmsg", role: "status" });
    scanInput.addEventListener("keydown", e => { if (e.key === "Enter") scanConnect.click(); });
    scanConnect.addEventListener("click", () => {
      if (!/[a-z0-9]/i.test(scanInput.value)) { setMsg(bi("Skriv koden først.", "Type the code first.")); scanInput.focus(); return; }
      stopScan(); scanConnect.disabled = true; setMsg(null);
      PD3Sync.join(scanInput.value).then(r => {
        if (r === "ok") { setMsg(bi("Forbundet. Siden genindlæses …", "Connected. Reloading the page …")); location.reload(); return; }
        scanConnect.disabled = false; scanRetry.hidden = !camOk(); setMsg(joinMsg(r));
      });
    });
    scanRetry.addEventListener("click", startScan);
    return el("div", { class: "syncview" }, scanSlot,
      el("p", { class: "syncsmall" }, camOk()
        ? bi("Ret kameraet mod QR-koden på din anden enhed, eller skriv koden.", "Point the camera at the QR code on your other device, or type the code.")
        : bi("Åbn kameraet på din telefon, og ret det mod QR-koden. Eller skriv koden her.", "Open the camera on your phone and point it at the QR code. Or type the code here.")),
      switchLine, scanInput, el("div", { class: "syncrow" }, scanConnect, scanRetry), scanMsg);
  }
  function startScan() {
    stopScan(); setMsg(null); scanRetry.hidden = true;
    if (!camOk()) return;
    scanner = startCamera(scanSlot, code => {
      scanner = null; scanInput.value = format(code);
      setMsg(bi("Kode fundet. Tryk Forbind.", "Code found. Press Connect.")); scanConnect.focus();
    }, kind => { scanner = null; setMsg(camMsg(kind)); scanRetry.hidden = false; });
  }

  // ── popup ────────────────────────────────────────────────────────────────────────────
  // one view at a time: the question (menu), "del" = Send herfra, "scan" = Hent hertil
  function select(name, quiet) {
    tab = name;
    menuEl.hidden = name !== "menu"; backBtn.hidden = name === "menu";
    for (const n of ["del", "scan"]) panels[n].hidden = n !== name;
    if (name !== "scan") stopScan();
    if (name === "del") renderDel();
    if (name === "scan") { switchLine.hidden = !PD3Sync.connected(); if (!quiet && !scanner) startScan(); }
  }
  function place() {
    const wide = matchMedia("(min-width: 641px)").matches, r = btn.getBoundingClientRect();
    const bar = document.querySelector(".topbar"), top = Math.max(8, (wide || !bar ? r.bottom : bar.getBoundingClientRect().bottom) + 8);
    pop.style.top = top + "px";
    pop.style.maxHeight = Math.max(160, innerHeight - top - 16) + "px";
    pop.style.right = wide ? Math.max(8, Math.round(innerWidth - r.right)) + "px" : "";
  }
  function open(name, preset) {
    if (preset) { scanInput.value = format(preset); setMsg(bi("Tryk Forbind for at hente fremskridtet.", "Press Connect to fetch the progress.")); }
    pop.hidden = false; place();
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("keydown", onKey); document.addEventListener("pointerdown", onDown); addEventListener("resize", place);
    select(name, !!preset);
    (name === "menu" ? tabs.scan : backBtn).focus();
  }
  function close(refocus) {
    if (pop.hidden) return;
    stopScan(); pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); removeEventListener("resize", place);
    if (refocus) btn.focus();
  }
  const onKey = e => { if (e.key === "Escape" && !e.defaultPrevented) close(true); };
  const onDown = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(false); };
  function build() {
    const x = el("button", { type: "button", class: "btn quiet" }, bi("Luk", "Close"));
    x.addEventListener("click", () => close(true));
    const choice = (n, cls, da, en) => {
      const c = tabs[n] = el("button", { type: "button", id: "syncTab-" + n, class: "btn " + cls }, bi(da, en));
      c.addEventListener("click", () => { select(n, false); backBtn.focus(); });
      return c;
    };
    menuEl = el("div", { class: "syncview", id: "syncMenu" },
      bi("Brug de samme ord på telefon og computer.", "Use the same words on phone and computer.", "p"),
      choice("scan", "solid", "Hent hertil", "Bring my progress to this device"), choice("del", "", "Send herfra", "Send from this device to another"));
    backBtn = el("button", { type: "button", class: "btn quiet syncback" }, bi("Tilbage", "Back"));
    backBtn.addEventListener("click", () => { select("menu"); tabs.scan.focus(); });
    const steps = el("ol", { class: "syncsteps" },
      el("li", null, bi("Åbn siden på den gamle enhed.", "Open the page on the old device.")),
      el("li", null, bi("Tryk Flyt fremskridt, så Send herfra.", "Tap Flyt fremskridt, then Send herfra.")),
      el("li", null, camOk() ? bi("Scan QR-koden her, eller skriv koden.", "Scan the QR code here, or type the code.")
        : bi("Scan QR-koden med telefonens kamera, eller skriv koden.", "Scan the QR code with your phone's camera, or type the code.")));
    delPanel = panels.del = el("div", { id: "syncPanel-del" });
    panels.scan = el("div", { id: "syncPanel-scan", hidden: true }, steps, buildScan());
    pop = el("div", { class: "syncpop sheet", role: "dialog", "aria-labelledby": "syncTitle", hidden: true },
      el("div", { class: "synchead" }, el("h2", { id: "syncTitle" }, bi("Flyt fremskridt", "Move progress")), x), backBtn, menuEl, delPanel, panels.scan);
    document.body.append(pop);
  }

  // ── note: new progress from the other device ────────────────────────────────────────
  function showNote() {
    const want = PD3Sync.pending();
    if (!want) { if (noteEl) { noteEl.remove(); noteEl = null; } return; }
    if (noteEl) return;
    const go = el("button", { type: "button", class: "btn solid" }, bi("Opdatér siden", "Reload page"));
    const later = el("button", { type: "button", class: "btn quiet" }, bi("Senere", "Later"));
    go.addEventListener("click", () => { go.disabled = true; PD3Sync.applyPending(); });
    later.addEventListener("click", () => { PD3Sync.dismissPending(); btn.focus({ preventScroll: true }); });
    noteEl = el("div", { class: "syncnote sheet", role: "status" }, bi("Nyt fremskridt fra din anden enhed.", "New progress from your other device.", "p"), el("div", { class: "syncrow" }, go, later));
    // in normal flow, directly under the top bar: it pushes the page down while it shows and covers nothing
    const bar = document.querySelector(".topbar");
    if (bar) bar.after(noteEl); else document.body.prepend(noteEl);
  }

  // ── mount ────────────────────────────────────────────────────────────────────────────
  build();
  btn = el("button", { type: "button", class: "iconbtn syncbtn", "aria-haspopup": "dialog", "aria-expanded": "false" });
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 9A8.5 8.5 0 0 0 5.2 6.2L3 8.5"/><path d="M3 3.5v5h5"/><path d="M3.5 15a8.5 8.5 0 0 0 15.3 2.8L21 15.5"/><path d="M21 20.5v-5h-5"/></svg>';
  btn.append(el("span", { class: "syncbtn-t" }));
  themeBtn.before(btn);
  updateButton();
  // connected: straight to this device's code and status; else the question
  const first = () => (PD3Sync.connected() ? "del" : "menu");
  btn.addEventListener("click", () => { if (pop.hidden) open(first(), null); else close(true); });
  addEventListener("pagehide", stopScan);
  PD3Sync.onState(() => {
    updateButton(); refreshStatus(); showNote(); footers();
    if (!pop.hidden && tab === "del" && PD3Sync.connected() && shownSynced !== (PD3Sync.lastSync() > 0)) renderDel();
  });
  // the pages add their own strings and draw their footers after this file runs
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", footers); else setTimeout(footers, 0);
  const link = PD3Sync.pendingLink();
  if (link) open("scan", link);
  // the page's introduction opens "Hent hertil" itself, and is not shown over a sync link
  window.PD3SyncUI = { link: !!link, open: view => open(view === "get" ? "scan" : view, null) };
})();
