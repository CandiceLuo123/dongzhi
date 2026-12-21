#!/usr/bin/env python3
"""
《夜归》 — an original, procedurally synthesized winter-night ambient piece
for the page "冬至 · 今夜最长".

Nothing here is sampled: felt piano, warm pad, sub, celesta bells, air and
hall reverb are all generated with numpy/scipy, then mastered and encoded
to MP3 (160 kbps) with lameenc. Run from the project root:

    python scripts/make_music.py

Output: public/audio/yegui.mp3 (plus .cache/yegui.wav for inspection).
"""

from __future__ import annotations

import math
import time
from pathlib import Path

import lameenc
import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "audio"
CACHE = ROOT / ".cache"

SR = 44100
BPM = 63.0
BEAT = 60.0 / BPM
BAR = 4.0 * BEAT
BARS = 36
DURATION = BARS * BAR
N = int(round(DURATION * SR))

# ---------------------------------------------------------------------------
# Notes, chords, arrangement
# ---------------------------------------------------------------------------
_PC = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}


def n(name: str) -> int:
    if len(name) >= 3 and name[1] == "#":
        return 12 * (int(name[2:]) + 1) + _PC[name[:2]]
    return 12 * (int(name[1:]) + 1) + _PC[name[0]]


def hz(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69.0) / 12.0)


def ns(names: list[str]) -> list[int]:
    return [n(x) for x in names]


CHORDS: dict[str, dict] = {
    "Dadd9": dict(bass="D2", arp=ns(["D3", "A3", "D4", "F#4", "A4", "E5"]), pad=ns(["D4", "E4", "F#4", "A4"])),
    "D": dict(bass="D2", arp=ns(["D3", "A3", "D4", "F#4", "A4", "D5"]), pad=ns(["D4", "F#4", "A4"])),
    "A/C#": dict(bass="C#2", arp=ns(["C#3", "A3", "C#4", "E4", "A4", "C#5"]), pad=ns(["C#4", "E4", "A4"])),
    "Bm7": dict(bass="B1", arp=ns(["B2", "F#3", "B3", "D4", "F#4", "A4"]), pad=ns(["B3", "D4", "F#4", "A4"])),
    "Bm": dict(bass="B1", arp=ns(["B2", "F#3", "B3", "D4", "F#4", "B4"]), pad=ns(["B3", "D4", "F#4"])),
    "F#m7": dict(bass="F#2", arp=ns(["F#2", "C#3", "F#3", "A3", "C#4", "E4"]), pad=ns(["F#3", "A3", "C#4", "E4"])),
    "F#m/A": dict(bass="A2", arp=ns(["A2", "F#3", "A3", "C#4", "F#4", "A4"]), pad=ns(["A3", "C#4", "F#4", "A4"])),
    "G": dict(bass="G2", arp=ns(["G2", "D3", "G3", "B3", "D4", "A4"]), pad=ns(["G3", "B3", "D4", "A4"])),
    "G/D": dict(bass="D2", arp=ns(["D3", "G3", "B3", "D4", "G4", "B4"]), pad=ns(["B3", "D4", "G4"])),
    "Gmaj7": dict(bass="G2", arp=ns(["G2", "D3", "G3", "B3", "D4", "F#4"]), pad=ns(["G3", "B3", "D4", "F#4"])),
    "D/F#": dict(bass="F#2", arp=ns(["F#2", "D3", "A3", "D4", "F#4", "A4"]), pad=ns(["F#3", "A3", "D4", "A4"])),
    "Em7": dict(bass="E2", arp=ns(["E3", "B3", "D4", "E4", "G4", "B4"]), pad=ns(["E3", "B3", "D4", "G4"])),
    "A7sus": dict(bass="A2", arp=ns(["A2", "E3", "A3", "D4", "E4", "G4"]), pad=ns(["A3", "D4", "E4", "G4"])),
    "Asus4": dict(bass="A2", arp=ns(["A2", "E3", "A3", "D4", "E4", "A4"]), pad=ns(["A3", "D4", "E4", "A4"])),
}

