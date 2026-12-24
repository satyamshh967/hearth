"""
Hearth WebSocket Server
Routes real-time audio streams and events with sub-500ms streaming latency:
- Streaming LocalAgreement ASR engine (isolated compute threads, zero thread thrashing)
- Real-time clause streaming MT translation with terminology protection
- 5 operational modes (Captions, Listening, Conversation, Text Only, Custom)
- Asynchronous intelligence and ambient alerts
- Backpressure governor to prevent audio buffer latency growth
"""

import asyncio
import json
import logging
import struct
import time
import uuid
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional, Set
import numpy as np
from fastapi import WebSocket, WebSocketDisconnect

from ..config import HearthConfig
from ..asr.provider import ASRProvider
from ..asr.mock_provider import MockASRProvider
from ..asr.voice_detector import VolumeDetector
from ..asr.streaming_engine import StreamingASREngine, StreamingSession
from ..translation.streaming_translator import StreamingTranslator
from ..profiles.profile_manager import ProfileManager, Profile
from ..packs.manager import LanguagePackManager
from ..diar.provider import DiarizerProvider, SpeakerSegment
from ..llm.provider import LLMProvider
from ..store.sessions import SessionStore
from ..store.lexicon import LexiconStore

logger = logging.getLogger(__name__)

SAMPLE_RATE = 16000
END_OF_SPEECH_SEC = 0.50
PRE_ROLL_SEC = 0.30  # audio kept from before speech was detected, so soft first sounds are not clipped
# shortcut: a hard split can cut a word in half; look for the quietest moment if that shows up in practice
MAX_UTTERANCE_SEC = 30.0
ROOM_GRACE_SEC = 60.0  # how long an empty room keeps its session, so a dropped client can come back to it
MODES = {"captions", "listening", "conversation", "text_only", "custom"}


class ConnectionManager:
    """Manages active WebSocket connections grouped by room code."""
    def __init__(self):
        self.rooms: Dict[str, Set[WebSocket]] = {}
        self.ws_to_room: Dict[WebSocket, str] = {}
        self.ws_to_role: Dict[WebSocket, str] = {}

    async def connect(self, websocket: WebSocket, room_id: str, role: str = "all"):
        await websocket.accept()
        if room_id not in self.rooms:
            self.rooms[room_id] = set()
        self.rooms[room_id].add(websocket)
        self.ws_to_room[websocket] = room_id
        self.ws_to_role[websocket] = role
        logger.info(f"WebSocket connected: room={room_id}, role={role}, total={len(self.rooms[room_id])}")

    def disconnect(self, websocket: WebSocket):
        room_id = self.ws_to_room.get(websocket)
        if room_id and room_id in self.rooms:
            self.rooms[room_id].discard(websocket)
            if not self.rooms[room_id]:
                del self.rooms[room_id]
        self.ws_to_room.pop(websocket, None)
        self.ws_to_role.pop(websocket, None)
        logger.info(f"WebSocket disconnected: room={room_id}")

    async def broadcast(self, room_id: str, message: dict):
        if room_id not in self.rooms:
            return
        msg_json = json.dumps(message)
        # Copy: clients can join or leave while a send is awaited.
        for ws in list(self.rooms[room_id]):
            try:
                await ws.send_text(msg_json)
            except Exception:
                self.disconnect(ws)


@dataclass
class Utterance:
    """One stretch of speech. Everything sent about it uses this id, however late the work finishes."""
    started_at: float  # capture time of its first frame
    start_sample: int
    id: str = field(default_factory=lambda: str(uuid.uuid4())[:8])
    closed: bool = False
    speaker: Optional[SpeakerSegment] = None
    speech_end_sample: int = 0  # last sample that was not silence

    def time_at(self, sample: int) -> float:
        """When a sample was captured, on the clock of the device with the microphone."""
        return self.started_at + (sample - self.start_sample) / SAMPLE_RATE


