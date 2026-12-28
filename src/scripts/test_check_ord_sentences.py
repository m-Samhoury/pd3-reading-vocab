#!/usr/bin/env python3
"""Tests of check_ord_sentences.py: a good made-up word, then one broken copy for each rule.

Runs without the data project: it writes its own word list, exam texts and picture list to a temporary folder.
"""
import contextlib
import datetime
import io
import json
import os
import sys
import tempfile

import check_ord_sentences as C

TODAY = datetime.date(2026, 12, 28)
RESULTS = []


def ok(name, cond, extra=""):
    RESULTS.append(bool(cond))
    print(("ok   " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""))


W = {"da": "en hund", "forms": "en hund · hunden", "pos": "noun", "en": "a dog"}
PHRASES = {f"hund_{i}": {"da": f"Min hund er nummer {i} i dag.", "en": "My dog."} for i in range(1, 5)}
EXAM = "Vores gamle hund sover altid under bordet."
L3 = "Mange mennesker synes at en hund er godt selskab for gamle folk i byen"


def src(kind="written", **more):
    return {"kind": kind, **more}


def phrase(i):
    return src("phrase", id=f"e:hund_{i}")


def task(i, step, typ, **more):
    t = {"id": f"t{i:02d}", "step": step, "type": typ, "why": {"da": "Fordi.", "en": "Because."}}
    if typ != "sit":
        t.update(da=f"Jeg ser hunden nummer {i} her.", en="I see the dog.", src=src())
    if typ in ("hear", "mean", "sense", "sit"):
        t.update(a="hunden", o=["hunden", "hund", "hunde"])
    if typ == "pick":
        t.update(da=f"Jeg ser ___ nummer {i} her.", a="hunden", o=["hunden", "hund"])
    if typ == "type":
        t.update(da=f"Se på ___ nummer {i} der.", a="hunden")
    if typ == "tr":
        t.update(da=f"Jeg har en hund nummer {i}.", ok=[f"Jeg (har|ejer) en hund nummer {i}"])
    t.update(more)
    return t


def good():
    tasks = [
        task(1, "kend", "hear", da=PHRASES["hund_2"]["da"], a="hund", src=phrase(2)),
        task(2, "form", "pick", da=PHRASES["hund_3"]["da"].replace("hund", "___"), a="hund", src=phrase(3)),
        task(3, "form", "pick", clue="nummer"),
        task(4, "makker", "pick"),
        task(5, "brug", "mean", da=PHRASES["hund_4"]["da"], src=phrase(4)),
        task(6, "brug", "type"),
        task(7, "sig", "tr"),
        task(8, "sig", "tr"),
        task(9, "igen", "sense", da=EXAM, src=src("exam", term="2018s", part="læsning 2"), a="x", o=["x", "y", "z"]),
        task(10, "igen", "type"),
        task(11, "igen", "pick", da="Mange mennesker synes, at en ___ er godt selskab for gamle folk …", a="hund",
             o=["hund", "hunde"], src=src("exam", term="2018s", part="læsning 3")),
        task(12, "igen", "pick", da="Ny hund til ___", a="kommunen", o=["kommunen", "kommune"],
             src=src("news", outlet="DR", date="2026-11-03", url="https://www.dr.dk/nyheder/hund", label="Overskrift, DR")),
        task(13, "igen", "type"),
    ]
    return {"v": 1, "id": "e:hund", "pos": "noun", "forms": [{"label": "Ental", "form": "en hund"}],
            "words": ["hund", "hunden", "hunde"], "partner": "", "family": "",
            "home": {"id": "h", "da": PHRASES["hund_1"]["da"], "en": "My dog.", "src": phrase(1)}, "tasks": tasks}


