"""H2/H3: every word is transcribed exactly once, and the audio buffer stays bounded."""
import numpy as np
import pytest

from services.core.asr.streaming_engine import StreamingASREngine

from .fakes import SR, FakeWhisper, speech, text


def run(session, audio, step=0.25):
    n = int(SR * step)
    longest = 0
    for i in range(0, len(audio), n):
        session.add_audio_samples(audio[i:i + n])
        session.decode_step()
        longest = max(longest, len(session.audio_buffer) / SR)
    return longest


@pytest.mark.parametrize("n_words", [3, 12, 60])
def test_long_speech_has_no_duplicated_or_missing_words(n_words):
    ks = [k % 17 for k in range(n_words)]
    session = StreamingASREngine(model=FakeWhisper()).create_session()
    longest = run(session, speech(ks))
    assert session.finalize().committed_text == text(ks)
    assert longest <= session.engine.max_context_sec + 0.5


def test_backlog_longer_than_the_window_is_not_dropped():
    """Audio that piled up while a slow decode ran must still be transcribed."""
    ks = list(range(16))
    session = StreamingASREngine(model=FakeWhisper()).create_session()
    session.add_audio_samples(speech(ks))
    session.decode_step()
    session.decode_step()
    assert session.finalize().committed_text == text(ks)


def test_genuinely_repeated_words_are_kept():
    session = StreamingASREngine(model=FakeWhisper()).create_session()
    run(session, speech([4, 4, 4, 5]))
    assert session.finalize().committed_text == text([4, 4, 4, 5])


def test_committed_text_only_ever_grows():
    session = StreamingASREngine(model=FakeWhisper()).create_session()
    previous = ""
    for i in range(0, len(audio := speech(range(16))), SR // 4):
        session.add_audio_samples(audio[i:i + SR // 4])
        hyp = session.decode_step()
        if hyp:
            assert hyp.committed_text.startswith(previous)
            previous = hyp.committed_text
    assert previous


def test_wordless_noise_does_not_accumulate():
    class Hears_Nothing(FakeWhisper):
        def transcribe(self, audio, **kw):
            return iter([]), None

    session = StreamingASREngine(model=Hears_Nothing()).create_session()
    rng = np.random.default_rng(0)
    longest = run(session, rng.normal(0, 0.05, SR * 60).astype(np.float32))
    assert longest <= session.engine.max_context_sec + 0.5


def test_finalize_leaves_audio_of_the_next_utterance_alone():
    session = StreamingASREngine(model=FakeWhisper()).create_session()
    session.add_audio_samples(speech([1, 2, 3]))
    end = session.total_samples
    session.add_audio_samples(speech([7, 8]))
    assert session.finalize(end=end).committed_text == text([1, 2, 3])
    assert session.finalize().committed_text == text([7, 8])


def test_word_times_are_seconds_since_the_stream_began():
    session = StreamingASREngine(model=FakeWhisper()).create_session()
    run(session, speech(range(15)) )
    words = session.finalize().all_words
    assert [round(w.start, 1) for w in words] == [round(0.4 * i, 1) for i in range(15)]


def test_language_is_detected_once_per_utterance():
    """Detection runs Whisper's encoder a second time, doubling the cost of every decode."""
    model = FakeWhisper()
    session = StreamingASREngine(model=model).create_session()
    run(session, speech(range(8)))
    session.finalize()
    first = list(model.languages_asked)
    # The first second is too little to judge by; after that every decode is told the language.
    asked_again = first[first.index("en"):]
    assert first.index("en") <= 4 and set(asked_again) == {"en"}
    run(session, speech(range(8)))
    assert model.languages_asked[len(first)] is None, "a new utterance may be in another language"
