import os
from typing import Dict, Any, Optional

from .models import UserProfile

import logging

logger = logging.getLogger("backend.ai_service")

try:
    import openai  # type: ignore
except ImportError:  # pragma: no cover - optional dependency
    openai = None


def _get_openai_client():
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key or openai is None:
        logger.debug("OpenAI client not configured (api_key=%s, openai_present=%s)", bool(api_key), openai is not None)
        return None
    openai.api_key = api_key
    logger.debug("OpenAI client configured")
    return openai


async def _call_llm(prompt: str, system_prompt: str) -> Optional[str]:
    """
    Call OpenAI (or compatible) LLM if configured.
    Falls back to None if no API key or library is available.
    """
    client = _get_openai_client()
    if client is None:
        return None

    try:
        logger.debug("Calling LLM with model=%s prompt_len=%d", os.getenv("OPENAI_MODEL", "gpt-5-mini"), len(prompt))
        # Using Chat Completions style API; adjust model name as needed.
        response = client.ChatCompletion.create(
            model=os.getenv("OPENAI_MODEL", "gpt-5-mini"),
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
        )
        result = response.choices[0].message["content"].strip()
        logger.debug("LLM returned result length=%d", len(result))
        return result
    except Exception:
        logger.exception("LLM call failed")
        # In a hackathon demo we silently fall back to heuristic behavior.
        return None


def _heuristic_simplify(text: str, impairment_type: str) -> str:
    """
    Very simple, deterministic text "simplification" for when an LLM is unavailable.
    This is intentionally basic but good enough for a demo.
    """
    # Limit length
    sentences = [s.strip() for s in text.replace("\n", " ").split(".") if s.strip()]
    if impairment_type == "cognitive":
        # Take first 2–3 short sentences as a summary
        short_sentences = sentences[:3]
        bullets = "\n".join(f"- {s}." for s in short_sentences)
        return f"Simplified summary:\n{bullets}"
    else:
        short_sentences = sentences[:4]
        return " ".join(f"{s}." for s in short_sentences)


async def simplify_text_for_profile(text: str, profile: UserProfile) -> str:
    logger.debug("simplify_text_for_profile profile=%s impairment=%s text_len=%d",
                 getattr(profile, "profile_id", None), profile.impairment_type, len(text or ""))
    system_prompt = (
        "You are an accessibility assistant. Simplify the user's text clearly and "
        "gently. Use short sentences, avoid jargon, and keep the original meaning. "
        f"The user has a {profile.impairment_type} impairment."
    )
    prompt = text
    llm_result = await _call_llm(prompt, system_prompt)
    if llm_result:
        logger.debug("LLM provided simplified text length=%d", len(llm_result))
        return llm_result
    logger.debug("Falling back to heuristic simplification")
    return _heuristic_simplify(text, profile.impairment_type)


async def explain_page_for_profile(page_title: str, page_summary: str, profile: UserProfile) -> str:
    logger.debug("explain_page_for_profile profile=%s title=%s summary_len=%d", getattr(profile, "profile_id", None), page_title, len(page_summary or ""))
    system_prompt = (
        "You are an accessibility assistant explaining a web page. "
        "Explain what the page does, its main purpose, and what actions the user can take. "
        "Use clear, friendly language, and adapt to the given impairment type: "
        f"{profile.impairment_type}."
    )
    user_prompt = f"Page title: {page_title}\nPage summary or content:\n{page_summary}"
    llm_result = await _call_llm(user_prompt, system_prompt)
    if llm_result:
        logger.debug("LLM explanation returned length=%d", len(llm_result))
        return llm_result

    # Heuristic fallback
    logger.debug("Falling back to heuristic explanation")
    base = f"This page is called '{page_title}'. "
    if profile.impairment_type == "cognitive":
        return (
            base
            + "Here is a simple description:\n"
            + "- It focuses on: "
            + (page_summary[:140] + "..." if len(page_summary) > 140 else page_summary)
        )
    return base + "It mainly covers: " + page_summary[:280] + ("..." if len(page_summary) > 280 else "")


async def handle_voice_command_for_profile(transcript: str, profile: UserProfile) -> Dict[str, Any]:
    """
    Interpret simple voice commands and optionally delegate to the LLM.
    Returns a dict with 'response_text' and optional 'action'.
    """
    normalized = transcript.lower().strip()
    logger.debug("handle_voice_command_for_profile profile=%s normalized=%s", getattr(profile, "profile_id", None), normalized)

    # Simple rule-based commands that directly map to UI actions
    if "simplify" in normalized and "page" in normalized:
        logger.debug("Voice command matched: simplify_page")
        return {
            "response_text": "Okay, I will simplify the page content for you.",
            "action": "simplify_page",
        }
    if "explain" in normalized and "page" in normalized:
        logger.debug("Voice command matched: explain_page")
        return {
            "response_text": "I will explain what this page does.",
            "action": "explain_page",
        }
    if "increase" in normalized and "font" in normalized:
        logger.debug("Voice command matched: increase_font")
        return {
            "response_text": "I will increase the font size to make text easier to read.",
            "action": "increase_font",
        }
    if "decrease" in normalized and "font" in normalized:
        logger.debug("Voice command matched: decrease_font")
        return {
            "response_text": "I will make the font size smaller.",
            "action": "decrease_font",
        }

    # Fallback to LLM-based natural language response
    system_prompt = (
        "You are a voice-based accessibility assistant. "
        "The user may have visual, cognitive, or motor impairments. "
        "Respond briefly, clearly, and kindly. "
        f"User impairment type: {profile.impairment_type}."
    )
    llm_result = await _call_llm(normalized, system_prompt)
    if llm_result:
        logger.debug("Voice LLM response length=%d", len(llm_result))
        return {"response_text": llm_result, "action": None}

    # Heuristic fallback
    logger.debug("Voice fallback heuristic used for transcript")
    return {
        "response_text": f"I heard: '{transcript}'. I am here to help you navigate and simplify this page.",
        "action": None,
    }


async def chat_with_profile(message: str, profile: UserProfile, context: Optional[Dict[str, Any]] = None) -> str:
    logger.debug("chat_with_profile profile=%s impairment=%s message_len=%d context_present=%s", getattr(profile, "profile_id", None), profile.impairment_type, len(message or ""), bool(context))
    system_prompt = (
        "You are a multimodal accessibility chat assistant helping a user with "
        f"{profile.impairment_type} impairment. Respond in a concise, friendly way. "
        "If you give instructions, keep them step-by-step and easy to follow."
    )
    if context:
        user_prompt = f"Context: {context}\nUser message: {message}"
    else:
        user_prompt = message
    llm_result = await _call_llm(user_prompt, system_prompt)
    if llm_result:
        logger.debug("chat LLM returned length=%d", len(llm_result))
        return llm_result

    # Heuristic fallback
    logger.debug("chat fallback heuristic used")
    if profile.impairment_type == "cognitive":
        return f"Here is a simple response to your question: {message[:200]}"
    return f"You asked: {message[:200]}. I will help you as best as I can."

