"""Natural Danish voice files for the Ord & Fraser page, made with text-to-speech APIs (fish.audio, then Cartesia).

Texts (in this order, the priority order, which follows the Ord & Fraser plan's daily queue):
  0. the owner's own words and phrases ("own" in ord/data.*.js, PD3-22), first; their phrases also get the slow recording
  1. every word of ord/data.*.js (its "da", e.g. "en weekend", kind "word"), its example sentence (ex.da, kind "sentence"),
     the example sentences of its real senses (Hvilken betydning?) and any other text build_ord.spoken_texts lists
  2. every other phrase of pd3-data/phrases.json in the PD3 project (PD3_EXAMS, or --phrases; kind "sentence")
  3. the oral-topic words of pd3-data/oral-vocab.json, topic by topic: each word ("da") and its model-answer sentence (--oral)
  4. the reading words of data/words.json ("display"; --no-reading leaves them out)
  5. the Danish of every example of Forklar mere (PD3-18): the more file named by the "more" key of the one ord/data.*.js
     (window.ORD_MORE, items[*].ex[].da, kind "sentence", id x-<item>-<n>), in ORD order, after everything above. A "more" key
     that names a missing file stops the run; without the key there are no such texts. The newest ord/more.*.js is never guessed.
  6. the sentence bank (PD3-85): every src/ord-sentences/*.json (--bank; a missing folder is no bank), kind "bank", id
     b-<name>-<task id>, after everything above: the whole sentences of the listening tasks (hear, mean) of all words, then
     every home sentence, then the gap (___ filled with "a") and sense sentences, then the translation model answers
Each text is voiced once, even when several words share it.

Settings: src/tts.json
  providers.<name>: model, voice, speed, bitrate, monthly free budget (and its unit: bytes or chars), key env var and key file
  order:            providers to try, first to last; a provider whose month budget would be overdrawn is skipped
  providers.<name>.voices: instead of voice, a list: each text is read by one of them, chosen by the text itself
  kinds.<kind>:     optional provider for all texts of that kind (word, sentence, question, bank), or a list of providers:
                    the first of them with budget reads the text, and a recording by any of them stays

Writes audio/ord/<id>.<hash>.mp3 and audio/ord/manifest.json:
  {"v": 2, "items": {"<text>": {"id", "kind", "provider", "model", "voice", "file", "hash", "cost"}},
           "slow":  {"<text>": {... the same fields, "speed"}}}
"slow" holds a second, slower recording (the provider's own slower speech, slow.speed in src/tts.json) of the texts whose
text is a Fraser phrase of phrases.json (slow.of = "phrases"); the page's 🐢 plays it, 🔊 keeps the normal file.
With check.takes > 1, each new recording is checked with the provider's speech-to-text (fish.audio only): while words of
the text are not heard, another take is made (up to check.takes), and the take with the fewest missing words is kept.
A provider's keep_models lists older models whose files are kept as they are (no new request is ever sent to them).
"file" is relative to the site root. hash = first 10 hex of sha1(provider, model, voice, speed, text). A text whose item
still matches its own provider's settings, and whose file exists, is never sent again, on either provider. Files whose
text is gone are removed (unless --keep).

Spending is written to audio/ord/usage.json ({provider: {"YYYY-MM": units}}, samples included), because neither API
reports the free credits left; the dry run shows each provider's budget left this month.

Budget (PD3-18): before every request, TTS take and speech-to-text call alike, the run re-reads audio/ord/usage.json under one
lock and sends the request only when its cost (cost(p, text)) still fits the provider's month budget; the cost is written at once.
A request that would overdraw the budget is not sent: the run stops, keeps what it made and says what is left. On any other error
(HTTP 402 or any credit or billing error included) no queued request is sent: the pool is shut down with cancel_futures=True.
--reserve cartesia:1000 keeps that much of the month's budget free for the exam questions (every other kind stops before it).
--bank-only sends only bank texts and keeps every old recording and manifest entry.
--slow-only sends only slow recordings of texts that have none (the free fish model refuses a speed: use --only cartesia).
--only fish limits the run to one provider (the free fish.audio model, s2.1-pro-free; a model without -free is refused).

API keys come from the env var or key file named in src/tts.json (FISH_API_KEY / ~/.config/fish-audio/key,
CARTESIA_API_KEY / ~/.config/cartesia/key) and are never printed.

  python3 src/scripts/build_tts.py --dry-run                     # what would be sent, by which provider, and the cost
  python3 src/scripts/build_tts.py                               # generate what is missing
  python3 src/scripts/build_tts.py --bank-only --keep --reserve cartesia:1000 --dry-run      # the sentence bank only
  python3 src/scripts/build_tts.py --list-voices fish            # Danish voices of a provider
  python3 src/scripts/build_tts.py --samples fish:ID1,cartesia:ID2 [--text T]   # work/tts-samples/ (not committed)
"""
import argparse, concurrent.futures, datetime, difflib, glob, hashlib, json, os, re, sys, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import REPO, EXAMS  # noqa: E402

