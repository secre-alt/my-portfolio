"""Original instrumental music for the portfolio player.

Renders three tracks (Deep Orbit, Earthlight, Quiet Terminal) with numpy additive/FM synthesis,
then encodes MP3s into public/music. All melodies, chords and rhythms are original compositions.

Usage:  python3 tools/music/compose.py [deep-orbit|earthlight|quiet-terminal ...]
Needs numpy, scipy and ffmpeg (libmp3lame).
"""
import os
import subprocess
import sys
import tempfile
import time

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'music')


# ----------------------------------------------------------------- helpers
def mtof(m):
    return 440.0 * 2 ** ((np.asarray(m, dtype=float) - 69) / 12)


def tt(n):
    return np.arange(n, dtype=np.float64) / SR


def lp(x, hz, order=2):
    return sosfilt(butter(order, hz, 'lp', fs=SR, output='sos'), x, axis=-1)


def hp(x, hz, order=2):
    return sosfilt(butter(order, hz, 'hp', fs=SR, output='sos'), x, axis=-1)


def bp(x, lo, hi):
    return sosfilt(butter(2, [lo, hi], 'bp', fs=SR, output='sos'), x, axis=-1)


def saw(f, t, maxhz=3000.0, phase=0.0):
    n = max(1, int(min(60, maxhz // f)))
    y = np.zeros_like(t)
    for k in range(1, n + 1):
        y += np.sin(2 * np.pi * k * f * t + phase * k) / k
    return y * (2 / np.pi)


class Bus:
    """Stereo float32 buffer that voices are mixed into."""

    def __init__(self, seconds):
        self.n = int(seconds * SR)
        self.buf = np.zeros((2, self.n), np.float32)

    def put(self, sig, start, pan=0.0, gain=1.0):
        i = int(start * SR)
        if i >= self.n or i < 0:
            return
        if sig.ndim == 1:
            a = (pan + 1) * np.pi / 4
            sig = np.stack([sig * np.cos(a), sig * np.sin(a)])
        m = min(sig.shape[1], self.n - i)
        self.buf[:, i:i + m] += (sig[:, :m] * gain).astype(np.float32)


def make_ir(sec, damp=4500, seed=1):
    r = np.random.default_rng(seed)
    n = int(sec * SR)
    t = tt(n)
    ir = r.standard_normal((2, n)) * np.exp(-t * (6.9 / sec))
    ir = lp(ir, damp, 1)
    pre = int(0.02 * SR)
    ir[:, :pre] *= np.linspace(0, 1, pre)
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    return ir.astype(np.float32)


def reverb(x, ir, wet_ratio):
    wet = np.stack([fftconvolve(x[c], ir[c])[: x.shape[1]] for c in range(2)]).astype(np.float32)
    r_dry = np.sqrt((x ** 2).mean()) + 1e-9
    r_wet = np.sqrt((wet ** 2).mean()) + 1e-9
    return wet * (wet_ratio * r_dry / r_wet)


def echo(x, seconds, feedback, taps=5, tone=3500):
    out = x.copy()
    d = int(seconds * SR)
    for k in range(1, taps + 1):
        sh = np.zeros_like(x)
        if d * k < x.shape[1]:
            sh[:, d * k:] = x[:, : x.shape[1] - d * k]
        # alternate channels slightly for width
        if k % 2:
            sh = sh[::-1]
        out += lp(sh, tone, 1) * (feedback ** k)
    return out


def fade(y, fi, fo):
    n = y.shape[1]
    a = int(fi * SR)
    b = int(fo * SR)
    y[:, :a] *= np.linspace(0, 1, a) ** 1.5
    y[:, n - b:] *= np.linspace(1, 0, b) ** 1.5
    return y


# ----------------------------------------------------------------- voices
def pad(f, dur, att=1.4, rel=1.8, cutoff=1300):
    n = int((dur + rel) * SR)
    t = tt(n)
    l = saw(f * 2 ** (-9 / 1200), t, 2600) + saw(f * 2 ** (4 / 1200), t, 2600, 1.3)
    r = saw(f * 2 ** (9 / 1200), t, 2600, 0.7) + saw(f * 2 ** (-4 / 1200), t, 2600, 2.1)
    y = np.stack([l, r]) * 0.5
    y = lp(y, cutoff)
    env = np.minimum(1, t / att) ** 2 * np.where(t < dur, 1.0, np.exp(-(t - dur) * 5 / rel))
    return y * env


def bell(f, dur=2.5, vel=1.0):
    n = int(dur * SR)
    t = tt(n)
    y = np.sin(2 * np.pi * f * t + 2.2 * np.exp(-t * 3.5) * np.sin(2 * np.pi * f * 2.0 * t))
    y += 0.25 * np.sin(2 * np.pi * f * 4.0 * t) * np.exp(-t * 6)
    env = np.minimum(1, t / 0.004) * np.exp(-t * 1.5)
    return y * env * vel


def sine_note(f, dur, att=0.6, rel=1.2, vib=0.0):
    n = int((dur + rel) * SR)
    t = tt(n)
    ph = 2 * np.pi * f * t + vib * np.sin(2 * np.pi * 4.8 * t) * np.minimum(1, t / 1.5)
    y = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    env = np.minimum(1, t / att) * np.where(t < dur, 1.0, np.exp(-(t - dur) * 5 / rel))
    return y * env


def epiano(f, dur, vel=1.0):
    n = int((dur + 0.25) * SR)
    t = tt(n)
    idx = 1.5 * np.exp(-t * 6.0) + 0.25
    y = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t))
    y += 0.12 * np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 28)
    y += 0.2 * np.sin(2 * np.pi * f * 2 * t + 0.6 * np.sin(2 * np.pi * f * 2 * t)) * np.exp(-t * 3)
    trem = 1 + 0.08 * np.sin(2 * np.pi * 4.6 * t)
    env = np.minimum(1, t / 0.004) * np.exp(-t * 1.7) * np.where(t < dur, 1.0, np.exp(-(t - dur) * 30))
    return y * env * trem * vel


