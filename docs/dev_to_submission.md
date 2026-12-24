---
title: Hearth — Private Live Captions on Your Own Computer, with Open-Source AI
published: true
tags: hacktoberfest, opensource, ai, accessibility
canonical_url: https://dev.to/satyamshh967/hearth-offline-live-captions-translation
---

# Hearth — Private Live Captions on Your Own Computer

*Submitted for the dev.to Hacktoberfest Weekend Challenge: "Build for a Friend"*

---

## 1. What I Built

**Hearth** is a local web app that shows live captions of a conversation. Speech recognition runs on your computer. After the first run has downloaded the speech model, it needs no internet and sends nothing anywhere.

It has four layouts: live captions, foreign speech into English captions, a face-to-face split screen where each person reads the right way up, and a silent text-only view. Text size goes from 18 to 46 px.

You can add your own words (family names, dishes, medicines), and tap a misheard word to correct it. Hearth uses them from the next sentence on.

---

## 2. The Friend: How It All Began

Every architectural decision in Hearth began with one person: **Ramesh ("Dadaji")**, a 76-year-old grandfather experiencing age-related bilateral hearing loss. At bustling family dinners—where multiple people converse simultaneously, laugh, pass dishes, and code-switch rapidly between Hindi and English (Hinglish)—Dadaji had gradually started withdrawing. He would smile politely, nod, and look down at his plate, missing the jokes, the banter, and the family news.

When we tried commercial live captioning tools, they failed him in every way:
- **Cloud Latency**: By the time the cloud transcription appeared on screen, the family was already laughing at the *next* joke.
- **Mutilated Hinglish**: Indian kinship terms (*Dadaji, Chachi, Beta*), food dishes (*Dal makhani, Paneer, Kheer*), and daily medications (*Metformin, Telmisartan*) were routinely mangled into phonetic English gibberish.
- **No Speaker Separation**: A wall of unstyled grey text gave no clue who was talking.
- **Privacy Fears**: Dadaji refused to have personal family dinner conversations and medical discussions streamed to Big Tech cloud servers.
- **Fragile Internet Dependence**: The moment the Wi-Fi connection hesitated, captions froze completely.

We set out to build a tool that would bring Dadaji back into the conversation. Hearth is a working prototype of it. It has been tested with synthetic speech, and not yet at a real dinner table.

---

## 3. What I Got Wrong, and What Fixed It

The first version claimed a time to first word of 0.4 ms. No speech recogniser is that fast. An audit of my own code found why, along with worse problems ([AUDIT.md](https://github.com/satyamshh967/hearth/blob/main/AUDIT.md) has all of them):

1. **The stopwatch was wrong.** The benchmark did not time from the moment of speech, and it counted captions left over from the previous clip. Now every clip gets its own room, and time runs from the first sound in the audio.
2. **It was not private.** The page also used the browser's speech recognition, which in Chrome sends the microphone to a cloud service. That is gone, and the server now blocks outside connections itself.
3. **Captions lost and repeated words.** Two decodes of the same sentence could run at once and overwrite each other. They now take turns, and word times count from the start of the stream.
4. **The "smart" vocabulary made captions worse.** Replacing similar-sounding words broke more words than it repaired. Giving Whisper the same words *before* it listens works far better.
5. **Whisper was doing needless work.** It pads every clip to 30 seconds. Trimming that padding made every decode much cheaper.

How streaming works: the current sentence is decoded again and again while the person speaks. Words that two decodes in a row agree on are fixed, and the newest ones are shown fainter because they may still change. This method is called LocalAgreement.

---

## 4. Measured

Intel i9-14900HX laptop, CPU only, Whisper base int8. Median of 5 runs over 16 clips; `python scripts/streaming_replay_harness.py --runs 5` and `python eval/run_eval.py --runs 5` reproduce it.

| | Median |
|---|---|
| First word on screen, after speech starts | 1,128 ms (target 500 ms, **not met**) |
| Final caption, after speech ends | 934 ms |
| Word error rate without personal words | 18.8% |
| Word error rate with personal words | 12.9% |

The clips are short sentences spoken by one computer voice, so these numbers compare versions of Hearth. They do not predict how it does with real people in a noisy room.

---

## 5. Code & Repository

- **GitHub Repository**: [https://github.com/satyamshh967/hearth](https://github.com/satyamshh967/hearth)
- **License**: Apache 2.0 (Open Source)
- **Stack**: Python 3.12, FastAPI, WebSockets, SQLite, `faster-whisper` (CTranslate2), Silero VAD, React, TypeScript, Tailwind CSS, Vite.

### Single-Command Run:
```bash
# Windows
hearth.bat

# Linux / macOS
./hearth.sh

# Or via Makefile
make app
```

---

## 6. Why Open Innovation Matters

What open-source AI makes possible here:
1. **Privacy**: Conversations at a family table or in a clinic should not have to leave the room to become readable. With open models they do not.
2. **Cost**: An open model on your own computer has no price per minute.
3. **Honesty**: Anyone can read the code, rerun the benchmarks and check whether I am right. That is how I found out that I was not.