# Intro 4 | A 8 | B 8 | A' 8 | Outro 8 = 36 bars
PROGRESSION = [
    "Dadd9", "Bm7", "Gmaj7", "Asus4",
    "D", "A/C#", "Bm7", "F#m7", "G", "D/F#", "Em7", "A7sus",
    "Bm", "F#m/A", "G", "D/F#", "Em7", "Bm7", "Gmaj7", "Asus4",
    "D", "A/C#", "Bm7", "F#m7", "G", "D/F#", "Em7", "Dadd9",
    "D", "G/D", "Bm7", "G", "Em7", "Asus4", "D", "D",
]
assert len(PROGRESSION) == BARS

# Arpeggio patterns: (chord-tone index, beat in bar, velocity 0..1)
PAT_A = [(0, 0.0, 0.94), (1, 0.5, 0.64), (2, 1.0, 0.74), (3, 1.5, 0.62), (4, 2.0, 0.74), (3, 2.5, 0.58), (4, 3.0, 0.66), (2, 3.5, 0.56)]
PAT_B = [(0, 0.0, 0.94), (1, 0.5, 0.64), (2, 1.0, 0.72), (3, 1.5, 0.62), (4, 2.0, 0.76), (5, 2.5, 0.64), (4, 3.0, 0.68), (3, 3.5, 0.56)]
SPARSE = [(0, 0.0, 0.82), (2, 1.0, 0.58), (4, 2.0, 0.56), (3, 3.0, 0.46)]
ULTRA = [(0, 0.0, 0.78), (2, 2.0, 0.52)]


def arp_pattern(bar: int):
    if bar < 4:
        return SPARSE, 0.86
    if bar < 8:
        return PAT_A, 0.92
    if bar < 12:
        return PAT_B, 0.95
    if bar < 20:
        return PAT_B, 0.99
    if bar < 24:
        return PAT_A, 1.0
    if bar < 28:
        return PAT_B, 1.02
    if bar < 34:
        return SPARSE, 0.82
    return ULTRA, 0.74


