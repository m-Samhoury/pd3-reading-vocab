"""Build the data file of the Ord & Fraser page (ord-fraser.html).

Reads pd3-data/phrases.json in the PD3 project (PD3_EXAMS, or --phrases) and the site's own data/words.json (--words) and
writes ord/data.<hash>.js, one line: window.ORD = {...};  Every word of Unit 1 (lesson order, "v": 3, each with its lesson
number) is a word of the page and also the pool the wrong meanings are drawn from. Each word gets an example phrase: the first linked phrase (file order)
not already used by an earlier word, skipping one that only repeats the word's chunk when another is free; if none is
free, the first linked phrase. The highlight (hl) is the character range of the word in that sentence; verbs also try
the imperative (at passe paa -> Pas), and a multi-word lemma may skip one sentence token once (Pas godt paa).
Since v 3 each word also has:
  bare    the word without at/en/et (what Hør og skriv and Sig det / skriv det expect);
  build   Byg sætningen phrases: its linked phrases of 3-7 words, each with the display tiles, 1-2 trap tiles (from
          tiles_extra, else har / du), the other accepted word orders, the final mark, the word-order rule key (rule_of)
          and trap_why (the first tip that has the trap in emphasis, so the sheet can say why it does not belong);
  senses  for Hvilken betydning?: [] or the 2+ verified senses of the same lemma in data/words.json (the site's own,
          already public; never DDO text from pd3-data/vocab.json) plus fixed distractors (sense 1 of another verb).
Since v 3 (optional key, no version bump: the page treats a missing key as no files) the data also has
  audio   {text: file}: the voice file of every Danish text the page can speak (each word's da, each example, sense example and
          Byg sætningen phrase, and the bare word when it has its own file), from audio/ord/manifest.json (v 2). Only texts of
          ORD; a text without a file is simply left out (the page then uses the browser voice; the dictation falls back to the
          file of the word with at/en/et), and a missing manifest gives {}. The build prints "audio: N of M texts have a file".
Everything is checked first; only when all checks pass are the old ord/data.*.js files removed and the new file
written, so a failed run leaves the committed file in place.

Run order (render.py stitches the data file into the page):
  python3 src/scripts/build_ord.py && python3 src/scripts/render.py
"""
import argparse, glob, hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import REPO as ROOT, EXAMS  # noqa: E402

N_WORDS = 5          # a unit needs at least this many words
PREFIXES = ("at ", "en ", "et ", "har ", "er ")
SIG = {"sig", "mig", "dig", "os", "jer"}
TOKEN = re.compile(r"\w+", re.UNICODE)
EMPH = re.compile(r"\*\*(.+?)\*\*|\*(.+?)\*")
BUILD_MIN, BUILD_MAX, MAX_TRAPS = 3, 7, 2
FALLBACK_TRAPS = ("har", "du")
RULES = {"v2", "inversion", "question_wh", "question_yn", "ikke_main", "at_subj", "sub_ikke", "fixed"}
SUBJ = {"jeg", "du", "han", "hun", "vi", "de", "man"}
HV = {"hvad", "hvordan", "hvor", "hvornår", "hvorfor", "hvem", "hvilken", "hvilket", "hvilke"}
INTERJ = {"undskyld", "ja", "nej", "tak", "jo", "okay", "hej"}
SUB_ANY = {"fordi", "hvis", "når", "selvom", "mens"}
MAX_REAL, MIN_CHOICES = 4, 3


def strip_prefix(s):
    s = s.strip()
    for p in PREFIXES:
        if s.lower().startswith(p):
            return s[len(p):].strip()
    return s


def norm(s):
    return " ".join(re.sub(r"[^\w ]|_", "", s.lower()).split())


def imperative(da):
    """'at passe paa' -> 'pas': the first token of the infinitive minus the final e, a doubled final consonant reduced.
    Only for infinitives of 4+ letters that end in e."""
    if not da.lower().startswith("at "):
        return None
    toks = TOKEN.findall(da[3:])
    if not toks or len(toks[0]) < 4 or not toks[0].lower().endswith("e"):
        return None
    st = toks[0][:-1]
    if len(st) > 1 and st[-1] == st[-2] and st[-1].lower() not in "aeiouyæøå":
        st = st[:-1]
    return st


