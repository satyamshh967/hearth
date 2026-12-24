"""C3: other websites and other LAN devices must not read or change Hearth data without permission."""
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from services.core.api import main
from services.core.api.security import PAIRING_TOKEN

EVIL = {"Origin": "https://evil.example"}


@pytest.fixture
def local():
    return TestClient(main.app, client=("127.0.0.1", 50000))


@pytest.fixture
def lan():
    return TestClient(main.app, client=("192.168.1.50", 50000))


def test_cross_origin_read_is_refused_and_not_reflected(local):
    r = local.get("/api/sessions", headers=EVIL)
    assert r.status_code == 403
    assert "access-control-allow-origin" not in r.headers


def test_cross_origin_simple_post_cannot_delete_data(local):
    sid = main.session_store.create_session("keep me")
    r = local.post("/api/privacy/delete-all", headers=EVIL)
    assert r.status_code == 403
    assert main.session_store.get_session(sid) is not None


def test_cross_origin_websocket_is_refused(local):
    with pytest.raises(WebSocketDisconnect):
        with local.websocket_connect("/ws?room=TABLE-1001", headers=EVIL) as ws:
            ws.receive_text()


def test_same_origin_and_vite_dev_origin_are_allowed(local):
    assert local.get("/api/sessions", headers={"Origin": "http://testserver"}).status_code == 200
    assert local.get("/api/sessions", headers={"Origin": "http://localhost:5173"}).status_code == 200
    assert local.get("/api/sessions").status_code == 200  # non-browser client on this machine


def test_lan_device_needs_pairing_token(lan):
    assert lan.get("/api/sessions").status_code == 403
    assert lan.get("/api/sessions", headers={"X-Hearth-Token": "wrong"}).status_code == 403
    assert lan.get("/api/sessions", headers={"X-Hearth-Token": PAIRING_TOKEN}).status_code == 200
    with pytest.raises(WebSocketDisconnect):
        with lan.websocket_connect("/ws?room=R") as ws:
            ws.receive_text()
    with lan.websocket_connect(f"/ws?room=R&token={PAIRING_TOKEN}") as ws:
        assert '"status"' in ws.receive_text()


def test_pairing_token_is_only_given_to_this_machine(local, lan):
    assert local.get("/api/pairing").json()["token"] == PAIRING_TOKEN
    assert lan.get("/api/pairing", headers={"X-Hearth-Token": PAIRING_TOKEN}).status_code == 403
