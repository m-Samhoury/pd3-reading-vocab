"""Render the HTML pages. The shared data, CSS and JS go to content-hashed files in assets/ (cached by the browser
across pages); each page only inlines its own styles and markup. The files are plain <script src> / <link> tags,
so the pages still open from disk.

  render.py            → public site in the repo root (no DDO wording)
  render.py --private  → private/ (git-ignored): same pages plus DDO's own definitions, with a citation
"""
import glob, hashlib, json, os, re, sys, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build as B          # noqa: E402
import build_t23           # noqa: E402
import check_drills        # noqa: E402
from paths import EXAMS    # noqa: E402

ROOT = B.ROOT
TPL = os.path.join(B.SRC, "templates")
OUT = ROOT


def ord_ids(out):
    """The ids of every Ord & Fraser item, as a JS string with spaces between them, for the ring on I dag: that page must not
    load the big ord/data.<hash>.js. Read from the built file, so a render after build_ord.py keeps the two in step."""
    hits = glob.glob(os.path.join(out, "ord", "data.*.js"))
    if len(hits) != 1:               # none: I dag shows no ring; more than one: main() stops with an error
        return '""'
    text = open(hits[0], encoding="utf-8").read()
    data = json.loads(text[text.index("{"):text.rindex("}") + 1])
    ids = [x["id"] for key in ("own", "words", "phrases", "oral", "reading") for x in data.get(key, []) if not x.get("bk")]
    bad = [i for i in ids if not i or re.search(r"[\s<\\]", i)]
    if bad or len(set(ids)) != len(ids):
        raise SystemExit(f"ord/data.*.js: ids with a space, < or \\, or used twice: {bad[:5]}")
    return json.dumps(" ".join(ids), ensure_ascii=False)


def l3_items(words):
    """Real L3 items with the answer mapped to a word id (used for gap-fill questions)."""
    seg = json.load(open(os.path.join(B.WORK, "segments.json"), encoding="utf-8"))
    items = []
    for exam in B.EXAM_ORDER:
        for it in seg[exam]["L3"]["items"]:
            if it["n"] == 0 or not it.get("gap_sentence") or it["gap_sentence"].count("____") != 1:
                continue
            ans = it["answer_word"].lower()
            best, best_len = None, 0
            for w in words:
                for f in w.get("forms") or [w["lemma"]]:
                    f = f.lower()
                    if f and re.search(r"(?<![\wæøå])" + re.escape(f) + r"(?![\wæøå])", ans) and len(f) > best_len:
                        best, best_len = w["id"], len(f)
            sent = re.sub(r"\s+", " ", it["gap_sentence"]).strip()
            items.append({"exam": exam, "n": it["n"], "gap_sentence": sent, "options": it["options"],
                          "answer": it["answer"], "answer_word": it["answer_word"], "word_id": best})
    return items


def load_json(path):
    try:
        return json.load(open(path, encoding="utf-8"))
    except FileNotFoundError:
        print(f"note: {path} not found – rebuilding without it")
        return {}


def exam_texts():
    """every exam's text, letters only – to tell sentences copied from the exams from ones written for this tool"""
    seg = load_json(os.path.join(B.WORK, "segments.json"))
    def walk(x):
        if isinstance(x, str):
            yield x
        elif isinstance(x, (dict, list)):
            for v in (x.values() if isinstance(x, dict) else x):
                yield from walk(v)
    return {e: letters(" ".join(walk(seg[e]))) for e in seg}


def letters(s):
    return re.sub(r"[^a-zæøå0-9]", "", s.lower())


def exam_of(sentence, texts):
    """the exam a sentence is copied from word for word, else None"""
    k = letters(sentence or "")
    return next((e for e in B.EXAM_ORDER if k and k in texts.get(e, "")), None)


