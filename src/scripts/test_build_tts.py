"""Checks of build_tts.py for the sentence bank (PD3-85). No network and no key: fake providers in a temporary site folder.

  python3 src/scripts/test_build_tts.py          # one line per check, exit 1 on any failure
"""
import contextlib, glob, io, json, os, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_tts as T  # noqa: E402

REAL_REPO, FAILS, SENT = T.REPO, [], []


def eq(got, want, what):
    if got == want:
        print("ok   " + what)
    else:
        FAILS.append(what)
        print(f"FAIL {what}: got {got!r}, want {want!r}")


def fake(name):
    def tts(p, text, voice):
        SENT.append((name, text))
        return b"x" * 2000
    return tts


T.TTS = {"fish": fake("fish"), "cartesia": fake("cartesia")}
T.ASR = {}          # no listening check: one take and one charge a text


def write(path, obj, prefix=""):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(prefix + json.dumps(obj, ensure_ascii=False) + (";" if prefix else ""))


def task(i, typ, da, a="ord"):
    return {"id": i, "step": "brug", "type": typ, "da": da, **({} if typ == "tr" else {"a": a})}


BANK = {
    "alfa": {"v": 1, "id": "e:alfa", "home": {"id": "h", "da": "Alfa hjemme."}, "tasks": [
        task("t01", "tr", "Alfa oversat."), task("t02", "pick", "Alfa har et ___.", "hul"), {"id": "t03", "type": "sit", "a": "x"},
        task("t04", "hear", "Alfa hører."), task("t05", "sense", "Alfa mener."), task("t06", "type", "___ kommer alfa.", "Nu")]},
    "beta": {"v": 1, "id": "e:beta", "home": {"id": "h", "da": "Lægen henviste mig."}, "tasks": [
        task("t01", "mean", "Beta betyder."), task("t02", "pick", "Alfa har et ___.", "hul")]},
}
ORDER = [("b-alfa-t04", "Alfa hører."), ("b-beta-t01", "Beta betyder."), ("b-alfa-h", "Alfa hjemme."), ("b-beta-h", "Lægen henviste mig."),
         ("b-alfa-t02", "Alfa har et hul."), ("b-alfa-t05", "Alfa mener."), ("b-alfa-t06", "Nu kommer alfa."),
         ("b-beta-t02", "Alfa har et hul."), ("b-alfa-t01", "Alfa oversat.")]
ORD = {"words": [], "own": [
    {"id": "e:beta", "src": "f", "da": "at henvise", "ask": {"da": "Hvad siger lægen?"}},
    {"id": "e:beta_1", "src": "p", "da": "Lægen henviste mig."}]}


def site(tmp, cartesia=20000, fish=100000):
    """A small site in tmp, and build_tts pointed at it."""
    T.REPO, T.OUT = tmp, os.path.join(tmp, "audio", "ord")
    T.CONFIG = os.path.join(tmp, "src", "tts.json")
    T.MANIFEST, T.USAGE = os.path.join(T.OUT, "manifest.json"), os.path.join(T.OUT, "usage.json")
    with open(os.path.join(REAL_REPO, "src", "tts.json"), encoding="utf-8") as f:
        cfg = json.load(f)
    cfg["providers"]["cartesia"]["budget"], cfg["providers"]["fish"]["budget"] = cartesia, fish
    cfg.pop("slow", None)
    write(T.CONFIG, cfg)
    write(os.path.join(tmp, "ord", "data.0000000000.js"), ORD, "window.ORD = ")
    for name, word in BANK.items():
        write(os.path.join(tmp, "bank", name + ".json"), word)
    os.makedirs(T.OUT, exist_ok=True)


def run(*args, bank="bank"):
    SENT.clear()
    sys.argv = ["build_tts.py", "--phrases", "", "--oral", "", "--no-reading", "--bank", os.path.join(T.REPO, bank), *args]
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        T.main()
    return out.getvalue()


def manifest():
    return T.load(T.MANIFEST, {"items": {}})["items"]


def files():
    return {os.path.basename(f): open(f, "rb").read() for f in glob.glob(os.path.join(T.OUT, "*.mp3"))}


def stops(fn):
    try:
        fn()
    except SystemExit as e:
        return str(e)
    return None


def scenario(check, **budgets):
    with tempfile.TemporaryDirectory() as tmp:
        site(tmp, **budgets)
        check(tmp)


# ── reading the bank ─────────────────────────────────────────────────────────────────────
def reading(tmp):
    bank = os.path.join(tmp, "bank")
    eq(T.bank_texts(bank), ORDER, "order: hear and mean, home, gap (filled) and sense, translation; no sit")
    eq(T.bank_texts(os.path.join(tmp, "none")), [], "a missing folder is no bank")
    items = T.texts("", None, False, bank)
    eq([k for _, k, _ in items], ["question", "word", "sentence"] + ["bank"] * 7, "bank texts come after all others, kind bank")
    eq([(i, t) for i, k, t in items if k == "bank"], [x for x in ORDER if x[0] not in ("b-beta-h", "b-beta-t02")],
       "a text already listed (a phrase, a twin sentence) is listed once")
    eq([k for i, k, t in items if t == "Lægen henviste mig."], ["sentence"], "the phrase keeps its own kind")
    eq([x for x in T.texts("") if x[1] == "bank"], [], "texts() without a bank folder has no bank texts")
    write(os.path.join(bank, "gamma.json"), {"v": 2, "tasks": []})
    eq("gamma.json" in (stops(lambda: T.bank_texts(bank)) or ""), True, "a file without v 1 stops the run")


