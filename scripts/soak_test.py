"""Stream speech to one room for a long time and watch memory, latency and accuracy.

    python scripts/soak_test.py --minutes 30

Plays the evaluation clips over and over in real time, over one connection, with background noise
throughout. Writes eval/soak.json.
"""
import argparse
import asyncio
import json
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
import websockets

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from eval.bench_utils import SAMPLE_RATE, describe_hardware, load_clip_16k, summarize, wer  # noqa: E402
from scripts.streaming_replay_harness import CHUNK, free_port, start_server  # noqa: E402

PAUSE_SEC = 1.5
NOISE_RMS = 150


def server_pid(proc: subprocess.Popen, port: int) -> int:
    """In a Windows venv, python.exe is a launcher and the server is its child, so ask who owns the port."""
    if sys.platform != "win32":
        return proc.pid
    out = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True).stdout
    return next(int(line.split()[-1]) for line in out.splitlines() if line.split()[1:2] == [f"127.0.0.1:{port}"])


def memory_mb(pid: int) -> float:
    """Memory the process has reserved. Not what is in RAM: Windows moves idle memory out, which would hide a leak."""
    if sys.platform == "win32":
        command = f"(Get-Process -Id {pid}).PrivateMemorySize64"
        out = subprocess.run(["powershell", "-NoProfile", "-Command", command], capture_output=True, text=True, check=True).stdout
        return int(out) / 2**20
    status = Path(f"/proc/{pid}/status").read_text()  # shortcut: Windows and Linux only, macOS has no /proc
    return sum(int(line.split()[1]) for line in status.splitlines() if line.startswith(("RssAnon", "VmSwap"))) / 1024


async def soak(port: int, pid: int, clips: list, minutes: float) -> dict:
    rng = np.random.default_rng(0)
    finals, memory, played, updates, late, closed = [], [], [], 0, 0, set()
    async with websockets.connect(f"ws://127.0.0.1:{port}/ws?room=soak") as ws:
        await ws.recv()
        t0 = time.time()

        async def listen():
            nonlocal updates, late
            async for raw in ws:
                m = json.loads(raw)
                if m["type"] == "final":
                    closed.add(m["utt_id"])
                    finals.append({"t": time.time() - t0, "latency_ms": m["latency_ms"], "text": m["text"]})
                elif m["type"] == "streaming_update":
                    updates += 1
                    late += m["utt_id"] in closed

        async def watch_memory():
            while True:
                mb = await asyncio.to_thread(memory_mb, pid)
                memory.append({"t": time.time() - t0, "mb": round(mb, 1)})
                await asyncio.sleep(15)

        tasks = [asyncio.create_task(listen()), asyncio.create_task(watch_memory())]
        sent = 0
        while time.time() - t0 < minutes * 60:
            clip = clips[len(played) % len(clips)]
            audio = np.concatenate([clip["pcm"], np.zeros(int(PAUSE_SEC * SAMPLE_RATE), np.int16)]).astype(np.float64)
            audio = np.clip(audio + rng.normal(0, NOISE_RMS, len(audio)), -32768, 32767).astype(np.int16)
            for i in range(0, len(audio), CHUNK):
                sent += len(audio[i:i + CHUNK])
                await asyncio.sleep(max(0.0, t0 + sent / SAMPLE_RATE - time.time()))
                await ws.send(struct.pack("<d", time.time()) + audio[i:i + CHUNK].tobytes())
            played.append({"t": time.time() - t0, "truth": clip["ground_truth"]})
            if len(played) % 32 == 0:
                print(f"  {(time.time() - t0) / 60:5.1f} min  {memory[-1]['mb']} MB  finals {len(finals)}/{len(played)}", flush=True)
        await asyncio.sleep(8)
        for t in tasks:
            if t.done():
                t.result()  # a listener or watcher that crashed must fail the run
            t.cancel()

    def part(a, b):
        """Everything measured between two fractions of the run."""
        inside = [x for x in finals if a <= x["t"] / (minutes * 60) < b]
        return {"final_latency_ms": summarize([x["latency_ms"] for x in inside]),
                "memory_mb": summarize([x["mb"] for x in memory if a <= x["t"] / (minutes * 60) < b])}

    return {
        "sentences_played": len(played), "finals": len(finals), "streaming_updates": updates, "updates_after_final": late,
        "wer_percent": round(100 * wer([" ".join(p["truth"] for p in played)], [" ".join(f["text"] for f in finals)]), 1),
        "quarters": [part(q / 4, (q + 1) / 4 if q < 3 else 2) for q in range(4)],
        "memory_samples": memory, "finals_detail": finals,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--minutes", type=float, default=30)
    ap.add_argument("--profile", default="balanced", choices=["tiny", "balanced", "quality"])
    ap.add_argument("--out", default=str(ROOT / "eval" / "soak.json"))
    args = ap.parse_args()
    rec = ROOT / "eval" / "recordings"
    clips = json.loads((rec / "metadata.json").read_text(encoding="utf-8"))
    for c in clips:
        c["pcm"] = load_clip_16k(rec / c["file"])
    port = free_port()
    with open(Path(tempfile.gettempdir()) / "hearth_soak_server.log", "w", encoding="utf-8") as log:
        proc = start_server(args.profile, port, log)
        try:
            pid = server_pid(proc, port)
            if memory_mb(pid) < 100:
                raise RuntimeError(f"process {pid} is too small to hold the speech model, so it is not the server")
            result = asyncio.run(soak(port, pid, clips, args.minutes))
        finally:
            proc.terminate()
            proc.wait(timeout=10)
    result = {"command": "python scripts/soak_test.py " + " ".join(sys.argv[1:]), "minutes": args.minutes,
              "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "hardware": describe_hardware(), "profile": args.profile, **result}
    Path(args.out).write_text(json.dumps(result, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k not in ("memory_samples", "finals_detail", "hardware")}, indent=1))


if __name__ == "__main__":
    main()
