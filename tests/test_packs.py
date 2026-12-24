"""C4: importing a language pack must stay inside packs/ and verify the pack's real checksum."""
import hashlib
import json

import pytest

from services.core.packs.manager import LanguagePackManager


def _manifest(**over):
    return {"id": "pack-xx", "name": "X", "version": "1", "description": "", "languages": ["xx"], "size_mb": 1.0,
            "checksum_sha256": "0" * 64, "license": "MIT", "license_url": "", "asr_model": "", "tts_voice": "", **over}


def _content_sha256(folder):
    h = hashlib.sha256()
    for f in sorted(p for p in folder.rglob("*") if p.is_file() and p.name != "manifest.json"):
        h.update(f.relative_to(folder).as_posix().encode() + b"\0" + f.read_bytes())
    return h.hexdigest()


def test_manifest_id_cannot_escape_packs_dir(tmp_path):
    victim = tmp_path / "victim"
    victim.mkdir()
    (victim / "keep.txt").write_text("important")
    lpm = LanguagePackManager(packs_dir=str(tmp_path / "app" / "packs"))
    evil = tmp_path / "evil"
    evil.mkdir()
    (evil / "manifest.json").write_text(json.dumps(_manifest(id="../../victim")))
    with pytest.raises(ValueError):
        lpm.import_pack_from_folder(str(evil))
    assert (victim / "keep.txt").read_text() == "important"


def test_checksum_mismatch_is_rejected(tmp_path):
    lpm = LanguagePackManager(packs_dir=str(tmp_path / "packs"))
    src = tmp_path / "src"
    src.mkdir()
    (src / "model.bin").write_bytes(b"real weights")
    (src / "manifest.json").write_text(json.dumps(_manifest(id="pack-xx", checksum_sha256="0" * 64)))
    with pytest.raises(ValueError):
        lpm.import_pack_from_folder(str(src))
    assert not (tmp_path / "packs" / "pack-xx").exists()


def test_valid_pack_imports(tmp_path):
    lpm = LanguagePackManager(packs_dir=str(tmp_path / "packs"))
    src = tmp_path / "src"
    src.mkdir()
    (src / "model.bin").write_bytes(b"real weights")
    (src / "manifest.json").write_text(json.dumps(_manifest(id="pack-xx", checksum_sha256=_content_sha256(src))))
    assert lpm.import_pack_from_folder(str(src)).id == "pack-xx"
    assert (tmp_path / "packs" / "pack-xx" / "model.bin").read_bytes() == b"real weights"
    again = LanguagePackManager(packs_dir=str(tmp_path / "packs"))
    assert [p["id"] for p in again.list_packs()] == ["pack-xx"] and again.get_installed_languages() == ["xx"]
