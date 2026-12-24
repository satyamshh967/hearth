"""
Hearth Streaming ASR Engine

LocalAgreement streaming on top of Whisper: the audio of the current utterance is decoded
again every step, and words that two consecutive decodes agree on are committed (they never
change afterwards). The last two agreed words stay tentative.

All word times are seconds since the stream began, not since the start of the decode window.
"""

import logging
import re
import threading
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional
import numpy as np

try:
    from .whisper_model import WhisperModel
except Exception:
    WhisperModel = None

logger = logging.getLogger(__name__)


def normalize_token(w: str) -> str:
    cleaned = re.sub(r"[^\w]", "", w.lower())
    return cleaned


@dataclass
class StreamingWord:
    word: str
    start: float
    end: float
    confidence: float
    is_committed: bool = False


@dataclass
class StreamingHypothesis:
    committed_text: str
    tentative_text: str
    all_words: List[StreamingWord]
    decoded_until: int  # stream position of the newest audio behind this result, in samples
    latency_breakdown: Dict[str, float] = field(default_factory=dict)


class StreamingASREngine:
    def __init__(
        self,
        model_size: str = "base",
        device: str = "cpu",
        compute_type: str = "int8",
        cpu_threads: int = 4,
        step_duration_sec: float = 0.25,
        min_context_sec: float = 1.0,  # less than this and Whisper mostly guesses
        max_context_sec: float = 12.0,
        initial_prompt: Optional[str] = None,
        fallback_asr: Optional[object] = None,
        model: Optional[object] = None,
        load_model: bool = True,
    ):
        self.model_size = model_size
        self.step_duration_sec = step_duration_sec
        self.min_context_sec = min_context_sec
        self.max_context_sec = max_context_sec
        self.initial_prompt = initial_prompt
        self.sample_rate = 16000
        self.fallback_asr = fallback_asr

        # Warmed model resident in memory. Reuse a caller's model rather than loading a second copy.
        # load_model=False is for the explicit mock mode, where fallback_asr produces the text.
        self.model = model
        if model is None and load_model:
            if WhisperModel is None:
                raise RuntimeError("faster_whisper is not installed or could not be imported")
            try:
                self.model = WhisperModel(
                    model_size, device=device, compute_type=compute_type, cpu_threads=cpu_threads, num_workers=1
                )
            except Exception as exc:
                raise RuntimeError(f"Could not load Whisper model '{model_size}': {exc}") from exc

    def create_session(self, initial_prompt: Optional[str] = None) -> "StreamingSession":
        prompt = initial_prompt or self.initial_prompt
        return StreamingSession(self, prompt=prompt)