def run(root, banks):
    """banks: {file name: bank or raw text}. Returns the checker."""
    d = tempfile.mkdtemp(dir=root)
    for name, bank in banks.items():
        with open(os.path.join(d, name), "w", encoding="utf-8") as f:
            f.write(bank if isinstance(bank, str) else json.dumps(bank, ensure_ascii=False))
    c = C.Checker(root, os.path.join(root, "pics.json"), TODAY)
    c.check_dir(d)
    return c


def t(bank, i):
    return next(x for x in bank["tasks"] if x["id"] == f"t{i:02d}")


def broken(root, name, change, where, what):
    bank = good()
    change(bank)
    c = run(root, {"hund.json": bank})
    hit = [e for e in c.errors if e.startswith(where + ":") and what in e]
    ok(name, hit, "; ".join(c.errors) or "no error")


def cli(root):
    """main(): the exit code and what it prints."""
    d = tempfile.mkdtemp(dir=root)
    path = os.path.join(d, "hund.json")
    old = C.Checker.__init__.__defaults__
    C.Checker.__init__.__defaults__ = (root, os.path.join(root, "pics.json"), TODAY)
    try:
        for bank, code, last in ((good(), 0, "0 errors"), ({**good(), "v": 2}, 1, "1 errors")):
            with open(path, "w", encoding="utf-8") as f:
                json.dump(bank, f, ensure_ascii=False)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                got = C.main(["check", d])
            lines = out.getvalue().splitlines()
            ok(f"main() exits {code}", got == code and lines[-1] == last and (not code or "v must be 1" in lines[0]), lines)
    finally:
        C.Checker.__init__.__defaults__ = old


def setup(root):
    data = os.path.join(root, "pd3-data")
    os.makedirs(os.path.join(data, "cache"))
    words = {"hund": W, "kat": W}
    for path, obj in ((os.path.join(data, "egne-ord.json"), {"words": words, "phrases": PHRASES}),
                      (os.path.join(data, "exam-sentences.json"),
                      {"sentences": {"fugl": [{"s": "Fuglen synger kun om natten.", "src": "2018s L2"}]}}),
                      (os.path.join(root, "pics.json"), {"items": {"e:hund": {}}})):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False)
    with open(os.path.join(data, "cache", "2018s_L1_txt.txt"), "w", encoding="utf-8") as f:
        f.write("Katten ligger i vinduet.")
    with open(os.path.join(data, "cache", "2018s_L2_txt.txt"), "w", encoding="utf-8") as f:
        # a line break and a hyphen inside the sentence, as in the real text files
        f.write("Noget andet. Vores gamle hund so-\nver altid under\nbordet. " + L3 + ".")