def pluck(f, dur=0.5, vel=1.0, bright=1.0):
    n = int(dur * SR)
    t = tt(n)
    y = np.zeros(n)
    for k in range(1, 11):
        if f * k > 7000:
            break
        y += np.sin(2 * np.pi * k * f * t) / k * np.exp(-t * (7 + k * 2.2 / bright))
    y *= np.minimum(1, t / 0.002)
    return y * vel


def bass(f, dur, vel=1.0, decay=1.4):
    n = int((dur + 0.08) * SR)
    t = tt(n)
    y = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3)
    y = np.tanh(1.6 * y)
    env = np.minimum(1, t / 0.01) * np.exp(-t * decay) * np.where(t < dur, 1.0, np.exp(-(t - dur) * 60))
    return y * env * vel


def sub(f, dur, att=0.8, rel=1.5):
    n = int((dur + rel) * SR)
    t = tt(n)
    env = np.minimum(1, t / att) * np.where(t < dur, 1.0, np.exp(-(t - dur) * 5 / rel))
    return np.sin(2 * np.pi * f * t) * env


_rng = np.random.default_rng(11)


def kick(vel=1.0):
    n = int(0.45 * SR)
    t = tt(n)
    freq = 46 + 95 * np.exp(-t * 30)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    y = np.sin(ph) * np.exp(-t * 8.5)
    y += 0.25 * np.sin(2 * np.pi * 1800 * t) * np.exp(-t * 300)
    return np.tanh(1.3 * y) * vel


def snare(vel=1.0):
    n = int(0.35 * SR)
    t = tt(n)
    noise = bp(_rng.standard_normal(n), 1400, 7000) * np.exp(-t * 20)
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 26)
    return (0.55 * noise + 0.35 * tone) * vel


def clap(vel=1.0):
    n = int(0.3 * SR)
    t = tt(n)
    noise = bp(_rng.standard_normal(n), 1000, 5500)
    env = sum(np.exp(-np.clip(t - d, 0, None) * 45) * (t >= d) for d in (0, 0.011, 0.022)) * 0.5
    env += np.exp(-t * 18) * 0.5
    return noise * env * vel * 0.9


