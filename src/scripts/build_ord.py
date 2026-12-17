"""Build the data file of the Ord & Fraser page (ord-fraser.html).

Reads pd3-data/phrases.json in the PD3 project (PD3_EXAMS, or --phrases) and writes ord/data.<hash>.js, one line:
window.ORD = {...};  Every word of Unit 1 (lesson order, "v": 2, each with its lesson number) is a word of the page and
also the pool the wrong meanings are drawn from. Each word gets an example phrase: the first linked phrase (file order)
not already used by an earlier word, skipping one that only repeats the word's chunk when another is free; if none is
free, the first linked phrase. The highlight (hl) is the character range of the word in that sentence; verbs also try
the imperative (at passe paa -> Pas), and a multi-word lemma may skip one sentence token once (Pas godt paa).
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


def build(path):
    if not os.path.isfile(path):
        raise SystemExit(f"phrases file missing: {path} (set PD3_EXAMS or pass --phrases)")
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
    out, used = [], set()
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
        out.append({"id": wid, "da": w["da"], "forms": w["forms"], "en": w["en"], "chunk": w["chunk"],
                    "lesson": lesson_of[wid], "ex": {"id": pid, "da": p["da"], "en": p["en"], "hl": hl}})
    pool = []
    for wid in ids:
        if wid not in words:
            raise SystemExit(f"word {wid} is in unit 1 but missing from words")
        pool.append({"id": wid, "da": words[wid]["da"], "en": words[wid]["en"]})
    if len({p["en"] for p in pool}) < 4:
        raise SystemExit("the pool has fewer than 4 distinct English meanings")
    return {"v": 2, "unit": {"n": unit["n"], "title": unit["title"], "title_en": unit["title_en"]}, "words": out, "pool": pool}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--phrases", default=os.path.join(EXAMS, "pd3-data", "phrases.json"))
    a = ap.parse_args()
    data = build(a.phrases)
    js = "window.ORD = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"
    name = f"data.{hashlib.sha1(js.encode('utf-8')).hexdigest()[:10]}.js"
    out_dir = os.path.join(ROOT, "ord")
    os.makedirs(out_dir, exist_ok=True)
    for old in glob.glob(os.path.join(out_dir, "data.*.js")):    # only now, after every check has passed
        os.remove(old)
    with open(os.path.join(out_dir, name), "w", encoding="utf-8") as f:
        f.write(js)
    print(f"ord/{name}: {len(data['words'])} words, pool {len(data['pool'])}")


if __name__ == "__main__":
    main()
