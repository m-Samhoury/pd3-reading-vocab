"""Natural Danish voice files for the Ord & Fraser page, made with text-to-speech APIs (fish.audio, then Cartesia).

Texts (in this order, the priority order, which follows the Ord & Fraser plan's daily queue):
  0. the owner's own words and phrases ("own" in ord/data.*.js, PD3-22), first; their phrases also get the slow recording
  1. every word of ord/data.*.js (its "da", e.g. "en weekend", kind "word"), its example sentence (ex.da, kind "sentence"),
     the example sentences of its real senses (Hvilken betydning?) and any other text build_ord.spoken_texts lists
  2. every other phrase of pd3-data/phrases.json in the PD3 project (PD3_EXAMS, or --phrases; kind "sentence")
  3. the oral-topic words of pd3-data/oral-vocab.json, topic by topic: each word ("da") and its model-answer sentence (--oral)
  4. the reading words of data/words.json ("display"; --no-reading leaves them out)
Each text is voiced once, even when several words share it.

Settings: src/tts.json
  providers.<name>: model, voice, speed, bitrate, monthly free budget (and its unit: bytes or chars), key env var and key file
  order:            providers to try, first to last; a provider whose month budget would be overdrawn is skipped
  kinds.<kind>:     optional provider for all texts of that kind (one voice for words, one for sentences)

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

API keys come from the env var or key file named in src/tts.json (FISH_API_KEY / ~/.config/fish-audio/key,
CARTESIA_API_KEY / ~/.config/cartesia/key) and are never printed.

  python3 src/scripts/build_tts.py --dry-run                     # what would be sent, by which provider, and the cost
  python3 src/scripts/build_tts.py                               # generate what is missing
  python3 src/scripts/build_tts.py --list-voices fish            # Danish voices of a provider
  python3 src/scripts/build_tts.py --samples fish:ID1,cartesia:ID2 [--text T]   # work/tts-samples/ (not committed)
"""
import argparse, concurrent.futures, datetime, difflib, glob, hashlib, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request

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


def fish_tts(p, text, voice):
    if not p["model"].endswith("-free") and not p.get("allow_paid"):
        sys.exit(f"refusing paid fish.audio model {p['model']!r}: set a -free model in src/tts.json")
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


def texts(phrases_path, oral_path=None, reading=False):
    """[(id, kind, text)] in priority order, each text once."""
    f = sorted(glob.glob(os.path.join(REPO, "ord", "data.*.js")))
    if len(f) != 1:
        sys.exit(f"expected one ord/data.*.js, found {len(f)}")
    s = open(f[0], encoding="utf-8").read()
    ord_ = json.loads(s[s.index("{"):s.rindex("}") + 1])
    out, seen = [], set()

    def add(i, kind, t):
        t = t.strip()
        if t and t not in seen:
            seen.add(t)
            out.append((i, kind, t))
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
    return out


def own_phrases():
    """The own phrase items (src "p", own) of the built ord/data.*.js, [] when it has none."""
    f = sorted(glob.glob(os.path.join(REPO, "ord", "data.*.js")))
    if len(f) != 1:
        return []
    s = open(f[0], encoding="utf-8").read()
    return [w for w in json.loads(s[s.index("{"):s.rindex("}") + 1]).get("own", []) if w.get("src") == "p"]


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


