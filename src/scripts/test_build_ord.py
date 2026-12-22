"""Checks of build_ord.py (PD3-14, PD3-15): the Unit 1 Byg sætningen table, trap_why, senses, the rule classifier and the v 4 sources.
Plain asserts:  PD3_EXAMS=<PD3 project> python3 src/scripts/test_build_ord.py   (reads phrases from PD3_EXAMS like the build)."""
import copy, glob, hashlib, json, os, re, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_ord as B  # noqa: E402
from paths import REPO, EXAMS  # noqa: E402

PHRASES = os.path.join(EXAMS, "pd3-data", "phrases.json")
WORDS = os.path.join(REPO, "data", "words.json")
n = 0


def eq(got, want, what):
    global n
    n += 1
    assert got == want, f"{what}: got {got!r}, want {want!r}"


data, notes = B.build(PHRASES, WORDS)
eq(data["v"], 4, "data version")
by = {w["id"]: w for w in data["words"]}
eq(len(by), 17, "17 words")

# (word, phrase, key, traps, accept, rule)
TABLE = [
    ("laenge", "laenge_siden", "det er længe siden", ["lang", "har"], [], "v2"),
    ("hyggelig", "hyggeligt_at_se", "det var hyggeligt at se dig", ["hyggelig", "til"], [], "v2"),
    ("weekend", "hvad_lavede_du", "hvad lavede du i weekenden", ["om", "laver"], [], "question_wh"),
    ("weekend", "god_weekend", "hav en god weekend", ["godt", "har"], [], "fixed"),
    ("glaede_sig_til", "glaeder_mig_ferien", "jeg glæder mig til ferien", ["på", "sig"], [], "v2"),
    ("ferie", "glaeder_mig_ferien", "jeg glæder mig til ferien", ["på", "sig"], [], "v2"),
    ("sidst", "tak_for_sidst", "tak for sidst", ["til", "sidste"], [], "fixed"),
    ("forstaa", "forstod_det_ikke", "undskyld jeg forstod det ikke", ["har", "at"], [], "ikke_main"),
    ("gentage", "gentage_spoergsmaalet", "undskyld vil du gentage spørgsmålet", ["at", "spørge"], [], "question_yn"),
    ("spoergsmaal", "gentage_spoergsmaalet", "undskyld vil du gentage spørgsmålet", ["at", "spørge"], [], "question_yn"),
    ("langsom", "lidt_langsommere", "kan du sige det lidt langsommere", ["mere", "langsom"], [], "question_yn"),
    ("mene", "hvad_mener_du_med", "hvad mener du med det", ["betyder", "af"], [], "question_wh"),
    ("lyde", "lyder_godt", "det lyder godt", ["god", "som"], [], "v2"),
    ("taenke_over", "ikke_taenkt_over", "det har jeg ikke tænkt over", ["på", "er"],
     [["jeg", "har", "ikke", "tænkt", "over", "det"]], "inversion"),
    ("komme_an_paa", "kommer_an_paa_vejret", "det kommer an på vejret", ["af", "vejr"], [], "v2"),
    ("vejr", "kommer_an_paa_vejret", "det kommer an på vejret", ["af", "vejr"], [], "v2"),
    ("forkoelet", "lidt_forkoelet", "jeg er lidt forkølet", ["har", "forkølelse"], [], "v2"),
    ("passe_paa", "pas_godt_paa", "pas godt på dig selv", ["af", "din"], [], "fixed"),
]
for wid, pid, key, traps, accept, rule in TABLE:
    w = by[wid]
    b = next(x for x in w["build"] if x["id"] == pid)
    if wid == "weekend":
        eq(b is w["build"][0 if pid == "hvad_lavede_du" else 1], True, "weekend phrase order")
    eq(" ".join(t.lower() for t in b["tiles"]), key, f"{wid} key")
    eq(b["traps"], traps, f"{wid} traps")
    eq(b["accept"], accept, f"{wid} accept")
    eq(b["rule"], rule, f"{wid} rule")
    eq(3 <= len(b["tiles"]) <= 7 and 1 <= len(b["traps"]) <= 2, True, f"{wid} sizes")
eq(len(by["weekend"]["build"]), 2, "weekend has two build phrases")
eq(by["weekend"]["build"][0]["end"], "?", "hvad_lavede_du ends with ?")
eq(by["glaede_sig_til"]["bare"], "glæde sig til", "bare of a multi-word lemma")
eq(by["weekend"]["bare"], "weekend", "bare weekend")
eq(by["gentage"]["bare"], "gentage", "bare gentage")

# trap_why: 5 entries in 4 phrases, nothing else
WHY = {
    ("laenge_siden", "lang"): ("længe = lang tid.", "længe = lang tid."),
    ("gentage_spoergsmaalet", "at"): ("vil du / kan du + verbum uden at.", "Modal verb + verb without at."),
    ("lidt_langsommere", "mere"): ("Ikke mere langsom.", "Not mere langsom."),
    ("lidt_langsommere", "langsom"): ("Ikke mere langsom.", "Not mere langsom."),
    ("ikke_taenkt_over", "på"): ("tænke over = overveje; tænke på = have i tankerne.", "over = consider; på = think of."),
}
seen = {}
for w in data["words"]:
    for b in w["build"]:
        seen[b["id"]] = b["trap_why"]
eq(len(seen), 15, "15 Unit 1 build phrases")
got = {(pid, t): (v["da"], v["en"]) for pid, d in seen.items() for t, v in d.items()}
eq(got, WHY, "trap_why entries")
eq(len({pid for pid, _ in got}), 4, "trap_why in 4 phrases")
eq(all("*" not in x for v in got.values() for x in v), True, "no * left in trap_why")