CONFIG = os.path.join(REPO, "src", "tts.json")
OUT = os.path.join(REPO, "audio", "ord")
MANIFEST = os.path.join(OUT, "manifest.json")
USAGE = os.path.join(OUT, "usage.json")
SAMPLES = os.path.join(REPO, "work", "tts-samples")
SAMPLE_TEXT = "Undskyld, vil du gentage spørgsmålet? Det kommer an på vejret."
MONTH = datetime.date.today().strftime("%Y-%m")


# ── providers ────────────────────────────────────────────────────────────────────────────
def key(p):
    k = os.environ.get(p["key_env"], "").strip()
    f = os.path.expanduser(p["key_file"])
    if not k and os.path.exists(f):
        k = open(f).read().strip()
    if not k:
        sys.exit(f"No API key: set {p['key_env']} or write it to {p['key_file']}")
    return k


def http(url, headers, body=None, tries=5):
    data = json.dumps(body).encode() if body is not None else None
    if data:
        headers = {**headers, "Content-Type": "application/json"}
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            msg = e.read()[:300].decode("utf-8", "replace")
            if e.code == 402 or re.search(r"credit|billing|payment", msg, re.I):
                sys.exit(f"stopped: credit or billing error, nothing retried: {url.split('?')[0]}: HTTP {e.code} {msg}")
            if e.code in (429, 500, 502, 503) and i < tries - 1:
                time.sleep(float(e.headers.get("Retry-After") or 2 ** (i + 1)))
                continue
            sys.exit(f"{url.split('?')[0]}: HTTP {e.code} {msg}")


def cost(p, text):
    return len(text.encode()) if p["unit"] == "bytes" else len(text)


def require_free(p):
    """The owner's rule: only a free fish.audio model, checked before anything is charged or sent."""
    if not str(p.get("model", "")).endswith("-free") and not p.get("allow_paid"):
        sys.exit(f"refusing paid fish.audio model {p.get('model')!r}: set a -free model in src/tts.json")


def fish_tts(p, text, voice):
    require_free(p)
    b = {"text": text, "reference_id": voice, "format": "mp3", "mp3_bitrate": p.get("bitrate", 64),
         "sample_rate": 44100, "normalize": True, "latency": "normal"}
    if p.get("speed", 1) != 1:
        b["prosody"] = {"speed": p["speed"]}
    return http("https://api.fish.audio/v1/tts", {"Authorization": "Bearer " + key(p), "model": p["model"]}, b)


def fish_voices(p):
    seen = {}
    for q in ({"language": "da"}, {"title": "danish"}, {"title": "dansk"}):
        url = "https://api.fish.audio/model?" + urllib.parse.urlencode({**q, "sort_by": "task_count", "page_size": 40})
        for m in json.loads(http(url, {"Authorization": "Bearer " + key(p)})).get("items", []):
            seen.setdefault(m["_id"], (m["_id"], m.get("task_count", 0), ",".join(m.get("languages") or []), m.get("title", "")))
    return sorted(seen.values(), key=lambda v: -v[1])


CARTESIA_VERSION = "2026-08-14"


def cartesia_tts(p, text, voice):
    b = {"model_id": p["model"], "transcript": text, "voice": {"id": voice}, "language": "da",
         "output_format": {"container": "mp3", "sample_rate": 44100, "bit_rate": p.get("bitrate", 64) * 1000}}
    if p.get("speed", 1) != 1:
        b["generation_config"] = {"speed": p["speed"]}
    return http("https://api.cartesia.ai/tts/bytes",
                {"Authorization": "Bearer " + key(p), "Cartesia-Version": CARTESIA_VERSION}, b)


