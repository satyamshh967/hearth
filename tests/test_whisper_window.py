"""Whisper pads everything to 30 s; encoding only the part that holds audio is what makes live captions feasible on a CPU."""
import numpy as np
import pytest

from services.core.asr.whisper_model import MEL_FRAMES_PER_SEC, trim_padding


def padded_features(sec):
    f = np.zeros((80, 3000), np.float32)
    f[:, : int(sec * MEL_FRAMES_PER_SEC)] = 0.5
    return f


@pytest.mark.parametrize("audio_sec, window_sec", [(1, 10), (8.9, 10), (9.5, 15), (13, 15), (14.5, 20), (29.5, 30), (30, 30)])
def test_window_always_covers_the_audio_with_a_margin(audio_sec, window_sec):
    assert trim_padding(padded_features(audio_sec)).shape == (80, window_sec * MEL_FRAMES_PER_SEC)


def test_batched_features_and_pure_padding():
    assert trim_padding(np.stack([padded_features(2), padded_features(12)])).shape == (2, 80, 1500)
    assert trim_padding(np.zeros((80, 3000), np.float32)).shape == (80, 1000)
