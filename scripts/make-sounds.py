"""Makes the Amta notification sounds in public/sounds. Needs ffmpeg. Run: python scripts/make-sounds.py"""
import math
import struct
import subprocess

RATE = 44100
# Each note: start in seconds, pitch in Hz, loudness, seconds until it has faded out.
SOUNDS = {
    # "Am-ta": a short low tap, then a long high one.
    "amta-reminder": [(0.00, 659.25, 0.7, 0.6), (0.15, 987.77, 1.0, 1.3)],
    # Three quick climbing taps, played twice, the second time higher.
    "amta-urgent": [
        (start + repeat, pitch * lift, loudness, 0.55)
        for repeat, lift in ((0.0, 1.0), (0.55, 1.1225))
        for start, pitch, loudness in ((0.0, 783.99, 0.8), (0.1, 987.77, 0.9), (0.2, 1174.66, 1.0))
    ],
    # Four soft taps that settle downwards.
    "amta-summary": [
        (0.00, 987.77, 0.6, 1.0), (0.18, 783.99, 0.7, 1.1), (0.36, 659.25, 0.8, 1.3), (0.60, 493.88, 0.9, 1.8),
    ],
}
# Overtones of a wooden marimba bar: pitch ratio, loudness, how much faster it fades.
PARTIALS = [(1.0, 1.0, 1.0), (2.0, 0.12, 1.5), (3.93, 0.28, 4.0), (9.2, 0.06, 9.0)]


def render(notes):
    length = max(start + fade for start, _, _, fade in notes)
    samples = [0.0] * int(length * RATE)
    for start, pitch, loudness, fade in notes:
        first = int(start * RATE)
        for i in range(min(int(fade * RATE), len(samples) - first)):
            t = i / RATE
            attack = min(1.0, t / 0.006)
            release = min(1.0, (fade - t) / 0.05)
            samples[first + i] += loudness * attack * release * sum(
                level * math.exp(-5.0 * speed * t / fade) * math.sin(2 * math.pi * pitch * ratio * t)
                for ratio, level, speed in PARTIALS
            )
    peak = max(abs(s) for s in samples)
    return struct.pack(f"<{len(samples)}h", *(int(s / peak * 0.8 * 32767) for s in samples))


for name, notes in SOUNDS.items():
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-",
         "-b:a", "128k", "-metadata", f"title={name.replace('-', ' ').title()}", f"public/sounds/{name}.mp3"],
        input=render(notes), check=True,
    )
