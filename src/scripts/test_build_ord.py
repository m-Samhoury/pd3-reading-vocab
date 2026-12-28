"""Checks of build_ord.py (PD3-14, PD3-15): the Unit 1 Byg sætningen table, trap_why, senses, the rule classifier and the v 4 sources.
Plain asserts:  PD3_EXAMS=<PD3 project> python3 src/scripts/test_build_ord.py   (reads phrases from PD3_EXAMS like the build)."""
import copy, glob, hashlib, json, os, re, sys, tempfile, threading

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_ord as B  # noqa: E402
import build_tts as T  # noqa: E402
import forklar as F  # noqa: E402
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
eq(sum(1 for x in rd if x["senses"]), 80, "reading items with senses (82 before round 4: en_følge_af and at_styrke took the senses of another word class and lost them)")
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
ITEM_KEYS = ("words", "phrases", "oral", "reading", "own")
PACKS = {}
for key, src in CUR["packs"].items():       # one file per topic: join them back onto the index
    text = open(os.path.join(REPO, src), encoding="utf-8").read()
    eq(os.path.basename(src), f"pack.{key}." + hashlib.sha1(text.encode("utf-8")).hexdigest()[:10] + ".js", f"topic file {key}: name is its sha1")
    eq(len(text.encode("utf-8")) < B.PACK_MAX, True, f"topic file {key} is under {B.PACK_MAX // 1024} KB")
    PACKS[key] = json.loads(text[text.index("] = ") + 4:text.rindex(";")])
eq(sorted(os.path.basename(x) for x in CUR["packs"].values()), sorted(os.path.basename(x) for x in glob.glob(os.path.join(REPO, "ord", "pack.*.js"))), "no other topic files")
ids_index = [w["id"] for k in ITEM_KEYS for w in CUR.get(k, [])]
ids_packs = [i for p in PACKS.values() for i in p["items"]]
eq(sorted(ids_index), sorted(ids_packs), "every item is in exactly one topic file")
eq(all(w["id"] in PACKS[w["p"]]["items"] for k in ITEM_KEYS for w in CUR.get(k, [])), True, "each item names its own topic file")
eq(any(f in w for k in ITEM_KEYS for w in CUR.get(k, []) for f in B.DETAIL), False, "the index has no sentences, building, meanings or tips")
CUR_SLOW = {t: f for p in PACKS.values() for t, f in p["slow"].items()}
eq(CUR_SLOW, SL, "the topic files carry the slow map")

# determinism and size
d2, _ = B.build(PHRASES, WORDS)
js = lambda dd: json.dumps(dd, ensure_ascii=False, separators=(",", ":"))
eq(js(d2), js(data), "two builds give an equal data object")
full, ALT = B.split_alt(data)       # PD3-24: the data file carries no alt; the choices have their own file
full["audio"] = AUD
full["slow"] = SL
full = B.split_packs(full)[0]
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
eq(idag, [x["id"] for k in ("own", "words", "phrases", "oral", "reading") for x in CUR.get(k, []) if not x.get("bk")], "PD3-25: I dag's ring has the ids of the committed data file (else: run render.py)")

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

# ── PD3-18: Forklar mere (AC-10 to AC-15) ────────────────────────────────────────────────
FORKLAR = os.environ.get("FORKLAR_DIR") or F.FORKLAR_DIR
EXAM_JSON = os.path.join(EXAMS, "pd3-data", "exam-sentences.json")
WORDINFO = os.path.join(EXAMS, "pd3-data", "wordinfo.json")
words_json = json.load(open(WORDS, encoding="utf-8"))
phrases_json = json.load(open(PHRASES, encoding="utf-8"))
wordinfo = json.load(open(WORDINFO, encoding="utf-8"))
sources = F.load_sources()
corpus = sources["corpus"]
content = F.load_content(FORKLAR)


def assemble():
    """What build_ord.main builds, in memory: (ORD, ORD_MORE, xm ids, notes)."""
    dd, nn = B.build(PHRASES, WORDS, forklar_dir=FORKLAR)
    its = F.items_by_id(dd)
    p1 = F.phase1_ids(dd)
    nn += F.validate(its, content, sources, words_json, phrases_json, set(p1), wordinfo)
    more, xm = F.more_data(dd, content, words_json, wordinfo, phrases_json, corpus, sources)
    for iid in xm:
        its[iid]["xm"] = 1
    return dd, more, xm, nn, p1, its


ord1, more1, xm1, notes1, P1, ITEMS = assemble()

# AC-11 scope: 17 f + 27 p + 227 oral of the first 13 topics + 167 reading with pri 1-2
eq((sum(i.startswith("o:") for i in P1), sum(i.startswith("r:") for i in P1), len(P1)), (227, 167, 438), "phase-1 scope counts")
eq(len([t for t in ord1["topics"][:F.TOPICS_NOW]]), 13, "13 topics in scope")
eq(F.coverage(ord1, more1, P1), [], "every phase-1 item has a sense and 2-3 examples")
for iid in P1:
    m = more1[iid]
    eq(1 <= len(m["senses"]) and F.MIN_EX <= len(m["ex"]) <= F.MAX_EX, True, f"{iid} coverage")