def cartesia_voices(p):
    out, after = [], None
    while True:
        q = {"language": "da", "limit": 100, **({"starting_after": after} if after else {})}
        r = json.loads(http("https://api.cartesia.ai/voices?" + urllib.parse.urlencode(q),
                            {"Authorization": "Bearer " + key(p), "Cartesia-Version": CARTESIA_VERSION}))
        for v in r.get("data", []):
            out.append((v["id"], 0, v.get("language", ""), f'{v.get("name", "")} – {v.get("description", "")}'))
        if not r.get("has_more") or not r.get("data"):
            return out
        after = r["data"][-1]["id"]


def fish_asr(p, data):
    """The text fish.audio's speech-to-text hears in an mp3 (Danish)."""
    require_free(p)
    bnd = hashlib.sha1(data).hexdigest()
    body = b"".join([f'--{bnd}\r\nContent-Disposition: form-data; name="language"\r\n\r\nda\r\n'.encode(),
                     f'--{bnd}\r\nContent-Disposition: form-data; name="audio"; filename="a.mp3"\r\n'
                     f'Content-Type: audio/mpeg\r\n\r\n'.encode(), data, f"\r\n--{bnd}--\r\n".encode()])
    req = urllib.request.Request("https://api.fish.audio/v1/asr", data=body, headers={
        "Authorization": "Bearer " + key(p), "Content-Type": "multipart/form-data; boundary=" + bnd})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read()).get("text") or ""
    except urllib.error.HTTPError as e:
        sys.exit(f"stopped: fish.audio speech-to-text: HTTP {e.code} {e.read()[:200].decode('utf-8', 'replace')}")


def missing_words(text, heard):
    """The words of text that speech-to-text did not hear. A word counts as heard when a heard word is close to it
    (difflib ratio 0.6+), so Danish words written the Swedish or Norwegian way (Tack, takk) still count."""
    hw = re.findall(r"\w+", heard.lower())
    return [w for w in re.findall(r"\w+", text.lower())
            if not any(difflib.SequenceMatcher(None, w, h).ratio() >= 0.6 for h in hw)]


ASR = {"fish": fish_asr}
TTS = {"fish": fish_tts, "cartesia": cartesia_tts}
VOICES = {"fish": fish_voices, "cartesia": cartesia_voices}


# ── texts, hashes, budgets ───────────────────────────────────────────────────────────────
def slug(s):
    s = unicodedata.normalize("NFKD", s.lower().replace("æ", "ae").replace("ø", "oe").replace("å", "aa"))
    return re.sub(r"[^a-z0-9]+", "_", s.encode("ascii", "ignore").decode()).strip("_")[:40] or "x"


def read_ord(path):
    """The built data file with each item's details put back from its topic file (ord/pack.<p>.*.js)."""
    def parse(p, start):
        s = open(p, encoding="utf-8").read()
        return json.loads(s[s.index(start) + len(start):s.rindex("}") + 1])
    ord_, packs = parse(path, "window.ORD = "), {}
    for key in ("words", "phrases", "oral", "reading", "own"):
        for w in ord_.get(key) or []:
            p = w.get("p")
            if not p:
                continue
            if p not in packs:
                f = glob.glob(os.path.join(os.path.dirname(path), f"pack.{glob.escape(p)}.*.js"))
                if len(f) != 1:
                    sys.exit(f"expected one ord/pack.{p}.*.js, found {len(f)}")
                packs[p] = parse(f[0], f"window.ORD_PACKS[{json.dumps(p)}] = ")
            w.update(packs[p]["items"][w["id"]])
    return ord_


def voiced(p, t):
    """p with the voice of text t: a provider with a "voices" list reads each text in one of them, always the same one."""
    v = p.get("voices")
    return {**p, "voice": v[int(hashlib.sha1(t.encode("utf-8")).hexdigest(), 16) % len(v)]} if v else p


BANK = os.path.join(REPO, "src", "ord-sentences")
BANK_GROUP = {"hear": 0, "mean": 0, "pick": 2, "type": 2, "sense": 2, "tr": 3}       # home sentences are group 1; sit has none


