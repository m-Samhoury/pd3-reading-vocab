"""Test of check_drills.py (PD3-55), on invented questions. python3 src/scripts/test_check_drills.py"""
import json, os, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_drills as C  # noqa: E402

GOOD = [
    {"id": "dr-1-001", "type": 1, "sub": "s", "form": "gap", "src": "draft", "q": "Jeg glæder ___ til ferien.", "a": "mig"},
    {"id": "ex-8-001", "type": 8, "sub": "s", "form": "pick", "src": "exam", "ref": "2014s L2", "q": "___ hus", "a": "et", "opts": ["en", "et"]},
    {"id": "ex-5-001", "type": 5, "sub": "s", "form": "order", "src": "exam", "ref": "2013s W", "pre": "Jeg tror,", "tiles": ["i morgen", "han", "kommer"], "post": "?", "a": "Jeg tror, han kommer i morgen?"},
    {"id": "dr-7-001", "type": 7, "sub": "s", "form": "fix", "src": "draft", "q": "desvære", "a": "desværre"},
]
fails = 0


def check(name, ok, detail=""):
    global fails
    fails += not ok
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f": {detail}"))


def broken(i, name, **change):
    """GOOD with one field of question i changed (None = removed) must give one fault naming it"""
    q = {k: v for k, v in {**GOOD[i], **change}.items() if v is not None}
    got = C.problems(GOOD[:i] + [q] + GOOD[i + 1:])
    check(name, bool(got) and all((q.get("id") or f"item {i}") in g for g in got), got)


check("the good library has no fault", C.problems(GOOD) == [], C.problems(GOOD))
broken(0, "AC-1 no id", id=None)
broken(0, "AC-1 type 10", type=10)
broken(0, "AC-1 type as text", type="1")
broken(0, "AC-1 unknown kind", form="essay")
broken(0, "AC-1 empty answer", a="  ")
broken(0, "AC-1 id too long", id="dr-1-" + "a" * 40)
broken(0, "AC-1 answer too long", a="a" * 601)
broken(0, "unknown field", extra="x")
broken(0, "sub not text", sub=3)
broken(0, "note not text", note={"a": "b"})
broken(0, "alt not a list", alt="x")
broken(0, "empty question", q=" ")
broken(1, "seven choices", opts=["en", "et", "a", "b", "c", "d", "e"])
broken(2, "one tile", tiles=["han"])
broken(2, "thirteen tiles", tiles=["han"] * 13)
broken(2, "AC-2 order no space after pre", a="Jeg tror,han kommer i morgen?")
broken(2, "AC-2 order no space before post", post="nu?", a="Jeg tror, han kommer i morgennu?")
check("alt is allowed", C.problems([dict(GOOD[2], alt=["Jeg tror, i morgen kommer han?"])]) == [])
check("AC-1 id used twice", any("twice" in p for p in C.problems(GOOD + [GOOD[0]])))
broken(0, "AC-2 gap without gap", q="Jeg glæder mig.")
broken(0, "AC-2 two gaps", q="___ glæder ___.")
broken(0, "AC-2 long gap", q="Jeg glæder _____ .")
broken(1, "AC-2 pick answer not a choice", a="den")
broken(1, "AC-2 pick one choice", opts=["et"])
broken(2, "AC-2 order word missing", tiles=["han", "kommer"])
broken(2, "AC-2 order extra tile", tiles=["i morgen", "han", "kommer", "ikke"])
broken(2, "AC-2 order wrong pre", pre="Du tror,")
broken(3, "fix equals its answer", q="desværre")
broken(1, "AC-6 exam without paper", ref=None)
broken(0, "AC-6 unknown source", src="web")
broken(0, "AC-6 link in a note", note="se https://example.org")
broken(0, "AC-6 outside source", sub="Praxis hæfte")
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, "lib.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump({"items": [dict(GOOD[0], a="")]}, f)
    try:
        C.load(p)
        check("AC-3 load stops", False)
    except SystemExit as e:
        check("AC-3 load stops and names the question", "dr-1-001: answer empty" in str(e), e)
print(f"{fails} FAIL")
sys.exit(1 if fails else 0)
