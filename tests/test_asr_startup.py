"""C5: a missing/broken ASR model must fail loudly, never silently swap in the canned mock transcript."""
import os
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

from services.core.asr import faster_whisper_provider, streaming_engine
from services.core.asr.mock_provider import MockASRProvider
from services.core.config import load_config

REPO = Path(__file__).resolve().parent.parent


def _broken_model(*args, **kwargs):
    raise OSError("model files not found")


def test_real_mode_model_failure_raises_instead_of_falling_back_to_mock(monkeypatch):
    from services.core.api.main import build_asr_provider

    monkeypatch.setattr(faster_whisper_provider, "WhisperModel", _broken_model)
    with pytest.raises(Exception, match="model files not found"):
        build_asr_provider(load_config("tiny"), use_mock=False)


def test_mock_is_only_used_when_explicitly_requested():
    from services.core.api.main import build_asr_provider

    assert isinstance(build_asr_provider(load_config("tiny"), use_mock=True), MockASRProvider)


def test_streaming_engine_model_failure_raises(monkeypatch):
    monkeypatch.setattr(streaming_engine, "WhisperModel", _broken_model)
    with pytest.raises(RuntimeError, match="model files not found"):
        streaming_engine.StreamingASREngine(model_size="tiny")


def test_importing_app_in_mock_mode_makes_no_network_calls(tmp_path):
    """Previously the streaming engine always loaded Whisper, downloading it from Hugging Face on import."""
    code = textwrap.dedent("""
        import socket
        attempts = []
        def guard(self, addr):
            attempts.append(addr)
            raise OSError("blocked")
        socket.socket.connect = guard
        import services.core.api.main
        print("ATTEMPTS", len(attempts))
    """)
    env = dict(os.environ, HEARTH_MOCK_ASR="true", HF_HOME=str(tmp_path / "hf"), HEARTH_DATA_DIR=str(tmp_path / "data"))
    out = subprocess.run([sys.executable, "-c", code], cwd=REPO, env=env, capture_output=True, text=True, timeout=120)
    assert "ATTEMPTS 0" in out.stdout, out.stdout + out.stderr


def test_health_reports_which_asr_is_running():
    from fastapi.testclient import TestClient
    from services.core.api import main

    body = TestClient(main.app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1)).get("/api/health").json()
    assert body["asr_provider"] == "mock"