def bank_texts(folder):
    """[(id, text)] of the sentence bank in folder, in recording order. A missing folder: []. A file that cannot be read stops."""
    groups = [[], [], [], []]
    base = glob.escape(folder)     # own words first, then the exam topic words in oral/ (PD3-89)
    for path in sorted(glob.glob(os.path.join(base, "*.json"))) + sorted(glob.glob(os.path.join(base, "oral", "*.json"))):
        name = os.path.splitext(os.path.basename(path))[0]
        if os.path.basename(os.path.dirname(path)) == "oral":
            name = "o-" + name
        try:
            with open(path, encoding="utf-8") as f:
                word = json.load(f)
            if word.get("v") != 1:
                raise ValueError('"v" is not 1')
            home = word.get("home")
            if home:
                groups[1].append((f"b-{name}-{home['id']}", home["da"]))
            for t in word["tasks"]:
                if t["type"] == "sit":
                    continue
                da = t["da"]
                if "___" in da:                 # a gap is never read out: the whole sentence has the answer in it
                    da = da.replace("___", t["a"])
                groups[BANK_GROUP[t["type"]]].append((f"b-{name}-{t['id']}", da))
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
            sys.exit(f"bank file {path}: not readable: {type(e).__name__}: {e}")
    return [x for g in groups for x in g]


def texts(phrases_path, oral_path=None, reading=False, bank=None):
    """[(id, kind, text)] in priority order, each text once."""
    f = sorted(glob.glob(os.path.join(REPO, "ord", "data.*.js")))
    if len(f) != 1:
        sys.exit(f"expected one ord/data.*.js, found {len(f)}")
    ord_ = read_ord(f[0])
    out, seen = [], set()

    def add(i, kind, t):
        t = t.strip()
        if t and t not in seen:
            seen.add(t)
            out.append((i, kind, t))
    for key in ("words", "phrases", "oral", "reading", "own"):     # the exam questions of Mød ordet (kind "question")
        for w in ord_.get(key) or []:
            if (w.get("ask") or {}).get("da"):
                add("q-" + slug(w["id"]), "question", w["ask"]["da"])
    for w in ord_.get("own", []):            # the owner's own words (PD3-22) come first: a word, then its phrases follow in the data
        add("e-" + w["id"].replace(":", "-"), "word" if w["src"] == "f" else "sentence", w["da"])
    for w in ord_["words"]:
        add("w-" + w["id"], "word", w["da"])
        add("p-" + w["ex"]["id"], "sentence", w["ex"]["da"])
        for k, s in enumerate(w.get("senses") or [], 1):     # Hvilken betydning?: the real senses' example sentences
            if s.get("real") and s.get("ex", {}).get("da"):
                add(f"s-{w['id']}-{k}", "sentence", s["ex"]["da"])
    # anything else the page can speak (build_ord.spoken_texts), except bare words, which play their word-with-article file
    from build_ord import spoken_texts
    for t, alt in spoken_texts([{"bare": None, "build": [], "senses": [], **w} for w in ord_["words"]]):
        if alt is None:
            add("x-" + slug(t), "sentence", t)
    if phrases_path:
        if not os.path.exists(phrases_path):
            sys.exit(f"phrases not found: {phrases_path} (set PD3_EXAMS or --phrases, or pass --phrases '')")
        for pid, p in json.load(open(phrases_path, encoding="utf-8"))["phrases"].items():
            add("p-" + pid, "sentence", p["da"])
    if oral_path:       # the oral-topic words (Mundtlig-ord), topic by topic: each word, then its sentence
        if not os.path.exists(oral_path):
            sys.exit(f"oral vocab not found: {oral_path} (set PD3_EXAMS or --oral, or pass --oral '')")
        for t in json.load(open(oral_path, encoding="utf-8"))["topics"]:
            for w in t["words"]:
                add(f"o-{t['key']}-{w['id']}", "word", w["da"])
                if w.get("sentence"):
                    add(f"o-{t['key']}-{w['id']}-s", "sentence", w["sentence"])
    if reading:         # the reading words (Læse-ord), the word only
        for w in json.load(open(os.path.join(REPO, "data", "words.json"), encoding="utf-8")):
            add("r-" + w["id"], "word", w["display"])
    for i, t in more_texts(ord_):       # Forklar mere: after every text above
        add(i, "sentence", t)
    for i, t in bank_texts(bank) if bank else []:      # the sentence bank: after every other text
        add(i, "bank", t)
    return out


