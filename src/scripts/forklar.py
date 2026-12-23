"""Forklar mere: load, validate and merge the explanation content of the Ord & Fraser page.

The content files (src/lexicon/forklar/*.json, our own words, public) hold, per item id of window.ORD, senses, examples, tips,
the word class and the English of the item's main sentence. This module
  - loads and merges them (load_content),
  - checks them (validate): examples are real exam or model-answer sentences or short AI sentences, and nothing is copied from
    Den Danske Ordbog (DDO),
  - builds the more file window.ORD_MORE (more_data) and applies the small changes to ORD itself (apply_main).
DDO's wording is never copied: the DDO pages cached by ddo.py (PD3_EXAMS/work/ddo_cache) are read only to compare. The build
stops on a copy (ddo_copy). Texts that come from data/words.json or phrases.json (not written in this ticket) are only
reported, and an item with such a text needs its own senses in the content file.

  python3 src/scripts/forklar.py check src/lexicon/forklar/oral.json     # AC-12/13 on one content file; exit 1 on any problem
"""
import glob, html, json, os, re, sys, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import REPO, EXAMS, WORK  # noqa: E402

FORKLAR_DIR = os.path.join(REPO, "src", "lexicon", "forklar")
TOKEN = re.compile(r"\w+", re.UNICODE)
POS_LABELS = ("substantiv", "verbum", "adjektiv", "adverbium", "præposition", "konjunktion", "pronomen", "udråbsord", "talord",
              "fast udtryk", "præpositionsforbindelse")
SENSE_DA_MAX, SENSE_EN_MAX, MAX_SENSES = 25, 20, 4
AI_MIN, AI_MAX = 3, 14
EXAM_MIN, EXAM_MAX = 6, 22
MAX_EX, MIN_EX, MAX_TIPS, MAX_FORMS = 3, 2, 2, 4
EQ_MIN, DEF_MIN, RUN = 4, 5, 6                       # the AC-13 thresholds
TOPICS_NOW = 13                                      # phase 1: the first 13 topics of ORD.topics
SRC_KEYS = {"ddo", "pos", "forms", "senses", "examples", "tips", "ex_en", "cons"}
DDO_URL = "https://ordnet.dk/ddo/ordbog?query="
SIM_FAIL, SIM_NOTE, SIM_MIN_TOKENS = 0.70, 0.60, 3     # similarity to a DDO definition of the same word: fail / report


def norm(s):                                         # the same as build_ord.norm
    return " ".join(re.sub(r"[^\w ]|_", "", s.lower()).split())


def sense_example(da):
    """The example of a sense written as "definition: example" (None when the sense has no ': ' part)."""
    return da.split(": ", 1)[1] if isinstance(da, str) and ": " in da else None


def repeated_sense_examples(senses, examples, main):
    """Problems (strings) in the example parts of one item's senses: two senses with the same example, a sense example that is
    also in the examples list, or that is the main sentence (class check, fix round 3)."""
    out, seen = [], {norm(main): "the main sentence"}
    for x in examples:
        seen.setdefault(norm(x), "an example in the list")
    for i, sn in enumerate(senses):
        ex = sense_example(sn.get("da"))
        if not ex or len(toks(ex)) < 3:
            continue
        k = norm(ex)
        if k in seen:
            out.append(f"sense {i + 1} example {ex!r} is also {seen[k]}")
        seen.setdefault(k, f"the example of sense {i + 1}")
    return out


def en_mismatches(pairs):
    """Problems (strings) in (id, da, en) example pairs: one Danish sentence with two English lines, or one English line under two
    Danish sentences (P-17: English that belongs to another sentence)."""
    da_en, en_da, errs = {}, {}, []
    for iid, da, en in pairs:
        if not en:
            continue
        a = da_en.setdefault(norm(da), (iid, en))
        if norm(a[1]) != norm(en):
            errs.append(f"{iid}: the Danish sentence has another English line on {a[0]}: {da!r}")
        b = en_da.setdefault(norm(en), (iid, da))
        if norm(b[1]) != norm(da):
            errs.append(f"{iid}: the English line is also used for another Danish sentence on {b[0]}: {en!r}")
    return errs


def toks(s):
    return norm(s).split()


def collapse(s):
    return " ".join(s.split())


def _read(path, what, kind=None):
    if not os.path.isfile(path):
        raise SystemExit(f"{what} file missing: {path} (set PD3_EXAMS or pass the flag)")
    try:
        d = json.load(open(path, encoding="utf-8"))
        if kind is not None and not isinstance(d, kind):
            raise TypeError(f"not a {kind.__name__}")
    except (ValueError, TypeError) as e:
        raise SystemExit(f"{what} file not readable ({type(e).__name__}: {e}): {path}")
    return d