def main():
    with tempfile.TemporaryDirectory() as root:
        setup(root)
        c = run(root, {"hund.json": good()})
        ok("the good word has no errors", not c.errors, "; ".join(c.errors))
        ok("the good word has no warnings", not c.warnings, "; ".join(c.warnings))

        def drop(i):
            return lambda b: b["tasks"].remove(t(b, i))

        def put(i, **kw):
            return lambda b: t(b, i).update(kw)

        def put_src(i, **kw):
            return lambda b: t(b, i)["src"].update(kw)

        cases = [
            # shape
            ("unknown field in the file", lambda b: b.update(extra=1), "hund.json", "unknown field extra"),
            ("missing field in the file", lambda b: b.pop("family"), "hund.json", "missing field family"),
            ("v is not 1", lambda b: b.update(v=2), "hund.json", "v must be 1"),
            ("id does not match the file name", lambda b: b.update(id="e:kat"), "hund.json", "as the file name says"),
            ("pos is unknown", lambda b: b.update(pos="thing"), "hund.json", "pos must be"),
            ("forms has the wrong shape", lambda b: b.update(forms=["en hund"]), "hund.json", "forms must be"),
            ("words is empty", lambda b: b.update(words=[]), "hund.json", "words must be"),
            ("unknown field in home", lambda b: b["home"].update(x=1), "hund.json h", "unknown field x"),
            ("home id is not h", lambda b: b["home"].update(id="t99"), "hund.json h", "id of home"),
            ("unknown field in a task", put(3, note="x"), "hund.json t03", "unknown field note"),
            ("field that the type does not have", put(6, o=["a"]), "hund.json t06", "unknown field o"),
            ("missing field in a task", lambda b: t(b, 3).pop("en"), "hund.json t03", "missing field en"),
            ("wrong value type", put(3, en=5), "hund.json t03", "en must be a text"),
            ("why lacks English", put(3, why={"da": "Fordi."}), "hund.json t03", "why needs"),
            ("why is empty", put(3, why={"da": "Fordi.", "en": " "}), "hund.json t03", "why needs"),
            ("bad task id", put(3, id="t3"), "hund.json t3", "t and two digits"),
            ("task id used twice", put(3, id="t04"), "hund.json t04", "used twice"),
            ("unknown step", put(3, step="leg"), "hund.json t03", "unknown step"),
            ("unknown type", put(3, type="pic"), "hund.json t03", "unknown type"),
            ("type in the wrong step", put(7, step="kend"), "hund.json t07", "does not belong in step kend"),
            ("sit has a sentence", lambda b: b["tasks"].append(task(14, "kend", "sit", da="Hej.")),
             "hund.json t14", "unknown field da"),
            # choices
            ("answer not among the choices", put(4, a="hundene"), "hund.json t04", "exactly once"),
            ("answer twice among the choices", put(4, o=["hunden", "hunden"]), "hund.json t04", "exactly once"),
            ("the same choice twice", put(4, o=["hunden", "hund", "Hund"]), "hund.json t04", "same choice twice"),
            ("too few choices", put(4, o=["hunden"]), "hund.json t04", "1 choices"),
            ("two choices for a listening task", put(1, o=["hund", "hunde"]), "hund.json t01", "needs 3"),
            # gaps and words in the sentence
            ("gap task without a gap", put(3, da="Jeg ser hunden."), "hund.json t03", "exactly one ___"),
            ("two gaps", put(3, da="___ ser ___."), "hund.json t03", "exactly one ___"),
            ("gap in a task without gaps", put(1, da="Min ___ er her."), "hund.json t01", "no gap"),
            ("gap in home", lambda b: b["home"].update(da="Min ___."), "hund.json h", "home has no gap"),
            ("typed answer visible in the sentence", put(6, da="Hunden og ___ leger."), "hund.json t06", "visible"),
            ("heard form not in the sentence", put(1, a="hunde"), "hund.json t01", "not in the sentence"),
            ("clue not in the sentence", put(3, clue="i går"), "hund.json t03", "clue is not"),
            # translation
            ("nested brackets", put(7, ok=["Jeg (har (en|et)|x) hund"]), "hund.json t07", "bad pattern"),
            ("empty choice", put(7, ok=["Jeg (har|) en hund nummer 7"]), "hund.json t07", "bad pattern"),
            ("lone bracket", put(7, ok=["Jeg (har en hund nummer 7"]), "hund.json t07", "bad pattern"),
            ("model answer not accepted", put(7, ok=["Jeg ejer en hund nummer 7"]), "hund.json t07", "model answer"),
            ("accepted answer without the word", put(7, ok=["Jeg har en hund nummer 7", "Jeg har en vovse"]),
             "hund.json t07", "without the word"),
            # sentences and sources
            ("the same sentence twice", put(3, da="jeg ser ___ nummer 4 her!"), "hund.json t04", "same sentence"),
            ("home sentence used again", put(3, da=PHRASES["hund_1"]["da"].replace("hund", "___"), a="hund",
                                             o=["hund", "hunde"]), "hund.json t03", "same sentence"),
            ("no source kind", put(3, src={"kind": "book"}), "hund.json t03", "src needs a kind"),
            ("unknown field in a source", put_src(3, url="x"), "hund.json t03 src", "unknown field url"),
            ("written sentence too long", put(3, da="Jeg " + "meget " * 16 + "___."), "hund.json t03", "more than 16"),
            ("a phrase is missing", put(5, src=src()), "hund.json", "phrase e:hund_4 is used 0 times"),
            ("a phrase is used twice", put(3, src=phrase(4)), "hund.json", "phrase e:hund_4 is used 2 times"),
            ("a phrase is not word for word", put(5, da="Min hund er nummer 4."), "hund.json t05", "word for word"),
            ("another word's phrase", put(3, src=src("phrase", id="e:kat_1")), "hund.json t03", "own phrases"),
            ("not in the exam", put(9, da="Vores unge hund sover altid under bordet."), "hund.json t09", "not found"),
            ("exam of the wrong term", put_src(9, term="2019s"), "hund.json t09", "not found"),
            ("too little of a Læsning 3 sentence", put(11, da="Mange mennesker synes, at en ___ er sød.", o=["hund", "x"]),
             "hund.json t11", "not found"),
            ("bad exam term", put_src(9, term="2018"), "hund.json t09", "term like"),
            ("news link is not https", put_src(12, url="http://www.dr.dk/a"), "hund.json t12", "https"),
            ("news without a link", lambda b: t(b, 12)["src"].pop("url"), "hund.json t12", "https"),
            ("news without outlet", put_src(12, outlet=""), "hund.json t12", "outlet"),
            ("news date is not filled in", put_src(12, date="FILL"), "hund.json t12", "real date"),
            ("news date does not exist", put_src(12, date="2026-02-30"), "hund.json t12", "real date"),
            ("news date in the future", put_src(12, date="2027-01-01"), "hund.json t12", "real date"),
            ("news quote too long", put(12, da="en " * 15 + "___"), "hund.json t12", "at most 15"),
            # how many tasks
            ("too few tasks", drop(13), "hund.json", "12 tasks, needs 13"),
            ("no kend task", drop(1), "hund.json", "step kend"),
            ("one brug task", drop(5), "hund.json", "step brug: 1"),
            ("one sig task", drop(8), "hund.json", "step sig: 1"),
            ("two igen tasks", lambda b: [drop(i)(b) for i in (11, 12, 13)], "hund.json", "step igen: 2"),
            ("one form task", drop(3), "hund.json", "step form: 1"),
            ("no typed brug task", put(6, step="igen"), "hund.json", "step brug needs a type"),
            ("no typed igen task", lambda b: [drop(10)(b), drop(13)(b)], "hund.json", "step igen needs a type"),
            # values of the wrong kind must be an error line, not a crash
            ("type is a list", put(3, type=["pick"]), "hund.json t03", "unknown type"),
            ("step is an object", put(3, step={}), "hund.json t03", "unknown step"),
            ("source kind is a list", put(3, src={"kind": ["written"]}), "hund.json t03", "src needs a kind"),
            ("home source kind is an object", lambda b: b["home"].update(src={"kind": {}}), "hund.json h", "src needs a kind"),
            ("v is true", lambda b: b.update(v=True), "hund.json", "v must be 1"),
            ("stray space", put(6, a="hunden "), "hund.json t06", "a must be a text"),
            ("clue only inside another word", put(3, clue="umm"), "hund.json t03", "clue is not"),
            ("clue is the hidden answer", put(3, clue="hunden"), "hund.json t03", "clue is not"),
            ("stray underscore in home", lambda b: b["home"].update(da="Min_hund."), "hund.json h", "home has no gap"),
            ("empty English in home", lambda b: b["home"].update(en=""), "hund.json h", "en must be a text"),
            ("unknown exam part", put_src(9, part="læsning 4"), "hund.json t09", "a part like"),
            ("Læsning 2 needs the whole sentence", put(9, da="Mange mennesker synes at en hund er godt opdigtet."),
             "hund.json t09", "not found"),
            ("news without a label", put_src(12, label=""), "hund.json t12", "label"),
            ("mean with two choices", put(5, o=["hunden", "hund"]), "hund.json t05", "needs 3"),
            ("sense with two choices", put(9, o=["x", "y"]), "hund.json t09", "needs 3"),
            ("pick with five choices", put(4, o=["hunden", "a", "b", "c", "d"]), "hund.json t04", "needs 2 to 4"),
            ("sit with two situations", lambda b: b["tasks"].append(task(14, "kend", "sit", o=["hunden", "hund"])),
             "hund.json t14", "needs 3"),
            ("the word only inside another word", put(7, ok=["Jeg har en hund nummer 7", "Jeg har en hundehvalp"]),
             "hund.json t07", "without the word"),
            # pictures
            ("sit for a word with a drawing", lambda b: b["tasks"].append(task(14, "kend", "sit")),
             "hund.json", "has a drawing"),
        ]
        for name, change, where, what in cases:
            broken(root, name, change, where, what)

        bank = good()
        bank["tasks"] = [x for x in bank["tasks"] if x["step"] not in ("form", "makker")]
        bank["tasks"] += [task(20 + i, "igen", "pick") for i in range(3)]
        bank["tasks"] += [task(30, "igen", "hear", da=PHRASES["hund_3"]["da"], a="hund", src=phrase(3))]
        c = run(root, {"hund.json": bank})
        ok("no form and no makker tasks is allowed", not c.errors, "; ".join(c.errors))

        c = run(root, {"hund.json": '{"v": 1, "v": 1}'})
        ok("a field written twice", any("written twice" in e for e in c.errors), str(c.errors))
        bank = good()
        t(bank, 9).update(da="Katten ligger i vinduet.", src=src("exam", term="2018s", part="læsning 1"))
        c = run(root, {"hund.json": bank})
        ok("a sentence from the Læsning 1 text", not c.errors, "; ".join(c.errors))
        t(bank, 9).update(da="Fuglen synger kun om natten.", src=src("exam", term="2018s", part="læsning 2"))
        c = run(root, {"hund.json": bank})
        ok("a sentence that is only in exam-sentences.json", not c.errors, "; ".join(c.errors))
        cli(root)

        cat = good()
        cat["id"] = "e:kat"
        c = run(root, {"hund.json": good(), "kat.json": cat})
        ok("a word without a drawing needs a sit task", any("needs a sit" in e for e in c.errors), str(c.errors))
        ok("the same sentence in two files", any(e.startswith("kat.json") and "same sentence as hund.json" in e for e in c.errors))
        c = run(root, {"ko.json": {**good(), "id": "e:ko"}})
        ok("a word that is not in egne-ord", any("not a word in egne-ord" in e for e in c.errors), str(c.errors))
        c = run(root, {"hund.json": "{"})
        ok("a file that cannot be read", any("cannot be read" in e for e in c.errors))
        c = run(root, {})
        ok("an empty folder is an error", c.errors)
        bank = good()
        t(bank, 9)["da"] = EXAM[:-1] + " …"
        c = run(root, {"hund.json": bank})
        ok("a cut exam sentence is found", not c.errors, "; ".join(c.errors))
        with open(os.path.join(root, "pd3-data", "cache", "2018s_L2_txt.txt"), "a", encoding="utf-8") as f:
            f.write(" " + "hund " * 20)
        bank = good()
        t(bank, 9)["da"] = " ".join(["hund"] * 18)
        c = run(root, {"hund.json": bank})
        ok("a long exam sentence is a warning only", not c.errors and any("18 words" in w for w in c.warnings),
           "; ".join(c.errors))
        ok("expand", C.expand("(a|b) c (d|e)") == ["a c d", "a c e", "b c d", "b c e"])

    print(f"{sum(RESULTS)} ok, {RESULTS.count(False)} FAIL")
    return 0 if all(RESULTS) else 1


if __name__ == "__main__":
    sys.exit(main())
