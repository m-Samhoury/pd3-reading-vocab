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
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), op === "check.run" ? CHECK_TIMEOUT : TIMEOUT);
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

  window.PD3Lektier = { enabled, code, call, taskStatus, doneCount, daysLate, linked };
})();
