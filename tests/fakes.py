"""A deterministic stand-in for Whisper, so streaming logic can be tested exactly and without weights.
Word k is a 0.3 s tone at 200 + 100*k Hz. The fake model 'hears' the tones in whatever audio it is given,
with timestamps relative to that audio (as Whisper does). A tone cut short is misheard as 'frag'."""
import time
from types import SimpleNamespace

import numpy as np

SR = 16000


def word(k, sec=0.3):
    t = np.arange(int(SR * sec)) / SR
    return (0.3 * np.sin(2 * np.pi * (200 + 100 * k) * t)).astype(np.float32)


def silence(sec):
    return np.zeros(int(SR * sec), np.float32)


def speech(ks, gap=0.1):
    return np.concatenate([np.concatenate([word(k), silence(gap)]) for k in ks])


def text(ks):
    return " ".join(f"w{k}" for k in ks)


def frames(audio, ms=40):
    """int16 PCM frames as the web app sends them."""
    pcm = (audio * 32767).astype(np.int16)
    n = SR * ms // 1000
    return [pcm[i:i + n].tobytes() for i in range(0, len(pcm), n)]


class FakeWhisper:
    def __init__(self, delay=0.0):
        self.delay = delay
        self.longest_audio = 0.0
        self.calls = 0
        self.languages_asked = []
        self.prompts = []

    def transcribe(self, audio, language=None, initial_prompt=None, **_):
        self.calls += 1
        self.prompts.append(initial_prompt or "")
        self.languages_asked.append(language)
        self.longest_audio = max(self.longest_audio, len(audio) / SR)
        time.sleep(self.delay)
        n = SR // 100
        voiced = np.sqrt((audio[: len(audio) // n * n].reshape(-1, n) ** 2).mean(axis=1)) > 0.05
        edges = np.flatnonzero(np.diff(np.concatenate([[0], voiced.astype(int), [0]])))
        words = []
        for a, b in edges.reshape(-1, 2):
            if (b - a) < 25:
                w = "frag"
            else:
                seg = audio[a * n:b * n]
                w = f"w{round((np.abs(np.fft.rfft(seg)).argmax() * SR / len(seg) - 200) / 100)}"
            words.append(SimpleNamespace(word=" " + w, start=a / 100, end=b / 100, probability=0.8))
        return iter([SimpleNamespace(words=words)] if words else []), SimpleNamespace(language="en", language_probability=0.95)
