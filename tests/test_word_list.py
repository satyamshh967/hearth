"""The word list chosen in Settings decides which words count as calling the user."""
import json

from fastapi.testclient import TestClient

from services.core.api import main


def test_choosing_a_word_list_is_confirmed_with_its_calling_words():
    client = TestClient(main.app, client=("127.0.0.1", 50000))
    try:
        with client.websocket_connect("ws://127.0.0.1:8000/ws?room=WORDS") as ws:
            first = json.loads(ws.receive_text())
            assert first["profile_id"] == "default" and "hey" in first["vocatives"]

            ws.send_text(json.dumps({"type": "set_profile", "profile_id": "family"}))
            confirmed = json.loads(ws.receive_text())
            assert confirmed["profile_id"] == "family" and "grandpa" in confirmed["vocatives"]
    finally:
        main.profile_manager.set_active_profile("default")
