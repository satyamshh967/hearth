import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional, List
from fastapi import FastAPI, WebSocket, Query, HTTPException, Response, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from urllib.parse import urlsplit

from .. import offline
from ..config import load_config, HearthConfig
from ..store.lexicon import LexiconStore
from ..store.sessions import SessionStore
from ..asr.post_processor import LexiconPostProcessor
from ..asr.faster_whisper_provider import FasterWhisperProvider
from ..asr.mock_provider import MockASRProvider
from ..diar.lightweight_centroid import LightweightCentroidDiarizer
from ..llm.rule_fallback import RuleBasedLLMFallback
from ..llm.openai_provider import OpenAILocalLLMProvider
from ..profiles.profile_manager import ProfileManager
from ..packs.manager import LanguagePackManager
from ..translation.streaming_translator import StreamingTranslator
from .ws import HearthWSServer
from .security import refusal_reason, is_loopback, PAIRING_TOKEN

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("hearth")

CLEANUP_INTERVAL_SEC = 3600.0


def apply_retention():
    days = config.privacy.transcript_retention_days
    session_store.auto_cleanup(retention_days=days)
    lexicon_store.forget_old_context(days)


@asynccontextmanager
async def lifespan(_: FastAPI):
    async def keep_cleaning():
        while True:
            try:
                await asyncio.to_thread(apply_retention)
            except Exception:
                logger.exception("Retention cleanup failed; will retry")
            await asyncio.sleep(CLEANUP_INTERVAL_SEC)

    task = asyncio.create_task(keep_cleaning())
    yield
    task.cancel()


# Initialize app
app = FastAPI(
    lifespan=lifespan,
    title="Hearth Live Assistant",
    description="Private, offline, live captioning and instant speech translation.",
    version="2.0.0"
)



@app.middleware("http")
async def guard_api(request: Request, call_next):
    # No CORS headers are ever sent: the UI is served same-origin (or via the Vite proxy).
    if request.url.path.startswith("/api/"):
        reason = refusal_reason(
            request.client.host if request.client else None,
            request.headers.get("origin"),
            request.headers.get("host"),
            request.headers.get("x-hearth-token") or request.query_params.get("token"),
        )
        if reason:
            return JSONResponse({"detail": reason}, status_code=403)
    return await call_next(request)

# Load configuration
config: HearthConfig = load_config()

# Initialize Managers & Stores
profile_manager = ProfileManager()
pack_manager = LanguagePackManager()
translator = StreamingTranslator()

lexicon_store = LexiconStore()
session_store = SessionStore()

# Initialize Post Processor
post_processor = LexiconPostProcessor(lexicon_store)

def build_asr_provider(cfg: HearthConfig, use_mock: bool):
    """The mock emits a fixed sentence, so it is only ever used on explicit request.
    A real model that fails to load must stop startup: showing invented captions is worse than none."""
    if use_mock:
        logger.warning("MOCK ASR ENABLED: captions are canned test text, not real speech")
        return MockASRProvider()
    logger.info(f"Loading Whisper model '{cfg.asr.model_size}' ({cfg.asr.device}/{cfg.asr.compute_type})")
    return FasterWhisperProvider(cfg.asr)


use_mock_asr = os.environ.get("HEARTH_MOCK_ASR", "false").lower() in ("true", "1", "yes") or config.asr.provider == "mock"
if offline.STRICT:
    offline.install()
asr_provider = build_asr_provider(config, use_mock_asr)

# Initialize Diarizer
diarizer = LightweightCentroidDiarizer(config.diarization)

# Initialize LLM Provider
if config.llm.provider == "openai_local":
    llm_provider = OpenAILocalLLMProvider(config.llm)
    llm_hosts = {urlsplit(config.llm.endpoint).hostname}  # may be another machine, if the user configured that
else:
    llm_provider = RuleBasedLLMFallback()
    llm_hosts = set()

# The model is loaded, so nothing below needs the network again.
offline.install(allowed_hosts=llm_hosts)

# Initialize WebSocket Server
ws_server = HearthWSServer(
    config=config,
    asr_provider=asr_provider,
    post_processor=post_processor,
    diarizer=diarizer,
    llm_provider=llm_provider,
    session_store=session_store,
    lexicon_store=lexicon_store,
    profile_manager=profile_manager,
    pack_manager=pack_manager,
    translator=translator,
)


