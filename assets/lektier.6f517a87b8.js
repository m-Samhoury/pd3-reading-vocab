/* Lektier (homework): the browser side of the pd3-lektier function (see lektier-api/README.md). Loaded after common.js by the
   pages that show homework. It sends nothing by itself. The sync code (PD3-11) is read when a call is made, goes only in the
   POST body, and with no code or no LEKTIER_URL no request is made. */
(() => {
  "use strict";
  // The Lambda function URL. Empty = Lektier is not set up: no link, no request.
  const LEKTIER_URL = "https://hrfp2sz7fngee64uuouci53fve0umqky.lambda-url.eu-north-1.on.aws/";
  const hook = window.PD3_LEKTIER_URL;       // test hook: only a local http address replaces LEKTIER_URL
  const URL_ = typeof hook === "string" && (hook.startsWith("http://127.0.0.1:") || hook.startsWith("http://localhost:")) ? hook : LEKTIER_URL;
  const TIMEOUT = 10000;
  const CHECK_TIMEOUT = 65000;     // check.run waits for the AI; the function itself stops at 60 s
  const SIG_TIMEOUT = 20000;       // sig.check: one sentence, the learner waits on the card

  const enabled = () => URL_ !== "" && /^https?:$/.test(location.protocol);
  function code() {
    try { return String(window.PD3Sync && PD3Sync.enabled() && PD3Sync.code() || "").replace(/-/g, ""); } catch (e) { return ""; }
  }
  const fail = (error, status = 0, data = null) => ({ ok: false, status, data, error });

  async function call(op, args) {
    try {
      if (!enabled()) return fail("off");
      const c = code();
      if (!c) return fail("no-code");
      const side = location.pathname.endsWith("lektier-laerer.html") ? "laerer" : "elev";
      const body = JSON.stringify({ as: side, ...args, code: c, op });
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), op === "check.run" ? CHECK_TIMEOUT : op === "sig.check" ? SIG_TIMEOUT : TIMEOUT);
      try {
        const res = await fetch(URL_, { method: "POST", headers: { "content-type": "text/plain" }, body, signal: stop.signal, cache: "no-store" });
        let data = null;
        try { data = await res.json(); } catch (e) { /* not JSON */ }
        if (res.status >= 500 || (res.ok && !data)) return fail("down", res.status, data);
        if (!res.ok) return fail((data && data.error) || "down", res.status, data);
        return { ok: true, status: res.status, data, error: null };
      } finally { clearTimeout(timer); }
    } catch (e) { return fail("down"); }
  }

  const textsOf = (lesson, id) => (lesson && lesson.work && lesson.work.texts && lesson.work.texts[id]) || {};
  /** "none" | "started" | "sent" | "marked" | "v2sent"; `task` is a Task or its id */
  function taskStatus(lesson, task) {
    const id = typeof task === "string" ? task : task.id;
    const t = textsOf(lesson, id), m = lesson && lesson.marks && lesson.marks[id];
    if (t.v2 && t.v2.sentAt) return "v2sent";
    if (m && m.sentBackAt) return "marked";
    if (t.v1 && t.v1.sentAt) return "sent";
    return t.v1 && t.v1.words > 0 ? "started" : "none";
  }
  /** tasks that are ticked or whose text is sent */
  function doneCount(lesson) {
    return ((lesson && lesson.tasks) || []).filter(x => !x.removed &&
      ((lesson.work && lesson.work.ticks && lesson.work.ticks[x.id]) || ["sent", "marked", "v2sent"].includes(taskStatus(lesson, x)))).length;
  }
  /** whole local days after the due date; without sentAt, as of today */
  function daysLate(lesson, sentAt) {
    const [y, m, d] = String(lesson && lesson.date).split("-").map(Number);
    const at = sentAt ? new Date(sentAt) : new Date();
    const n = (Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) - Date.UTC(y, m - 1, d)) / 86400000;
    return n > 0 ? n : 0;
  }

  /** a task's text as DOM pieces: every http(s) address is a link that opens in a new tab */
  function linked(text) {
    const s = String(text), out = [];
    let done = 0;
    for (const m of s.matchAll(/https?:\/\/[^\s<>"«»“”]+/gi)) {
      let url = m[0];
      for (;;) {                               // the sentence's own punctuation is not part of the address
        const c = url.slice(-1), open = { ")": "(", "]": "[", "}": "{" }[c];
        if (/[.,;:!?…‘’']/.test(c) || (open && url.split(open).length < url.split(c).length)) url = url.slice(0, -1); else break;
      }
      try { if (!/^https?:$/.test(new URL(url).protocol)) continue; } catch (e) { continue; }
      const a = document.createElement("a");
      a.className = "lk-url"; a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = url;
      out.push(s.slice(done, m.index), a); done = m.index + url.length;
    }
    out.push(s.slice(done));
    return out;
  }

  // ── a web address as a named button with the site's logo (the pages style .lk-logo and .lk-chip) ──
  // [key, name, host]; add a site here and its drawing in LOGOS. "web" and "ext" are one-colour shapes in the text's colour
  const SITES = [["youtube", "YouTube", /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/], ["gdocs", "Google Docs", /^docs\.google\.com$/],
    ["gdrive", "Google Drive", /^drive\.google\.com$/], ["dr", "DR", /(^|\.)dr\.dk$/], ["spotify", "Spotify", /(^|\.)spotify\.com$/]];
  const LOGOS = {
    youtube: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Crect%20x='1'%20y='4.5'%20width='22'%20height='15'%20rx='4.5'%20fill='%23f00'/%3E%3Cpath%20d='M10%208.6v6.8l6-3.4z'%20fill='white'/%3E%3C/svg%3E",
    gdocs: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Cpath%20d='M6%202h8l5%205v13a2%202%200%200%201-2%202H6a2%202%200%200%201-2-2V4a2%202%200%200%201%202-2z'%20fill='%234285f4'/%3E%3Cpath%20d='M14%202v5h5z'%20fill='%23a1c2fa'/%3E%3Cpath%20d='M8%2012h8M8%2015h8M8%2018h5'%20stroke='white'%20stroke-width='1.5'/%3E%3C/svg%3E",
    gdrive: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Cpath%20d='M8.3%203h7.4L22%2014h-7.4z'%20fill='%23fbbc04'/%3E%3Cpath%20d='M8.3%203L2%2014l3.7%206.5L12%209.5z'%20fill='%230f9d58'/%3E%3Cpath%20d='M5.7%2020.5h12.6L22%2014H9.4z'%20fill='%234285f4'/%3E%3C/svg%3E",
    dr: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Crect%20width='24'%20height='24'%20rx='5'%20fill='%23c8102e'/%3E%3Ctext%20x='12'%20y='16.4'%20font-family='Arial,Helvetica,sans-serif'%20font-weight='700'%20font-size='11.5'%20text-anchor='middle'%20fill='white'%3EDR%3C/text%3E%3C/svg%3E",
    spotify: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Ccircle%20cx='12'%20cy='12'%20r='11'%20fill='%231db954'/%3E%3Cg%20fill='none'%20stroke='white'%20stroke-linecap='round'%3E%3Cpath%20d='M6.5%209.3c3.8-1.1%207.8-.8%2011%201'%20stroke-width='2'/%3E%3Cpath%20d='M7.2%2012.7c3.1-.9%206.3-.6%209%20.9'%20stroke-width='1.7'/%3E%3Cpath%20d='M7.9%2015.8c2.5-.7%204.9-.5%207%20.7'%20stroke-width='1.4'/%3E%3C/g%3E%3C/svg%3E",
    web: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Cg%20fill='none'%20stroke='black'%20stroke-width='2'%20stroke-linecap='round'%20stroke-linejoin='round'%3E%3Ccircle%20cx='12'%20cy='12'%20r='9'/%3E%3Cpath%20d='M3%2012h18M12%203c2.8%202.6%204%205.6%204%209s-1.2%206.4-4%209c-2.8-2.6-4-5.6-4-9s1.2-6.4%204-9z'/%3E%3C/g%3E%3C/svg%3E",
    ext: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%3E%3Cg%20fill='none'%20stroke='black'%20stroke-width='2.6'%20stroke-linecap='round'%20stroke-linejoin='round'%3E%3Cpath%20d='M9%206h9v9M18%206L6.5%2017.5'/%3E%3C/g%3E%3C/svg%3E",
  };
  /** {logo: a key of LOGOS or null, name: the site's name, or its host for a site without a logo} */
  function site(url) {
    const host = new URL(url).hostname.replace(/^www\./, ""), s = SITES.find(x => x[2].test(host));
    return s ? { logo: s[0], name: s[1] } : { logo: null, name: host };
  }
  // ── what is behind an address: its own title, so two videos do not both read "YouTube" ──
  // Only these sites tell a page their titles (oEmbed, no key). Elsewhere the name comes from the address itself
  const OEMBED = { youtube: "https://www.youtube.com/oembed?format=json&url=", spotify: "https://open.spotify.com/oembed?url=" };
  const TITLES = "pd3-linktitles:v1", asked = new Map();
  const titles = () => { try { return JSON.parse(localStorage.getItem(TITLES)) || {}; } catch (e) { return {}; } };
  /** the best name known without asking: a looked-up title, else words or an id from the address, else the site */
  function linkName(url) {
    const saved = titles()[url];
    if (saved) return saved;
    lookUp(url);
    const s = site(url), path = new URL(url).pathname;
    if (s.logo === "gdocs" || s.logo === "gdrive") {
      const id = /\/d\/([\w-]+)|\/folders\/([\w-]+)/.exec(path);
      return id ? `${s.name} …${(id[1] || id[2]).slice(-4)}` : s.name;
    }
    if (OEMBED[s.logo]) return s.name;
    let last = path.split("/").filter(Boolean).pop() || "";
    try { last = decodeURIComponent(last); } catch (e) {}
    last = last.replace(/\.\w{2,5}$/, "");
    return /\p{L}{2,}[-_]\p{L}{2,}/u.test(last) ? last.replace(/[-_]+/g, " ") : s.name;
  }
  /** the title from the site, asked once; null where it cannot be had */
  function lookUp(url) {
    const s = site(url);
    if (!OEMBED[s.logo]) return Promise.resolve(null);
    if (!asked.has(url)) asked.set(url, fetch(OEMBED[s.logo] + encodeURIComponent(url), { referrerPolicy: "no-referrer" })
      .then(r => r.ok ? r.json() : null).then(j => {
        const title = j && typeof j.title === "string" ? j.title.trim().slice(0, 200) : "";
        if (title) try { localStorage.setItem(TITLES, JSON.stringify(Object.fromEntries([...Object.entries(titles()), [url, title]].slice(-300)))); } catch (e) {}
        return title || null;
      }).catch(() => null));
    return asked.get(url);
  }
  /** a span with the address's name, filled in when the site answers */
  function nameNode(url) {
    const n = document.createElement("span");
    n.className = "lk-name"; n.translate = false; n.textContent = linkName(url);
    if (!titles()[url]) lookUp(url).then(t => { if (t) n.textContent = t; });
    return n;
  }
  function logo(key) {
    const i = document.createElement("i"), img = `url("${LOGOS[key]}")`;
    i.className = "lk-logo" + (key === "ext" ? " lk-ext" : ""); i.dataset.site = key; i.setAttribute("aria-hidden", "true");
    if (key === "web" || key === "ext") { i.style.background = "currentColor"; i.style.webkitMask = i.style.mask = img + " center / contain no-repeat"; }
    else i.style.backgroundImage = img;
    return i;
  }
  /** a task's text: `urls`, `parts` (as linked(), every address a button with the site's logo and name) and `words`
      (the text without the addresses). `note` is the hidden text that says the link opens in a new tab */
  function taskLinks(text, note) {
    const parts = linked(text), urls = parts.filter(p => p.nodeType).map(a => a.href);
    for (const a of parts) if (a.nodeType) {
      const s = site(a.href), sr = document.createElement("span");
      sr.className = "sr-only"; sr.textContent = (s.logo ? `, ${s.name}` : "") + note;   // the logo alone says which site
      a.classList.add("lk-link"); a.title = a.href; a.replaceChildren(logo(s.logo || "web"), nameNode(a.href), logo("ext"), sr);
    }
    const words = parts.filter(p => !p.nodeType).join(" ").replace(/\s+/g, " ").replace(/\s+([.,;:!?)])/g, "$1").replace(/[\s:(–-]+$/, "").trim();
    return { urls, parts, words };
  }

  // ── drills (PD3-56/57/58) ──
  const plain = s => String(s).normalize("NFC").trim().replace(/\s+/g, " ").replace(/\s*\.$/, "").toLocaleLowerCase("da");
  /** the sentence an "order" answer makes */
  const sentence = (q, tiles) => [q.pre, ...tiles, q.post].filter(Boolean).join(" ").replace(/\s+([.,;:!?])/g, "$1");
  /** capitals, spaces at the ends and a final full stop do not count; `answer` is a string, or the tiles in order */
  function judge(q, answer) {
    const given = plain(Array.isArray(answer) ? sentence(q, answer) : answer);
    return [q.a, ...(q.alt || [])].some(x => plain(x) === given);
  }
  const progressOf = (lesson, key) => (lesson && lesson.work && lesson.work.drills && lesson.work.drills[key]) || {};
  /** the lesson's sets, the picked one first, then those from the marks in task order */
  function drillSets(lesson) {
    const sets = (lesson && lesson.drills) || {};
    return ["lesson", ...((lesson && lesson.tasks) || []).map(t => t.id)].filter(k => Object.prototype.hasOwnProperty.call(sets, k)).map(key => {
      const s = sets[key], done = progressOf(lesson, key), seen = s.items.map(q => done[q.id]).filter(Boolean);
      const total = s.count === undefined ? s.items.length : s.count, right = seen.filter(p => p.right).length;
      return { key, rev: s.rev, givenAt: s.givenAt, locked: !!s.locked, total, right, first: seen.filter(p => p.first).length,
        tried: seen.length, started: Object.keys(done).length > 0, done: total > 0 && right === total };
    });
  }
  /** the question to show: the unseen ones in order, then the wrong ones, longest ago first; null when all are right */
  function drillNext(lesson, key) {
    const s = lesson && lesson.drills && lesson.drills[key];
    if (!s) return null;
    const done = progressOf(lesson, key);
    return s.items.find(q => !done[q.id]) ||
      s.items.filter(q => !done[q.id].right).sort((a, b) => String(done[a.id].at).localeCompare(String(done[b.id].at)))[0] || null;
  }

  // ── late (PD3-60) ──
  /** the tasks and the picked set. A set from the marks is not counted: it opens first after version 2, often past the date */
  function homeworkDone(lesson) {
    return doneCount(lesson) === ((lesson && lesson.tasks) || []).filter(t => !t.removed).length &&
      drillSets(lesson).every(s => s.key !== "lesson" || s.done);
  }
  /** days late for a lesson: while homework is undone, counted to today; after that, by its latest text */
  function lateDays(lesson) {
    if (!homeworkDone(lesson)) return daysLate(lesson);
    return Math.max(0, ...((lesson && lesson.tasks) || []).filter(t => !t.removed).map(t => (textsOf(lesson, t.id).v1 || {}).sentAt)
      .filter(Boolean).map(at => daysLate(lesson, at)));
  }

  // ── new words (PD3-51) ──
  const END = "(?:s|n|t|r|e|en|et|er|ne|ns|ts|es|ens|ets|ers|ene|rne|erne|enes|ernes|rnes|ede|de|te|ende)?";
  const VEND = "(?:e|en|et|er|ens|ets|ene|erne|enes|ernes|ede)";     // the endings that double a consonant: butikken, smukke
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /** the word as it is looked for: no article or "at", no "+ noget", lower case */
  const wordKey = s => String(s).normalize("NFC").split("+")[0].split("·")[0].trim().toLocaleLowerCase("da").replace(/^(en|et|at)\s+/, "").replace(/\s+/g, " ");
  /** is the word, or one of its common endings, in the text? Never a part of another word */
  function usedWord(word, text) {
    const toks = wordKey(word).split(" ").filter(Boolean);
    if (!toks.length) return false;
    const one = (t, i) => {
      if (t === "sig") return "(?:sig|mig|dig|os|jer)";
      if (toks.length > 1 && i > 0 && t.length <= 3) return esc(t);      // a short first word is the verb: ser, står
      const alt = [esc(t) + END];
      if (/[aeiouyæøå][bdfgklmnprst]$/.test(t)) alt.push(esc(t + t.slice(-1)) + VEND);
      // seddel -> sedler, gammel -> gamle: the e goes, and a double consonant before it becomes one
      if (t.length > 3 && /e[lnr]$/.test(t)) alt.push(esc(t.slice(0, -2).replace(/([^aeiouyæøå])\1$/, "$1") + t.slice(-1)) + "(?:e|en|et|er|es|ene|erne|enes|ernes|ede)");
      if (t.length > 2 && t.endsWith("e")) alt.push(esc(t.slice(0, -1)) + "(?:t|et|te|ede)");
      return "(?:" + alt.join("|") + ")";
    };
    return new RegExp("(?<![\\p{L}\\p{N}-])" + toks.map(one).join("\\s+") + "(?![\\p{L}\\p{N}-])", "u")
      .test(String(text).normalize("NFC").toLocaleLowerCase("da"));
  }

  // ── Mine fejl as cards (PD3-49): the learner's own sentences with the teacher's marks ──
  const CARD_DAYS = [1, 1, 3, 7, 16, 35];                     // days until the next time, by box
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (day, n) => { const [y, m, d] = day.split("-").map(Number); return dayKey(new Date(y, m - 1, d + n)); };
  // a full stop after these does not end a sentence
  const SHORT = new Set(["f.eks", "bl.a", "kl", "ca", "dvs", "nr", "evt", "pga", "inkl", "ekskl", "hr", "dr", "st"]);
  /** the sentences of a text as [from, to), without the space around them. One ends at a line break, or at . ! ?
      followed by a capital: so "den 3. maj" and "f.eks. Anna" stay whole */
  function sentences(text) {
    const out = [];
    const add = (a, b) => { const s = text.slice(a, b), lead = s.length - s.trimStart().length, to = a + s.trimEnd().length; if (to > a + lead) out.push([a + lead, to]); };
    let at = 0;
    const end = /\n|[.!?]+["”»)]*(?=[^\S\n]+["“”»«(]?\p{Lu})/gu;
    let m;
    while ((m = end.exec(text))) {
      const word = (/[\p{L}.]*$/u.exec(text.slice(at, m.index)) || [""])[0].toLocaleLowerCase("da");
      if (m[0][0] === "." && SHORT.has(word)) continue;
      // a date with a capital month: "den 3. Maj"
      if (m[0] === "." && /\d$/.test(text.slice(at, m.index)) && /^\s+(Januar|Februar|Marts|April|Maj|Juni|Juli|August|September|Oktober|November|December)/.test(text.slice(m.index + 1))) continue;
      add(at, m.index + m[0].length); at = m.index + m[0].length;
    }
    add(at, text.length);
    return out;
  }
  const bag = s => String(s).normalize("NFC").toLocaleLowerCase("da").match(/[\p{L}\p{N}]+/gu) || [];
  /** the learner's own version 2 sentence closest to this one: at least half of its words, else none */
  function sameSentence(sentence, v2) {
    const want = bag(sentence);
    let best = "", score = 0;
    for (const [a, b] of sentences(v2)) {
      const s = v2.slice(a, b), have = bag(s), n = want.filter(w => { const i = have.indexOf(w); if (i < 0) return false; have.splice(i, 1); return true; }).length;
      if (n > score) { score = n; best = s; }
    }
    return want.length && score * 2 >= want.length ? best : "";
  }
  const changedSentence = (sentence, v2) => { const s = sameSentence(sentence, v2); return s === sentence ? "" : s; };
  /** one card for every sentence with marked mistakes in a text that was sent back */
  function mistakeCards(lessons) {
    const out = [];
    for (const l of lessons || []) for (const t of l.tasks || []) {
      const m = l.marks && l.marks[t.id], x = textsOf(l, t.id), v1 = x.v1;
      if (t.removed || !m || !m.sentBackAt || !v1 || !v1.sentAt) continue;
      const text = String(v1.text), spans = sentences(text), closed = !!(m.v2 && m.v2.closedAt);
      const marks = (m.items || []).filter(i => i.type >= 1 && i.type <= 9 && !i.note && !i.good && i.end > i.start);
      let groups = [];
      for (const i of marks) {
        const hit = spans.filter(([a, b]) => a < i.end && b > i.start);
        if (!hit.length) continue;
        const g = { from: hit[0][0], to: hit[hit.length - 1][1], marks: [i] };
        for (const o of groups.filter(o => o.from < g.to && o.to > g.from)) { g.from = Math.min(g.from, o.from); g.to = Math.max(g.to, o.to); g.marks.push(...o.marks); groups = groups.filter(y => y !== o); }
        groups.push(g);
      }
      for (const g of groups.sort((a, b) => a.from - b.from)) {
        const sentence = text.slice(g.from, g.to);
        const list = g.marks.sort((a, b) => a.start - b.start).map(i => ({ id: String(i.id), from: Math.max(0, i.start - g.from), to: i.end - g.from,
          type: i.type, quote: String(i.quote), answer: i.mode === "answer" ? String(i.answer || "") : "", comment: String(i.comment || ""),
          state: closed && m.v2.decisions ? m.v2.decisions[i.id] || "" : "" }));
        const saved = l.work && l.work.cards && l.work.cards[`${t.id}:${g.from}`];
        out.push({ lid: l.id, tid: t.id, offset: g.from, key: `${l.id}/${t.id}:${g.from}`, topic: String(l.topic || ""), sentAt: String(v1.sentAt), sentence, marks: list,
          fixed: list.every(k => k.state === "fixed") && x.v2 && x.v2.sentAt ? changedSentence(sentence, String(x.v2.text)) : "", saved: saved || null });
      }
    }
    return out;
  }
  const cardDue = (card, day = dayKey()) => !(card.saved && card.saved.hidden) && (!card.saved || card.saved.due <= day);
  /** after a try: longer breaks while it goes well, tomorrow after a miss. A clean try before its day changes nothing */
  function cardNext(card, clean, day = dayKey()) {
    const box = (card.saved && card.saved.box) || 0;
    if (!clean) return { box: 0, due: addDays(day, 1) };
    if (!cardDue(card, day)) return { box, due: card.saved.due };
    const up = Math.min(box + 1, 5);
    return { box: up, due: addDays(day, CARD_DAYS[up]) };
  }

  window.PD3Lektier = { dayKey, mistakeCards, cardDue, cardNext, usedWord, wordKey, enabled, code, call, taskStatus, doneCount, daysLate, homeworkDone, lateDays, linked, site, logo, taskLinks, linkName, nameNode, drillSets, drillNext, judge, sentence };
})();
