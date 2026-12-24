# Hearth WebSocket Protocol Specification 

The messages between the web app and the server.

---

## 1. Connection Endpoint

```
ws://<HOST>:<PORT>/ws?room=<ROOM_ID>&role=<ROLE>[&token=<PAIRING_TOKEN>]
```

- **`room`** (string): Unique pairing identifier (e.g., `TABLE-4821`). All clients in a room see the same captions.
- **`role`** (string):
  - `all`: Standard mode (device acts as both microphone and caption display).
  - `mic`: Microphone-only device (e.g. smartphone placed in the center of the dining table).
  - `display`: Display-only device (e.g. tablet propped up in front of Dadaji or TV).

---

## 2. Client -> Server Messages

- **`token`**: needed by every client that is not on the server's own computer. The connection is refused
  without it, or when it comes from another website.

A room and its session survive 60 seconds without clients, so a client that reconnects carries on.

### 2.1 Audio Frames (Binary)
- **Format**: int16 mono PCM at 16,000 Hz, little endian. The web app sends 640 samples (40 ms) at a time.
- **Optional header**: 8 bytes, a little-endian float64 with the capture time in Unix seconds.
- Send continuously, including silence: pauses are how the server knows that a sentence has ended.
- Frames that are not a whole number of samples are ignored.

### 2.2 Text / JSON Messages

#### Rename Speaker
Names a speaker in this room, for sentences from now on:
```json
{
  "type": "rename_speaker",
  "speaker_id": "Speaker 2",
  "new_name": "Chachi"
}
```

#### Correct Word ("Correct-to-Learn Loop")
Stores a correction. The corrected word is given to the speech model from the next sentence on:
```json
{
  "type": "correct_word",
  "original": "matt forman",
  "corrected": "Metformin",
  "context": "did you take your matt forman today"
}
```

#### Catch-up Request ("What Did I Miss?")
Requests a 2-sentence conversational summary of the last 60–90 seconds:
```json
{
  "type": "catchup"
}
```

#### Request Plain Language Simplification
Translates medical/complex captions into everyday language for doctor visit mode:
```json
{
  "type": "request_plain_language",
  "utt_id": "8f3b2a1c",
  "text": "The patient presents with bilateral sensorineural presbycusis and postprandial hyperglycemia."
}
```

---

## 3. Server -> Client Messages

#### 3.1 Status
Sent on connection, and with only the changed fields when a setting changes:
```json
{
  "type": "status",
  "profile": "balanced",
  "model": "base",
  "mode": "captions",
  "source_lang": "auto",
  "target_lang": "en",
  "active_profile": "Default (General)",
  "profile_id": "default",
  "vocatives": ["hey", "listen", "excuse me"],
  "room_id": "TABLE-4821",
  "session_id": "a1b2c3d4",
  "speakers": {"Speaker 1": "Chachi"}
}
```

#### 3.2 Streaming update
Sent while someone is speaking. Committed words no longer change; tentative ones may.
```json
{
  "type": "streaming_update",
  "utt_id": "c4d5e6f7",
  "speaker_id": "Speaker 1",
  "speaker": "Chachi",
  "committed_source": "Chachi is coming",
  "tentative_source": "for dinner",
  "committed_translated": "",
  "tentative_translated": "",
  "source_lang": "auto",
  "target_lang": "en",
  "mode": "captions",
  "t_capture": 1798102800.12,
  "t_audio": 1798102802.4,
  "latency_breakdown": {"asr_inference_ms": 512.3}
}
```
- `t_capture`: when the sentence started. `t_audio`: when the newest audio behind this update was captured, so
  *now − t_audio* is how far captions are behind speech. Both are on the clock of the device with the microphone.

#### 3.3 Final caption
Sent once per sentence. No update with the same `utt_id` follows it.
```json
{
  "type": "final",
  "utt_id": "c4d5e6f7",
  "speaker_id": "Speaker 1",
  "speaker": "Chachi",
  "text": "Chachi is coming for dinner.",
  "translated_text": "",
  "lang": "auto",
  "task": "transcribe",
  "start": 12.4,
  "end": 14.9,
  "latency_ms": 1010.0,
  "words": [{"w": "Chachi", "conf": 0.98}]
}
```
- `latency_ms`: from the end of speech to this message. It includes the 0.5 s pause that ends a sentence.
- `start`, `end`: seconds of audio received since the room was opened.
- `translated_text` is empty when there is no translation (see the README).

#### 3.4 Addressed-to-Me Alert
Emitted when the speech directly addresses the target user:
```json
{
  "type": "alert",
  "kind": "name",
  "utt_id": "c4d5e6f7",
  "vocative": "Dadaji",
  "urgency": "high",
  "reasoning": "Direct question asking Dadaji for preference."
}
```

#### 3.5 Quick Replies Suggestions
Emitted when a conversational question is directed at Dadaji:
```json
{
  "type": "suggestions",
  "utt_id": "c4d5e6f7",
  "replies": [
    {"label": "Yes, a little", "text": "Haan beta, bas thodi si de do."},
    {"label": "No, full", "text": "Nahin beta, mera pet bhar gaya hai, shukriya."},
    {"label": "Later please", "text": "Thoda baad mein lena, abhi theek hai."}
  ]
}
```

#### 3.6 Catch-up Recap
Response to the "What did I miss?" button:
```json
{
  "type": "recap",
  "text": "Chachi, Bhaiya were talking about travel plans and work schedules. Most recently: \"The train leaves at nine on Sunday.\"",
  "topic": "Travel plans and work schedules",
  "speakers": ["Chachi", "Bhaiya"]
}
```
