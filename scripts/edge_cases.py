"""Difficult audio against the real speech model, through the real server.

    python scripts/edge_cases.py

Prints what was captioned for each case, and exits with an error if sound without speech produced words.
"""
import asyncio
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import websockets

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from eval.bench_utils import SAMPLE_RATE, load_clip_16k, wer  # noqa: E402
from scripts.streaming_replay_harness import free_port, replay_clip, start_server  # noqa: E402

RNG = np.random.default_rng(0)
SECONDS = 8


def pcm(x):
    return np.clip(x, -32768, 32767).astype(np.int16)


def at_rms(x, rms):
    return x * rms / np.sqrt(np.mean(np.square(x, dtype=np.float64)))


def sounds_without_speech():
    n = SECONDS * SAMPLE_RATE
    t = np.arange(n) / SAMPLE_RATE
    white = RNG.standard_normal(n)
    spectrum = np.fft.rfft(RNG.standard_normal(n))
    pink = np.fft.irfft(spectrum / np.sqrt(np.arange(len(spectrum)) + 1), n)
    clicks = np.zeros(n)
    for start in RNG.integers(0, n - 400, 40):
        clicks[start:start + 400] += RNG.standard_normal(400) * np.exp(-np.arange(400) / 60)
    chords = sum(np.sin(2 * np.pi * f * t) for f in (262, 330, 392)) * (0.6 + 0.4 * np.sin(2 * np.pi * 2 * t))
    return {
        "white noise, faint": at_rms(white, 200), "white noise, loud": at_rms(white, 2000),
        "pink noise (fan, traffic)": at_rms(pink, 800), "mains hum": at_rms(np.sin(2 * np.pi * 50 * t), 1000),
        "clicks (cutlery, keyboard)": at_rms(clicks, 600), "sustained chord (music)": at_rms(chords, 1500),
    }


def speech_cases(clips):
    a, b, c = clips[1], clips[3], clips[4]
    n = max(len(a["pcm"]), len(b["pcm"]))
    mix = np.pad(a["pcm"].astype(float), (0, n - len(a["pcm"]))) + np.pad(b["pcm"].astype(float), (0, n - len(b["pcm"])))
    speech = c["pcm"].astype(float)
    noise = RNG.standard_normal(len(speech))
    rms = np.sqrt(np.mean(speech ** 2))
    return {
        "clean": (speech, c["ground_truth"]),
        "noise 10 dB below speech": (speech + at_rms(noise, rms / 10 ** 0.5), c["ground_truth"]),
        "very quiet voice (-30 dB)": (speech * 10 ** (-30 / 20), c["ground_truth"]),
        "two people at once": (mix, f'{a["ground_truth"]} | {b["ground_truth"]}'),
    }


async def drop_and_return(port, clip):
    """Lose the connection in the middle of a sentence and come back to the same room."""
    half = len(clip["pcm"]) // 2
    url = f"ws://127.0.0.1:{port}/ws?room=drop"
    async with websockets.connect(url) as ws:
        session = json.loads(await ws.recv())["session_id"]
        for i in range(0, half, 640):
            await ws.send(clip["pcm"][i:i + 640].tobytes())
        ws.transport.abort()  # no closing handshake, like Wi-Fi dropping
    async with websockets.connect(url) as ws:
        again = json.loads(await ws.recv())["session_id"]
    r = await replay_clip(port, "drop", clip["pcm"])
    return session == again, r["transcript"]


async def run(port, clips):
    quiet, spoken = sounds_without_speech(), speech_cases(clips)
    names = [*quiet, *spoken]
    audio = [*quiet.values(), *(a for a, _ in spoken.values())]
    results = {}
    for i in range(0, len(names), 4):  # a few rooms at a time; this checks words, not speed
        batch = names[i:i + 4]
        done = await asyncio.gather(*(replay_clip(port, f"edge-{i + k}", pcm(audio[i + k])) for k in range(len(batch))))
        results.update(zip(batch, (r["transcript"] for r in done)))
    print("\nSound without speech (nothing should be captioned)")
    invented = 0
    for name in quiet:
        invented += bool(results[name])
        print(f"  {'WORDS INVENTED' if results[name] else 'ok':15s} {name}: {results[name]!r}")
    print("\nDifficult speech")
    for name, (_, truth) in spoken.items():
        score = "" if "|" in truth else f"WER {100 * wer([truth], [results[name]]):.0f}%  "
        print(f"  {name}: {score}{results[name]!r}")
    same, text = await drop_and_return(port, clips[5])
    print(f"\nConnection lost mid-sentence: same session after returning: {same}; next sentence: {text!r}")
    return invented


def main():
    rec = ROOT / "eval" / "recordings"
    clips = json.loads((rec / "metadata.json").read_text(encoding="utf-8"))
    for c in clips:
        c["pcm"] = load_clip_16k(rec / c["file"])
    port = free_port()
    with open(Path(tempfile.gettempdir()) / "hearth_edge_server.log", "w", encoding="utf-8") as log:
        proc = start_server("balanced", port, log)
        try:
            invented = asyncio.run(run(port, clips))
        finally:
            proc.terminate()
            proc.wait(timeout=10)
    sys.exit(f"\n{invented} sounds without speech produced words" if invented else 0)


if __name__ == "__main__":
    main()
