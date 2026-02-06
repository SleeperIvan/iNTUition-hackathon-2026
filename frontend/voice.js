// Voice module
// Wraps Web Speech API for speech-to-text and text-to-speech.

import { loadProfile } from "./userProfile.js";

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

export class VoiceController {
  constructor({ onTranscript, onStatusChange } = {}) {
    this.recognition = SpeechRecognition ? new SpeechRecognition() : null;
    this.isListening = false;
    this.onTranscript = onTranscript || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    if (this.recognition) {
      this.recognition.lang = "en-US";
      this.recognition.continuous = false;
      this.recognition.interimResults = false;

      this.recognition.onstart = () => {
        this.isListening = true;
        console.debug("VoiceController: recognition started");
        this.onStatusChange("Listening...");
      };

      this.recognition.onend = () => {
        this.isListening = false;
        console.debug("VoiceController: recognition ended");
        this.onStatusChange("Voice idle.");
      };

      this.recognition.onerror = (e) => {
        this.isListening = false;
        console.error("VoiceController error", e);
        this.onStatusChange(`Voice error: ${e.error}`);
      };

      this.recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((r) => r[0].transcript)
          .join(" ");
        console.debug("VoiceController transcript", transcript);
        this.onTranscript(transcript);
      };
    }
  }

  supportsSTT() {
    return !!this.recognition;
  }

  supportsTTS() {
    return "speechSynthesis" in window;
  }

  startListening() {
    if (!this.recognition) {
      this.onStatusChange("Speech recognition is not supported in this browser.");
      return;
    }
    if (this.isListening) {
      this.recognition.stop();
      return;
    }
    this.recognition.start();
  }

  speak(text) {
    console.debug("VoiceController.speak", { length: text.length });
    const profile = loadProfile();
    if (!this.supportsTTS()) return;
    if (!profile.preferences.voice_output && profile.impairment_type !== "visual") {
      // Respect user preference unless they have visual impairment, in which
      // case voice is always helpful.
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = profile.impairment_type === "cognitive" ? 0.9 : 1.0;
    utterance.pitch = 1.0;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }
}

