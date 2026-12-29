"""Build the data file of the Ord & Fraser page (ord-fraser.html).

Reads pd3-data/phrases.json in the PD3 project (PD3_EXAMS, or --phrases) and the site's own data/words.json (--words) and
writes ord/data.<hash>.js, one line: window.ORD = {...};  Every word of Unit 1 (lesson order, "v": 3, each with its lesson
number) is a word of the page and also the pool the wrong meanings are drawn from. Each word gets an example phrase: the first linked phrase (file order)
not already used by an earlier word, skipping one that only repeats the word's chunk when another is free; if none is
free, the first linked phrase. The highlight (hl) is the character range of the word in that sentence; verbs also try
the imperative (at passe paa -> Pas), and a multi-word lemma may skip one sentence token once (Pas godt paa).
Since v 3 each word also has:
  bare    the word without at/en/et (what Hør og skriv and Sig det / skriv det expect);
  build   Byg sætningen phrases: its linked phrases of 3-7 words, each with the display tiles, 1-2 trap tiles (from
          tiles_extra, else har / du), the other accepted word orders, the final mark, the word-order rule key (rule_of)
          and trap_why (the first tip that has the trap in emphasis, so the sheet can say why it does not belong);
  senses  for Hvilken betydning?: [] or the 2+ verified senses of the same lemma in data/words.json (the site's own,
          already public; never DDO text from pd3-data/vocab.json) plus fixed distractors (sense 1 of another verb).
Since v 3 (optional key, no version bump: the page treats a missing key as no files) the data also has
  audio   {text: file}: the voice file of every Danish text the page can speak (each word's da, each example, sense example and
          Byg sætningen phrase, and the bare word when it has its own file), from audio/ord/manifest.json (v 2). Only texts of
          ORD; a text without a file is simply left out (the page then uses the browser voice; the dictation falls back to the
          file of the word with at/en/et), and a missing manifest gives {}. The build prints "audio: N of M texts have a file".
  slow    {text: file}: a slower recording (the voice's own slower speech) of some texts that have a file in audio, from the
          manifest's "slow" map (build_tts.py: the Fraser phrases). 🐢 plays it at rate 1; a text without one plays its
          audio file at 0.7. Optional like audio: a missing key or manifest gives {}.
Since PD3-22 (optional key "own", no version bump) the data also has own: the owner's own words and their phrases from
pd3-data/egne-ord.json (--own; written by import_egne_ord.py after the owner approved each phrase): each word an item src "f" and
each phrase an item src "p", both with own: true, topics (oral topic keys, [] = none) and batch; a phrase also reg ("h"/"n").
Since PD3-23 (optional key "alt", no version bump) a Fraser or own word or phrase may also have
  alt     {"da": [3], "en": [3]}: its own close wrong choices for Hør og vælg (Danish: what else it could have sounded
          like; English: what else it could mean), from src/ord-choices.json (--choices). Each entry needs 3 + 3 distinct
          strings, none equal to the item's da / en, or the build stops. An entry whose item is not in this build (a dropped
          own word, a build with --own '') is skipped and counted. An item without an entry has no alt (the page then draws
          its choices from the pool) and is listed in the "choices:" line.
Since PD3-24 the alt entries are not written into the data file: split_alt() takes them off the items and they go to their
own file, ord/choices.<hash>.js, one line: window.ORD_ALT = {"<item id>": {"da": [3], "en": [3]}, ...};  The page loads it
after it has opened and puts each entry back on its item as alt (until then, and if it fails, cards use the pool).
Since PD3-32 the pictures of Vælg billedet have their own file too, ord/pics.<hash>.js, one line: window.ORD_PICS =
{"<item id>": {"svg", "desc": {da, en}, "phrase": {da, en}, "why": {da, en}, "no": [ids]}, ...};  They come from
src/ord-pics.json (--pics, '' for none: no file) and the folder of the same name, src/ord-pics/, one SVG per item (the id with
':' -> '_', æ -> ae, ø -> oe, å -> aa). "no" lists the items that must not share a card with this one: the lists of the json
(groups, pairs, unsure / clear) and every picture whose description names the other word. The build stops on a bad list, a
missing or unsafe SVG, a missing text, a description that names its own word, or a word that can end with fewer than 3 wrong
pictures. Pictures of items that are not in this build are skipped and counted.
Everything is checked first; only when all checks pass are the old ord/data.*.js, ord/choices.*.js and ord/pics.*.js files removed and the
new files written, so a failed run leaves the committed files in place.

Since PD3-87 each word with a sentence bank (src/ord-sentences/<name>.json, --sentences; a missing folder means no bank) has
its own file, ord/bank.<name>.<hash>.js, one line each: window.ORD_BANKS["<item id>"] = {<the bank>, "audio": {whole
sentence: file}, "slow": {...}};  ORD.banks maps the item id to that file, and the word's phrase items get bk: 1. The build
stops on a bank file it cannot read, without v 1, or for an id that is not one of the own words. The sentences themselves
are checked by check_ord_sentences.py, not here.

Run order (render.py stitches the data file into the page):
  python3 src/scripts/build_ord.py && python3 src/scripts/render.py
"""
import argparse, glob, hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import REPO as ROOT, EXAMS  # noqa: E402
import forklar  # noqa: E402

N_WORDS = 5          # a unit needs at least this many words
PREFIXES = ("at ", "en ", "et ", "har ", "er ")
SIG = {"sig", "mig", "dig", "os", "jer"}
TOKEN = re.compile(r"\w+", re.UNICODE)
EMPH = re.compile(r"\*\*(.+?)\*\*|\*(.+?)\*")
BUILD_MIN, BUILD_MAX, MAX_TRAPS = 3, 7, 2
FALLBACK_TRAPS = ("har", "du")
RULES = {"v2", "inversion", "question_wh", "question_yn", "ikke_main", "at_subj", "sub_ikke", "fixed"}
SUBJ = {"jeg", "du", "han", "hun", "vi", "de", "man"}
HV = {"hvad", "hvordan", "hvor", "hvornår", "hvorfor", "hvem", "hvilken", "hvilket", "hvilke"}
INTERJ = {"undskyld", "ja", "nej", "tak", "jo", "okay", "hej"}
SUB_ANY = {"fordi", "hvis", "når", "selvom", "mens"}
MAX_REAL, MIN_CHOICES = 4, 3
# Mundtlig's topic family order: copy of build_oral.FAMILIES (test_build_ord.py asserts they are equal)
FAMILIES = ("arbejde", "uddannelse", "klima", "sundhed", "unge_born", "medier", "samfund")


def strip_prefix(s):
    s = s.strip()
    for p in PREFIXES:
        if s.lower().startswith(p):
            return s[len(p):].strip()
    return s


def norm(s):
    return " ".join(re.sub(r"[^\w ]|_", "", s.lower()).split())


def imperative(da):
    """'at passe paa' -> 'pas': the first token of the infinitive minus the final e, a doubled final consonant reduced.
    Only for infinitives of 4+ letters that end in e."""
    if not da.lower().startswith("at "):
        return None
    toks = TOKEN.findall(da[3:])
    if not toks or len(toks[0]) < 4 or not toks[0].lower().endswith("e"):
        return None
    st = toks[0][:-1]
    if len(st) > 1 and st[-1] == st[-2] and st[-1].lower() not in "aeiouyæøå":
        st = st[:-1]
    return st


def find_highlight(da, word):
    """[start, end] of the word in the sentence, or None. Rule: spec 'Highlight rule' (longest form first, whole word,
    then extended over the remaining tokens of a multi-word lemma)."""
    cands = [strip_prefix(f) for f in word["forms"].split("·")] + [strip_prefix(word["da"])]
    imp = imperative(word["da"])
    if imp:
        cands.append(imp)
    cands = sorted({c for c in cands if c}, key=lambda c: (-len(c), c))
    base_tokens = TOKEN.findall(strip_prefix(word["da"]).lower())
    for c in cands:
        m = re.search(r"(?<!\w)" + re.escape(c) + r"(?!\w)", da, re.IGNORECASE)
        if not m:
            continue
        start, end = m.start(), m.end()
        if len(TOKEN.findall(c)) == 1 and len(base_tokens) > 1:
            toks = list(TOKEN.finditer(da))
            i = next((k for k, t in enumerate(toks) if t.start() == start), None)
            if i is not None:
                rest = base_tokens[1:]
                j = i + 1
                skipped = False
                for r in rest:
                    def hit(k):
                        return k < len(toks) and (toks[k].group().lower() == r or (r == "sig" and toks[k].group().lower() in SIG))
                    if hit(j):
                        end = toks[j].end()
                        j += 1
                    elif not skipped and hit(j + 1):      # one sentence token may sit between (Pas godt paa)
                        skipped = True
                        end = toks[j + 1].end()
                        j += 2
                    else:
                        break
        return [start, end]
    return None


