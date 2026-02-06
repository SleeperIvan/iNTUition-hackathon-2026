// API client module
// Wraps calls to the FastAPI backend for AI-powered features.

import { loadProfile, saveProfile } from "./userProfile.js";

const API_BASE = "http://localhost:8000";

async function request(path, options = {}) {
  console.debug("api.request", path, options);
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    console.error("api.request error", path, res.status, text);
    throw new Error(`API error ${res.status}: ${text}`);
  }
  const data = await res.json();
  console.debug("api.request response", path, data);
  return data;
}

export async function syncProfileWithBackend() {
  const profile = loadProfile();
  console.debug("syncProfileWithBackend", profile.profile_id);
  const body = JSON.stringify(profile);
  const saved = await request("/api/profile", {
    method: "POST",
    body,
  });
  console.debug("syncProfileWithBackend: saved", saved);
  // Ensure client and server are in sync
  saveProfile(saved);
  return saved;
}

export async function simplifyPageText(text) {
  const profile = loadProfile();
  const body = JSON.stringify({
    text,
    profile_id: profile.profile_id,
  });
  const data = await request("/api/simplify", {
    method: "POST",
    body,
  });
  return data.simplified_text;
}

export async function explainPage({ title, summary }) {
  const profile = loadProfile();
  const body = JSON.stringify({
    page_title: title,
    page_summary: summary,
    profile_id: profile.profile_id,
  });
  const data = await request("/api/explain", {
    method: "POST",
    body,
  });
  return data.explanation;
}

export async function sendVoiceCommand(transcript) {
  const profile = loadProfile();
  const body = JSON.stringify({
    transcript,
    profile_id: profile.profile_id,
  });
  return request("/api/voice-command", {
    method: "POST",
    body,
  });
}

export async function sendChatMessage(message, context = null) {
  const profile = loadProfile();
  const body = JSON.stringify({
    message,
    profile_id: profile.profile_id,
    context,
  });
  const data = await request("/api/chat", {
    method: "POST",
    body,
  });
  return data.reply;
}

