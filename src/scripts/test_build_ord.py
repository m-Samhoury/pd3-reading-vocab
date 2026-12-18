"""Checks of build_ord.py (PD3-14): the Unit 1 Byg sætningen table, trap_why, senses and the rule classifier.
Plain asserts:  PD3_EXAMS=<PD3 project> python3 src/scripts/test_build_ord.py   (reads phrases from PD3_EXAMS like the build)."""
import json, os, sys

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
eq(data["v"], 3, "data version")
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
eq(sorted(miss), ["Hun gentog spørgsmålet.", "Vi håber ikke, at det gentager sig."], "the only texts without a file are the two sense examples of gentage")
eq(B.load_audio(MAN, data["words"]), (au, miss, total), "same input, same audio")
a0, m0, t0 = B.load_audio(os.path.join(tempfile.gettempdir(), "no-such-manifest.json"), data["words"])
eq((a0, len(m0), t0), ({}, total, total), "a missing manifest is not an error: no entries, every text listed")
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
    json.dump({"v": 2, "items": {data["words"][0]["da"]: {"file": "audio/ord/x.mp3"}, "other": {"file": "y"}}}, tf)
a1, m1, _ = B.load_audio(tf.name, data["words"])
os.unlink(tf.name)
eq(a1, {data["words"][0]["da"]: "audio/ord/x.mp3"}, "a missing entry is simply absent, texts not in ORD are not copied")

print(f"test_build_ord: {n} checks ok")
