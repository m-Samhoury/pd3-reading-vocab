#!/usr/bin/env python3
"""Align the chapter transcripts to the question texts and write pd3-data/oral-audio.json.

How the recording is built (found in step 0): every chapter is
   "Dag N. <title>." then, six times:  "Spørgsmål. <question text>"  "Svar. <spoken answer>"
in the order 1A, follow-up(1A), 1B, follow-up(1B), 2, follow-up(2). The spoken answer is the recording's own
text, NOT our model answer, so answers are found by the "Svar" marker, questions are verified by text.

Output per question id (times in seconds in the MP3):
  q [s,e]  fu [[s,e],..]  a [s,e]  fua [[s,e],..]  (fua = the recording's answer to each follow-up; extra, not in the page contract)
  conf {q, fu[], a, fua[]}   checked
overrides: work/oral-audio/overrides.json  {qid: {q, fu:[..|null], a, fua:[..|null], checked}}  applied last.

Run: work/oral-audio/.venv/bin/python src/scripts/audio_align.py
"""
import array, difflib, json, re, sys, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work" / "oral-audio"
DATA = Path("/Users/moustafasamhoury/StudioProjects/PD3 samples collection (2004-2024)/pd3-data")
sys.path.insert(0, str(Path(__file__).parent))

# chapter -> topic (plan section 1). None = not on the site.
TABLE = {1: "2022v-C", 2: "2018v-C", 3: "2019v-B", 4: "2020v-B", 5: "2019s-C", 6: "2023v-A", 7: "2024s-A",
         8: "2021s-A", 9: "2018s-C", 10: "2023v-C", 11: "2022s-A", 12: "2022v-B", 13: "2019s-A", 14: "2023v-B",
         15: "2018v-B", 16: "2021s-C", 17: None, 18: "2020s-C", 19: "2020s-B", 20: "2021v-B", 21: "2024s-B",
         22: "2019v-A", 23: "2020s-A", 24: "2021v-A", 25: None, 26: "2018s-A", 27: "2023s-C", 28: "2019v-C",
         29: "2020v-A", 30: "2020v-C", 31: "2023s-A", 32: "2021v-C", 33: "2021s-B", 34: "2024s-C"}
SWAPS = [(4, 26), (15, 32)]  # duplicate titles: verified by text
PAD_BEFORE, PAD_AFTER = 0.15, 0.25
LOW = 0.8


def norm(s):
    s = s.lower()
    s = re.sub(r"\bf\.?\s?eks\.?", "for eksempel", s)
    s = re.sub(r"\bfx\b", "for eksempel", s)
    s = re.sub(r"\bidéer\b", "ideer", s)
    s = re.sub(r"[^\wæøå]+", " ", s)
    return s.split()


def sim(a, b):
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


