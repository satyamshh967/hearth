import argparse
import asyncio
import json
import sys
import tempfile
import time
from pathlib import Path
import numpy as np

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from services.core.config import load_config, HearthConfig
from services.core.store.lexicon import LexiconStore
from services.core.asr.post_processor import LexiconPostProcessor
from services.core.asr.faster_whisper_provider import FasterWhisperProvider
from services.core.llm.rule_fallback import RuleBasedLLMFallback
from services.core.profiles.profile_manager import DEFAULT_PROFILES
from eval.bench_utils import describe_hardware, load_clip_16k, wer


def compute_metrics(tp: int, fp: int, fn: int, tn: int):
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
    accuracy = (tp + tn) / (tp + tn + fp + fn) if (tp + tn + fp + fn) > 0 else 0.0
    return {
        "precision": round(precision, 3),
        "recall": round(recall, 3),
        "f1": round(f1, 3),
        "accuracy": round(accuracy, 3),
        "tp": tp, "fp": fp, "fn": fn, "tn": tn
    }


async def evaluate_intent_dataset(dataset_path: Path):
    with open(dataset_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    llm = RuleBasedLLMFallback()
    user_names = ["Dadaji", "Dada", "Ramesh", "Rameshji", "Uncle"]

    addr_tp = addr_fp = addr_fn = addr_tn = 0
    q_tp = q_fp = q_fn = q_tn = 0

    print(f"\n--- Evaluating Intent Layer on {len(data)} Hand-Labeled Utterances ---")

    for item in data:
        text = item["text"]
        gt_addr = item["addressed_to_me"]
        gt_q = item["is_question"]

        # Run Addressed-to-me check
        alert_res = await llm.check_addressed_to_me(text, user_names)
        pred_addr = alert_res.addressed_to_user

        if pred_addr and gt_addr:
            addr_tp += 1
        elif pred_addr and not gt_addr:
            addr_fp += 1
        elif not pred_addr and gt_addr:
            addr_fn += 1
        else:
            addr_tn += 1

        # Run Question check
        q_res = await llm.detect_question_and_replies(text, "Dadaji", "warm")
        pred_q = q_res.is_question

        if pred_q and gt_q:
            q_tp += 1
        elif pred_q and not gt_q:
            q_fp += 1
        elif not pred_q and gt_q:
            q_fn += 1
        else:
            q_tn += 1

    addr_metrics = compute_metrics(addr_tp, addr_fp, addr_fn, addr_tn)
    q_metrics = compute_metrics(q_tp, q_fp, q_fn, q_tn)

    print(f"Addressed-to-Me: Precision={addr_metrics['precision']:.3f}, Recall={addr_metrics['recall']:.3f}, F1={addr_metrics['f1']:.3f} (Acc={addr_metrics['accuracy']:.3f})")
    print(f"Question Detect: Precision={q_metrics['precision']:.3f}, Recall={q_metrics['recall']:.3f}, F1={q_metrics['f1']:.3f} (Acc={q_metrics['accuracy']:.3f})")

    return {
        "addressed_to_me": addr_metrics,
        "question_detection": q_metrics,
        "sample_size": len(data)
    }


# Clips 1-8 were used while developing (choosing settings, debugging). Clips 9-16 are held out.
DEVELOPMENT_CLIPS = 8
# Words a family would plausibly add by hand, taken only from the development clips, so any effect
# on the held-out clips is not memorised from them.
PERSONAL_WORDS = ["Dadaji", "Metformin", "Priya", "Dal makhani", "Rohan", "Roti", "Paneer", "Verma", "Sunita", "Aarav",
                  "Khichdi", "Apollo Clinic"]

# What the default profile used to prompt with. Kept as an arm because it is the evidence for removing it.
GENERIC_WORDS = ("Hello, Thank you, Please, Welcome, Excuse me, Yes, No, Tomorrow, Today, Meeting, Family, "
                 "Coffee, Water")


def evaluate_asr_clips(recordings_dir: Path, config: HearthConfig, runs: int = 1):
    """Offline WER of arms that differ in exactly one thing each, scored on normalised text."""
    metadata = json.loads((recordings_dir / "metadata.json").read_text(encoding="utf-8"))
    asr = FasterWhisperProvider(config.asr)
    # A throwaway lexicon: the developer's own database must never influence published numbers.
    lex_dir = Path(tempfile.mkdtemp(prefix="hearth-eval-"))
    default_post = LexiconPostProcessor(LexiconStore(str(lex_dir / "default.db")))
    personal_store = LexiconStore(str(lex_dir / "personal.db"))
    for w in PERSONAL_WORDS:
        personal_store.add_or_update(w)
    personal_post = LexiconPostProcessor(personal_store)
    # Built by the same code as in the live app once the user has added their words.
    personal_prompt = personal_store.build_prompt(DEFAULT_PROFILES["default"].vocabulary)

    clips = [(m, load_clip_16k(recordings_dir / m["file"]).astype(np.float32) / 32768.0) for m in metadata]
    everything = list(range(len(clips)))
    splits = {"development": everything[:DEVELOPMENT_CLIPS], "held_out": everything[DEVELOPMENT_CLIPS:], "all": everything}
    truth = [m["ground_truth"] for m, _ in clips]

    per_run, latencies, texts = [], [], {}
    for run in range(runs):
        texts = {}
        for prompt_name, prompt in (("no_prompt", ""), ("generic_words_prompt", GENERIC_WORDS), ("personal_prompt", personal_prompt)):
            out = []
            for m, audio in clips:
                t0 = time.perf_counter()
                out.append(asr.transcribe(audio, initial_prompt=prompt).text)
                latencies.append((time.perf_counter() - t0) / m["duration_sec"])
            texts[prompt_name] = out
        texts["default_lexicon_only"] = [default_post.correct_text(t)[0] for t in texts["no_prompt"]]
        texts["personal_lexicon_only"] = [personal_post.correct_text(t)[0] for t in texts["no_prompt"]]
        texts["personal_prompt_and_lexicon"] = [personal_post.correct_text(t)[0] for t in texts["personal_prompt"]]
        per_run.append({arm: {sp: 100 * wer([truth[i] for i in idx], [hyp[i] for i in idx]) for sp, idx in splits.items()}
                        for arm, hyp in texts.items()})
        print(f"  {config.asr.model_size} run {run + 1}/{runs}: " +
              ", ".join(f"{a}={v['held_out']:.1f}%" for a, v in per_run[-1].items()), flush=True)

    result = {}
    for arm in per_run[0]:
        result[arm] = {}
        for sp in splits:
            vals = [r[arm][sp] for r in per_run]
            result[arm][sp] = {"median": round(float(np.median(vals)), 1), "min": round(min(vals), 1), "max": round(max(vals), 1)}
    return {
        "model_size": config.asr.model_size, "device": config.asr.device, "compute_type": config.asr.compute_type,
        "cpu_threads": config.asr.cpu_threads, "runs": runs, "clip_count": len(clips),
        "wer_percent": result,
        "whole_clip_real_time_factor": summarize_rtf(latencies),
        "last_run_transcripts": [{"clip": m["file"], "truth": m["ground_truth"], **{a: t[i] for a, t in texts.items()}}
                                 for i, (m, _) in enumerate(clips)],
    }


def summarize_rtf(values):
    return {"median": round(float(np.median(values)), 3), "min": round(min(values), 3), "max": round(max(values), 3)}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--profiles", nargs="+", default=["tiny", "balanced"])
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent / "results.json"))
    args = ap.parse_args()
    here = Path(__file__).resolve().parent

    results = {
        "command": "python eval/run_eval.py " + " ".join(sys.argv[1:]),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "hardware": describe_hardware(),
        "audio": "synthetic: 16 clips, one Windows text-to-speech voice",
        "wer_scoring": "lower-cased, punctuation removed; development = clips 1-8, held_out = clips 9-16",
        "intent_metrics": await evaluate_intent_dataset(here / "intent_test_dataset.json"),
        "asr_metrics": [evaluate_asr_clips(here / "recordings", load_config(p), args.runs) for p in args.profiles],
    }
    Path(args.out).write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    for m in results["asr_metrics"]:
        print(f"\n{m['model_size']} WER %, median of {m['runs']} (held out | development | all)")
        for arm, v in m["wer_percent"].items():
            print(f"  {arm:28s} {v['held_out']['median']:5.1f} | {v['development']['median']:5.1f} | {v['all']['median']:5.1f}")
    print("Saved", args.out)


if __name__ == "__main__":
    asyncio.run(main())
