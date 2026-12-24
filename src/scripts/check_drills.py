"""The question library of the Lektier drills (PD3-55): load pd3-data/drill-library.json from the PD3 project and check it.
  PD3_EXAMS=<PD3 project> python3 src/scripts/check_drills.py [FILE]
Exit 1 and one line per broken question. render.py runs the same check and stops the build."""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paths import EXAMS  # noqa: E402

LIBRARY = os.path.join(EXAMS, "pd3-data", "drill-library.json")
TYPES = range(1, 10)                        # the teacher's nine mistake types
FORMS = ("gap", "pick", "order", "fix")
FIELDS = {"id", "type", "sub", "form", "src", "ref", "q", "a", "opts", "pre", "tiles", "post", "note"}
OUTSIDE = re.compile(r"https?:|www\.|basby|praxis", re.I)     # no outside sources and no links: a drill is done in the page
REF = re.compile(r"20\d\d[sv] (L1|L2|W)")                    # the exam paper, e.g. "2014s L2"


def text(x):
    return isinstance(x, str) and bool(x.strip())


def tiles_fill(middle, tiles):
    """is `middle` the tiles, each used once, in some order (one space between)?"""
    if not tiles:
        return middle == ""
    for i, t in enumerate(tiles):
        rest = tiles[:i] + tiles[i + 1:]
        if (middle == t and not rest) or (middle.startswith(t + " ") and tiles_fill(middle[len(t) + 1:], rest)):
            return True
    return False


def order_problem(q):
    a, pre, post, tiles = q.get("a"), q.get("pre"), q.get("post"), q.get("tiles")
    if not isinstance(tiles, list) or len(tiles) < 2 or not all(text(t) for t in tiles):
        return "order: tiles must be at least two words"
    if not isinstance(pre, str) or not isinstance(post, str):
        return "order: pre and post must be text"
    if not (a.startswith(pre) and a.endswith(post) and len(pre) + len(post) <= len(a)):
        return "order: the answer does not start with pre and end with post"
    if not tiles_fill(a[len(pre):len(a) - len(post)].strip(), tiles):
        return "order: the tiles in order do not give the answer"
    return None


def problems_of(q):
    """what is wrong with one question, as a list of short texts"""
    out = []
    if not (isinstance(q.get("id"), str) and re.fullmatch(r"[a-z]+(-[a-z0-9]+)+", q["id"])):
        out.append("no usable id")
    if type(q.get("type")) is not int or q["type"] not in TYPES:
        out.append("type must be 1 to 9")
    if set(q) - FIELDS:
        out.append(f"unknown field {sorted(set(q) - FIELDS)}")
    form, a = q.get("form"), q.get("a")
    if form not in FORMS:
        out.append(f"kind must be one of {', '.join(FORMS)}")
    if not text(a):
        out.append("empty answer")
    if not isinstance(q.get("sub"), str):
        out.append("sub must be text")
    if q.get("src") not in ("exam", "draft"):
        out.append("source must be exam or draft")
    elif q["src"] == "exam" and not REF.fullmatch(str(q.get("ref", ""))):
        out.append("an exam question needs its paper in ref")
    values = [v for x in q.values() for v in (x if isinstance(x, list) else [x]) if isinstance(v, str)]
    if any(OUTSIDE.search(v) for v in values):
        out.append("an outside source or a link")
    if form in ("gap", "pick", "fix") and not text(q.get("q")):
        out.append("empty question")
    elif form in ("gap", "pick") and re.findall(r"_+", q["q"]) != ["___"]:
        out.append("needs exactly one gap ___")
    if form == "pick":
        opts = q.get("opts")
        if not (isinstance(opts, list) and len(opts) > 1 and all(text(o) for o in opts) and len(set(opts)) == len(opts)):
            out.append("pick: needs two or more different choices")
        elif a not in opts:
            out.append("pick: the answer is not among the choices")
    if form == "fix" and q.get("q") == a:
        out.append("fix: the wrong form equals the answer")
    if form == "order" and text(a):
        p = order_problem(q)
        if p:
            out.append(p)
    return out


def problems(items):
    """one line per fault of the whole library, each naming its question"""
    if not isinstance(items, list) or not items:
        return ["the library has no items"]
    out, seen = [], set()
    for n, q in enumerate(items):
        if not isinstance(q, dict):
            out.append(f"item {n}: not an object")
            continue
        name = q.get("id") if isinstance(q.get("id"), str) else f"item {n}"
        out += [f"{name}: {p}" for p in problems_of(q)]
        if isinstance(q.get("id"), str):
            if q["id"] in seen:
                out.append(f"{name}: id used twice")
            seen.add(q["id"])
    return out


def load(path=LIBRARY):
    """the checked questions; stops with every fault named"""
    try:
        with open(path, encoding="utf-8") as f:
            items = json.load(f)["items"]
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise SystemExit(f"drill library not readable: {path} ({e})")
    bad = problems(items)
    if bad:
        raise SystemExit("broken drill library " + path + ":\n  " + "\n  ".join(bad))
    return items


if __name__ == "__main__":
    qs = load(sys.argv[1] if len(sys.argv) > 1 else LIBRARY)
    print(f"drill library ok: {len(qs)} questions, " + ", ".join(f"{t}: {sum(q['type'] == t for q in qs)}" for t in TYPES))