def tokens(da):
    """The display tiles of a Danish sentence: its words without punctuation; the first is lowercased unless it is "I"."""
    t = TOKEN.findall(da)
    if t and t[0] != "I":
        t[0] = t[0].lower()
    return t


def rule_of(da):
    """The word-order rule a Byg sætningen sentence trains (one of RULES); deterministic, see the spec's rule list."""
    clauses = [c for c in ([x.lower() for x in TOKEN.findall(part)] for part in da.split(",")) if c]
    if not clauses:
        return "fixed"
    for ci, c in enumerate(clauses):
        for i, t in enumerate(c):
            starts = t in SUB_ANY or (t in ("at", "om") and i == 0 and ci > 0)
            if starts and i + 2 < len(c) and c[i + 2] == "ikke":
                return "sub_ikke"
    if any(c[0] == "at" for c in clauses[1:]):
        return "at_subj"
    main = clauses[1] if len(clauses) > 1 and len(clauses[0]) == 1 and clauses[0][0] in INTERJ else clauses[0]
    if da.rstrip().endswith("?"):
        return "question_wh" if main[0] in HV else "question_yn"
    first = next((i for i, t in enumerate(main) if t in SUBJ), None)
    if first is not None and first >= 2:
        return "inversion"
    if "ikke" in main:
        return "ikke_main"
    if main[0] in SUBJ or main[0] in ("det", "der", "den"):
        return "v2"
    return "fixed"


def clean_tip(s):
    return s.replace("*", "")


def build_phrase(pid, p):
    """One Byg sætningen phrase from a phrase-shaped dict (da, en and optional tiles_extra, accept, tips), or None when it has
    fewer than 3 or more than 7 tokens. It may come back with an empty traps list; the callers decide what that means."""
    tiles = tokens(p["da"])
    if not BUILD_MIN <= len(tiles) <= BUILD_MAX:
        return None
    key = [t.lower() for t in tiles]
    traps = []
    for extra in p.get("tiles_extra") or []:
        tt = [x.lower() for x in TOKEN.findall(extra)]
        if len(tt) == 1 and tt[0] not in key and tt[0] not in traps and len(traps) < MAX_TRAPS:
            traps.append(tt[0])
    if not traps:
        fb = next((x for x in FALLBACK_TRAPS if x not in key), None)
        if fb:
            traps.append(fb)
    accept = []
    for a in p.get("accept") or []:
        al = [x.lower() for x in TOKEN.findall(a)]
        if al != key and sorted(al) == sorted(key) and al not in accept:
            accept.append(al)
    why = {}
    for trap in traps:
        for tip in p.get("tips") or []:
            spans = [m.group(1) or m.group(2) for m in EMPH.finditer(tip.get("da", ""))]
            if any(trap in [x.lower() for x in TOKEN.findall(sp)] for sp in spans):
                why[trap] = {"da": clean_tip(tip["da"]), "en": clean_tip(tip.get("en", ""))}
                break
    end = p["da"].rstrip()[-1:] if p["da"].rstrip()[-1:] in (".", "?", "!") else ""
    return {"id": pid, "da": p["da"], "en": p["en"], "tiles": tiles, "traps": traps, "accept": accept,
            "end": end, "rule": rule_of(p["da"]), "trap_why": why}


def build_phrases(wid, phrases):
    """Byg sætningen phrases of a word: its linked phrases (file order) with 3-7 tokens. A phrase may come back with an
    empty traps list; build() stops on that."""
    out = []
    for pid, p in phrases.items():
        if wid not in (p.get("words") or []):
            continue
        b = build_phrase(pid, p)
        if b:
            out.append(b)
    return out


def senses_for(word, words_json, bare):
    """([senses], note). Real senses of the same lemma in the site's data/words.json (2+, all verified and complete, with
    a highlight), up to 4, plus distractors (sense 1 of another entry of the same word class) up to 3 choices."""
    entry = next((e for e in words_json if str(e.get("lemma", "")).lower() == bare.lower()), None)
    if entry is None:
        return [], None
    ss = sorted(entry.get("senses") or [], key=lambda s: s.get("n", 0))
    if len(ss) < 2:
        return [], None
    real = []
    for s in ss:
        if s.get("verified") is not True or not all(s.get(k) for k in ("da_definition", "en_definition", "example_da", "example_en")):
            return [], f"senses skipped for {word['id']}: sense {s.get('n')} of {entry.get('id')} is not verified and complete"
        hl = find_highlight(s["example_da"], word)
        if hl is None:
            return [], f"senses skipped for {word['id']}: no highlight in sense {s.get('n')} of {entry.get('id')}: {s['example_da']}"
        real.append({"da": s["da_definition"], "en": s["en_definition"],
                     "ex": {"da": s["example_da"], "en": s["example_en"], "hl": hl}, "real": True})
    real = real[:MAX_REAL]
    out = list(real)
    cls = str(entry.get("word_class", "")).split()[:1]
    seen_en = {s["en"] for s in real}
    used = {entry.get("id")}
    while len(out) < MIN_CHOICES:
        d = None
        for e in words_json:
            if e.get("id") in used or str(e.get("lemma", "")).lower() == bare.lower():
                continue
            if str(e.get("word_class", "")).split()[:1] != cls:
                continue
            s1 = next((s for s in e.get("senses") or [] if s.get("n") == 1), None)
            if not s1 or s1.get("verified") is not True or not s1.get("da_definition") or not s1.get("en_definition"):
                continue
            if s1["en_definition"] in seen_en:
                continue
            d = (e, s1)
            break
        if d is None:
            return [], f"senses skipped for {word['id']}: not enough distractors of class {cls}"
        used.add(d[0]["id"])
        seen_en.add(d[1]["en_definition"])
        out.append({"da": d[1]["da_definition"], "en": d[1]["en_definition"], "real": False})
    return out, None


def spoken_texts(words):
    """Every Danish text the page can pass to Speech.say, as (text, alt) in first-seen order. alt is the text whose file stands
    in when the text has none: the dictation says the bare word and falls back to the file of the word with at/en/et."""
    seen, out = set(), []
    def add(t, alt=None):
        if t and t not in seen:
            seen.add(t); out.append((t, alt))
    for w in words:
        add(w["da"]); add(w["bare"], w["da"]); add(w["ex"]["da"])
        add((w.get("ask") or {}).get("da"))
        for b in w["build"]:
            add(b["da"])
        for s in w["senses"]:
            if s.get("real"):
                add(s["ex"]["da"])
    return out


def load_audio(manifest_path, words):
    """({text: file}, [texts without a file]) for the spoken texts. A missing or unreadable manifest is not an error: every text
    is then listed as without a file. A bare word whose word-with-article has a file counts as covered (the page plays that
    file); it gets no entry of its own."""
    items = {}
    try:
        m = json.load(open(manifest_path, encoding="utf-8"))
        items = m.get("items") or {}
        if not isinstance(items, dict):
            items = {}
    except (OSError, ValueError, AttributeError):
        items = {}
    def file_of(t):
        e = items.get(t)
        f = e.get("file") if isinstance(e, dict) else None
        return f if isinstance(f, str) and f else None
    audio, missing, texts = {}, [], spoken_texts(words)
    for t, alt in texts:
        f = file_of(t)
        if f:
            audio[t] = f
        elif not (alt and file_of(alt)):
            missing.append(t)
    return audio, missing, len(texts)


