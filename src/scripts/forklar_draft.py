"""Draft helper for the Forklar mere content writers. Prints to the terminal only and writes nothing in the repo.

  python3 src/scripts/forklar_draft.py laenge p:hvordan_gaar_det o:hjaelpe_andre r:ellers
  python3 src/scripts/forklar_draft.py --scope o:1-13          # the oral items of topics 1-13 (ORD.topics order)
  python3 src/scripts/forklar_draft.py --scope r:pri1-2        # the reading items with priority 1-2
  python3 src/scripts/forklar_draft.py --scope f               # every Fraser word and phrase

For each item it prints:
  - the main card (da, en, sentence),
  - the cached Den Danske Ordbog senses of the item's word, TO READ AND NEVER TO PASTE (pages that are not cached are fetched with
    ddo.lookup, which writes only into the git-ignored PD3_EXAMS/work/ddo_cache),
  - the senses of the item's lemma in data/words.json (our own words),
  - exam-sentence candidates (6-22 tokens, shortest first, never the card's own sentence),
  - model-answer candidates with their English.
Write the content in src/lexicon/forklar/<file>.json (shape: spec shared contract) and check it with
  python3 src/scripts/forklar.py check <file>
"""
import argparse, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import forklar as F          # noqa: E402
import build_ord as B        # noqa: E402
from paths import EXAMS, REPO  # noqa: E402


def candidates_for(item, forms):
    """The words to look for in a sentence: build_ord.find_highlight with the item's lemma and base forms."""
    return {"da": item["da"], "forms": forms}


def word_spec(it, wordinfo, phrases):
    """What find_highlight looks for: the item's lemma and its base forms (the same for the draft and for whoever merges it)."""
    key = it["id"][2:] if it["src"] in ("r", "p") else it["id"]
    info = (wordinfo.get(key) or {}) if it["src"] == "r" else {}
    forms = " · ".join(F.gram_forms(it, {}, info, phrases))
    return candidates_for(it, forms or (it["forms"] if "·" in it["forms"] else ""))


def ddo_query(item):
    lemma = F.strip_article(item["da"])
    lemma = re.sub(r"\s*\([^)]*\)", "", lemma).split(" / ")[0].strip()
    return lemma


def print_ddo(query):
    import ddo
    try:
        r = ddo.lookup(query)
    except Exception as e:             # network or parse problem: say so and go on
        print(f"    DDO: {query}: {type(e).__name__}: {e}")
        return
    if not r["articles"]:             # ddo.lookup()["found"] is always False (the page text holds "Ingen resultater"): use the articles
        print(f"    DDO: no article for {query!r}")
        return
    print(f"    DDO ({query}) {', '.join(r['pos'])}   <- read, do not paste")
    for a in r["articles"][:4]:
        print(f"      [{a['head']}, {a['pos']}]")
        for i, d in enumerate(a["defs"][:6], 1):
            print(f"        {i}. {d}")


class Pools:
    """The exam and model-answer sentences we hold, and the candidates for an item (stable order: the writers refer to them
    as e1, e2 ... and a1, a2 ...)."""

    def __init__(self, words_json, sources):
        pool = []
        for e in words_json:
            for s in e.get("exam_sentences") or []:
                if s.get("text"):
                    pool.append((F.collapse(s["text"]), f"{s.get('exam', '')} {s.get('part', '')}".strip()))
        for lst in sources["exam"].values():
            for s in lst:
                pool.append((F.collapse(s["s"]), s.get("src", "")))
        seen, self.exam = set(), []
        for t, r in pool:
            if t not in seen and not re.search(r"\w- \w", t):       # a line-break artefact such as "verdens- krig"
                seen.add(t)
                self.exam.append((t, r))
        self.answers = []
        for qid, q in sorted(sources["answers"].items()):
            for i, x in enumerate(q.get("answer") or []):
                if x.get("text"):
                    self.answers.append((x["text"], qid, F.answer_english(qid, x["text"], sources)))

    def candidates(self, it, wd, n=6):
        own = {F.norm(it["ex"]["da"]), F.norm(it["da"])}
        ex = []
        for t, r in self.exam:
            k = len(F.toks(t))
            if F.EXAM_MIN <= k <= F.EXAM_MAX and F.norm(t) not in own and B.find_highlight(t, wd):
                ex.append((k, t, r))
        ex.sort(key=lambda x: (x[0], x[1]))
        an = [(t, q, en) for t, q, en in self.answers if F.norm(t) not in own and B.find_highlight(t, wd) and en]
        an.sort(key=lambda x: (len(F.toks(x[0])), x[0], x[1]))
        return ex[:n], an[:n]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--scope", default="")
    ap.add_argument("--no-ddo", action="store_true", help="do not print or fetch DDO senses")
    ap.add_argument("--max", type=int, default=6, help="candidates per kind")
    a = ap.parse_args()
    data, _ = B.build(os.path.join(EXAMS, "pd3-data", "phrases.json"))
    items = F.items_by_id(data)
    ids = list(a.ids)
    if a.scope:
        m = re.fullmatch(r"o:(\d+)-(\d+)", a.scope)
        if m:
            keys = [t["key"] for t in data["topics"][int(m.group(1)) - 1:int(m.group(2))]]
            ids += [it["id"] for it in data["oral"] if it["topic"] in keys]
        elif a.scope == "r:pri1-2":
            ids += [it["id"] for it in data["reading"] if it["pri"] <= 2]
        elif a.scope == "f":
            ids += [it["id"] for it in data["words"] + data["phrases"]]
        else:
            sys.exit("scope: o:<from>-<to> | r:pri1-2 | f")
    words_json = F._read(os.path.join(REPO, "data", "words.json"), "words", list)
    phrases = F._read(os.path.join(EXAMS, "pd3-data", "phrases.json"), "phrases", dict)
    sources = F.load_sources()
    wordinfo = F._read(os.path.join(EXAMS, "pd3-data", "wordinfo.json"), "wordinfo", dict)
    pools = Pools(words_json, sources)
    for iid in ids:
        it = items.get(iid)
        if it is None:
            print(f"== {iid}: unknown id")
            continue
        wd = word_spec(it, wordinfo, phrases)
        print(f"== {iid}   {it['da']}  =  {it['en']}")
        print(f"   card: {it['ex']['da']}   [{it['ex']['en']}]   forms: {it['forms']}   brug: {it['chunk']}")
        if not a.no_ddo and it["src"] != "p":
            print_ddo(ddo_query(it))
        we = F.words_entry(it, words_json)
        if we:
            for s in sorted(we.get("senses") or [], key=lambda s: s.get("n", 0)):
                print(f"    words.json sense {s.get('n')}: {s.get('da_definition')}  |  {s.get('en_definition')}")
        flagged = F.flagged_sources(it, words_json, phrases, sources["corpus"])
        for label, text, _ in flagged:
            print(f"    !! {label} text matches DDO, write own senses: {text}")
        ex, an = pools.candidates(it, wd, a.max)
        for i, (n, t, r) in enumerate(ex, 1):
            print(f"    e{i} exam   [{r}] {t}")
        for i, (t, q, en) in enumerate(an, 1):
            print(f"    a{i} answer [{q}] {t}   |  {en}")


if __name__ == "__main__":
    main()
