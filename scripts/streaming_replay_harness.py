"""
Streaming latency benchmark.

Starts its own server (temporary data dir, spare port), then streams each evaluation clip
at real-time speed over the real WebSocket, one fresh connection and room per clip.

  python scripts/streaming_replay_harness.py --runs 5

Definitions (all on this machine's clock; client and server are the same machine):
  time to first word    speech onset in the audio -> first message containing any word
  time to first commit  speech onset in the audio -> first message containing a committed word
  final caption         end of speech in the audio -> last final caption for the clip
                        (includes the server's 500 ms end-of-speech silence wait)
Measured up to the WebSocket client. Microphone, browser and rendering time are not included.
"""

import argparse
import asyncio
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import numpy as np
import websockets

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from eval.bench_utils import (  # noqa: E402
    SAMPLE_RATE, describe_hardware, load_clip_16k, measure_clip, speech_bounds, summarize, wer,
)

CHUNK = 640  # 40 ms, the chunk size the web app sends
TRAILING_SILENCE_SEC = 1.0
QUIET_SEC = 3.0  # stop listening once a final has arrived and nothing followed for this long
TIMEOUT_SEC = 30.0


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_server(profile: str, port: int, log) -> subprocess.Popen:
    env = dict(os.environ, HEARTH_PROFILE=profile, HEARTH_DATA_DIR=tempfile.mkdtemp(prefix="hearth-bench-"))
    env.pop("HEARTH_MOCK_ASR", None)
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "services.core.api.main:app", "--port", str(port), "--log-level", "warning"],
        cwd=ROOT, env=env, stdout=log, stderr=log)
    for _ in range(240):
        if proc.poll() is not None:
            raise RuntimeError(f"server exited with code {proc.returncode}; see {log.name}")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=1) as r:
                if json.load(r).get("asr_provider") != "faster_whisper":
                    raise RuntimeError("server is not running the real ASR model")
                return proc
        except OSError:
            time.sleep(0.5)
    proc.kill()
    raise RuntimeError("server did not become ready")


async def replay_clip(port: int, room: str, samples: np.ndarray) -> dict:
    onset, offset = speech_bounds(samples)
    padded = np.concatenate([samples, np.zeros(int(TRAILING_SILENCE_SEC * SAMPLE_RATE), np.int16)])
    events = []
    async with websockets.connect(f"ws://127.0.0.1:{port}/ws?room={room}") as ws:
        await ws.recv()  # initial status

        async def listen():
            async for raw in ws:
                events.append((time.time(), json.loads(raw)))

        listener = asyncio.create_task(listen())
        t0 = time.time()
        for i in range(0, len(padded), CHUNK):
            # A microphone delivers a chunk when its last sample has been recorded.
            await asyncio.sleep(max(0.0, t0 + (i + CHUNK) / SAMPLE_RATE - time.time()))
            await ws.send(struct.pack("<d", time.time()) + padded[i:i + CHUNK].tobytes())
        deadline = time.time() + TIMEOUT_SEC
        while time.time() < deadline:
            if any(m["type"] == "final" for _, m in events) and time.time() - events[-1][0] > QUIET_SEC:
                break
            await asyncio.sleep(0.05)
        listener.cancel()
    return measure_clip(events, onset_wall=t0 + onset, offset_wall=t0 + offset)


async def benchmark(port: int, clips: list, runs: int) -> list:
    rows = []
    for run in range(1, runs + 1):
        for item in clips:
            r = await replay_clip(port, f"bench-{run}-{item['id']}", item["samples"])
            rows.append({"run": run, "clip": item["file"], **r})
            print(f"  run {run} {item['file']}  first={r['ttfw_ms']}  commit={r['first_commit_ms']}  "
                  f"final={r['final_ms']}  finals={r['finals']}  {r['transcript'][:70]!r}", flush=True)
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--profile", default="balanced", choices=["tiny", "balanced", "quality"])
    ap.add_argument("--clips", type=int, default=16, help="use only the first N clips")
    ap.add_argument("--out", default=str(ROOT / "eval" / "latency.json"))
    args = ap.parse_args()

    rec = ROOT / "eval" / "recordings"
    clips = json.loads((rec / "metadata.json").read_text(encoding="utf-8"))[: args.clips]
    for c in clips:
        c["samples"] = load_clip_16k(rec / c["file"])

    port = free_port()
    with open(Path(tempfile.gettempdir()) / "hearth_bench_server.log", "w", encoding="utf-8") as log:
        proc = start_server(args.profile, port, log)
        try:
            rows = asyncio.run(benchmark(port, clips, args.runs))
        finally:
            proc.terminate()
            proc.wait(timeout=10)

    truth = {c["file"]: c["ground_truth"] for c in clips}
    metrics = {"time_to_first_word_ms": "ttfw_ms", "time_to_first_commit_ms": "first_commit_ms",
               "final_caption_after_speech_ms": "final_ms"}
    summary = {}
    for name, key in metrics.items():
        per_run = [summarize([r[key] for r in rows if r["run"] == n]).get("median") for n in range(1, args.runs + 1)]
        summary[name] = {**summarize([r[key] for r in rows]), "median_of_each_run": per_run}
    development = {c["file"] for c in clips[:8]}  # used while developing; the rest are held out

    def run_wer(keep):
        each = []
        for n in range(1, args.runs + 1):
            mine = [r for r in rows if r["run"] == n and keep(r["clip"])]
            if mine:
                each.append(round(100 * wer([truth[r["clip"]] for r in mine], [r["transcript"] for r in mine]), 1))
        return {"median": float(np.median(each)), "each_run": each} if each else None

    result = {
        "command": "python scripts/streaming_replay_harness.py " + " ".join(sys.argv[1:]),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "hardware": describe_hardware(),
        "profile": args.profile,
        "audio": "synthetic: 16 clips, one Windows text-to-speech voice (see docs/benchmarks.md)",
        "runs": args.runs, "clips": len(clips),
        "latency": summary,
        "streaming_wer_percent": {"development_clips_1_to_8": run_wer(lambda c: c in development),
                                  "held_out_clips_9_to_16": run_wer(lambda c: c not in development)},
        "updates_after_final": sum(r["late_updates"] for r in rows),
        "rows": rows,
    }
    Path(args.out).write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: result[k] for k in ("latency", "streaming_wer_percent", "updates_after_final")}, indent=2))
    print("Saved", args.out)


if __name__ == "__main__":
    main()
