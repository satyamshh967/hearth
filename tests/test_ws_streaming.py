"""H1/H3/M2/M3/M4: the live WebSocket path, end to end, with a deterministic model."""
import asyncio
import json
import time

import numpy as np
import pytest

from services.core.api import ws as ws_module
from services.core.api.ws import HearthWSServer
from services.core.asr.mock_provider import MockASRProvider
from services.core.asr.streaming_engine import StreamingASREngine
from services.core.config import DiarizationConfig, HearthConfig
from services.core.diar.lightweight_centroid import LightweightCentroidDiarizer
from services.core.llm.rule_fallback import RuleBasedLLMFallback
from services.core.store.lexicon import LexiconStore
from services.core.store.sessions import SessionStore

from .fakes import SR, FakeWhisper, frames, silence, speech, text


class FakeSocket:
    """The slice of starlette's WebSocket that the server uses."""

    def __init__(self):
        self.sent, self.inbox = [], asyncio.Queue()

    async def accept(self):
        pass

    async def send_text(self, raw):
        self.sent.append(json.loads(raw))
        await asyncio.sleep(0)

    async def receive(self):
        return await self.inbox.get()

    def feed(self, audio):
        for f in frames(audio):
            self.inbox.put_nowait({"type": "websocket.receive", "bytes": f})

    def hang_up(self):
        self.inbox.put_nowait({"type": "websocket.disconnect", "code": 1006})

    def of(self, kind):
        return [m for m in self.sent if m["type"] == kind]


@pytest.fixture
def server(tmp_path):
    store = str(tmp_path / "t.db")
    return HearthWSServer(
        config=HearthConfig(), asr_provider=MockASRProvider(),
        make_diarizer=lambda: LightweightCentroidDiarizer(DiarizationConfig()), llm_provider=RuleBasedLLMFallback(),
        session_store=SessionStore(store), lexicon_store=LexiconStore(store),
        streaming_engine=StreamingASREngine(model=FakeWhisper(delay=0.02), step_duration_sec=0.02),
    )


async def until(condition, timeout=10.0):
    deadline = time.monotonic() + timeout  # not a sleep count: short sleeps can return at once on Windows
    while not condition():
        assert time.monotonic() < deadline, "timed out"
        await asyncio.sleep(0.02)


async def converse(server, audio, finals, speed=None):
    """Play audio to the server, all at once or at `speed` x real time, and wait for its finals."""
    sock = FakeSocket()
    task = asyncio.create_task(server.handle_websocket(sock, "R"))
    t0 = time.monotonic()
    for i, f in enumerate(frames(audio)):
        while speed and time.monotonic() - t0 < i * 0.04 / speed:
            await asyncio.sleep(0.02)
        sock.inbox.put_nowait({"type": "websocket.receive", "bytes": f})
    await until(lambda: len(sock.of("final")) >= finals)
    await asyncio.sleep(0.2)
    return sock, task


@pytest.mark.asyncio
@pytest.mark.parametrize("speed", [None, 8])
async def test_utterances_do_not_leak_into_each_other(server, speed):
    said = [[1, 2, 3, 4, 5], [6, 7], [8, 9, 10, 11, 12, 13, 14], [15, 16, 1]]
    audio = np.concatenate([np.concatenate([speech(s), silence(0.6)]) for s in said])
    sock, task = await converse(server, audio, finals=4, speed=speed)
    finals = sock.of("final")
    assert [f["text"] for f in finals] == [text(s) for s in said]
    assert len({f["utt_id"] for f in finals}) == 4
    closed = set()
    for m in sock.sent:
        if m["type"] == "final":
            closed.add(m["utt_id"])
        if m["type"] == "streaming_update":
            assert m["utt_id"] not in closed, "update arrived after its utterance was final"
    task.cancel()


@pytest.mark.asyncio
async def test_words_stream_before_the_speaker_stops(server):
    sock, task = await converse(server, np.concatenate([speech(range(16)), silence(0.6)]), finals=1, speed=8)
    assert any(m["committed_source"] for m in sock.of("streaming_update"))
    task.cancel()


