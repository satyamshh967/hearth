# Licences

Checked on 2026-12-24 against the metadata of the installed packages, at the versions pinned in
`services/core/requirements.txt` and `apps/web/package-lock.json`. Hearth itself is Apache-2.0.

## Models

| Model | Used for | Licence | How it arrives |
|---|---|---|---|
| Whisper tiny / base / small, converted by Systran for faster-whisper | Speech recognition, and speech translation into English | MIT | Downloaded from Hugging Face on the first run |
| Silero VAD v6 | Noticing when someone speaks | MIT | Inside the faster-whisper package |

No machine-translation or text-to-speech model is used. "Speak" buttons use the browser's own voices.

## Python packages

| Package | Licence |
|---|---|
| faster-whisper, CTranslate2, onnxruntime, FastAPI, pydantic, PyYAML, RapidFuzz, pytest | MIT |
| uvicorn, Starlette, httpx, websockets, NumPy, SciPy, soundfile, PyAV | BSD-3-Clause |
| huggingface-hub, tokenizers, jiwer, pytest-asyncio | Apache-2.0 |
| cryptography | Apache-2.0 or BSD-3-Clause |

PyAV's wheels contain FFmpeg libraries (LGPL). Check their terms before redistributing a bundled build.

## Web packages

| Package | Licence |
|---|---|
| React, React DOM, qrcode, Vite, Tailwind CSS, PostCSS, Autoprefixer | MIT |
| lucide-react | ISC |
| TypeScript | Apache-2.0 |

## Fonts

Both are bundled under the SIL Open Font License 1.1, with their licence texts next to them in `apps/web/src/fonts/`:

- Atkinson Hyperlegible Next, by the Braille Institute, for everything people read
- Host Grotesk, by Element Type, for headings and buttons
