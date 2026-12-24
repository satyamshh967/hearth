"""C6: the benchmark arithmetic itself. The old harness reported 0.4 ms by counting stale messages."""
import numpy as np
import pytest

from eval.bench_utils import measure_clip, normalize_text, speech_bounds, summarize, wer


def _upd(t, committed="", tentative=""):
    return (t, {"type": "streaming_update", "utt_id": "a", "committed_source": committed, "tentative_source": tentative})


def _final(t, text, utt="a"):
    return (t, {"type": "final", "utt_id": utt, "text": text})


def test_speech_bounds_ignore_leading_and_trailing_silence():
    tone = (8000 * np.sin(2 * np.pi * 300 * np.arange(16000) / 16000)).astype(np.int16)
    x = np.concatenate([np.zeros(8000, np.int16), tone, np.zeros(4800, np.int16)])
    start, end = speech_bounds(x)
    assert start == pytest.approx(0.5, abs=0.03)
    assert end == pytest.approx(1.5, abs=0.03)


def test_speech_bounds_do_not_count_steady_background_noise():
    tone = 8000 * np.sin(2 * np.pi * 300 * np.arange(16000) / 16000)
    x = np.concatenate([np.zeros(8000), tone, np.zeros(16000)]) + np.random.default_rng(0).normal(0, 900, 40000)
    start, end = speech_bounds(x.astype(np.int16))
    assert start == pytest.approx(0.5, abs=0.03)
    assert end == pytest.approx(1.5, abs=0.03)


def test_latency_is_measured_from_speech_onset_and_offset():
    m = measure_clip([_upd(11.0, tentative="hi"), _upd(11.4, "hi", "there"), _final(13.0, "hi there")],
                     onset_wall=10.5, offset_wall=12.5)
    assert m["ttfw_ms"] == pytest.approx(500)
    assert m["first_commit_ms"] == pytest.approx(900)
    assert m["final_ms"] == pytest.approx(500)
    assert m["transcript"] == "hi there"


def test_a_clip_with_no_output_is_missing_not_scored():
    m = measure_clip([], onset_wall=10.0, offset_wall=12.0)
    assert m["ttfw_ms"] is None and m["first_commit_ms"] is None and m["final_ms"] is None
    s = summarize([m["ttfw_ms"], 100.0, 300.0])
    assert s["n"] == 2 and s["missing"] == 1 and s["median"] == 200.0


def test_words_before_speech_started_are_an_error_not_a_great_latency():
    with pytest.raises(ValueError, match="before speech onset"):
        measure_clip([_upd(10.0, tentative="stale")], onset_wall=10.5, offset_wall=12.5)


def test_updates_after_their_own_final_are_counted():
    m = measure_clip([_upd(11, "a"), _final(12, "a"), _upd(12.1, "a b")], onset_wall=10.5, offset_wall=11.5)
    assert m["late_updates"] == 1


def test_wer_ignores_case_and_punctuation_only():
    assert normalize_text("Dadaji, did YOU?") == "dadaji did you"
    assert wer(["Take water, today."], ["take Water today"]) == 0.0
    assert wer(["take water"], ["take tea"]) == 0.5