@pytest.mark.asyncio
async def test_silence_uses_no_memory_and_no_model_time(server):
    sock = FakeSocket()
    task = asyncio.create_task(server.handle_websocket(sock, "R"))
    sock.feed(silence(120))
    await until(lambda: sock.inbox.empty())
    await asyncio.sleep(0.1)
    assert len(server.states["R"].streaming_session.audio_buffer) <= SR
    assert server.streaming_engine.model.calls == 0
    assert sock.of("final") == [] and sock.of("streaming_update") == []
    task.cancel()


@pytest.mark.asyncio
async def test_nonstop_speech_is_split_into_bounded_utterances(server):
    ks = [k % 17 for k in range(200)]  # 80 s without a pause
    sock, task = await converse(server, np.concatenate([speech(ks), silence(0.6)]), finals=2)
    await until(lambda: sum(len(f["text"].split()) for f in sock.of("final")) >= 200)
    assert " ".join(f["text"] for f in sock.of("final")) == text(ks)
    assert max(len(f["text"].split()) for f in sock.of("final")) * 0.4 <= ws_module.MAX_UTTERANCE_SEC + 1
    task.cancel()


@pytest.mark.asyncio
async def test_disconnect_mid_sentence_keeps_the_words_and_frees_the_room(server, monkeypatch):
    monkeypatch.setattr(ws_module, "ROOM_GRACE_SEC", 0.05)
    sock = FakeSocket()
    task = asyncio.create_task(server.handle_websocket(sock, "R"))
    sock.feed(speech([1, 2, 3, 4]))
    sock.hang_up()
    await asyncio.wait_for(task, 5)
    sid = server.session_store.list_sessions()[0]["session_id"]
    assert [u["text"] for u in server.session_store.get_session(sid)["utterances"]] == [text([1, 2, 3, 4])]
    await until(lambda: server.states == {})
    assert server.manager.rooms == {}


@pytest.mark.asyncio
async def test_quick_reconnect_continues_the_same_session(server):
    first, second = FakeSocket(), FakeSocket()
    task = asyncio.create_task(server.handle_websocket(first, "R"))
    first.hang_up()
    await asyncio.wait_for(task, 5)
    task = asyncio.create_task(server.handle_websocket(second, "R"))
    await until(lambda: second.sent)
    assert second.sent[0]["session_id"] == first.sent[0]["session_id"]
    task.cancel()


@pytest.mark.asyncio
async def test_malformed_frames_are_skipped_not_fatal(server):
    sock = FakeSocket()
    task = asyncio.create_task(server.handle_websocket(sock, "R"))
    for bad in (b"\x01\x02\x03", b"\x00"):
        sock.inbox.put_nowait({"type": "websocket.receive", "bytes": bad})
    for bad in ("not json", "[]", '{"type": "set_mode", "mode": "nonsense"}', '{"type": 5}'):
        sock.inbox.put_nowait({"type": "websocket.receive", "text": bad})
    sock.feed(np.concatenate([speech([1, 2, 3]), silence(0.6)]))
    await until(lambda: sock.of("final"))
    assert sock.of("final")[0]["text"] == text([1, 2, 3])
    assert server.states["R"].mode == "captions"
    task.cancel()


@pytest.mark.asyncio
async def test_stored_timing_and_confidence_are_measured(server):
    audio = np.concatenate([silence(1.0), speech([1, 2, 3]), silence(2.0), speech([4, 5]), silence(0.6)])
    sock, task = await converse(server, audio, finals=2)
    a, b = sock.of("final")
    assert (a["start"], a["end"]) == (pytest.approx(1.0, abs=0.02), pytest.approx(2.1, abs=0.02))
    assert b["start"] == pytest.approx(4.2, abs=0.02)
    rows = server.session_store.get_session(server.states["R"].session_id)["utterances"]
    assert rows[1]["start_sec"] == pytest.approx(4.2, abs=0.02)
    assert rows[0]["confidence"] == pytest.approx(0.8, abs=0.01)
    task.cancel()


@pytest.mark.asyncio
async def test_a_client_leaving_during_a_broadcast_does_not_break_the_others(server):
    m = server.manager
    stays, leaves = FakeSocket(), FakeSocket()
    await m.connect(stays, "R")
    await m.connect(leaves, "R")

    async def leave_while_sending(_):
        m.disconnect(leaves)
        await asyncio.sleep(0)

    leaves.send_text = leave_while_sending
    await m.broadcast("R", {"type": "x"})
    await m.broadcast("R", {"type": "y"})
    assert [s["type"] for s in stays.sent] == ["x", "y"]


