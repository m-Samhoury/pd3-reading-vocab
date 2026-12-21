"""Check the close choices of Hør og vælg (PD3-23, src/ord-choices.json) for giveaways. Exit 1 on any error.
  PD3_EXAMS=<PD3 project> python3 src/scripts/check_ord_choices.py [--strict] [--choices FILE]
--strict (PD3-24): a Fraser / own item with no entry is an error, not a warning (the egne-ord workflow runs it this way).
--choices: another choices file (default src/ord-choices.json).
For every Fraser / own word and phrase that has an entry: 3 Danish + 3 English, all different from each other and the
answer; for a phrase of 4+ Danish words also: each wrong choice shares at least 40 % of its words with the answer, length
within 3 words, every word of the answer is in at least one wrong choice, and the 3 wrong choices do not all share a word
the answer lacks, and the answer is not the hub (the choice with the highest summed word overlap with the other three:
then it can be picked without listening; one wrong choice that combines the changes of the other two balances it). Lists the Fraser / own items with no entry (they fall back to the pool on the page). Run it after
writing choices for a new batch of own words."""
import argparse, json, os, re, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_ord as B  # noqa: E402
from paths import REPO, EXAMS  # noqa: E402

TOK = re.compile(r"\w+", re.UNICODE)
toks = lambda s: [t.lower() for t in TOK.findall(s)]
norm = lambda s: " ".join(toks(s))


def overlap(a, b):
    ca, cb = Counter(toks(a)), Counter(toks(b))
    return sum((ca & cb).values()) / max(sum(ca.values()), sum(cb.values()), 1)


data, _ = B.build(os.path.join(EXAMS, "pd3-data", "phrases.json"), choices_path="")
items = [{"id": w["id"], "kind": "phrase" if w["src"] == "p" else "word", "da": w["da"], "en": w["en"]}
         for w in B.all_items(data) if w["src"] in ("f", "p")]
ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
ap.add_argument("--strict", action="store_true", help="an item with no entry is an error")
ap.add_argument("--choices", default=os.path.join(REPO, "src", "ord-choices.json"))
args = ap.parse_args()
out = json.load(open(args.choices, encoding="utf-8"))["items"]
errs, warns = [], []
for it in items:
    e = out.get(it["id"])
    if not e:
        (errs if args.strict else warns).append(f"{it['id']}: no entry (falls back to the pool)"); continue
    for lang in ("da", "en"):
        ds, right = e.get(lang), it[lang]
        if not isinstance(ds, list) or len(ds) != 3 or not all(isinstance(x, str) and x.strip() for x in ds):
            errs.append(f"{it['id']} {lang}: need 3 strings"); continue
        allv = [right] + ds
        if len({norm(x) for x in allv}) != 4:
            errs.append(f"{it['id']} {lang}: a choice repeats the answer or another choice: {ds}")
        if it["kind"] == "phrase" and len(toks(it["da"])) > 3:   # a set phrase of 1-3 words: a close-sounding other phrase is fine
            for d in ds:
                ov = overlap(right, d)
                if not 0.4 <= ov < 1:
                    errs.append(f"{it['id']} {lang}: overlap {ov:.2f} out of 0.4-1: {d!r} vs {right!r}")
                if abs(len(toks(d)) - len(toks(right))) > 3:
                    errs.append(f"{it['id']} {lang}: length differs by >3 words: {d!r}")
            alone = [t for t in set(toks(right)) if not any(t in toks(d) for d in ds)]
            if alone:
                errs.append(f"{it['id']} {lang}: answer-only word(s) {alone} (no wrong choice has them: a giveaway)")
            # the answer must not be the hub: the one choice most like the other three (a guess without listening)
            hub = lambda x, others: sum(overlap(x, y) for y in others)
            ah, wh = hub(right, ds), max(hub(d, [right] + [y for y in ds if y is not d]) for d in ds)
            if ah > wh + 1e-9:
                errs.append(f"{it['id']} {lang}: the answer is the hub ({ah:.2f} > {wh:.2f}): make one wrong choice combine the changes of the other two")
            odd = [t for t in set(toks(ds[0])) if t not in toks(right) and all(t in toks(d) for d in ds[1:])]
            if odd:
                errs.append(f"{it['id']} {lang}: all 3 wrong choices share {odd}, the answer does not (a giveaway)")
extra = set(out) - {i["id"] for i in items}
if extra:
    warns.append(f"entries for items not in this build: {sorted(extra)}")
for w in warns:
    print("warn:", w)
for x in errs:
    print("ERROR:", x)
print(f"{len(items)} items, {len(errs)} errors, {len(warns)} warnings")
sys.exit(1 if errs else 0)
