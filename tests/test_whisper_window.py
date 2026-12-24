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


def test_audio_is_not_encoded_twice_when_the_language_is_detected(monkeypatch):
    """faster-whisper encodes once to detect the language and again to decode the same audio."""
    from services.core.asr import whisper_model

    encoded, detected = [], []
    base = whisper_model._WhisperModel
    monkeypatch.setattr(base, "encode", lambda self, f: encoded.append(f.shape) or len(encoded))
    monkeypatch.setattr(base, "detect_language", lambda self, audio, features, **_: detected.append(self.encode(features)))
    model = whisper_model.WhisperModel.__new__(whisper_model.WhisperModel)

    features = padded_features(2.01)  # 201 frames; faster-whisper decodes only the first 200
    model.detect_language(features=features[:, :201])
    decoding_input = features[:, :200]
    assert model.encode(decoding_input) == detected[0] == 1
    assert model.encode(padded_features(3)) == 2, "other audio is encoded afresh"
