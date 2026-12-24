"""Shared benchmark arithmetic. Kept free of I/O to the server so it can be unit tested."""
import os
import platform
import re
import wave

import jiwer
import numpy as np

SAMPLE_RATE = 16000


def load_clip_16k(wav_path: str) -> np.ndarray:
    with wave.open(str(wav_path), "rb") as wf:
        sr, channels = wf.getframerate(), wf.getnchannels()
        samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)[::channels]
    if sr != SAMPLE_RATE:
        from scipy.signal import resample_poly
        samples = np.clip(resample_poly(samples.astype(np.float64), SAMPLE_RATE, sr), -32768, 32767).astype(np.int16)
    return samples


def speech_bounds(samples: np.ndarray, frame_sec: float = 0.02, rel_db: float = -35.0):
    """(start, end) in seconds of the speech: frames within rel_db of the loudest frame, and well above
    the background noise, taken to be the level of the quietest tenth."""
    n = int(SAMPLE_RATE * frame_sec)
    frames = samples[: len(samples) // n * n].reshape(-1, n).astype(np.float64)
    rms = np.sqrt((frames ** 2).mean(axis=1))
    voiced = np.flatnonzero(rms > max(rms.max() * 10 ** (rel_db / 20), 3 * np.percentile(rms, 10)))
    return voiced[0] * frame_sec, (voiced[-1] + 1) * frame_sec


def measure_clip(events, onset_wall: float, offset_wall: float) -> dict:
    """events: [(receive_time, message)] from a socket used for this clip only.
    Anything that never happened is None; it is never replaced by a stand-in number."""
    first_word = first_commit = last_final = None
    finals, closed, late = [], set(), 0
    for t, m in events:
        if m["type"] == "streaming_update":
            late += m["utt_id"] in closed
            if first_word is None and (m["committed_source"] or m["tentative_source"]):
                first_word = t
            if first_commit is None and m["committed_source"]:
                first_commit = t
        elif m["type"] == "final":
            closed.add(m["utt_id"])
            finals.append(m["text"])
            first_word = t if first_word is None else first_word
            first_commit = t if first_commit is None else first_commit
            last_final = t
    if first_word is not None and first_word < onset_wall:
        raise ValueError("received words before speech onset: the measurement is contaminated")

    def ms(t, ref):
        return None if t is None else round((t - ref) * 1000, 1)

    return {
        "ttfw_ms": ms(first_word, onset_wall),
        "first_commit_ms": ms(first_commit, onset_wall),
        "final_ms": ms(last_final, offset_wall),
        "transcript": " ".join(finals),
        "finals": len(finals),
        "late_updates": late,
    }


def summarize(values) -> dict:
    ok = [v for v in values if v is not None]
    out = {"n": len(ok), "missing": len(values) - len(ok)}
    if ok:
        out.update(median=round(float(np.median(ok)), 1), p95=round(float(np.percentile(ok, 95)), 1),
                   min=round(min(ok), 1), max=round(max(ok), 1))
    return out


def normalize_text(text: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", " ", text.lower()).split())


def wer(references, hypotheses) -> float:
    return jiwer.wer([normalize_text(r) for r in references], [normalize_text(h) for h in hypotheses])


def describe_hardware() -> dict:
    cpu = platform.processor()
    if platform.system() == "Windows":
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as k:
            cpu = winreg.QueryValueEx(k, "ProcessorNameString")[0].strip()
    elif os.path.exists("/proc/cpuinfo"):
        with open("/proc/cpuinfo", encoding="utf-8") as f:
            cpu = next((l.split(":", 1)[1].strip() for l in f if l.startswith("model name")), cpu)
    return {"os": platform.platform(), "cpu": cpu, "logical_cpus": os.cpu_count(), "python": platform.python_version()}
