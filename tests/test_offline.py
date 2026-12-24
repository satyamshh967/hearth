"""H5: 'offline' has to be enforced inside the server process and reported from what was observed."""
import asyncio
import os
import socket
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from services.core import offline
from services.core.asr import whisper_model

REPO = Path(__file__).resolve().parent.parent


@pytest.fixture
def guard():
    was_active = offline.status()["guard_active"]
    offline.install()
    before = offline.status()["blocked_attempts"]
    yield lambda: offline.status()["blocked_attempts"] - before
    if not was_active:
        offline.uninstall()


def test_outbound_sockets_are_blocked_and_counted(guard):
    with socket.socket() as s, pytest.raises(PermissionError):
        s.connect(("93.184.216.34", 80))
    with socket.socket() as s, pytest.raises(PermissionError):
        s.connect_ex(("93.184.216.34", 80))
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s, pytest.raises(PermissionError):
        s.sendto(b"x", ("8.8.8.8", 53))
    with pytest.raises(PermissionError):
        socket.getaddrinfo("example.com", 443)
    assert guard() == 4


@pytest.mark.asyncio
async def test_asyncio_connections_are_blocked_too(guard):
    """On Windows asyncio does not go through socket.connect."""
    with pytest.raises(PermissionError):
        await asyncio.open_connection("93.184.216.34", 80)
    assert guard() == 1


@pytest.mark.asyncio
async def test_loopback_still_works(guard):
    async def hello(_, writer):
        writer.write(b"hi")
        writer.close()

    server = await asyncio.start_server(hello, "127.0.0.1", 0)
    reader, writer = await asyncio.open_connection("127.0.0.1", server.sockets[0].getsockname()[1])
    assert await reader.read() == b"hi"
    writer.close()
    server.close()
    assert guard() == 0


def test_privacy_endpoint_reports_what_the_guard_saw(guard):
    from services.core.api import main

    client = TestClient(main.app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1))
    before = client.get("/api/privacy/verify-offline").json()
    with pytest.raises(PermissionError):
        socket.create_connection(("93.184.216.34", 80), timeout=1)
    after = client.get("/api/privacy/verify-offline").json()
    assert before["guard_active"] is True
    assert after["blocked_attempts"] == before["blocked_attempts"] + 1
    offline.uninstall()
    try:
        assert client.get("/api/privacy/verify-offline").json()["guard_active"] is False
        assert client.get("/api/health").json()["offline_verified"] is False
    finally:
        offline.install()


def test_strict_offline_start_without_a_model_explains_itself_and_stays_offline(tmp_path):
    code = ("import socket\nseen = []\n"
            "def c(self, a):\n    seen.append(a)\n    raise OSError('outer guard')\n"
            "socket.socket.connect = c\n"
            "try:\n    import services.core.api.main\nexcept Exception as e:\n    print('FAILED:', e)\nprint('ATTEMPTS', len(seen))\n")
    env = dict(os.environ, HEARTH_OFFLINE="1", HEARTH_MOCK_ASR="false", HF_HOME=str(tmp_path / "hf"),
               HEARTH_DATA_DIR=str(tmp_path / "d"))
    r = subprocess.run([sys.executable, "-c", code], cwd=REPO, env=env, capture_output=True, text=True, timeout=60)
    assert "not on this computer" in r.stdout, r.stdout + r.stderr
    assert "ATTEMPTS 0" in r.stdout


@pytest.mark.parametrize("cached", [True, False])
def test_model_is_loaded_from_disk_first(monkeypatch, cached):
    from huggingface_hub.errors import LocalEntryNotFoundError

    calls = []

    def fake_init(self, size, local_files_only=False, **kw):
        calls.append(local_files_only)
        if local_files_only and not cached:
            raise LocalEntryNotFoundError("nope")

    monkeypatch.delenv("HEARTH_OFFLINE", raising=False)
    monkeypatch.setattr(whisper_model._WhisperModel, "__init__", fake_init)
    whisper_model.WhisperModel("base")
    assert calls == ([True] if cached else [True, False])


def test_launcher_passes_offline_to_the_server_process():
    from scripts.launch_hearth import server_env

    env = server_env(profile="tiny", strict_offline=True)
    assert env["HEARTH_OFFLINE"] == "1" and env["HEARTH_PROFILE"] == "tiny"
    assert "HEARTH_OFFLINE" not in server_env(profile="tiny", strict_offline=False)


def test_launcher_checks_the_server_at_an_address_that_can_be_opened():
    """0.0.0.0 means 'listen everywhere'; it is not an address to connect to on Windows."""
    from scripts.launch_hearth import browser_host

    assert browser_host("0.0.0.0") == "127.0.0.1"
    assert browser_host("192.168.1.20") == "192.168.1.20"


def test_launcher_notices_that_the_server_has_stopped():
    from scripts.launch_hearth import wait_for_server

    dead = subprocess.Popen([sys.executable, "-c", "raise SystemExit(3)"])
    dead.wait()
    assert wait_for_server("http://127.0.0.1:9/", dead) is False
