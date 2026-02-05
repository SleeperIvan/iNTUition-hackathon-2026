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
    return {"status": "ok"}


@app.post("/api/profile", response_model=UserProfile)
async def upsert_profile(profile: UserProfile):
    """Create or update a user profile."""
    profiles[profile.profile_id] = profile
    return profile


@app.get("/api/profile/{profile_id}", response_model=UserProfile)
async def get_profile(profile_id: str):
    profile = profiles.get(profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return profile


def _get_profile_or_default(profile_id: str) -> UserProfile:
    profile = profiles.get(profile_id)
    if not profile:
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
    profile = _get_profile_or_default(req.profile_id)
    simplified = await simplify_text_for_profile(req.text, profile)
    profile.history.append({"type": "simplify", "input": req.text, "output": simplified})
    return {"simplified_text": simplified}


@app.post("/api/explain")
async def explain(req: ExplainRequest):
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
    return {"explanation": explanation}


@app.post("/api/voice-command")
async def voice_command(req: VoiceCommandRequest):
    profile = _get_profile_or_default(req.profile_id)
    result = await handle_voice_command_for_profile(req.transcript, profile)
    profile.history.append({"type": "voice", "transcript": req.transcript, "result": result})
    return result


@app.post("/api/chat")
async def chat(req: ChatRequest):
    profile = _get_profile_or_default(req.profile_id)
    reply = await chat_with_profile(req.message, profile, context=req.context)
    profile.history.append(
        {"type": "chat", "message": req.message, "reply": reply, "context": req.context}
    )
    return {"reply": reply}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.app:app", host="0.0.0.0", port=8000, reload=True)