def find_highlight(da, word):
    """[start, end] of the word in the sentence, or None. Rule: spec 'Highlight rule' (longest form first, whole word,
    then extended over the remaining tokens of a multi-word lemma)."""
    cands = [strip_prefix(f) for f in word["forms"].split("·")] + [strip_prefix(word["da"])]
    imp = imperative(word["da"])
    if imp:
        cands.append(imp)
    cands = sorted({c for c in cands if c}, key=lambda c: (-len(c), c))
    base_tokens = TOKEN.findall(strip_prefix(word["da"]).lower())
    for c in cands:
        m = re.search(r"(?<!\w)" + re.escape(c) + r"(?!\w)", da, re.IGNORECASE)
        if not m:
            continue
        start, end = m.start(), m.end()
        if len(TOKEN.findall(c)) == 1 and len(base_tokens) > 1:
            toks = list(TOKEN.finditer(da))
            i = next((k for k, t in enumerate(toks) if t.start() == start), None)
            if i is not None:
                rest = base_tokens[1:]
                j = i + 1
                skipped = False
                for r in rest:
                    def hit(k):
                        return k < len(toks) and (toks[k].group().lower() == r or (r == "sig" and toks[k].group().lower() in SIG))
                    if hit(j):
                        end = toks[j].end()
                        j += 1
                    elif not skipped and hit(j + 1):      # one sentence token may sit between (Pas godt paa)
                        skipped = True
                        end = toks[j + 1].end()
                        j += 2
                    else:
                        break
        return [start, end]
    return None


def tokens(da):
    """The display tiles of a Danish sentence: its words without punctuation; the first is lowercased unless it is "I"."""
    t = TOKEN.findall(da)
    if t and t[0] != "I":
        t[0] = t[0].lower()
    return t


def rule_of(da):
    """The word-order rule a Byg sætningen sentence trains (one of RULES); deterministic, see the spec's rule list."""
    clauses = [c for c in ([x.lower() for x in TOKEN.findall(part)] for part in da.split(",")) if c]
    if not clauses:
        return "fixed"
    for ci, c in enumerate(clauses):
        for i, t in enumerate(c):
            starts = t in SUB_ANY or (t in ("at", "om") and i == 0 and ci > 0)
            if starts and i + 2 < len(c) and c[i + 2] == "ikke":
                return "sub_ikke"
    if any(c[0] == "at" for c in clauses[1:]):
        return "at_subj"
    main = clauses[1] if len(clauses) > 1 and len(clauses[0]) == 1 and clauses[0][0] in INTERJ else clauses[0]
    if da.rstrip().endswith("?"):
        return "question_wh" if main[0] in HV else "question_yn"
    first = next((i for i, t in enumerate(main) if t in SUBJ), None)
    if first is not None and first >= 2:
        return "inversion"
    if "ikke" in main:
        return "ikke_main"
    if main[0] in SUBJ or main[0] in ("det", "der", "den"):
        return "v2"
    return "fixed"


def clean_tip(s):
    return s.replace("*", "")


def build_phrases(wid, phrases):
    """Byg sætningen phrases of a word: its linked phrases (file order) with 3-7 tokens. A phrase may come back with an
    empty traps list; build() stops on that."""
    out = []
    for pid, p in phrases.items():
        if wid not in (p.get("words") or []):
            continue
        tiles = tokens(p["da"])
        if not BUILD_MIN <= len(tiles) <= BUILD_MAX:
            continue
        key = [t.lower() for t in tiles]
        traps = []
        for extra in p.get("tiles_extra") or []:
            tt = [x.lower() for x in TOKEN.findall(extra)]
            if len(tt) == 1 and tt[0] not in key and tt[0] not in traps and len(traps) < MAX_TRAPS:
                traps.append(tt[0])
        if not traps:
            fb = next((x for x in FALLBACK_TRAPS if x not in key), None)
            if fb:
                traps.append(fb)
        accept = []
        for a in p.get("accept") or []:
            al = [x.lower() for x in TOKEN.findall(a)]
            if al != key and sorted(al) == sorted(key) and al not in accept:
                accept.append(al)
        why = {}
        for trap in traps:
            for tip in p.get("tips") or []:
                spans = [m.group(1) or m.group(2) for m in EMPH.finditer(tip.get("da", ""))]
                if any(trap in [x.lower() for x in TOKEN.findall(sp)] for sp in spans):
                    why[trap] = {"da": clean_tip(tip["da"]), "en": clean_tip(tip.get("en", ""))}
                    break
        end = p["da"].rstrip()[-1:] if p["da"].rstrip()[-1:] in (".", "?", "!") else ""
        out.append({"id": pid, "da": p["da"], "en": p["en"], "tiles": tiles, "traps": traps, "accept": accept,
                    "end": end, "rule": rule_of(p["da"]), "trap_why": why})
    return out


