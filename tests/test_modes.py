"""H6/M5/M6: translation says only what it knows, in every mode, and reported latency means what it says."""
import asyncio
import json
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from services.core.packs.manager import LanguagePackManager
from services.core.translation.streaming_translator import StreamingTranslator

from .fakes import silence, speech
from .test_ws_streaming import converse, server  # noqa: F401  (fixture)


@pytest.mark.parametrize("sentence, spanish", [
    ("Did you take your medicine?", "¿tomaste tu medicina?"),
    ("Please take no medicine with water", ""),  # word-by-word swaps would read as a real translation
])
def test_only_whole_known_phrases_are_translated(sentence, spanish):
    assert StreamingTranslator().translate_text(sentence, "en", "es") == spanish


@pytest.mark.asyncio
@pytest.mark.parametrize("mode, target, known, unknown", [
    ("captions", "es", "", ""),
    ("listening", "es", "uno dos", ""),
    ("conversation", "es", "uno dos", ""),
    ("text_only", "es", "uno dos", ""),
    ("listening", "en", "w1 w2", "w3 w4"),  # Whisper itself translates into English
])
async def test_translation_in_each_mode(server, mode, target, known, unknown):  # noqa: F811
    server.translator.instant_phrasebook[("en", "es")] = {"w1 w2": "uno dos"}
    state = server.get_or_create_state("R")
    for m in ({"type": "set_mode", "mode": mode}, {"type": "set_language_pair", "source_lang": "auto", "target_lang": target}):
        await server._process_json_message(None, state, json.dumps(m))
    audio = np.concatenate([speech([1, 2]), silence(0.6), speech([3, 4]), silence(0.6)])
    sock, task = await converse(server, audio, finals=2)
    assert [f["text"] for f in sock.of("final")] == ["w1 w2", "w3 w4"]
    assert [f["translated_text"] for f in sock.of("final")] == [known, unknown]
    assert {f["task"] for f in sock.of("final")} == {"translate" if (mode, target) == ("listening", "en") else "transcribe"}
    task.cancel()


@pytest.mark.asyncio
async def test_latency_is_measured_from_the_speech_not_from_the_start_of_the_sentence(server):  # noqa: F811
    t0 = time.time()
    spoken = speech(range(8))  # 3.2 s, last sound at 3.1 s
    sock, task = await converse(server, np.concatenate([spoken, silence(0.6)]), finals=1, speed=1)
    final = sock.of("final")[0]
    assert 400 <= final["latency_ms"] <= 1500, "0.5 s to notice the pause, plus the decode"
    updates = sock.of("streaming_update")
    assert updates
    for u in updates:
        assert 1.0 <= u["t_audio"] - t0 <= 3.9
    assert updates[-1]["t_audio"] - updates[0]["t_audio"] > 1.0, "it follows the newest audio heard"
    task.cancel()


def test_a_fresh_install_claims_no_language_packs(tmp_path):
    packs = LanguagePackManager(packs_dir=str(tmp_path / "packs"))
    assert packs.list_packs() == [] and packs.get_installed_languages() == []


def test_the_simulated_installer_and_calibration_are_gone():
    from services.core.api import main

    client = TestClient(main.app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1))
    assert client.post("/api/packs/install/pack-fr").status_code in (404, 405)
    assert "measured_rtf" not in client.get("/api/calibrate").text
