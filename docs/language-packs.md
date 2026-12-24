# Language packs

**Status: importer only. Nothing in Hearth loads a pack's models yet.**

Speech recognition uses one multilingual Whisper model for every language, so no pack is needed to
caption another language. Packs were meant to add translation models and voices.

What exists is `POST /api/packs/import` with `{"source_folder": "..."}`. It copies a pack folder into
`packs/`, and refuses it if:

- the pack id is anything but lower-case letters, digits and hyphens (an id like `../../x` could
  otherwise make the importer delete and replace another folder);
- the SHA-256 of the files does not match `checksum_sha256` in `manifest.json`. The hash covers every file
  except the manifest: sorted relative path, a zero byte, then the bytes. See `pack_content_sha256()` in
  `services/core/packs/manager.py`.

`GET /api/packs` lists the packs that were imported. The fields of `manifest.json` are defined by
`PackManifest` in the same file. Tests: `tests/test_packs.py`.