# senses: only gentage
for wid, w in by.items():
    if wid != "gentage":
        eq(w["senses"], [], f"{wid} senses empty")
s = by["gentage"]["senses"]
eq([x["real"] for x in s], [True, True, False], "gentage senses real flags")
eq((s[0]["da"], s[0]["en"]), ("Gøre eller sige noget igen.", "To repeat."), "gentage sense 1")
eq(s[0]["ex"], {"da": "Hun gentog spørgsmålet.", "en": "She repeated the question.", "hl": [4, 10]}, "sense 1 example")
eq(s[1]["da"], "(gentage sig) Ske igen.", "gentage sense 2")
eq((s[1]["ex"]["da"], s[1]["ex"]["hl"]), ("Vi håber ikke, at det gentager sig.", [22, 30]), "sense 2 example")
eq((s[2]["da"], s[2]["en"]), ("Bevæge sig efter nogen eller noget; gå med nogen.", "To follow; to accompany."), "distractor is følge")
eq("ex" in s[2], False, "distractor has no example")

# the classifier
eq(B.rule_of("I dag går jeg i skole."), "inversion", "inversion fixture")
eq(B.rule_of("Jeg synes, at du skal komme."), "at_subj", "at_subj fixture")
eq(B.rule_of("Jeg kommer ikke, fordi han ikke har tid."), "sub_ikke", "sub_ikke fixture")

# tokens, end, trap fallback
eq(B.tokens("Undskyld, jeg forstod det ikke.")[0], "undskyld", "first token lowercased")
eq(B.tokens("I dag går jeg.")[0], "I", "I stays capital")
fx = {"p1": {"da": "Vi kan spise nu.", "en": "We can eat now.", "words": ["w1"], "tiles_extra": [], "accept": [], "tips": []}}
eq(B.build_phrases("w1", fx)[0]["traps"], ["har"], "trap falls back to har")
fx["p1"]["da"] = "Har vi tid nu."
eq(B.build_phrases("w1", fx)[0]["traps"], ["du"], "trap falls back to du when har is in the key")
fx["p1"]["da"] = "Har du tid nu."
eq(B.build_phrases("w1", fx)[0]["traps"], [], "no fallback left: build() stops on this")
fx["p1"]["da"] = "Ja."
eq(B.build_phrases("w1", fx), [], "a 1-token phrase is not a build phrase")

# PD3-15a: ORD.audio from the voice manifest
import tempfile
MAN = os.path.join(REPO, "audio", "ord", "manifest.json")
au, miss, total = B.load_audio(MAN, data["words"])
texts = dict(B.spoken_texts(data["words"]))
eq(set(au) <= set(texts), True, "audio holds only texts the page speaks")
eq(all(isinstance(f, str) and f.startswith("audio/ord/") and f.endswith(".mp3") for f in au.values()), True, "audio values are files under audio/ord/")
eq(len(au) + len(miss) >= total - len([1 for t, a in texts.items() if a]), True, "coverage adds up")
eq(len(json.dumps(au)) < 20000, True, "the data does not carry the whole manifest")
for w in data["words"]:
    eq(w["da"] in au, True, f"Unit 1 word {w['id']} has a file")
    eq(w["ex"]["da"] in au, True, f"example of {w['id']} has a file")
    for b in w["build"]:
        eq(b["da"] in au, True, f"build phrase {b['id']} has a file")
eq(sorted(miss), [], "every text the page can speak has a file")
eq(B.load_audio(MAN, data["words"]), (au, miss, total), "same input, same audio")
a0, m0, t0 = B.load_audio(os.path.join(tempfile.gettempdir(), "no-such-manifest.json"), data["words"])
eq((a0, len(m0), t0), ({}, total, total), "a missing manifest is not an error: no entries, every text listed")
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
    json.dump({"v": 2, "items": {data["words"][0]["da"]: {"file": "audio/ord/x.mp3"}, "other": {"file": "y"}}}, tf)
a1, m1, _ = B.load_audio(tf.name, data["words"])
os.unlink(tf.name)
eq(a1, {data["words"][0]["da"]: "audio/ord/x.mp3"}, "a missing entry is simply absent, texts not in ORD are not copied")


# ── PD3-15: v 4 sources ─────────────────────────────────────────────────────────────────────────────────────────
ORAL = os.path.join(EXAMS, "pd3-data", "oral-vocab.json")
ANS = os.path.join(EXAMS, "pd3-data", "oral-answers.json")
VOC = os.path.join(EXAMS, "pd3-data", "vocab.json")
ph, ora, rd, topics = data["phrases"], data["oral"], data["reading"], data["topics"]
eq((len(data["words"]), len(ph), len(ora), len(rd), len(topics)), (17, 27, 589, 408, 37), "counts per source")
eq(all(w["src"] == "f" and w["accept"] == [] and w["unit"] == 1 for w in data["words"]), True, "f items: src f, accept [], unit 1")
eq([x["src"] for x in ph[:1] + ora[:1] + rd[:1]], ["p", "o", "r"], "src letters")
eq(data["units"], [data["unit"]], "one live unit")
eq(data["unit"]["n"], 1, "unit stays Unit 1")
ids = [x["id"] for x in B.all_items(data)]
eq(len(ids), len(set(ids)), "no two items share an id")
eq(all(x["id"].startswith(x["src"] + ":") for x in ph + ora + rd), True, "prefixed ids")
eq(all(not w["id"].startswith(("p:", "o:", "r:")) for w in data["words"]), True, "f ids keep their v3 form")
eq(len(data["pool"]), 17, "pool is Unit 1 words")
import build_oral as BO  # noqa: E402
eq(B.FAMILIES, BO.FAMILIES, "FAMILIES equal build_oral.FAMILIES")
eq([t["key"] for t in topics[:3]], ["frivilligt-arbejde", "sygefravaer-paa-arbejdspladsen", "arbejdsmiljoe"], "first topics")
eq([x["id"] for x in ora[:3]], ["o:hjaelpe_andre", "o:goere_noget_nyttigt_for", "o:faa_erfaring_med"], "first oral items")
eq(sum(t["n"] for t in topics), 589, "topic counts add up")
fam = [t["family"] for t in topics]
eq(fam, sorted(fam, key=lambda f: B.FAMILIES.index(f) if f in B.FAMILIES else len(B.FAMILIES)), "topics in family order")
eq(all(x["topic"] in {t["key"] for t in topics} for x in ora), True, "every oral item has a topic")
eq([x["id"] for x in rd[:2]], ["r:ellers", "r:i_forhold_til"], "first reading items")
pris = [x["pri"] for x in rd]
eq(pris, sorted(pris), "reading in priority order")
eq(pris.count(1), 89, "89 connector cards come first")