def hat(vel=1.0, open_=False):
    n = int((0.28 if open_ else 0.07) * SR)
    t = tt(n)
    noise = hp(_rng.standard_normal(n), 7000)
    return noise * np.exp(-t * (16 if open_ else 70)) * vel * 0.35


# ----------------------------------------------------------------- mastering / output
def finish(name, mix):
    mix = hp(mix, 28)
    mix = lp(mix, 15000)
    mix = mix / max(1e-9, np.abs(mix).max()) * 0.92
    mix = np.tanh(1.25 * mix) / np.tanh(1.25)
    mix = fade(mix, 1.5, 6.0)
    pcm = (np.clip(mix, -1, 1).T * 32767).astype(np.int16)
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, name + '.wav')
        wavfile.write(wav, SR, pcm)
        dest = os.path.join(OUT, name + '.mp3')
        subprocess.run(
            ['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', 'loudnorm=I=-19:TP=-2:LRA=9',
             '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', '-id3v2_version', '3',
             '-metadata', f'title={name.replace("-", " ").title()}', '-metadata', 'artist=Eldren Dela Cruz',
             dest],
            check=True,
        )
    print(f'  {name}.mp3  {pcm.shape[0] / SR:6.1f}s  {os.path.getsize(dest) / 1024:6.0f} KB')


# ----------------------------------------------------------------- 1. Deep Orbit (ambient, A minor, 56 bpm)
def deep_orbit():
    rng = np.random.default_rng(3)
    bpm = 56
    beat = 60 / bpm
    bar = 4 * beat
    chords = [  # Am9, Fmaj7, C(add9), Gsus/6
        [45, 52, 55, 59, 60],
        [41, 48, 52, 57, 60],
        [48, 55, 60, 64, 67],
        [43, 50, 55, 59, 62],
    ]
    cycles = 5
    total = cycles * 4 * 2 * bar + 8
    pads, bells, low = Bus(total), Bus(total), Bus(total)
    pad_gain = [0.75, 0.95, 1.0, 1.0, 0.85]
    for cyc in range(cycles):
        for ci, ch in enumerate(chords):
            start = (cyc * 4 + ci) * 2 * bar
            for k, m in enumerate(ch):
                pads.put(pad(float(mtof(m)), 2 * bar + 0.8), start, pan=0.0, gain=0.16 * pad_gain[cyc] * (1.0 if k else 1.2))
            if cyc >= 1:
                low.put(sub(float(mtof(ch[0] - 12)), 2 * bar, 1.0, 1.8), start, gain=0.5)
            if 1 <= cyc <= 3:
                tones = [m + 24 for m in ch[1:]] + [ch[2] + 36]
                for step in range(16):
                    if rng.random() < (0.5 if cyc == 1 else 0.62):
                        m = tones[rng.integers(len(tones))]
                        bells.put(bell(float(mtof(m)), 3.0, vel=rng.uniform(0.5, 1.0)), start + step * beat / 2,
                                  pan=rng.uniform(-0.7, 0.7), gain=0.1)
            if cyc in (2, 3):
                scale = [69, 72, 74, 76, 79, 81]  # A minor pentatonic
                lead_m = scale[(ci * 2 + cyc) % len(scale)]
                bells.put(sine_note(float(mtof(lead_m)), 2 * bar - 1.0, 1.2, 2.2, vib=0.9), start + beat, pan=0.15, gain=0.07)
                if ci % 2 == 1:
                    bells.put(sine_note(float(mtof(lead_m + 7)), bar, 1.0, 2.0, vib=0.7), start + 2.5 * beat, pan=-0.2, gain=0.045)
    ir_big = make_ir(4.5, 3500, 5)
    wet = reverb(pads.buf, ir_big, 0.55) + reverb(bells.buf, ir_big, 1.1)
    mix = pads.buf * 0.9 + low.buf + bells.buf * 0.6 + wet * 0.8
    finish('deep-orbit', mix)


