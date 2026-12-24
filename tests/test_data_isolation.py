"""C2: tests (and any caller) must be able to keep Hearth's SQLite data out of the repo's real data dir."""
from pathlib import Path

from services.core.store.lexicon import LexiconStore
from services.core.store.sessions import SessionStore

REPO_DB = (Path(__file__).resolve().parent.parent / "services" / "core" / "data" / "hearth.db").resolve()


def test_stores_honour_hearth_data_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("HEARTH_DATA_DIR", str(tmp_path))
    assert Path(SessionStore().db_path).parent == tmp_path
    assert Path(LexiconStore().db_path).parent == tmp_path


def test_app_under_test_never_uses_the_real_database():
    import services.core.api.main as app_module

    assert Path(app_module.session_store.db_path).resolve() != REPO_DB
    assert Path(app_module.lexicon_store.db_path).resolve() != REPO_DB