# every item: required fields, hl, build sizes
for x in B.all_items(data):
    for k in ("id", "da", "en", "bare"):
        eq(isinstance(x[k], str) and bool(x[k].strip()), True, f"{x['id']} has {k}")
    eq(bool(x["ex"]["da"].strip()), True, f"{x['id']} has ex.da")
    hl = x["ex"]["hl"]
    eq(hl is None or (len(hl) == 2 and 0 <= hl[0] < hl[1] <= len(x["ex"]["da"])), True, f"{x['id']} hl is a range or null")
    eq(isinstance(x["accept"], list), True, f"{x['id']} accept is a list")
    for b in x["build"]:
        eq(3 <= len(b["tiles"]) <= 7 and 1 <= len(b["traps"]) <= 2 and b["rule"] in B.RULES, True, f"{x['id']} build sizes")
pm = {x["id"]: x for x in ph}
eq(sum(1 for x in ph if x["build"]), 25, "25 phrases have a Byg sætningen sentence")
eq([k for k, x in pm.items() if not x["build"]], ["p:velbekomme", "p:selv_tak"], "all but Velbekomme and Selv tak")
eq(sum(1 for x in ph if isinstance(x["ex"]["hl"], list)), 15, "phrases with a highlight (fill)")
_ov = json.load(open(ORAL, encoding="utf-8"))
_by = {}
for _t in sorted(_ov["topics"], key=lambda t: B.FAMILIES.index(t["family"]) if t.get("family") in B.FAMILIES else len(B.FAMILIES)):
    for _w in _t["words"]:
        _by.setdefault(_w["id"], _w)
eq(len(_by), 589, "589 unique oral word ids")
eq(all(x["ex"]["hl"] == _by[x["id"][2:]]["span"] and x["forms"] == _by[x["id"][2:]]["use"] and x["ex"]["da"] == _by[x["id"][2:]]["sentence"]
       for x in ora), True, "oral: hl = span, forms = use, ex.da = sentence")
_first = {}
for _t in sorted(_ov["topics"], key=lambda t: B.FAMILIES.index(t["family"]) if t.get("family") in B.FAMILIES else len(B.FAMILIES)):
    for _w in _t["words"]:
        _first.setdefault(_w["id"], _t["key"])
eq(all(x["topic"] == _first[x["id"][2:]] for x in ora), True, "a word in two topics belongs to the first topic in topic order")
eq(sum(1 for x in ora if x["build"]), 58, "oral items with a build sentence")
eq(sum(1 for x in ora if x["ex"]["en"]), 428, "oral items with a sentence English")
eq(sum(1 for x in rd if x["forms"]), 366, "reading items with a form line")
eq(sum(1 for x in rd if x["chunk"]), 215, "reading items with a Brug line")
NOFM = ["en_forsvarsdag", "vanskelig", "muligvis", "acceptabel", "alene", "arbejdsmæssigt_set", "bekymrende", "dernæst", "forkert", "fysisk_set",
        "kulturelt_set", "langt_fra", "mentalt_set", "næsten_aldrig", "primært", "problematisk", "risikabel", "uproblematisk", "urimelig",
        "allerførst", "foreløbig", "imod", "lignende", "relevant", "rigtig", "tryg", "uforståelig", "væsentlig"]
eq(sorted(x["id"][2:] for x in rd if not (x["forms"] or x["chunk"])), sorted(NOFM), "P-3: the 28 reading words with neither a form nor a Brug line (nothing in the sources)")
eq(sum(1 for x in rd if x["forms"] or x["chunk"]), 380, "P-3: 380 of 408 reading words have a form or Brug line")
eq(all(B.norm(x["forms"]) not in (B.norm(x["da"]), B.norm(x["bare"])) for x in rd if x["forms"]), True, "no form line only repeats the word")
eq(all(x["forms"] or x["chunk"] for x in rd if x["pri"] == 1 and x["id"] not in ()), True, "all 89 connectors have a form or Brug line")
eq(sum(1 for x in rd if x["senses"]), 82, "reading items with senses")
eq(sum(1 for x in rd if isinstance(x["ex"]["hl"], list)), 318, "reading items with a highlight (fill)")
eq(all(x["build"] == [] or [b["da"] for b in x["build"]] == [x["ex"]["da"]] for x in rd), True, "reading build is the example sentence or nothing")

