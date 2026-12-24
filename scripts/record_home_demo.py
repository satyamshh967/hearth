"""Records the run that the home page replays: python scripts/record_home_demo.py

Streams apps/web/demo/scene.wav (two computer voices) through a real server at speaking speed and writes down every
caption update and its time to apps/web/src/replay.json. Nothing in that file is written by hand.
"""
import asyncio
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
import wave
from pathlib import Path

import numpy as np
import websockets

ROOT = Path(__file__).resolve().parents[1]
PORT = 8323
CHUNK = 640  # 40 ms, like the web page


async def play(audio: np.ndarray) -> list:
    events = []
    async with websockets.connect(f"ws://127.0.0.1:{PORT}/ws?room=DEMO&role=all") as ws:
        start = time.time()

        async def listen():
            async for raw in ws:
                events.append((round(time.time() - start, 2), json.loads(raw)))

        listener = asyncio.create_task(listen())
        for i in range(0, len(audio) - CHUNK, CHUNK):
            await ws.send(np.float64(time.time()).tobytes() + audio[i : i + CHUNK].tobytes())
            await asyncio.sleep(max(0, start + (i + CHUNK) / 16000 - time.time()))
        await asyncio.sleep(2)
        listener.cancel()
    return events


def loudness(audio: np.ndarray) -> str:
    """Ten digits a second, 0 (silent) to 9 (loud), for the speaker grille."""
    digits = ""
    for i in range(0, len(audio), 1600):
        rms = np.sqrt(np.mean((audio[i : i + 1600] / 32768.0) ** 2) + 1e-12)
        digits += str(round(9 * min(1, max(0, (20 * np.log10(rms) + 50) / 38))))
    return digits


def main():
    with wave.open(str(ROOT / "apps/web/demo/scene.wav")) as f:
        audio = np.concatenate([np.frombuffer(f.readframes(f.getnframes()), np.int16), np.zeros(32000, np.int16)])
    env = {**os.environ, "HEARTH_DATA_DIR": tempfile.mkdtemp(), "HEARTH_PROFILE": "balanced", "HEARTH_MOCK_ASR": "false"}
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "services.core.api.main:app", "--port", str(PORT), "--log-level", "warning"],
        cwd=ROOT, env=env,
    )
    try:
        base = f"http://127.0.0.1:{PORT}/api"
        for _ in range(200):
            try:
                urllib.request.urlopen(f"{base}/health", timeout=2)
                break
            except OSError:
                time.sleep(0.3)
        urllib.request.urlopen(
            urllib.request.Request(f"{base}/profiles/active", b'{"profile_id":"family"}', {"Content-Type": "application/json"})
        )
        messages = asyncio.run(play(audio))
    finally:
        server.terminate()

    events = [
        [t, m.get("committed_source", m.get("text", "")), m.get("tentative_source", ""), m["type"] == "final"]
        for t, m in messages if m["type"] in ("streaming_update", "final")
    ]
    replies = [m["replies"] for _, m in messages if m["type"] == "suggestions"][-1]
    out = ROOT / "apps/web/src/replay.json"
    data = {"levels": loudness(audio), "events": events, "replies": replies}
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(events)} updates written to {out}")


if __name__ == "__main__":
    main()