def real_banks():
    """The real banks, wherever this checkout has them: the merged one, lane 3's fixtures, or a folder in PD3_BANK."""
    for d in (os.environ.get("PD3_BANK"), os.path.join(REAL_REPO, "src", "ord-sentences"),
              os.path.join(REAL_REPO, "src", "fixtures", "ord-sentences")):
        if not d or not glob.glob(os.path.join(d, "*.json")):
            continue
        got, want = dict(T.bank_texts(d)), 0
        for f in glob.glob(os.path.join(d, "*.json")) + glob.glob(os.path.join(d, "oral", "*.json")):
            w = json.load(open(f, encoding="utf-8"))
            want += 1 + sum(t["type"] != "sit" for t in w["tasks"])
        eq((len(got), any("___" in t for t in got.values())), (want, False), f"{d}: every sentence but sit is read, gaps filled")


# ── recording ────────────────────────────────────────────────────────────────────────────
def lists_and_dedup(tmp):
    out = run("--dry-run")
    eq((SENT, os.path.exists(T.MANIFEST)), ([], False), "a dry run sends and writes nothing")
    run()
    eq(sorted({n for n, t in SENT if manifest()[t]["kind"] == "bank"}), ["cartesia"], "bank texts go to the first provider of the list")
    eq([n for n, t in SENT if t == "Lægen henviste mig."], ["fish"], "the phrase is recorded once, by fish")
    eq(sorted(n for n, t in SENT if manifest()[t]["kind"] != "bank"), ["cartesia", "fish", "fish"],
       "words and sentences stay on fish, the question on cartesia")
    run()
    eq(SENT, [], "a second run sends nothing")
    out = run("--only", "fish", "--dry-run")
    eq([l.split()[0] for l in out.splitlines() if "b-" in l], [], "--only fish does not re-record what cartesia made for the bank")


def fallback(tmp):
    run("--bank-only")
    who = {t: n for n, t in SENT}
    eq((who.get("Alfa hører."), who.get("Alfa oversat.")), ("cartesia", "fish"), "when cartesia has no budget left, fish reads")
    eq(T.load(T.USAGE, {})["cartesia"][T.MONTH] <= 30, True, "cartesia stays under its month budget")


def only_provider(tmp):
    run("--only", "fish", "--bank-only")
    eq({n for n, _ in SENT}, {"fish"}, "--only rewrites a list in kinds to that provider")


def bank_only(tmp):
    write(T.MANIFEST, {"v": 2, "items": {
        "Gammel tekst.": {"file": "audio/ord/old.mp3", "kind": "sentence", "provider": "fish"},
        "Lægen henviste mig.": {"file": "audio/ord/stale.mp3", "kind": "sentence", "provider": "fish", "model": "gone", "hash": "0"}},
        "slow": {"Gammel tekst.": {"file": "audio/ord/old.slow.mp3"}}})
    for n in ("old.mp3", "stale.mp3", "old.slow.mp3"):
        open(os.path.join(T.OUT, n), "wb").write(n.encode())
    before, old = files(), manifest()
    run("--bank-only")          # without --keep on purpose
    eq(sorted(t for _, t in SENT), sorted({t for _, t in ORDER} - {"Lægen henviste mig."}), "--bank-only sends only bank texts")
    eq({t: manifest().get(t) for t in old}, old, "--bank-only keeps every old manifest entry")
    eq(T.load(T.MANIFEST, {})["slow"], {"Gammel tekst.": {"file": "audio/ord/old.slow.mp3"}}, "and every old slow entry")
    eq({n: files().get(n) for n in before}, before, "--bank-only keeps every old file, unchanged")
    eq(all(os.path.basename(e["file"]).startswith("b_") for t, e in manifest().items() if t not in old), True, "only b_ files are new")


def reserve(tmp):
    args = ("--bank-only", "--reserve", "cartesia:1000")
    out = run(*args, "--dry-run")
    eq("1000 reserved" in out, True, "the dry run says what is reserved")
    run(*args)
    eq({n for n, _ in SENT}, {"fish"}, "--reserve: bank texts do not touch the reserved characters")


def question_uses_reserve(tmp):
    run("--reserve", "cartesia:1000", "--limit", "1")
    eq(SENT, [("cartesia", "Hvad siger lægen?")], "the exam question may use the reserved characters")


def reserve_live(tmp):
    """The budget is read again before every request: spending that appears during a run stops it at the reserve."""
    real = T.TTS["cartesia"]

    def spends(p, text, voice):
        u = T.load(T.USAGE, {})
        u["cartesia"][T.MONTH] = 19000
        T.save(T.USAGE, u)
        return real(p, text, voice)
    T.TTS["cartesia"] = spends
    cfg = json.load(open(T.CONFIG))
    cfg["concurrency"] = 1
    write(T.CONFIG, cfg)
    try:
        out = run("--bank-only", "--reserve", "cartesia:1000")
    finally:
        T.TTS["cartesia"] = real
    eq((len(SENT), "stopped, nothing more sent" in out), (1, True), "nothing more is sent once the budget is reached")
    eq(len(manifest()), 1, "what was paid for is kept")


def bad_reserve(tmp):
    eq(stops(lambda: run("--reserve", "cartesia", "--dry-run")) is not None, True, "--reserve without a number stops")


def no_bank(tmp):
    run(bank="none")
    eq([t for _, t in SENT if t.startswith(("Alfa", "Beta"))], [], "no bank folder: the run works without bank texts")


scenario(reading)
real_banks()
scenario(lists_and_dedup)
scenario(fallback, cartesia=30)
scenario(only_provider)
scenario(bank_only)
scenario(reserve, cartesia=1000)
scenario(question_uses_reserve, cartesia=1000)
scenario(reserve_live)
scenario(bad_reserve)
scenario(no_bank)
print(f"\n{len(FAILS)} FAIL")
sys.exit(1 if FAILS else 0)