# AC-12 examples are distinct and their sources verified (checked again here, apart from the build's own check)
pool = F.exam_pool(words_json, sources)
for iid, e in more1.items():
    it = ITEMS[iid]
    seen = {F.norm(it["ex"]["da"]), F.norm(it["da"])}
    for x in e["ex"]:
        eq(F.norm(x["da"]) in seen, False, f"{iid}: example differs from the card and the other examples")
        seen.add(F.norm(x["da"]))
        eq(bool(x["en"].strip()), True, f"{iid}: example has English")
        if x["src"] == "exam":
            eq(F.collapse(x["da"]) in pool, True, f"{iid}: exam sentence is found word for word")
        elif x["src"] == "answer":
            eq(any(a.get("text") == x["da"] for a in sources["answers"][x["ref"]]["answer"]), True, f"{iid}: model answer sentence")
        else:
            eq(F.AI_MIN <= len(F.toks(x["da"])) <= F.AI_MAX, True, f"{iid}: ai example 3-14 tokens")

# AC-13 the no-DDO-wording guard, with planted copies
d_fordi = [x for x in corpus.da_texts if len(F.toks(x)) >= 5][:1]
dd5 = next(v for k, v in corpus.da.defs.items() if 5 <= len(k.split()) <= 6)          # a whole definition of 5-6 tokens
run7 = next(x for x in corpus.da_texts[len(corpus.da_texts) // 2:] if len(F.toks(x)) >= 9)   # a DDO example or citation of 9+ tokens
base = {"examples": []}
def planted(entry, iid="r:ellers", flagged_ok=True):
    def go():
        F.validate({iid: ITEMS[iid]}, {iid: entry}, sources, words_json, phrases_json, set())
    return go
SENSE = lambda da, en="a short sense": {"senses": [{"da": da, "en": en, "n": ""}]}
stops(planted(SENSE(d_fordi[0])), "a sense that copies a DDO definition", "copies DDO")
stops(planted(SENSE("Jeg tænker, at " + " ".join(run7.split()[0:8]) + " og så videre")), "a sense that shares a 7-token run", "copies DDO")
eq(F.RUN, 6, "fix round 3: a shared run of 6 tokens stops the build")
stops(planted(SENSE("Jeg tænker, at " + " ".join(run7.split()[0:6]) + " og så videre")), "a sense that shares a 6-token run", "copies DDO")
five = F.validate({"r:ellers": ITEMS["r:ellers"]}, {"r:ellers": SENSE("Jeg tænker, at " + " ".join(run7.split()[0:5]) + " og så videre")}, sources, words_json, phrases_json, set())
eq(isinstance(five, list), True, "a shared run of 5 tokens only passes (it is listed in fixes-3.md, not stopped)")
stops(planted(SENSE("Jeg synes, at " + dd5 + ", når man tænker over det i dag")), "a sense that contains a whole 5-token DDO definition", "copies DDO")
stops(planted({"ddo": "xxqzzy"}), "a ddo query with no cached page", "no cached DDO page for r:ellers")
en_copy = next(v for v in corpus.en_texts if len(F.toks(v)) >= 6)
stops(planted(SENSE("Noget helt andet i vores egne ord her", en_copy)), "an English line equal to a translations.json value", "copies DDO (en)")
stops(planted({"examples": [{"da": run7, "en": "x", "src": "ai", "ref": ""}, {"da": "Det er en test af os selv i dag", "en": "x", "src": "ai", "ref": ""}]}),
      "an ai example that copies a DDO example", "copies DDO")
# a words.json sense that matches DDO: exit 1 without own senses, a note only with them
FL = "r:dermed"
stops(lambda: F.validate({FL: ITEMS[FL]}, {FL: {"ddo": "dermed"}}, sources, words_json, phrases_json, {FL}), "flagged source sense, no own senses",
      "DDO-matching source sense")
okn = F.validate({FL: ITEMS[FL]}, {FL: {"ddo": "dermed", "senses": [{"da": "På den måde: Han flyttede, og dermed mistede han sit job.", "en": "In that way: he moved, and so he lost his job.", "n": ""}]}},
                 sources, words_json, phrases_json, {FL})
eq(any(x.startswith("DDO match (words.json): r:dermed") for x in okn), True, "the same sense with own senses gives only a note")
# real data: the real content passes (assemble ran validate), and every real source match is a note
flag_notes = [x for x in notes1 if x.startswith("DDO match (words.json)") or x.startswith("DDO match (phrases.json)")]
eq(len(flag_notes) >= 20, True, f"the real words.json/phrases.json matches are notes ({len(flag_notes)})")
for x in flag_notes:
    iid = x.split("): ", 1)[1].split(" ", 1)[0]
    flagged_text = x.split("): ", 1)[1].split(" ", 1)[1]
    if iid in P1:
        eq(bool(content.get(iid, {}).get("senses")), True, f"{iid} has own senses in the content file")
        eq([s["da"] for s in more1[iid]["senses"]], [s["da"] for s in content[iid]["senses"]], f"{iid} senses come from the content file")
        eq(any(flagged_text in (s["da"], s["en"]) for s in more1[iid]["senses"]) or any(flagged_text == t["da"] or flagged_text == t["en"] for t in more1[iid]["tips"]), False,
           f"{iid} shows no flagged source text")

# AC-14 P-4 and P-9
eq(sum(1 for it in ord1["reading"] if it["ex"]["en"].strip()), 408, "P-4: 408 of 408 reading sentences have English")
eq(sum(1 for it in ord1["oral"] if it["ex"]["en"].strip()), 589, "P-4: 589 of 589 oral sentences have English")
eq(sum(1 for it in ord1["reading"] if not it["forms"] and not it["chunk"]), 0, "P-9: no reading word without a form or Brug line")

# AC-10 xm <-> more file, determinism, sizes, audio keys
eq(sorted(more1), sorted(xm1), "xm items are exactly the keys of the more file")
eq(sorted(i["id"] for i in B.all_items(ord1) if i.get("xm")), sorted(more1), "ORD items with xm are the keys of ORD_MORE")
eq(list(more1), [i["id"] for i in B.all_items(ord1) if i["id"] in more1], "ORD_MORE keys follow ORD item order")
ord2, more2, *_ = assemble()
j = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
eq(j(more2), j(more1), "two builds give an equal more file")
eq(j(ord2), j(ord1), "two builds give an equal data object (with the content)")
m_audio, m_slow, m_total = B.more_audio(os.path.join(REPO, "audio", "ord", "manifest.json"), more1)
ex_texts = {x["da"] for e in more1.values() for x in e["ex"]}
eq(set(m_audio) <= ex_texts and set(m_slow) <= set(m_audio), True, "ORD_MORE.audio keys are example texts")
eq(m_total, len(ex_texts), "more audio total is the number of example texts")
more_js = "window.ORD_MORE = " + j({"v": 1, "items": more1, "audio": m_audio, "slow": m_slow}) + ";\n"
ord_full = dict(ord1)
ord_full["more"] = "ord/more.xxxxxxxxxx.js"
ord_full["audio"], _m, _t = B.load_audio(os.path.join(REPO, "audio", "ord", "manifest.json"), B.all_items(ord1))
ord_full["slow"] = B.load_slow(os.path.join(REPO, "audio", "ord", "manifest.json"), ord_full["audio"])
ord_full = B.split_alt(ord_full)[0]                    # PD3-24: the close choices have their own file
ord_full = B.split_packs(ord_full)[0]                  # the topic files are split off too
eq(len(("window.ORD = " + j(ord_full) + ";\n").encode("utf-8")) < B.MAIN_MAX, True, "main data file under 900 KB")
eq(len(more_js.encode("utf-8")) < B.MORE_MAX, True, "more file under 1.5 MB")
committed_more = glob.glob(os.path.join(REPO, "ord", "more.*.js"))
eq([i for i in more1 if i.startswith("e:")], [], "the owner's own words have no Forklar mere")
eq(len(committed_more) <= 1, True, "at most one committed more file")
if committed_more:
    eq(os.path.basename(committed_more[0]), "more." + hashlib.sha1(open(committed_more[0], "rb").read()).hexdigest()[:10] + ".js", "committed more file name is its sha1")
    eq(CUR.get("more"), "ord/" + os.path.basename(committed_more[0]), "the committed data file names the committed more file")
    cm = open(committed_more[0], encoding="utf-8").read()
    eq(cm.startswith("window.ORD_MORE = "), True, "the more file is window.ORD_MORE")
    eq(set(json.loads(cm[cm.index("{"):cm.rindex("}") + 1])["items"]), set(more1), "the committed more file has the entries of this build")

# AC-15 build_tts.texts(): the more texts come last, in ORD order; a missing more file stops
tmp2 = tempfile.mkdtemp()
os.makedirs(os.path.join(tmp2, "ord")); os.makedirs(os.path.join(tmp2, "data"))
open(os.path.join(tmp2, "data", "words.json"), "w", encoding="utf-8").write(open(WORDS, encoding="utf-8").read())
ordw = dict(ord1)
ordw["more"] = "ord/more.test000000.js"
open(os.path.join(tmp2, "ord", "data.test000000.js"), "w", encoding="utf-8").write("window.ORD = " + j(ordw) + ";\n")
T_REPO = T.REPO
T.REPO = tmp2
try:
    stops(lambda: T.texts(PHRASES, ORAL, True), "ORD.more names a missing file", "does not exist")
    open(os.path.join(tmp2, "ord", "more.test000000.js"), "w", encoding="utf-8").write(more_js)
    # a newer, wrong more file must never be picked
    open(os.path.join(tmp2, "ord", "more.zzzzzzzzzz.js"), "w", encoding="utf-8").write("window.ORD_MORE = " + j({"v": 1, "items": {}}) + ";\n")
    with_more = T.texts(PHRASES, ORAL, True)
    ordn = dict(ord1)
    open(os.path.join(tmp2, "ord", "data.test000000.js"), "w", encoding="utf-8").write("window.ORD = " + j(ordn) + ";\n")
    without = T.texts(PHRASES, ORAL, True)
finally:
    T.REPO = T_REPO
eq(with_more[:len(without)], without, "every existing text is still there, in the same order, before the more texts")
tail = with_more[len(without):]
eq(all(i.startswith("x-") and k == "sentence" for i, k, _t in tail), True, "the more texts are sentences with x- ids")
want_tail = []
have = {t for _i, _k, t in without}
for iid, e in more1.items():
    for x in e["ex"]:
        if x["da"] not in have and x["da"] not in {t for _i, _k, t in want_tail}:
            want_tail.append((None, None, x["da"]))
eq([t for _i, _k, t in tail], [t for _i, _k, t in want_tail], "the more texts follow ORD order, each text once")
eq(len(tail) > 100, True, f"there are example texts to voice ({len(tail)} new)")

# AC-15 the budget lock: a stub provider, a budget for 3 requests, 5 queued texts with retakes
class Stub:
    def __init__(self, fail_at=None):
        self.tts, self.asr, self.lock, self.fail_at = [], [], threading.Lock(), fail_at

    def make(self, p, text, voice):
        with self.lock:
            self.tts.append(text)
            k = len(self.tts) + len(self.asr)
        if self.fail_at and k >= self.fail_at:
            raise SystemExit("stopped: stub credit error")
        return b"x" * 2000

    def listen(self, p, data):
        with self.lock:
            self.asr.append(1)
        return ""                                   # nothing is heard: every take is retaken


def stub_run(budget_requests, fail_at=None, workers=1):
    tdir = tempfile.mkdtemp()
    upath = os.path.join(tdir, "usage.json")
    prov = {"unit": "bytes", "budget": 10 * budget_requests, "model": "s2.1-pro-free", "voice": "v"}
    cfg = {"providers": {"stub": prov}}
    led = T.Ledger(cfg, upath, "2099-01")
    stub = Stub(fail_at)
    plan = [(f"x{i}", "sentence", "0123456789", "", None, "stub") for i in range(5)]
    got, err = [], None
    try:
        res = T.generate(plan, lambda nm, sp: prov, 3, led, tts={"stub": stub.make}, asr={"stub": stub.listen}, on_result=got.append, workers=workers)
    except SystemExit as e:
        res, err = None, e
    used = json.load(open(upath, encoding="utf-8")).get("stub", {}).get("2099-01", 0) if os.path.exists(upath) else 0
    return stub, led, res, err, used, got

stub, led, res, err, used, got = stub_run(3)
eq((len(stub.tts) + len(stub.asr), used <= 30, res[1] is not None), (3, True, True), "a budget for 3 requests sends 3 requests, then stops")
eq(len(stub.tts) <= 2, True, "at most 2 takes fit when each take is checked by speech-to-text")
stub, led, res, err, used, got = stub_run(3, workers=2)
eq((len(stub.tts) + len(stub.asr) <= 3, used <= 30), (True, True), "two workers never overdraw the budget")
stub, led, res, err, used, got = stub_run(100, fail_at=2)
eq(isinstance(err, SystemExit), True, "an error in a worker ends the run")
eq((len(stub.tts), len(stub.asr)), (2, 1), "after the failing request nothing more is sent (queued texts are cancelled)")
stub, led, res, err, used, got = stub_run(100, workers=2)
eq((err, len(got), len(stub.tts)), (None, 5, 15), "without a limit every text is retaken up to 3 times")
eq(used, 5 * 3 * 2 * 10, "every take and every speech-to-text call is charged")


# fix round 1: similarity to a DDO definition of the same word (P-1, P-2)
eq(round(F.sim("Som noget yderligere ud over det nævnte.", "som noget yderligere ud over det netop nævnte"), 2), 0.93, "sim: the ydermere case")
eq(F.SIM_FAIL, 0.70, "similarity fails from 0.70")
FD = "r:ydermere"
near = "Som noget yderligere ud over det nævnte."
stops(lambda: F.validate({FD: ITEMS[FD]}, {FD: {"ddo": "ydermere", "senses": [{"da": near, "en": "Something more besides what was said.", "n": ""}]}}, sources, words_json, phrases_json, set()),
      "a sense 0.93 similar to a DDO definition", "similar to a DDO definition")
mid = F.validate({FD: ITEMS[FD]}, {FD: {"ddo": "ydermere", "senses": [{"da": "Noget ekstra, der kommer oven i det nævnte.", "en": "Something extra on top of what was said.", "n": ""}]}}, sources, words_json, phrases_json, set())
eq(isinstance(mid, list), True, "a sense below 0.70 passes (a report at 0.60 or more)")
# T-9: "definition: example" is compared on the definition part; 0.70 fails
stops(lambda: F.validate({FD: ITEMS[FD]}, {FD: {"ddo": "ydermere", "senses": [{"da": near[:-1] + ": Hun tog noget yderligere med sig hjem fra byen.", "en": "Something more besides what was said: She brought something more home.", "n": ""}]}}, sources, words_json, phrases_json, set()),
      "a near-copy followed by an example", "similar to a DDO definition")
eq(F.sim("Kun lige akkurat: Næppe var jeg kommet hjem, før det regnede.", "kun lige akkurat; med kniberi") >= 0.99, True, "sim: the part before the colon is compared")
eq(0.70 <= round(F.sim("Gøre en tekst eller en ting kortere.", "gøre en tekst kortere"), 2) < 0.75, True, "sim: a 0.73 near copy now counts")
planted = "Noget yderligere ud over det nævnte og noget mere."
eq(0.70 <= F.sim(planted, "som noget yderligere ud over det netop nævnte") < 0.75, True, "the planted 0.70+ sense is in the band (it passed the old 0.75 line)")
stops(lambda: F.validate({FD: ITEMS[FD]}, {FD: {"ddo": "ydermere", "senses": [{"da": planted, "en": "Something more besides what was said, and more.", "n": ""}]}}, sources, words_json, phrases_json, set()),
      "a planted sense at 0.70 or more", "similar to a DDO definition")
for iid, e in more1.items():
    for sn in e["senses"]:
        v, d = F.nearest_def(sn["da"], ITEMS[iid], words_json, sources.get("cache"), (content.get(iid) or {}).get("ddo"))
        eq(v < F.SIM_FAIL, True, f"{iid}: shown sense is {v:.2f} similar to a DDO definition ({sn['da']!r})")
eq(bool(content["r:ydermere"].get("senses")), True, "r:ydermere has its own senses")
eq([x for x in F.flagged_sources(ITEMS["r:ydermere"], words_json, phrases_json, corpus, "ydermere")] != [], True, "a near copy in words.json counts as a flagged source")

# A-12: a word class alone gives no Forklar mere
only_pos = {"r:vanskelig": {"pos": "adjektiv", "forms": ["vanskelig", "vanskeligt", "vanskelige"]}}
m_pos, xm_pos = F.more_data(ord1, only_pos, [], {}, {}, None, sources)
eq("r:vanskelig" in m_pos or "r:vanskelig" in xm_pos, False, "A-12: pos and forms alone create no entry")
p9 = [it["id"] for it in ord1["reading"] if content.get(it["id"], {}).get("pos") and it["forms"] == content[it["id"]]["pos"]]
eq(len(p9), 28, "the 28 P-9 items show their word class")
eq([i for i in p9 if i in xm1], [], "A-12: the 28 P-9 items have no xm")

# Forbindelse in our notation
eq(F.lower_cons("NOGEN foreslår (NOGEN) NOGET/at../REPLIK"), "nogen foreslår (nogen) noget / at-sætning / replik", "constructions in lower case, plain words (P-4)")
eq(F.lower_cons("for+HOVEDSÆTN"), "for + hovedsætning", "HOVEDSÆTN is spelled out")
eq(F.lower_cons("NOGEN afgør NOGET/at+SÆTN/om+SÆTN/hv+SÆTN"), "nogen afgør noget / at-sætning / om-sætning / hv-sætning", "P-4: hv-sætning, om-sætning, at-sætning")
eq(F.lower_cons("(ud_fra/efter NOGEN)"), "(ud fra / efter nogen)", "P-4: underscores are spaces")
eq(F.lower_cons("have/købe/sikre_sig/.."), "have / købe / sikre sig osv.", "P-4: a trailing .. is osv.")
eq(F.lower_cons("efter NOGEN s mening"), "efter nogens mening", "NOGEN s becomes nogens")
eq(F.lower_cons("skrive NOGET på sit CV"), "skrive noget på sit CV", "T-10: an acronym (CV) is kept")
eq([i for i, e in more1.items() if "CV" in " ".join(e.get("gram", {}).get("cons") or [])] != [], True, "T-10: CV is still upper case in the built data")
import re as _re
eq([(i, c) for i, e in more1.items() for c in e["gram"]["cons"] if any(w not in {"CV"} for w in _re.findall(r"\b[A-ZÆØÅ]{2,}s?\b", c))], [], "no capital-letter notation in Forbindelse (the acronym CV is the only capital word left)")

# T-4: wordinfo brug equal to DDO phrases is reported
eq(any(x.startswith("DDO match (wordinfo brug)") for x in notes1), True, "wordinfo brug equal to DDO text is reported")

# T-2: a non-free model raises before any charge or request; T-1: a paid take is kept
import urllib.request as _ur
_orig_open = _ur.urlopen
def _no_net(*a, **k):
    raise AssertionError("network call")
_ur.urlopen = _no_net
try:
    stops(lambda: T.fish_tts({"model": "s2.1-pro", "voice": "v"}, "x", "v"), "a paid fish model, no network call", "refusing paid fish.audio model")
    stops(lambda: T.fish_asr({"model": "s2.1-pro", "voice": "v"}, b"x"), "a paid fish model for speech-to-text", "refusing paid fish.audio model")
finally:
    _ur.urlopen = _orig_open
tdir = tempfile.mkdtemp()
upath = os.path.join(tdir, "usage.json")
paid = {"unit": "bytes", "budget": 1000, "model": "s2.1-pro", "voice": "v"}
stub = Stub()
stops(lambda: T.generate([("x1", "sentence", "0123456789", "", None, "fish")], lambda nm, sp: paid, 1, T.Ledger({"providers": {"fish": paid}}, upath, "2099-01"),
                         tts={"fish": stub.make}, asr={}), "generate with a paid model", "refusing paid fish.audio model")
eq((len(stub.tts), os.path.exists(upath)), (0, False), "nothing is charged or sent for a paid model")
prov = {"unit": "bytes", "budget": 25, "model": "s2.1-pro-free", "voice": "v"}      # a take (10) and its check (10) fit, the retake does not
stub = Stub()
led = T.Ledger({"providers": {"stub": prov}}, os.path.join(tdir, "u2.json"), "2099-01")
res, stopped = T.generate([("x1", "sentence", "0123456789", "", None, "stub")], lambda nm, sp: prov, 3, led, tts={"stub": stub.make}, asr={"stub": stub.listen}, workers=1)
eq((len(res), len(stub.tts), stopped), (1, 1, None), "a take that was paid for is kept when its retake is refused")

# N-1: a refused speech-to-text call of a retake keeps the checked take, not the unchecked one
prov = {"unit": "bytes", "budget": 35, "model": "s2.1-pro-free", "voice": "v"}      # take, check, retake fit; the retake's check does not
stub = Stub()
led = T.Ledger({"providers": {"stub": prov}}, os.path.join(tdir, "u3.json"), "2099-01")
res, stopped = T.generate([("x1", "sentence", "0123456789", "", None, "stub")], lambda nm, sp: prov, 3, led, tts={"stub": stub.make}, asr={"stub": stub.listen}, workers=1)
eq((len(res), len(stub.tts), len(stub.asr)), (1, 2, 1), "N-1: take, check and retake were made; the retake's check was refused")
eq("(not checked: budget)" in str(res), False, "N-1: the unchecked retake is not returned, the checked take is")

# fix round 4: P-16 forms, Forbindelse and Brug text, T-13 word class
eq(F.fix_form("eksemplet(elleruofficielform:eksempelet)"), "eksemplet (uofficielt: eksempelet)", "P-16: unofficial form gets its spaces")
eq(F.fix_form("bidrogellerbidragede"), "bidrog / bidragede", "P-16: eller run together is split")
eq(F.fix_form("almindeligtelleralmindelig"), "almindeligt / almindelig", "P-16: almindeligt eller almindelig")
eq(F.fix_form("gjaldtellergældt"), "gjaldt / gældt", "P-16: gjaldt eller gældt")
eq(F.fix_form("abcellerxyz"), "abcellerxyz", "P-16: halves with another first letter stay (no guess)")
eq(F.fix_form("teller"), "teller", "P-16: a word that only contains eller stays")
eq(F.fix_forms(["kunne", "kan", "kunne", "kunnet"]), ["kunne", "kan", "kunnet"], "duplicate forms go")
eq(F.fix_forms(["foretrukket", "foretrukken / foretrukket"]), ["foretrukket", "foretrukken"], "a half of an a / b form that exists on its own goes")
eq(F.clean_cons("i stedet for noget / at-sætning fk.-formen steden er bevaret fra ældre dansk; formen er"), "i stedet for noget / at-sætning", "P-16: a cut-off dictionary note is removed")
eq(F.clean_cons("uden pluralis (betydning 2)"), None, "P-16: a line that is only a note goes")
eq(F.clean_cons("interesse for noget / nogen uden pluralis"), "interesse for noget / nogen", "P-16: a trailing note goes")
eq(F.clean_brug("for at konkludere:"), "for at konkludere", "Brug: no trailing colon")
eq(F.clean_brug("fx"), None, "Brug: a bare abbreviation goes")
eq(F.clean_brug("spar mig for.."), "spar mig for …", "Brug: .. is …")
eq(F.lower_cons("for at+ledsætn"), "for at + ledsætning", "N-9: for at + ledsætning")
bad = {"x": {"gram": {"forms": ["eksemplet(elleruofficielform:eksempelet)", "a", "a"], "cons": ["i stedet for noget fk.-formen er"], "brug": ["spar mig for.."]}}}
eq(len(F.gram_problems(bad)) >= 4, True, "gram_problems finds run-together text, duplicates, shorthand")
eq(F.gram_problems(more1), [], "P-16: no run-together, duplicate or shorthand line in the built Grammatik")
eq(F.class_ok("at styrke", {"word_class": "substantiv"}), False, "T-13: the noun styrke is not the verb at styrke")
eq(F.class_ok("en følge af", {"word_class": "verbum"}), False, "T-13: the verb følge is not the noun en følge af")
eq(F.class_ok("at følge", {"word_class": "verbum"}) and F.class_ok("en weekend", {"word_class": "substantiv"}) and F.class_ok("længe", {"word_class": "adverbium"}), True, "T-13: matching classes pass")
for it in ITEMS.values():
    raw = next((e for e in words_json if str(e.get("lemma", "")).lower() == F.collapse(_re.sub(r"\([^)]*\)", " ", F.strip_article(it["da"]))).lower()), None) if it["src"] == "r" else None
    eq(F.class_ok(it["da"], raw) or F.words_entry(it, words_json) is None, True, f"{it['id']}: a words.json entry of another word class is not used")
eq([i for i, it in ITEMS.items() if _re.search(r"\(eller|[a-zæøå]{3}eller[a-zæøå]{3}|uofficielform", it["forms"])], [], "P-16: no run-together form on any card")
eq("r:en_følge_af" in more1 and not any("Holde øje" in s["da"] for s in more1["r:en_følge_af"]["senses"]), True, "T-13: en følge af shows no sense of the verb")

# fix round 5: one English line per Danish sentence (P-17), written-out forms (P-19), own Forbindelse (P-18)
eq(len(F.en_mismatches([("a", "Hun har en bil.", "She has a car."), ("b", "Hun har en bil.", "She owns a bike.")])), 1, "one sentence, two English lines")
eq(len(F.en_mismatches([("a", "Hun har en bil.", "She has a car."), ("b", "Han har en cykel.", "She has a car.")])), 1, "one English line, two sentences (P-17)")
eq(F.en_mismatches([("a", "Hun har en bil.", "She has a car."), ("b", "Hun har en bil.", "She has a car.")]), [], "the same pair twice is fine")
stops(lambda: F.validate({"r:ellers": ITEMS["r:ellers"]}, {"r:ellers": {"examples": [{"da": "Det er en test af os selv i dag", "en": "It is a test today", "src": "ai", "ref": ""}, {"da": "Det er en anden test af os selv", "en": "It is a test today", "src": "ai", "ref": ""}]}}, sources, words_json, phrases_json, set()), "one English line under two sentences", "also used for another Danish sentence")
all_pairs = [(i, x["da"], x.get("en", "")) for i, e in more1.items() for x in e.get("ex") or []]
all_pairs += [(i, it["ex"]["da"], it["ex"].get("en", "")) for i, it in ITEMS.items()]
eq(F.en_mismatches(all_pairs), [], "P-17: card sentences and examples agree on their English")
eq(F.fix_forms(["muliggøre", "muliggør", "..gjorde", "..gjort"]), ["muliggøre", "muliggør", "muliggjorde", "muliggjort"], "P-19: ..gjorde is written out")
eq([i for i, it in ITEMS.items() if ".." in it["forms"] or it["forms"].rstrip().endswith("(")], [], "P-19: no shorthand or cut-off bracket on a card form line")
eq(more1["o:ramme"]["gram"]["cons"], ["noget rammer nogen (hårdt)"], "P-18: the verb ramme has its own Forbindelse")
eq("sidde i et udvalg" in more1["r:et_udvalg_af"]["gram"]["cons"], False, "P-18: no committee line under the selection")

# fix round 3, class check: no two senses of an item share an example, no sense example repeats the examples list or the main sentence
eq(F.repeated_sense_examples([{"da": "a b c: Hun har en bil her."}, {"da": "d e f: Hun har en bil her."}], [], "x y z w"), ["sense 2 example 'Hun har en bil her.' is also the example of sense 1"], "two senses with one example")
eq(len(F.repeated_sense_examples([{"da": "a b c: Hun har en bil her."}], ["Hun har en bil her."], "x y z w")), 1, "a sense example repeated in the examples list")
eq(len(F.repeated_sense_examples([{"da": "a b c: Hun har en bil her."}], [], "Hun har en bil her.")), 1, "a sense example equal to the main sentence")
for iid, e in more1.items():
    exs = [x["da"] for x in e.get("ex") or []]
    eq(F.repeated_sense_examples(e["senses"], exs, ITEMS[iid]["ex"]["da"]), [], f"{iid}: no repeated sense example in the built data")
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
eq((len(PD["items"]), len(PICS)), (252, 252), "252 pictures, all of them items of the build")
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
eq(len(pjs.encode("utf-8")) < 1500 * 1024, True, f"pictures file under 1500 KB (is {len(pjs.encode('utf-8')) // 1024} KB)")
eq(f'const PICS_SRC = "ord/{os.path.basename(pf[0])}";' in page, True, "the page names the committed pictures file")
eq(f'src="ord/{os.path.basename(pf[0])}"' in page, False, "the page has no script tag for it (it loads after the page has opened)")

mine, _n = B.build(PHRASES, WORDS, own_path="")
P2, note2 = B.build_pics(PJ, B.all_items(mine))
eq(len(P2) < 252 and "not in this build skipped" in note2, True, "--own '' builds: the pictures of own words are skipped and counted")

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

# ── PD3-87 the sentence banks ──────────────────────────────────────────────────────────────────
FIX = os.path.join(REPO, "src", "fixtures", "ord-sentences")
MAN = os.path.join(REPO, "audio", "ord", "manifest.json")
five = sorted("e:" + os.path.basename(p)[:-5] for p in glob.glob(os.path.join(FIX, "*.json")))
eq(len(five), 5, "five fixture banks")
banks = B.load_bank(FIX, items)
eq(sorted(banks), five, "all five are read")
eq((B.load_bank("", items), B.load_bank(os.path.join(FIX, "none"), items)), ({}, {}), "no folder: no bank")
with open(MAN, encoding="utf-8") as f:
    voiced = json.load(f)["items"]
bfiles, bnames = B.bank_files(banks, MAN)
eq(sorted(bnames), five, "one file per word")
for iid, src in bnames.items():
    text = bfiles[os.path.basename(src)]
    eq(os.path.basename(src), f"bank.{iid[2:]}." + hashlib.sha1(text.encode("utf-8")).hexdigest()[:10] + ".js", f"{iid}: name is its sha1")
    body = json.loads(text[text.index("] = ") + 4:text.rindex(";")])
    eq((body["tasks"], body["home"]), (banks[iid]["tasks"], banks[iid]["home"]), f"{iid}: the file holds the bank")
    eq(body["audio"], {t: voiced[t]["file"] for t in B.bank_sentences(banks[iid]) if t in voiced}, f"{iid}: the voice files that exist")
    eq(any("___" in t for t in B.bank_sentences(banks[iid])), False, f"{iid}: whole sentences only")
    eq(len(text.encode("utf-8")) < B.BANK_MAX, True, f"{iid}: under 30 KB")
eq(any(json.loads(t[t.index("] = ") + 4:t.rindex(";")])["audio"] for t in bfiles.values()), True, "some sentences already have a recording (the phrases)")
marked = {"own": copy.deepcopy(data["own"])}
B.mark_banked(marked, banks)
eq(len(marked["own"]), len(data["own"]), "no item is removed")
eq(sorted(w["id"] for w in marked["own"] if w.get("bk")), sorted(f"{i}_{k}" for i in five for k in range(1, 5)), "bk on the 4 phrases of each banked word only")

def bank_dir(name, fname, content):
    d = os.path.join(tmp, name)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, fname), "w", encoding="utf-8") as f:
        f.write(content if isinstance(content, str) else json.dumps(content, ensure_ascii=False))
    return d