def load_slow(manifest_path, audio):
    """{text: file} from the manifest's "slow" map, for the texts that also have a file in audio (so only texts of ORD).
    A missing or unreadable manifest, or one without "slow", gives {}."""
    try:
        m = json.load(open(manifest_path, encoding="utf-8"))
        slow = m.get("slow") or {}
    except (OSError, ValueError, AttributeError):
        return {}
    if not isinstance(slow, dict):
        return {}
    out = {}
    for t in sorted(audio):
        e = slow.get(t)
        f = e.get("file") if isinstance(e, dict) else None
        if isinstance(f, str) and f:
            out[t] = f
    return out


def _read_json(path, what, flag, kind=None):
    if not os.path.isfile(path):
        raise SystemExit(f"{what} file missing: {path} (set PD3_EXAMS or pass {flag})")
    try:
        d = json.load(open(path, encoding="utf-8"))
        if kind is not None and not isinstance(d, kind):
            raise TypeError(f"not a {kind.__name__}")
    except (ValueError, TypeError) as e:
        raise SystemExit(f"{what} file not readable ({type(e).__name__}: {e}): {path}")
    return d


def live_units(d, path=""):
    """The units of phrases.json that are live (status is not "draft"), file order. Unit 1 must be among them."""
    try:
        us = [u for u in d["units"] if str(u.get("status", "")).lower() != "draft"]
        for u in us:
            u["n"], u["title"], u["title_en"], u["lessons"]
    except (KeyError, TypeError, AttributeError) as e:
        raise SystemExit(f"phrases file not readable ({type(e).__name__}: {e}): {path}")
    if not us:
        raise SystemExit(f"no live unit in the phrases file (every unit is a draft or the list is empty): {path}")
    if us[0]["n"] != 1:
        raise SystemExit(f"unit 1 is not live in the phrases file: {path}")
    return us


def collapse(s):
    return " ".join(s.split())


def reading_answers(word):
    """(bare, accept) of a reading card, spec 'Reading answers'. Examples: 'at ansøge (om)' -> ('ansøge', ['ansøge om']),
    'om / hvorvidt' -> ('om', ['hvorvidt', 'om hvorvidt']), 'ikke kun … men også' -> ('ikke kun men også', []).
    accept: the parentheses dropped with their content kept (once per / alternative inside them), every top-level / alternative,
    the slash-free whole string and, for a card with …, the card without it; never bare itself."""
    b = strip_prefix(word)
    paren = re.compile(r"\(([^)]*)\)")
    no_par = paren.sub(" ", b)
    bare = collapse(no_par.split(" / ")[0].replace("…", " "))
    groups = [[x.strip() for x in g.split("/") if x.strip()] for g in paren.findall(b)]
    cands = []
    for k, alts in enumerate(groups):
        for a in alts:
            it = iter(range(len(groups)))
            cands.append(paren.sub(lambda m: a if next(it) == k else m.group(1).replace("/", " "), b))
    if " / " in no_par:
        cands += no_par.split(" / ")
        cands.append(no_par.replace(" / ", " "))
    if "…" in b:
        cands.append(no_par)
    accept = []
    for c in cands:
        c = collapse(c.replace("…", " "))
        if c and c != bare and c not in accept:
            accept.append(c)
    return bare, accept


def phrase_items(d, words, units):
    """The Fraser phrases of the live units as items (src "p"), in lesson order."""
    out = []
    for u in units:
        for l in u["lessons"]:
            for key in l.get("phrases") or []:
                p = d["phrases"].get(key)
                if not p:
                    raise SystemExit(f"phrase {key} is in unit {u['n']} lesson {l['n']} but missing from phrases")
                tips = p.get("tips") or []
                forms = clean_tip(tips[0].get("da", "")).strip() if tips else ""
                hl = None
                for wid in p.get("words") or []:
                    w = words.get(wid)
                    if w:
                        hl = find_highlight(p["da"], w)
                        if hl:
                            break
                b = build_phrase(key, p)
                bld = []
                if b:
                    if not b["traps"]:
                        raise SystemExit(f"no trap tile for Byg sætningen phrase {key}")
                    if b["rule"] not in RULES:
                        raise SystemExit(f"unknown rule {b['rule']} for phrase {key}")
                    bld = [b]
                out.append({"id": "p:" + key, "src": "p", "da": p["da"], "en": p["en"], "forms": forms, "chunk": "",
                            "bare": p["da"].rstrip().rstrip(".?!").rstrip(), "accept": list(p.get("accept") or []),
                            "ex": {"id": key, "da": p["da"], "en": p["en"], "hl": hl}, "build": bld, "senses": [],
                            "lesson": l["n"], "unit": u["n"]})
    return out


def oral_items(path, answers_path):
    """(items, topics): the oral words of oral-vocab.json (src "o"), topics in Mundtlig's family order, a word in two topics
    belongs to the first one."""
    ov = _read_json(path, "oral vocab", "--oral", dict)
    answers = _read_json(answers_path, "oral answers", "--answers", dict)
    try:
        topics = list(ov["topics"])
        order = sorted(range(len(topics)),
                       key=lambda i: (FAMILIES.index(topics[i].get("family")) if topics[i].get("family") in FAMILIES else len(FAMILIES), i))
        items, seen, tinfo = [], set(), []
        for i in order:
            t = topics[i]
            n = 0
            model = []
            for q in t.get("qids") or []:
                for a in (answers.get(q) or {}).get("answer") or []:
                    if a.get("text"):
                        model.append(a["text"])
            for w in t["words"]:
                for k in ("id", "da", "en", "sentence"):
                    if not isinstance(w.get(k), str) or not w[k].strip():
                        raise SystemExit(f"oral word {w.get('id')!r} in {t['key']}: empty or missing {k}")
                sp = w.get("span")
                if not (isinstance(sp, list) and len(sp) == 2 and all(isinstance(x, int) for x in sp)
                        and 0 <= sp[0] < sp[1] <= len(w["sentence"])):
                    raise SystemExit(f"oral word {w['id']} in {t['key']}: bad span {sp!r} for its sentence")
                if w["id"] in seen:
                    continue
                seen.add(w["id"])
                n += 1
                span_text = w["sentence"][sp[0]:sp[1]].lower()
                bld, used = [], set()
                own = build_phrase("o:" + w["id"], {"da": w["sentence"], "en": w.get("sentence_en") or ""})
                if own and own["traps"]:
                    bld.append(own)
                    used.add(norm(w["sentence"]))
                for m in model:
                    if len(bld) >= 2:
                        break
                    if norm(m) in used or span_text not in m.lower():
                        continue
                    b = build_phrase(f"o:{w['id']}#{len(bld) + 1}", {"da": m, "en": ""})
                    if b and b["traps"]:
                        bld.append(b)
                        used.add(norm(m))
                items.append({"id": "o:" + w["id"], "src": "o", "da": w["da"], "en": w["en"], "forms": w.get("use") or "",
                              "chunk": "", "bare": strip_prefix(w["da"]), "accept": [],
                              "ex": {"id": "o:" + w["id"], "da": w["sentence"], "en": w.get("sentence_en") or "", "hl": sp},
                              "build": bld, "senses": [], "topic": t["key"]})
            tinfo.append({"key": t["key"], "title": t["title"], "title_en": t.get("title_en", ""),
                          "family": t.get("family", ""), "n": n})
    except (KeyError, TypeError, AttributeError) as e:
        raise SystemExit(f"oral vocab file not readable ({type(e).__name__}: {e}): {path}")
    return items, tinfo


HINTS = {   # connector word class -> our own Danish word-order hint (never DDO wording)
    "konjunktion (underordnende)": "{w} + ledsætning: subjekt, ikke, verbum",
    "konjunktion (sideordnende)": "{w} + hovedsætning: ordstilling som normalt",
}


def class_label(card, info):
    """The word class of a reading card: our wordinfo.json label, else the card's own dict.pos, else from its article (at/en/et)."""
    lab = (info or {}).get("pos") or (card.get("dict") or {}).get("pos") or ""
    if not lab:
        first = card["word"].split(" ", 1)[0].lower()
        lab = {"at": "verbum", "en": "substantiv, fælleskøn", "et": "substantiv, intetkøn"}.get(first, "")
    return lab


