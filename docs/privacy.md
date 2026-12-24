# Privacy and security

What Hearth does, how it is enforced, and where the limits are.

## What stays on the computer

- **Audio** is processed in memory and never written to disk.
- **Speech recognition** runs on this computer, with faster-whisper.
- **Transcripts** are stored in `services/core/data/hearth.db` (SQLite, not encrypted).
- There is no telemetry.

## When Hearth uses the network

1. **The first run downloads the speech model** from Hugging Face. Later starts load it from disk and make
   no outside connection.
2. **A local language model**, only if you set `llm.provider: openai_local`. Its address may be another
   machine; the privacy panel then names it.
3. **The "Speak" buttons** use the browser's speech voices. Some browsers offer voices that run in the cloud.
   Hearth does not control that.

## How offline mode is enforced

`services/core/offline.py` replaces the functions Python uses to open connections, inside the server process.
Anything that is not addressed to this computer is refused and counted. It switches on once the model is
loaded, or from the very start with:

```bash
python scripts/launch_hearth.py --offline
```

`GET /api/privacy/verify-offline`, and the privacy panel in the app, report what the guard has seen.

**Limit:** it is a guard inside Python, not a firewall. Native code in a library could bypass it. For a
hard guarantee, block the process in your firewall or unplug the network.

## Who can reach the server

- By default it listens on `127.0.0.1` only.
- Requests from other websites are refused, including through DNS rebinding (a site pointing its own domain
  at your computer).
- Other devices need the pairing token in the QR code. It changes at every start unless you set
  `HEARTH_PAIRING_TOKEN`.
- Anyone who can use this computer's account can read the database file.

## Deleting

- Transcripts older than 7 days (`privacy.transcript_retention_days`) are erased at start and every hour.
  Sentences stored with word corrections expire at the same age.
- **Delete Everything** removes transcripts, reminders, speaker names, corrections and added words, clears what
  is in memory, and rewrites the database file so that the text does not remain in unused space.
- Copies made by backups, disk snapshots or a synced folder such as OneDrive are outside Hearth's control.

## Tests

`tests/test_offline.py`, `tests/test_offline_privacy.py`, `tests/test_retention.py`, `tests/test_security.py`,
`tests/test_frontend_privacy.py`.