def coach_index():
    """Guidet læring's words, groups and constructions ("Med: …"), so the find bar on every page can say where a word is taught.
    Read from the local PD3 project (PD3_EXAMS); without it the bar searches the study sheet only."""
    try:
        cards = json.load(open(os.path.join(EXAMS, "pd3-data", "vocab.json"), encoding="utf-8"))["cards"]
        tips = json.load(open(os.path.join(EXAMS, "pd3-data", "tips.json"), encoding="utf-8"))
        tpl = open(os.path.join(EXAMS, ".claude", "skills", "pd3-coach", "app", "assisted-learning.html"), encoding="utf-8").read()
        groups = json.loads(re.sub(r",\s*}$", "}", re.search(r"const GROUPS = (\{.*?\n\});", tpl, re.S).group(1)))
    except (OSError, AttributeError, ValueError) as e:
        print(f"note: no Guidet læring deck ({e}) – the find bar searches the study sheet only")
        return None
    wtype = lambda c: (re.match(r"(SUB/PRÆP|SUB/ADV|SUB|ADV|KOO|PRÆP)\b", c.get("note") or "") or [None])[0]
    return {"cards": [[cid, c["word"], c["meaning"], c["group"], wtype(c), tips.get(cid, {}).get("prep")] for cid, c in cards.items()], "groups": groups}


def dictionary_info(w, ddo_e, wikt, private):
    """grammar facts and links per word; DDO's wording only in the private build"""
    d = ddo_e.get(w["id"], {})
    q = w["ddo"]["query"]
    info = {"ddo_url": d.get("url") or "https://ordnet.dk/ddo/ordbog?query=" + urllib.parse.quote(q),
            "ordbogen_url": "https://www.ordbogen.com/da/search/classic?query=" + urllib.parse.quote(q) + "&dictionaryId=ordbogen-daen"}
    if d.get("same_class"):
        # DDO's tables list the inflected forms; show the headword first (en virksomhed · virksomheden …)
        forms = [[w["lemma"]] + fs for fs in d.get("forms", [])]
        info.update({"gender": d.get("gender"), "inflection": d.get("inflection", ""), "forms": forms,
                     "invariable": not d.get("inflection")})
    if d.get("infl_from"):            # bøjning from the related DDO headword (kvalificeret → kvalificere)
        # the related headword leads its own forms (tidlig · tidligt · tidlige | tidligere · tidligst)
        fs = d["forms"] if d.get("participle") else [list(dict.fromkeys(([d["infl_from"]] if not i else []) + x)) for i, x in enumerate(d["forms"])]
        info.update({"inflection": d["inflection"], "forms": fs, "infl_from": d["infl_from"], "participle": bool(d.get("participle"))})
    if d.get("invariable"):
        info["invariable"] = True
    if d.get("grammar"):
        info["grammar"] = d["grammar"]
    if w["id"] in wikt:
        info["en"] = wikt[w["id"]]["glosses"]
        info["en_url"] = wikt[w["id"]]["url"]
    if private and d.get("senses"):
        info["ddo_head"] = d["head"]
        info["ddo_senses"] = d["senses"]
    return info