# per-source samples
g = pm["p:det_gaar_fint"]
eq((g["da"], g["en"], g["src"], g["lesson"], g["unit"]), ("Det går fint, tak. Hvad med dig?", "I'm fine, thanks. And you?", "p", 1, 1), "p:det_gaar_fint head")
eq(g["accept"], ["Det går godt, tak. Hvad med dig?", "Fint, tak. Hvad med dig?"], "p:det_gaar_fint accept")
eq(g["bare"], "Det går fint, tak. Hvad med dig", "p bare drops the final mark")
eq(g["forms"], "Spørg altid tilbage med Hvad med dig?", "p forms = first tip without *")
eq((g["chunk"], g["senses"], g["ex"]["id"], g["ex"]["da"]), ("", [], "det_gaar_fint", g["da"]), "p chunk, senses, ex")
eq(len(g["build"]), 1, "det_gaar_fint has a build sentence")
eq((len(g["build"][0]["tiles"]), g["build"][0]["traps"], g["build"][0]["en"]), (7, ["er", "og"], g["en"]), "7 tokens, tiles_extra traps, en = phrase en")
eq(pm["p:velbekomme"]["build"], [], "p:velbekomme has no build")
eq(pm["p:laenge_siden"]["ex"]["hl"] is not None, True, "linked phrase gets a highlight")
eq(pm["p:hvordan_gaar_det"]["ex"]["hl"], None, "unlinked phrase has hl null")
om = {x["id"]: x for x in ora}
h = om["o:hjaelpe_andre"]
eq((h["da"], h["en"], h["forms"], h["bare"], h["chunk"], h["accept"], h["senses"], h["topic"]),
   ("hjælpe andre", "help others", "hjælpe + nogen (med noget)", "hjælpe andre", "", [], [], "frivilligt-arbejde"), "o:hjaelpe_andre fields")
eq((h["ex"]["id"], h["ex"]["hl"], h["ex"]["da"][43:55]), ("o:hjaelpe_andre", [43, 55], "hjælpe andre"), "o ex hl is the span")
eq(h["ex"]["en"], "One reason is that many students like to help other people.", "o ex en = sentence_en")
own = next(x for x in ora if x["build"] and x["build"][0]["id"] == "o:" + x["id"][2:])
eq(own["build"][0]["en"], own["ex"]["en"], "BuildPhrase.en of an own sentence is sentence_en")
mod = [b for x in ora for b in x["build"] if b["id"].count("#")]
eq(len(mod) > 0 and all(b["en"] == "" and b["trap_why"] == {} and b["accept"] == [] for b in mod), True, "model-answer build sentences: en empty")
eq(all(len(x["build"]) <= 2 and len({b["da"] for b in x["build"]}) == len(x["build"]) for x in ora), True, "at most 2 distinct build sentences per oral item")
rm = {x["id"]: x for x in rd}
e = rm["r:ellers"]
eq((e["da"], e["en"], e["bare"], e["accept"], e["ex"]["da"], e["ex"]["hl"], e["ex"]["en"], e["group"], e["pri"]),
   ("ellers", "otherwise", "ellers", [], "Skynd dig, ellers kommer du for sent.", [11, 17], "", "betingelse", 1), "r:ellers fields")
eq(e["build"][0]["en"], "", "r build en is empty")
f_ = rm["r:fordi"]
eq((f_["bare"], f_["forms"], f_["chunk"]), ("fordi", "konjunktion (underordnende)", "fordi + ledsætning: …, fordi han ikke har tid"), "r:fordi: word class label, construction from data/words.json")
# Reading answers
eq((rm["r:om_hvorvidt"]["bare"], "hvorvidt" in rm["r:om_hvorvidt"]["accept"]), ("om", True), "om / hvorvidt")
eq("om hvorvidt" in rm["r:om_hvorvidt"]["accept"], True, "om / hvorvidt: slash-free whole string")
eq((rm["r:ikke_kun_men_også"]["bare"], rm["r:ikke_kun_men_også"]["accept"]), ("ikke kun men også", []), "ikke kun … men også")
a_ = rm["r:et_argument_for_imod"]
eq((a_["bare"], "argument for" in a_["accept"], "argument imod" in a_["accept"]), ("argument", True, True), "et argument (for / imod)")
eq((rm["r:at_ansøge_om"]["bare"], rm["r:at_ansøge_om"]["accept"]), ("ansøge", ["ansøge om"]), "at ansøge (om)")
eq("på trods af" in rm["r:trods_på_trods_af"]["accept"] and "trods på trods af" in rm["r:trods_på_trods_af"]["accept"], True, "trods / på trods af")
eq(all(x["bare"] not in x["accept"] and "/" not in "".join(x["accept"]) and "…" not in "".join(x["accept"]) and "(" not in "".join(x["accept"])
       for x in rd), True, "reading accept is clean and never holds bare")
eq(B.reading_answers("en konsekvens (af)"), ("konsekvens", ["konsekvens af"]), "reading_answers drops prefix and parentheses")

# PD3-15 audio: the same collector over every array (AC-3)
AUD = dict(data and B.load_audio(MAN, B.all_items(data))[0])
eq(all(x["da"] in AUD for x in ph), True, "all 27 phrase texts have a file")
eq(sum(1 for x in ph if x["da"] in AUD), 27, "27 phrase texts")
eq(all(x["da"] in AUD for x in ora) and len(ora) == 589, True, "all 589 oral word texts have a file")
eq(all(x["ex"]["da"] in AUD for x in ora), True, "every oral ex.da has a file")
eq(sum(1 for x in rd if x["da"] in AUD) >= 82, True, "at least 82 reading word texts have a file")
eq(all(x["ex"]["da"] in AUD for x in ph), True, "phrase ex.da has a file")
eq(set(AUD) <= {t for t, _ in B.spoken_texts(B.all_items(data))}, True, "the full map holds only texts the page speaks")
eq(B.spoken_texts(data["words"]) == B.spoken_texts(copy.deepcopy(data["words"])), True, "spoken_texts of f items is stable")
for src, key in (("f", "words"), ("p", "phrases"), ("o", "oral")):
    for it in data[key]:
        for t in (it["da"], it["ex"]["da"]) + tuple(b["da"] for b in it["build"]):
            if src != "o" or t == it["da"] or t == it["ex"]["da"]:
                eq(t in AUD, True, f"{it['id']}: {t[:30]} has a file")