def more_texts(ord_):
    """[(id, text)] for the Danish of every example in the more file that ORD names (ORD.more). No `more` key: []. A key that
    names a file that does not exist stops the run; the newest ord/more.*.js is never picked by name or date."""
    more = ord_.get("more")
    if not more:
        return []
    path = os.path.join(REPO, more)
    if not os.path.isfile(path):
        sys.exit(f"ORD.more names {more}, which does not exist: build_ord.py has not been run, or the data file is stale")
    s = open(path, encoding="utf-8").read()
    try:
        m = json.loads(s[s.index("{"):s.rindex("}") + 1])
    except ValueError as e:
        sys.exit(f"{more} is not readable: {e}")
    out = []
    for iid, e in (m.get("items") or {}).items():
        for n, x in enumerate(e.get("ex") or [], 1):
            if x.get("da"):
                out.append((f"x-{slug(iid)}-{n}", x["da"]))
    return out


def own_phrases():
    """The own phrase items (src "p", own) of the built ord/data.*.js, [] when it has none."""
    f = sorted(glob.glob(os.path.join(REPO, "ord", "data.*.js")))
    if len(f) != 1:
        return []
    return [w for w in read_ord(f[0]).get("own", []) if w.get("src") == "p"]


def digest(name, p, text):
    return hashlib.sha1(json.dumps([name, p["model"], p["voice"], p.get("speed", 1), text],
                                   ensure_ascii=False).encode()).hexdigest()[:10]


def load(path, empty):
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else empty


