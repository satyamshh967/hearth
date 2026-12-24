"""faster-whisper's model with a shorter encoder window.

Whisper pads every input to 30 s, and on a CPU almost all of the time goes into encoding that
padding. Live captions decode a few seconds of audio every step, so encode only what holds audio.
Measured effect: docs/benchmarks.md. Whisper was trained on 30 s inputs, so the window is never
made shorter than 10 s.
"""
import numpy as np
from faster_whisper import WhisperModel as _WhisperModel

MEL_FRAMES_PER_SEC = 100
MIN_WINDOW_SEC = 10
WINDOW_STEP_SEC = 5
MARGIN_SEC = 1


def trim_padding(features: np.ndarray) -> np.ndarray:
    """Cut the all-zero padding faster-whisper appended after the audio, keeping a margin."""
    used = np.flatnonzero(features.reshape(-1, features.shape[-1]).any(axis=0))
    audio_sec = (used[-1] + 1) / MEL_FRAMES_PER_SEC if len(used) else 0
    steps = int(np.ceil((audio_sec + MARGIN_SEC) / WINDOW_STEP_SEC))
    window = max(MIN_WINDOW_SEC, steps * WINDOW_STEP_SEC) * MEL_FRAMES_PER_SEC
    return features[..., :window]


class WhisperModel(_WhisperModel):
    def encode(self, features):
        return super().encode(np.ascontiguousarray(trim_padding(features)))