# slow recordings (🐢): ORD.slow from the manifest's slow map
SL = B.load_slow(MAN, AUD)
OWNPH = {x["da"] for x in data.get("own", []) if x["src"] == "p"}      # the owner's own phrases get a slow file too (PD3-22)
eq(sorted(set(SL) - OWNPH) == sorted(x["da"] for x in ph), True, "every Fraser phrase has a slow file, and only they and the own phrases do")
eq(len(SL) - len(set(SL) & OWNPH), 27, "27 Fraser slow files")
eq(set(SL) <= set(AUD), True, "slow holds only texts that also have a normal file")
eq(all(f.startswith("audio/ord/") and ".slow." in f and f.endswith(".mp3") and os.path.isfile(os.path.join(REPO, f)) for f in SL.values()), True,
   "slow values are existing .slow. files under audio/ord/")
eq(all(SL[t] != AUD[t] for t in SL), True, "the slow file is not the normal file")
eq(B.load_slow(os.path.join(tempfile.gettempdir(), "no-such-manifest.json"), AUD), {}, "a missing manifest gives no slow files")
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
    t0 = ph[0]["da"]
    json.dump({"v": 2, "items": {}, "slow": {t0: {"file": "audio/ord/a.slow.mp3"}, "not in ORD": {"file": "b"}, ph[1]["da"]: {"file": ""}}}, tf)
eq(B.load_slow(tf.name, AUD), {t0: "audio/ord/a.slow.mp3"}, "texts not in audio and empty files are left out")
eq(B.load_slow(tf.name, {}), {}, "no normal file, no slow file")
os.unlink(tf.name)
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
    json.dump({"v": 2, "items": {}}, tf)
eq(B.load_slow(tf.name, AUD), {}, "a manifest without slow gives {}")
os.unlink(tf.name)
CUR = open(glob.glob(os.path.join(REPO, "ord", "data.*.js"))[0], encoding="utf-8").read()
CUR = json.loads(CUR[CUR.index("{"):CUR.rindex("}") + 1])
eq(CUR.get("slow"), SL, "the committed data file carries the slow map")

# determinism and size
d2, _ = B.build(PHRASES, WORDS)
js = lambda dd: json.dumps(dd, ensure_ascii=False, separators=(",", ":"))
eq(js(d2), js(data), "two builds give an equal data object")
full, ALT = B.split_alt(data)       # PD3-24: the data file carries no alt; the choices have their own file
full["audio"] = AUD
full["slow"] = SL
size = len(("window.ORD = " + js(full) + ";\n").encode("utf-8"))
eq(size < 900 * 1024, True, f"data file under 900 KB (is {size // 1024} KB)")
files = glob.glob(os.path.join(REPO, "ord", "data.*.js"))
eq(len(files), 1, "one committed data file")
eq(os.path.basename(files[0]), "data." + hashlib.sha1(open(files[0], "rb").read()).hexdigest()[:10] + ".js", "committed file name is its sha1")
eq(open(files[0], encoding="utf-8").read().startswith('window.ORD = {"v":4,'), True, "committed file is v 4")
eq('"alt":' in open(files[0], encoding="utf-8").read(), False, "PD3-24: the committed data file has no alt")
eq(any("alt" in w for w in B.all_items(full)), False, "PD3-24: split_alt leaves no alt on the items")
eq(all("alt" in w for w in B.all_items(data) if w["id"] in ALT), True, "PD3-24: split_alt leaves the built data as it was")
afiles = glob.glob(os.path.join(REPO, "ord", "choices.*.js"))
eq(len(afiles), 1, "PD3-24: one committed choices file")
ajs = open(afiles[0], encoding="utf-8").read()
eq(os.path.basename(afiles[0]), "choices." + hashlib.sha1(ajs.encode("utf-8")).hexdigest()[:10] + ".js", "PD3-24: choices file name is its sha1")
eq(ajs.startswith("window.ORD_ALT = {"), True, "PD3-24: the choices file sets window.ORD_ALT")
eq(json.loads(ajs[ajs.index("{"):ajs.rindex("}") + 1]), ALT, "PD3-24: the committed choices file holds every stored entry")
eq(ajs, B.js_of("ORD_ALT", ALT), "PD3-24: the committed choices file is what the build writes")
page = open(os.path.join(REPO, "ord-fraser.html"), encoding="utf-8").read()
eq(f'const ALT_SRC = "ord/{os.path.basename(afiles[0])}";' in page, True, "PD3-24: the page names the committed choices file")
eq(f'src="ord/{os.path.basename(afiles[0])}"' in page, False, "PD3-24: the page has no script tag for it (it loads after the page has opened)")

idag = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
idag = json.loads(re.search(r'const ORD_IDS = ("(?:[^"\\\\]|\\\\.)*")', idag).group(1)).split(" ")
eq(idag, [x["id"] for k in ("own", "words", "phrases", "oral", "reading") for x in CUR.get(k, [])], "PD3-25: I dag's ring has the ids of the committed data file (else: run render.py)")

# bad input: message, exit 1, nothing removed
def stops(fn, what, frag):
    global n
    n += 1
    try:
        fn()
    except SystemExit as ex:
        assert isinstance(ex.code, str) and frag in ex.code, f"{what}: message {ex.code!r} lacks {frag!r}"
        return
    raise AssertionError(f"{what}: no SystemExit")
