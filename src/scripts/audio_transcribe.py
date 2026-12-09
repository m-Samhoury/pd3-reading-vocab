#!/usr/bin/env python3
"""Transcribe PD3_cheat_sheet.mp3 chapter by chapter (word timestamps).

Run with the venv:  work/oral-audio/.venv/bin/python src/scripts/audio_transcribe.py [chapter numbers...]

- decodes with afconvert (no ffmpeg): 16 kHz mono for the recognizer, 44.1 kHz mono for cutting
- cuts at the ID3 CHAP times, so a recognition error stays inside one topic
- caches work/oral-audio/transcripts/<n>.json  (word times are absolute, seconds in the full MP3)
- a cached chapter is skipped
"""
import json, subprocess, sys, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work" / "oral-audio"
MP3 = Path("/Users/moustafasamhoury/StudioProjects/PD3 samples collection (2004-2024)/PD3_cheat_sheet.mp3")
MODEL = "mlx-community/whisper-large-v3-turbo"
OUT = WORK / "transcripts"


def chapters():
    from mutagen.id3 import ID3
    out = []
    for i, c in enumerate(sorted(ID3(str(MP3)).getall("CHAP"), key=lambda c: c.start_time), 1):
        title = str(c.sub_frames["TIT2"].text[0]).split(" / ", 1)[-1]
        out.append({"n": i, "title": title, "start": c.start_time / 1000, "end": c.end_time / 1000})
    return out


def decode(rate, name):
    p = WORK / name
    if not p.exists():
        subprocess.run(["afconvert", "-f", "WAVE", "-d", f"LEI16@{rate}", "-c", "1", str(MP3), str(p)], check=True)
    return p


def fill_gaps(words, audio, sr, mlx_whisper, min_gap=5.0):
    """Whisper sometimes skips a stretch of speech (a gap with no words). Re-run just that stretch and insert the words."""
    out = []
    for i, w in enumerate(words):
        out.append(w)
        if i + 1 < len(words) and words[i + 1]["s"] - w["e"] > min_gap:
            a, b = w["e"] - 0.3, words[i + 1]["s"] + 0.3
            r = mlx_whisper.transcribe(audio[int(a * sr):int(b * sr)], path_or_hf_repo=MODEL, language="da",
                                       word_timestamps=True, condition_on_previous_text=False,
                                       no_speech_threshold=0.9, compression_ratio_threshold=3.0)
            new = [{"w": x["word"].strip(), "s": round(x["start"] + a, 3), "e": round(x["end"] + a, 3)}
                   for sg in r["segments"] for x in sg.get("words", [])]
            if new:
                print(f"  filled gap {w['e']:.1f}-{words[i + 1]['s']:.1f} with {len(new)} words", flush=True)
            out.extend(new)
    return out


def main():
    import numpy as np
    import mlx_whisper
    OUT.mkdir(parents=True, exist_ok=True)
    wav = decode(16000, "full16k.wav")
    decode(44100, "full44k.wav")
    with wave.open(str(wav)) as w:
        sr = w.getframerate()
        audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    only = {int(a) for a in sys.argv[1:]}  # chapter numbers; a cached chapter is skipped (delete its json to redo)
    for ch in chapters():
        if only and ch["n"] not in only:
            continue
        f = OUT / f"{ch['n']}.json"
        if f.exists():
            continue
        seg = audio[int(ch["start"] * sr):int(ch["end"] * sr)]
        r = mlx_whisper.transcribe(seg, path_or_hf_repo=MODEL, language="da", word_timestamps=True,
                                   condition_on_previous_text=False)
        words = [{"w": w["word"].strip(), "s": round(w["start"] + ch["start"], 3), "e": round(w["end"] + ch["start"], 3)}
                 for s in r["segments"] for w in s.get("words", [])]
        words = fill_gaps(words, audio, sr, mlx_whisper)
        r["text"] = " ".join(w["w"] for w in words)
        f.write_text(json.dumps({**ch, "text": r["text"], "words": words}, ensure_ascii=False, indent=0))
        print("chapter", ch["n"], ch["title"], len(words), "words", flush=True)


if __name__ == "__main__":
    main()