class Energy:
    """10 ms RMS frames of the 16 kHz WAV, to keep cut points in pauses."""
    def __init__(self, path):
        with wave.open(str(path)) as w:
            self.sr = w.getframerate()
            raw = array.array("h", w.readframes(w.getnframes()))
        hop = self.sr // 100
        self.rms = []
        for i in range(0, len(raw) - hop, hop):
            blk = raw[i:i + hop]
            self.rms.append((sum(x * x for x in blk) / hop) ** 0.5)
        srt = sorted(self.rms)
        self.thr = max(srt[len(srt) // 10] * 3, 60.0)

    def quiet(self, t):
        i = int(t * 100)
        return 0 <= i < len(self.rms) and self.rms[i] < self.thr

    def snap_end(self, t, lo, hi):
        """end of a clip: want t, move back toward lo until quiet; never beyond hi."""
        t = min(t, hi)
        while t > lo and not self.quiet(t):
            t -= 0.01
        return round(max(t, lo), 2)

    def snap_start(self, t, lo, hi):
        t = max(t, lo)
        while t < hi and not self.quiet(t):
            t += 0.01
        return round(min(t, hi), 2)


def load_texts():
    qs = json.load(open(DATA / "oral-questions.json"))
    by_topic = {}
    for q in qs:
        by_topic.setdefault(q["id"].rsplit("-", 1)[0], []).append(q)
    order = {"1A": 0, "1B": 1, "2": 2}
    for t in by_topic:
        by_topic[t].sort(key=lambda q: order.get(q["id"].rsplit("-", 1)[1], 9))
    return by_topic


def expected_seq(qlist):
    seq = []
    for q in qlist:
        seq.append(("q", q["id"], 0, q["question"]))
        for i, f in enumerate(q["followups"]):
            seq.append(("fu", q["id"], i, f))
    return seq


def stems(tokens):
    return {t[:5] for t in tokens if len(t) >= 4}


def sim2(a, b):
    """similarity of two token lists: the better of word-order ratio and content-word overlap (Dice on 5-letter stems)"""
    if not a or not b:
        return 0.0
    sa, sb = stems(a), stems(b)
    dice = 2 * len(sa & sb) / (len(sa) + len(sb)) if sa and sb else 0.0
    return max(sim(a, b), dice)


def find_markers(words):
    """real markers: a capitalised "Spørgsmål"/"Svar" that starts a sentence (not "spørgsmål" inside an answer)"""
    qm, sv = [], []
    for i, w in enumerate(words):
        raw = w["w"].strip()
        if not raw[:1].isupper():
            continue
        t = "".join(norm(raw))
        if difflib.SequenceMatcher(None, t, "spørgsmål").ratio() >= 0.8:
            qm.append(i)
        elif t == "svar":
            sv.append(i)
    return qm, sv


def blind_blocks(ch, en):
    """Every Spørgsmål/Svar pair in the chapter, in order, with padded and pause-snapped times.
    If a "Svar" word is missing (the recognizer dropped it), the question is taken to end at its first "?" (flagged)."""
    W = ch["words"]
    qm, sv = find_markers(W)
    tw = [norm(w["w"]) for w in W]
    out = []
    for k, qi in enumerate(qm):
        nq = qm[k + 1] if k + 1 < len(qm) else None
        ai = next((i for i in sv if i > qi and (nq is None or i < nq)), None)
        nomark = ai is None
        if nomark:
            lim = nq if nq is not None else len(W)
            ql = next((i for i in range(qi + 1, lim) if W[i]["w"].strip().endswith("?")), None)
            if ql is None:
                continue
            qlast, afirst, q_hi = ql, ql + 1, None
        else:
            qlast, afirst = ai - 1, ai + 1
        if qlast - qi < 2:
            continue
        al = (nq - 1) if nq is not None else len(W) - 1
        if al < afirst:
            continue
        q_s = en.snap_start(W[qi + 1]["s"] - PAD_BEFORE, W[qi]["e"], W[qi + 1]["s"])
        q_hi = (W[afirst]["s"] - 0.03) if nomark else (W[ai]["s"] - 0.02)
        q_e = en.snap_end(W[qlast]["e"] + PAD_AFTER, W[qlast]["e"] - 0.05, max(q_hi, W[qlast]["e"] - 0.05))
        a_lo = W[afirst - 1]["e"]
        a_s = en.snap_start(W[afirst]["s"] - PAD_BEFORE, min(a_lo, q_e), W[afirst]["s"])
        nxt = W[nq]["s"] - 0.02 if nq is not None else ch["end"]
        a_e = en.snap_end(W[al]["e"] + PAD_AFTER, W[al]["e"] - 0.05, nxt)
        out.append({"q": [q_s, q_e], "a": [a_s, a_e], "toks": [t for i in range(qi + 1, qlast + 1) for t in tw[i]],
                    "nomark": nomark,
                    "qtext": " ".join(w["w"] for w in W[qi + 1:qlast + 1]), "atext": " ".join(w["w"] for w in W[afirst:al + 1])})
    return out


def ca_of(b):
    return 0.6 if b["nomark"] else (0.95 if 4 <= b["a"][1] - b["a"][0] <= 60 else 0.5)


def anchored_blocks(ch, seq, en):
    """Fallback when the recognizer dropped some Spørgsmål/Svar words: for each expected question in order, find the next
    "Svar" whose preceding sentences best match its text; the question starts at the best sentence start before it."""
    W = ch["words"]
    qm, sv = find_markers(W)
    qmset = set(qm)
    tw = [norm(w["w"]) for w in W]
    starts = [i for i in range(len(W)) if i == 0 or W[i - 1]["w"].strip()[-1:] in ".?!:" or i - 1 in qmset]
    # anchors: a real "Svar" (qlast = word before it) or, when the recognizer dropped it, the end of a "?" sentence
    svset = set(sv)
    anchors = [(a - 1, a + 1, a) for a in sv]
    for i, w in enumerate(W[:-1]):
        if w["w"].strip().endswith("?") and not any((i + k) in svset for k in range(1, 5)):
            anchors.append((i, i + 1, None))
    anchors.sort()
    res, p = [], -1
    for kind, qid, idx, text in seq:
        exp = norm(text)
        best = None
        for qlast, afirst, mark in anchors:
            if qlast <= p + 2:
                continue
            lo = max(p + 1, qlast - int(len(exp) * 1.8) - 4)
            for st in starts:
                if st < lo or st > qlast - 2:
                    continue
                s0 = st + 1 if st in qmset else st
                sc = sim2(exp, [t for i in range(s0, qlast + 1) for t in tw[i]])
                if best is None or sc > best[0]:
                    best = (sc, qlast, afirst, mark, s0)
            if best and best[0] >= 0.6:
                break
        if best is None or best[0] < 0.3:
            res.append(None)
            continue
        res.append({"sc": best[0], "ql": best[1], "af": best[2], "mark": best[3], "st": best[4]})
        p = best[2] + 3
    out = []
    for k, r in enumerate(res):
        if r is None:
            out.append(None)
            continue
        nxt = next((x for x in res[k + 1:] if x), None)
        if nxt:
            bnd = nxt["st"] - 1 if (nxt["st"] - 1) in qmset else nxt["st"]   # first word of the next question's lead-in
            al = bnd - 1
            nxt_t = W[bnd]["s"] - 0.02
        else:
            al, nxt_t = len(W) - 1, ch["end"]
        st, ql, af, mark = r["st"], r["ql"], r["af"], r["mark"]
        if al < af:
            out.append(None)
            continue
        q_s = en.snap_start(W[st]["s"] - PAD_BEFORE, W[st - 1]["e"] if st else 0, W[st]["s"])
        q_hi = (W[mark]["s"] - 0.02) if mark is not None else (W[af]["s"] - 0.03)
        q_e = en.snap_end(W[ql]["e"] + PAD_AFTER, W[ql]["e"] - 0.05, max(q_hi, W[ql]["e"] - 0.05))
        a_s = en.snap_start(W[af]["s"] - PAD_BEFORE, min(W[af - 1]["e"], q_e), W[af]["s"])
        a_e = en.snap_end(W[al]["e"] + PAD_AFTER, W[al]["e"] - 0.05, nxt_t)
        b = {"q": [q_s, q_e], "a": [a_s, a_e], "nomark": False, "cq": round(r["sc"], 3),
             "qtext": " ".join(w["w"] for w in W[st:ql + 1]), "atext": " ".join(w["w"] for w in W[af:al + 1])}
        b["ca"] = (0.8 if mark is not None else 0.6) if 4 <= a_e - a_s <= 60 else 0.5   # found without its markers: a little less sure
        out.append(b)
    return out


def parse_chapter(ch, seq, en):
    """Match the chapter's blocks to the expected sequence (monotone, skips allowed on both sides).
    -> (list parallel to seq of block-or-None, number of blocks in the recording)"""
    B = blind_blocks(ch, en)
    n, m = len(B), len(seq)
    if n != m:
        return anchored_blocks(ch, seq, en), n
    exp = [norm(x[3]) for x in seq]
    S = [[sim2(exp[j], B[i]["toks"]) for j in range(m)] for i in range(n)]
    if n == m:  # same count: trust the order (the recording may word a question differently); text only scores it
        return [dict(B[k], cq=round(S[k][k], 3), ca=ca_of(B[k]))
                for k in range(m)], n
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            v = max(best[i + 1][j], best[i][j + 1])
            if S[i][j] >= 0.25:
                v = max(v, S[i][j] + best[i + 1][j + 1])
            best[i][j] = v
    res, i, j = [None] * m, 0, 0
    while i < n and j < m:
        if S[i][j] >= 0.25 and abs(best[i][j] - (S[i][j] + best[i + 1][j + 1])) < 1e-9:
            res[j] = dict(B[i], cq=round(S[i][j], 3), ca=ca_of(B[i]))
            i += 1; j += 1
        elif best[i][j] == best[i + 1][j]:
            i += 1
        else:
            j += 1
    return res, n


def score_topic(ch, qlist):
    """How well chapter text starts with this topic's first question (for the duplicate-title check)."""
    first = norm(qlist[0]["question"])
    words = [t for w in ch["words"][:80] for t in norm(w["w"])]
    best = 0.0
    for s in range(0, 14):
        best = max(best, sim(first, words[s:s + len(first)]))
    return best


def main():
    topics = load_texts()
    chs = {n: json.load(open(WORK / "transcripts" / f"{n}.json")) for n in TABLE if (WORK / "transcripts" / f"{n}.json").exists()}
    table = {n: t for n, t in TABLE.items() if n in chs}
    report = {"swapped": [], "mismatch": []}
    # duplicate-title check
    for a, b in SWAPS:
        if a not in table or b not in table:
            continue
        ta, tb = table[a], table[b]
        keep = score_topic(chs[a], topics[ta]) + score_topic(chs[b], topics[tb])
        swap = score_topic(chs[a], topics[tb]) + score_topic(chs[b], topics[ta])
        report["dup_" + f"{a}_{b}"] = {"as_table": round(keep, 3), "swapped": round(swap, 3)}
        if swap > keep + 0.05:
            table[a], table[b] = tb, ta
            report["swapped"].append([a, b])
    # sanity: does each chapter's start match its topic better than any other topic?
    for n, t in table.items():
        if t is None:
            continue
        sc = {k: score_topic(chs[n], v) for k, v in topics.items() if k[:5] in {x[:5] for x in table.values() if x}}
        bestk = max(sc, key=sc.get)
        if bestk != t:
            report["mismatch"].append([n, t, bestk, round(sc[t], 2), round(sc[bestk], 2)])

    en = Energy(WORK / "full16k.wav")
    out = {"source": {"file": "PD3_cheat_sheet.mp3", "voice": "Speechify Preben", "tempo": 0.95},
           "chapters": [], "clips": {}}
    texts = {}
    for n in sorted(table):
        ch, t = chs[n], table[n]
        out["chapters"].append({"n": n, "title": ch["title"], "topic": t, "start": ch["start"], "end": ch["end"]})
        if t is None:
            continue
        seq = expected_seq(topics[t])
        blocks, nblocks = parse_chapter(ch, seq, en)
        out['chapters'][-1]['blocks'] = nblocks; out['chapters'][-1]['expected'] = len(seq)
        for (kind, qid, idx, text), b in zip(seq, blocks):
            c = out["clips"].setdefault(qid, {"fu": [], "fua": [], "conf": {"fu": [], "fua": []}})
            texts.setdefault(qid, {"fu": [], "fua": []})
            if b is None:
                if kind == "q":
                    c["conf"]["q"] = 0
                if kind == "fu":
                    c["fu"].append(None); c["fua"].append(None); c["conf"]["fu"].append(0); c["conf"]["fua"].append(0)
                continue
            if kind == "q":
                c["q"], c["a"] = b["q"], b["a"]
                c["conf"]["q"], c["conf"]["a"] = b["cq"], b["ca"]
                texts[qid].update(qtext=b["qtext"], atext=b["atext"])
            else:
                c["fu"].append(b["q"]); c["fua"].append(b["a"])
                c["conf"]["fu"].append(b["cq"]); c["conf"]["fua"].append(b["ca"])
                texts[qid]["fu"].append(b["qtext"]); texts[qid]["fua"].append(b["atext"])
    # overrides last
    ov_path = WORK / "overrides.json"
    ov = json.load(open(ov_path)) if ov_path.exists() else {}
    for qid, o in ov.items():
        c = out["clips"].get(qid)
        if not c:
            continue
        for k in ("q", "a"):
            if o.get(k):
                c[k] = o[k]
        for k in ("fu", "fua"):
            for i, v in enumerate(o.get(k) or []):
                if v and i < len(c[k]):
                    c[k][i] = v
        if o.get("checked"):
            c["checked"] = True
    for c in out["clips"].values():
        c.setdefault("checked", False)

    # flags
    flags = []
    for qid, c in out["clips"].items():
        parts = [("q", c.get("q"), c["conf"].get("q"))] + [(f"fu{i}", s, c["conf"]["fu"][i]) for i, s in enumerate(c["fu"])] \
            + [("a", c.get("a"), c["conf"].get("a"))] + [(f"fua{i}", s, c["conf"]["fua"][i]) for i, s in enumerate(c["fua"])]
        for name, se, cf in parts:
            if not se:
                flags.append([qid, name, "missing"]); continue
            d = se[1] - se[0]
            why = []
            if cf is not None and cf < LOW: why.append(f"score {cf}")
            if d < 1.5: why.append(f"short {d:.1f}s")
            if d > 60: why.append(f"long {d:.0f}s")
            if why:
                flags.append([qid, name, ", ".join(why)])
    json.dump(out, open(DATA / "oral-audio.json", "w"), ensure_ascii=False, indent=1)
    json.dump({"texts": texts, "flags": flags, "report": report}, open(WORK / "align-report.json", "w"), ensure_ascii=False, indent=1)
    nq = sum(1 for c in out["clips"].values() if c.get("q"))
    na = sum(1 for c in out["clips"].values() if c.get("a"))
    print(f"topics {len({q.rsplit('-',1)[0] for q in out['clips']})}  questions {len(out['clips'])}  with q {nq}  with a {na}")
    print("report", json.dumps(report, ensure_ascii=False))
    print("flags", len(flags))
    for f in flags:
        print("  ", f)


if __name__ == "__main__":
    main()