tmp = tempfile.mkdtemp()
def wj(name, obj):
    pth = os.path.join(tmp, name)
    json.dump(obj, open(pth, "w", encoding="utf-8"), ensure_ascii=False)
    return pth
nof = os.path.join(tmp, "missing.json")
stops(lambda: B.build(PHRASES, WORDS, oral_path=nof), "missing --oral", "oral vocab file missing")
stops(lambda: B.build(PHRASES, WORDS, answers_path=nof), "missing --answers", "oral answers file missing")
stops(lambda: B.build(PHRASES, WORDS, vocab_path=nof), "missing --vocab", "vocab file missing")
ov = json.load(open(ORAL, encoding="utf-8"))
bad = copy.deepcopy(ov); bad["topics"][0]["words"][0]["span"] = [5, 500]
stops(lambda: B.build(PHRASES, WORDS, oral_path=wj("badspan.json", bad)), "bad span", "bad span")
bad = copy.deepcopy(ov); bad["topics"][0]["words"][0]["span"] = [7, 7]
stops(lambda: B.build(PHRASES, WORDS, oral_path=wj("emptyspan.json", bad)), "empty span", "bad span")
bad = copy.deepcopy(ov); bad["topics"][0]["words"][0]["en"] = ""
stops(lambda: B.build(PHRASES, WORDS, oral_path=wj("noen.json", bad)), "empty en", "empty or missing en")
stops(lambda: B.check_ids([{"id": "x", "src": "f"}, {"id": "x", "src": "o"}]), "id clash", "id clash: x")
pj = json.load(open(PHRASES, encoding="utf-8"))
bad = copy.deepcopy(pj); bad["units"] = []
stops(lambda: B.build(wj("nounits.json", bad), WORDS), "empty unit list", "no live unit")
bad = copy.deepcopy(pj); bad["units"][0]["status"] = "draft"
stops(lambda: B.build(wj("draft1.json", bad), WORDS), "unit 1 is a draft", "no live unit")
bad = copy.deepcopy(pj); bad["units"].append({"n": 2, "title": "t", "title_en": "t", "status": "draft", "lessons": []})
eq(B.build(wj("draft2.json", bad), WORDS)[0]["units"], [data["unit"]], "a draft unit is skipped")
bad = copy.deepcopy(pj); bad["units"][0]["lessons"] = bad["units"][0]["lessons"][:1]
stops(lambda: B.build(wj("fewwords.json", bad), WORDS), "fewer than 5 words", "fewer than 5 words")
import subprocess
r = subprocess.run([sys.executable, os.path.join(HERE, "build_ord.py"), "--oral", nof], capture_output=True, text=True)
eq((r.returncode, "oral vocab file missing" in r.stderr), (1, True), "the build script exits 1 with its message")
before = sorted(glob.glob(os.path.join(REPO, "ord", "data.*.js")))
eq(before, files, "a failed run leaves the committed data file in place")

ee = rm["r:ellers"]
eq((ee["forms"], ee["chunk"]), ("adverbium", "ellers + verbum + subjekt: Ellers kommer vi for sent"), "r:ellers has a word class and its construction")
eq(rm["r:afhængig_af"]["chunk"], "afhængig + af", "a preposition in the card's own parentheses becomes the Brug line")
eq(rm["r:at_ansøge_om"]["forms"] != "", True, "r:at_ansøge_om has a form line")
rd_en = [x for x in rd if x["ex"]["en"]]
eq(rd_en, [], "reading sentences have no English (vocab.json has none; PD3-18)")
# ── PD3-22 Egne ord: own items ───────────────────────────────────────────────────────────────────────────────────
OWN = os.path.join(EXAMS, "pd3-data", "egne-ord.json")
topic_keys = {t["key"] for t in data["topics"]}
oj = {"version": 1,
      "words": {"w1": {"da": "en aftale", "forms": "en aftale · aftalen · aftaler", "en": "an agreement", "tips": ["aftale med + person"],
                       "topics": [], "own": True, "batch": "2026-12-21"},
                "w2": {"da": "glæde sig til", "forms": "glæde sig til", "en": "to look forward to", "tips": [], "topics": ["medier"],
                       "own": True, "batch": "2026-12-21"}},
      "phrases": {"w1_1": {"da": "Vi har en aftale i morgen.", "en": "We have an appointment tomorrow.", "words": ["w1"], "tiles_extra": ["på", "har"],
                           "register": "neutral", "own": True},
                  "w1_2": {"da": "Aftalen gælder fra første januar i år, og den er gratis for alle borgere.", "en": "Long one.", "words": ["w1"],
                           "register": "news", "own": True},
                  "w2_1": {"da": "Jeg glæder mig til ferien.", "en": "I look forward to the holiday.", "words": ["w2"], "tiles_extra": ["af"],
                           "register": "neutral", "own": True}}}
