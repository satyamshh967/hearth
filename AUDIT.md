# Hearth: Audit (Phase 1)

## Status after the fixes

The rest of this file describes commit `15b7474`, before anything was changed. The scripts in `audit/` reproduce the
problems on that commit only: check it out to run them. Current numbers are in `docs/benchmarks.md`.

| Finding | Status | Commit |
|---|---|---|
| C1 microphone audio to a cloud service | Fixed | `c3a1771` |
| C2 tests delete real transcripts | Fixed | `5f04155` |
| C3 any website or LAN device can read and delete | Fixed | `9a2a141`, `b52aaa4` |
| C4 pack import can delete folders | Fixed | `224d442` |
| C5 made-up captions when the model is missing | Fixed | `61f72cf` |
| C6 invalid benchmark numbers | Fixed | `ac75fea`, `7c0fde1` |
| H1, H2, H3 lost, repeated and leaking words; memory growth | Fixed | `098edbf` |
| H4 deleted transcripts left behind | Fixed | `a165e59` |
| H5 offline claims asserted, not measured | Fixed; a guard inside Python, not a firewall | `48228ae` |
| H6 simulated translation and packs | Labelled as a demo; **no translation model was added** | `db83939` |
| H7 lexicon lowers accuracy | Replaced by prompting with the user's words | `0c5b0f6` |
| H8 no reconnect | Fixed | `b77e800` |
| M1, M11 web defects | Fixed | `b77e800` |
| M2 speech detection | Fixed, then replaced by Silero VAD | `098edbf`, `e3aaa27` |
| M3, M4 malformed frames, made-up metadata | Fixed | `098edbf` |
| M5, M6, M10 invented HUD numbers, empty tests, calibration | Fixed or removed | `db83939` |
| M7, M9 profile files rewritten, shared diarizer | Fixed | `0c5b0f6` |
| M8 synthetic evaluation audio | **Open**: labelled as synthetic; real speech is still needed | |
| L1 setup | Fixed; the Docker image has not been built | `c576d67` |
| L2 docs and licences | Fixed | `a7c4acb` and later |
| L3 personal details in the repository | **Fixed** in the files: names and personal details are gone, and the clips that spoke names were recorded again. Older commits still contain them | |
| L4 optional language-model address | Documented in `docs/privacy.md` | `a7c4acb` |

Found while fixing: DNS rebinding (`b52aaa4`), quick replies triggered by letters inside other words and random
capitals (`c6d7348`), 1 to 2% of microphone audio dropped by the resampler (`b77e800`).

---

Branch `audit-fixes`, base commit `15b7474`. Audit date 2026-12-24. **No application code has been changed.**
The only additions are this file and `audit/` (the repro scripts plus the baseline eval log).

Machine used for every measurement here: Intel i9-14900HX (24 cores, 32 threads), 16 GB RAM, RTX 5070 Laptop GPU (not used: every run was CPU int8), Windows 11, Python 3.12.10, Node 24.19.

**Not verified, because it needs hardware or a setup I did not use:**
- A live microphone in a real browser.
- A phone as the table mic (second device over LAN).
- GPU inference.
- `docker build` / `docker run`.
- A packet capture of Chrome's Web Speech traffic. The behaviour is documented by the browser vendor; I did not observe it myself.

---

## 0. Baseline

| Step | Command | Result |
|---|---|---|
| README install | `pip install -r requirements.txt` | **Fails.** There is no root `requirements.txt`; it lives at `services/core/requirements.txt` (README.md:74). |
| Backend install (clean venv) | `pip install -r services/core/requirements.txt` | OK. It pulls in torch and torchaudio, which nothing imports except an optional `torch.cuda` probe. `cryptography`, which `scripts/generate_lan_cert.py` needs, is missing. |
| Frontend (clean `git archive` copy) | `npm ci && npm run build` | OK. `tsc` runs inside `build` and passes. |
| Lint / type check | none | No Python linter, no mypy and no ESLint config exist. CI runs neither. |
| Unit tests (clean copy) | `pytest tests/ -v` | **11/11 pass in 27 s.** Section 2 shows that several of them assert nothing meaningful. |
| Latency harness (base, CPU) | `python scripts/streaming_replay_harness.py` | p50 TTFW **1398.8 ms**, FAIL. Two of the six clips reported 1.0 ms and 46.7 ms, which is impossible (see C6). |
| WER eval (tiny, CPU) | `python -u eval/run_eval.py` | WER **43.1 %** without lexicon and **56.9 %** with it. The committed file says 30.5 % / 39.5 %, so it **does not reproduce** (see C6, H7). Log: `audit/run_eval_baseline.log`. |
| Repros | `python audit/repro_backend.py` | R1–R6 all CONFIRMED (cited below). |

