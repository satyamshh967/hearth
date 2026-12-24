"""A pause must be noticed in a noisy room, and noise must not be transcribed.

Uses the real Silero model, which ships inside faster-whisper, on the evaluation clips."""
import asyncio

import numpy as np
import pytest

from eval.bench_utils import load_clip_16k
from scripts.edge_cases import at_rms, pcm, sounds_without_speech
from services.core.asr.voice_detector import SileroDetector, VolumeDetector

from .fakes import frames
from .test_ws_streaming import FakeSocket, server, until  # noqa: F401  (fixture)

SR = 16000


def clip(n):
    return load_clip_16k(f"eval/recordings/clip_{n:02d}.wav").astype(np.float64)


def heard(detector, audio):
    chunks = np.frombuffer(pcm(audio).tobytes(), np.int16).astype(np.float32)
    return [detector(chunks[i:i + 640]) for i in range(0, len(chunks), 640)]


@pytest.mark.parametrize("name", sounds_without_speech())
def test_noise_and_music_are_not_speech(name):
    assert not any(heard(SileroDetector(), sounds_without_speech()[name]))


@pytest.mark.parametrize("gain_db", [0, -30])
def test_speech_is_heard_even_when_quiet(gain_db):
    assert np.mean(heard(SileroDetector(), clip(4) * 10 ** (gain_db / 20))) > 0.6


def test_detector_does_not_change_the_audio_it_is_given():
    chunk = np.full(640, 1000, np.float32)
    SileroDetector()(chunk)
    assert (chunk == 1000).all()


async def play(server, make_detector, audio):  # noqa: F811
    server.make_voice_detector = make_detector
    sock = FakeSocket()
    task = asyncio.create_task(server.handle_websocket(sock, "R"))
    for f in frames(pcm(audio) / 32768):
        sock.inbox.put_nowait({"type": "websocket.receive", "bytes": f})
    await until(lambda: sock.inbox.empty() and not server._tasks)
    task.cancel()
    return sock


@pytest.mark.asyncio
async def test_a_sentence_ends_although_the_fan_keeps_running(server):  # noqa: F811
    speech = clip(4)
    fan = at_rms(np.random.default_rng(0).standard_normal(len(speech) + 6 * SR), 400)
    fan[: len(speech)] += speech
    sock = await play(server, SileroDetector, fan)
    assert len(sock.of("final")) == 1
    assert server.states["R"].utterance is None


@pytest.mark.asyncio
async def test_a_noisy_room_costs_no_model_time(server):  # noqa: F811
    await play(server, SileroDetector, sounds_without_speech()["white noise, loud"])
    assert server.streaming_engine.model.calls == 0


def test_the_app_uses_the_voice_detector_with_a_real_model():
    from services.core.api import main
    assert main.voice_detector_for(use_mock=False) is SileroDetector
    assert main.voice_detector_for(use_mock=True) is VolumeDetector