class AudioSessionState:
    """Maintains state for a room's active streaming conversation."""
    def __init__(
        self,
        room_id: str,
        streaming_engine: StreamingASREngine,
        profile_manager: ProfileManager,
        config: HearthConfig,
        diarizer: DiarizerProvider,
        voice_detector: Callable[[np.ndarray], bool],
    ):
        self.room_id = room_id
        self.session_id = str(uuid.uuid4())[:8]

        # Mode and Language Pair
        self.mode: str = config.mode
        self.source_lang: str = config.source_language
        self.target_lang: str = config.target_language
        self.profile: Profile = profile_manager.get_active_profile()

        # Streaming Session
        self.streaming_session: StreamingSession = streaming_engine.create_session()
        self.diarizer = diarizer
        self.voice_detector = voice_detector

        # The utterance being spoken now, and how much silence has followed it (in audio time,
        # so network jitter or a slow server cannot fake or hide a pause).
        self.utterance: Optional[Utterance] = None
        self.silent_samples = 0
        # Decodes and finalizations of a room run one at a time, in order.
        self.decode_lock = asyncio.Lock()
        self.step_scheduled = False
        self.unfinished_utterances = 0

        self.recent_utterance_history: List[Dict] = []


class HearthWSServer:
    def __init__(
        self,
        config: HearthConfig,
        asr_provider: ASRProvider,
        make_diarizer: Callable[[], DiarizerProvider],
        llm_provider: LLMProvider,
        session_store: SessionStore,
        lexicon_store: LexiconStore,
        profile_manager: Optional[ProfileManager] = None,
        pack_manager: Optional[LanguagePackManager] = None,
        translator: Optional[StreamingTranslator] = None,
        streaming_engine: Optional[StreamingASREngine] = None,
        make_voice_detector: Callable[[], Callable[[np.ndarray], bool]] = VolumeDetector,
    ):
        self.config = config
        self.asr_provider = asr_provider
        self.make_diarizer = make_diarizer  # one per room: "Speaker 1" of one table is not that of another
        self.make_voice_detector = make_voice_detector
        self.llm_provider = llm_provider
        self.session_store = session_store
        self.lexicon_store = lexicon_store

        self.profile_manager = profile_manager or ProfileManager()
        self.pack_manager = pack_manager or LanguagePackManager()
        self.translator = translator or StreamingTranslator()

        # Streaming engine shares the provider's Whisper model; in mock mode there is no model to load.
        self.streaming_engine = streaming_engine or StreamingASREngine(
            model_size=config.asr.model_size,
            device=config.asr.device,
            compute_type=config.asr.compute_type,
            cpu_threads=config.asr.cpu_threads,
            step_duration_sec=config.asr.streaming_step_sec,
            fallback_asr=self.asr_provider,
            model=getattr(self.asr_provider, "model", None),
            load_model=not isinstance(self.asr_provider, MockASRProvider),
        )

        self.manager = ConnectionManager()
        self.states: Dict[str, AudioSessionState] = {}
        self._tasks: Set[asyncio.Task] = set()  # asyncio keeps only weak references to tasks

    def _spawn(self, coro) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    def get_or_create_state(self, room_id: str) -> AudioSessionState:
        if room_id not in self.states:
            self.states[room_id] = AudioSessionState(
                room_id=room_id,
                streaming_engine=self.streaming_engine,
                profile_manager=self.profile_manager,
                config=self.config,
                diarizer=self.make_diarizer(),
                voice_detector=self.make_voice_detector(),
            )
        return self.states[room_id]

    @staticmethod
    def _word_list_status(state: AudioSessionState) -> dict:
        return {
            "active_profile": state.profile.name,
            "profile_id": state.profile.id,
            "vocatives": state.profile.vocative_triggers,
        }

    async def handle_websocket(self, websocket: WebSocket, room_id: str = "default", role: str = "all"):
        await self.manager.connect(websocket, room_id, role)
        state = self.get_or_create_state(room_id)

        # Send initial status
        await websocket.send_text(json.dumps({
            "type": "status",
            "profile": self.config.profile,
            "model": self.config.asr.model_size,
            "mode": state.mode,
            "source_lang": state.source_lang,
            "target_lang": state.target_lang,
            **self._word_list_status(state),
            "room_id": room_id,
            "session_id": state.session_id,
            "speakers": state.diarizer.get_speakers(),
        }))

        try:
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                try:
                    if message.get("bytes"):
                        self._process_audio_bytes(state, message["bytes"])
                    elif message.get("text"):
                        await self._process_json_message(websocket, state, message["text"])
                except WebSocketDisconnect:
                    raise
                except Exception:
                    logger.exception(f"Skipped a message that could not be handled in room {room_id}")
                # Handling audio never waits, so without this a client that sends a burst
                # would keep the event loop from running anything else.
                await asyncio.sleep(0)
        except WebSocketDisconnect:
            pass
        finally:
            self.manager.disconnect(websocket)
            if room_id not in self.manager.rooms:
                finishing = self._end_utterance(state)
                asyncio.get_running_loop().call_later(ROOM_GRACE_SEC, self._forget_if_empty, room_id, state)
                if finishing:
                    await finishing

    def _forget_if_empty(self, room_id: str, state: AudioSessionState):
        if room_id not in self.manager.rooms and self.states.get(room_id) is state:
            del self.states[room_id]

    async def _process_json_message(self, websocket: WebSocket, state: AudioSessionState, text: str):
        try:
            data = json.loads(text)
        except ValueError:
            return
        if not isinstance(data, dict):
            return

        msg_type = data.get("type")

        if msg_type == "set_mode":
            mode = data.get("mode", "captions")
            if mode not in MODES:
                return
            state.mode = mode
            await self.manager.broadcast(state.room_id, {
                "type": "status",
                "mode": state.mode,
                "source_lang": state.source_lang,
                "target_lang": state.target_lang,
            })

        elif msg_type == "set_language_pair":
            state.source_lang = data.get("source_lang", state.source_lang)
            state.target_lang = data.get("target_lang", state.target_lang)
            await self.manager.broadcast(state.room_id, {
                "type": "status",
                "mode": state.mode,
                "source_lang": state.source_lang,
                "target_lang": state.target_lang,
            })

        elif msg_type == "set_task":
            task = data.get("task", "transcribe")
            if task == "translate":
                state.mode = "listening"
            else:
                state.mode = "captions"
            await self.manager.broadcast(state.room_id, {
                "type": "status",
                "task": task,
                "mode": state.mode,
            })

        elif msg_type == "set_profile":
            profile_id = data.get("profile_id", "default")
            if self.profile_manager.set_active_profile(profile_id):
                state.profile = self.profile_manager.get_active_profile()
                await self.manager.broadcast(state.room_id, {
                    "type": "status",
                    **self._word_list_status(state),
                })

        elif msg_type == "rename_speaker":
            speaker_id = data.get("speaker_id")
            new_name = data.get("new_name")
            if speaker_id and new_name:
                state.diarizer.rename_speaker(speaker_id, new_name)
                await self.manager.broadcast(state.room_id, {
                    "type": "status",
                    "speakers": state.diarizer.get_speakers(),
                })

        elif msg_type == "correct_word":
            orig = data.get("original", "")
            corr = data.get("corrected", "")
            ctx = data.get("context", "")
            if orig and corr:
                self.lexicon_store.record_correction(orig, corr, ctx)
                await websocket.send_text(json.dumps({
                    "type": "correction_saved",
                    "original": orig,
                    "corrected": corr,
                }))

        elif msg_type == "catchup":
            history = state.recent_utterance_history[-10:]
            recap_result = await self.llm_provider.generate_catchup_recap(history)
            await websocket.send_text(json.dumps({
                "type": "recap",
                "text": recap_result.recap,
                "topic": recap_result.key_topic,
                "speakers": recap_result.speakers_involved,
            }))

        elif msg_type == "request_plain_language":
            utt_id = data.get("utt_id")
            original_text = data.get("text", "")
            if original_text:
                simplified = await self.llm_provider.simplify_plain_language(original_text)
                await websocket.send_text(json.dumps({
                    "type": "plain_language",
                    "utt_id": utt_id,
                    "original": original_text,
                    "plain_text": simplified.plain_text,
                    "terms": simplified.key_terms_explained,
                }))

    def _process_audio_bytes(self, state: AudioSessionState, raw_bytes: bytes):
        """Buffer one frame of 16 kHz mono int16 PCM and schedule whatever decoding it makes due."""
        t_capture = time.time()
        # The web app puts an 8-byte capture time in front of the samples.
        if len(raw_bytes) > 8:
            candidate_ts = struct.unpack("<d", raw_bytes[:8])[0]
            if 1577836800.0 < candidate_ts < 2524608000.0:
                t_capture = candidate_ts
                raw_bytes = raw_bytes[8:]
        if len(raw_bytes) < 2 or len(raw_bytes) % 2:
            logger.warning(f"Ignored a malformed audio frame of {len(raw_bytes)} bytes")
            return

        session = state.streaming_session
        pcm = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32)
        frame_start = session.total_samples
        session.add_audio_samples(pcm / 32768.0)

        if state.voice_detector(pcm):
            state.silent_samples = 0
            if state.utterance is None:
                state.utterance = Utterance(started_at=t_capture, start_sample=frame_start)
                state.unfinished_utterances += 1
                # Read here so that a profile switch, or a word added a moment ago, counts at once.
                state.profile = self.profile_manager.get_active_profile()
                session.prompt = self.lexicon_store.build_prompt(state.profile.vocabulary)
        else:
            state.silent_samples += len(pcm)

        if state.utterance is None:
            if state.unfinished_utterances == 0:
                session.keep_last(PRE_ROLL_SEC)
        elif (state.silent_samples >= END_OF_SPEECH_SEC * SAMPLE_RATE
              or session.total_samples - state.utterance.start_sample >= MAX_UTTERANCE_SEC * SAMPLE_RATE):
            self._end_utterance(state)
        else:
            self._schedule_step(state)

    def _asr_options(self, state: AudioSessionState) -> dict:
        return {
            "task": "translate" if state.mode == "listening" and state.target_lang == "en" else "transcribe",
            "language": None if state.source_lang == "auto" else state.source_lang,
        }

    def _schedule_step(self, state: AudioSessionState):
        if not state.step_scheduled and state.streaming_session.can_decode():
            state.step_scheduled = True
            self._spawn(self._run_streaming_step(state, state.utterance))

    def _end_utterance(self, state: AudioSessionState) -> Optional[asyncio.Task]:
        """Close the current utterance at this point in the stream and finalize it in the background."""
        utterance, state.utterance = state.utterance, None
        if utterance is None:
            return None
        utterance.closed = True
        end = state.streaming_session.total_samples
        utterance.speech_end_sample = end - state.silent_samples
        return self._spawn(self._finalize_utterance(state, utterance, end))

    async def _translate(self, state: AudioSessionState, text: str, task: str) -> str:
        if not text or state.mode not in ("listening", "conversation", "text_only"):
            return ""
        if task == "translate":
            return text  # Whisper already produced English
        source = "en" if state.source_lang == "auto" else state.source_lang
        return self.translator.translate_text(text, source, state.target_lang)

    async def _identify_speaker(self, state: AudioSessionState, utterance: Utterance, audio: np.ndarray):
        """Once per utterance: every call also moves the stored voice profile towards this audio."""
        if utterance.speaker is None:
            utterance.speaker = await asyncio.to_thread(state.diarizer.assign_speaker, audio)

    async def _run_streaming_step(self, state: AudioSessionState, utterance: Utterance):
        """Decode the utterance so far and show the result while the person is still speaking."""
        options = self._asr_options(state)
        try:
            async with state.decode_lock:
                if utterance.closed:
                    return
                hyp = await asyncio.to_thread(state.streaming_session.decode_step, **options)
                if not hyp or not (hyp.committed_text or hyp.tentative_text):
                    return

                await self._identify_speaker(state, utterance, state.streaming_session.audio_buffer)

                await self.manager.broadcast(state.room_id, {
                    "type": "streaming_update",
                    "utt_id": utterance.id,
                    "committed_source": hyp.committed_text,
                    "tentative_source": hyp.tentative_text,
                    "committed_translated": await self._translate(state, hyp.committed_text, options["task"]),
                    "tentative_translated": await self._translate(state, hyp.tentative_text, options["task"]),
                    "speaker_id": utterance.speaker.speaker_id,
                    "speaker": utterance.speaker.display_name,
                    "source_lang": state.source_lang,
                    "target_lang": state.target_lang,
                    "mode": state.mode,
                    "t_capture": round(utterance.started_at, 4),
                    "t_audio": round(utterance.time_at(hyp.decoded_until), 4),
                    "latency_breakdown": hyp.latency_breakdown,
                })
        except Exception:
            logger.exception("Streaming step failed")
        finally:
            state.step_scheduled = False
            if state.utterance is not None:
                self._schedule_step(state)

    async def _finalize_utterance(self, state: AudioSessionState, utterance: Utterance, end_sample: int):
        """Decode the rest of a finished utterance, then show and store its final text."""
        options = self._asr_options(state)
        try:
            # Broadcast inside the lock: no update for this utterance can follow its final.
            async with state.decode_lock:
                session = state.streaming_session
                audio = session.audio_buffer[: end_sample - session.buffer_start]
                try:
                    final_hyp = await asyncio.to_thread(session.finalize, end_sample, **options)
                finally:
                    state.unfinished_utterances -= 1
                full_text = final_hyp.committed_text.strip()
                if not full_text:
                    return
                words = final_hyp.all_words
                await self._identify_speaker(state, utterance, audio)
                record = {
                    "utt_id": utterance.id,
                    "speaker": state.diarizer.get_speakers().get(utterance.speaker.speaker_id, utterance.speaker.display_name),
                    "text": full_text,
                    "translated_text": await self._translate(state, full_text, options["task"]),
                    "lang": state.source_lang,
                }
                await self.manager.broadcast(state.room_id, {
                    "type": "final",
                    **record,
                    "speaker_id": utterance.speaker.speaker_id,
                    "task": options["task"],
                    "start": round(words[0].start, 2),
                    "end": round(words[-1].end, 2),
                    "words": [{"w": w.word, "conf": w.confidence} for w in words],
                    "latency_ms": round((time.time() - utterance.time_at(utterance.speech_end_sample)) * 1000, 1),
                    "t_capture": round(utterance.started_at, 4),
                    "latency_breakdown": final_hyp.latency_breakdown,
                })

            state.recent_utterance_history.append({**record, "time": time.time()})
            del state.recent_utterance_history[:-30]

            await asyncio.to_thread(
                self.session_store.append_utterance,
                session_id=state.session_id,
                utt_id=utterance.id,
                speaker=record["speaker"],
                text=full_text,
                translation=record["translated_text"] or None,
                lang=state.source_lang,
                start_sec=round(words[0].start, 2),
                end_sec=round(words[-1].end, 2),
                confidence=round(sum(w.confidence for w in words) / len(words), 3),
            )
            self._spawn(self._run_async_intelligence(state, utterance.id, full_text))
        except Exception:
            logger.exception("Finalizing an utterance failed")

    async def _run_async_intelligence(self, state: AudioSessionState, utt_id: str, text: str):
        """Asynchronous intelligence layer: Addressed-to-me alert & Quick replies."""
        try:
            # 1. Addressed alert check based on active profile triggers
            triggers = state.profile.vocative_triggers or ["hey", "listen", "user"]
            alert_res = await self.llm_provider.check_addressed_to_me(
                text=text,
                user_names=triggers
            )
            if alert_res.addressed_to_user:
                await self.manager.broadcast(state.room_id, {
                    "type": "alert",
                    "kind": "name",
                    "utt_id": utt_id,
                    "vocative": alert_res.user_vocative_used or "",
                    "urgency": alert_res.urgency,
                    "reasoning": alert_res.reasoning,
                })

            # 2. Question check & 3 quick replies
            question_res = await self.llm_provider.detect_question_and_replies(
                text=text,
                friend_name=state.profile.name,
                tone_profile="polite, concise"
            )
            if question_res.is_question and question_res.replies:
                await self.manager.broadcast(state.room_id, {
                    "type": "suggestions",
                    "utt_id": utt_id,
                    "replies": [{"label": r.label, "text": r.text} for r in question_res.replies],
                })
                if not alert_res.addressed_to_user and "?" in text:
                    await self.manager.broadcast(state.room_id, {
                        "type": "alert",
                        "kind": "question",
                        "utt_id": utt_id,
                    })

        except Exception as e:
            logger.error(f"Async intelligence error: {e}")