def main(private=False):
    drills = check_drills.load()          # PD3-55: before anything is written, so a broken question changes nothing
    words = json.load(open(os.path.join(ROOT, "data", "words.json"), encoding="utf-8"))
    ddo_e = load_json(os.path.join(B.WORK, "ddo_entries.json"))
    wikt = load_json(os.path.join(B.WORK, "wiktionary.json"))
    groups = json.load(open(os.path.join(ROOT, "data", "groups.json"), encoding="utf-8"))
    texts = exam_texts()
    slim = []
    for w in words:                                    # drop build-only fields to keep files small
        x = {k: v for k, v in w.items() if k not in ("occurrences", "ddo")}
        x["frequency"] = {k: v for k, v in w["frequency"].items()}
        x["dict"] = dictionary_info(w, ddo_e, wikt, private)
        x["senses"] = [dict(se, ex_exam=exam_of(se["example_da"], texts)) for se in w["senses"]]
        if w.get("word_order"):
            x["word_order"] = dict(w["word_order"], ex_exam=exam_of(w["word_order"].get("example_da"), texts))
        slim.append(x)
    meta = {
        "exams": B.EXAM_ORDER,
        "exam_labels": [f"{e} = {B.EXAM_LABEL[e]}" for e in B.EXAM_ORDER],
        "thresholds": f"Tier 2: {build_t23.TIER2_RULE}. Tier 3: {build_t23.TIER3_RULE}.",
        "l3_items": l3_items(words),
        "footer": "Source: Prøve i Dansk 3, Læseforståelse 1–3, Nov 2022 – May 2024 (SIRI). Text marked AI was written by AI "
                  "(Claude) for this study tool, following Den Danske Ordbog (ordnet.dk) and the exams. Progress is stored only in this browser.",
        "private": private,
    }
    data = json.dumps({"words": slim, "groups": [g for g in groups if g["words"]], "meta": meta, "coach": coach_index()},
                      ensure_ascii=False, separators=(",", ":"))
    data = data.replace("</", "<\\/")
    css = open(os.path.join(TPL, "common.css"), encoding="utf-8").read()
    js = open(os.path.join(TPL, "i18n.js"), encoding="utf-8").read() + "\n" + open(os.path.join(TPL, "common.js"), encoding="utf-8").read() \
        + "\n" + open(os.path.join(TPL, "find.js"), encoding="utf-8").read() \
        + "\n" + open(os.path.join(TPL, "sync.js"), encoding="utf-8").read() + "\n" + open(os.path.join(TPL, "syncui.js"), encoding="utf-8").read()
    out = os.path.join(ROOT, "private") if private else OUT
    assets = os.path.join(out, "assets")
    os.makedirs(assets, exist_ok=True)
    for pat in ("pd3-data.*.js", "common.*.css", "common.*.js", "qrcode.*.js", "lektier.*.js", "lektier-stats.*.js", "drills-*.js"):      # drop the previous build's hashed files
        for old in glob.glob(os.path.join(assets, pat)):
            os.remove(old)
    # the QR library (vendored, MIT) is a hashed file of its own; the bundle loads it only when the sync popup shows a code
    qr = open(os.path.join(HERE, "..", "vendor", "qrcode.js"), encoding="utf-8").read()
    qr_name = f"qrcode.{hashlib.sha1(qr.encode('utf-8')).hexdigest()[:10]}.js"
    with open(os.path.join(assets, qr_name), "w", encoding="utf-8") as f:
        f.write(qr)
    js = js.replace("{{QR_SRC}}", "assets/" + qr_name)
    # Guidet læring's sync button (the page comes from the data project): a file with a fixed name, so its template can load it
    rules = css[css.index("/* sync popup (syncui.js)"):]
    end = "@media print { .syncpop, .syncnote { display: none; } }"
    rules = rules[:rules.index(end) + len(end)]
    # the tabs (.pick) are not in the block Guidet læring pasted from common.css
    rules = "\n".join(re.findall(r"^\.pick[ .:\[].*?\}\s*$", css, re.M | re.S)) + "\n" + rules
    read = lambda name: open(os.path.join(TPL, name), encoding="utf-8").read()
    guidet = "\n".join([read("guidet-sync-shim.js").replace("{{CSS}}", json.dumps(rules, ensure_ascii=False)), read("sync.js"), read("syncui.js")])
    with open(os.path.join(assets, "guidet-sync.js"), "w", encoding="utf-8") as f:
        f.write(guidet.replace("{{QR_SRC}}", "assets/" + qr_name))
    files = {"pd3-data": f"window.PD3_RAW={data};\n", "common-css": css, "common-js": js}
    names = {}
    for key, text in files.items():
        ext = "css" if key == "common-css" else "js"
        stem = "common" if key != "pd3-data" else "pd3-data"
        h = hashlib.sha1(text.encode("utf-8")).hexdigest()[:10]
        names[key] = f"{stem}.{h}.{ext}"
        with open(os.path.join(assets, names[key]), "w", encoding="utf-8") as f:
            f.write(text)
    # Lektier's client (PD3-39): a file of its own, so only the pages that show homework load it
    lektier = open(os.path.join(TPL, "lektier-client.js"), encoding="utf-8").read()
    lektier_name = f"lektier.{hashlib.sha1(lektier.encode('utf-8')).hexdigest()[:10]}.js"
    with open(os.path.join(assets, lektier_name), "w", encoding="utf-8") as f:
        f.write(lektier)
    # PD3-61: the learner's mistakes, one view for both Lektier pages
    stats = open(os.path.join(TPL, "lektier-stats.js"), encoding="utf-8").read()
    stats_name = f"lektier-stats.{hashlib.sha1(stats.encode('utf-8')).hexdigest()[:10]}.js"
    with open(os.path.join(assets, stats_name), "w", encoding="utf-8") as f:
        f.write(stats)
    # the drill library (PD3-55): one file per mistake type, loaded by the teacher's page only when the type is opened
    drill_files = {}
    for t in check_drills.TYPES:
        qs = [q for q in drills if q["type"] == t]
        text = f"(window.PD3_DRILLS = window.PD3_DRILLS || {{}})[{t}] = " + json.dumps(qs, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"
        name = f"drills-{t}.{hashlib.sha1(text.encode('utf-8')).hexdigest()[:10]}.js"
        with open(os.path.join(assets, name), "w", encoding="utf-8") as f:
            f.write(text)
        drill_files[t] = {"src": "assets/" + name, "n": len(qs)}
    ids = ord_ids(out)
    ord_data = glob.glob(os.path.join(out, "ord", "data.*.js"))       # lektier.html loads it only for the copy panel
    ord_data = "ord/" + os.path.basename(ord_data[0]) if len(ord_data) == 1 else ""
    for src, dst in (("study.html", "study-sheet.html"), ("flash.html", "flashcards.html"), ("index.html", "index.html"),
                     ("praesentation.html", "praesentation.html"),
                     ("lektier.html", "lektier.html"), ("lektier-laerer.html", "lektier-laerer.html")):
        html = open(os.path.join(TPL, src), encoding="utf-8").read()
        html = html.replace("{{CSS_HREF}}", "assets/" + names["common-css"]) \
            .replace("{{DATA_SRC}}", "assets/" + names["pd3-data"]).replace("{{JS_SRC}}", "assets/" + names["common-js"]) \
            .replace("{{ORD_IDS}}", ids).replace("{{LEKTIER_SRC}}", "assets/" + lektier_name).replace("{{ORD_SRC}}", ord_data).replace("{{STATS_SRC}}", "assets/" + stats_name)\
            .replace("{{DRILLS}}", json.dumps(drill_files, separators=(",", ":")))
        open(os.path.join(out, dst), "w", encoding="utf-8").write(html)
        print(f"{dst}: {len(html.encode('utf-8')) / 1024:.0f} KB")
    if not private:      # Ord & Fraser: needs ord/data.<hash>.js from build_ord.py
        hits = glob.glob(os.path.join(out, "ord", "data.*.js"))
        if len(hits) > 1:
            raise SystemExit("more than one ord/data.*.js: run src/scripts/build_ord.py (it removes the old ones)")
        alts = glob.glob(os.path.join(out, "ord", "choices.*.js"))     # PD3-24: the close choices, loaded after the page has opened
        if len(alts) > 1:
            raise SystemExit("more than one ord/choices.*.js: run src/scripts/build_ord.py (it removes the old ones)")
        alt_src = "ord/" + os.path.basename(alts[0]) if alts else ""
        pics = glob.glob(os.path.join(out, "ord", "pics.*.js"))        # PD3-32: the pictures of Vælg billedet, loaded the same way
        if len(pics) > 1:
            raise SystemExit("more than one ord/pics.*.js: run src/scripts/build_ord.py (it removes the old ones)")
        pics_src = "ord/" + os.path.basename(pics[0]) if pics else ""
        if hits:
            html = open(os.path.join(TPL, "ord-fraser.html"), encoding="utf-8").read()
            html = html.replace("{{CSS_HREF}}", "assets/" + names["common-css"]) \
                .replace("{{DATA_SRC}}", "assets/" + names["pd3-data"]).replace("{{JS_SRC}}", "assets/" + names["common-js"]) \
                .replace("{{ORD_SRC}}", "ord/" + os.path.basename(hits[0])) \
                .replace("{{LEKTIER_SRC}}", "assets/" + lektier_name).replace("{{ORD_ALT_SRC}}", alt_src).replace("{{ORD_PICS_SRC}}", pics_src)
            open(os.path.join(out, "ord-fraser.html"), "w", encoding="utf-8").write(html)
            print(f"ord-fraser.html: {len(html.encode('utf-8')) / 1024:.0f} KB")
        else:
            print("note: ord/data.*.js missing: run src/scripts/build_ord.py (ord-fraser.html not written)")
    print("assets: " + ", ".join(f"{n} {os.path.getsize(os.path.join(assets, n)) / 1024:.0f} KB" for n in [*names.values(), qr_name, lektier_name, stats_name]))
    mapped = sum(1 for i in meta["l3_items"] if i["word_id"])
    print(f"L3 items: {len(meta['l3_items'])}, mapped to words: {mapped}")


if __name__ == "__main__":
    main(private="--private" in sys.argv)