def reading_items(vocab_path, words_json, info_path=None):
    """(items, notes): the reading cards of vocab.json (src "r"), priority 1 to 4 then file order. Only the card's word, meaning
    and example, plus forms, construction and senses from the site's own data/words.json (never DDO text)."""
    cards = _read_json(vocab_path, "vocab", "--vocab", dict).get("cards")
    if not isinstance(cards, dict):
        raise SystemExit(f"vocab file not readable (no cards): {vocab_path}")
    infos = _read_json(info_path, "wordinfo", "--wordinfo", dict) if info_path else {}
    order = sorted(enumerate(cards.items()), key=lambda e: (int(e[1][1].get("priority", 9)), e[0]))
    notes, out, nohl, nofm = [], [], [], []
    for _, (k, c) in order:
        for f in ("word", "meaning", "example"):
            if not isinstance(c.get(f), str) or not c[f].strip():
                raise SystemExit(f"reading card {k}: empty or missing {f}")
        bare, accept = reading_answers(c["word"])
        lemma = collapse(re.sub(r"\([^)]*\)", " ", strip_prefix(c["word"])))
        entry = next((e for e in words_json if str(e.get("lemma", "")).lower() == lemma.lower()), None)
        swapped = not forklar.class_ok(c["word"], entry)
        if swapped:
            entry = None                    # the noun "styrke" is not the verb "at styrke": no forms, construction or senses from it
        forms = " · ".join(forklar.fix_forms(entry["forms"])) if entry and isinstance(entry.get("forms"), list) and entry["forms"] else ""
        constr = entry.get("construction") if entry else None
        chunk = constr[0] if isinstance(constr, list) and constr and isinstance(constr[0], str) else ""
        info = infos.get(k) or {}
        if swapped and not forms:           # the item's own forms from wordinfo.json instead (en følge af: følgen, følger, ...)
            wf = info.get("forms")
            if wf and isinstance(wf[0], list):
                forms = " · ".join(forklar.fix_forms([x for x in wf[0] if isinstance(x, str)]))
        label = class_label(c, info).rstrip(" (")       # "substantiv, fælleskøn (" in the source (P-19)
        shown = forms
        if shown and norm(shown) in (norm(c["word"]), norm(bare), norm(strip_prefix(c["word"]))):
            shown = ""                      # a form line that only repeats the word says nothing
        if not chunk:
            ic = info.get("construction")
            chunk = ic[0] if isinstance(ic, list) and ic and isinstance(ic[0], str) else ""
        if not chunk:                       # the preposition written in the card's own word: "afhængig (af)" -> "afhængig + af"
            m = re.search(r"\(([^)]*)\)", c["word"])
            alts = [x.strip() for x in m.group(1).split("/")] if m else []
            if alts and all(x.replace(" ", "").isalpha() and x not in ("fx", "at") for x in alts):
                chunk = f"{bare} + " + " / ".join(alts)
        if not chunk and int(c.get("priority", 9)) == 1:
            if label in HINTS:
                chunk = HINTS[label].format(w=bare)
            elif label == "adverbium":
                chunk = f"står ofte først: {bare} + verbum + subjekt"
        if not shown:
            shown = label
        if not (shown or chunk):
            nofm.append(k)
        core = collapse(re.sub(r"\([^)]*\)", " ", c["word"]).split(" / ")[0].replace("…", " "))
        hl = None
        for da in [core, bare] + accept:
            hl = find_highlight(c["example"], {"da": da, "forms": forms})
            if hl:
                break
        if hl is None:
            nohl.append(k)
        sn, note = ([], None)
        if entry:
            sn, note = senses_for({"id": "r:" + k, "da": core, "forms": forms}, words_json, lemma)
        if note:
            notes.append(note)
        ex = {"id": "r:" + k, "da": c["example"], "en": "", "hl": hl}
        bp = build_phrase("r:" + k, {"da": c["example"], "en": ""})
        out.append({"id": "r:" + k, "src": "r", "da": c["word"], "en": c["meaning"], "forms": shown, "chunk": chunk,
                    "bare": bare, "accept": accept, "ex": ex, "build": [bp] if bp and bp["traps"] else [], "senses": sn,
                    "group": c.get("group", ""), "pri": int(c.get("priority", 9))})
    if nofm:
        notes.append(f"reading words without a form or Brug line ({len(nofm)}): " + ", ".join(nofm))
    if nohl:
        notes.append(f"reading words without a highlight ({len(nohl)}): " + ", ".join(nohl))
    return out, notes


def own_items(path, topic_keys):
    """The owner's own words (PD3-22, pd3-data/egne-ord.json) as items: each word (src "f", own) and each of its phrases
    (src "p", own). A word and its phrases carry the oral topics they were tagged with (an empty list: no topic), the batch
    date and, for a phrase, reg "h" (hverdag) or "n" (nyhed). Words come in file order, each followed by its phrases.
    The owner's word is always kept, so nothing here drops a word; a phrase of 3-7 words also gets a Byg sætningen build."""
    d = _read_json(path, "own words", "--own", dict)
    try:
        words, phrases = d["words"], d["phrases"]
        out = []
        for k, p in phrases.items():
            if not any(x in words for x in (p.get("words") or [])):
                raise SystemExit(f"own phrase {k} is not linked to any own word")
        for wid, w in words.items():
            for k in ("da", "en"):
                if not isinstance(w.get(k), str) or not w[k].strip():
                    raise SystemExit(f"own word {wid}: empty or missing {k}")
            topics = list(w.get("topics") or [])
            for t in topics:
                if t not in topic_keys:
                    raise SystemExit(f"own word {wid}: unknown oral topic {t!r}")
            wd = {"da": w["da"], "forms": w.get("forms") or ""}
            mine = [(k, p) for k, p in phrases.items() if wid in (p.get("words") or [])]
            for k, p in mine:
                if p.get("register") not in ("neutral", "news"):
                    raise SystemExit(f"own phrase {k}: register must be neutral or news, not {p.get('register')!r}")
                for f in ("da", "en"):
                    if not isinstance(p.get(f), str) or not p[f].strip():
                        raise SystemExit(f"own phrase {k}: empty or missing {f}")
            if not mine:
                raise SystemExit(f"own word {wid} has no approved phrase")
            bld, items = [], []
            for k, p in mine:
                hl = find_highlight(p["da"], wd)
                b = build_phrase("e:" + k, p)
                if b and not b["traps"]:
                    raise SystemExit(f"no trap tile for own phrase {k}")
                if b:
                    bld.append(b)
                items.append({"id": "e:" + k, "src": "p", "own": True, "reg": "n" if p.get("register") == "news" else "h",
                              "da": p["da"], "en": p["en"], "forms": "", "chunk": "", "bare": p["da"].rstrip().rstrip(".?!").rstrip(),
                              "accept": list(p.get("accept") or []), "ex": {"id": "e:" + k, "da": p["da"], "en": p["en"], "hl": hl},
                              "build": [b] if b else [], "senses": [], "topics": topics, "batch": w.get("batch") or "", "word": "e:" + wid})
            first = next((i for i in items if i["ex"]["hl"]), items[0])
            out.append({"id": "e:" + wid, "src": "f", "own": True, "da": w["da"], "en": w["en"], "forms": w.get("forms") or "",
                        "chunk": w.get("chunk") or "", "bare": strip_prefix(w["da"]), "accept": [],
                        "ex": dict(first["ex"]), "build": bld, "senses": [], "tips": [str(x) for x in w.get("tips") or []],
                        "topics": topics, "batch": w.get("batch") or ""})
            out.extend(items)
    except (KeyError, TypeError, AttributeError) as e:
        raise SystemExit(f"own words file not readable ({type(e).__name__}: {e}): {path}")
    return out


