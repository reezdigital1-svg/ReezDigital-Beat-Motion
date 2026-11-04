#!/usr/bin/env python3
"""Generate a beat-locked soundtrack in code (no samples, no licensing).

  python audio.py --bpm 120 --duration 15 --hits 2,4,6,8,10,12 --riser-start 12 --out audio.wav

  kick        every beat
  hat         every off-beat (turn off with --no-hat)
  bass        one sub note per bar, following a minor progression
  riser       noise + rising tone from --riser-start up to the last full bar
  hit         impact on every scene change listed in --hits (seconds)
  voice       optional --voice narration.wav is mixed in and the music ducks under it
"""
import argparse, wave
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100


def lp(x, f, o=2): return sosfilt(butter(o, f, "low", fs=SR, output="sos"), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, "high", fs=SR, output="sos"), x)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bpm", type=float, default=120)
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--hits", default="", help="comma-separated seconds where scenes change")
    ap.add_argument("--riser-start", type=float, default=None, help="seconds; default = start of last full bar minus one bar")
    ap.add_argument("--root", type=int, default=45, help="MIDI root note (45 = A2)")
    ap.add_argument("--no-hat", action="store_true")
    ap.add_argument("--voice", default=None, help="narration wav (mono or stereo, any rate) to mix and duck under")
    ap.add_argument("--music-gain", type=float, default=1.0)
    ap.add_argument("--out", default="audio.wav")
    a = ap.parse_args()

    N = int(a.duration * SR)
    L = np.zeros(N); R = np.zeros(N)
    rng = np.random.default_rng(7)
    beat = 60 / a.bpm; bar = beat * 4

    def add(sig, t0, gain=1.0, pan=0.0):
        i = int(t0 * SR)
        if i < 0 or i >= N: return
        n = min(len(sig), N - i)
        L[i:i + n] += sig[:n] * gain * np.sqrt(0.5 * (1 - pan))
        R[i:i + n] += sig[:n] * gain * np.sqrt(0.5 * (1 + pan))

    def tt(d): return np.arange(int(d * SR)) / SR
    def fr(m): return 440 * 2 ** ((m - 69) / 12)

    # kick on every beat
    t = tt(0.4); sweep = 52 + 120 * np.exp(-t * 30)
    kick = np.sin(2 * np.pi * np.cumsum(sweep) / SR) * np.exp(-t * 9)
    k = 0.0
    while k < a.duration - 0.05:
        add(kick, k, 0.55); k += beat

    # off-beat hat
    if not a.no_hat:
        t = tt(0.07); hat = hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * 60)
        k = beat / 2
        while k < a.duration - 0.05:
            add(hat, k, 0.10, 0.2); k += beat

    # bass: one note per bar, i - VI - III - VII (minor progression)
    prog = [0, -4, 3, -2]
    b = 0
    while b * bar < a.duration - 0.05:
        f = fr(a.root + prog[b % 4]); t = tt(min(bar, a.duration - b * bar))
        note = (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)) * np.minimum(t / 0.02, 1) * np.clip((bar - t) / 0.1, 0, 1)
        add(note, b * bar, 0.30); b += 1

    # riser into the last full bar
    last_bar_start = int(a.duration / bar) * bar
    if last_bar_start >= a.duration - 1e-6: last_bar_start -= bar
    r0 = a.riser_start if a.riser_start is not None else max(0.0, last_bar_start - bar)
    r1 = last_bar_start
    if r1 > r0 + 0.2:
        d = r1 - r0; t = tt(d); x = t / d
        noise = hp(rng.standard_normal(len(t)), 1500) * (x ** 2)
        tone = np.sin(2 * np.pi * np.cumsum(200 + 1800 * x ** 2) / SR) * x ** 2
        add(0.35 * noise + 0.12 * tone, r0, 0.8)

    # hits on scene changes
    for h in [float(s) for s in a.hits.split(",") if s.strip()]:
        t = tt(0.9)
        boom = np.sin(2 * np.pi * np.cumsum(46 + 90 * np.exp(-t * 18)) / SR) * np.exp(-t * 4.5)
        crack = lp(rng.standard_normal(len(t)), 5000) * np.exp(-t * 14) * 0.4
        ping = np.sin(2 * np.pi * fr(a.root + 31) * t) * np.exp(-t * 7) * 0.12
        add(boom + crack + ping, h, 0.6)

    music = np.stack([L, R], 1) * a.music_gain

    if a.voice:
        import soundfile as sf
        from scipy.signal import resample_poly
        v, sr = sf.read(a.voice, always_2d=True); v = v.mean(1)
        if sr != SR:
            from math import gcd
            g = gcd(sr, SR); v = resample_poly(v, SR // g, sr // g)
        v = np.pad(v, (0, max(0, N - len(v))))[:N]
        env = np.abs(v); k = int(0.05 * SR)
        env = np.convolve(env, np.ones(k) / k, mode="same")
        duck = 1 - 0.65 * np.clip(env / (env.max() * 0.25 + 1e-9), 0, 1)
        duck = lp(duck, 6, 1)
        music = music * duck[:, None]
        music[:, 0] += v * 0.95; music[:, 1] += v * 0.95

    pk = np.abs(music).max()
    music = music / pk * 0.89
    pcm = (np.clip(music, -1, 1) * 32767).astype("<i2")
    with wave.open(a.out, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    print("wrote", a.out, f"({a.duration}s, {a.bpm} BPM)")


if __name__ == "__main__":
    main()