# Melody: bar -> list of (note, beat, duration in beats, velocity)
MELODY: dict[int, list[tuple[str, float, float, float]]] = {
    # Intro: a few distant phrases, like someone humming next door
    0: [("F#5", 2.0, 1.5, 0.72)],
    1: [("A5", 1.5, 0.5, 0.64), ("F#5", 3.0, 1.0, 0.68)],
    2: [("F#5", 1.0, 1.0, 0.68), ("B4", 2.5, 1.5, 0.68)],
    3: [("E5", 1.5, 1.0, 0.7), ("A4", 3.0, 1.0, 0.64)],
    # A
    4: [("F#5", 0.0, 1.5, 0.92), ("A5", 1.5, 0.5, 0.78), ("F#5", 2.0, 2.0, 0.84)],
    5: [("E5", 0.0, 1.0, 0.86), ("C#5", 1.0, 1.0, 0.8), ("A4", 2.0, 2.0, 0.84)],
    6: [("D5", 0.0, 1.5, 0.9), ("F#5", 1.5, 0.5, 0.78), ("B4", 2.0, 0.5, 0.7), ("D5", 2.5, 0.5, 0.75), ("F#5", 3.0, 1.0, 0.86)],
    7: [("E5", 0.0, 1.5, 0.88), ("C#5", 1.5, 0.5, 0.76), ("A4", 2.0, 1.5, 0.82), ("C#5", 3.5, 0.5, 0.74)],
    8: [("B4", 0.0, 1.5, 0.86), ("D5", 1.5, 0.5, 0.76), ("G5", 2.0, 1.5, 0.9), ("F#5", 3.5, 0.5, 0.78)],
    9: [("F#5", 0.0, 1.0, 0.84), ("E5", 1.0, 1.0, 0.8), ("D5", 2.0, 2.0, 0.86)],
    10: [("E5", 0.0, 1.5, 0.86), ("D5", 1.5, 0.5, 0.74), ("B4", 2.0, 1.5, 0.82), ("D5", 3.5, 0.5, 0.74)],
    11: [("C#5", 0.0, 1.0, 0.82), ("B4", 1.0, 1.0, 0.78), ("A4", 2.0, 1.0, 0.8), ("E5", 3.0, 1.0, 0.78)],
    # B
    12: [("F#5", 0.0, 1.5, 0.92), ("A5", 1.5, 0.5, 0.8), ("B5", 2.0, 1.5, 0.94), ("A5", 3.5, 0.5, 0.8)],
    13: [("F#5", 0.0, 1.0, 0.88), ("E5", 1.0, 1.0, 0.82), ("C#5", 2.0, 2.0, 0.84)],
    14: [("B4", 0.0, 1.5, 0.86), ("D5", 1.5, 0.5, 0.76), ("G5", 2.0, 1.5, 0.9), ("F#5", 3.5, 0.5, 0.78)],
    15: [("E5", 0.0, 1.0, 0.84), ("D5", 1.0, 1.0, 0.8), ("A4", 2.0, 1.5, 0.82), ("D5", 3.5, 0.5, 0.74)],
    16: [("G5", 0.0, 1.5, 0.88), ("F#5", 1.5, 0.5, 0.78), ("E5", 2.0, 1.5, 0.84), ("D5", 3.5, 0.5, 0.74)],
    17: [("B4", 0.0, 1.0, 0.82), ("D5", 1.0, 1.0, 0.8), ("F#5", 2.0, 1.5, 0.88), ("E5", 3.5, 0.5, 0.76)],
    18: [("D5", 0.0, 1.5, 0.86), ("F#5", 1.5, 0.5, 0.78), ("A5", 2.0, 1.5, 0.91), ("F#5", 3.5, 0.5, 0.78)],
    19: [("E5", 0.0, 1.5, 0.86), ("C#5", 1.5, 1.0, 0.8), ("B4", 2.5, 1.5, 0.83)],
    # A'
    20: [("A5", 0.0, 1.5, 0.93), ("F#5", 1.5, 0.5, 0.8), ("D5", 2.0, 2.0, 0.86)],
    21: [("E5", 0.0, 1.5, 0.88), ("C#5", 1.5, 0.5, 0.76), ("A4", 2.0, 1.5, 0.82), ("C#5", 3.5, 0.5, 0.74)],
    22: [("D5", 0.0, 1.5, 0.88), ("F#5", 1.5, 0.5, 0.78), ("A5", 2.0, 1.5, 0.91), ("F#5", 3.5, 0.5, 0.78)],
    23: [("E5", 0.0, 1.0, 0.86), ("C#5", 1.0, 1.0, 0.8), ("A4", 2.0, 2.0, 0.84)],
    24: [("B4", 0.0, 1.5, 0.86), ("D5", 1.5, 0.5, 0.76), ("G5", 2.0, 1.5, 0.9), ("A5", 3.5, 0.5, 0.8)],
    25: [("F#5", 0.0, 1.5, 0.88), ("E5", 1.5, 0.5, 0.78), ("D5", 2.0, 2.0, 0.86)],
    26: [("E5", 0.0, 1.0, 0.84), ("D5", 1.0, 1.0, 0.8), ("C#5", 2.0, 1.0, 0.82), ("B4", 3.0, 1.0, 0.78)],
    27: [("A4", 0.0, 1.0, 0.8), ("D5", 1.0, 1.0, 0.84), ("F#5", 2.0, 2.5, 0.88)],
    # Outro: the melody slowly walks home
    28: [("F#5", 1.5, 1.0, 0.76), ("A5", 2.5, 1.0, 0.68)],
    29: [("B4", 1.5, 1.0, 0.7), ("D5", 2.5, 1.0, 0.74)],
    30: [("F#5", 2.0, 1.5, 0.74)],
    31: [("D5", 1.0, 1.0, 0.7), ("G5", 2.0, 1.5, 0.74)],
    32: [("E5", 1.5, 1.0, 0.7), ("B4", 2.5, 1.5, 0.72)],
    33: [("E5", 1.0, 1.0, 0.72), ("D5", 2.0, 1.5, 0.7)],
    34: [("A4", 1.0, 1.0, 0.7), ("D5", 2.0, 1.0, 0.74), ("F#5", 3.0, 1.0, 0.7)],
    35: [("D5", 0.0, 2.0, 0.72), ("A4", 2.0, 2.0, 0.66), ("F#5", 3.0, 2.0, 0.5)],
}