def senses_for(word, words_json, bare):
    """([senses], note). Real senses of the same lemma in the site's data/words.json (2+, all verified and complete, with
    a highlight), up to 4, plus distractors (sense 1 of another entry of the same word class) up to 3 choices."""
    entry = next((e for e in words_json if str(e.get("lemma", "")).lower() == bare.lower()), None)
    if entry is None:
        return [], None
    ss = sorted(entry.get("senses") or [], key=lambda s: s.get("n", 0))
    if len(ss) < 2:
        return [], None
    real = []
    for s in ss:
        if s.get("verified") is not True or not all(s.get(k) for k in ("da_definition", "en_definition", "example_da", "example_en")):
            return [], f"senses skipped for {word['id']}: sense {s.get('n')} of {entry.get('id')} is not verified and complete"
        hl = find_highlight(s["example_da"], word)
        if hl is None:
            return [], f"senses skipped for {word['id']}: no highlight in sense {s.get('n')} of {entry.get('id')}: {s['example_da']}"
        real.append({"da": s["da_definition"], "en": s["en_definition"],
                     "ex": {"da": s["example_da"], "en": s["example_en"], "hl": hl}, "real": True})
    real = real[:MAX_REAL]
    out = list(real)
    cls = str(entry.get("word_class", "")).split()[:1]
    seen_en = {s["en"] for s in real}
    used = {entry.get("id")}
    while len(out) < MIN_CHOICES:
        d = None
        for e in words_json:
            if e.get("id") in used or str(e.get("lemma", "")).lower() == bare.lower():
                continue
            if str(e.get("word_class", "")).split()[:1] != cls:
                continue
            s1 = next((s for s in e.get("senses") or [] if s.get("n") == 1), None)
            if not s1 or s1.get("verified") is not True or not s1.get("da_definition") or not s1.get("en_definition"):
                continue
            if s1["en_definition"] in seen_en:
                continue
            d = (e, s1)
            break
        if d is None:
            return [], f"senses skipped for {word['id']}: not enough distractors of class {cls}"
        used.add(d[0]["id"])
        seen_en.add(d[1]["en_definition"])
        out.append({"da": d[1]["da_definition"], "en": d[1]["en_definition"], "real": False})
    return out, None


def spoken_texts(words):
    """Every Danish text the page can pass to Speech.say, as (text, alt) in first-seen order. alt is the text whose file stands
    in when the text has none: the dictation says the bare word and falls back to the file of the word with at/en/et."""
    seen, out = set(), []
    def add(t, alt=None):
        if t and t not in seen:
            seen.add(t); out.append((t, alt))
    for w in words:
        add(w["da"]); add(w["bare"], w["da"]); add(w["ex"]["da"])
        for b in w["build"]:
            add(b["da"])
        for s in w["senses"]:
            if s.get("real"):
                add(s["ex"]["da"])
    return out


def load_audio(manifest_path, words):
    """({text: file}, [texts without a file]) for the spoken texts. A missing or unreadable manifest is not an error: every text
    is then listed as without a file. A bare word whose word-with-article has a file counts as covered (the page plays that
    file); it gets no entry of its own."""
    items = {}
    try:
        m = json.load(open(manifest_path, encoding="utf-8"))
        items = m.get("items") or {}
        if not isinstance(items, dict):
            items = {}
    except (OSError, ValueError, AttributeError):
        items = {}
    def file_of(t):
        e = items.get(t)
        f = e.get("file") if isinstance(e, dict) else None
        return f if isinstance(f, str) and f else None
    audio, missing, texts = {}, [], spoken_texts(words)
    for t, alt in texts:
        f = file_of(t)
        if f:
            audio[t] = f
        elif not (alt and file_of(alt)):
            missing.append(t)
    return audio, missing, len(texts)


