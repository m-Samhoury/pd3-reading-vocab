#!/usr/bin/env python3
"""Check the sentence bank of Ord & Fraser (PD3-81): src/ord-sentences/<name>.json, one file per own word,
and src/ord-sentences/oral/<name>.json, one per exam topic word (PD3-89).

    python3 src/scripts/check_ord_sentences.py [DIR]

Prints one line per error (file, task id, what is wrong) and exits 1, or prints "0 errors" and exits 0.
Long sentences from exam papers, phrases and the owner are warnings only. The word list, the phrases and the exam
texts come from the PD3 data project (PD3_EXAMS), read only; the drawings come from src/ord-pics.json.
"""
import datetime
import glob
import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
BANK = os.path.join(HERE, "..", "ord-sentences")
PICS = os.path.join(HERE, "..", "ord-pics.json")
sys.path.insert(0, HERE)
from build_ord import FAMILIES  # noqa: E402
EXAMS = os.environ.get("PD3_EXAMS", os.path.expanduser("~/StudioProjects/PD3 samples collection (2004-2024)"))

GAP = "___"
MAX_WORDS = 16   # written sentences; longer is a warning for the other sources
NEWS_WORDS = 15
L3_RUN = 8       # Læsning 3 texts have their own gaps: this many words in a row are enough
POS = ("noun", "verb", "adjective", "adverb", "preposition", "conjunction", "expression")
STEPS = {"kend": ("sit", "hear", "mean"), "form": ("pick",), "makker": ("pick",),
         "brug": ("mean", "sense", "pick", "type"), "sig": ("tr",), "igen": ("hear", "mean", "sense", "pick", "type")}
MIN_STEP = {"kend": 1, "brug": 2, "sig": 2, "igen": 3}
MIN_OR_NONE = {"form": 2}   # none for a word that never changes; makker may be 1, or none without a partner
MIN_TYPED = ("brug", "igen")             # each needs at least one `type` task
MIN_TASKS = 13
CHOICES = {"sit": (3, 3), "hear": (3, 3), "mean": (3, 3), "sense": (3, 3), "pick": (2, 4)}
NEEDS = {  # type -> keys a task must have (besides id, step, type, why); clue is optional
    "sit": ("a", "o"),
    "hear": ("da", "en", "a", "o", "src"), "mean": ("da", "en", "a", "o", "src"), "sense": ("da", "en", "a", "o", "src"),
    "pick": ("da", "en", "a", "o", "src"), "type": ("da", "en", "a", "src"), "tr": ("da", "en", "ok", "src"),
}
TOP = ("v", "id", "pos", "forms", "words", "partner", "family", "home", "tasks")
SRC = {"written": (), "owner": (), "phrase": ("id",), "exam": ("term", "part"),
       "news": ("outlet", "date", "url", "label")}


def nfc(s):
    return unicodedata.normalize("NFC", s)


def norm(s):
    """As the page marks a translation: no capitals, no punctuation."""
    return " ".join(re.sub(r'[.,!?;:"”“…]', " ", nfc(s).lower()).split())


def same_key(s):
    """Two sentences are the same when only capitals, spaces or the end punctuation differ."""
    return " ".join(nfc(s).lower().split()).strip(" .!?…:;\"'”“»«")


def letters(s):
    return "".join(c for c in nfc(s).lower() if c.isalnum())


def has_word(sentence, word):
    return re.search(r"(?<!\w)" + re.escape(nfc(word).lower()) + r"(?!\w)", nfc(sentence).lower()) is not None


def is_text(v):
    """Not empty, and no leading, trailing or double spaces: the audio is matched letter for letter."""
    return isinstance(v, str) and bool(v) and v == " ".join(v.split())


def texts(v, least=1):
    return isinstance(v, list) and len(v) >= least and all(is_text(x) for x in v)


def expand(pattern):
    """'(a|b) c' -> ['a c', 'b c']. ValueError on nesting, an empty choice or a lone bracket."""
    if re.search(r"\([^()]*\(", pattern):
        raise ValueError("nested brackets")
    m = re.search(r"\(([^()]*)\)", pattern)
    if not m:
        if re.search(r"[()|]", pattern):
            raise ValueError("a bracket or | outside (a|b)")
        return [pattern]
    choices = m.group(1).split("|")
    if len(choices) < 2 or not all(c.strip() for c in choices):
        raise ValueError("an empty or single choice in brackets")
    return [x for c in choices for x in expand(pattern[:m.start()] + c + pattern[m.end():])]


def no_repeats(pairs):
    keys = [k for k, _ in pairs]
    if len(set(keys)) != len(keys):
        raise ValueError("a field is written twice: " + ", ".join(sorted({k for k in keys if keys.count(k) > 1})))
    return dict(pairs)


