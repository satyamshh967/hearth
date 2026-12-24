# Benchmarks

Every number here comes from a command in this repository. The first version of this page had numbers that did not hold
up; [../AUDIT.md](../AUDIT.md) (C6) explains what was wrong with them.

## Setup

| | |
|---|---|
| Computer | Laptop, Intel Core i9-14900HX (24 cores, 32 threads), 16 GB RAM, Windows 11, Python 3.12.10 |
| Model | Whisper base, int8, on the CPU with 4 threads (`configs/balanced.yaml`). The GPU was not used. |
| Audio | 16 clips of 3.5 to 5.4 seconds, played in real time |
| Date | 2026-12-24 |

**What the audio is:** short sentences spoken by one Windows text-to-speech voice, one of them with computer-made dinner
noise. The numbers are good for comparing versions of Hearth. They do not show how it does with real people, accents,
several speakers or a noisy room. That has not been measured.

**Which clips count:** clips 1 to 8 were used while developing. Clips 9 to 16 were held out, so their numbers are the
ones to quote. They hold only 84 words, so one word more or less moves the error rate by about 1.2 points.

## Delay

```bash
python scripts/streaming_replay_harness.py --runs 5      # writes eval/latency.json, takes about 10 minutes
```

Each clip is sent over a WebSocket to a freshly started server, as a microphone would send it. Time runs from the first
or last sound in the audio, not from when a message was sent.

| | Median | 95th percentile | Lowest to highest | Medians of the 5 runs | Missing |
|---|---|---|---|---|---|
| First word on screen, after speech starts | 1,128 ms | 1,178 ms | 962 to 1,265 ms | 1,120 to 1,146 ms | 0 of 80 |
| First word that will not change | 1,714 ms | 2,390 ms | 1,148 to 2,910 ms | 1,623 to 1,867 ms | 0 of 80 |
| Final caption, after speech ends | 934 ms | 1,150 ms | 688 to 1,262 ms | 882 to 959 ms | 0 of 80 |

The target of 500 ms to the first word is **not met**. Hearth waits for about 1 s of speech, because Whisper mostly
guesses with less, and then needs one decode. The final caption includes the 0.5 s pause that ends a sentence.

Word error rate of the final captions in this live test: 17.6% on held-out clips, 12.0% on development clips, without personal words.

## Before and after

Same harness, same clips, same computer, 5 runs each. "Before" is the original streaming code, at the commit where the
benchmark had been repaired and nothing else about captions had changed:

```bash
git worktree add ../hearth-before ac75fea
cp scripts/streaming_replay_harness.py ../hearth-before/scripts/
cp eval/bench_utils.py ../hearth-before/eval/
cd ../hearth-before && python scripts/streaming_replay_harness.py --runs 5
```

| | Before | After |
|---|---|---|
| First word on screen, after speech starts, median | 3,192 ms | 1,128 ms |
| First word on screen, after speech starts, 95th percentile | 5,431 ms | 1,178 ms |
| First word that will not change, median | 6,583 ms | 1,714 ms |
| First word that will not change, 95th percentile | 7,566 ms | 2,390 ms |
| Final caption, after speech ends, median | 3,052 ms | 934 ms |
| Final caption, after speech ends, 95th percentile | 4,060 ms | 1,150 ms |
| Sentences that never got a final caption | 2 of 80 | 0 of 80 |
| Updates that arrived after the final caption | 73 | 0 |
| Word error rate, held-out clips | 69.4% | 17.6% |
| Word error rate, development clips | 54.2% | 12.0% |

## Accuracy

```bash
python eval/run_eval.py --runs 5                         # writes eval/results.json, takes about 4 minutes
```

Whole clips are recognised in one go. Lower is better. All 5 runs gave identical results.

| | tiny, held out | tiny, development | base, held out | base, development |
|---|---|---|---|---|
| No help | 20.0% | 16.9% | 18.8% | 14.5% |
| Generic words in the prompt | 21.2% | 14.5% | 18.8% | 13.3% |
| **Personal words in the prompt (what Hearth does)** | 17.6% | 2.4% | 12.9% | 1.2% |
| Fuzzy lexicon, default words | 24.7% | 24.1% | 23.5% | 19.3% |
| Fuzzy lexicon, personal words | 25.9% | 22.9% | 21.2% | 18.1% |
| Both prompt and fuzzy lexicon | 24.7% | 18.1% | 22.4% | 18.1% |

- **Personal words in the prompt help.** The 12 words (names, dishes, a medicine) were taken from the development clips only.
- **It has a side effect:** a listed name can swallow similar words. In one held-out clip "Dadi" was written as "Dadaji".
- **The fuzzy lexicon hurts**, with or without the prompt. That is why the server no longer uses it.
- **A generic word list brings nothing** and makes Whisper capitalise ordinary words, so the default profile has none.

**Alerts and questions:** on 50 sentences written for this project, the name alert reaches F1 0.96 and question
detection 1.00. The rules and the sentences have the same author, so real conversations will score lower.

## 8 minutes without a break

```bash
python scripts/soak_test.py --minutes 8                  # writes eval/soak.json
```

One connection, clips played back to back in real time with constant background noise.

| | First quarter | Second | Third | Last quarter |
|---|---|---|---|---|
| Memory of the server, median | 2,711 MB | 2,710 MB | 2,719 MB | 2,722 MB |
| Final caption after speech, median | 868 ms | 870 ms | 815 ms | 772 ms |
| Final caption after speech, 95th percentile | 1,078 ms | 1,131 ms | 928 ms | 981 ms |

81 sentences were played and 91 final captions arrived (a pause inside a sentence can split it in two). Updates after a final: 0. Word error rate: 17.1%, over development and held-out clips together.

Memory is what the server has reserved, not what is in RAM at that moment. It stayed within 1% after the first readings,
with a slight rise towards the end. Eight minutes are too short to rule out a slow leak: that needs `--minutes 30` or
more, which has not been run.

## Difficult situations

```bash
python scripts/edge_cases.py                             # real model, takes about 80 seconds
```

| Situation | Result |
|---|---|
| White noise, pink noise, hum, clicks, a musical chord | Nothing captioned |
| Noise 10 dB below the voice | Captioned correctly |
| Very quiet voice (30 dB lower) | Captioned correctly |
| Connection dropped in the middle of a sentence | Same transcript continues; the next sentence is captioned |
| Two people at the same time | **Garbled. Not supported.** |

Silence, 30 s of speech without a pause, malformed audio, a missing model and starting without internet are covered by
`pytest tests`.

## Not measured

Real speech, real microphones and rooms, other languages, translation quality, telling speakers apart, phones, GPUs, other
computers, and running for hours.
