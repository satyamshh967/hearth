"""H4: expired or deleted conversations must really be gone, from every table, memory and the file itself."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from services.core.store.lexicon import LexiconStore
from services.core.store.sessions import SessionStore


def count(store, table):
    with sqlite3.connect(store.db_path) as c:
        return c.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


@pytest.fixture
def store(tmp_path):
    return SessionStore(str(tmp_path / "r.db"))


def test_retention_removes_the_words_not_just_the_session_row(store):
    old, new = store.create_session("old"), store.create_session("new")
    for s in (old, new):
        store.append_utterance(s, "u", "Speaker 1", "private words")
        store.add_memory(s, "medicine", "t", "d")
    with sqlite3.connect(store.db_path) as c:
        c.execute("UPDATE sessions SET created_at = '2000-01-01 00:00:00' WHERE session_id = ?", (old,))
    store.auto_cleanup(7)
    assert (count(store, "sessions"), count(store, "utterances"), count(store, "memories")) == (1, 1, 1)
    assert store.get_session(new)["utterances"][0]["text"] == "private words"


def test_retention_also_removes_words_orphaned_by_the_old_bug(store):
    store.append_utterance("gone", "u", "Speaker 1", "orphan")
    with sqlite3.connect(store.db_path) as c:
        c.execute("DELETE FROM sessions")
    store.auto_cleanup(7)
    assert count(store, "utterances") == 0


def test_delete_everything_leaves_no_trace_in_the_database_file():
    from services.core.api import main

    secret = "zebra-harpsichord"
    main.session_store.append_utterance("s", "u", "Speaker 1", secret)
    main.session_store.rename_speaker("Speaker 1", secret + "-name")
    main.lexicon_store.record_correction("x", secret + "-word", secret + "-context")
    state = main.ws_server.get_or_create_state("R")
    state.diarizer.name_map["Speaker 1"] = secret
    state.recent_utterance_history.append({"speaker": "a", "text": secret})
    defaults = {"Hello", "Water"}

    r = TestClient(main.app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1)).post("/api/privacy/delete-all")

    assert r.status_code == 200
    with open(main.session_store.db_path, "rb") as f:
        assert secret.encode() not in f.read()
    assert state.recent_utterance_history == []
    assert secret not in str(state.diarizer.get_speakers())
    assert defaults <= {i["word"] for i in main.lexicon_store.get_all()}, "built-in words stay"
    del main.ws_server.states["R"]


def test_cleanup_repeats_while_the_app_runs(monkeypatch):
    from services.core.api import main

    calls = []
    monkeypatch.setattr(main.session_store, "auto_cleanup", lambda **kw: calls.append(kw))
    monkeypatch.setattr(main, "CLEANUP_INTERVAL_SEC", 0.02)
    with TestClient(main.app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1)) as client:
        import time
        time.sleep(0.4)
        client.get("/api/health")
    assert len(calls) >= 2


def test_sentences_kept_with_corrections_expire_too(tmp_path):
    lex = LexiconStore(str(tmp_path / "l.db"))
    lex.record_correction("matt forman", "Metformin", "an old private sentence")
    with sqlite3.connect(lex.db_path) as c:
        c.execute("UPDATE corrections SET timestamp = '2000-01-01 00:00:00'")
    lex.record_correction("rowty", "Roti", "a recent sentence")
    lex.forget_old_context(7)
    assert {c["corrected"]: c["context"] for c in lex.get_corrections()} == {"Metformin": None, "Roti": "a recent sentence"}
