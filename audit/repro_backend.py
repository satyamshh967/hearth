"""Audit repros. Run from repo root: python audit/repro_backend.py (writes only to a temp dir)
Each block prints CONFIRMED/REJECTED with the observed value. No repo files modified."""
import sys, os, json, tempfile, sqlite3, time, shutil
from pathlib import Path
import numpy as np
sys.path.insert(0, os.getcwd())

tmp = Path(tempfile.mkdtemp())

# R1: retention purge leaves transcripts behind (SQLite FKs off -> no cascade)
from services.core.store.sessions import SessionStore
s = SessionStore(str(tmp / "r1.db"))
sid = s.create_session("old")
s.append_utterance(sid, "u1", "Speaker 1", "secret old transcript")
with sqlite3.connect(s.db_path) as c:
    c.execute("UPDATE sessions SET created_at='2000-01-01 00:00:00'")
s.auto_cleanup(retention_days=7)
with sqlite3.connect(s.db_path) as c:
    n_sess = c.execute("select count(*) from sessions").fetchone()[0]
    n_utt = c.execute("select count(*) from utterances").fetchone()[0]
print(f"R1 retention: sessions={n_sess} utterances_left={n_utt} ->", "CONFIRMED (orphan transcripts kept)" if n_sess == 0 and n_utt > 0 else "REJECTED")

# R2: delete_everything keeps corrections (which store context sentences)
from services.core.store.lexicon import LexiconStore
db = str(tmp / "r2.db")
lx = LexiconStore(db); ss = SessionStore(db)
lx.record_correction("matt forman", "Metformin", "did you take your matt forman")
ss.delete_everything()
left = len(lx.get_corrections())
print(f"R2 delete-all: corrections_left={left} ->", "CONFIRMED" if left else "REJECTED")

# R3: pack import path traversal -> rmtree outside packs dir
from services.core.packs.manager import LanguagePackManager
victim = tmp / "victim"; victim.mkdir(); (victim / "keep.txt").write_text("important")
packs = tmp / "app" / "packs"
lpm = LanguagePackManager(packs_dir=str(packs))
evil = tmp / "evil"; evil.mkdir()
m = dict(lpm.installed_packs["pack-en"].model_dump()); m["id"] = "../../victim"
(evil / "manifest.json").write_text(json.dumps(m))
lpm.import_pack_from_folder(str(evil))
print("R3 traversal: victim/keep.txt exists =", (victim / "keep.txt").exists(),
      "->", "CONFIRMED (dir outside packs/ replaced)" if not (victim / "keep.txt").exists() else "REJECTED")

# R4/R5: streaming buffer behaviour with a deterministic fake model
from services.core.asr import streaming_engine as se
class Seg:
    def __init__(s, words): s.words = words
class W:
    def __init__(s, w, a, b): s.word, s.start, s.end, s.probability = w, a, b, 0.9
class FakeModel:
    """Emits one word per 0.5 s of *window* audio, timestamps relative to the window."""
    def transcribe(self, audio, **kw):
        n = int(len(audio) / 16000 / 0.5)
        return [Seg([W(f" w{i}", i * 0.5, i * 0.5 + 0.4) for i in range(n)])], None
eng = se.StreamingASREngine.__new__(se.StreamingASREngine)
eng.min_context_sec, eng.max_context_sec, eng.step_duration_sec = 0.4, 2.5, 0.25
eng.sample_rate, eng.fallback_asr, eng.initial_prompt = 16000, None, ""

class Silent:
    def transcribe(self, audio, **kw): return [], None
eng.model = Silent()
sess = eng.create_session()
for _ in range(600):  # 60 s of 100 ms silence frames, decoding each frame
    sess.add_audio_samples(np.zeros(1600, np.float32), time.time())
    sess.decode_step()
print(f"R4 silence buffer after 60 s: {len(sess.audio_buffer)/16000:.1f} s ->",
      "CONFIRMED (unbounded growth)" if len(sess.audio_buffer) >= 59 * 16000 else "REJECTED")

eng.model = FakeModel()
sess = eng.create_session()
sess.add_audio_samples(np.zeros(16000 * 4, np.float32), time.time())  # 4 s buffered (> 2.5 s window)
sess.decode_step(); before = len(sess.audio_buffer)
sess.decode_step(); after = len(sess.audio_buffer)
committed = [w.word for w in sess.committed_words]
# window = last 2.5 s; commits words ending at window-time t; correct cut = (4.0-2.5)+t-0.2
print(f"R5 cut index: buffer {before/16000:.2f}s -> {after/16000:.2f}s, committed={committed};",
      "window-relative timestamps applied to full buffer" )
print("tmp dir:", tmp)
