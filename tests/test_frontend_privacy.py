"""C1: the web app must not use the browser's speech-recognition API.
Chrome/Edge implement it by streaming microphone audio to vendor cloud servers."""
from pathlib import Path

WEB_SRC = Path(__file__).resolve().parent.parent / "apps" / "web" / "src"


def test_frontend_never_uses_cloud_speech_recognition():
    offenders = [
        str(p.relative_to(WEB_SRC))
        for p in WEB_SRC.rglob("*.ts*")
        if "SpeechRecognition" in p.read_text(encoding="utf-8")
    ]
    assert offenders == []