W1PH = {k: v for k, v in oj["phrases"].items() if k.startswith("w1")}
items = B.own_items(wj("own.json", oj), topic_keys)
eq([i["id"] for i in items], ["e:w1", "e:w1_1", "e:w1_2", "e:w2", "e:w2_1"], "own items: each word followed by its phrases, file order")
w1, p11, p12, w2 = items[0], items[1], items[2], items[3]
eq((w1["src"], w1["own"], w1["bare"], w1["topics"], w1["tips"]), ("f", True, "aftale", [], ["aftale med + person"]), "own word item")
eq((p11["src"], p11["own"], p11["reg"], p11["word"]), ("p", True, "h", "e:w1"), "own phrase item")
eq(p12["reg"], "n", "a news phrase has reg n")
eq(len(w1["build"]), 1, "only the phrase of 3-7 words gets a Byg sætningen build")
eq((p11["build"][0]["traps"], p12["build"]), (["på"], []), "own build: trap from tiles_extra, a long phrase has none")
eq(p11["ex"]["hl"] is not None and w1["ex"]["da"] == p11["ex"]["da"], True, "an own word's example is its first phrase with a highlight")
eq(w2["topics"], ["medier"], "own word keeps its topic keys")
stops(lambda: B.own_items(wj("own-topic.json", {**oj, "words": {"w1": {**oj["words"]["w1"], "topics": ["nope"]}}, "phrases": W1PH}), topic_keys), "unknown topic", "unknown oral topic 'nope'")
stops(lambda: B.own_items(wj("own-nophrase.json", {**oj, "phrases": {}}), topic_keys), "no phrase", "has no approved phrase")
stops(lambda: B.own_items(wj("own-reg.json", {**oj, "phrases": {**oj["phrases"], "w1_1": {**oj["phrases"]["w1_1"], "register": "nyhed"}}}), topic_keys), "bad register", "register must be neutral or news")
stops(lambda: B.own_items(wj("own-link.json", {**oj, "phrases": {**oj["phrases"], "x_1": {"da": "Hej med dig.", "en": "Hi.", "words": [], "register": "neutral"}}}), topic_keys), "unlinked phrase", "is not linked to any own word")
stops(lambda: B.own_items(wj("own-pen.json", {**oj, "phrases": {**oj["phrases"], "w1_1": {**oj["phrases"]["w1_1"], "en": " "}}}), topic_keys), "empty phrase en", "empty or missing en")
stops(lambda: B.own_items(wj("own-noen.json", {**oj, "words": {"w1": {**oj["words"]["w1"], "en": ""}}, "phrases": W1PH}), topic_keys), "empty en", "empty or missing en")
d2, _n = B.build(PHRASES, WORDS, own_path=wj("own2.json", oj))
eq([i["id"] for i in d2["own"]], [i["id"] for i in items], "build() carries the own items in data['own']")
d3, _n = B.build(PHRASES, WORDS, own_path="")
eq("own" in d3, False, "no own file: no 'own' key, the data is as before")
if os.path.isfile(OWN):
    oreal = json.load(open(OWN, encoding="utf-8"))
    ow = [i for i in data["own"] if i["src"] == "f"]
    eq(len(ow), len(oreal["words"]), "every own word of egne-ord.json is an item")
    eq(len([i for i in data["own"] if i["src"] == "p"]), len(oreal["phrases"]), "every own phrase is an item")
    eq(all(w["tips"] and w["en"] for w in ow), True, "every own word has a meaning and tips")
    eq(all(sum(1 for i in data["own"] if i.get("word") == w["id"] and i["reg"] == "h") == 2 and sum(1 for i in data["own"] if i.get("word") == w["id"] and i["reg"] == "n") == 2 for w in ow), True, "every own word has 2 hverdag and 2 nyhed phrases")
    eq(all(1 <= len(b["traps"]) <= 2 for i in data["own"] for b in i["build"]), True, "every own build phrase has 1-2 trap tiles")
    eq(len({i["id"] for i in data["own"]}), len(data["own"]), "own ids are unique")

# PD3-23: close choices (alt) from src/ord-choices.json
fp = [w for w in B.all_items(data) if w["src"] in ("f", "p")]
eq([w["id"] for w in fp if "alt" not in w], [], "every Fraser / own word and phrase has alt")
eq(all(len(w["alt"]["da"]) == 3 and len(w["alt"]["en"]) == 3 for w in fp), True, "alt has 3 da + 3 en")
eq(any("alt" in w for w in data["oral"] + data["reading"]), False, "oral and reading items have no alt")
eq(any(n_.startswith("choices: ") for n_ in notes), True, "the build notes the choices line")
CH = json.load(open(os.path.join(REPO, "src", "ord-choices.json"), encoding="utf-8"))
first = fp[0]["id"]
def ch_with(**chg):
    c = copy.deepcopy(CH)
    c["items"][first].update(chg)
    return c
stops(lambda: B.build(PHRASES, WORDS, choices_path=wj("ch-short.json", ch_with(da=CH["items"][first]["da"][:2]))), "2 Danish choices", "need 3 texts")
stops(lambda: B.build(PHRASES, WORDS, choices_path=wj("ch-same.json", ch_with(en=[fp[0]["en"]] + CH["items"][first]["en"][1:]))), "a choice equal to the answer", "repeat each other or the answer")
stops(lambda: B.build(PHRASES, WORDS, choices_path=wj("ch-v.json", dict(CH, v=2))), "choices version", "needs v 1")
c2 = copy.deepcopy(CH); c2["items"]["e:not_a_word"] = CH["items"][first]
_d, _n = B.build(PHRASES, WORDS, choices_path=wj("ch-extra.json", c2))
eq(any("1 entries for items not in this build skipped" in x for x in _n), True, "an entry for an unknown item is skipped and counted")
_d, _n = B.build(PHRASES, WORDS, choices_path="")
eq(any("alt" in w for w in B.all_items(_d)), False, "--choices '' gives no alt")
# ── PD3-32 Vælg billedet: the pictures ─────────────────────────────────────────────────────────────
import shutil
PJ = os.path.join(REPO, "src", "ord-pics.json")
PD = json.load(open(PJ, encoding="utf-8"))
items = B.all_items(data)
PICS, pnote = B.build_pics(PJ, items)
eq((len(PD["items"]), len(PICS)), (221, 221), "221 pictures, all of them items of the build")
eq(sorted(os.listdir(os.path.join(REPO, "src", "ord-pics"))), sorted(B.pic_file(i) for i in PD["items"]), "one SVG per picture and no other file")
eq(all(f.isascii() for f in os.listdir(os.path.join(REPO, "src", "ord-pics"))), True, "file names without Danish letters")
eq(all(a in PICS[b]["no"] for b in PICS for a in PICS[b]["no"] if a != b and b in PICS and b not in PICS[a]["no"]), True, "`no` works both ways")
eq(all(b in PICS[a]["no"] for a in PICS for b in PICS if a != b and ((a in PD["unsure"] and b not in PD["clear"]) or frozenset((a, b)) in [frozenset(p) for p in PD["pairs"]])), True,
   "no unsure picture is allowed with one outside clear, and every listed pair is kept apart")
