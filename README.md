# Hearth

Private live captions on your own computer. Hearth shows what people say, as text, while they speak. No cloud, no
telemetry, and no internet needed after the first run.

[![Hearth CI](https://github.com/satyamshh967/hearth/actions/workflows/ci.yml/badge.svg)](https://github.com/satyamshh967/hearth/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Status](https://img.shields.io/badge/Status-Beta-yellow.svg)](docs/benchmarks.md)

![Hearth, designed like a red radio with a dark window: live captions of a family dinner, the sentence said to the reader lit up in yellow, and three quick replies below](docs/screenshots/captions.png)

## TL;DR

- **What I built:** streaming speech-to-text on local Whisper models, a personal vocabulary, speech detection that
  ignores noise, and an offline guard with automated tests.
- **Stack:** Python, FastAPI, Whisper (CTranslate2), React, TypeScript.
- **Speed:** first word on screen after about 1.1 s on a laptop CPU. The target is 0.5 s.
- **Where to look first:** [what an audit of the first version found, and how I fixed it](AUDIT.md).

## Why

Hearth was built for an older family member with hearing loss who struggled to follow conversations at noisy family
dinners. Cloud captioning apps lagged behind the conversation, mangled family names and needed a constant internet
connection.

It has been tested with computer-generated speech, not yet at a real dinner table.

## Quickstart

You need Python 3.12 and Node.js 24. The first run downloads the speech model (about 142 MB).

```bash
git clone https://github.com/satyamshh967/hearth.git
cd hearth
python -m venv venv
venv\Scripts\activate                 # Linux and macOS: source venv/bin/activate
pip install -r services/core/requirements.txt
python scripts/launch_hearth.py
```

This builds the web page, starts the server and opens `http://127.0.0.1:8000`. Useful options:

- `--offline` refuses every outside connection from the start (once the model has been downloaded)
- `--profile tiny` uses a smaller model: faster, less accurate
- `--host 0.0.0.0` lets a phone connect with a [pairing code](docs/lan-pairing.md)

## Features

| Feature | State |
|---|---|
| Live captions while someone speaks | Works |
| Your own names and words, tap a caption to correct it | Works |
| Ignores background noise, reconnects after a dropped connection | Works |
| Automatic deletion after 7 days, Delete Everything | Works |
| Export to SRT, VTT and Markdown | Works |
| Name alerts, quick replies, "What did I miss?" | Simple keyword rules. Settings chooses the words that count as calling you |
| Telling speakers apart | Experimental, not measured on real voices |
| Other languages into English captions | Uses Whisper's translation, quality not measured |
| English into other languages | Demo: about 50 fixed phrases |
| Phone as the table microphone | Built, not yet tested with a real phone |
| Reminders with calendar export | Not connected: the code exists, but nothing fills it yet |

People talking at the same time are not supported.

## Screenshots

| Home page, and your own words | On a phone, while someone speaks |
|---|---|
| <img src="docs/screenshots/home.png" width="560" alt="Home page: Talk goes in, words come out. A speaker grille shows the voice as dots, a dark window shows its captions, next to a round Start button"> <br> <img src="docs/screenshots/words.png" width="560" alt="Your words: a list of names, dishes and medicines that Hearth should recognise"> | <img src="docs/screenshots/phone.png" width="280" alt="Phone screen: settled words are white, words that may still change are grey"> |

These are from a real run with two computer voices; the text is what Hearth recognised. Dotted words are the ones it was
unsure of. It did not notice that two voices were speaking: telling speakers apart is experimental.

## Measured results

Intel i9-14900HX laptop, CPU only, Whisper base. 16 clips, 5 runs.

| | Median | 95th percentile |
|---|---|---|
| First word on screen, after speech starts | 1,112 ms | 1,176 ms |
| Final caption, after speech ends | 894 ms | 1,151 ms |

**Wrong words:** 17.6%, or 11.8% once personal words are added, on clips not used during development.

The clips are short sentences spoken by one computer voice. They are good for comparing versions, but they do not predict
how Hearth does with real people in a noisy room. Method, commands and before/after: [docs/benchmarks.md](docs/benchmarks.md).

## Privacy

- Audio is processed in memory and never saved.
- Transcripts stay in a local database file, which is not encrypted, for 7 days.
- Once the model is loaded, the server refuses connections to other computers. This is a guard inside the program, not a
  firewall: see [docs/privacy.md](docs/privacy.md).

## Tests

```bash
pytest tests                                          # server
cd apps/web && npm ci && npm test                     # web app
```

## Documentation

[Architecture](docs/architecture.md) · [Benchmarks](docs/benchmarks.md) · [Protocol](docs/protocol.md) ·
[Privacy](docs/privacy.md) · [Phone pairing](docs/lan-pairing.md) · [Licences](docs/licences.md) · [Audit](AUDIT.md)

## License

Apache License 2.0. Made by [satyamshh967](https://github.com/satyamshh967).