def pick(cfg, kind, text, budget):
    """The provider for a text: its kind's provider if set, else the first in order with budget for it."""
    names = [cfg["kinds"][kind]] if cfg.get("kinds", {}).get(kind) else cfg["order"]
    for n in names:
        p = cfg["providers"][n]
        if p.get("voice") and cost(p, text) <= budget[n]:
            return n
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--phrases", default=os.path.join(EXAMS, "pd3-data", "phrases.json"),
                    help="phrases.json; '' to voice only the Ord words and their examples")
    ap.add_argument("--oral", default=os.path.join(EXAMS, "pd3-data", "oral-vocab.json"),
                    help="oral-vocab.json (Mundtlig-ord); '' to leave them out")
    ap.add_argument("--no-reading", action="store_true", help="leave out the reading words (data/words.json)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0, help="generate at most this many texts (in priority order)")
    ap.add_argument("--keep", action="store_true", help="do not remove files whose text is gone")
    ap.add_argument("--list-voices", metavar="PROVIDER")
    ap.add_argument("--samples", help="comma-separated provider:voice_id pairs to try with --text")
    ap.add_argument("--text", default=SAMPLE_TEXT)
    a = ap.parse_args()
    cfg = json.load(open(CONFIG, encoding="utf-8"))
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

    items = texts(a.phrases, a.oral, not a.no_reading)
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
        p = e and cfg["providers"].get(e.get("provider"))
        if not p or e.get("model") not in [p["model"]] + p.get("keep_models", []):
            return False
        wanted = cfg.get("kinds", {}).get(kind)
        return (e["hash"] == digest(e["provider"], {**conf(e["provider"], speed), "model": e["model"]}, t)
                and (not wanted or wanted == e["provider"]) and os.path.exists(os.path.join(REPO, e["file"])))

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
    if a.limit:
        todo = todo[:a.limit]
    plan, b = [], dict(budget)
    for i, kind, t, v, speed in todo:
        n = pick(cfg, kind, t, b)
        if n is None:
            stuck.append((i, kind, t, v))
            continue
        b[n] -= cost(cfg["providers"][n], t)
        plan.append((i, kind, t, v, speed, n))

    print(f"{total} recordings ({len(items)} texts, {total - len(items)} slow): {sum(map(len, keep.values()))} up to date, "
          f"{len(plan)} to generate, {len(stuck)} without a provider")
    for n, p in cfg["providers"].items():
        use = sum(cost(p, t) for *_, t, _v, _s, m in [(x[0], x[1], x[2], x[3], x[4], x[5]) for x in plan] if m == n)
        print(f"  {n:9} {p['model']:13} voice {p.get('voice') or '(none)':34} "
              f"budget left {budget[n]:>6} {p['unit']}, this run {use:>5}, after {budget[n] - use:>6}")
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

    def run(job):
        """Make the recording; with check.takes > 1 (and speech-to-text for the provider) listen to each take and make
        another while words are missing, keeping the take with the fewest missing words."""
        i, kind, t, v, speed, n = job
        p = conf(n, speed)
        best, spent = None, 0
        for _ in range(takes if n in ASR else 1):
            data = TTS[n](p, t, p["voice"])
            spent += 1
            miss = missing_words(t, ASR[n](p, data)) if n in ASR and takes > 1 else []
            if best is None or len(miss) < len(best[1]):
                best = (data, miss)
            if not miss:
                break
        return job, best[0], best[1], spent
    workers = min(cfg.get("concurrency", 2), max(1, len(plan)))
    with concurrent.futures.ThreadPoolExecutor(workers) as pool:
        for k, ((i, kind, t, v, speed, n), data, miss, spent) in enumerate(pool.map(run, plan), 1):
            p = conf(n, speed)
            h = digest(n, p, t)
            if len(data) < 1000:
                sys.exit(f"suspiciously small audio for {t!r}: {len(data)} bytes")
            spend(usage, n, cost(p, t) * spent)
            name = f"{slug(i)}{'.' + v if v else ''}.{h}.mp3"
            open(os.path.join(OUT, name), "wb").write(data)
            e = {"id": i, "kind": kind, "provider": n, "model": p["model"], "voice": p["voice"],
                 "file": f"audio/ord/{name}", "hash": h, "cost": cost(p, t)}
            if v:
                e["speed"] = speed
            new[v][t] = e
            print(f"  {k}/{len(plan)}  {n:9} {(v or 'normal'):6} {len(data) // 1024:3} KB  {t}"
                  + (f"  ({spent} takes)" if spent > 1 else "") + (f"  NOT HEARD: {miss}" if miss else ""), flush=True)
            save(MANIFEST, snapshot())      # a stopped run keeps what it paid for

    # recordings not handled this run (--limit, or no budget) keep their old entry while its file is there
    for v in new:
        for _, _, t in items:
            if t not in new[v] and t in old[v] and os.path.exists(os.path.join(REPO, old[v][t]["file"])):
                new[v][t] = old[v][t]
    out = {"v": 2, "items": new[""]}
    if new["slow"]:
        out["slow"] = new["slow"]
    save(MANIFEST, out)
    if not a.keep:
        live = {os.path.basename(e["file"]) for m in new.values() for e in m.values()}
        for f in glob.glob(os.path.join(OUT, "*.mp3")):
            if os.path.basename(f) not in live:
                os.remove(f)
                print("  removed " + os.path.relpath(f, REPO))
    if stuck:
        print(f"{len(stuck)} texts left without audio: add budget or a voice, then run again")


if __name__ == "__main__":
    main()