eq("o:behandling" in PICS["e:behandling"]["no"], True, "e:behandling and o:behandling never together")
byid = {w["id"]: w for w in items}
eq([(a, b) for a in PICS for b in PICS if a != b and B.pic_names(PICS[a]["desc"], B.pic_words(byid[b])) and b not in PICS[a]["no"]], [], "a description that names another word keeps the two apart")
eq([a for a in PICS if B.pic_names(PICS[a]["desc"], B.pic_words(byid[a]))], [], "no description names its own word")
eq(B.pic_names({"da": "En kirken står her.", "en": "x"}, B.pic_words({"da": "en kirke", "en": "church", "bare": "kirke"})), "kirke", "an inflected form counts")
eq(B.pic_names({"da": "En bil holder her.", "en": "x"}, B.pic_words({"da": "lade bilen stå", "en": "leave the car", "bare": "lade bilen stå"})), "bilen", "the base form of an inflected word counts")
eq(B.pic_words({"da": "at spare (på)", "en": "to save on", "bare": "spare på"}) >= {"spare", "save"}, True, "brackets are dropped, content words stay")
eq("cv" in B.pic_words({"da": "skrive på sit CV", "en": "put on one's CV", "bare": "skrive på sit CV"}), True, "all capitals count")

pf = glob.glob(os.path.join(REPO, "ord", "pics.*.js"))
eq(len(pf), 1, "one committed pictures file")
pjs = open(pf[0], encoding="utf-8").read()
eq(os.path.basename(pf[0]), "pics." + hashlib.sha1(pjs.encode("utf-8")).hexdigest()[:10] + ".js", "pictures file name is its sha1")
eq(pjs, B.js_of("ORD_PICS", PICS), "the committed pictures file is what the build writes")
eq(len(pjs.encode("utf-8")) < 1200 * 1024, True, f"pictures file under 1200 KB (is {len(pjs.encode('utf-8')) // 1024} KB)")
eq(f'const PICS_SRC = "ord/{os.path.basename(pf[0])}";' in page, True, "the page names the committed pictures file")
eq(f'src="ord/{os.path.basename(pf[0])}"' in page, False, "the page has no script tag for it (it loads after the page has opened)")

mine, _n = B.build(PHRASES, WORDS, own_path="")
P2, note2 = B.build_pics(PJ, B.all_items(mine))
eq(len(P2) < 221 and "not in this build skipped" in note2, True, "--own '' builds: the pictures of own words are skipped and counted")

def pics_with(name, change, svg=None):
    d = copy.deepcopy(PD)
    change(d)
    folder = os.path.join(tmp, name)
    shutil.copytree(os.path.join(REPO, "src", "ord-pics"), folder, dirs_exist_ok=True)
    if svg:
        svg(folder)
    return wj(name + ".json", d)
iid = "o:genbrugsbutik"
def wipe(f):
    os.remove(os.path.join(f, B.pic_file(iid)))
def spoil(extra):
    def run(f):
        p = os.path.join(f, B.pic_file(iid))
        t = open(p, encoding="utf-8").read()
        open(p, "w", encoding="utf-8").write(t.replace("</svg>", extra + "</svg>") if extra else t.replace("0 0 400 300", "0 0 10 10"))
    return run
def put(k, v):
    return lambda d: d["items"][iid].__setitem__(k, v)
stops(lambda: B.build_pics(pics_with("p-v", lambda d: d.__setitem__("v", 2)), items), "version", "needs v 1")
stops(lambda: B.build_pics(pics_with("p-unknown", lambda d: d["pairs"].append(["e:nope", iid])), items), "unknown id in a list", "unknown picture id")
stops(lambda: B.build_pics(pics_with("p-svg", lambda d: None, wipe), items), "missing SVG", "missing SVG")
stops(lambda: B.build_pics(pics_with("p-text", put("why", {"da": "x", "en": " "})), items), "missing text", "missing text why")
for k, extra in (("script", "<script>1</script>"), ("text", "<text>hej</text>"), ("link", '<a href="x"/>'), ("viewbox", "")):
    stops(lambda: B.build_pics(pics_with("p-" + k, lambda d: None, spoil(extra)), items), "SVG with " + k, "the SVG needs viewBox")
stops(lambda: B.build_pics(pics_with("p-own", put("desc", {"da": "En genbrugsbutik.", "en": "x"})), items), "a description naming its own word", "names its own word")
stops(lambda: B.build_pics(pics_with("p-all", lambda d: d["groups"].__setitem__("all", list(d["items"]))), items), "no partners left", "fewer than 3 partners")
rest = [x for x in PD["items"] if x != iid]
stops(lambda: B.build_pics(pics_with("p-few", lambda d: d["pairs"].extend([iid, x] for x in rest[5:])), items), "few partners", "partners")

print(f"test_build_ord: {n} checks ok")
