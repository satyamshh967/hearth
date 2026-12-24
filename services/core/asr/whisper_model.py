"""faster-whisper's model with a shorter encoder window.

Whisper pads every input to 30 s, and on a CPU almost all of the time goes into encoding that
padding. Live captions decode a few seconds of audio every step, so encode only what holds audio.
Measured effect: docs/benchmarks.md. Whisper was trained on 30 s inputs, so the window is never
made shorter than 10 s.
"""
import logging

import numpy as np
from .. import offline  # before faster_whisper: sets the Hugging Face offline switches it reads
from faster_whisper import WhisperModel as _WhisperModel
from huggingface_hub.errors import LocalEntryNotFoundError

logger = logging.getLogger(__name__)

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
    def __init__(self, model_size, **kwargs):
        # Look on disk first: by default faster-whisper contacts Hugging Face on every start,
        # even when the model is already downloaded.
        try:
            super().__init__(model_size, local_files_only=True, **kwargs)
        except LocalEntryNotFoundError as exc:
            if offline.STRICT:
                raise RuntimeError(f"The speech model '{model_size}' is not on this computer. Start Hearth once "
                                   "without --offline, while connected, to download it.") from exc
            logger.warning(f"First run: downloading the speech model '{model_size}' from Hugging Face")
            super().__init__(model_size, **kwargs)

    def encode(self, features):
        return super().encode(np.ascontiguousarray(trim_padding(features)))
