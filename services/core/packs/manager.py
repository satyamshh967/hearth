"""
Language packs: import and checksum verification only.

Nothing in Hearth loads a pack's models yet. Speech recognition uses one multilingual Whisper model
for every language. The importer exists so that a pack from a USB drive can be checked safely.
"""

import json
import hashlib
import os
import re
import shutil
from pathlib import Path
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class PackManifest(BaseModel):
    id: str
    name: str
    version: str
    description: str
    languages: List[str]
    size_mb: float
    checksum_sha256: str
    license: str
    license_url: str
    asr_model: str
    mt_models: Dict[str, str] = Field(default_factory=dict) # e.g. {"en_es": "opus-mt-en-es"}
    tts_voice: str
    is_installed: bool = False
    is_bundled: bool = False


PACK_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def pack_content_sha256(folder: Path) -> str:
    """SHA-256 over every file in the pack except manifest.json (sorted relative path + NUL + bytes)."""
    h = hashlib.sha256()
    for f in sorted(p for p in folder.rglob("*") if p.is_file() and p.name != "manifest.json"):
        h.update(f.relative_to(folder).as_posix().encode() + b"\0" + f.read_bytes())
    return h.hexdigest()


class LanguagePackManager:
    def __init__(self, packs_dir: str = "packs"):
        self.packs_dir = Path(packs_dir)
        self.packs_dir.mkdir(parents=True, exist_ok=True)
        self.installed_packs: Dict[str, PackManifest] = {}
        self._init_local_packs()

    def _init_local_packs(self):
        # Scan packs_dir for existing manifests
        for manifest_path in self.packs_dir.glob("*/manifest.json"):
            try:
                with open(manifest_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    p = PackManifest(**data)
                    p.is_installed = True
                    self.installed_packs[p.id] = p
            except Exception:
                pass

    def list_packs(self) -> List[Dict]:
        """Packs that were actually imported."""
        return [p.model_dump() for p in self.installed_packs.values()]

    def get_installed_languages(self) -> List[str]:
        langs = set()
        for p in self.installed_packs.values():
            langs.update(p.languages)
        return sorted(list(langs))

    def import_pack_from_folder(self, source_folder: str) -> PackManifest:
        """Air-gapped installation: imports a language pack from a folder or USB drive."""
        src = Path(source_folder)
        manifest_file = src / "manifest.json"
        if not manifest_file.exists():
            raise FileNotFoundError(f"manifest.json not found in {source_folder}")

        with open(manifest_file, "r", encoding="utf-8") as f:
            data = json.load(f)
            manifest = PackManifest(**data)

        # The manifest is untrusted input: its id becomes a directory we delete and replace.
        if not PACK_ID_RE.match(manifest.id):
            raise ValueError(f"Invalid pack id: {manifest.id!r}")
        dest_dir = (self.packs_dir / manifest.id).resolve()
        if dest_dir.parent != self.packs_dir.resolve():
            raise ValueError(f"Pack id escapes packs directory: {manifest.id!r}")
        actual = pack_content_sha256(src)
        if actual != manifest.checksum_sha256.lower():
            raise ValueError(f"Checksum mismatch for {manifest.id}: manifest {manifest.checksum_sha256}, actual {actual}")

        if dest_dir.exists():
            shutil.rmtree(dest_dir)
        shutil.copytree(src, dest_dir)

        manifest.is_installed = True
        self.installed_packs[manifest.id] = manifest
        return manifest

    def remove_pack(self, pack_id: str) -> bool:
        if pack_id in self.installed_packs:
            del self.installed_packs[pack_id]
            dest_dir = self.packs_dir / pack_id
            if dest_dir.exists():
                shutil.rmtree(dest_dir)
            return True
        return False