class StreamingSession:
    """Tracks one audio stream. add_audio_samples runs on the event loop while decode_step/finalize
    run on a worker thread, so buffer changes take a lock. Callers must not run two decodes at once."""

    TENTATIVE_WORDS = 2
    MAX_COMPRESSION_RATIO = 2.4  # Whisper's own threshold for "stuck repeating itself"

    def __init__(self, engine: StreamingASREngine, prompt: Optional[str] = None):
        self.engine = engine
        self.prompt = prompt or ""
        self.sample_rate = engine.sample_rate

        self._buffer_lock = threading.Lock()
        self.audio_buffer = np.zeros(0, dtype=np.float32)
        self.buffer_start = 0   # position in the stream of audio_buffer[0], in samples
        self.last_decode_time: float = 0.0

        self.committed_words: List[StreamingWord] = []
        self.last_hypothesis_words: List[StreamingWord] = []
        self.detected_language: Optional[str] = None  # for the current utterance only

    @property
    def total_samples(self) -> int:
        """Length of the stream so far, in samples."""
        return self.buffer_start + len(self.audio_buffer)

    def add_audio_samples(self, audio_frame: np.ndarray):
        with self._buffer_lock:
            self.audio_buffer = np.concatenate([self.audio_buffer, audio_frame.astype(np.float32)])

    def _drop_before(self, position: int):
        """Forget audio before this stream position."""
        with self._buffer_lock:
            cut = min(max(0, position - self.buffer_start), len(self.audio_buffer))
            self.audio_buffer = self.audio_buffer[cut:]
            self.buffer_start += cut

    def keep_last(self, seconds: float):
        self._drop_before(self.total_samples - int(seconds * self.sample_rate))

    def can_decode(self) -> bool:
        """Checks if enough audio and time have elapsed for a new decode step."""
        enough_audio = len(self.audio_buffer) >= int(self.engine.min_context_sec * self.sample_rate)
        return enough_audio and time.time() - self.last_decode_time >= self.engine.step_duration_sec * 0.7

    def _transcribe(self, audio: np.ndarray, offset_sec: float, task: str, language: Optional[str]) -> List[StreamingWord]:
        """Decode audio and return its words, timed from the start of the stream."""
        if self.engine.model is None:
            if self.engine.fallback_asr is None:
                return []
            found = self.engine.fallback_asr.transcribe(audio, task=task).words
            return [StreamingWord(w.word, offset_sec + w.start, offset_sec + w.end, w.confidence) for w in found]

        segments, info = self.engine.model.transcribe(
            audio,
            beam_size=1,
            language=language or self.detected_language,
            task=task,
            initial_prompt=self.prompt or None,
            vad_filter=False,
            word_timestamps=True,
            temperature=0.0,
            no_speech_threshold=0.6,
            repetition_penalty=1.15,
            condition_on_previous_text=False,
        )
        # Detecting the language costs as much as the decode itself, so do it once per utterance,
        # as soon as there is enough speech to be sure.
        if not language and len(audio) >= self.sample_rate and getattr(info, "language_probability", 0.0) >= 0.7:
            self.detected_language = info.language
        words = []
        for seg in segments:
            if getattr(seg, "compression_ratio", 0.0) > self.MAX_COMPRESSION_RATIO:
                continue
            for w in seg.words or []:
                if w.word.strip():
                    words.append(StreamingWord(w.word.strip(), offset_sec + float(w.start), offset_sec + float(w.end),
                                               round(float(w.probability), 3)))
        return words

    def _new_words(self, audio: np.ndarray, start: int, task: str, language: Optional[str]) -> List[StreamingWord]:
        """Words in the audio that are not committed yet. Committed audio stays in the window as
        context, so it is recognised again; its words are skipped by time, then by text where the
        two decodes place the boundary slightly differently."""
        words = self._transcribe(audio, start / self.sample_rate, task, language)
        if not self.committed_words:
            return words
        done_until = self.committed_words[-1].end
        words = [w for w in words if (w.start + w.end) / 2 > done_until]
        if words and words[0].start < done_until:
            committed = [normalize_token(w.word) for w in self.committed_words[-5:]]
            fresh = [normalize_token(w.word) for w in words[:5]]
            for n in range(min(len(committed), len(fresh)), 0, -1):
                if committed[-n:] == fresh[:n]:
                    return words[n:]
        return words

    def _commit(self, words: List[StreamingWord]):
        for w in words:
            w.is_committed = True
        self.committed_words.extend(words)

    def _hypothesis(self, pending: List[StreamingWord], asr_ms: float, decoded_until: int) -> StreamingHypothesis:
        return StreamingHypothesis(
            committed_text=" ".join(w.word for w in self.committed_words),
            tentative_text=" ".join(w.word for w in pending),
            all_words=self.committed_words + pending,
            decoded_until=decoded_until,
            latency_breakdown={"asr_inference_ms": round(asr_ms, 1)},
        )

    def decode_step(self, task: str = "transcribe", language: Optional[str] = None) -> Optional[StreamingHypothesis]:
        """Decode the current utterance again and commit the words both decodes agree on."""
        audio, start = self.audio_buffer, self.buffer_start
        if len(audio) < int(self.engine.min_context_sec * self.sample_rate):
            return None
        self.last_decode_time = time.time()
        words = self._new_words(audio, start, task, language)
        asr_ms = (time.time() - self.last_decode_time) * 1000

        agreed = 0
        for previous, current in zip(self.last_hypothesis_words, words):
            token = normalize_token(current.word)
            if not token or token != normalize_token(previous.word):
                break
            agreed += 1
        n_commit = max(0, agreed - self.TENTATIVE_WORDS)
        self._commit(words[:n_commit])
        words = words[n_commit:]

        # Keep the window bounded: forget the older half, but never a word that is still undecided.
        window = int(self.engine.max_context_sec * self.sample_rate)
        if len(audio) > window:
            keep_from = start + len(audio) - window // 2
            settled = [w for w in words if w.end * self.sample_rate <= keep_from]
            self._commit(settled)  # decodes never agreed on these; better kept than lost with their audio
            words = words[len(settled):]
            if words:
                keep_from = min(keep_from, int(words[0].start * self.sample_rate))
            self._drop_before(keep_from)

        self.last_hypothesis_words = words
        return self._hypothesis(words, asr_ms, start + len(audio))

    def finalize(self, end: Optional[int] = None, task: str = "transcribe",
                 language: Optional[str] = None) -> StreamingHypothesis:
        """The utterance ended at stream position `end` (default: now). Decode what is left, commit it,
        and leave later audio, which belongs to the next utterance, in the buffer."""
        audio, start = self.audio_buffer, self.buffer_start
        end = start + len(audio) if end is None else end
        t0 = time.time()
        if end > start:
            try:
                words = self._new_words(audio[: end - start], start, task, language)
            except Exception:
                logger.exception("Final decode failed; keeping the words already recognised")
                words = self.last_hypothesis_words
            self._commit(words)
        final = self._hypothesis([], (time.time() - t0) * 1000, end)
        self._drop_before(end)
        self.committed_words, self.last_hypothesis_words, self.detected_language = [], [], None
        return final