def save(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")


def left(cfg, usage):
    return {n: p["budget"] - usage.get(n, {}).get(MONTH, 0) for n, p in cfg["providers"].items()}


def spend(usage, name, n):
    usage.setdefault(name, {})[MONTH] = usage.get(name, {}).get(MONTH, 0) + n
    save(USAGE, usage)


class BudgetStop(Exception):
    """The next request would overdraw the provider's month budget: nothing more is sent."""


class Ledger:
    """The month's spending, checked live under one lock before every request. Every TTS take and every speech-to-text call is
    charged at cost(p, text) (retakes included) at once, and a request that would overdraw the budget is refused."""

    def __init__(self, cfg, path=None, month=None):
        self.cfg, self.path, self.month = cfg, path or USAGE, month or MONTH
        self.lock = threading.Lock()
        self.requests = 0

    def left(self, name):
        usage = load(self.path, {})
        return self.cfg["providers"][name]["budget"] - usage.get(name, {}).get(self.month, 0)

    def charge(self, name, amount, stop=None, reserve=0):
        with self.lock:
            if stop is not None and stop.is_set():
                raise BudgetStop("stopped")
            if amount > self.left(name) - reserve:
                raise BudgetStop(f"{name}: {amount} {self.cfg['providers'][name]['unit']} would overdraw the budget "
                                 f"({self.left(name)} left this month" + (f", {reserve} reserved)" if reserve else ")"))
            usage = load(self.path, {})
            usage.setdefault(name, {})[self.month] = usage.get(name, {}).get(self.month, 0) + amount
            save(self.path, usage)
            self.requests += 1


def generate(plan, conf, takes, ledger, tts=None, asr=None, on_result=None, workers=2, reserve=None):
    """Make the recordings of plan ((id, kind, text, variant, speed, provider) jobs). Each request is charged first
    (Ledger.charge). On BudgetStop or any other error (BaseException, a SystemExit from a worker included) the pool is shut
    down with cancel_futures=True, so no queued request is sent; the results already made are still handed to on_result.
    Returns (done, stopped) where stopped is the BudgetStop message or None; any other error is raised after that.
    reserve: {(id, variant): units} a job must leave unspent in its provider's budget."""
    tts, asr = tts or TTS, asr or ASR
    for job in plan:                    # before any charge or request: a fish.audio job needs a free model
        if job[5] == "fish":
            require_free(conf(job[5], job[4]))
    stop = threading.Event()

    def run(job):
        try:
            return make(job)
        except BaseException:           # the worker that fails stops the others before it lets go of its slot
            stop.set()
            raise

    def make(job):
        """Make the recording; with check.takes > 1 (and speech-to-text for the provider) listen to each take and make another
        while words are missing, keeping the take with the fewest missing words."""
        i, kind, t, v, speed, n = job
        p = voiced(conf(n, speed), t)
        c = cost(p, t)
        keep = (reserve or {}).get((i, v), 0)
        best, spent = None, 0
        for _ in range(takes if n in asr else 1):
            try:
                ledger.charge(n, c, stop, keep)
            except BudgetStop:
                if best is not None:                    # a take already paid for is kept, not thrown away
                    break
                raise
            data = tts[n](p, t, p["voice"])
            spent += 1
            miss = []
            if n in asr and takes > 1:
                try:
                    ledger.charge(n, c, stop, keep)     # a speech-to-text call is charged like a take
                except BudgetStop:
                    if best is not None:                # keep the take that was checked; this one is not
                        break
                    return job, data, ["(not checked: budget)"], spent
                miss = missing_words(t, asr[n](p, data))
            if best is None or len(miss) < len(best[1]):
                best = (data, miss)
            if not miss:
                break
        return job, best[0], best[1], spent

    pool = concurrent.futures.ThreadPoolExecutor(max(1, min(workers, len(plan) or 1)))
    futs = [pool.submit(run, job) for job in plan]
    done, handled, stopped, error = [], set(), None, None

    def take(fut):
        if id(fut) in handled or fut.cancelled() or not fut.done():
            return
        handled.add(id(fut))
        e = fut.exception()
        if e is None:
            done.append(fut.result())
            if on_result:
                on_result(fut.result())

    try:
        for fut in concurrent.futures.as_completed(futs):
            e = fut.exception()
            if isinstance(e, BudgetStop):
                raise e
            if e is not None:
                raise e
            take(fut)
    except BudgetStop as e:
        stopped = str(e)
        error = None
    except BaseException as e:      # a SystemExit from a worker too
        error = e
    if stopped or error:
        stop.set()
        pool.shutdown(wait=True, cancel_futures=True)
        for fut in futs:
            take(fut)
    else:
        pool.shutdown(wait=True)
    if error is not None:
        raise error
    return done, stopped


def kind_providers(cfg, kind):
    """The providers kinds.<kind> names, as a list; [] when the kind has none."""
    v = (cfg.get("kinds") or {}).get(kind)
    return [v] if isinstance(v, str) else list(v or [])


def reserved(reserve, name, kind):
    """What a text of this kind must leave unspent: the reserve is for the exam questions."""
    return 0 if kind == "question" else (reserve or {}).get(name, 0)


def pick(cfg, kind, text, budget, reserve=None):
    """The provider for a text: the first of its kind's providers, else of order, with budget for it."""
    for n in kind_providers(cfg, kind) or cfg["order"]:
        p = cfg["providers"][n]
        if (p.get("voice") or p.get("voices")) and cost(p, text) <= budget[n] - reserved(reserve, n, kind):
            return n
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--phrases", default=os.path.join(EXAMS, "pd3-data", "phrases.json"),
                    help="phrases.json; '' to voice only the Ord words and their examples")
    ap.add_argument("--oral", default=os.path.join(EXAMS, "pd3-data", "oral-vocab.json"),
                    help="oral-vocab.json (Mundtlig-ord); '' to leave them out")
    ap.add_argument("--no-reading", action="store_true", help="leave out the reading words (data/words.json)")
    ap.add_argument("--bank", default=BANK, metavar="DIR", help="folder of the sentence bank; missing = no bank")
    ap.add_argument("--bank-only", action="store_true", help="send only bank texts; keep every old recording and entry")
    ap.add_argument("--slow-only", action="store_true", help="send only the missing slow recordings")
    ap.add_argument("--reserve", action="append", default=[], metavar="PROVIDER:N",
                    help="keep N of the provider's month budget for the exam questions (e.g. cartesia:1000)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0, help="generate at most this many texts (in priority order)")
    ap.add_argument("--keep", action="store_true", help="do not remove files whose text is gone")
    ap.add_argument("--only", metavar="PROVIDER", help="use only this provider (the run never falls back to another one)")
    ap.add_argument("--list-voices", metavar="PROVIDER")
    ap.add_argument("--samples", help="comma-separated provider:voice_id pairs to try with --text")
    ap.add_argument("--text", default=SAMPLE_TEXT)
    a = ap.parse_args()
    cfg = json.load(open(CONFIG, encoding="utf-8"))
    reserve = {}
    for r in a.reserve:
        n, _, amount = r.partition(":")
        if n not in cfg["providers"] or not amount.isdigit():
            sys.exit(f"--reserve {r}: expected PROVIDER:N with a provider of src/tts.json")
        reserve[n] = int(amount)
    listed = {k: v for k, v in (cfg.get("kinds") or {}).items() if isinstance(v, list)}    # as in tts.json, before --only
    every = dict(cfg["providers"])
    if a.only:
        if a.only not in cfg["providers"]:
            sys.exit(f"--only {a.only}: not a provider of src/tts.json")
        cfg["providers"] = {a.only: cfg["providers"][a.only]}
        cfg["order"] = [a.only]
        cfg["kinds"] = {k: (a.only if v else v) for k, v in (cfg.get("kinds") or {}).items()}
    if "fish" in cfg["providers"]:          # before the plan, the dry run or any request
        require_free(cfg["providers"]["fish"])
    usage = load(USAGE, {})
    budget = left(cfg, usage)

    if a.list_voices:
        for v in VOICES[a.list_voices](cfg["providers"][a.list_voices]):
            print(f"{v[0]}  {v[1]:>8}  {v[2][:12]:12}  {v[3][:70]}")
        return

    if a.samples:
        pairs = [s.strip().split(":", 1) for s in a.samples.split(",") if s.strip()]
        for n, v in pairs:
            p = cfg["providers"][n]
            print(f"  {n}:{v}  {cost(p, a.text)} {p['unit']} ({budget[n]} left this month)")
        if a.dry_run:
            return
        os.makedirs(SAMPLES, exist_ok=True)
        for n, v in pairs:
            p = cfg["providers"][n]
            data = TTS[n](p, a.text, v)
            spend(usage, n, cost(p, a.text))
            out = os.path.join(SAMPLES, f"{n}-{slug(v)}.mp3")
            open(out, "wb").write(data)
            print("  " + os.path.relpath(out, REPO))
        return

    items = texts(a.phrases, a.oral, not a.no_reading, a.bank)
    man = load(MANIFEST, {"items": {}})
    old = {"": man.get("items", {}), "slow": man.get("slow", {})}
    slow = cfg.get("slow") or {}
    slow_texts = set()          # slow.of: "phrases" = every phrase of phrases.json (the Fraser phrases)
    if slow.get("of") == "phrases" and a.phrases:
        slow_texts = {p["da"].strip() for p in json.load(open(a.phrases, encoding="utf-8"))["phrases"].values()}
    slow_texts |= {w["da"].strip() for w in own_phrases()}      # the owner's own phrases get the slow recording too
    variants = [("", None)] + ([("slow", slow["speed"])] if slow.get("speed") else [])

    def conf(n, speed):
        p = cfg["providers"][n]
        return {**p, "speed": speed} if speed else p

    def fresh(e, t, kind, speed):
        # a kind with a list of providers keeps a recording of any of them, also in an --only run of another one
        wanted = listed.get(kind) or kind_providers(cfg, kind)
        p = e and (every if kind in listed else cfg["providers"]).get(e.get("provider"))
        if not p or e.get("model") not in [p["model"]] + p.get("keep_models", []):
            return False
        now = {**p, "speed": speed} if speed else p
        return (e["hash"] == digest(e["provider"], voiced({**now, "model": e["model"]}, t), t)
                and (not wanted or e["provider"] in wanted) and os.path.exists(os.path.join(REPO, e["file"])))

    keep, todo, stuck, total = {"": {}, "slow": {}}, [], [], 0
    for v, speed in variants:
        for i, kind, t in items:
            if v == "slow" and t not in slow_texts:
                continue
            total += 1
            if fresh(old[v].get(t), t, kind, speed):
                keep[v][t] = old[v][t]
            else:
                todo.append((i, kind, t, v, speed))
    if a.bank_only:             # filter what is sent, never items: the manifest and the clean-up are made from items
        todo = [x for x in todo if x[1] == "bank"]
    if a.slow_only:
        todo = [x for x in todo if x[3] == "slow" and x[2] not in old["slow"]]      # never re-record one that has a file
    if a.limit:
        todo = todo[:a.limit]
    plan, b, hold = [], dict(budget), {}
    for i, kind, t, v, speed in todo:
        n = pick(cfg, kind, t, b, reserve)
        if n is None:
            stuck.append((i, kind, t, v))
            continue
        b[n] -= cost(cfg["providers"][n], t)
        hold[(i, v)] = reserved(reserve, n, kind)
        plan.append((i, kind, t, v, speed, n))

    print(f"{total} recordings ({len(items)} texts, {total - len(items)} slow): {sum(map(len, keep.values()))} up to date, "
          f"{len(plan)} to generate, {len(stuck)} without a provider")
    for n, p in cfg["providers"].items():
        use = sum(cost(p, t) for *_, t, _v, _s, m in [(x[0], x[1], x[2], x[3], x[4], x[5]) for x in plan] if m == n)
        print(f"  {n:9} {p['model']:13} voice {p.get('voice') or '(none)':34} "
              f"budget left {budget[n]:>6} {p['unit']}, this run {use:>5}, after {budget[n] - use:>6}"
              + (f", of it {reserve[n]} reserved for questions" if reserve.get(n) else ""))
    tk = (cfg.get("check") or {}).get("takes", 1)
    for n, p in cfg["providers"].items():
        mine = [x for x in plan if x[5] == n]
        if mine:
            once = sum(cost(p, x[2]) for x in mine) * (2 if tk > 1 and n in ASR else 1)
            print(f"  {n:9} each text is charged per take and per speech-to-text check: {once} {p['unit']} if every text passes the "
                  f"first take, at most {once * tk if tk > 1 else once} with retakes; a request that would overdraw the budget is not sent")
    if a.dry_run:
        for i, kind, t, v, speed, n in plan:
            print(f"  {n:9} {cost(cfg['providers'][n], t):4}  {(v or 'normal'):6}  {i:28}  {t}")
        for i, kind, t, v in stuck:
            print(f"  {'-':9} {'':4}  {(v or 'normal'):6}  {i:28}  {t}   (no provider with a voice and budget)")
        return

    new = {"": dict(keep[""]), "slow": dict(keep["slow"])}

    def snapshot():
        return {"v": 2, "items": {**old[""], **new[""]}, "slow": {**old["slow"], **new["slow"]}}

    takes = (cfg.get("check") or {}).get("takes", 1)
    ledger = Ledger(cfg)
    counter = [0]

    def on_result(res):
        (i, kind, t, v, speed, n), data, miss, spent = res
        p = voiced(conf(n, speed), t)
        h = digest(n, p, t)
        if len(data) < 1000:
            sys.exit(f"suspiciously small audio for {t!r}: {len(data)} bytes")
        name = f"{slug(i)}{'.' + v if v else ''}.{h}.mp3"
        open(os.path.join(OUT, name), "wb").write(data)
        e = {"id": i, "kind": kind, "provider": n, "model": p["model"], "voice": p["voice"],
             "file": f"audio/ord/{name}", "hash": h, "cost": cost(p, t)}
        if v:
            e["speed"] = speed
        new[v][t] = e
        counter[0] += 1
        print(f"  {counter[0]}/{len(plan)}  {n:9} {(v or 'normal'):6} {len(data) // 1024:3} KB  {t}"
              + (f"  ({spent} takes)" if spent > 1 else "") + (f"  NOT HEARD: {miss}" if miss else ""), flush=True)
        save(MANIFEST, snapshot())      # a stopped run keeps what it paid for

    try:
        _, stopped = generate(plan, conf, takes, ledger, on_result=on_result, workers=cfg.get("concurrency", 2),
                              reserve=hold)
    finally:
        save(MANIFEST, snapshot())
    if stopped:
        print(f"stopped, nothing more sent: {stopped}")
        for n in cfg["providers"]:
            print(f"  {n}: {ledger.left(n)} {cfg['providers'][n]['unit']} left this month")

    # recordings not handled this run (--limit, or no budget) keep their old entry while its file is there
    for v in new:
        for _, _, t in items:
            if t not in new[v] and t in old[v] and os.path.exists(os.path.join(REPO, old[v][t]["file"])):
                new[v][t] = old[v][t]
    out = {"v": 2, "items": new[""]}
    if new["slow"]:
        out["slow"] = new["slow"]
    if a.bank_only:             # entries of texts this checkout does not list stay too
        out["items"] = {**old[""], **out["items"]}
        if old["slow"]:
            out["slow"] = {**old["slow"], **out.get("slow", {})}
    save(MANIFEST, out)
    if not a.keep and not a.bank_only:
        live = {os.path.basename(e["file"]) for m in new.values() for e in m.values()}
        for f in glob.glob(os.path.join(OUT, "*.mp3")):
            if os.path.basename(f) not in live:
                os.remove(f)
                print("  removed " + os.path.relpath(f, REPO))
    if stuck:
        print(f"{len(stuck)} texts left without audio: add budget or a voice, then run again")


if __name__ == "__main__":
    main()