def attach_choices(path, items):
    """PD3-23: put each item's stored close choices (src/ord-choices.json) on it as alt; returns (ids without any, skipped entries)."""
    d = _read_json(path, "choices", "--choices", dict)
    entries = d.get("items")
    if d.get("v") != 1 or not isinstance(entries, dict):
        raise SystemExit(f"choices file needs v 1 and an items object: {path}")
    by, skipped = {w["id"]: w for w in items}, 0
    for k, e in entries.items():
        w = by.get(k)
        if not w:
            skipped += 1
            continue
        if not isinstance(e, dict) or set(e) != {"da", "en"}:
            raise SystemExit(f"choices for {k} need exactly da and en")
        for lang in ("da", "en"):
            xs = e[lang]
            if not isinstance(xs, list) or len(xs) != 3 or not all(isinstance(x, str) and x.strip() for x in xs):
                raise SystemExit(f"choices for {k} ({lang}) need 3 texts")
            ns = [collapse(x).lower() for x in [w[lang]] + xs]
            if len(set(ns)) != 4:
                raise SystemExit(f"choices for {k} ({lang}) repeat each other or the answer: {xs}")
        w["alt"] = {"da": [collapse(x) for x in e["da"]], "en": [collapse(x) for x in e["en"]]}
    return [w["id"] for w in items if w["src"] in ("f", "p") and "alt" not in w], skipped


# ── PD3-32 Vælg billedet: the pictures ────────────────────────────────────────────────────────
# function words and light verbs that may stand in a description although they are also in the word ("have ondt", "be busy")
PIC_STOP = set("""sig med til for fra der det den dem man sin sit sine ens the and with from one ones someone something their your his her its
not out off over down away put hand stand being are has have had get gets got give gives giving keep keeps make makes take takes does goes going
være har havde får gå går gik stå står tage tager give giver holde holder blive bliver komme kommer lade lader""".split())
PIC_MIN_PARTNERS = 10
PIC_BAD_SVG = re.compile(r"<\s*(script|text|a|image|foreignObject|use|style)\b|\bhref\s*=|\son\w+\s*=|url\((?!#)", re.IGNORECASE)


def pic_file(iid):
    return iid.replace(":", "_").replace("æ", "ae").replace("ø", "oe").replace("å", "aa") + ".svg"


def pic_words(item):
    """The content words of an item (da, bare, en without the brackets): 3+ letters or all capitals, no function word or light verb."""
    out = set()
    for f in ("da", "bare", "en"):
        for t in TOKEN.findall(re.sub(r"\([^)]*\)", " ", item.get(f) or "")):
            if (len(t) >= 3 or (len(t) == 2 and t.isupper())) and t.lower() not in PIC_STOP:
                out.add(t.lower())
    return out


def pic_names(desc, words):
    """The content word that a word of the description starts with ("kirken" for "kirke"), or in Danish is the base form
    of ("bil" for "bilen"), or None."""
    for lang in ("da", "en"):
        for t in TOKEN.findall(desc[lang].lower()):
            for w in words:
                base = lang == "da" and len(t) >= 3 and w.startswith(t) and w[len(t):] in ("en", "et", "n", "t", "ene", "erne")
                if t.startswith(w) or base:
                    return w
    return None


def pic_partners(ids, no):
    """Stops when some word can end with fewer than 3 wrong pictures, however they are picked; returns the smallest number
    of allowed partners."""
    bit = {i: 1 << k for k, i in enumerate(ids)}
    full = (1 << len(ids)) - 1
    ok = [full & ~(sum(bit[x] for x in no[i]) | bit[i]) for i in ids]
    def bits(m):
        while m:
            low = m & -m
            yield low.bit_length() - 1
            m ^= low
    for k, i in enumerate(ids):
        for a in [None, *bits(ok[k])]:
            left = ok[k] if a is None else ok[k] & ok[a]
            if not left:
                raise SystemExit(f"picture {i}: picking can end with fewer than 3 partners")
            if a is None:
                continue
            for b in bits(left):
                if not left & ok[b]:
                    raise SystemExit(f"picture {i}: picking can end with fewer than 3 partners")
    low = min(bin(m).count("1") for m in ok)
    if low < PIC_MIN_PARTNERS:
        raise SystemExit(f"a picture has only {low} allowed partners (fewer than {PIC_MIN_PARTNERS})")
    return low


def build_pics(path, items):
    """({item id: entry}, note) of src/ord-pics.json for the items of this build."""
    d = _read_json(path, "pictures", "--pics", dict)
    entries = d.get("items")
    if d.get("v") != 1 or not isinstance(entries, dict):
        raise SystemExit(f"pictures file needs v 1 and an items object: {path}")
    folder = os.path.splitext(path)[0]
    by = {w["id"]: w for w in items}
    try:
        groups = [set(g) for g in d["groups"].values()]
        pairs = [frozenset(p) for p in d["pairs"]]
        unsure, clear = set(d["unsure"]), set(d["clear"])
    except (KeyError, TypeError, AttributeError) as e:
        raise SystemExit(f"pictures file needs groups, pairs, unsure and clear ({type(e).__name__}: {e}): {path}")
    for x in sorted(set().union(*groups, *pairs, unsure, clear)):
        if x not in entries:
            raise SystemExit(f"unknown picture id in the look-alike lists: {x}")
    ids, svgs, skipped = [], {}, 0
    for iid, e in entries.items():
        for k in ("desc", "phrase", "why"):
            v = e.get(k) if isinstance(e, dict) else None
            if not isinstance(v, dict) or not all(isinstance(v.get(l), str) and v[l].strip() for l in ("da", "en")):
                raise SystemExit(f"picture {iid}: missing text {k} (da and en)")
        f = os.path.join(folder, pic_file(iid))
        if not os.path.isfile(f):
            raise SystemExit(f"picture {iid}: missing SVG {f}")
        svg = open(f, encoding="utf-8").read()
        if not svg.startswith("<svg ") or 'viewBox="0 0 400 300"' not in svg.split(">", 1)[0] or PIC_BAD_SVG.search(svg):
            raise SystemExit(f"picture {iid}: the SVG needs viewBox 0 0 400 300 and no script, text or link: {f}")
        if iid not in by:
            skipped += 1
            continue
        ids.append(iid)
        svgs[iid] = svg
    words = {i: pic_words(by[i]) for i in ids}
    no = {i: set() for i in ids}
    named = 0
    for a in ids:
        own = pic_names(entries[a]["desc"], words[a])
        if own:
            raise SystemExit(f"picture {a}: the description names its own word ({own})")
        for b in ids:
            if a == b:
                continue
            x = pic_names(entries[a]["desc"], words[b])
            if x:
                named += 1
            if (x or any(a in g and b in g for g in groups) or frozenset((a, b)) in pairs
                    or (a in unsure and b not in clear) or (b in unsure and a not in clear)):
                no[a].add(b)
                no[b].add(a)
    if not ids:
        return {}, f"pictures: none ({skipped} skipped)"
    low = pic_partners(ids, no)
    out = {i: {"svg": svgs[i], **{k: entries[i][k] for k in ("desc", "phrase", "why")}, "no": sorted(no[i])} for i in ids}
    return out, (f"pictures: {len(out)} items, smallest number of partners {low}, {named} descriptions name another word"
                 + (f", {skipped} pictures of items not in this build skipped" if skipped else ""))


def attach_questions(path, items):
    """PD3-68: put the exam question that uses an item's word (src/ord-questions.json) on it as ask; returns the number attached."""
    d = _read_json(path, "questions", "--questions", dict)
    entries = d.get("items")
    if d.get("v") != 1 or not isinstance(entries, dict):
        raise SystemExit(f"questions file needs v 1 and an items object: {path}")
    by = {w["id"]: w for w in items}
    n = 0
    for iid, e in entries.items():
        if not (isinstance(e, dict) and all(isinstance(e.get(k), str) and e[k].strip() for k in ("exam", "da", "en"))
                and re.fullmatch(r"20\d\d[sv]", e["exam"])):
            raise SystemExit(f"question of {iid}: needs exam (like 2020s), da and en")
        hl = e.get("hl")
        if not (isinstance(hl, list) and len(hl) == 2 and all(isinstance(x, int) for x in hl) and 0 <= hl[0] < hl[1] <= len(e["da"])):
            raise SystemExit(f"question of {iid}: hl must be [start, end] inside da")
        if iid in by:
            by[iid]["ask"] = {k: e[k] for k in ("exam", "da", "en", "hl")}
            n += 1
    return n


def check_ids(items):
    seen = {}
    for it in items:
        if it["id"] in seen:
            raise SystemExit(f"id clash: {it['id']} is in {seen[it['id']]} and {it['src']}")
        seen[it["id"]] = it["src"]