# ── the DDO corpus ───────────────────────────────────────────────────────────────────────
def _t(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def page_texts(page):
    """(definitions, other texts) of one cached DDO page: every definition, every example and every citation of every article."""
    defs, other = [], []
    for rx in (r'class="modern-definition"[^>]*>(.*?)</div>', r'class="modern-definition"[^>]*>(.*?)</span>'):
        for m in re.findall(rx, page, re.S):
            t = _t(m)
            if t and t not in defs:
                defs.append(t)
    for m in re.findall(r'<h3 class="modern-label">Eksempler</h3>(.*?)</ul>', page, re.S):
        other += [_t(x) for x in re.findall(r"<li>(.*?)</li>", m, re.S)]
    other += [_t(x) for x in re.findall(r'class="(?:modern-citat|inline-citat)"[^>]*>(.*?)</span>', page, re.S)]
    return defs, [t for t in other if t]


class Index:
    """All texts of one language as sets, so every check is a lookup: whole texts (4+ tokens), whole definitions (5+ tokens, by
    length) and every run of 6 tokens."""

    def __init__(self, texts, defs):
        self.texts, self.runs, self.defs, self.lens = {}, {}, {}, set()
        for t in list(defs) + list(texts):
            tk = toks(t)
            if len(tk) >= EQ_MIN:
                self.texts.setdefault(" ".join(tk), t)
            for i in range(len(tk) - RUN + 1):
                self.runs.setdefault(" ".join(tk[i:i + RUN]), t)
        for t in defs:
            tk = toks(t)
            if len(tk) >= DEF_MIN:
                self.defs.setdefault(" ".join(tk), t)
                self.lens.add(len(tk))

    def copy_of(self, text):
        tk = toks(text)
        if len(tk) >= EQ_MIN and " ".join(tk) in self.texts:
            return self.texts[" ".join(tk)]
        for n in self.lens:
            for i in range(len(tk) - n + 1):
                k = " ".join(tk[i:i + n])
                if k in self.defs:
                    return self.defs[k]
        for i in range(len(tk) - RUN + 1):
            k = " ".join(tk[i:i + RUN])
            if k in self.runs:
                return self.runs[k]
        return None


class Corpus:
    """The DDO corpus: da (definitions, examples, citations of every cached page) and en (every value of translations.json).
    Iterating gives (da_texts, en_texts)."""

    def __init__(self, da_defs, da_other, en_texts):
        self.da_texts = list(da_defs) + list(da_other)
        self.en_texts = list(en_texts)
        self.da = Index(da_other, da_defs)
        self.en = Index([], en_texts)
        self.cache = None

    def __iter__(self):
        return iter((self.da_texts, self.en_texts))


def cache_dir_default():
    return os.path.join(WORK, "ddo_cache")


def cache_file(query, cache=None):
    return os.path.join(cache or cache_dir_default(), re.sub(r"[^\wæøå]+", "_", query.lower()) + ".html")


def ddo_corpus(cache_dir=None, translations_path=None):
    cache_dir = cache_dir or cache_dir_default()
    translations_path = translations_path or os.path.join(EXAMS, "pd3-data", "translations.json")
    if not os.path.isdir(cache_dir):
        raise SystemExit("DDO cache missing: set PD3_EXAMS")
    defs, other = [], []
    for f in sorted(glob.glob(os.path.join(cache_dir, "*.html"))):
        d, o = page_texts(open(f, encoding="utf-8").read())
        defs += d
        other += o
    tr = _read(translations_path, "DDO translations", dict)
    c = Corpus(defs, other, [v for v in tr.values() if isinstance(v, str) and v.strip()])
    c.cache = cache_dir
    return c


def _sim1(a, b):
    import difflib
    ta, tb = toks(a), toks(b)
    if len(ta) < SIM_MIN_TOKENS or len(tb) < SIM_MIN_TOKENS:
        return 0.0
    return difflib.SequenceMatcher(None, ta, tb).ratio()


def _parts(x):
    return [x] + [y for y in re.split(r";|:| – ", x) if y.strip()] if re.search(r";|:| – ", x) else [x]


def sim(a, b):
    """Similarity of two Danish texts: the best difflib ratio over tokens of the whole texts and of their parts split on ;  :  and
    " – " (so the definition of "definition: example" is compared on its own; 0 for parts of fewer than 3 tokens)."""
    return max(_sim1(x, y) for x in _parts(a) for y in _parts(b))


_PAGE_DEFS = {}


def page_defs(query, cache=None):
    """The DDO definitions on the cached page of one query ([] when it is not cached)."""
    f = cache_file(query, cache)
    if f not in _PAGE_DEFS:
        _PAGE_DEFS[f] = page_texts(open(f, encoding="utf-8").read())[0] if os.path.isfile(f) else []
    return _PAGE_DEFS[f]


def item_queries(item, words_json, content_ddo=None):
    """The DDO queries of an item: the content file's, the words.json entry's, and the lemma."""
    qs = []
    we = words_entry(item, words_json)
    for q in (content_ddo, ((we or {}).get("ddo") or {}).get("query"), (we or {}).get("lemma")):
        if isinstance(q, str) and q.strip() and q not in qs:
            qs.append(q)
    return qs


def nearest_def(text, item, words_json, cache=None, content_ddo=None):
    """(similarity, DDO definition) of the closest definition on the item's own cached DDO pages."""
    best = (0.0, None)
    for q in item_queries(item, words_json, content_ddo):
        for d in page_defs(q, cache):
            v = sim(text, d)
            if v > best[0]:
                best = (v, d)
    return best


def ddo_copy(text, corpus, lang="da"):
    """None, or the DDO text that `text` copies (the AC-13 rule). lang "en" checks against the English of translations.json."""
    hit = (corpus.en if lang == "en" else corpus.da).copy_of(text)
    return hit


# ── content files ────────────────────────────────────────────────────────────────────────
def load_file(path):
    d = _read(path, "content", dict)
    if d.get("v") != 1 or not isinstance(d.get("items"), dict):
        raise SystemExit(f"content file not readable (need v 1 and items): {path}")
    return d["items"]


def load_content(dir=None):
    """{id: entry} merged from every *.json in the folder. A duplicate id across files stops the build."""
    dir = dir or FORKLAR_DIR
    out, where = {}, {}
    for f in sorted(glob.glob(os.path.join(dir, "*.json"))):
        for k, v in load_file(f).items():
            if k in out:
                raise SystemExit(f"duplicate content id {k} in {os.path.basename(where[k])} and {os.path.basename(f)}")
            out[k] = v
            where[k] = f
    return out


# ── sources and item helpers ─────────────────────────────────────────────────────────────
def load_sources(exam_path=None, translations_path=None, answers_path=None, answer_en_path=None, cache_dir=None):
    exam_path = exam_path or os.path.join(EXAMS, "pd3-data", "exam-sentences.json")
    answers_path = answers_path or os.path.join(EXAMS, "pd3-data", "oral-answers.json")
    answer_en_path = answer_en_path or os.path.join(EXAMS, "pd3-data", "oral-translations.json")
    exam = _read(exam_path, "exam sentences", dict).get("sentences") or {}
    return {"cache": cache_dir, "exam": exam, "answers": _read(answers_path, "oral answers", dict),
            "answer_en": (_read(answer_en_path, "oral translations", dict).get("questions") or {}),
            "corpus": ddo_corpus(cache_dir, translations_path)}


def items_by_id(data):
    out = {}
    for k in ("words", "phrases", "oral", "reading"):
        for it in data[k]:
            out[it["id"]] = it
    return out


def phase1_ids(data):
    keys = [t["key"] for t in data["topics"][:TOPICS_NOW]]
    ids = [it["id"] for it in data["words"]] + [it["id"] for it in data["phrases"]]
    ids += [it["id"] for it in data["oral"] if it.get("topic") in keys]
    ids += [it["id"] for it in data["reading"] if it.get("pri", 9) <= 2]
    return ids


def strip_article(s):
    s = s.strip()
    for p in ("at ", "en ", "et ", "har ", "er "):
        if s.lower().startswith(p):
            return s[len(p):].strip()
    return s


def class_ok(word, entry):
    """False when the item's own word says its class by an article ("at ..." a verb, "en/et ..." a noun) and the words.json entry of
    the same lemma is another class (the noun "styrke" is not the verb "at styrke"; T-13 class rule)."""
    first = (word or "").strip().split(" ", 1)[0].lower()
    cls = str((entry or {}).get("word_class") or "")
    if not cls or first not in ("at", "en", "et"):
        return True
    return ("verbum" in cls) if first == "at" else ("substantiv" in cls)


def words_entry(item, words_json):
    """The entry of data/words.json that is the item's lemma, or None (the same link as build_ord.reading_items)."""
    if item["src"] == "p":
        return None
    da = item["da"]
    lemma = collapse(re.sub(r"\([^)]*\)", " ", strip_article(da))) if item["src"] == "r" else strip_article(da)
    e = next((e for e in words_json if str(e.get("lemma", "")).lower() == lemma.lower()), None)
    return e if class_ok(da, e) else None


def source_sense_texts(item, words_json, phrases):
    """(label, kind, lang, text) of the texts the page may show that come from words.json or phrases.json: senses and tips."""
    out = []
    e = words_entry(item, words_json)
    if e:
        for s in sorted(e.get("senses") or [], key=lambda s: s.get("n", 0)):
            if s.get("verified") is True:
                for k, lg in (("da_definition", "da"), ("en_definition", "en")):
                    if s.get(k):
                        out.append(("words.json", "sense", lg, s[k]))
        wo = e.get("word_order") or {}
        for k, lg in (("note_da", "da"), ("note_en", "en")):
            if wo.get(k):
                out.append(("words.json", "tip", lg, wo[k]))
    if item["src"] in ("f", "p") and phrases:
        pk = item["id"][2:] if item["src"] == "p" else item["id"]
        node = (phrases.get("phrases") if item["src"] == "p" else phrases.get("words")) or {}
        for t in (node.get(pk) or {}).get("tips") or []:
            for k in ("da", "en"):
                if t.get(k):
                    out.append(("phrases.json", "tip", k, t[k].replace("*", "")))
    return out


def flagged_sources(item, words_json, phrases, corpus, content_ddo=None):
    """[(label, text, ddo_text)] of the words.json / phrases.json texts of the item that match DDO: an equal text, a long shared
    run, or (Danish senses) a similarity of SIM_FAIL or more to a definition on the item's own DDO page."""
    out = []
    for label, kind, lg, text in source_sense_texts(item, words_json, phrases):
        hit = ddo_copy(text, corpus, lg)
        if not hit and kind == "sense" and lg == "da":
            v, d = nearest_def(text, item, words_json, getattr(corpus, "cache", None), content_ddo)
            if v >= SIM_FAIL:
                hit = d
        if hit:
            out.append((label, text, hit))
    return out


def resolve_examples(entry, sources):
    """The content examples with `en` filled from oral-translations.json for model answers. [] when there are none."""
    out = []
    for ex in entry.get("examples") or []:
        ex = dict(ex)
        if ex.get("src") == "answer" and not ex.get("en"):
            ex["en"] = answer_english(ex.get("ref", ""), ex.get("da", ""), sources)
        out.append(ex)
    return out


def answer_english(qid, text, sources):
    answers = ((sources["answers"].get(qid) or {}).get("answer")) or []
    en = ((sources["answer_en"].get(qid) or {}).get("answer")) or []
    for i, a in enumerate(answers):
        if a.get("text") == text and i < len(en):
            return en[i] or ""
    return ""


def exam_pool(words_json, sources):
    """{collapsed sentence: set of refs} of every exam sentence we hold (words.json exam_sentences and exam-sentences.json)."""
    pool = {}
    for e in words_json:
        for s in e.get("exam_sentences") or []:
            if s.get("text"):
                pool.setdefault(collapse(s["text"]), set()).add(f"{s.get('exam', '')} {s.get('part', '')}".strip())
    for lst in sources["exam"].values():
        for s in lst:
            if s.get("s"):
                pool.setdefault(collapse(s["s"]), set()).add(s.get("src", ""))
    return pool


# ── validate ─────────────────────────────────────────────────────────────────────────────
def validate(items, content, sources, words_json=None, phrases=None, must_own=None, wordinfo=None):
    """Run the AC-12 and AC-13 checks. Returns the notes (strings); exits 1 with every problem found.
    items: {id: ORD item}; content: {id: entry}; sources: load_sources(); words_json / phrases: for the source notes.
    must_own: ids that must carry own senses when a source text of theirs matches DDO (None: every item)."""
    words_json = words_json if words_json is not None else []
    corpus = sources["corpus"]
    pool = exam_pool(words_json, sources)
    errs, notes = [], []

    for iid, e in sorted(content.items()):
        it = items.get(iid)
        if it is None:
            errs.append(f"{iid}: unknown item id (not in ORD)")
            continue
        if not isinstance(e, dict):
            errs.append(f"{iid}: entry is not an object")
            continue
        for k in e:
            if k not in SRC_KEYS:
                errs.append(f"{iid}: unknown key {k}")
        if "ddo" in e and e["ddo"] is not None:
            if not isinstance(e["ddo"], str) or not e["ddo"].strip():
                errs.append(f"{iid}: ddo must be a query or null")
            elif not os.path.isfile(cache_file(e["ddo"], sources.get("cache"))):
                errs.append(f"no cached DDO page for {iid}: run forklar_draft.py ({e['ddo']})")
        if "pos" in e and e["pos"] not in POS_LABELS:
            errs.append(f"{iid}: pos {e['pos']!r} is not one of {', '.join(POS_LABELS)}")
        if "forms" in e and not (isinstance(e["forms"], list) and 0 < len(e["forms"]) <= MAX_FORMS
                                 and all(isinstance(x, str) and x for x in e["forms"])):
            errs.append(f"{iid}: forms must be 1-{MAX_FORMS} strings")
        if "ex_en" in e and not (isinstance(e["ex_en"], str) and e["ex_en"].strip()):
            errs.append(f"{iid}: ex_en is empty")

        def ddo_check(text, lang, what):
            hit = ddo_copy(text, corpus, lang)
            if hit:
                errs.append(f"{iid}: {what} copies DDO ({lang}): {text!r} ~ {hit!r}")

        senses = e.get("senses")
        if senses is not None:
            if not (isinstance(senses, list) and 1 <= len(senses) <= MAX_SENSES):
                errs.append(f"{iid}: senses must be 1-{MAX_SENSES}")
                senses = []
            for s in senses:
                if not (isinstance(s, dict) and isinstance(s.get("da"), str) and isinstance(s.get("en"), str)
                        and s["da"].strip() and s["en"].strip()):
                    errs.append(f"{iid}: a sense needs da and en")
                    continue
                if len(toks(s["da"])) > SENSE_DA_MAX or len(toks(s["en"])) > SENSE_EN_MAX:
                    errs.append(f"{iid}: sense too long (da <= {SENSE_DA_MAX}, en <= {SENSE_EN_MAX} tokens): {s['da']!r}")
                ddo_check(s["da"], "da", "sense")
                ddo_check(s["en"], "en", "sense")
                v, d = nearest_def(s["da"], it, words_json, sources.get("cache"), e.get("ddo"))
                if v >= SIM_FAIL:
                    errs.append(f"{iid}: sense is {v:.2f} similar to a DDO definition of the same word: {s['da']!r} ~ {d!r}")
                elif v >= SIM_NOTE:
                    notes.append(f"DDO similar ({v:.2f}): {iid} {s['da']!r} ~ {d!r}")

        ex = e.get("examples")
        if ex is not None:
            if not (isinstance(ex, list) and MIN_EX <= len(ex) <= MAX_EX):
                errs.append(f"{iid}: examples must be {MIN_EX}-{MAX_EX}")
                ex = []
            seen = {norm(it["ex"]["da"]), norm(it["da"])}
            for x in resolve_examples(e, sources) if ex else []:
                da, en, src, ref = x.get("da", ""), x.get("en", ""), x.get("src"), x.get("ref", "")
                if not isinstance(da, str) or not da.strip():
                    errs.append(f"{iid}: an example has no da")
                    continue
                if norm(da) in seen:
                    errs.append(f"{iid}: example repeats the card or another example: {da!r}")
                seen.add(norm(da))
                if not (isinstance(en, str) and en.strip()):
                    errs.append(f"{iid}: example has no English: {da!r}")
                if src == "exam":
                    if collapse(da) not in pool:
                        errs.append(f"{iid}: exam example not found word for word in the exam sentences: {da!r}")
                    elif not ref:
                        errs.append(f"{iid}: exam example has no ref: {da!r}")
                    n = len(toks(da))
                    if not EXAM_MIN <= n <= EXAM_MAX:
                        notes.append(f"{iid}: exam example has {n} tokens (6-22 preferred): {da!r}")
                elif src == "answer":
                    answers = ((sources["answers"].get(ref) or {}).get("answer")) or []
                    if not any(a.get("text") == da for a in answers):
                        errs.append(f"{iid}: answer example is not a model answer sentence of {ref!r}: {da!r}")
                elif src == "ai":
                    n = len(toks(da))
                    if not AI_MIN <= n <= AI_MAX:
                        errs.append(f"{iid}: ai example must have {AI_MIN}-{AI_MAX} tokens, has {n}: {da!r}")
                    ddo_check(da, "da", "ai example")
                    ddo_check(en, "en", "ai example English")
                else:
                    errs.append(f"{iid}: example src must be exam, answer or ai: {src!r}")

        if isinstance(senses, list) and senses:
            for msg in repeated_sense_examples([x for x in senses if isinstance(x, dict)],
                                               [x.get("da", "") for x in resolve_examples(e, sources)] if isinstance(ex, list) else [],
                                               it["ex"]["da"]):
                errs.append(f"{iid}: {msg}")

        tips = e.get("tips")
        if tips is not None:
            if not (isinstance(tips, list) and len(tips) <= MAX_TIPS):
                errs.append(f"{iid}: at most {MAX_TIPS} tips")
                tips = []
            for t in tips:
                if not (isinstance(t, dict) and t.get("da") and t.get("en")):
                    errs.append(f"{iid}: a tip needs da and en")
                    continue
                ddo_check(t["da"], "da", "tip")
                ddo_check(t["en"], "en", "tip")
        if e.get("ex_en"):
            ddo_check(e["ex_en"], "en", "ex_en")

    # notes: DDO text that is already on the site (not written in this ticket), and the items that need own senses
    for iid, it in items.items():
        hit = ddo_copy(it["ex"]["da"], corpus, "da")
        if hit:
            notes.append(f"DDO match (main card, not ours to change): {iid} {it['ex']['da']!r}")
        for label, text, _ in flagged_sources(it, words_json, phrases, corpus, (content.get(iid) or {}).get("ddo")):
            notes.append(f"DDO match ({label}): {iid} {text}")
            e = content.get(iid) or {}
            if (must_own is None or iid in must_own) and not e.get("senses"):
                errs.append(f"{iid}: DDO-matching source sense, add own senses in the content file")
    for iid, it in items.items():       # words.json Danish senses 0.60 to below SIM_FAIL against a DDO definition of the same word
        if (content.get(iid) or {}).get("senses"):
            continue
        for label, kind, lg, text in source_sense_texts(it, words_json, phrases):
            if kind == "sense" and lg == "da":
                v, d = nearest_def(text, it, words_json, getattr(corpus, "cache", None), (content.get(iid) or {}).get("ddo"))
                if SIM_NOTE <= v < SIM_FAIL:
                    notes.append(f"DDO similar ({label} {v:.2f}): {iid} {text!r} ~ {d!r}")
    for iid, it in items.items():       # wordinfo.json texts shown in Grammatik that are DDO phrases (reported only)
        info = (wordinfo or {}).get(iid[2:]) if it["src"] == "r" else None
        for b in (info or {}).get("brug") or []:
            if isinstance(b, str) and ddo_copy(b, corpus, "da"):
                notes.append(f"DDO match (wordinfo brug): {iid} {b}")
    errs += en_mismatches([(iid, x.get("da", ""), x.get("en", "")) for iid, e in content.items() if iid in items
                           for x in resolve_examples(e, sources) if isinstance(x, dict)])
    if errs:
        raise SystemExit("forklar: " + str(len(errs)) + " problem(s)\n" + "\n".join("  " + x for x in errs))
    return notes


# ── the data ─────────────────────────────────────────────────────────────────────────────
def apply_main(data, content):
    """ex_en and the word class (P-9) into ORD. Returns (n reading ex.en, n oral ex.en filled by content, n pos)."""
    n_r = n_o = n_p = 0
    for it in data["reading"]:
        e = content.get(it["id"]) or {}
        if e.get("ex_en"):
            it["ex"]["en"] = e["ex_en"]
            n_r += 1
        if not it["forms"] and not it["chunk"] and e.get("pos"):
            it["forms"] = e["pos"]
            n_p += 1
    for it in data["oral"]:
        e = content.get(it["id"]) or {}
        if not it["ex"]["en"] and e.get("ex_en"):
            it["ex"]["en"] = e["ex_en"]
            n_o += 1
    return n_r, n_o, n_p


def fix_form(s):
    """A form string from the source data with its spaces back (P-16). The sources squeeze the dictionary's "or" and "unofficial form"
    into the word: "eksemplet(elleruofficielform:eksempelet)" -> "eksemplet (uofficielt: eksempelet)", "bidrogellerbidragede" ->
    "bidrog / bidragede". "eller" is split only where both halves have 3+ letters and the same first letter (so "teller" and the like stay)."""
    if not isinstance(s, str):
        return s
    m = re.match(r"^(\w+)\(elleruofficielform:(\w+)\)(s?)$", s)
    if m:
        a, b, g = m.groups()
        return f"{a}{g} (uofficielt: {b}{g})"
    if " " not in s and "eller" in s:
        for i in [m.start() for m in re.finditer("eller", s)]:
            a, b = s[:i], s[i + 5:]
            if len(a) >= 3 and len(b) >= 3 and a[0] == b[0]:
                return f"{a} / {b}"
    return s


ELIDED = {"gøre": ("gjorde", "gjort", "gjorte"), "sætte": ("satte", "sat", "satte")}


def write_out(forms):
    """"..gjorde" after "muliggøre" is "muliggjorde": the dictionary's shorthand for the rest of a compound verb (P-19)."""
    first = forms[0] if forms and isinstance(forms[0], str) else ""
    for end, past in ELIDED.items():
        if first.endswith(end):
            return [first[:-len(end)] + x[2:] if isinstance(x, str) and x.startswith("..") and x[2:] in past else x for x in forms]
    return forms


def fix_forms(forms):
    """fix_form on every form of a list; in an "a / b" form the parts that are already forms of their own are dropped (no duplicate
    lines), and the form goes when nothing is left."""
    fixed = [fix_form(x) for x in write_out(list(forms))]
    have = {x for x in fixed if isinstance(x, str) and " / " not in x}
    out = []
    for x in fixed:
        if isinstance(x, str) and " / " in x:
            x = " / ".join(p for p in x.split(" / ") if p not in have)
        if x:
            out.append(x)
    return uniq(out)


def gram_forms(item, e, info, phrases):
    if e.get("forms"):
        return fix_forms(list(e["forms"]))[:MAX_FORMS]
    f = (info or {}).get("forms") or []
    if f and isinstance(f[0], list):
        return fix_forms([x for x in f[0] if isinstance(x, str)])[:MAX_FORMS]
    if item["src"] == "f" and phrases:
        w = (phrases.get("words") or {}).get(item["id"]) or {}
        parts = [p.strip() for p in str(w.get("forms", "")).split("·") if p.strip()]
        return parts[:MAX_FORMS] if len(parts) > 1 else []
    return []


CONS_WORDS = {"hovedsætn": "hovedsætning", "sætn": "sætning", "participium": "participium"}
# DDO's notation words only; any other all-capital word (an acronym such as CV) is kept as it is
CONS_NOTATION = {"NOGEN", "NOGET", "NOGLE", "SÆTNING", "SÆTN", "INFINITIV", "HOVEDSÆTN", "LEDSÆTN", "ADJEKTIV", "ADVERBIAL",
                 "PARTICIPIUM", "PRÆTERITUM", "REPLIK", "MÅDE", "BELØB", "PERIODE", "KAPITAL", "GRAD", "LÆNGDE"}


def lower_cons(c):
    """DDO's capital-letter notation as ours: NOGEN foreslår NOGET -> nogen foreslår noget, HOVEDSÆTN -> hovedsætning, NOGEN s -> nogens."""
    def one(m):
        t = m.group(0)
        stem, tail = (t[:-1], "s") if t.endswith("s") and t[:-1].isupper() else (t, "")
        if stem not in CONS_NOTATION:
            return t
        return CONS_WORDS.get(stem.lower(), stem.lower()) + tail
    c = re.sub(r"\b[A-ZÆØÅ]{2,}s?\b", one, c)
    c = re.sub(r"\b(nogen|noget) s\b", r"\1s", c)
    # plain words for DDO's shorthand (P-4): clause kinds with a hyphen, "at.." as at-sætning, "_" as a space, spaced "/" and "+"
    c = re.sub(r"(?<!for )\b(hv|om|at)\+(sætning|ledsætn)\w*", lambda m: m.group(1) + "-" + ("sætning" if m.group(2) == "sætning" else "ledsætning"), c)
    c = re.sub(r"\bat\.\.", "at-sætning", c)
    c = re.sub(r"/\.\.(?=\s*\S)", " / …", c)           # have/købe/.. rettighederne -> have / købe / … rettighederne
    c = re.sub(r"/\.\.", " osv.", c)
    c = c.replace("_", " ")
    c = re.sub(r"\s*\+\s*", " + ", c)
    c = re.sub(r"\s*/\s*", " / ", c)
    c = re.sub(r"\( ", "(", c)
    c = re.sub(r"\bledsætn\b", "ledsætning", c)
    c = re.sub(r"\( \+ ", "(", c)
    return re.sub(r"\s+", " ", c).strip()


COMMENT_CONS = re.compile(r"^(uden pluralis|især i (singularis|pluralis)|kun i )")


def clean_cons(c):
    """A Forbindelse line without the dictionary's commentary: None for a line that is only a note ("uden pluralis"), a cut-off
    note ("fk.-formen ...", "i tilknytning hertil ...") removed from the end (P-16)."""
    c = re.sub(r"\s+(fk\.-|i tilknytning hertil)\b.*$", "", c)
    c = re.sub(r"\s+(uden pluralis|kun i pluralis|kun i singularis)\b.*$", "", c).strip()
    return None if (not c or COMMENT_CONS.match(c)) else c


def clean_brug(b):
    """A Brug line with ".." as "…", no trailing colon, and None for a line that is only an abbreviation (2 letters or fewer)."""
    b = re.sub(r"\s*\.\.$", " …", b.strip()).rstrip(":").strip()
    return b if len(b) > 2 else None


def uniq(xs):
    return list(dict.fromkeys(xs))


def gram_problems(more):
    """Problems (strings) in the Bøjning, Forbindelse and Brug lines of every built entry: words run together, squeezed spaces,
    dictionary shorthand left over, duplicate lines, cut-off text (P-16 class check)."""
    errs = []
    for iid, e in more.items():
        g = e["gram"]
        for lab in ("forms", "cons", "brug"):
            lines = g.get(lab) or []
            if len(set(lines)) != len(lines):
                errs.append(f"{iid}: duplicate {lab} line")
            for x in lines:
                bad = None
                if re.search(r"\(eller|elleruofficiel|uofficielform", x) or (lab == "forms" and re.search(r"\w{3}eller\w{3}", x)):
                    bad = "words run together"
                elif re.search(r"\.\.|_|\bfk\.|i tilknytning hertil|\bSPROGBRUG\b", x) and not x.endswith("…"):
                    bad = "dictionary shorthand left over"
                elif x != x.strip() or "  " in x or x.endswith(":") or x.count("(") != x.count(")"):
                    bad = "stray space, colon or bracket"
                elif lab != "forms" and re.search(r"[a-zæøå]\s*$", x) and re.search(r"\b(formen|er|og|at|i|af|til|som)$", x) and len(x) > 60:
                    bad = "text cut off"
                if bad:
                    errs.append(f"{iid}: {lab} line has {bad}: {x!r}")
    return errs


def more_data(data, content, words_json, wordinfo, phrases, corpus=None, sources=None):
    """(ORD_MORE without audio, xm ids). The shape is in the spec's shared contract.
    Only the four built lists: the owner's own words (PD3-22) have no checked explanations."""
    import build_ord as B
    sources = sources or {}
    out, xm = {}, []
    for it in items_by_id(data).values():
        iid, src = it["id"], it["src"]
        e = content.get(iid) or {}
        key = iid[2:] if src in ("r",) else iid
        info = (wordinfo.get(key) or {}) if src == "r" else {}
        flagged = {t for _, t, _ in flagged_sources(it, words_json, phrases, corpus, e.get("ddo"))} if corpus else set()
        # senses
        if e.get("senses"):
            senses = [{"da": s["da"], "en": s["en"]} for s in e["senses"]]
        else:
            senses = []
            we = words_entry(it, words_json)
            if we:
                for s in sorted(we.get("senses") or [], key=lambda s: s.get("n", 0)):
                    if (s.get("verified") is True and s.get("da_definition") and s.get("en_definition")
                            and s["da_definition"] not in flagged and s["en_definition"] not in flagged):
                        senses.append({"da": s["da_definition"], "en": s["en_definition"]})
        # examples
        exs = []
        for x in resolve_examples(e, sources) if sources else (e.get("examples") or []):
            forms = " · ".join(gram_forms(it, e, info, phrases))
            hl = B.find_highlight(x["da"], {"da": it["bare"] if src == "p" else it["da"], "forms": forms or (it["forms"] if "·" in it["forms"] else "")})
            exs.append({"da": x["da"], "en": x.get("en", ""), "src": x["src"], "ref": x.get("ref", ""), "hl": hl})
        # grammar
        pos = e.get("pos") or info.get("pos") or (B.class_label({"word": it["da"], "dict": {}}, info) if src == "r" else "")
        gender = info.get("gender") or ""
        if not gender and pos.startswith("substantiv"):
            gender = {"en": "en", "et": "et"}.get(it["da"].split(" ", 1)[0].lower(), "")
        pos_main = pos
        forms = gram_forms(it, e, info, phrases)
        we = words_entry(it, words_json)
        cons = (e.get("cons") or info.get("construction") or (we or {}).get("construction")    # the content file's own wins (P-18)
                or ([it["forms"]] if src == "o" and it["forms"] else []))
        if not cons:
            cons = list(info.get("grammar") or [])[:2]
        cons = uniq(c for c in (clean_cons(lower_cons(c)) for c in cons if isinstance(c, str)) if c)[:3]
        brug = uniq(b for b in (clean_brug(b) for b in (info.get("brug") or []) if isinstance(b, str)) if b)[:5]
        # tips
        tips = []
        if src in ("f", "p") and phrases:
            pk = iid[2:] if src == "p" else iid
            node = (phrases.get("phrases") if src == "p" else phrases.get("words")) or {}
            for t in (node.get(pk) or {}).get("tips") or []:
                da, en = t.get("da", "").replace("*", ""), t.get("en", "").replace("*", "")
                if da and da not in flagged and en not in flagged:
                    tips.append({"da": da, "en": en, "ai": True})
        elif src == "r":
            if info.get("note"):
                tips.append({"da": info["note"], "en": "", "ai": False})
            wo = (we or {}).get("word_order") or {}
            if wo.get("note_da") and wo["note_da"] not in flagged and wo.get("note_en", "") not in flagged:
                tips.append({"da": wo["note_da"], "en": wo.get("note_en", ""), "ai": True})
        tips += [{"da": t["da"], "en": t["en"], "ai": True} for t in e.get("tips") or []]
        card = {norm(it.get("chunk", "")), norm(it.get("forms", ""))}
        new_cons = [c for c in cons if norm(c) not in card]
        new_brug = [b for b in brug if norm(b) not in card]
        if not (senses or exs or tips or new_cons or new_brug):
            continue
        q = e.get("ddo")
        out[iid] = {"senses": senses, "ddo": (DDO_URL + urllib.parse.quote(q)) if q else None, "ex": exs,
                    "gram": {"pos": pos_main, "gender": gender, "forms": forms, "cons": cons, "brug": brug}, "tips": tips}
        xm.append(iid)
    return out, xm


def coverage(data, more, phase1):
    """AC-11: every phase-1 item has 1+ sense and 2-3 examples. Returns the problems."""
    errs = []
    for iid in phase1:
        m = more.get(iid)
        if not m or not m["senses"]:
            errs.append(f"{iid}: phase-1 item has no sense")
        if not m or not MIN_EX <= len(m["ex"]) <= MAX_EX:
            errs.append(f"{iid}: phase-1 item needs {MIN_EX}-{MAX_EX} examples")
    return errs


# ── command line ─────────────────────────────────────────────────────────────────────────
def check_cli(path):
    import build_ord as B
    data, _ = B.build(os.path.join(EXAMS, "pd3-data", "phrases.json"))
    items = items_by_id(data)
    words_json = _read(os.path.join(REPO, "data", "words.json"), "words", list)
    phrases = _read(os.path.join(EXAMS, "pd3-data", "phrases.json"), "phrases", dict)
    sources = load_sources()
    content = load_file(path)
    wordinfo = _read(os.path.join(EXAMS, "pd3-data", "wordinfo.json"), "wordinfo", dict)
    notes = validate(items, content, sources, words_json, phrases, set(content) & set(phase1_ids(data)), wordinfo)
    own = set(content)
    for n in notes:
        if n.startswith("DDO match (words.json)") or n.startswith("DDO match (phrases.json)"):
            iid = n.split("): ", 1)[1].split(" ", 1)[0]
            flag = "   <- needs own senses" if iid in own and iid in set(phase1_ids(data)) and not content[iid].get("senses") else ""
            print("note: " + n[:160] + flag)
        elif n.startswith("DDO similar"):
            print("note: " + n)
        elif n.startswith("DDO match (main card"):
            print("note: " + n)
        elif iid_in(n, own):
            print("note: " + n)
    print(f"ok: {os.path.basename(path)}: {len(content)} items checked")


def iid_in(note, own):
    return note.split(":", 1)[0] in own or note.split(":", 2)[0] in own


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "check":
        check_cli(sys.argv[2])
    else:
        sys.exit(__doc__)