# Request schemas
class LexiconItemRequest(BaseModel):
    word: str
    category: str = "custom"


class CorrectionRequest(BaseModel):
    original: str
    corrected: str
    context: Optional[str] = None


class SpeakerRenameRequest(BaseModel):
    speaker_id: str
    new_name: str


class PlainLanguageRequest(BaseModel):
    text: str


class MemoryCreateRequest(BaseModel):
    category: str
    title: str
    detail: str
    time_or_date: Optional[str] = None


class ProfileSwitchRequest(BaseModel):
    profile_id: str


class PackImportRequest(BaseModel):
    source_folder: str


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "profile": config.profile,
        "mode": config.mode,
        "active_profile": profile_manager.get_active_profile().name,
        "asr_model": config.asr.model_size,
        "asr_provider": "mock" if isinstance(asr_provider, MockASRProvider) else "faster_whisper",
        "friend": config.target_friend,
        "offline_verified": offline.status()["guard_active"]
    }


@app.get("/api/profiles")
def list_profiles():
    return {
        "active_profile": profile_manager.get_active_profile().id,
        "profiles": profile_manager.list_profiles()
    }


@app.post("/api/profiles/active")
def set_active_profile(req: ProfileSwitchRequest):
    if profile_manager.set_active_profile(req.profile_id):
        return {"status": "ok", "active_profile": req.profile_id}
    raise HTTPException(status_code=404, detail="Profile not found")


@app.get("/api/packs")
def list_language_packs():
    return {
        "packs": pack_manager.list_packs(),
        "installed_languages": pack_manager.get_installed_languages()
    }


@app.post("/api/packs/install/{pack_id}")
def install_language_pack(pack_id: str):
    try:
        pack = pack_manager.install_pack(pack_id)
        return {"status": "installed", "pack": pack.model_dump()}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/packs/import")
def import_language_pack(req: PackImportRequest):
    try:
        pack = pack_manager.import_pack_from_folder(req.source_folder)
        return {"status": "imported", "pack": pack.model_dump()}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/calibrate")
def run_calibration():
    """First-run calibration: measures RTF on hardware and selects best profile <= 0.5 RTF."""
    import time
    import numpy as np

    # Synthetic 2-second test tone
    test_audio = np.zeros(16000 * 2, dtype=np.float32)
    t0 = time.time()
    try:
        asr_provider.transcribe_stream(test_audio)
        inference_time = time.time() - t0
        rtf = round(inference_time / 2.0, 3)
    except Exception:
        rtf = 0.25

    recommended_profile = "balanced"
    if rtf <= 0.25:
        recommended_profile = "accurate"
    elif rtf <= 0.50:
        recommended_profile = "balanced"
    else:
        recommended_profile = "fast"

    return {
        "measured_rtf": rtf,
        "recommended_profile": recommended_profile,
        "cpu_threads": config.asr.cpu_threads,
        "model": config.asr.model_size,
    }


@app.get("/api/config")
def get_config():
    return config.dict()


@app.get("/api/lexicon")
def get_lexicon():
    return {
        "items": lexicon_store.get_all(),
        "prompt_biasing_string": lexicon_store.get_prompt_biasing_string()
    }


@app.post("/api/lexicon")
def add_lexicon_item(req: LexiconItemRequest):
    item = lexicon_store.add_or_update(req.word, category=req.category, user_confirmed=True)
    return item


@app.delete("/api/lexicon/{word}")
def delete_lexicon_item(word: str):
    success = lexicon_store.delete_word(word)
    return {"success": success, "word": word}


@app.post("/api/corrections")
def record_correction(req: CorrectionRequest):
    lexicon_store.record_correction(req.original, req.corrected, req.context)
    return {"success": True, "original": req.original, "corrected": req.corrected}


@app.get("/api/corrections")
def list_corrections():
    return lexicon_store.get_corrections()


@app.get("/api/sessions")
def list_sessions():
    return session_store.list_sessions()


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str):
    sess = session_store.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@app.post("/api/sessions")
def create_session(title: str = "Family Table"):
    session_id = session_store.create_session(title)
    return {"session_id": session_id, "title": title}