def build(path, words_path=None, oral_path=None, answers_path=None, vocab_path=None, info_path=None, own_path=None, choices_path=None, forklar_dir=None, questions_path=None):
    words_path = words_path or os.path.join(ROOT, "data", "words.json")
    oral_path = oral_path or os.path.join(EXAMS, "pd3-data", "oral-vocab.json")
    answers_path = answers_path or os.path.join(EXAMS, "pd3-data", "oral-answers.json")
    vocab_path = vocab_path or os.path.join(EXAMS, "pd3-data", "vocab.json")
    info_path = info_path or os.path.join(EXAMS, "pd3-data", "wordinfo.json")
    own_default = os.path.join(EXAMS, "pd3-data", "egne-ord.json")
    own_path = own_path if own_path is not None else (own_default if os.path.isfile(own_default) else "")   # own words are optional
    for p_, what, flag in ((path, "phrases", "--phrases"), (words_path, "words", "--words"), (oral_path, "oral vocab", "--oral"),
                           (answers_path, "oral answers", "--answers"), (vocab_path, "vocab", "--vocab"),
                           (info_path, "wordinfo", "--wordinfo")):
        if not os.path.isfile(p_):
            raise SystemExit(f"{what} file missing: {p_} (set PD3_EXAMS or pass {flag})")
    words_json = _read_json(words_path, "words", "--words", list)
    d = _read_json(path, "phrases", "--phrases", dict)
    units = live_units(d, path)
    try:
        words, phrases = d["words"], d["phrases"]
        per_unit = [[w for l in u["lessons"] for w in l["words"]] for u in units]
        unit_of = {w: u["n"] for u, ids_ in zip(units, per_unit) for w in ids_}
        lesson_of = {w: l["n"] for u in units for l in u["lessons"] for w in l["words"]}
    except (KeyError, TypeError) as e:
        raise SystemExit(f"phrases file not readable ({type(e).__name__}: {e}): {path}")
    for u, ids_ in zip(units, per_unit):
        if len(ids_) < N_WORDS:
            raise SystemExit(f"fewer than {N_WORDS} words in unit {u['n']} ({len(ids_)})")
    ids = [w for ids_ in per_unit for w in ids_]
    unit = units[0]
    out, used, notes = [], set(), []
    for wid in ids:
        w = words.get(wid)
        if not w:
            raise SystemExit(f"word {wid} is in unit {unit_of[wid]} but missing from words")
        linked = [k for k, p in phrases.items() if wid in (p.get("words") or [])]
        if not linked:
            raise SystemExit(f"no example phrase for word {wid}")
        free = [k for k in linked if k not in used]
        pid = next((k for k in free if norm(phrases[k]["da"]) != norm(w["chunk"])), None) or (free[0] if free else linked[0])
        used.add(pid)
        p = phrases[pid]
        hl = find_highlight(p["da"], w)
        if hl is None:
            raise SystemExit(f"no highlight for word {wid} in its example phrase {pid}: {p['da']}")
        bare = strip_prefix(w["da"])
        bld = build_phrases(wid, phrases)
        if not bld:
            raise SystemExit(f"no Byg sætningen phrase for word {wid}")
        for b in bld:
            if not b["traps"]:
                raise SystemExit(f"no trap tile for Byg sætningen phrase {b['id']} (word {wid})")
            if b["rule"] not in RULES:
                raise SystemExit(f"unknown rule {b['rule']} for phrase {b['id']}")
        sn, note = senses_for({"id": wid, "da": w["da"], "forms": w["forms"]}, words_json, bare)
        if note:
            notes.append(note)
        out.append({"id": wid, "da": w["da"], "forms": w["forms"], "en": w["en"], "chunk": w["chunk"],
                    "lesson": lesson_of[wid], "ex": {"id": pid, "da": p["da"], "en": p["en"], "hl": hl},
                    "bare": bare, "build": bld, "senses": sn, "src": "f", "unit": unit_of[wid], "accept": []})
    pool_ids = per_unit[0] if len(units) == 1 else ids
    pool = []
    for wid in pool_ids:
        pool.append({"id": wid, "da": words[wid]["da"], "en": words[wid]["en"]})
    if len({p["en"] for p in pool}) < 4:
        raise SystemExit("the pool has fewer than 4 distinct English meanings")
    ph = phrase_items(d, words, units)
    oral, topics = oral_items(oral_path, answers_path)
    reading, rnotes = reading_items(vocab_path, words_json, info_path)
    notes += rnotes
    own = own_items(own_path, {t["key"] for t in topics}) if own_path else []
    check_ids(out + ph + oral + reading + own)
    choices_path = choices_path if choices_path is not None else os.path.join(ROOT, "src", "ord-choices.json")
    if choices_path:
        bare_ids, skipped = attach_choices(choices_path, out + ph + oral + reading + own)
        notes.append(f"choices: {sum(1 for x in out + ph + oral + reading + own if 'alt' in x)} items have their own, "
                     f"{len(bare_ids)} Fraser/own items have none" + (f" ({', '.join(bare_ids[:8])}{' …' if len(bare_ids) > 8 else ''})" if bare_ids else "")
                     + (f", {skipped} entries for items not in this build skipped" if skipped else ""))
    questions_path = questions_path if questions_path is not None else os.path.join(ROOT, "src", "ord-questions.json")
    if questions_path:
        notes.append(f"questions: {attach_questions(questions_path, out + ph + oral + reading + own)} items show their exam question")
    data = ({"v": 4, "unit": {"n": unit["n"], "title": unit["title"], "title_en": unit["title_en"]},
             "units": [{"n": u["n"], "title": u["title"], "title_en": u["title_en"]} for u in units],
             "words": out, "phrases": ph, "oral": oral, "reading": reading, "topics": topics, "pool": pool,
             **({"own": own} if own else {})})
    if forklar_dir:                               # PD3-18: the English of the main sentences and the word class of 28 reading words
        n_r, n_o, n_p = forklar.apply_main(data, forklar.load_content(forklar_dir))
        notes.append(f"forklar: main sentence English from the content files: reading {n_r}, oral {n_o}; word class on the card: {n_p}")
    return data, notes


def all_items(data):
    return data["words"] + data["phrases"] + data["oral"] + data["reading"] + data.get("own", [])


def split_alt(data):
    """PD3-24: (data without alt on any item, {item id: alt}); data itself is left as it is."""
    out, alt = dict(data), {}
    for key in ("words", "phrases", "oral", "reading", "own"):
        if key in data:
            out[key] = [({k: v for k, v in w.items() if k != "alt"} if "alt" in w else w) for w in data[key]]
            alt.update({w["id"]: w["alt"] for w in data[key] if "alt" in w})
    return out, alt


DETAIL = ("ex", "build", "senses", "tips", "ask")     # what only a card needs: these go to the topic's file
READING_PACK = 150


def pack_keys(data):
    """{item id: pack key}: one file per oral topic (its oral and own words together), one per Fraser unit, the own words
    without a topic in "egne", and the reading words in groups of READING_PACK in the order the page meets them."""
    keys = {}
    for w in data["words"] + data["phrases"]:
        keys[w["id"]] = f"fraser_{w.get('unit') or 1}"
    for w in data["oral"]:
        keys[w["id"]] = f"t_{w['topic']}"
    for w in data.get("own", []):
        keys[w["id"]] = f"t_{w['topics'][0]}" if w.get("topics") else "egne"
    for i, w in enumerate(sorted(data["reading"], key=lambda w: str(w.get("pri", "")))):
        keys[w["id"]] = f"laes_{i // READING_PACK + 1}"
    return keys


def split_packs(data):
    """(index, {key: {"items": {id: detail}, "audio": {text: file}, "slow": {text: file}}}). The index keeps what the page needs
    to plan a round and to list the words; each item gets p (its pack) and h (1 senses, 2 build, 4 fill: what the ladder asks
    before the pack is there). data itself is left as it is."""
    keys, out, packs = pack_keys(data), dict(data), {}
    audio, slow = data.get("audio", {}), data.get("slow", {})
    for key in ("words", "phrases", "oral", "reading", "own"):
        if key not in data:
            continue
        out[key] = []
        for w in data[key]:
            p = keys[w["id"]]
            pk = packs.setdefault(p, {"items": {}, "audio": {}, "slow": {}})
            pk["items"][w["id"]] = {k: w[k] for k in DETAIL if k in w}
            for t, _ in spoken_texts([w]):
                if t in audio:
                    pk["audio"][t] = audio[t]
                if t in slow:
                    pk["slow"][t] = slow[t]
            h = (1 if w.get("senses") else 0) | (2 if w.get("build") else 0) | (4 if isinstance(w["ex"].get("hl"), list) else 0)
            out[key].append({**{k: v for k, v in w.items() if k not in DETAIL and not (k == "accept" and not v)}, "p": p, "h": h})
    out["audio"], out["slow"] = {}, {}
    return out, packs


