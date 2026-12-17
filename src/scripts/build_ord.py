"""Build the data file of the Ord & Fraser page (ord-fraser.html).

Reads pd3-data/phrases.json in the PD3 project (PD3_EXAMS, or --phrases) and writes ord/data.<hash>.js, one line:
window.ORD = {...};  The first 5 words of Unit 1 (lesson order) become the session, every word of Unit 1 is the pool the
wrong meanings are drawn from. Each session word gets the first phrase that links it as its example sentence, with the
character range of the word in that sentence (hl). Everything is checked first; only when all checks pass are the old
ord/data.*.js files removed and the new file written, so a failed run leaves the committed file in place.

Run order (render.py stitches the data file into the page):
  python3 src/scripts/build_ord.py && python3 src/scripts/render.py
"""
import argparse, glob, hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import REPO as ROOT, EXAMS  # noqa: E402

N_WORDS = 5
PREFIXES = ("at ", "en ", "et ", "har ", "er ")
SIG = {"sig", "mig", "dig", "os", "jer"}
TOKEN = re.compile(r"\w+", re.UNICODE)


def strip_prefix(s):
    s = s.strip()
    for p in PREFIXES:
        if s.lower().startswith(p):
            return s[len(p):].strip()
    return s


def find_highlight(da, word):
    """[start, end] of the word in the sentence, or None. Rule: spec 'Highlight rule' (longest form first, whole word,
    then extended over the remaining tokens of a multi-word lemma)."""
    cands = [strip_prefix(f) for f in word["forms"].split("·")] + [strip_prefix(word["da"])]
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
                for r in rest:
                    if j < len(toks) and (toks[j].group().lower() == r or (r == "sig" and toks[j].group().lower() in SIG)):
                        end = toks[j].end()
                        j += 1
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
    out = []
    for wid in ids[:N_WORDS]:
        w = words.get(wid)
        if not w:
            raise SystemExit(f"word {wid} is in unit 1 but missing from words")
        pid = next((k for k, p in phrases.items() if wid in (p.get("words") or [])), None)
        if pid is None:
            raise SystemExit(f"no example phrase for word {wid}")
        p = phrases[pid]
        hl = find_highlight(p["da"], w)
        if hl is None:
            raise SystemExit(f"no highlight for word {wid} in its example phrase {pid}: {p['da']}")
        out.append({"id": wid, "da": w["da"], "forms": w["forms"], "en": w["en"], "chunk": w["chunk"],
                    "ex": {"id": pid, "da": p["da"], "en": p["en"], "hl": hl}})
    pool = []
    for wid in ids:
        if wid not in words:
            raise SystemExit(f"word {wid} is in unit 1 but missing from words")
        pool.append({"id": wid, "da": words[wid]["da"], "en": words[wid]["en"]})
    if len({p["en"] for p in pool}) < 4:
        raise SystemExit("the pool has fewer than 4 distinct English meanings")
    return {"v": 1, "unit": {"n": unit["n"], "title": unit["title"], "title_en": unit["title_en"]}, "words": out, "pool": pool}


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