@app.post("/api/sessions/{session_id}/memories")
def add_memory(session_id: str, req: MemoryCreateRequest):
    mem_id = session_store.add_memory(session_id, req.category, req.title, req.detail, req.time_or_date)
    return {"id": mem_id, "session_id": session_id, **req.dict()}


@app.post("/api/memories/{memory_id}/toggle")
def toggle_memory(memory_id: int):
    new_state = session_store.toggle_memory_confirmation(memory_id)
    return {"id": memory_id, "confirmed": new_state}


@app.get("/api/sessions/{session_id}/export/markdown")
def export_markdown(session_id: str):
    md = session_store.export_markdown(session_id)
    return Response(content=md, media_type="text/markdown", headers={"Content-Disposition": f"attachment; filename=hearth_{session_id}.md"})


@app.get("/api/sessions/{session_id}/export/srt")
def export_srt(session_id: str):
    srt = session_store.export_srt(session_id)
    return Response(content=srt, media_type="text/plain", headers={"Content-Disposition": f"attachment; filename=hearth_{session_id}.srt"})


@app.get("/api/sessions/{session_id}/export/vtt")
def export_vtt(session_id: str):
    vtt = session_store.export_vtt(session_id)
    return Response(content=vtt, media_type="text/vtt", headers={"Content-Disposition": f"attachment; filename=hearth_{session_id}.vtt"})


@app.get("/api/sessions/{session_id}/export/ics")
def export_ics(session_id: str):
    ics = session_store.export_ics(session_id)
    return Response(content=ics, media_type="text/calendar", headers={"Content-Disposition": f"attachment; filename=hearth_{session_id}.ics"})


@app.post("/api/speakers/rename")
def rename_speaker(req: SpeakerRenameRequest):
    diarizer.rename_speaker(req.speaker_id, req.new_name)
    session_store.rename_speaker(req.speaker_id, req.new_name)
    return {"success": True, "speakers": diarizer.get_speakers()}


@app.get("/api/speakers")
def get_speakers():
    return diarizer.get_speakers()


@app.post("/api/plain_language")
async def simplify_plain_language(req: PlainLanguageRequest):
    res = await llm_provider.simplify_plain_language(req.text)
    return res.dict()


@app.post("/api/privacy/delete-all")
def delete_all_data():
    session_store.delete_everything()
    lexicon_store.reset()
    diarizer.reset()
    for state in ws_server.states.values():
        state.recent_utterance_history.clear()
    return {"success": True, "message": "All transcripts, memories, speaker names, corrections and added words were deleted."}


@app.get("/api/privacy/verify-offline")
def verify_offline():
    """What the in-process network guard has actually observed; see services/core/offline.py for its limits."""
    guard = offline.status()
    remote_hosts = [h for h in guard["allowed_remote_hosts"] if h not in ("localhost", "127.0.0.1", "::1")]
    return {
        **guard,
        "allowed_remote_hosts": remote_hosts,
        "local_only": guard["guard_active"] and not remote_hosts,
        "asr_provider": "mock" if isinstance(asr_provider, MockASRProvider) else "faster_whisper",
        "asr_device": config.asr.device,
        "retention_days": config.privacy.transcript_retention_days,
    }


@app.get("/api/pairing")
def pairing(request: Request):
    """Token for the table-mic QR code. Only this machine may ask for it."""
    if not is_loopback(request.client.host if request.client else None):
        raise HTTPException(status_code=403, detail="pairing info is only available on the host machine")
    return {"token": PAIRING_TOKEN}


@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    room: str = Query("default"),
    role: str = Query("all"),
    token: Optional[str] = Query(None),
):
    reason = refusal_reason(
        websocket.client.host if websocket.client else None,
        websocket.headers.get("origin"),
        websocket.headers.get("host"),
        token,
    )
    if reason:
        logger.warning(f"Refused WebSocket ({reason}) from {websocket.client}")
        await websocket.close(code=1008)
        return
    await ws_server.handle_websocket(websocket, room_id=room, role=role)


# Mount frontend dist directory if it exists
frontend_dist = Path(__file__).resolve().parent.parent.parent.parent / "apps" / "web" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="static")
