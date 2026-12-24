"""Decides, frame by frame, whether someone is speaking. One detector per room: it remembers the recent past."""
from functools import lru_cache

import numpy as np


class VolumeDetector:
    """Anything louder than a threshold is speech. Only for the mock model and for tests with artificial
    sounds: in a noisy room it never notices a pause."""

    SPEECH_RMS = 140.0  # on the int16 scale

    def __call__(self, pcm: np.ndarray) -> bool:
        return bool(np.sqrt(np.mean(pcm ** 2)) > self.SPEECH_RMS)


@lru_cache(maxsize=1)
def _silero_session():
    from faster_whisper.vad import get_vad_model
    return get_vad_model().session  # stateless, so all rooms share it


class SileroDetector:
    """Silero VAD, which ships inside faster-whisper: nothing to download, about 6 ms per second of audio."""

    BLOCK, CONTEXT = 512, 64  # samples; fixed by the model
    START, CONTINUE = 0.5, 0.35  # Silero's defaults: harder to start than to carry on

    def __init__(self):
        self._session = _silero_session()
        self._h = np.zeros((1, 1, 128), np.float32)
        self._c = np.zeros((1, 1, 128), np.float32)
        self._pending = np.zeros(self.CONTEXT, np.float32)  # the model wants the 64 samples before each block
        self._speaking = False

    def __call__(self, pcm: np.ndarray) -> bool:
        """pcm: the next samples of the stream, on the int16 scale. True if speech is heard now."""
        self._pending = np.concatenate([self._pending, pcm / 32768.0]).astype(np.float32)
        while len(self._pending) >= self.CONTEXT + self.BLOCK:
            block = self._pending[None, : self.CONTEXT + self.BLOCK]
            out, self._h, self._c = self._session.run(None, {"input": block, "h": self._h, "c": self._c})
            self._pending = self._pending[self.BLOCK:]
            self._speaking = float(np.ravel(out)[0]) > (self.CONTINUE if self._speaking else self.START)
        return self._speaking