> ⚠ **Do not run `pytest` in your working copy until C2 is fixed.** It deletes the sessions in `services/core/data/hearth.db`. Yours currently holds 2 sessions and 5 corrections. I ran every test in a throwaway checkout instead.

---

## 1. README feature table, verified

| Feature (README claims "Production") | Verdict | Evidence |
|---|---|---|
| Live streaming captions | **Partial** | The LocalAgreement loop runs. But finals are truncated and leak into the next utterance (H1), already-committed audio is decoded again (H2), and the buffer grows without bound in silence (H3). TTFW ≤ 500 ms is asserted nowhere. Measured p50 is 1.4 s. |
| Speech translation | **Broken** (except Whisper any→English) | en→X is a phrasebook of about 15 entries plus word-by-word substitution (`streaming_translator.py:122-158`). `cached_models` is never populated. No MT model exists. |
| Conversation mode | **Unverified** | UI only. `scripts/test_streaming_and_modes.py:224-226` prints `[PASS]` with no assertion. |
| Text-only mode | **Unverified** | No test anywhere. The cited script never sets `text_only`. |
| Air-gapped language packs + SHA256 | **Broken** | The checksums are SHA-256 of `""`, `"4"` and `"5"` (`packs/manager.py:203,219,235`). `hashlib` is imported and never used. "Install" only writes a manifest (`:346-360`). Import has a path traversal (H-sec, C4). |
| Profiles (vocab biasing) | **Partial** | The prompt is passed to Whisper, but the benefit is unmeasured. Corrections rewrite git-tracked YAML (M7). |
| Speaker diarization | **Unverified** | It is tested only on 200 Hz vs 500 Hz sine waves (`tests/test_core.py:116-130`). All 16 eval clips use one TTS voice, so it cannot be evaluated on them. One diarizer is shared by all rooms (M9). |
| Addressed-to-me | **Partial** | A keyword and fuzzy-match rule. F1 0.962 comes from 50 sentences written by the same author as the rules, with no held-out set. Live, it triggers on the profile's `vocative_triggers` (e.g. any "hey"), not on the user's name. |
| Correct-to-learn | **Partial** | The correction is stored, but `LexiconPostProcessor` is **never called in the live server**. The comment at `ws.py:463` says it is applied; no code follows. The new word reaches the Whisper prompt only after a profile switch. |
| Export SRT/VTT/MD/ICS | **Partial** | The formats are valid. Timings are invented (`start=0`, `end = words × 0.35`, `ws.py:493-494,524-525`) and confidence is hard-coded to `0.92` (`ws.py:526`). |
| Air-gap egress guard | **Broken** | It exists only as a test monkeypatch installed *after* the app is imported. The launcher installs it in the parent process, but the server runs as a subprocess (C5/H5). |
| Status badge "Production Ready" | **False** | See everything above. |

---

## 2. Findings (most severe first)

Severity: **Critical** means user data or privacy is exposed, users see fabricated output, or the headline numbers are invalid. **High** means a core feature is wrong. **Medium** means a real defect with limited blast radius. **Low** means hygiene or docs.

