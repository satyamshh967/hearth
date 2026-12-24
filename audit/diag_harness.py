"""Diagnostic copy of scripts/streaming_replay_harness.py logic: logs every message per clip.
Run from repo root with the server on :8000: python audit/diag_harness.py"""
import asyncio, json, struct, time, sys, glob
from pathlib import Path
import numpy as np, websockets
sys.path.insert(0, ".")
from scripts.streaming_replay_harness import load_clip_16k

async def main():
    meta = {m["file"]: m["ground_truth"] for m in json.load(open("eval/recordings/metadata.json"))}
    clips = sorted(glob.glob("eval/recordings/clip_*.wav"))[:4]
    async with websockets.connect("ws://127.0.0.1:8000/ws?room=DIAG-%d" % (time.time() % 1e5)) as ws:
        await ws.recv()
        for clip in clips:
            s = load_clip_16k(clip)
            # first sample above the server's VAD threshold (rms of 100 ms frame > 140)
            frames = [s[i:i + 1600] for i in range(0, len(s), 1600)]
            onset = next(i for i, f in enumerate(frames) if np.sqrt(np.mean(f.astype(np.float64) ** 2)) > 140) * 0.1
            print(f"\n== {Path(clip).name}  GT: {meta[Path(clip).name]!r}  speech onset in file: {onset:.1f}s")
            t0 = time.time()
            # drain anything already queued BEFORE this clip's first frame
            stale = []
            while True:
                try:
                    stale.append(json.loads(await asyncio.wait_for(ws.recv(), 0.01)))
                except asyncio.TimeoutError:
                    break
            for m in stale:
                print(f"   STALE (queued before clip start) type={m['type']} text={(m.get('text') or m.get('committed_source') or '')[:50]!r}")
            async def listen():
                while True:
                    m = json.loads(await ws.recv()); dt = (time.time() - t0) * 1000
                    if m["type"] in ("streaming_update", "final"):
                        txt = m.get("text") if m["type"] == "final" else f"{m['committed_source']} | {m['tentative_source']}"
                        print(f"   +{dt:7.1f} ms {m['type']:16s} utt={m['utt_id']} {txt[:60]!r}")
            lt = asyncio.create_task(listen())
            for f in frames:
                await ws.send(struct.pack("<d", time.time()) + f.tobytes()); await asyncio.sleep(0.095)
            for _ in range(5):
                await ws.send(struct.pack("<d", time.time()) + np.zeros(1600, np.int16).tobytes()); await asyncio.sleep(0.095)
            print(f"   +{(time.time()-t0)*1000:7.1f} ms -- harness sent last silence frame (5 x 95 ms = 475 ms < 500 ms endpoint)")
            await asyncio.sleep(3.0)
            lt.cancel()
            try: await lt
            except BaseException: pass

asyncio.run(main())