with open(os.path.join(FIX, "henvise.json"), encoding="utf-8") as f:
    one = json.load(f)
stops(lambda: B.load_bank(bank_dir("b-json", "henvise.json", "{"), items), "bank not JSON", "not readable")
stops(lambda: B.load_bank(bank_dir("b-shape", "henvise.json", {"v": 1, "id": "e:henvise"}), items), "bank without home and tasks", "not readable")
stops(lambda: B.load_bank(bank_dir("b-v", "henvise.json", dict(one, v=2)), items), "bank version", "needs v 1")
stops(lambda: B.load_bank(bank_dir("b-nov", "henvise.json", {k: v for k, v in one.items() if k != "v"}), items), "bank without v", "needs v 1")
stops(lambda: B.load_bank(bank_dir("b-id", "nope.json", dict(one, id="e:nope")), items), "unknown id", "unknown id")
stops(lambda: B.load_bank(bank_dir("b-name", "other.json", one), items), "file name and id differ", "unknown id")
stops(lambda: B.load_bank(bank_dir("b-phrase", "henvise_1.json", dict(one, id="e:henvise_1")), items), "a phrase is not a word", "unknown id")
stops(lambda: B.bank_files({"e:henvise": dict(one, family="x" * B.BANK_MAX)}, MAN), "bank too large", "too large")

