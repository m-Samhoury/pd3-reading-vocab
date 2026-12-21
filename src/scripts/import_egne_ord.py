"""Turn approved Egne ord chunks (PD3-22) into pd3-data/egne-ord.json of the PD3 data project.

Each chunk file is {"batch": "YYYY-MM-DD", "words": [{id, da, forms, chunk?, pos, en, topics: [oral topic keys], tips: [text],
phrases: [[reg, da, en, [tiles_extra], [accept]?], ...]}]}; reg is "h" (hverdag, spoken) or "n" (nyhed, news style).
The output has the shape of phrases.json (words{}, phrases{} linked by "words") plus own: true, topics and batch on every entry.
Merging is by id: running the importer again with the same chunk replaces that word and its phrases, other words stay.

  python3 src/scripts/import_egne_ord.py CHUNK.json [CHUNK.json ...] [--out PATH]
"""
import argparse, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import EXAMS  # noqa: E402


def convert(chunk):
    words, phrases = {}, {}
    for w in chunk["words"]:
        wid = w["id"]
        words[wid] = {"da": w["da"], "forms": w.get("forms", ""), "chunk": w.get("chunk", ""), "pos": w.get("pos", ""),
                      "en": w["en"], "tips": list(w.get("tips") or []), "topics": list(w.get("topics") or []),
                      "own": True, "batch": chunk["batch"]}
        for n, ph in enumerate(w["phrases"], 1):
            reg, da, en, extra = ph[:4]
            accept = list(ph[4]) if len(ph) > 4 else []        # optional 5th item: other correct word orders of the same tiles
            if reg not in ("h", "n") or not da.strip() or not en.strip():
                raise SystemExit(f"{wid} phrase {n}: reg must be h or n, and da and en must not be empty")
            phrases[f"{wid}_{n}"] = {"da": da, "en": en, "chunk": da, "words": [wid], "accept": accept, "tiles_extra": list(extra),
                                     "register": "neutral" if reg == "h" else "news", "tips": [],
                                     "topics": list(w.get("topics") or []), "own": True, "batch": chunk["batch"]}
    return words, phrases


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("chunks", nargs="+")
    ap.add_argument("--out", default=os.path.join(EXAMS, "pd3-data", "egne-ord.json"))
    a = ap.parse_args()
    try:
        data = json.load(open(a.out, encoding="utf-8"))
    except OSError:
        data = {"version": 1, "words": {}, "phrases": {}}
    for f in a.chunks:
        words, phrases = convert(json.load(open(f, encoding="utf-8")))
        for wid in words:
            for k in [k for k, p in data["phrases"].items() if wid in p["words"]]:
                del data["phrases"][k]
        data["words"].update(words)
        data["phrases"].update(phrases)
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:        # write beside it, then replace: a failed run never leaves a half file
        json.dump(data, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    os.replace(tmp, a.out)
    print(f"{a.out}: {len(data['words'])} words, {len(data['phrases'])} phrases")


if __name__ == "__main__":
    main()
