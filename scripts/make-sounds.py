"""Makes the Amta notification sounds in public/sounds. Needs ffmpeg. Run: python scripts/make-sounds.py"""
import math
import struct
import subprocess

RATE = 44100
# Each note: start in seconds, pitch in Hz, loudness, seconds until it has faded out.
SOUNDS = {
    # Three soft rising bells.
    "amta-reminder": [(0.00, 587.33, 0.8, 1.1), (0.16, 739.99, 0.8, 1.1), (0.32, 880.00, 1.0, 1.6)],
    # The same bells, higher and played twice.
    "amta-urgent": [
        (start + repeat, pitch, 1.0, 0.7)
        for repeat in (0.0, 0.62)
        for start, pitch in ((0.0, 880.00), (0.12, 1108.73), (0.24, 1318.51))
    ],
    # Two low, slow bells.
    "amta-summary": [(0.00, 440.00, 0.8, 1.6), (0.34, 293.66, 0.9, 2.0)],
}
# Overtones of a small bell: pitch ratio, loudness, how much faster it fades.
PARTIALS = [(1.0, 1.0, 1.0), (2.0, 0.35, 1.8), (3.01, 0.14, 2.8), (5.4, 0.05, 5.0)]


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
