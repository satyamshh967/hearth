# Architecture

One Python process (FastAPI) recognises speech and serves a React page. They talk over a WebSocket.
Measured numbers are in [benchmarks.md](benchmarks.md), message formats in [protocol.md](protocol.md).

```mermaid
flowchart LR
    Mic["Microphone (AudioWorklet)\n16 kHz mono, 40 ms frames\n+ capture time"] -->|binary frames| WS["WebSocket server\napi/ws.py"]
    WS --> VAD["Silero voice detector\nasr/voice_detector.py"]
    WS --> Stream["LocalAgreement streaming\nasr/streaming_engine.py"]
    Stream --> Whisper["Whisper base, int8, CPU\nasr/whisper_model.py"]
    WS --> Diar["Speaker clustering\ndiar/lightweight_centroid.py"]
    WS -->|streaming_update, final| Page["Captions"]
    WS --> DB[("SQLite\nstore/")]
    DB -->|the user's own words| Stream
    WS -.->|after the final caption| Rules["Alerts, quick replies\nllm/"]
    Rules -.-> Page
```

## From sound to text

1. **Capture.** `pcm-recorder-processor.js` resamples the microphone to 16 kHz and puts the capture time in
   front of every 40 ms frame. Delays can therefore be measured from the moment of speech.
2. **Speech or not.** Silero VAD, a small neural network, scores the audio. Speech opens an utterance, and 0.5 s
   without speech ends it. Silence is counted in audio samples, not clock time, so a slow network cannot fake a
   pause. An utterance is split after 30 s.
3. **Decode while speaking.** The current utterance is decoded again and again. Words that two decodes in a row
   agree on are *committed* and never change; the last two agreed words stay *tentative* and are shown fainter. This
   is the LocalAgreement method.
4. **Final caption.** When the utterance ends, the rest is decoded once more, sent as `final` and stored.
5. **Afterwards.** Name alerts and quick replies are worked out from the final text, so captions never wait for them.

Decodes and finals in one room take turns behind a lock. Without it, a slow update could arrive after the final
caption, or words could leak into the next sentence.

## Why it is as fast as it is

- **Shorter window.** Whisper normally pads every clip to 30 s. `whisper_model.py` trims that padding to a window
  of 10 to 30 s, depending on the speech.
- **One encoding instead of two.** Language detection and decoding use the same encoded audio.
- **Four threads** per decode (`cpu_threads` in `configs/balanced.yaml`).

What limits it: Whisper is not a streaming model. It needs about a second of audio before its guesses are useful, and
a word must appear in two decodes before it is committed.

## The user's own words

Words in the active profile, words the user adds and corrections they tap are put into Whisper's prompt (at most
40, newest last) from the next sentence on. An earlier version replaced similar-sounding words after recognition.
That made accuracy worse, so the server no longer does it; it survives in `asr/post_processor.py` only so that
`eval/run_eval.py` can show the comparison.

## Translation

- **Speech into English** (Listening mode, target English): Whisper's own translation. Its quality has not been
  measured.
- **Everything else is a demo:** a phrasebook of about 50 phrases. A sentence that is not in it is shown untranslated.

## Speakers

Each room keeps average spectral features per speaker and matches every new utterance to the closest one. This is a
simple heuristic, not a trained speaker model, and it has not been measured on real voices. Two people talking at
the same time are not separated.

## Modes

Live Captions, Live Listening, Face-to-Face Split and Text Only. They share one pipeline and differ in layout and
in whether a translation is requested.

## Where data goes

See [privacy.md](privacy.md).