def melody_scale(bar: int) -> float:
    if bar < 4:
        return 0.88
    if bar < 12:
        return 0.96
    if bar < 20:
        return 1.0
    if bar < 28:
        return 1.03
    return 0.88


# ---------------------------------------------------------------------------
# Instruments
# ---------------------------------------------------------------------------
def synth_piano(midi: int, hold: float, vel: float, rng: np.random.Generator) -> np.ndarray:
    """Felt piano: inharmonic additive partials, paired detune, soft hammer."""
    f0 = hz(midi)
    if midi < 48:
        partials, max_len = 10, 6.6
    elif midi < 60:
        partials, max_len = 9, 5.8
    elif midi < 70:
        partials, max_len = 8, 4.8
    elif midi < 80:
        partials, max_len = 6, 3.9
    else:
        partials, max_len = 5, 3.1

    total_len = min(max(hold, 0.45) + 2.1, max_len)
    length = int(total_len * SR)
    t = np.arange(length, dtype=np.float64) / SR
    sig = np.zeros(length, dtype=np.float64)

    inharm = 0.00034 + 0.00012 * (72 - min(midi, 72)) / 12.0
    base_tau = max(1.25, 3.9 - 0.043 * (midi - 40))

    for k in range(1, partials + 1):
        stretch = math.sqrt(1.0 + inharm * k * k)
        fk = f0 * k * stretch
        if fk > 6600.0:
            break
        kk = k - 1
        amp = (1.0 / (k ** 1.14)) * (0.87 ** kk)
        if k >= 2:
            amp *= 0.6 + 0.4 * vel
        amp *= 0.84 + 0.32 * rng.random()
        tau = max(0.12, base_tau / (1.0 + 0.34 * kk))
        env = 0.76 * np.exp(-t / tau) + 0.24 * np.exp(-t / (0.14 + 0.06 * tau))
        phase = 0.6 + rng.random() * 5.6
        if k <= 4:
            det = 0.00042 + 0.00028 * rng.random()
            w = 2.0 * math.pi * fk * t
            wave = 0.56 * np.sin(w * (1.0 + det) + phase) + 0.44 * np.sin(w * (1.0 - det) + phase * 0.57 + 0.9)
        else:
            wave = np.sin(2.0 * math.pi * fk * t + phase)
        sig += amp * env * wave

    # soft felt attack
    attack = 0.006 + 0.007 * (1.0 - min(vel, 1.0))
    sig *= 1.0 - np.exp(-t / attack)

    # hammer thump: a short low-passed noise breath + a touch of body
    th_len = min(length, int(0.07 * SR))
    if th_len > 64:
        tt = np.arange(th_len) / SR
        noise = rng.standard_normal(th_len)
        sos = signal.butter(2, 230.0 / (SR / 2), "low", output="sos")
        thump = signal.sosfilt(sos, noise) * np.exp(-tt / 0.015) * (1.0 - np.exp(-tt / 0.0025))
        sig[:th_len] += thump * (0.42 * vel)

    # damper / release
    rel = max(0.32, hold)
    if rel < total_len - 0.06:
        idx = int(rel * SR)
        sig[idx:] *= np.exp(-(t[idx:] - rel) / 0.42)

    fade = min(length, int(0.24 * SR))
    sig[-fade:] *= np.linspace(1.0, 0.0, fade) ** 1.6

    sig *= 0.15 * (vel ** 1.35)
    return sig.astype(np.float32)