class Exams:
    """The sentences and texts of the reading papers, as letters and digits only."""

    def __init__(self, root):
        self.data = os.path.join(root, "pd3-data")
        with open(os.path.join(self.data, "exam-sentences.json"), encoding="utf-8") as f:
            words = json.load(f)["sentences"]
        self.sentences = {}
        for entries in words.values():
            for e in entries:
                self.sentences.setdefault(e["src"], set()).add(letters(e["s"]))
        self.cache = {}

    def papers(self, term, part):
        """Texts and sentences of one term that can hold this part. Læsning 3 is inside the L2 files."""
        key = (term, part)
        if key not in self.cache:
            parts = ("L1", "L12") if part == "læsning 1" else ("L2", "L12")
            out = []
            for p in parts:
                for path in glob.glob(os.path.join(self.data, "cache", f"{term}_{p}_txt*.txt")):
                    with open(path, encoding="utf-8", errors="replace") as f:
                        out.append(letters(f.read()))
                out.extend(self.sentences.get(f"{term} {p}", ()))
            self.cache[key] = out
        return self.cache[key]

    def found(self, sentence, term, part):
        papers = self.papers(term, part)
        words = sentence.split()
        if part == "læsning 3" and len(words) > L3_RUN:
            runs = [letters(" ".join(words[i:i + L3_RUN])) for i in range(len(words) - L3_RUN + 1)]
        else:
            runs = [letters(sentence)]
        return any(r and r in p for r in runs for p in papers)