def build(path, words_path=None):
    if not os.path.isfile(path):
        raise SystemExit(f"phrases file missing: {path} (set PD3_EXAMS or pass --phrases)")
    words_path = words_path or os.path.join(ROOT, "data", "words.json")
    if not os.path.isfile(words_path):
        raise SystemExit(f"words file missing: {words_path} (pass --words)")
    try:
        words_json = json.load(open(words_path, encoding="utf-8"))
        if not isinstance(words_json, list):
            raise TypeError("not a list")
    except (ValueError, TypeError) as e:
        raise SystemExit(f"words file not readable ({type(e).__name__}: {e}): {words_path}")
    try:
        d = json.load(open(path, encoding="utf-8"))
        unit = d["units"][0]
        ids = [w for l in unit["lessons"] for w in l["words"]]
        words, phrases = d["words"], d["phrases"]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise SystemExit(f"phrases file not readable ({type(e).__name__}: {e}): {path}")
    if len(ids) < N_WORDS:
        raise SystemExit(f"fewer than {N_WORDS} words in unit 1 ({len(ids)})")
    lesson_of = {w: l["n"] for l in unit["lessons"] for w in l["words"]}
    out, used, notes = [], set(), []
    for wid in ids:
        w = words.get(wid)
        if not w:
            raise SystemExit(f"word {wid} is in unit 1 but missing from words")
        linked = [k for k, p in phrases.items() if wid in (p.get("words") or [])]
        if not linked:
            raise SystemExit(f"no example phrase for word {wid}")
        free = [k for k in linked if k not in used]
        pid = next((k for k in free if norm(phrases[k]["da"]) != norm(w["chunk"])), None) or (free[0] if free else linked[0])
        used.add(pid)
        p = phrases[pid]
        hl = find_highlight(p["da"], w)
        if hl is None:
            raise SystemExit(f"no highlight for word {wid} in its example phrase {pid}: {p['da']}")
        bare = strip_prefix(w["da"])
        bld = build_phrases(wid, phrases)
        if not bld:
            raise SystemExit(f"no Byg sætningen phrase for word {wid}")
        for b in bld:
            if not b["traps"]:
                raise SystemExit(f"no trap tile for Byg sætningen phrase {b['id']} (word {wid})")
            if b["rule"] not in RULES:
                raise SystemExit(f"unknown rule {b['rule']} for phrase {b['id']}")
        sn, note = senses_for({"id": wid, "da": w["da"], "forms": w["forms"]}, words_json, bare)
        if note:
            notes.append(note)
        out.append({"id": wid, "da": w["da"], "forms": w["forms"], "en": w["en"], "chunk": w["chunk"],
                    "lesson": lesson_of[wid], "ex": {"id": pid, "da": p["da"], "en": p["en"], "hl": hl},
                    "bare": bare, "build": bld, "senses": sn})
    pool = []
    for wid in ids:
        if wid not in words:
            raise SystemExit(f"word {wid} is in unit 1 but missing from words")
        pool.append({"id": wid, "da": words[wid]["da"], "en": words[wid]["en"]})
    if len({p["en"] for p in pool}) < 4:
        raise SystemExit("the pool has fewer than 4 distinct English meanings")
    return ({"v": 3, "unit": {"n": unit["n"], "title": unit["title"], "title_en": unit["title_en"]}, "words": out, "pool": pool},
            notes)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--phrases", default=os.path.join(EXAMS, "pd3-data", "phrases.json"))
    ap.add_argument("--words", default=os.path.join(ROOT, "data", "words.json"))
    ap.add_argument("--manifest", default=os.path.join(ROOT, "audio", "ord", "manifest.json"))
    a = ap.parse_args()
    data, notes = build(a.phrases, a.words)
    data["audio"], missing, total = load_audio(a.manifest, data["words"])
    print(f"audio: {total - len(missing)} of {total} texts have a file")
    for t in missing:
        print("  no file: " + t)
    for n in notes:
        print("note: " + n)
    js = "window.ORD = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"
    name = f"data.{hashlib.sha1(js.encode('utf-8')).hexdigest()[:10]}.js"
    out_dir = os.path.join(ROOT, "ord")
    os.makedirs(out_dir, exist_ok=True)
    for old in glob.glob(os.path.join(out_dir, "data.*.js")):    # only now, after every check has passed
        os.remove(old)
    with open(os.path.join(out_dir, name), "w", encoding="utf-8") as f:
        f.write(js)
    print(f"ord/{name}: {len(data['words'])} words, pool {len(data['pool'])}, senses for {sum(1 for w in data['words'] if w['senses'])} words")


if __name__ == "__main__":
    main()