# ----------------------------------------------------------------- 2. Earthlight (chillhop, F major, 78 bpm)
def earthlight():
    rng = np.random.default_rng(5)
    bpm = 78
    beat = 60 / bpm
    bar = 4 * beat
    step = beat / 4
    swing = 0.14
    nbars = 48
    total = nbars * bar + 8

    def st(bar_i, s):
        return bar_i * bar + s * step + (s % 2) * swing * step

    chords = [
        ([53, 57, 60, 64, 67], 41),  # Fmaj9
        ([52, 55, 59, 62, 66], 40),  # Em9
        ([50, 53, 57, 60, 64], 38),  # Dm9
        ([48, 52, 55, 59, 62], 36),  # Cmaj9
    ]
    motifs = [
        [(0, 72), (4, 76), (8, 72), (11, 69)],
        [(0, 71), (4, 74), (8, 76), (12, 74)],
        [(0, 72), (3, 69), (8, 65), (12, 69)],
        [(0, 67), (4, 71), (8, 74), (12, 72)],
    ]
    keys, bs, dr, lead = Bus(total), Bus(total), Bus(total), Bus(total)
    drums_on = set(range(4, 20)) | set(range(28, 44))
    bass_on = set(range(4, 44))
    lead_on = set(range(12, 28)) | set(range(32, 44))
    for b in range(nbars):
        notes, root = chords[b % 4]
        if b < 4 or b >= 44:  # intro / outro: arpeggiated piano
            for i, m in enumerate(notes + notes[1:4][::-1]):
                keys.put(epiano(float(mtof(m)), 0.9, 0.7), st(b, i * 2), pan=rng.uniform(-0.3, 0.3), gain=0.14)
        else:
            hits = [(0, 1.7, 1.0), (6, 1.0, 0.75), (10, 1.0, 0.85)]
            for s, d, v in hits:
                for k, m in enumerate(notes):
                    keys.put(epiano(float(mtof(m)), d * beat, v), st(b, s) + k * 0.011, pan=-0.25 + 0.12 * k, gain=0.11)
        if b in bass_on:
            for s, d, mm in [(0, 1.5, 0), (7, 0.5, 0), (10, 1.0, 7 if b % 2 else 0)]:
                bs.put(bass(float(mtof(root + mm)), d * beat, 0.9 if s == 0 else 0.7), st(b, s), gain=0.55)
        if b in drums_on:
            for s in (0, 7, 10):
                dr.put(kick(0.9 if s == 0 else 0.7), st(b, s), gain=0.55)
            for s in (4, 12):
                dr.put(snare(0.8), st(b, s), pan=0.1, gain=0.5)
            for s in range(0, 16, 2):
                dr.put(hat(0.7 if s % 4 == 0 else 1.0, open_=(s == 14 and b % 2 == 1)), st(b, s), pan=0.25, gain=0.5)
        if b in lead_on:
            for s, m in motifs[b % 4]:
                m2 = m + (12 if (b // 4) % 2 else 0) if b >= 32 else m
                lead.put(epiano(float(mtof(m2)), 1.4 * beat, 0.8), st(b, s), pan=0.2, gain=0.09)
    # vinyl crackle
    crackle = np.zeros((2, keys.n), np.float32)
    idx = rng.integers(0, keys.n, int(total * 14))
    crackle[0, idx] = rng.uniform(-1, 1, len(idx))
    idx = rng.integers(0, keys.n, int(total * 14))
    crackle[1, idx] = rng.uniform(-1, 1, len(idx))
    crackle = hp(lp(crackle, 6000, 1), 800, 1) * 0.045
    ir = make_ir(2.2, 5000, 8)
    wet = reverb(keys.buf + lead.buf, ir, 0.4) + reverb(dr.buf, make_ir(0.9, 6000, 9), 0.18)
    keys_f = lp(keys.buf + lead.buf, 5200)
    mix = keys_f + bs.buf + dr.buf * 0.85 + wet + crackle
    finish('earthlight', mix)


# ----------------------------------------------------------------- 3. Quiet Terminal (lo-fi synth, E minor, 92 bpm)
def quiet_terminal():
    rng = np.random.default_rng(9)
    bpm = 92
    beat = 60 / bpm
    bar = 4 * beat
    step = beat / 4
    nbars = 56
    total = nbars * bar + 8
    chords = [
        [52, 55, 59, 64],  # Em
        [48, 52, 55, 60],  # C
        [43, 50, 55, 59],  # G
        [50, 54, 57, 62],  # D
    ]
    roots = [40, 36, 43, 38]
    arp_pat = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 2, 3, 1, 2]
    plucks, pads, bs, dr, blips = Bus(total), Bus(total), Bus(total), Bus(total), Bus(total)
    full = set(range(8, 24)) | set(range(32, 52))
    bass_on = full | set(range(24, 32))
    pad_on = set(range(4, 56))
    pent = [76, 79, 81, 83, 86, 88]
    for b in range(nbars):
        ch = chords[b % 4]
        for i, k in enumerate(arp_pat):
            m = ch[k] + 12
            accent = 1.0 if i % 4 == 0 else (0.7 if i % 2 == 0 else 0.5)
            fade_out = 1.0 if b < 52 else max(0.0, (56 - b) / 4)
            plucks.put(pluck(float(mtof(m)), 0.45, accent * fade_out, 1.0), b * bar + i * step,
                       pan=-0.3 + 0.6 * ((i % 8) / 7), gain=0.13)
        if b in pad_on and b % 4 == 0:
            for m in chords[b % 4] + chords[(b + 1) % 4][:0]:
                pass
        if b in pad_on and b % 2 == 0:
            for m in ch:
                pads.put(pad(float(mtof(m)), 2 * bar, 0.9, 1.2, 900), b * bar, gain=0.07 if b < 52 else 0.06)
        if b in bass_on:
            for s in (0, 3, 6, 8, 11, 14):
                bs.put(bass(float(mtof(roots[b % 4] + (12 if s in (6, 14) else 0))), 2.2 * step, 0.8, 2.0), b * bar + s * step, gain=0.55)
        if b in full:
            for s in (0, 8):
                dr.put(kick(0.85), b * bar + s * step, gain=0.5)
            if b % 4 == 3:
                dr.put(kick(0.6), b * bar + 11 * step, gain=0.5)
            for s in (4, 12):
                dr.put(clap(0.7), b * bar + s * step, pan=0.05, gain=0.5)
            for s in range(16):
                if s % 2 == 1 or s % 4 == 0:
                    dr.put(hat(1.0 if s % 4 == 2 else 0.55, open_=(s == 10 and b % 2)), b * bar + s * step, pan=0.3, gain=0.45)
        if 32 <= b < 52 and b % 2 == 1:
            for j in range(rng.integers(2, 4)):
                f = float(mtof(pent[rng.integers(len(pent))]))
                n = int(0.05 * SR)
                t = tt(n)
                s_ = np.sin(2 * np.pi * f * t) * np.hanning(n)
                blips.put(s_, b * bar + (rng.integers(0, 8) * 2) * step + j * 3 * step, pan=rng.uniform(-0.8, 0.8), gain=0.12)
    plucks.buf = echo(plucks.buf, 3 * step, 0.42, 4)
    blips.buf = echo(blips.buf, 3 * step, 0.5, 5)
    ir = make_ir(2.0, 5500, 4)
    wet = reverb(plucks.buf + pads.buf, ir, 0.38) + reverb(dr.buf, make_ir(0.8, 7000, 6), 0.15) + reverb(blips.buf, ir, 0.4)
    mix = lp(plucks.buf, 7000) + pads.buf + bs.buf + dr.buf * 0.8 + blips.buf + wet
    finish('quiet-terminal', mix)


TRACKS = {'deep-orbit': deep_orbit, 'earthlight': earthlight, 'quiet-terminal': quiet_terminal}

if __name__ == '__main__':
    todo = sys.argv[1:] or list(TRACKS)
    for name in todo:
        t0 = time.time()
        print('rendering', name, flush=True)
        TRACKS[name]()
        print(f'  done in {time.time() - t0:.0f}s', flush=True)