def synth_pad_note(midi: int, dur: float, rng: np.random.Generator) -> np.ndarray:
    """Slow, breathy warm pad voice."""
    length = int(dur * SR)
    t = np.arange(length, dtype=np.float64) / SR
    f = hz(midi)
    p1, p2, p3 = rng.random() * 6.28, rng.random() * 6.28, rng.random() * 6.28
    w = 0.5 * np.sin(2 * math.pi * f * (1 - 0.0014) * t + p1)
    w += 0.5 * np.sin(2 * math.pi * f * (1 + 0.0018) * t + p2)
    w += 0.2 * np.sin(2 * math.pi * 2 * f * t + p3)
    w += 0.055 * np.sin(2 * math.pi * 3 * f * (1 + 0.0009) * t + p1 * 0.5)
    attack, release = 1.15, 1.35
    env = np.minimum(1.0, t / attack) ** 1.5
    rel_n = min(length, int(release * SR))
    env[-rel_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n)))
    return (w * env * 0.5).astype(np.float32)


def synth_sub(midi: int, dur: float) -> np.ndarray:
    length = int(dur * SR)
    t = np.arange(length, dtype=np.float64) / SR
    f = hz(midi)
    w = np.sin(2 * math.pi * f * t) + 0.1 * np.sin(2 * math.pi * 2 * f * t + 0.3)
    env = np.minimum(1.0, t / 0.4) ** 1.2
    rel_n = min(length, int(1.0 * SR))
    env[-rel_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n)))
    return (w * env).astype(np.float32)


def synth_bell(midi: int, vel: float, rng: np.random.Generator) -> np.ndarray:
    """Tiny celesta-like star for the high register."""
    length = int(3.6 * SR)
    t = np.arange(length, dtype=np.float64) / SR
    f = hz(midi)
    sig = np.zeros(length, dtype=np.float64)
    for ratio, amp, tau in ((1.0, 1.0, 1.7), (2.0, 0.3, 0.95), (2.76, 0.14, 0.5), (5.4, 0.045, 0.24)):
        phase = rng.random() * 6.28
        det = 0.0006 if ratio == 1.0 else 0.0
        sig += amp * np.exp(-t / tau) * (
            0.6 * np.sin(2 * math.pi * f * ratio * (1 + det) * t + phase)
            + 0.4 * np.sin(2 * math.pi * f * ratio * (1 - det) * t + phase * 0.7 + 0.5)
        )
    sig *= 1.0 - np.exp(-t / 0.006)
    fade = int(0.35 * SR)
    sig[-fade:] *= np.linspace(1.0, 0.0, fade) ** 2
    return (sig * vel * 0.3).astype(np.float32)


# ---------------------------------------------------------------------------
# Mixing helpers
# ---------------------------------------------------------------------------
dry = np.zeros((N, 2), dtype=np.float64)
stems: dict[str, float] = {}


def add(buf: np.ndarray, sig: np.ndarray, start_sec: float, gain: float, pan: float) -> None:
    i0 = int(round(start_sec * SR))
    if i0 >= N:
        return
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    seg_len = min(len(sig), N - i0)
    if seg_len <= 0:
        return
    seg = sig[:seg_len].astype(np.float64) * gain
    angle = (max(-1.0, min(1.0, pan)) + 1.0) * math.pi / 4.0
    buf[i0:i0 + seg_len, 0] += seg * math.cos(angle)
    buf[i0:i0 + seg_len, 1] += seg * math.sin(angle)


def rms_db(x: np.ndarray) -> float:
    return 20.0 * math.log10(float(np.sqrt(np.mean(np.square(x)))) + 1e-15)


def pan_spread(index: int, total: int, width: float = 0.56) -> float:
    if total <= 1:
        return 0.0
    return -width + 2.0 * width * index / (total - 1)