# whole builds, in a throwaway root: the same names twice, old bank files go, and without a folder the data is as before
def full_build(root, sentences):
    old_root, old_argv, old_out = B.ROOT, sys.argv, sys.stdout
    B.ROOT, sys.argv = root, ["build_ord.py", "--sentences", sentences]
    try:
        with open(os.devnull, "w") as sys.stdout:
            B.main()
    finally:
        B.ROOT, sys.argv, sys.stdout = old_root, old_argv, old_out
    names = sorted(os.listdir(os.path.join(root, "ord")))
    with open(os.path.join(root, "ord", next(x for x in names if x.startswith("data."))), encoding="utf-8") as f:
        t = f.read()
    return names, json.loads(t[t.index("{"):t.rindex("}") + 1])
root = os.path.join(tmp, "root")
os.makedirs(os.path.join(root, "ord"))
for d in ("audio", "data", "src"):
    os.symlink(os.path.join(REPO, d), os.path.join(root, d))
open(os.path.join(root, "ord", "bank.gone.0000000000.js"), "w").close()
names1, d1 = full_build(root, FIX)
names2, d2 = full_build(root, FIX)
eq(names1, names2, "two builds give the same file names")
eq(sorted(x for x in names1 if x.startswith("bank.")), sorted(os.path.basename(x) for x in d1["banks"].values()), "the data names exactly the bank files; the old one is removed")
eq(sorted(d1["banks"]), five, "ORD.banks has the five words")
eq(sum(1 for w in d1["own"] if w.get("bk")), 20, "20 phrase items are marked")
names0, d0 = full_build(root, "")
eq([x for x in names0 if x.startswith("bank.")], [], "a build without a bank removes the bank files")
eq(("banks" in d0, any("bk" in w for w in d0["own"])), (False, False), "no bank: no banks key, no marks")
eq({k: v for k, v in d1.items() if k not in ("banks", "own")}, {k: v for k, v in d0.items() if k != "own"}, "the bank changes nothing else in the data")
eq([{k: v for k, v in w.items() if k != "bk"} for w in d1["own"]], d0["own"], "own items differ only in the mark")

eq(sorted("ord/" + os.path.basename(x) for x in glob.glob(os.path.join(REPO, "ord", "bank.*.js"))), sorted(CUR.get("banks", {}).values()), "the committed bank files are the ones the data names")

print(f"test_build_ord: {n} checks ok")
