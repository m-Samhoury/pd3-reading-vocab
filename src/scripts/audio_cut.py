#!/usr/bin/env python3
"""Cut the clips listed in pd3-data/oral-audio.json out of the full-quality decode of PD3_cheat_sheet.mp3.

  python3 src/scripts/audio_cut.py [--with-fua]

- source: work/oral-audio/full44k.wav (44.1 kHz mono, made by audio_transcribe.py), cut with Python's wave
- 20 ms fade in and out, AAC 48 kbps mono through afconvert (no ffmpeg)
- writes oral/audio/<qid>-q.<hash>.m4a, -fu1, -fu2, ..., -a   (hash = first 10 hex of the file's sha1)
- a changed clip gets a new hash and the old file is removed; an unchanged clip is left alone
- the MP3 itself is never copied. --with-fua also cuts the recording's answers to the follow-ups (-fua1, ...);
  the page contract does not use them yet.
"""
import argparse, array, hashlib, json, os, subprocess, sys, tempfile, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WAV = ROOT / "work" / "oral-audio" / "full44k.wav"
OUT = ROOT / "oral" / "audio"
JSON = Path("/Users/moustafasamhoury/StudioProjects/PD3 samples collection (2004-2024)/pd3-data/oral-audio.json")
FADE = 0.020


def parts(c, with_fua):
    if c.get("q"):
        yield "q", c["q"]
    for i, se in enumerate(c.get("fu") or []):
        if se:
            yield f"fu{i + 1}", se
    if c.get("a"):
        yield "a", c["a"]
    if with_fua:
        for i, se in enumerate(c.get("fua") or []):
            if se:
                yield f"fua{i + 1}", se


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--json", default=str(JSON))
    ap.add_argument("--with-fua", action="store_true")
    a = ap.parse_args()
    clips = json.load(open(a.json))["clips"]
    OUT.mkdir(parents=True, exist_ok=True)
    w = wave.open(str(WAV))
    sr, n = w.getframerate(), w.getnframes()
    assert w.getnchannels() == 1 and w.getsampwidth() == 2, "expected 16-bit mono"
    pcm = array.array("h")
    pcm.frombytes(w.readframes(n))
    keep, made, same, total = set(), 0, 0, 0
    with tempfile.TemporaryDirectory() as tmp:
        for qid, c in clips.items():
            for part, (s, e) in parts(c, a.with_fua):
                seg = array.array("h", pcm[int(s * sr):int(e * sr)])
                f = min(int(FADE * sr), len(seg) // 2)
                for i in range(f):
                    g = i / f
                    seg[i] = int(seg[i] * g)
                    seg[len(seg) - 1 - i] = int(seg[len(seg) - 1 - i] * g)
                wav_p, m4a_p = os.path.join(tmp, "c.wav"), os.path.join(tmp, "c.m4a")
                with wave.open(wav_p, "wb") as o:
                    o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr)
                    o.writeframes(seg.tobytes())
                subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "48000", "-c", "1", wav_p, m4a_p], check=True)
                data = open(m4a_p, "rb").read()
                name = f"{qid}-{part}.{hashlib.sha1(data).hexdigest()[:10]}.m4a"
                keep.add(name)
                total += len(data)
                if (OUT / name).exists():
                    same += 1
                    continue
                for old in OUT.glob(f"{qid}-{part}.*.m4a"):
                    old.unlink()
                (OUT / name).write_bytes(data)
                made += 1
    for old in OUT.glob("*.m4a"):
        if old.name not in keep:
            old.unlink()
    print(f"clips: {len(keep)} ({made} new, {same} unchanged) · {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