### C1. The browser sends microphone audio to a cloud speech service (Critical, privacy)
- **Evidence:** `apps/web/src/App.tsx:316-347` constructs `window.SpeechRecognition || webkitSpeechRecognition` and calls `sr.start()` on every mic start. In Chrome that audio is processed on Google servers (Edge uses Microsoft's). Errors are swallowed (`sr.onerror = () => {}`, `:345`). Its interim text overwrites the server's caption state (`:331-342`). So part of what looked like "instant" captions came from the cloud, not from Hearth.
- **Repro:** open the app in Chrome, start listening, and watch DevTools or a packet capture. Offline, `onerror` fires with `network` and is silently ignored.
- **Fix:** delete the Web Speech block. Captions come only from the local server.

### C2. The test suite deletes the user's real transcripts (Critical, data loss)
- **Evidence:**
  - `tests/test_offline_privacy.py:229` imports the production `app`.
  - `:272` and `:298` use `LexiconStore()` and `SessionStore()` with the default path `services/core/data/hearth.db`.
  - `:303` calls `POST /api/privacy/delete-all` on it.
- **Repro:** put any session in the DB, run `pytest tests/test_offline_privacy.py`, and the sessions are gone.
- **Fix:** add a `HEARTH_DATA_DIR` env var read by both stores. Tests point it at `tmp_path` through a `conftest.py` fixture.

### C3. Any website, or anyone on the LAN, can read live captions, read or delete history and change settings (Critical, security)
- **Evidence:**
  - `main.py:35-41` sets `allow_origins=["*"]` with `allow_credentials=True`. Starlette therefore *reflects* any Origin. Verified: `Origin: https://evil.example` → `access-control-allow-origin: https://evil.example`.
  - `ws.py:43-44` accepts every WebSocket with no Origin check. Verified: a connection with a foreign Origin was accepted and received `status`.
  - There is no authentication on any route.
  - Docker, the Vite dev server (`vite.config.ts:8`) and the README's HTTPS instructions bind `0.0.0.0`.
  - The default room is the guessable `TABLE-1001`.
- **Impact:** a page open in another tab can `fetch('http://127.0.0.1:8000/api/sessions')`, POST `delete-all`, or open `ws://127.0.0.1:8000/ws?room=TABLE-1001` and read captions as they arrive.
- **Fix:**
  - Restrict CORS to the app's own origin (or remove it, since the UI is served same-origin).
  - Reject WebSocket and state-changing requests whose `Origin` is not same-host.
  - Bind `127.0.0.1` by default.
  - For LAN pairing, require a random per-session token (shown in the QR code) on both `/ws` and `/api`.

### C4. Pack import path traversal can delete arbitrary directories (Critical with C3, otherwise High)
- **Evidence:** `packs/manager.py:337-340` does `dest_dir = packs_dir / manifest.id; shutil.rmtree(dest_dir); copytree(...)`. `id` comes from an untrusted `manifest.json`, and `source_folder` from an unauthenticated POST body (`main.py:176-182`). On Windows a UNC path also makes the host authenticate to an attacker's SMB server.
- **Repro:** `audit/repro_backend.py` R3. A manifest with `id="../../victim"` deleted `victim/keep.txt` outside `packs/`.
- **Fix:** validate `id` against `^[a-z0-9-]+$` and check `dest.resolve().is_relative_to(packs_dir.resolve())`. Verify the real SHA-256 of the pack contents before copying. Require the token from C3.

### C5. When the model is missing, the app silently shows a made-up sentence (Critical, fabricated output)
- **Evidence:**
  - If loading `WhisperModel` fails (no internet on first run, blocked DLL, bad path), `streaming_engine.py:80-81` sets `model=None`.
  - Separately, `main.py:64-69` falls back to `MockASRProvider`, which `streaming_engine.py:198-199` then uses as `fallback_asr`.
  - The mock returns the fixed text `"Hello, please pass the water across the table."` (`mock_provider.py:159`) for *any* input.
- **Repro:** R6 fed pure silence with the model missing; the final caption was `'Hello, please pass the water across the table.'`. A hard-of-hearing user would read words nobody said.
- **Fix:** never fall back to the mock outside tests (allowed only with an explicit `HEARTH_MOCK_ASR=1`). If the model can't load, fail startup with a clear message, or expose `model_loaded: false` in `/api/health` and an error banner in the UI.

### C6. The published latency and accuracy numbers are invalid (Critical, honesty)
**`eval/latency.json`, the "0.4 ms TTFW":**
- The harness (`scripts/streaming_replay_harness.py`) replays all clips over **one socket and one room** (`:340-348`).
- It sends only 5 × 95 ms = 475 ms of trailing silence, while the server's endpoint threshold is 500 ms (`:296-300` vs `ws.py:345`).
- It stops listening at the first `final`. Because of H1, the server keeps emitting `streaming_update`s for the previous utterance *after* its final. Those sit in the socket queue, and the next clip's listener counts the first one as "first word" at about 0 ms (`:275-276`, with no check of `utt_id`).
- TTFW is measured from clip start, not speech onset (`:261`). A clip with no events is scored as its full duration (`:309`).
- `audit/diag_harness.py` shows it directly: clip_03's first event is `"We Prepare Dell McHoney"`, which is clip_02 misheard, and clip_04's is `"Fresh Painter to Dodogy"`, clip_03's text. Rerunning gave 1.0 ms and 46.7 ms for two clips, and each "final" was the *previous* clip's tail (clip_06 → `"Or Should We Make It Later?"`). The `"Dad, Dad, …"` and `"R .E .R .E"` transcripts in the committed file are Whisper repetition hallucinations on that leftover audio.
- `docs/benchmarks.md:33-38` doesn't even match `latency.json`: clip_06 is 4.48 s / 0.6 ms in the doc but 4.2 s / 0.8 ms in the JSON, and the clip_05 event counts differ. It was hand-edited.

**Numbers no script produces:** "Translation trailing ~140 ms / 280 ms", "render ~8 ms / 14 ms" and "~280 MB RAM" (README.md:46-48, `docs/benchmarks.md:26-27`). A grep for any producer finds nothing.

**`eval/audit_measurements.json` (negative VAD wait, RTF > 2):**
- It was produced by server code deleted in `f8451b5`; the per-stage fields came from `1f09de1`.
- That old server ended an utterance after 400 ms of quiet *or* 8 s, with an RMS threshold of 400, so it endpointed mid-sentence and `vad_wait = t_vad − speech_end` went negative.
- Its "ASR inference" span included waiting for the thread pool and lexicon I/O while partial decodes competed for the same model. That gives RTF > 1 on wall-clock time.
- Against the *current* server, `scripts/audit_latency_breakdown.py:143-153` reads `t_vad_endpoint` and similar fields that are never sent. They default to `t_capture`, so `vad_wait ≈ −clip_duration` by construction.

**`eval/results.json` WER:** does not reproduce. I got 43.1 / 56.9 % against the committed 30.5 / 39.5 %, for these reasons:
- `run_eval.py:106` uses the developer's live lexicon DB, which holds 46 words locally versus 20 in a clean checkout.
- WER is scored case- and punctuation-sensitively (`:153`). With lowercasing and punctuation stripped, the same run gives **38.1 % vs 39.9 %**.
- The "latency" (`:128-137`) is two full transcriptions plus post-processing, not end-to-end.
- The hardware block is hard-coded (`:193-197`).

**Fix:** latency gets fixed *before* any optimisation (see the Phase 2 order):
1. One fresh socket and room per clip.
2. Wait for `final` *for that `utt_id`*.
3. Send ≥ 1.0 s of trailing silence.
4. Compute TTFW from the speech onset in the file, using the server's audio clock.
5. Record events by `utt_id`.
6. Run 5 times and report median and spread, with hardware detected at runtime.

Delete `audit_measurements.json` and the broken audit script, or rewrite it. Remove every unbacked number.

### H1. Finalize race: truncated finals, words leak into the next caption (High)
- **Evidence:**
  - `ws.py:450-458`: finalization waits at most 2.5 s for `is_processing_chunk`, then calls `finalize()` on a worker thread.
  - Meanwhile the self-pump (`ws.py:441-448`) can start a new `decode_step` on the same `StreamingSession`.
  - The event loop keeps calling `add_audio_samples`, which reassigns `audio_buffer`.
  - `finalize()` (`streaming_engine.py:269-294`) and `decode_step()` both mutate `audio_buffer`, `committed_words` and `last_hypothesis_words` with no lock.
  - `current_utt_id` is replaced when new speech starts (`ws.py:331`), possibly before the old final is sent.
- **Repro:** `audit/diag_harness.py`. clip_01's final is `"Darn it!"`, and the full sentence arrives *after* it as a `streaming_update`. The next clip starts with the previous clip's words.
- **Fix:** one `asyncio.Lock` (or a single consumer task) per session around decode and finalize. Snapshot `utt_id` at endpoint time. Make `finalize` run one last decode over the remaining audio. Reject updates that arrive after a final for that `utt_id`.

### H2. Window-relative word timestamps are applied to the whole buffer (High)
- **Evidence:** decoding uses `active_audio = audio_buffer[-max_samples:]` (`streaming_engine.py:157-158`), but the cut is `audio_buffer[int(word.end*sr) - overlap:]` (`:238-244`). Once the buffer exceeds 2.5 s, this cuts too little, so committed audio is decoded again and its words duplicated. Audio older than the window is never decoded at all, so words are dropped, even though the comment at `ws.py:318` says audio is "never dropped".
- **Repro:** R5. With a 4.0 s buffer, committing words up to 1.4 s in window time should leave 1.3 s. It left 2.8 s.
- **Fix:** add the window offset (`len(buffer) - len(active_audio)`) before cutting. Add a unit test with a fake model that returns deterministic timestamps.

### H3. Unbounded memory and CPU growth during silence or noise; room state never freed (High)
- **Evidence:**
  - `add_audio_samples` concatenates every frame (`streaming_engine.py:119`), which is O(n²) copying.
  - The buffer is trimmed only when words commit, and reset only by `finalize`, which runs only after `is_speaking` became true.
  - With no speech, or noise that produces no agreed words, it grows forever: R4 reached 60.0 s after 60 s of silence, about 230 MB/h of float32.
  - The silence is also decoded every 250 ms, which is the classic Whisper hallucination trigger ("Thank you.", "Dad, Dad, …").
  - `self.states[room]` is never removed on disconnect (`ws.py:155-165,193-197`), and the client chooses the room name.
- **Fix:**
  - Cap the buffer at `max_context_sec` plus margin.
  - Skip decodes when VAD reports no speech.
  - Drop room state when the last socket leaves, finalizing any open utterance first.
  - Covered in Phase 3 by a 30-minute soak test tracking RSS.

### H4. Retention and "Delete Everything" leave transcripts behind (High, privacy)
- **Evidence:**
  - `sessions.py:177-182` deletes old `sessions` rows only. SQLite foreign keys are off by default (`_get_conn` never runs `PRAGMA foreign_keys=ON`), so `ON DELETE CASCADE` never fires. R1: after the purge, sessions=0 but **utterances=1**.
  - The purge runs only once, at startup (`main.py:53`).
  - `delete_everything` (`sessions.py:184-190`) leaves the `corrections` table, which stores sentence `context` (R2), plus `speaker_names` and the lexicon.
  - It never runs `VACUUM`, so deleted text stays in free pages.
- **Fix:** enable FKs and delete children explicitly. Run cleanup periodically. Make delete-all cover every table and `VACUUM`. Each of these gets a test.

### H5. The offline claims are asserted, not measured (High, privacy)
- **Evidence:**
  - Importing the app with an empty HF cache makes **24 outbound HTTPS attempts** to the Hugging Face CDN to fetch the Whisper weights. This happens even with `HEARTH_MOCK_ASR=true`, because `ws.py:144` always builds `StreamingASREngine`. Verified with a socket guard.
  - The test's guard (`test_offline_privacy.py:246-255`) is installed *after* that import, and `TestClient` never opens sockets, so it cannot catch anything.
  - `launch_hearth.py:74-75` installs the guard in the launcher, but the server is a separate `subprocess.Popen` (`:94`), so `--offline` does nothing.
  - `/api/privacy/verify-offline` returns the literals `local_only: true` and `network_call_count: 0` (`main.py:339-347`), and `/api/health` returns `offline_verified: True`. The UI shows a hard-coded "Runtime Verification Status: PASS" (`PrivacyModal.tsx:74`).
- **Fix:**
  - Load models from a local path with `local_files_only=True`, plus a separate explicit `download-models` command.
  - Install the guard inside the server process (in `main.py`, when `HEARTH_OFFLINE=1`) and count blocked attempts for real.
  - The test installs its guard *before* import.
  - Remove the literal "PASS".
  - The README states that the first run downloads models.

### H6. Translation and language packs are simulated (High, feature claim)
- **Evidence:** as in table rows 2 and 5. The `docs/licences.md` table lists OPUS-MT, IndicTrans2, sherpa-onnx and Zipformer as bundled. None is used or shipped.
- **Fix (recommended, honest and small):** label en→X translation as "phrasebook demo, not real translation" and hide it behind a flag. Keep the Whisper any→English path, which is real. Remove the fake checksums and the "install" simulation. Wiring in a real CTranslate2 OPUS-MT model is possible but is a feature, not a fix; it's your call.

### H7. The lexicon makes accuracy worse and isn't used live (High)
- **Evidence:**
  - Not used live: `ws.py` never calls the post-processor.
  - Confounded eval: the "with lexicon" arm changes two things at once, the Whisper `initial_prompt` and the fuzzy post-processor (`run_eval.py:130-135`).
  - The post-processor actively corrupts text, with low fuzzy thresholds (72–78) against a lexicon of *common words*. From the baseline log, clip_01: `"did you take your"` → `"did you Thank you"`, and `"with war water"` → `"with Water"` (bigram fuzzy-matched to "Water"). It also re-capitalises words, which case-sensitive WER counts as errors.
  - Tuning risk: the vocabulary in `profiles/clinic.yaml` (Metformin, Atorvastatin, Presbycusis, Hypertension) and the `test_post_processor` cases were taken from the eval sentences themselves.
- **Fix:**
  - Normalise text before WER.
  - Measure prompt-only, post-only and both, separately.
  - Split the clips into a tuning set and a held-out report set, choosing any threshold on the tuning set only.
  - If post-processing doesn't help on held-out data, turn it **off by default**. My expectation from the numbers above is that it will be off.

### H8. No WebSocket reconnect; the mic stays live while sending nothing (High, frontend)
- **Evidence:** `App.tsx:171-173` only logs on `onclose`. Frames are dropped while the socket is not OPEN (`:354`), and `isListening` stays true with no UI signal. A failed `audioCapture.start()` doesn't stop the tracks or close the context (`audio.ts:77-80`, `App.tsx:359`).
- **Fix:** reconnect with capped exponential backoff, a visible "Reconnecting…" state, and cleanup on start failure.

### M1. Stale closure in `onmessage` (Medium)
`App.tsx:150-178` binds `handleServerMessage` once (the dependencies are `[roomId, deviceRole]`). As a result:
- The sound and haptic toggles are ignored (`:272-273`).
- Listening-mode TTS never fires (`:264`).
- Stored utterances always get `auto`/`en` (`:242-243`).

Fix: read state through a ref.

### M2. VAD endpointing (Medium)
- The energy threshold is RMS 140 on the int16 scale, about −47 dBFS (`ws.py:322`). Room noise counts as speech, so an utterance may never end.
- Endpointing uses wall-clock time and is checked only when a frame arrives. If the client stops sending (pause, disconnect), the last utterance is never finalized.

Fix: measure silence in audio samples, and finalize on disconnect or pause. Phase 3 noise and disconnect tests will quantify this.

### M3. One malformed frame kills the connection; errors are hidden (Medium)
- An odd-length binary frame makes `np.frombuffer` raise, which closes the socket (verified with a 3-byte frame).
- Streaming-step exceptions are logged at `debug` (`ws.py:439-440`), so failures are invisible.
- The 8-byte timestamp header is detected by guessing a plausible epoch (`ws.py:302-309`).

Fix: validate frame length, log at warning level, and use an explicit framing flag.

### M4. Fabricated metadata in stored transcripts and exports (Medium)
Confidence is hard-coded to `0.92`, and the timings are invented (see table row 10). Fix: store real word timestamps from the hypothesis and the mean word probability.

### M5. The debug HUD shows invented numbers (Medium)
- `DebugHud.tsx:79-109` reads `ws_transit_ms`, `vad_endpoint_ms`, `diar_ms` and `post_ms`, which the server never sends, so it shows the fallbacks `"< 10 ms"` and so on. "Intel 32 Cores" is hard-coded (`:120`).
- "End-to-end" is `render − t_capture` (`App.tsx:208,259`), which:
  - spans two device clocks when a phone is the mic;
  - starts at the *first frame after the last finalize*, which includes pre-speech silence (`streaming_engine.py:111-112`).

Fix: show only measured fields, and compute latency on one clock.

### M6. Tests that pass without testing (Medium)
- `test_offline_privacy.py:294-295` is `pytest.helpers.async_run(...) if hasattr(pytest, "helpers") else None`. That is always `None`, so the check never runs.
- Diarization is tested on pure sine tones.
- `scripts/test_streaming_and_modes.py` and the latency harness need a running server, are not collected by pytest, and are not run in CI. Conversation mode "PASS" has no assert, and text-only is never exercised.
- The "TTFW ≤ 500 ms" in the docstring is not asserted anywhere.
- The acceptance script's correction step writes into the server's real lexicon.

Fix: replace these with pytest tests that use a deterministic fake model and an in-process server (`TestClient.websocket_connect`), so they run in CI without model weights.

### M7. Corrections rewrite git-tracked files; the prompt grows without limit (Medium)
`profile_manager.py:163-170` writes into `profiles/*.yaml`, which is tracked in the repo. That is how `Metformin` reached `profiles/family.yaml` while the code defaults don't contain it. Every correction appends to the Whisper prompt, which Whisper truncates at about 224 tokens. Fix: keep user data under the data dir, and cap the prompt.

### M8. The evaluation audio is synthetic and not reproducible (Medium, confirmed)
- `eval/synth.ps1` uses Windows SAPI `SpeechSynthesizer` with the **default voice for every clip**, since `SelectVoice` is never called. The `speaker` names in the metadata were made up (they have since been removed).
- The "dinner noise" is Gaussian noise plus sine "clinks", unseeded (`generate_evaluation_dataset.py:113-126`).
- `make eval` *regenerates and overwrites* the committed clips first (Makefile:24-25).

Fix: keep the committed clips frozen, seed the noise, and state plainly in the docs that the eval set is 16 synthetic single-voice clips. Real recorded speech, or a public set such as LibriSpeech test-clean or Common Voice, is needed for any claim about real-world accuracy. That stays **unverified** until you provide or approve a dataset.

### M9. One diarizer is shared by all rooms and runs on a moving window (Medium)
`main.py:72` creates one diarizer; it runs on the last 2 s at every decode step (`ws.py:367-372`). Speakers from different rooms share clusters, and there is no lock across threads. Fix: one diarizer per room, run once per utterance. Its accuracy stays unverified without multi-speaker audio.

### M10. `/api/calibrate` measures nothing useful (Medium)
It times the *mock or offline* provider on 2 s of zeros, and on any exception returns `rtf=0.25` (`main.py:185-214`). It recommends the profiles `accurate`/`fast`, which don't exist; the real configs are `tiny`, `balanced` and `quality`. Fix: time the streaming engine on a real clip, surface errors, and return real profile names.

### M11. Other frontend defects (Medium/Low)
- Each 128-frame block of the worklet resampler gets 42 output samples where 42.67 are due at 48 kHz, so the effective rate is about 15.75 kHz, and it has no anti-alias filter (`pcm-recorder-processor.js:25`).
- `chime.ts:5` creates an `AudioContext` per alert and never closes it.
- `new RegExp` is built from raw correction text (`App.tsx:447`), so typing `c++` throws.
- The utterance list grows without limit (`:255`).
- LAN table-mic pairing can't work over plain HTTP, because `getUserMedia` needs a secure context.

### L1. Setup, dependencies, CI (Low)
- The README requirements path is wrong.
- `cryptography` is missing; `torch` and `torchaudio` are unused but cost several GB.
- There is no lockfile and no upper bounds, so a future `pip install` may break.
- The pytest-asyncio loop-scope warning is unset.
- No lint or type check runs.
- CI doesn't run the streaming tests.
- `FasterWhisperProvider` ignores `cpu_threads` (`faster_whisper_provider.py:331-336`), contradicting the "clamped to 4 threads" claim for that path.
- Docker doesn't copy `profiles/` and downloads the model at runtime (unverified: not built).

### L2. Docs and licences (Low)
- "Production Ready" and "Production" are not supported by the evidence.
- `docs/licences.md` claims bundled weights and lists unused components.
- OPUS-MT (CC-BY-4.0) would need attribution *if* shipped.
- Whisper weights are MIT and faster-whisper is MIT. No licence conflict found with the actual dependencies.

### L3. Personal health information in a public repo (Low, your decision)
README.md:14 and the eval sentences name a real person and describe their hearing loss and medications. I will not change this without your instruction. I'm flagging it because you will be presenting this repo publicly.

### L4. Optional local-LLM endpoint (Low)
`configs/*.yaml` → `llm.endpoint` can be pointed at any URL, which would send transcripts off-device. The default is the local rule engine, so this is fine by default. The privacy doc should say so.

---

## 3. Suspected problems you listed: verdicts

| Suspicion | Verdict | Key evidence |
|---|---|---|
| Lexicon makes WER worse (30.5 → 39.5 %) | **Confirmed**, and the numbers don't reproduce | Rerun gave 43.1 → 56.9 % raw and 38.1 → 39.9 % normalised. Eval confounds prompt with post-processing, scores case-sensitively and uses a state-dependent DB (H7, C6). |
| 0.4 ms TTFW implausible; transcripts wrong | **Confirmed** | Stale-event, shared-socket and finalize-race mechanism shown in `audit/diag_harness.py` (C6, H1). |
| Negative VAD wait, RTF > 2 | **Confirmed** | Produced by deleted server code; the current script reads fields that are never sent (C6). |
| Eval audio is synthetic TTS | **Confirmed** | One SAPI voice, fictional speaker labels, unseeded noise (M8). |
| "Production Ready" claims | **Confirmed false** | Section 1. |

---

## 4. Proposed Phase 2 order (one commit per item, failing test first)

1. **C2** Isolate the data dir so tests can't touch real data (needed before anything else can be tested safely).
2. **C1** Remove the browser cloud speech recognition.
3. **C3 + C4** Origin checks, localhost bind, pairing token, pack id validation and real checksum.
4. **C5** No silent mock fallback; startup fails loudly or reports health.
5. **C6** Fix the latency harness and eval scoring, delete invalid result files and unbacked numbers. Measurement comes before optimisation.
6. **H1 / H2 / H3** Session lock, window-offset cut, bounded buffer, room cleanup, all tested with a deterministic fake model.
7. **H4** Retention, delete-all and FKs.
8. **H5** Real offline mode with local model path, in-process guard and honest verify endpoint.
9. **H7** Measure lexicon variants on a held-out split, then fix or disable by default.
10. **H8, M1** Reconnect and stale closure.
11. **H6** Relabel translation and packs honestly.
12. **M2–M11, L1–L2** as time allows.
13. README and docs rewrite with only rerunnable numbers.

**Decisions I need from you:**
- (a) Approve this plan, or reorder it.
- (b) H6: relabel translation as a demo (recommended), or wire in a real OPUS-MT model?
- (c) M8: may I add a small public real-speech set (e.g. LibriSpeech test-clean subset, CC-BY-4.0) for WER, or keep only the synthetic clips and label them as such?
- (d) L3: keep or remove the personal details?
