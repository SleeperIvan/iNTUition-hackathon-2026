from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
from .ai_service import (
    simplify_text_for_profile,
    explain_page_for_profile,
    handle_voice_command_for_profile,
    chat_with_profile,
)
from .models import UserProfile

import logging

logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger("backend.app")


class TextRequest(BaseModel):
    text: str
    profile_id: str


class ExplainRequest(BaseModel):
    page_title: str
    page_summary: str
    profile_id: str


class VoiceCommandRequest(BaseModel):
    transcript: str
    profile_id: str


class ChatRequest(BaseModel):
    message: str
    profile_id: str
    context: Optional[Dict[str, Any]] = None


app = FastAPI(title="Adaptive Accessibility Backend")

# Simple in-memory profile store for hackathon demo
profiles: Dict[str, UserProfile] = {}

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health():
    logger.debug("health check requested")
    return {"status": "ok"}


@app.post("/api/profile", response_model=UserProfile)
async def upsert_profile(profile: UserProfile):
    """Create or update a user profile."""
    logger.debug("Upserting profile %s", profile.profile_id)
    profiles[profile.profile_id] = profile
    logger.debug("Profile %s upserted; total profiles=%d", profile.profile_id, len(profiles))
    return profile


@app.get("/api/profile/{profile_id}", response_model=UserProfile)
async def get_profile(profile_id: str):
    logger.debug("Fetching profile %s", profile_id)
    profile = profiles.get(profile_id)
    if not profile:
        logger.warning("Profile %s not found", profile_id)
        raise HTTPException(status_code=404, detail="Profile not found")
    return profile


def _get_profile_or_default(profile_id: str) -> UserProfile:
    profile = profiles.get(profile_id)
    if not profile:
        logger.info("Creating default profile for %s", profile_id)
        profile = UserProfile(
            profile_id=profile_id,
            impairment_type="none",
            preferences={},
            history=[],
        )
        profiles[profile_id] = profile
    return profile


@app.post("/api/simplify")
async def simplify(req: TextRequest):
    logger.debug("Simplify request for profile=%s text_len=%d", req.profile_id, len(req.text or ""))
    profile = _get_profile_or_default(req.profile_id)
    simplified = await simplify_text_for_profile(req.text, profile)
    profile.history.append({"type": "simplify", "input": req.text, "output": simplified})
    logger.debug("Simplify produced output_len=%d for profile=%s", len(simplified or ""), req.profile_id)
    return {"simplified_text": simplified}


@app.post("/api/explain")
async def explain(req: ExplainRequest):
    logger.debug("Explain request for profile=%s title=%s", req.profile_id, req.page_title)
    profile = _get_profile_or_default(req.profile_id)
    explanation = await explain_page_for_profile(
        page_title=req.page_title,
        page_summary=req.page_summary,
        profile=profile,
    )
    profile.history.append(
        {
            "type": "explain",
            "title": req.page_title,
            "summary": req.page_summary,
            "output": explanation,
        }
    )
    logger.debug("Explain produced output_len=%d for profile=%s", len(explanation or ""), req.profile_id)
    return {"explanation": explanation}


@app.post("/api/voice-command")
async def voice_command(req: VoiceCommandRequest):
    logger.debug("Voice command for profile=%s transcript=%s", req.profile_id, req.transcript[:100])
    profile = _get_profile_or_default(req.profile_id)
    result = await handle_voice_command_for_profile(req.transcript, profile)
    profile.history.append({"type": "voice", "transcript": req.transcript, "result": result})
    logger.debug("Voice command result for profile=%s: %s", req.profile_id, result)
    return result


@app.post("/api/chat")
async def chat(req: ChatRequest):
    logger.debug("Chat request profile=%s message=%s", req.profile_id, req.message[:120])
    profile = _get_profile_or_default(req.profile_id)
    reply = await chat_with_profile(req.message, profile, context=req.context)
    profile.history.append(
        {"type": "chat", "message": req.message, "reply": reply, "context": req.context}
    )
    logger.debug("Chat reply length=%d for profile=%s", len(reply or ""), req.profile_id)
    return {"reply": reply}


if __name__ == "__main__":
    import uvicorn

    logger.info("Starting backend server on 0.0.0.0:8000")
    uvicorn.run("backend.app:app", host="0.0.0.0", port=8000, reload=True)