def pack_js(key, pack):
    return ("window.ORD_PACKS = window.ORD_PACKS || {};\nwindow.ORD_PACKS[" + json.dumps(key) + "] = "
            + json.dumps(pack, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n")


def js_of(var, obj):
    return f"window.{var} = " + json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"


MAIN_MAX, MORE_MAX, PACK_MAX = 900 * 1024, 1536 * 1024, 300 * 1024


def more_audio(manifest_path, more):
    """({text: file}, {text: file}, n texts) for the Danish text of every more-file example, from the manifest (items and slow)."""
    items, slow_m = {}, {}
    try:
        m = json.load(open(manifest_path, encoding="utf-8"))
        items = m.get("items") if isinstance(m.get("items"), dict) else {}
        slow_m = m.get("slow") if isinstance(m.get("slow"), dict) else {}
    except (OSError, ValueError, AttributeError):
        pass
    def file_of(d, t):
        e = d.get(t)
        f = e.get("file") if isinstance(e, dict) else None
        return f if isinstance(f, str) and f else None
    audio, slow, texts = {}, {}, []
    for e in more.values():
        for x in e["ex"]:
            if x["da"] not in texts:
                texts.append(x["da"])
    for t in texts:
        f = file_of(items, t)
        if f:
            audio[t] = f
            g = file_of(slow_m, t)
            if g:
                slow[t] = g
    return audio, slow, len(texts)


BANK_MAX = 30 * 1024


def bank_sentences(bank):
    """The whole Danish sentences of a bank, as the page speaks them: home, then each task that has one (a gap is filled in)."""
    out = [bank["home"]["da"]]
    for t in bank["tasks"]:
        if "da" in t:
            out.append(t["da"].replace("___", t["a"]) if "___" in t["da"] else t["da"])
    return out


def load_bank(folder, items):
    """{item id: bank} from folder/*.json; {} when the folder is missing or ''. Stops on a file that cannot be read."""
    if not folder or not os.path.isdir(folder):
        return {}
    own = {w["id"] for w in items if w["src"] == "f" and w.get("own")}
    oral = {w["id"] for w in items if w["src"] == "o"}
    banks = {}
    base = glob.escape(folder)   # own words at the top, exam topic words (PD3-89) in oral/
    for path in sorted(glob.glob(os.path.join(base, "*.json"))) + sorted(glob.glob(os.path.join(base, "oral", "*.json"))):
        stem = os.path.basename(path)[:-5]
        pre, known = ("o:", oral) if os.path.basename(os.path.dirname(path)) == "oral" else ("e:", own)
        try:
            with open(path, encoding="utf-8") as f:
                bank = json.load(f)
            v, iid = bank.get("v"), bank.get("id")
            bank_sentences(bank)
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
            raise SystemExit(f"bank file not readable ({type(e).__name__}: {e}): {path}")
        if v != 1:
            raise SystemExit(f"bank file {path}: needs v 1, not {v!r}")
        if iid != pre + stem or iid not in known or not re.fullmatch(r"[a-z0-9_-]+", stem):
            raise SystemExit(f"bank file {path}: unknown id {iid!r} (it must be {pre}<file name> of a word of the page)")
        banks[iid] = bank
    return banks


def bank_files(banks, manifest_path):
    """({file name: text}, {item id: "ord/<file name>"}): one lazy file per banked word, with the voice files of its sentences."""
    files, names = {}, {}
    for iid, bank in banks.items():
        audio = {}
        try:
            with open(manifest_path, encoding="utf-8") as f:
                items = json.load(f).get("items") or {}
            for t in bank_sentences(bank):
                e = items.get(t)
                if isinstance(e, dict) and isinstance(e.get("file"), str) and e["file"]:
                    audio[t] = e["file"]
        except (OSError, ValueError, AttributeError):
            pass
        body = {**bank, "audio": audio, "slow": load_slow(manifest_path, audio)}
        js = ("window.ORD_BANKS = window.ORD_BANKS || {};\nwindow.ORD_BANKS[" + json.dumps(iid) + "] = "
              + json.dumps(body, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n")
        size = len(js.encode("utf-8"))
        if size >= BANK_MAX:
            raise SystemExit(f"bank file of {iid} too large ({size // 1024} KB, max {BANK_MAX // 1024})")
        fname = f"bank.{'o-' if iid.startswith('o:') else ''}{iid[2:]}.{hashlib.sha1(js.encode('utf-8')).hexdigest()[:10]}.js"
        files[fname] = js
        names[iid] = "ord/" + fname
    return files, names


def mark_banked(data, banks):
    """The phrases of a banked word are tasks in its bank: they stay in own (voice files, export) with bk: 1."""
    for w in data.get("own", []):
        if w["src"] == "p" and w.get("word") in banks:
            w["bk"] = 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--phrases", default=os.path.join(EXAMS, "pd3-data", "phrases.json"))
    ap.add_argument("--words", default=os.path.join(ROOT, "data", "words.json"))
    ap.add_argument("--oral", default=os.path.join(EXAMS, "pd3-data", "oral-vocab.json"))
    ap.add_argument("--answers", default=os.path.join(EXAMS, "pd3-data", "oral-answers.json"))
    ap.add_argument("--vocab", default=os.path.join(EXAMS, "pd3-data", "vocab.json"))
    ap.add_argument("--wordinfo", default=os.path.join(EXAMS, "pd3-data", "wordinfo.json"))
    ap.add_argument("--own", default=None, help="egne-ord.json (the owner's own words); default pd3-data/egne-ord.json when it exists, '' for none")
    ap.add_argument("--choices", default=None, help="ord-choices.json (PD3-23 close choices); default src/ord-choices.json, '' for none")
    ap.add_argument("--questions", default=None, help="ord-questions.json (PD3-68 exam questions); default src/ord-questions.json, '' for none")
    ap.add_argument("--pics", default=None, help="ord-pics.json (PD3-32 pictures); default src/ord-pics.json, '' for none")
    ap.add_argument("--sentences", default=os.path.join(ROOT, "src", "ord-sentences"), help="the sentence banks (PD3-87); a missing folder or '' means none")
    ap.add_argument("--manifest", default=os.path.join(ROOT, "audio", "ord", "manifest.json"))
    ap.add_argument("--forklar", default=forklar.FORKLAR_DIR, help="the Forklar mere content files (src/lexicon/forklar)")
    ap.add_argument("--exam-sentences", default=os.path.join(EXAMS, "pd3-data", "exam-sentences.json"))
    ap.add_argument("--translations", default=os.path.join(EXAMS, "pd3-data", "oral-translations.json"),
                    help="the English of the oral model answers")
    ap.add_argument("--ddo-translations", default=os.path.join(EXAMS, "pd3-data", "translations.json"),
                    help="machine English of DDO definitions (only for the no-copy check)")
    a = ap.parse_args()
    for p_, what, flag in ((a.exam_sentences, "exam sentences", "--exam-sentences"), (a.translations, "oral translations", "--translations"),
                           (a.ddo_translations, "DDO translations", "--ddo-translations")):
        if not os.path.isfile(p_):
            raise SystemExit(f"{what} file missing: {p_} (set PD3_EXAMS or pass {flag})")
    if not os.path.isdir(a.forklar):
        raise SystemExit(f"content folder missing: {a.forklar} (pass --forklar)")
    data, notes = build(a.phrases, a.words, a.oral, a.answers, a.vocab, a.wordinfo, a.own, a.choices, forklar_dir=a.forklar, questions_path=a.questions)
    data["audio"], missing, total = load_audio(a.manifest, all_items(data))
    data["slow"] = load_slow(a.manifest, data["audio"])
    cov, miss_src = [], {}
    for src, key in (("f", "words"), ("p", "phrases"), ("o", "oral"), ("r", "reading"), ("e", "own")):
        if key not in data:
            continue
        _, m, t = load_audio(a.manifest, data[key])
        cov.append(f"{src} {t - len(m)}/{t}")
        miss_src[src] = m
    print("audio: " + " · ".join(cov) + f" · slow {len(data['slow'])}")
    for src in "fpoe":
        for t in miss_src.get(src, []):
            print(f"  no file ({src}): {t}")
    for n in notes:
        print("note: " + n)
    ph, ora, rd = data["phrases"], data["oral"], data["reading"]
    print(f"phrases {len(ph)} (build {sum(1 for x in ph if x['build'])}, fill {sum(1 for x in ph if isinstance(x['ex']['hl'], list))}) · "
          f"oral {len(ora)} (build {sum(1 for x in ora if x['build'])}, en {sum(1 for x in ora if x['ex']['en'])}) · "
          f"reading {len(rd)} (forms {sum(1 for x in rd if x['forms'])}, brug {sum(1 for x in rd if x['chunk'])}, senses {sum(1 for x in rd if x['senses'])}, "
          f"fill {sum(1 for x in rd if isinstance(x['ex']['hl'], list))})")

    # Forklar mere (PD3-18): content, checks, the more file
    words_json = _read_json(a.words, "words", "--words", list)
    phrases_json = _read_json(a.phrases, "phrases", "--phrases", dict)
    wordinfo = _read_json(a.wordinfo, "wordinfo", "--wordinfo", dict)
    content = forklar.load_content(a.forklar)
    sources = forklar.load_sources(a.exam_sentences, a.ddo_translations, a.answers, a.translations)
    items = forklar.items_by_id(data)
    phase1 = forklar.phase1_ids(data)
    fnotes = forklar.validate(items, content, sources, words_json, phrases_json, set(phase1), wordinfo)
    for n in fnotes:
        print("note: " + n)
    more, xm = forklar.more_data(data, content, words_json, wordinfo, phrases_json, sources["corpus"], sources)
    problems = forklar.coverage(data, more, phase1) + forklar.gram_problems(more)
    for iid in phase1:
        if iid in content and "ddo" in content[iid] and content[iid]["ddo"] is None:
            print(f"  no DDO article: {iid}")
    if problems:
        raise SystemExit("forklar: " + str(len(problems)) + " coverage problem(s)\n" + "\n".join("  " + x for x in problems[:40]))
    xs = set(xm)
    for it in all_items(data):
        if it["id"] in xs:
            it["xm"] = 1
    m_audio, m_slow, m_total = more_audio(a.manifest, more)
    cnt = {k: sum(1 for it in data[key] if it["id"] in xs) for k, key in (("f", "words"), ("p", "phrases"), ("o", "oral"), ("r", "reading"))}
    tot = {k: len(data[key]) for k, key in (("f", "words"), ("p", "phrases"), ("o", "oral"), ("r", "reading"))}
    print("forklar: " + " · ".join(f"{k} {cnt[k]}/{tot[k]}" for k in "fpor") + f" · examples voiced {len(m_audio)}/{m_total}")
    print(f"forklar: {len(phase1)} items in phase 1; {len(items) - len(phase1)} outside it (PD3-20)")
    print(f"more audio: {len(m_audio)}/{m_total}")

    out_dir = os.path.join(ROOT, "ord")
    more_js = None
    if more:
        mo = {"v": 1, "items": more, "audio": m_audio, "slow": m_slow}
        more_js = "window.ORD_MORE = " + json.dumps(mo, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"
        more_name = f"more.{hashlib.sha1(more_js.encode('utf-8')).hexdigest()[:10]}.js"
        data["more"] = "ord/" + more_name
    pics_path = a.pics if a.pics is not None else os.path.join(ROOT, "src", "ord-pics.json")
    pics = {}
    if pics_path:
        pics, pnote = build_pics(pics_path, all_items(data))
        print("note: " + pnote)
    banks = load_bank(a.sentences, all_items(data)) if data.get("own") else {}
    bank_js, bank_names = bank_files(banks, a.manifest)
    mark_banked(data, banks)
    data, alt = split_alt(data)
    data, packs = split_packs(data)
    pack_files = {}
    data["packs"] = {}
    for key in sorted(packs):
        pjs_ = pack_js(key, packs[key])
        if len(pjs_.encode("utf-8")) >= PACK_MAX:
            raise SystemExit(f"topic file {key} too large ({len(pjs_.encode('utf-8')) // 1024} KB, max {PACK_MAX // 1024})")
        fname = f"pack.{key}.{hashlib.sha1(pjs_.encode('utf-8')).hexdigest()[:10]}.js"
        pack_files[fname] = pjs_
        data["packs"][key] = "ord/" + fname
    if bank_names:
        data["banks"] = bank_names
    js, ajs = js_of("ORD", data), js_of("ORD_ALT", alt)
    name = f"data.{hashlib.sha1(js.encode('utf-8')).hexdigest()[:10]}.js"
    aname = f"choices.{hashlib.sha1(ajs.encode('utf-8')).hexdigest()[:10]}.js"
    sz, mz = len(js.encode("utf-8")), len(more_js.encode("utf-8")) if more_js else 0
    print(f"sizes: ord/{name} {sz / 1024:.0f} KB (max {MAIN_MAX // 1024}) · more {mz / 1024:.0f} KB (max {MORE_MAX // 1024})")
    if sz >= MAIN_MAX or mz >= MORE_MAX:
        raise SystemExit("data file too large")
    out_dir = os.path.join(ROOT, "ord")
    os.makedirs(out_dir, exist_ok=True)
    for old in glob.glob(os.path.join(out_dir, "data.*.js")) + glob.glob(os.path.join(out_dir, "choices.*.js")) + glob.glob(os.path.join(out_dir, "pics.*.js")) + glob.glob(os.path.join(out_dir, "more.*.js")) + glob.glob(os.path.join(out_dir, "pack.*.js")) + glob.glob(os.path.join(out_dir, "bank.*.js")):    # only now, after every check has passed
        os.remove(old)
    with open(os.path.join(out_dir, name), "w", encoding="utf-8") as f:
        f.write(js)
    with open(os.path.join(out_dir, aname), "w", encoding="utf-8") as f:
        f.write(ajs)
    for fname, text in {**pack_files, **bank_js}.items():
        with open(os.path.join(out_dir, fname), "w", encoding="utf-8") as f:
            f.write(text)
    biggest = max(len(t.encode("utf-8")) for t in pack_files.values())
    print(f"ord/pack.*.js: {len(pack_files)} topic files, largest {biggest / 1024:.0f} KB (max {PACK_MAX // 1024}; loaded when a round needs them)")
    if bank_js:
        print(f"ord/bank.*.js: {len(bank_js)} words, largest {max(len(t.encode('utf-8')) for t in bank_js.values()) / 1024:.0f} KB (max {BANK_MAX // 1024}; loaded when a round needs them)")
    if more_js:
        with open(os.path.join(out_dir, more_name), "w", encoding="utf-8") as f:
            f.write(more_js)
        print(f"ord/{more_name}: {len(more)} entries, {mz / 1024:.0f} KB (loaded on the first Forklar mere)")
    if pics:
        pjs = js_of("ORD_PICS", pics)
        pname = f"pics.{hashlib.sha1(pjs.encode('utf-8')).hexdigest()[:10]}.js"
        with open(os.path.join(out_dir, pname), "w", encoding="utf-8") as f:
            f.write(pjs)
        print(f"ord/{pname}: {len(pics)} pictures, {len(pjs.encode('utf-8')) / 1024:.0f} KB (loaded after the page has opened)")
    print(f"ord/{aname}: close choices of {len(alt)} items, {len(ajs.encode('utf-8')) / 1024:.0f} KB (loaded after the page has opened)")
    print(f"ord/{name}: {len(data['words'])} words, {len(ph)} phrases, {len(ora)} oral, {len(rd)} reading, {len(data['topics'])} topics, "
          f"{len(js.encode('utf-8')) / 1024:.0f} KB" + (f", {len(data['own'])} own items" if data.get("own") else ""))


if __name__ == "__main__":
    main()