@pytest.mark.asyncio
async def test_words_the_user_adds_reach_the_model(server):
    """H7: they were only stored, never used, while a 'fuzzy correction' step made accuracy worse."""
    audio = np.concatenate([speech([1, 2, 3]), silence(0.6)])
    sock, task = await converse(server, audio, finals=1)
    assert "Khichdi" not in server.streaming_engine.model.prompts[-1]

    server.lexicon_store.add_or_update("Khichdi")
    sock.inbox.put_nowait({"type": "websocket.receive",
                           "text": json.dumps({"type": "correct_word", "original": "matt", "corrected": "Metformin"})})
    sock.feed(audio)
    await until(lambda: len(sock.of("final")) == 2)
    assert server.streaming_engine.model.prompts[-1].endswith("Khichdi, Metformin")

    server.lexicon_store.reset()
    sock.feed(audio)
    await until(lambda: len(sock.of("final")) == 3)
    assert "Khichdi" not in server.streaming_engine.model.prompts[-1]
    task.cancel()


@pytest.mark.asyncio
async def test_corrections_do_not_rewrite_the_profile_files(server):
    """M7: they are tracked by git."""
    before = {p.name: p.read_bytes() for p in server.profile_manager.profiles_dir.glob("*.yaml")}
    await server._process_json_message(FakeSocket(), server.get_or_create_state("R"),
                                       json.dumps({"type": "correct_word", "original": "a", "corrected": "Zanzibar"}))
    after = {p.name: p.read_bytes() for p in server.profile_manager.profiles_dir.glob("*.yaml")}
    changed = [n for n in before if after[n] != before[n]]
    for n in changed:
        (server.profile_manager.profiles_dir / n).write_bytes(before[n])
    assert changed == []


@pytest.mark.asyncio
async def test_a_failed_decode_does_not_leak_audio_for_the_rest_of_the_session(server, monkeypatch):
    model, real = server.streaming_engine.model, server.streaming_engine.model.transcribe
    monkeypatch.setattr(model, "transcribe", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("decode failed")))
    sock = FakeSocket()
    task = asyncio.create_task(server.handle_websocket(sock, "R"))
    sock.feed(np.concatenate([speech([1, 2, 3]), silence(0.6)]))
    await until(lambda: sock.inbox.empty() and not server._tasks)
    monkeypatch.setattr(model, "transcribe", real)
    sock.feed(silence(60))
    await until(lambda: sock.inbox.empty())
    await asyncio.sleep(0.1)
    assert len(server.states["R"].streaming_session.audio_buffer) <= SR
    sock.feed(np.concatenate([speech([4, 5]), silence(0.6)]))
    await until(lambda: sock.of("final"))
    assert sock.of("final")[0]["text"] == text([4, 5])
    task.cancel()


@pytest.mark.asyncio
async def test_words_heard_just_before_the_end_are_shown_while_the_final_is_prepared(server):
    server.streaming_engine.model.delay = 0.4
    audio = np.concatenate([speech(range(4)), silence(0.6)])  # the first decode is still running when speech ends
    sock, task = await converse(server, audio, finals=1, speed=4)
    assert [m["type"] for m in sock.sent if m["type"] in ("streaming_update", "final")] == ["streaming_update", "final"]
    task.cancel()


@pytest.mark.asyncio
async def test_each_room_has_its_own_speakers_and_each_utterance_is_judged_once(server):
    """M9: one shared diarizer mixed up rooms, and re-judging every step dragged voices together."""
    audio = np.concatenate([speech(range(10)), silence(0.6)])
    first, task = await converse(server, audio, finals=1, speed=8)
    final = first.of("final")[0]
    assert (final["speaker_id"], final["speaker"]) == ("Speaker 1", "Speaker 1")
    assert {m["speaker"] for m in first.of("streaming_update")} == {"Speaker 1"}
    assert server.states["R"].diarizer.counts == {"Speaker 1": 1}

    await server._process_json_message(first, server.states["R"],
                                       json.dumps({"type": "rename_speaker", "speaker_id": "Speaker 1", "new_name": "Ann"}))
    assert server.states["R"].diarizer.get_speakers() == {"Speaker 1": "Ann"}
    assert server.get_or_create_state("other room").diarizer.get_speakers() == {}
    task.cancel()
