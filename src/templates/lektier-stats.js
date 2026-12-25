/* Lektier: "Mine fejl" (PD3-61, with PD3-50): the learner's mistakes as the teacher marked them. One view for both pages:
   PD3Stats.view(lessons, {en}) and PD3Stats.repeated(lessons). It reads only what `get` answered and saves nothing. */
(() => {
  "use strict";
  const TY = [null, ["Refleksivt pronomen", "Reflexive pronoun"], ["Verbets tid", "Verb tense"], ["Bestemt/ubestemt", "Definite / indefinite"],
    ["Idiomatisk", "Idiomatic"], ["Omvendt ordstilling", "Inversion"], ["Præposition", "Preposition"], ["Stavning", "Spelling"],
    ["Køn (en / et)", "Gender"], ["Ental/flertal", "Singular / plural"]];
  const TREND_FROM = 3;                       // fewer texts show no direction
  const COLS = 4;                             // columns for the latest texts only; the table has them all
  const CSS = `
.st { display: grid; grid-template-columns: minmax(0, 1fr); gap: 26px; min-width: 0; justify-self: stretch; }
.st h3, .st h4 { margin: 0; }
.st h3 { font-size: 1.125rem; }
.st h4 { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 2.6em; margin-bottom: 8px; font-size: .9375rem; line-height: 1.25; }
.st-sec { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; min-width: 0; align-content: start; }
.st-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 26px 32px; align-items: start; }
.st-n { display: inline-grid; flex: none; place-items: center; width: 26px; height: 26px; border-radius: 7px; background: var(--ink); color: var(--paper); font: 800 .875rem/1 var(--body); }
.st-ty { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 600; font-size: .9375rem; }
.st-verdict { margin: 0; max-width: 40ch; font-size: 1.375rem; font-weight: 700; line-height: 1.3; text-wrap: balance; }
.st-watch { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; font-weight: 600; }
.st-small { margin: 0; font-size: .875rem; color: var(--ink-2); }
.st ul, .st ol { list-style: none; margin: 0; padding: 0; }
.st-rec li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 16px; padding: 10px 0; border-top: 1px solid var(--line); }
.st-rec li:first-child { border-top: 0; }
.st-rec b.st-q { font-size: 1.1875rem; overflow-wrap: anywhere; }
.st-count { font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
.st-rec .st-sub { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: .875rem; color: var(--ink-2); }
.st-bars { display: grid; gap: 16px; }
.st-bars li { display: grid; grid-template-columns: minmax(0, 12.5rem) minmax(0, 1fr) 3ch; align-items: center; gap: 4px 12px; }
.st-bars b { text-align: right; font-variant-numeric: tabular-nums; }
.st-track { height: 14px; }
.st-track i { display: block; height: 100%; min-width: 4px; border-radius: 0 4px 4px 0; background: var(--st-bar); }
.st-multi { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 18px 16px; }
.st-total { max-width: 320px; }
.st-cols { display: flex; align-items: flex-end; gap: 2px; height: 74px; border-bottom: 1px solid var(--line-strong); }
.st-col { display: flex; flex: 1; min-width: 0; height: 100%; flex-direction: column; justify-content: flex-end; align-items: center; }
.st-col i { display: block; width: 100%; max-width: 26px; border-radius: 4px 4px 0 0; background: var(--st-bar); }
.st-col span { margin-bottom: 2px; font-size: .75rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.st-x { display: flex; gap: 2px; font-size: .6875rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.st-x span { flex: 1; min-width: 0; text-align: center; }
.st details > summary { display: flex; align-items: center; gap: 10px; min-height: 44px; border-radius: 10px; cursor: pointer; font-weight: 700; list-style: none; }
.st details > summary::-webkit-details-marker { display: none; }
.st details > summary .k-i[data-i="chev"] { transition: transform .2s; }
.st details[open] > summary .k-i[data-i="chev"] { transform: rotate(90deg); }
.st details > summary .st-count { margin-left: auto; }
.st-group { border-top: 1px solid var(--line); }
.st-marks { display: grid; margin: 0 0 8px !important; }
.st-marks li { display: grid; gap: 4px; padding: 10px 0 10px 4px; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.st-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: .875rem; color: var(--ink-2); }
.st details { min-width: 0; }
.st-tbl { overflow-x: auto; }
:root { --st-bar: var(--kobolt); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --st-bar: var(--kobolt-text); } }
:root[data-theme="dark"] { --st-bar: var(--kobolt-text); }
@media (max-width: 520px) { .st-bars li { grid-template-columns: minmax(0, 1fr) 3ch; } .st-bars .st-track { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .st details > summary .k-i { transition: none !important; } }
`;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);

  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
    n.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== ""));
    return n;
  };
  const icon = name => el("i", { class: "k-i", "data-i": name, "aria-hidden": "true" });
  const words = s => String(s || "").split(/\s+/).filter(Boolean).length;
  /** the same words again: capitals, spaces and punctuation at the ends do not count */
  const keyOf = s => String(s).normalize("NFC").toLocaleLowerCase("da").replace(/\s+/g, " ").replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "");

  /** every text the teacher has marked and sent back, oldest first, with its marks of a type */
  function collect(lessons) {
    const texts = [];
    for (const l of lessons || []) for (const t of l.tasks || []) {
      const m = l.marks && l.marks[t.id], x = l.work && l.work.texts && l.work.texts[t.id], v1 = x && x.v1;
      if (t.removed || !m || !m.sentBackAt || !v1 || !v1.sentAt) continue;
      const closed = !!(m.v2 && m.v2.closedAt), second = !!(x.v2 && x.v2.sentAt), at = new Date(v1.sentAt);
      const marks = (m.items || []).filter(i => TY[i.type] && !i.good).map(i => {
        const d = closed && m.v2.decisions ? m.v2.decisions[i.id] : "";
        return { type: i.type, quote: String(i.quote), answer: i.mode === "answer" ? String(i.answer || "") : "",
          state: d === "fixed" || d === "notyet" ? d : second ? "waiting" : "none" };
      });
      const c = l.checks && l.checks[t.id];
      texts.push({ key: l.id + "/" + t.id, at: v1.sentAt, date: Number.isNaN(at.getTime()) ? "" : `${at.getDate()}/${at.getMonth() + 1}`,
        title: String(l.topic || ""), words: words(v1.text) || 1, caught: c && Number.isInteger(c.changed) ? c.changed : null, marks });
    }
    return texts.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }

  /** words and phrases marked in more than one text, the most repeated first */
  function recurring(texts) {
    const by = new Map();
    texts.forEach((x, i) => x.marks.forEach(m => {
      const k = keyOf(m.quote);
      if (!k) return;
      const r = by.get(k) || { quote: m.quote.trim(), type: m.type, texts: new Set(), times: 0 };
      r.texts.add(i); r.times++; r.type = m.type; by.set(k, r);
    }));
    return [...by.values()].filter(r => r.texts.size > 1)
      .sort((a, b) => b.texts.size - a.texts.size || b.times - a.times || a.quote.localeCompare(b.quote, "da"));
  }

  /** the numbers of the view; the tests read them */
  function numbers(lessons) {
    const texts = collect(lessons), all = texts.flatMap(x => x.marks);
    const count = type => all.filter(m => m.type === type).length;
    const order = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(count).sort((a, b) => count(b) - count(a) || a - b);
    const nOf = (x, type) => x.marks.filter(m => !type || m.type === type).length, per = (x, type) => 100 * nOf(x, type) / x.words;
    let direction = null;
    if (texts.length >= TREND_FROM) {
      const k = Math.floor(texts.length / 2), mean = list => list.reduce((s, x) => s + per(x), 0) / k;
      const first = mean(texts.slice(0, k)), last = mean(texts.slice(-k));
      direction = { k, first, last, way: last < first * .9 ? "fewer" : last > first * 1.1 ? "more" : "same" };
    }
    // the type to look for: the most marked in the two latest texts, then in all
    const lately = type => texts.slice(-2).reduce((s, x) => s + nOf(x, type), 0);
    const watch = order.slice().sort((a, b) => lately(b) - lately(a) || count(b) - count(a))[0] || null;
    return { texts, order, count, nOf, per, direction, watch, lately, recent: Math.min(2, texts.length), recurring: recurring(texts), total: all.length };
  }

  function view(lessons, { en = false, practise = null } = {}) {
    const s = numbers(lessons), texts = s.texts;
    const t = (da, eng) => (en ? eng : da);
    const bi = (da, eng, tag = "span", attrs = null) => (en ? el(tag, attrs, eng)
      : el(tag, { ...attrs, class: "bi" + (attrs && attrs.class ? " " + attrs.class : "") }, el("span", { class: "da", lang: "da" }, da), el("span", { class: "en", lang: "en" }, eng)));
    const dec = x => x.toFixed(1).replace(".", en ? "." : ",");
    const num = n => el("span", { class: "st-n", "aria-hidden": "true" }, String(n));
    const name = n => (en ? el("span", null, TY[n][1], " ", el("span", { class: "k-en", lang: "da" }, TY[n][0])) : el("span", { lang: "da" }, TY[n][0]));
    const type = n => el("span", { class: "st-ty" }, num(n), el("span", { class: "sr-only" }, `type ${n} `), name(n));
    const root = el("div", { class: "st" });
    if (!texts.length || !s.total) {
      root.append(el("div", { class: "k-empty", "data-stats": "none" }, el("ol", { class: "k-klip lg", "aria-hidden": "true" }, Array.from({ length: 5 }, () => el("li"))),
        texts.length ? bi("Ingen fejl markeret", "No mistakes marked", "h3") : bi("Ingen markeringer endnu", "No marks yet", "h3"),
        texts.length ? bi("Der er ingen fejl med en type i dine rettede tekster.", "No mistake with a type is marked in the texts sent back.", "p")
          : bi("Når din lærer har rettet en tekst, kan du se dine fejl her.", "When a text has been marked, the mistakes show here.", "p")));
      return root;
    }
    const d = s.direction, head = el("div", { class: "st-sec" });
    if (!d) head.append(bi("Det er for tidligt at se en retning.", "Too early to see a direction.", "p", { class: "st-verdict" }),
      bi(`Du kan se en retning efter ${TREND_FROM} tekster.`, `A direction shows after ${TREND_FROM} texts.`, "p", { class: "st-small" }));
    else {
      const line = { fewer: ["Færre fejl i dine seneste tekster", en ? "Fewer mistakes in the latest texts" : "Fewer mistakes in your latest texts"],
        more: ["Flere fejl i dine seneste tekster", en ? "More mistakes in the latest texts" : "More mistakes in your latest texts"],
        same: ["Omtrent lige mange fejl", "About as many mistakes"] }[d.way];
      const span = d.k === 1 ? ["den første og den seneste tekst", "the first and the latest text"] : [`de første ${d.k} og de seneste ${d.k} tekster`, `the first ${d.k} and the latest ${d.k} texts`];
      head.append(bi(line[0], line[1], "p", { class: "st-verdict" }),
        bi(`${dec(d.first)} → ${dec(d.last)} pr. 100 ord (${span[0]})`, `${dec(d.first)} → ${dec(d.last)} per 100 words (${span[1]})`, "p", { class: "st-small" }));
    }
    head.append(el("p", { class: "st-watch" }, bi("Hold øje med:", "Watch for:"), type(s.watch),
      el("span", { class: "st-small" }, !s.lately(s.watch) ? t("(flest i alle tekster)", "(most in all texts)") : s.recent > 1 ? t(`(flest i de seneste ${s.recent} tekster)`, `(most in the latest ${s.recent} texts)`) : t("(flest i din tekst)", "(most in the text)"))));

    const max = Math.max(...s.order.map(s.count)), unseen = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => !s.count(n));
    const came = el("section", { class: "st-sec", "data-stats": "recurring" }, bi("Ord, der kommer igen", "Words that come back", "h3"),
      s.recurring.length ? el("ol", { class: "st-rec" }, s.recurring.map(r => el("li", null,
        el("b", { class: "st-q", lang: "da", translate: "no" }, r.quote), el("span", { class: "st-count" }, t(`${r.texts.size} tekster`, `${r.texts.size} texts`)),
        el("span", { class: "st-sub" }, type(r.type), el("span", null, [...r.texts].map(i => texts[i].date).join(" · ")),
          practise && practise(r.quote) ? el("a", { class: "btn sm st-go", href: practise(r.quote) }, bi("Øv denne", "Practise this one")) : null))))
        : bi("Her kommer ord og udtryk, der har været forkerte i mindst to tekster.", "Words that were wrong in at least two texts show here.", "p", { class: "st-small" }));
    const bars = el("section", { class: "st-sec", "data-stats": "types" }, bi("Typer i alle tekster", "Types in all texts", "h3"),
      el("ul", { class: "st-bars" }, s.order.map(n => {
        const i = el("i"); i.style.width = `${100 * s.count(n) / max}%`;
        return el("li", { "data-type": n }, type(n), el("span", { class: "st-track", "aria-hidden": "true" }, i), el("b", null, String(s.count(n))));
      })),
      unseen.length ? el("p", { class: "st-small" }, t("Ingen markeringer: ", "No marks: "), unseen.map(n => `${n} ${TY[n][en ? 1 : 0]}`).join(", ")) : null);
    root.append(head, el("div", { class: "st-two" }, came, bars));

    if (texts.length > 1) {
      const drawn = texts.slice(-COLS);
      const cols = (vals, top, label, ns) => [el("div", { class: "st-cols", role: "img", "aria-label": label }, vals.map(v => {
        const i = el("i"); i.style.height = `${top ? Math.round(52 * v / top) : 0}px`;
        return el("div", { class: "st-col" }, el("span", null, v ? dec(v) : "0"), i);
      })), el("div", { class: "st-x", "aria-hidden": "true" }, drawn.map(x => el("span", null, x.date))),
        el("div", { class: "st-x", "aria-hidden": "true" }, ns.map(n => el("span", null, String(n))))];
      const label = (head_, vals) => `${head_}: ${drawn.map((x, i) => `${x.date} ${dec(vals[i])}`).join(", ")}`;
      const tot = texts.map(x => s.per(x)), top = Math.max(...s.order.flatMap(n => drawn.map(x => s.per(x, n))));
      const table = el("table", { class: "k-tbl" },
        el("thead", null, el("tr", null, el("th", null, "Type"), texts.map(x => el("th", { class: "n" }, x.date)))),
        el("tbody", null, s.order.map(n => el("tr", null, el("td", null, type(n)), texts.map(x => el("td", { class: "n" }, `${s.nOf(x, n)} (${dec(s.per(x, n))})`)))),
          el("tr", null, el("td", null, t("I alt", "All")), texts.map((x, i) => el("td", { class: "n" }, `${s.nOf(x)} (${dec(tot[i])})`))),
          el("tr", null, el("td", null, t("Ord i teksten", "Words in the text")), texts.map(x => el("td", { class: "n" }, String(x.words))))));
      root.append(el("section", { class: "st-sec", "data-stats": "trend" }, bi("Tekst for tekst, pr. 100 ord", "Text by text, per 100 words", "h3"),
        bi("Over søjlen: pr. 100 ord. Under datoen: antal fejl.", "Above the bar: per 100 words. Under the date: number of marks.", "p", { class: "st-small" }),
        texts.length > COLS ? bi(`Søjlerne viser de seneste ${COLS} tekster. Alle står i tabellen.`, `The bars show the latest ${COLS} texts. The table has them all.`, "p", { class: "st-small" }) : null,
        el("div", { class: "st-total" }, el("h4", null, bi("I alt", "All types"), el("span", { class: "st-small" }, t("egen skala", "own scale"))),
          cols(tot.slice(-COLS), Math.max(...tot.slice(-COLS)), label(t("I alt", "All types"), tot.slice(-COLS)), drawn.map(x => s.nOf(x)))),
        el("div", { class: "st-multi" }, s.order.map(n => {
          const vals = drawn.map(x => s.per(x, n));
          return el("div", null, el("h4", null, num(n), name(n)), cols(vals, top, label(TY[n][en ? 1 : 0], vals), drawn.map(x => s.nOf(x, n))));
        })),
        el("details", null, el("summary", null, icon("chev"), bi("Vis tallene som tabel", "Show the numbers as a table")), el("div", { class: "st-tbl" }, table))));
    }
    const caught = texts.filter(x => x.caught !== null);
    if (caught.length) root.append(el("section", { class: "st-sec", "data-stats": "caught" },
      bi("Fundet i Tjek selv, før du sendte", en ? "Caught in the self-check before sending" : "Caught in the self-check before sending", "h3"),
      bi("Steder, som tjekket fandt, og som du ændrede, før du sendte. Det er et skøn: tjekket kan tage fejl.",
        "Places the check counted that were changed before sending. An estimate: the check can be wrong.", "p", { class: "st-small" }),
      el("p", null, caught.map((x, i) => [i ? " · " : "", `${x.date}: `, el("b", null, String(x.caught))]))));

    const state = m => (m.state === "fixed" ? el("span", { class: "k-tag right" }, icon("check"), t("Rettet", "Fixed"))
      : m.state === "notyet" ? el("span", { class: "k-tag wrong" }, icon("x"), t("Ikke rettet endnu", "Not yet"))
      : el("span", { class: "k-tag line" }, icon("clock"), m.state === "waiting" ? t("Ikke vurderet endnu", "Not checked yet") : t("Ingen version 2 endnu", "No version 2 yet")));
    root.append(el("section", { class: "st-sec", "data-stats": "all" }, bi("Alle fejl, efter type", "All mistakes, by type", "h3"),
      el("div", null, s.order.map((n, i) => el("details", { class: "st-group", "data-type": n, open: i === 0 },
        el("summary", null, icon("chev"), type(n), el("span", { class: "st-count" }, String(s.count(n)))),
        el("ul", { class: "st-marks" }, texts.slice().reverse().flatMap(x => x.marks.filter(m => m.type === n).map(m => el("li", null,
          el("b", { lang: "da", translate: "no" }, m.quote),
          m.answer ? el("span", null, t("Din lærer skriver: ", "Your answer: "), el("b", { lang: "da", translate: "no" }, m.answer)) : null,
          el("span", { class: "st-meta" }, el("span", null, x.title ? [el("span", { lang: "da", translate: "no" }, x.title), " · "] : null, x.date), state(m)))))))))));
    return root;
  }

  /** for the teacher's brief: the top words that came back */
  const repeated = (lessons, max = 3) => recurring(collect(lessons)).slice(0, max).map(r => ({ quote: r.quote, type: r.type, texts: r.texts.size, typeName: TY[r.type][1] }));

  window.PD3Stats = { view, repeated, numbers, typeName: n => TY[n], keyOf };
})();