class Checker:
    def __init__(self, exams_root=EXAMS, pics=PICS, today=None):
        with open(os.path.join(exams_root, "pd3-data", "egne-ord.json"), encoding="utf-8") as f:
            own = json.load(f)
        self.words, self.phrases = own["words"], own["phrases"]
        ov, self.oral = os.path.join(exams_root, "pd3-data", "oral-vocab.json"), {}
        if os.path.exists(ov):
            with open(ov, encoding="utf-8") as f:
                topics = json.load(f)["topics"]
            # a word in two topics: the build takes the first one in family order
            for t in sorted(topics, key=lambda t: FAMILIES.index(t["family"]) if t.get("family") in FAMILIES else len(FAMILIES)):
                for w in t["words"]:
                    self.oral.setdefault(w["id"], w)
        with open(pics, encoding="utf-8") as f:
            self.drawn = set(json.load(f)["items"])
        self.exams = Exams(exams_root)
        self.today = today or datetime.date.today()
        self.errors, self.warnings = [], []
        self.seen = {}   # sentence -> where it was first
        self.oral_homes = set()   # exam words may share their exam sentence

    def error(self, where, msg):
        self.errors.append(f"{where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"{where}: {msg}")

    def keys(self, where, obj, needed, optional=()):
        for k in needed:
            if k not in obj:
                self.error(where, f"missing field {k}")
        for k in obj:
            if k not in needed and k not in optional:
                self.error(where, f"unknown field {k}")

    def check_dir(self, folder):
        paths = sorted(glob.glob(os.path.join(folder, "*.json"))) + sorted(glob.glob(os.path.join(folder, "oral", "*.json")))
        if not paths:
            self.error(folder, "no sentence files here")
        for path in paths:
            name = os.path.basename(path)
            if os.path.basename(os.path.dirname(path)) == "oral":
                name = "oral/" + name
            try:
                with open(path, encoding="utf-8") as f:
                    bank = json.load(f, object_pairs_hook=no_repeats)
            except (OSError, ValueError) as e:
                self.error(name, f"cannot be read: {e}")
                continue
            if not isinstance(bank, dict):
                self.error(name, "not a JSON object")
                continue
            self.check_file(name, bank)
        return not self.errors

    def check_file(self, name, bank):
        oral = name.startswith("oral/")   # an exam topic word (PD3-89): its one sentence is the home sentence
        stem = os.path.basename(name)[:-len(".json")]
        pre = "o:" if oral else "e:"
        self.keys(name, bank, TOP)
        if type(bank.get("v")) is not int or bank["v"] != 1:
            self.error(name, "v must be 1")
        if bank.get("id") != pre + stem:
            self.error(name, f"id must be {pre}{stem}, as the file name says")
        if stem not in (self.oral if oral else self.words):
            self.error(name, f"{pre}{stem} is not a word in {'oral-vocab.json' if oral else 'egne-ord.json'}")
        if bank.get("pos") not in POS:
            self.error(name, f"pos must be one of {', '.join(POS)}")
        forms = bank.get("forms")
        if not (isinstance(forms, list) and forms and all(
                isinstance(f, dict) and set(f) == {"label", "form"} and is_text(f["label"]) and is_text(f["form"]) for f in forms)):
            self.error(name, "forms must be a list of {label, form}")
        words = bank.get("words")
        if not texts(words):
            self.error(name, "words must be a list of texts")
            words = []
        for k in ("partner", "family"):
            if not isinstance(bank.get(k), str):
                self.error(name, f"{k} must be a text")

        phrases = []   # phrase ids used
        home = bank.get("home")
        if isinstance(home, dict):
            self.keys(f"{name} h", home, ("id", "da", "en", "src"))
            if home.get("id") != "h":
                self.error(f"{name} h", "the id of home is h")
            for k in ("da", "en"):
                if not is_text(home.get(k)):
                    self.error(f"{name} h", f"{k} must be a text")
            if is_text(home.get("da")):
                if "_" in home["da"]:
                    self.error(f"{name} h", "home has no gap")
                self.sentence(f"{name} h", pre + stem, home["da"], home.get("src"), phrases)
                if oral and stem in self.oral and (home["da"] != " ".join(self.oral[stem]["sentence"].split())
                                                   or home.get("src") != {"kind": "phrase", "id": pre + stem}):
                    self.error(f"{name} h", "home of an exam word is its sentence in oral-vocab.json, src phrase " + pre + stem)
        else:
            self.error(name, "home must be an object")

        tasks = bank.get("tasks")
        if not isinstance(tasks, list):
            self.error(name, "tasks must be a list")
            tasks = []
        ids, steps, typed = set(), {}, set()
        for n, t in enumerate(tasks):
            if not isinstance(t, dict):
                self.error(f"{name} task {n + 1}", "not an object")
                continue
            tid = t.get("id")
            where = f"{name} {tid if is_text(tid) else 'task %d' % (n + 1)}"
            if not (isinstance(tid, str) and re.fullmatch(r"t\d\d", tid)):
                self.error(where, "id must be t and two digits")
            elif tid in ids:
                self.error(where, "id used twice")
            else:
                ids.add(tid)
            step, typ = t.get("step"), t.get("type")
            if not isinstance(typ, str) or typ not in NEEDS:
                self.error(where, f"unknown type {typ!r}")
                continue
            if not isinstance(step, str) or step not in STEPS:
                self.error(where, f"unknown step {step!r}")
            else:
                steps[step] = steps.get(step, 0) + 1
                if typ not in STEPS[step]:
                    self.error(where, f"type {typ} does not belong in step {step}")
                if typ == "type":
                    typed.add(step)
            self.check_task(where, pre + stem, t, typ, words, phrases)

        for step, least in MIN_STEP.items():
            if steps.get(step, 0) < least:
                self.error(name, f"step {step}: {steps.get(step, 0)} tasks, needs {least}")
        for step, least in MIN_OR_NONE.items():
            if 0 < steps.get(step, 0) < least:
                self.error(name, f"step {step}: {steps[step]} tasks, needs {least} (or none)")
        for step in MIN_TYPED:
            if step not in typed:
                self.error(name, f"step {step} needs a type task")
        if len(tasks) < MIN_TASKS:
            self.error(name, f"{len(tasks)} tasks, needs {MIN_TASKS}")
        sits = [t for t in tasks if isinstance(t, dict) and t.get("type") == "sit"]
        if pre + stem in self.drawn:
            if sits:
                self.error(name, "a sit task, but the word has a drawing")
        elif not sits:
            self.error(name, "the word has no drawing, so it needs a sit task")
        for i in () if oral else range(1, 5):
            pid = f"e:{stem}_{i}"
            if pid[2:] in self.phrases and phrases.count(pid) != 1:
                self.error(name, f"phrase {pid} is used {phrases.count(pid)} times, must be 1")

    def check_task(self, where, wid, t, typ, words, phrases):
        optional = ("clue",) if typ != "sit" else ()
        self.keys(where, t, ("id", "step", "type", "why") + NEEDS[typ], optional)
        why = t.get("why")
        if not (isinstance(why, dict) and set(why) == {"da", "en"} and is_text(why["da"]) and is_text(why["en"])):
            self.error(where, "why needs a da and an en text")
        for k in ("da", "en", "a", "clue"):
            if k in t and not is_text(t[k]):
                self.error(where, f"{k} must be a text")
        a, da, o = t.get("a"), t.get("da"), t.get("o")
        if "o" in NEEDS[typ]:
            low, high = CHOICES[typ]
            if not texts(o):
                self.error(where, "o must be a list of texts")
            else:
                if not low <= len(o) <= high:
                    self.error(where, f"{len(o)} choices, needs {low if low == high else f'{low} to {high}'}")
                if len({nfc(x).strip().lower() for x in o}) != len(o):
                    self.error(where, "the same choice twice")
                if o.count(a) != 1:
                    self.error(where, "a must be in o exactly once")
        if not is_text(da):
            return
        gaps = da.count(GAP)
        if typ in ("pick", "type"):
            if gaps != 1 or da.count("_") != 3:
                self.error(where, "needs exactly one ___")
                return
            if not is_text(a):
                return
            whole = da.replace(GAP, a)
            if typ == "type" and has_word(da.replace(GAP, " "), a):
                self.error(where, "the answer is visible elsewhere in the sentence")
        else:
            if "_" in da:
                self.error(where, "this type has no gap")
                return
            whole = da
            if typ == "hear" and is_text(a) and not has_word(da, a):
                self.error(where, "the form to hear (a) is not in the sentence")
        if is_text(t.get("clue")) and not has_word(da.replace(GAP, " "), t["clue"]):
            self.error(where, "clue is not in the sentence")
        if typ == "tr":
            self.check_ok(where, t.get("ok"), da, words)
        self.sentence(where, wid, whole, t.get("src"), phrases)

    def check_ok(self, where, ok, da, words):
        if not texts(ok):
            self.error(where, "ok must be a list of accepted answers")
            return
        answers = []
        for pattern in ok:
            try:
                answers += expand(pattern)
            except ValueError as e:
                self.error(where, f"bad pattern {pattern!r}: {e}")
                return
        if norm(da) not in {norm(x) for x in answers}:
            self.error(where, "the model answer (da) is not among the accepted answers")
        for x in answers:
            if not any(has_word(norm(x), w) for w in words):
                self.error(where, f"accepted answer without the word: {x!r}")
                break

    def sentence(self, where, wid, whole, src, phrases):
        """One whole sentence and its source."""
        key = same_key(whole)
        oral_home = wid.startswith("o:") and where.endswith(" h")
        if key in self.seen and not (oral_home and key in self.oral_homes):
            self.error(where, f"the same sentence as {self.seen[key]}")
        else:
            self.seen.setdefault(key, where)
            if oral_home:
                self.oral_homes.add(key)
        if not isinstance(src, dict) or not isinstance(src.get("kind"), str) or src["kind"] not in SRC:
            self.error(where, f"src needs a kind: {', '.join(SRC)}")
            return
        kind = src["kind"]
        self.keys(f"{where} src", src, ("kind",) + SRC[kind])
        count = len(whole.split())
        if kind == "news":
            if count > NEWS_WORDS:
                self.error(where, f"a news quote of {count} words, at most {NEWS_WORDS}")
        elif count > MAX_WORDS:
            (self.error if kind == "written" else self.warn)(where, f"{count} words, more than {MAX_WORDS}")
        if kind == "phrase":
            pid = src.get("id")
            if wid.startswith("o:"):
                if pid != wid or whole != " ".join(self.oral.get(wid[2:], {}).get("sentence", "").split()):
                    self.error(where, f"not the sentence of {wid}")
                return
            own = isinstance(pid, str) and re.fullmatch(re.escape(wid + "_") + "[1-4]", pid)
            if not own or pid[2:] not in self.phrases:
                self.error(where, f"{pid} is not one of the word's own phrases")
                return
            phrases.append(pid)
            if whole != self.phrases[pid[2:]]["da"]:
                self.error(where, f"not word for word the phrase {pid}")
        elif kind == "exam":
            term, part = src.get("term"), src.get("part")
            if not (isinstance(term, str) and re.fullmatch(r"20\d\d[sv]", term)) \
                    or part not in ("læsning 1", "læsning 2", "læsning 3"):
                self.error(where, "exam needs a term like 2018s and a part like læsning 2")
            elif not self.exams.found(whole, term, part):
                self.error(where, f"not found in the exam paper {term}, {part}")
        elif kind == "news":
            url, date = src.get("url"), src.get("date")
            if not (isinstance(url, str) and re.fullmatch(r"https://[^\s/]+\.[^\s/]+/\S+", url)):
                self.error(where, "news needs an https link")
            for k in ("outlet", "label"):
                if not is_text(src.get(k)):
                    self.error(where, f"news needs {k}")
            try:
                if not re.fullmatch(r"\d{4}-\d\d-\d\d", date or "") or datetime.date.fromisoformat(date) > self.today:
                    raise ValueError
            except (ValueError, TypeError):
                self.error(where, f"news needs a real date, not {date!r}")


def main(argv):
    folder = argv[1] if len(argv) > 1 else os.path.normpath(BANK)
    c = Checker()
    c.check_dir(folder)
    for w in c.warnings:
        print("warning:", w)
    for e in c.errors:
        print(e)
    print(f"{len(c.errors)} errors")
    return 1 if c.errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
