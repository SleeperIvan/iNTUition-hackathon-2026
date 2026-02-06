// Main frontend wiring for the Adaptive Accessibility demo

import {
  loadProfile,
  saveProfile,
  updateProfileFromForm,
  syncFormWithProfile,
} from "./userProfile.js";
import { initAdaptiveFromStorage, applyAdaptiveStyles } from "./adaptive.js";
import { VoiceController } from "./voice.js";
import {
  syncProfileWithBackend,
  simplifyPageText,
  explainPage,
  sendVoiceCommand,
  sendChatMessage,
} from "./api.js";

console.debug("frontend.app initializing");

let currentProfile = null;
let voiceController = null;

function initProfile() {
  console.debug("initProfile: loading current profile");
  currentProfile = initAdaptiveFromStorage();
  syncFormWithProfile(currentProfile);
  // Best-effort sync with backend; if backend is off, UI still works.
  syncProfileWithBackend().catch(() => {
    // Silent in demo; could show a warning toast in a real app.
  });
}

function initProfileForm() {
  const form = document.getElementById("profile-form");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    currentProfile = updateProfileFromForm(currentProfile);
    saveProfile(currentProfile);
    applyAdaptiveStyles(currentProfile);
    syncProfileWithBackend().catch(() => {});
  });
}

function getPageSummary() {
  const headerDesc = document.getElementById("page-description")?.textContent || "";
  const simplifiedText = document.getElementById("simplified-view-content")?.textContent || "";
  return `${headerDesc}\n\nSimplified view content:\n${simplifiedText}`;
}

function initSimplifyAndExplain() {
  const simplifyBtn = document.getElementById("simplify-page-btn");
  const explainBtn = document.getElementById("explain-page-btn");
  const simplifiedContentEl = document.getElementById("simplified-view-content");

  if (simplifyBtn) {
    simplifyBtn.addEventListener("click", async () => {
      if (!simplifiedContentEl) return;
      simplifyBtn.disabled = true;
      simplifyBtn.textContent = "Simplifying...";
      try {
        const summary = getPageSummary();
        console.debug("frontend.simplify: summary length", summary.length);
        const simplified = await simplifyPageText(summary);
        console.debug("frontend.simplify result", simplified);
        simplifiedContentEl.textContent = simplified;
        if (voiceController) {
          voiceController.speak(simplified);
        }
      } catch (err) {
        console.error("frontend.simplify failed", err);
        simplifiedContentEl.textContent =
          "Unable to simplify the page right now. Please check that the backend server is running.";
      } finally {
        simplifyBtn.disabled = false;
        simplifyBtn.textContent = "Simplify Page";
      }
    });
  }

  if (explainBtn) {
    explainBtn.addEventListener("click", async () => {
      const explanationTarget = simplifiedContentEl;
      if (!explanationTarget) return;
      explainBtn.disabled = true;
      explainBtn.textContent = "Explaining...";
      try {
        const explanation = await explainPage({
          title: document.title,
          summary: getPageSummary(),
        });
        explanationTarget.textContent = explanation;
        if (voiceController) {
          voiceController.speak(explanation);
        }
      } catch (err) {
        explanationTarget.textContent =
          "Unable to explain the page right now. Please check that the backend server is running.";
      } finally {
        explainBtn.disabled = false;
        explainBtn.textContent = "Explain Page";
      }
    });
  }
}

function appendChatMessage(role, text) {
  const log = document.getElementById("chat-log");
  if (!log) return;
  const div = document.createElement("div");
  div.className = `chat-message ${role}`;
  const roleSpan = document.createElement("span");
  roleSpan.className = "role";
  roleSpan.textContent = role === "user" ? "You:" : "Assistant:";
  const textSpan = document.createElement("span");
  textSpan.textContent = text;
  div.appendChild(roleSpan);
  div.appendChild(textSpan);
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function initChat() {
  const input = document.getElementById("chat-input");
  const sendBtn = document.getElementById("chat-send-btn");
  if (!input || !sendBtn) return;

  async function send() {
    const message = input.value.trim();
    if (!message) return;
    appendChatMessage("user", message);
    input.value = "";
    sendBtn.disabled = true;
    sendBtn.textContent = "Sending...";
    try {
      console.debug("frontend.chat sending", message);
      const reply = await sendChatMessage(message, {
        page_title: document.title,
        page_summary: getPageSummary(),
      });
      console.debug("frontend.chat reply", reply);
      appendChatMessage("assistant", reply);
      if (voiceController) {
        voiceController.speak(reply);
      }
    } catch (err) {
      console.error("frontend.chat failed", err);
      appendChatMessage(
        "assistant",
        "I could not reach the accessibility assistant. Please check that the backend server is running."
      );
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = "Send";
    }
  }

  sendBtn.addEventListener("click", send);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    }
  });
}

function initVoice() {
  const statusEl = document.getElementById("voice-status");
  const toggleBtn = document.getElementById("voice-toggle-btn");
  if (!statusEl || !toggleBtn) return;

  voiceController = new VoiceController({
    onTranscript: async (transcript) => {
      statusEl.textContent = `Heard: "${transcript}"`;
      appendChatMessage("user", `[Voice] ${transcript}`);
      try {
        const result = await sendVoiceCommand(transcript);
        const responseText = result.response_text || "I processed your voice command.";
        appendChatMessage("assistant", responseText);
        if (voiceController) {
          voiceController.speak(responseText);
        }
        // Handle simple UI actions triggered by AI
        if (result.action === "simplify_page") {
          document.getElementById("simplify-page-btn")?.click();
        } else if (result.action === "explain_page") {
          document.getElementById("explain-page-btn")?.click();
        } else if (result.action === "increase_font") {
          document.body.style.fontSize = "1.2rem";
        } else if (result.action === "decrease_font") {
          document.body.style.fontSize = "1rem";
        }
      } catch (err) {
        appendChatMessage(
          "assistant",
          "I could not process your voice command. Please check that the backend server is running."
        );
      }
    },
    onStatusChange: (msg) => {
      statusEl.textContent = msg;
      toggleBtn.textContent = msg.startsWith("Listening") ? "Stop Voice Input" : "Start Voice Input";
    },
  });

  if (!voiceController.supportsSTT()) {
    statusEl.textContent =
      "Speech recognition is not supported in this browser. Try Chrome on desktop for the full demo.";
    toggleBtn.disabled = true;
  }

  toggleBtn.addEventListener("click", () => {
    voiceController.startListening();
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initProfile();
  initProfileForm();
  initSimplifyAndExplain();
  initChat();
  initVoice();
});