ARS_GAIN = 1.0
BASS_GAIN = 0.95
MELODY_GAIN = 1.24
PAD_GAIN = 0.058
SUB_GAIN = 0.034
BELL_GAIN = 0.56

# ---------------------------------------------------------------------------
# Render
# ---------------------------------------------------------------------------


def main() -> None:
    started = time.time()
    rng = np.random.default_rng(20261221)

    # ===== piano: arpeggios, bass, melody =====
    piano = np.zeros((N, 2), dtype=np.float64)
    for bar, chord_name in enumerate(PROGRESSION):
        chord = CHORDS[chord_name]
        bar_start = bar * BAR
        pattern, section_gain = arp_pattern(bar)
        arp_notes = chord["arp"]

        # gentle arpeggio
        for idx, beat, vel in pattern:
            midi = arp_notes[min(idx, len(arp_notes) - 1)]
            when = bar_start + beat * BEAT + float(rng.normal(0.0, 0.010))
            hold = (4.0 - beat) * BEAT + 1.05
            v = min(1.04, vel * section_gain * (0.93 + 0.12 * rng.random()))
            pan = pan_spread(idx, len(arp_notes)) + float(rng.uniform(-0.035, 0.035))
            sig = synth_piano(midi, hold, v, rng)
            add(piano, sig, when, ARS_GAIN, pan)

        # warm bass note, very slightly late like a relaxed hand
        bass_midi = n(chord["bass"])
        bass_v = 0.8 * section_gain * (0.95 + 0.08 * rng.random())
        add(piano, synth_piano(bass_midi, BAR + 0.5, bass_v, rng), bar_start + 0.012, BASS_GAIN, -0.05)

        # melody
        for note_name, beat, dur_beats, vel in MELODY.get(bar, []):
            midi = n(note_name)
            when = bar_start + beat * BEAT + float(rng.normal(0.0, 0.008))
            hold = dur_beats * BEAT + 1.65
            v = min(1.06, vel * melody_scale(bar) * (0.94 + 0.1 * rng.random()))
            pan = max(-0.4, min(0.42, (midi - 73) / 58.0 + float(rng.uniform(-0.035, 0.035))))
            add(piano, synth_piano(midi, hold, v, rng), when, MELODY_GAIN, pan)

    stems["piano(arp+bass+melody)"] = rms_db(piano)
    print(f"  piano rendered in {time.time() - started:.1f}s")
    dry[:] += piano

    # ===== pad + sub =====
    pad = np.zeros((N, 2), dtype=np.float64)
    sub = np.zeros((N, 2), dtype=np.float64)
    for bar, chord_name in enumerate(PROGRESSION):
        chord = CHORDS[chord_name]
        pad_notes = chord["pad"]
        bar_start = bar * BAR
        start = max(0.0, bar_start - 0.28)
        dur = min(DURATION - start, BAR + 1.05)
        for i, midi in enumerate(pad_notes):
            sig = synth_pad_note(midi, dur, rng)
            pan = pan_spread(i, len(pad_notes), width=0.62)
            add(pad, sig, start, PAD_GAIN, pan)
        sub_sig = synth_sub(n(chord["bass"]), min(DURATION - bar_start, BAR + 0.55))
        add(sub, sub_sig, bar_start, SUB_GAIN, 0.0)
    stems["pad"] = rms_db(pad)
    stems["sub"] = rms_db(sub)
    print(f"  pad + sub rendered in {time.time() - started:.1f}s")
    dry[:] += pad + sub

    # ===== celesta bells =====
    bells = np.zeros((N, 2), dtype=np.float64)
    bell_beats = [1.5, 2.5, 3.25, 3.75]
    for bar, chord_name in enumerate(PROGRESSION):
        chord = CHORDS[chord_name]
        intro_or_outro = bar < 4 or bar >= 28
        if rng.random() > (0.72 if intro_or_outro else 0.52):
            continue
        candidates = [m + 12 for m in chord["arp"][2:]]
        candidates = [m for m in candidates if 76 <= m <= 91]
        if not candidates:
            continue
        midi = int(candidates[int(rng.integers(0, len(candidates)))])
        beat = float(bell_beats[int(rng.integers(0, len(bell_beats)))])
        when = bar * BAR + beat * BEAT + float(rng.normal(0.0, 0.015))
        vel = float(0.55 + 0.35 * rng.random()) * (0.85 if intro_or_outro else 1.0)
        pan = float(rng.uniform(-0.62, 0.62))
        add(bells, synth_bell(midi, vel, rng), when, BELL_GAIN, pan)
    stems["bells"] = rms_db(bells)
    print(f"  bells rendered in {time.time() - started:.1f}s")
    dry[:] += bells

    # ===== hall reverb =====
    rng_ir = np.random.default_rng(1221)
    ir_len = int(3.7 * SR)
    t_ir = np.arange(ir_len, dtype=np.float64) / SR
    ir = np.zeros((ir_len, 2), dtype=np.float64)
    for ch in range(2):
        noise = rng_ir.standard_normal(ir_len)
        low = signal.sosfilt(signal.butter(2, [150 / (SR / 2), 1100 / (SR / 2)], "bandpass", output="sos"), noise)
        mid = signal.sosfilt(signal.butter(2, [1100 / (SR / 2), 3300 / (SR / 2)], "bandpass", output="sos"), noise)
        high = signal.sosfilt(signal.butter(2, [3300 / (SR / 2), 7600 / (SR / 2)], "bandpass", output="sos"), noise)
        tail = (1.2 * low * np.exp(-t_ir / 0.98)
                + 1.0 * mid * np.exp(-t_ir / 0.74)
                + 0.66 * high * np.exp(-t_ir / 0.4))
        tail *= 1.0 - np.exp(-t_ir / 0.032)
        er = np.zeros(ir_len, dtype=np.float64)
        for k in range(8):
            tap = 0.007 + 0.011 * k + float(rng_ir.random()) * 0.006
            i = int(tap * SR)
            if i < ir_len:
                sign = 1.0 if (k + ch) % 2 == 0 else -1.0
                er[i] += sign * (0.8 - 0.075 * k) * (0.5 + 0.5 * rng_ir.random())
        er = signal.sosfilt(signal.butter(2, 3200 / (SR / 2), "low", output="sos"), er)
        mono = tail / (np.sqrt(np.mean(tail ** 2)) + 1e-12) + 0.5 * er
        fade_n = int(0.5 * SR)
        mono[-fade_n:] *= np.linspace(1.0, 0.0, fade_n) ** 2
        ir[:, ch] = mono
    predelay = int(0.022 * SR)
    ir = np.vstack([np.zeros((predelay, 2)), ir])
    ir /= np.sqrt(np.sum(ir ** 2, axis=0, keepdims=True))

    wet = np.zeros((N, 2), dtype=np.float64)
    for ch in range(2):
        conv = signal.oaconvolve(dry[:, ch], ir[:, ch], mode="full")
        wet[:, ch] = conv[:N]
    wet_gain = 0.31
    stems["reverb"] = rms_db(wet * wet_gain)
    print(
        f"  reverb rendered in {time.time() - started:.1f}s "
        f"[dry={rms_db(dry):.1f} wet={rms_db(wet):.1f} wet*gain={rms_db(wet * wet_gain):.1f} "
        f"ir_energy={float(np.sum(ir ** 2)):.3f} dry_peak={float(np.max(np.abs(dry))):.3f}]"
    )

    # ===== winter air =====
    air = np.zeros((N, 2), dtype=np.float64)
    t_all = np.arange(N, dtype=np.float64) / SR
    for ch in range(2):
        noise = rng.standard_normal(N)
        band = signal.sosfilt(signal.butter(2, [110 / (SR / 2), 520 / (SR / 2)], "bandpass", output="sos"), noise)
        lfo = 0.55 + 0.25 * np.sin(2 * math.pi * t_all / 19.0 + ch * 1.7) + 0.2 * np.sin(2 * math.pi * t_all / 8.3 + ch * 0.6)
        air[:, ch] = band * lfo
    air *= 0.018 / (np.max(np.abs(air)) + 1e-12)
    stems["air"] = rms_db(air)

    # ===== master =====
    mix = dry + wet * wet_gain + air
    mix = signal.sosfilt(signal.butter(2, 28 / (SR / 2), "highpass", output="sos"), mix, axis=0)
    mix -= mix.mean(axis=0)

    # gentle edge fades so the loop restarts softly
    fade_in = int(0.65 * SR)
    fade_out = int(1.25 * SR)
    mix[:fade_in] *= (np.linspace(0.0, 1.0, fade_in) ** 1.4)[:, None]
    mix[-fade_out:] *= (np.linspace(1.0, 0.0, fade_out) ** 1.4)[:, None]

    peak0 = float(np.max(np.abs(mix)))
    x = mix / peak0
    target_rms = -16.5
    target_peak = 0.89
    need_at_peak1 = target_rms - 20.0 * math.log10(target_peak)

    def shaped(drive: float) -> np.ndarray:
        return np.tanh(x * drive) / np.tanh(drive)

    drive = 0.5
    y = shaped(drive)
    while rms_db(y) < need_at_peak1 and drive < 2.4:
        drive += 0.05
        y = shaped(drive)
    if rms_db(y) > need_at_peak1 + 0.05:
        # Dense mix: scale down so integrated RMS still lands on target
        # while peaks stay under the ceiling.
        y = y * 10.0 ** ((target_rms - rms_db(y)) / 20.0)
    else:
        y = y * (target_peak / float(np.max(np.abs(y))))

    print(
        f"  master: drive={drive:.2f}, pre-crest={-rms_db(x):.1f} dB, "
        f"peak={20 * math.log10(np.max(np.abs(y))):.2f} dBFS, rms={rms_db(y):.2f} dBFS, "
        f"LRcorr={float(np.corrcoef(y[:, 0], y[:, 1])[0, 1]):.2f}"
    )
    print("  stem RMS (pre-master, dBFS): " + ", ".join(f"{k}={v:.1f}" for k, v in stems.items()))
    fy, py = signal.welch(y.mean(axis=1), SR, nperseg=8192)
    py = py / np.sum(py)
    bands = [(20, 80), (80, 200), (200, 500), (500, 1200), (1200, 3000), (3000, 8000), (8000, 20000)]
    print("  bands: " + ", ".join(
        f"{lo}-{hi}Hz={10 * math.log10(float(py[(fy >= lo) & (fy < hi)].sum()) + 1e-15):.1f}dB" for lo, hi in bands
    )) 

    # ===== write files =====
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    wav_path = CACHE / "yegui.wav"
    sf.write(wav_path, y, SR, subtype="PCM_16")

    pcm = (np.clip(y, -1.0, 1.0) * 32767.0).round().astype("<i2")
    pcm_bytes = pcm.astype("<i2").tobytes()
    enc = lameenc.Encoder()
    enc.set_bit_rate(160)
    enc.set_in_sample_rate(SR)
    enc.set_channels(2)
    enc.set_quality(2)
    mp3_bytes = enc.encode(pcm_bytes) + enc.flush()
    mp3_path = OUT_DIR / "yegui.mp3"
    mp3_path.write_bytes(mp3_bytes)

    print(f"  duration: {DURATION:.2f}s ({int(DURATION // 60)}:{DURATION % 60:05.2f})")
    print(f"  wrote {mp3_path.relative_to(ROOT)} ({len(mp3_bytes) / 1024 / 1024:.2f} MB)")
    print(f"  wrote {wav_path.relative_to(ROOT)}")
    print(f"done in {time.time() - started:.1f}s")


if __name__ == "__main__":
    main()
