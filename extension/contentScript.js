(function () {
  const API_BASE = "http://localhost:8000";
  const STORAGE_KEY = "aa_profile_v1";
  console.debug("contentScript: initializing", { API_BASE, STORAGE_KEY });

  function getDefaultProfile() {
    return {
      profile_id: "extension-user-1",
      impairment_type: "none", // "visual" | "cognitive" | "motor" | "none"
      preferences: {
        voice_output: false,
        high_contrast: false,
      },
      history: [],
    };
  }

  function loadProfile() {
    return new Promise((resolve) => {
      try {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
          chrome.storage.sync.get([STORAGE_KEY], (data) => {
            const stored = data && data[STORAGE_KEY];
            console.debug("contentScript.loadProfile: chrome storage returned", { stored });
            resolve(stored || getDefaultProfile());
          });
        } else {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (!raw) return resolve(getDefaultProfile());
          try {
            const parsed = JSON.parse(raw);
            resolve({
              ...getDefaultProfile(),
              ...parsed,
              preferences: {
                ...getDefaultProfile().preferences,
                ...(parsed.preferences || {}),
              },
            });
          } catch {
            resolve(getDefaultProfile());
          }
        }
      } catch {
        resolve(getDefaultProfile());
      }
    });
  }

  function saveProfile(profile) {
    try {
      console.debug("contentScript.saveProfile", profile.profile_id);
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.set({ [STORAGE_KEY]: profile });
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      }
    } catch (err) {
      console.error("contentScript.saveProfile failed", err);
      // ignore
    }
  }

  async function apiRequest(path, body) {
    console.debug("contentScript.apiRequest", path, body);
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error("contentScript.apiRequest error", res.status, text);
      throw new Error(`API error ${res.status}: ${text}`);
    }
    const data = await res.json();
    console.debug("contentScript.apiRequest response", path, data);
    return data;
  }

  async function syncProfileWithBackend(profile) {
    try {
      const saved = await apiRequest("/api/profile", profile);
      saveProfile(saved);
      return saved;
    } catch {
      return profile;
    }
  }

  function getPageSummary() {
    const title = document.title || "";
    const bodyText = document.body ? document.body.innerText || "" : "";
    const maxLen = 5000;
    const truncated = bodyText.length > maxLen ? bodyText.slice(0, maxLen) : bodyText;
    return `Title: ${title}\n\nPage text:\n${truncated}`;
  }

  // Voice helpers
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition || null;

  function createVoiceController(profileRef, onTranscript, onStatusChange) {
    const controller = {
      recognition: null,
      isListening: false,
      startListening() {
        if (!this.recognition) {
          onStatusChange("Speech recognition is not supported in this browser.");
          return;
        }
        if (this.isListening) {
          this.recognition.stop();
          return;
        }
        this.recognition.start();
      },
      speak(text) {
        const profile = profileRef.current;
        if (!("speechSynthesis" in window)) return;
        if (!profile.preferences.voice_output && profile.impairment_type !== "visual") {
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = profile.impairment_type === "cognitive" ? 0.9 : 1.0;
        utterance.pitch = 1.0;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      },
    };

    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.lang = "en-US";
      rec.continuous = false;
      rec.interimResults = false;

      rec.onstart = () => {
        controller.isListening = true;
        console.debug("Voice recognition started");
        onStatusChange("Listening...");
      };
      rec.onend = () => {
        controller.isListening = false;
        console.debug("Voice recognition ended");
        onStatusChange("Voice idle.");
      };
      rec.onerror = (e) => {
        controller.isListening = false;
        console.error("Voice recognition error", e);
        onStatusChange(`Voice error: ${e.error}`);
      };
      rec.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((r) => r[0].transcript)
          .join(" ");
        console.debug("Voice transcript received", transcript);
        onTranscript(transcript);
      };

      controller.recognition = rec;
    }

    return controller;
  }

  function applyAdaptiveClasses(rootEl, profile) {
    console.debug("applyAdaptiveClasses", profile.impairment_type, profile.preferences);
    // Adapt the assistant panel itself
    rootEl.classList.remove(
      "aa-mode-visual",
      "aa-mode-cognitive",
      "aa-mode-motor",
      "aa-high-contrast"
    );
    switch (profile.impairment_type) {
      case "visual":
        rootEl.classList.add("aa-mode-visual");
        break;
      case "cognitive":
        rootEl.classList.add("aa-mode-cognitive");
        break;
      case "motor":
        rootEl.classList.add("aa-mode-motor");
        break;
      default:
        break;
    }
    if (profile.preferences.high_contrast) {
      rootEl.classList.add("aa-high-contrast");
    }

    // Adapt the underlying web page as well
    const html = document.documentElement;
    html.classList.remove(
      "aa-page-visual",
      "aa-page-cognitive",
      "aa-page-motor",
      "aa-page-high-contrast",
      "aa-page-simplified"
    );
    switch (profile.impairment_type) {
      case "visual":
        html.classList.add("aa-page-visual");
        break;
      case "cognitive":
        html.classList.add("aa-page-cognitive");
        break;
      case "motor":
        html.classList.add("aa-page-motor");
        break;
      default:
        break;
    }
    if (profile.preferences.high_contrast) {
      html.classList.add("aa-page-high-contrast");
    }
  }

  // Enhanced screen reader for comprehensive webpage navigation
  function createScreenReaderController(profileRef, voiceController) {
    const focusedElements = new WeakSet();
    const SKIP_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "META", "LINK"];

    function getAccessibleName(element) {
      // 1. Check for aria-label
      const ariaLabel = element.getAttribute("aria-label");
      if (ariaLabel) return ariaLabel;

      // 2. Check for aria-labelledby
      const ariaLabelledby = element.getAttribute("aria-labelledby");
      if (ariaLabelledby) {
        const labelIds = ariaLabelledby.split(" ");
        const labels = labelIds
          .map((id) => document.getElementById(id)?.innerText)
          .filter(Boolean);
        if (labels.length) return labels.join(" ");
      }

      // 3. Check for associated labels (form elements)
      if (element.tagName === "INPUT" && element.id) {
        const label = document.querySelector(`label[for="${element.id}"]`);
        if (label) return label.innerText;
      }

      // 4. Get alt text for images
      if (element.tagName === "IMG") {
        const alt = element.getAttribute("alt");
        if (alt) return alt;
      }

      // 5. Check for title attribute
      const title = element.getAttribute("title");
      if (title) return title;

      // 6. Get text content for text nodes
      const text = element.innerText;
      if (text && text.trim().length > 0 && text.trim().length < 300) {
        return text.trim();
      }

      return null;
    }

    function getElementType(element) {
      const tag = element.tagName.toLowerCase();
      const role = element.getAttribute("role");

      if (role) return role;
      if (tag === "h1") return "heading 1";
      if (tag === "h2") return "heading 2";
      if (tag === "h3") return "heading 3";
      if (tag === "h4") return "heading 4";
      if (tag === "h5") return "heading 5";
      if (tag === "h6") return "heading 6";
      if (tag === "button") return "button";
      if (tag === "a") return "link";
      if (tag === "input") {
        const type = element.getAttribute("type") || "text";
        return `${type} input`;
      }
      if (tag === "textarea") return "text area";
      if (tag === "select") return "dropdown";
      if (tag === "form") return "form";
      if (tag === "nav") return "navigation";
      if (tag === "section") return "section";
      if (tag === "article") return "article";
      if (tag === "main") return "main content";
      if (tag === "header") return "header";
      if (tag === "footer") return "footer";
      if (tag === "img") return "image";
      if (tag === "video") return "video";
      if (tag === "audio") return "audio";

      return null;
    }

    function shouldIncludeInFullRead(element) {
      // Skip extension's own panel
      if (element.closest("#aa-root")) return false;

      // Skip script, style, etc.
      if (SKIP_TAGS.includes(element.tagName)) return false;

      // Skip hidden elements
      if (element.hidden || element.style?.display === "none") return false;

      // Check if element or parent has visibility hidden
      const style = window.getComputedStyle(element);
      if (style.visibility === "hidden" || style.display === "none") return false;

      // Include skip links even if visually hidden
      if (element.classList.contains("skip") || element.textContent?.match(/skip/i)) {
        return true;
      }

      // Include interactive and semantic elements
      const interactiveSelectors = [
        "button",
        "a",
        "input[type='button']",
        "input[type='submit']",
        "input[type='reset']",
        "input[type='text']",
        "input[type='password']",
        "input[type='email']",
        "input[type='number']",
        "input[type='checkbox']",
        "input[type='radio']",
        "textarea",
        "select",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "nav",
        "main",
        "article",
        "section",
        "img[alt]",
        "video",
        "audio",
        "[role='button']",
        "[role='link']",
        "[role='heading']",
        "[role='menuitem']",
      ];

      return interactiveSelectors.some((selector) => element.matches(selector));
    }

    function getFullElementDescription(element) {
      const name = getAccessibleName(element);
      const type = getElementType(element);

      let description = "";
      if (type) description += type;
      if (name) description += (description ? ": " : "") + name;

      // Add special info for images/videos/audio
      if (element.tagName === "IMG") {
        const src = element.getAttribute("src");
        if (!name && src) description += ` (Image: ${src})`;
      } else if (element.tagName === "VIDEO") {
        const src = element.querySelector("source")?.getAttribute("src") || element.getAttribute("src");
        if (src) description += ` (Video: ${src})`;
      } else if (element.tagName === "AUDIO") {
        const src = element.querySelector("source")?.getAttribute("src") || element.getAttribute("src");
        if (src) description += ` (Audio: ${src})`;
      }

      return description;
    }

    function handleFocus(event) {
      const profile = profileRef.current;
      if (!profile.preferences.voice_output && profile.impairment_type !== "visual") {
        return;
      }

      const element = event.target;

      // Check if element should be read (including panel elements)
      const shouldRead = shouldIncludeInFullRead(element) || element.closest("#aa-root");

      if (shouldRead) {
        focusedElements.add(element);
        const description = getFullElementDescription(element);

        if (description && description.trim().length > 0) {
          voiceController.speak(description);
        }
      }
    }



    function enableScreenReader() {
      document.addEventListener("focus", handleFocus, true);
    }

    function disableScreenReader() {
      document.removeEventListener("focus", handleFocus, true);
    }

    return {
      enable: enableScreenReader,
      disable: disableScreenReader,
      isEnabled: () => {
        const profile = profileRef.current;
        return profile.preferences.voice_output || profile.impairment_type === "visual";
      },
    };
  }

  function injectPanel(profile) {
    console.debug("injectPanel: profile", profile.profile_id);
    if (document.getElementById("aa-root") || document.getElementById("aa-toggle-tab")) {
      return;
    }

    const toggle = document.createElement("button");
    toggle.id = "aa-toggle-tab";
    toggle.className = "aa-toggle-tab";
    toggle.type = "button";
    toggle.textContent = "Accessibility Assistant (Alt+A)";
    toggle.setAttribute("aria-label", "Open accessibility assistant panel, Alt+A");
    document.documentElement.appendChild(toggle);

    const root = document.createElement("div");
    root.id = "aa-root";
    root.className = "aa-root";
    document.documentElement.appendChild(root);

    const panel = document.createElement("div");
    panel.className = "aa-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "AI accessibility assistant");

    panel.innerHTML = `
      <div class="aa-header">
        <div>
          <div class="aa-header-title">Adaptive Accessibility</div>
          <div class=\"aa-header-subtitle\">AI assistant for this page • Press Alt+A to toggle</div>
        </div>
        <button type="button" class="aa-close-btn" aria-label="Close accessibility panel">✕</button>
      </div>

      <div class="aa-section" id="aa-accessibility-selector">
        <div class="aa-section-title">Accessibility Mode</div>
        <label class="aa-label" for="aa-impairment-type">Impairment type</label>
        <select id="aa-impairment-type" class="aa-select">
          <option value="none">None / default</option>
          <option value="visual">Visual impairment</option>
          <option value="cognitive">Cognitive impairment</option>
          <option value="motor">Motor impairment</option>
        </select>
        <div class="aa-checkbox-row">
          <label><input type="checkbox" id="aa-pref-voice-output" /> Prefer voice output</label>
          <label><input type="checkbox" id="aa-pref-high-contrast" /> High contrast panel</label>
        </div>
        <div id="aa-screen-reader-status" class="aa-screen-reader-status" style="margin-top: 6px; font-size: 11px; color: #22c55e;"></div>
        <div class="aa-row" style="margin-top:4px;">
          <button type="button" id="aa-save-profile-btn" class="aa-btn aa-btn-primary">Save profile</button>
        </div>
      </div>

      <div class="aa-section" id="aa-simplified-section">
        <div class="aa-section-title">Simplified View</div>
        <div id="aa-simplified-view" class="aa-simplified-view">
          Click "Simplify Page" to see a simpler version of this page here.
        </div>
        <div class="aa-row">
          <button type="button" id="aa-simplify-page-btn" class="aa-btn aa-btn-primary">Simplify Page</button>
          <button type="button" id="aa-explain-page-btn" class="aa-btn aa-btn-secondary">Explain Page</button>
        </div>
      </div>

      <div class="aa-section" id="aa-chat-section">
        <div class="aa-section-title">Accessibility Assistant Chat</div>
        <div id="aa-chat-log" class="aa-chat-log" aria-live="polite"></div>
        <label class="aa-label" for="aa-chat-input">Ask a question</label>
        <textarea id="aa-chat-input" class="aa-textarea" placeholder="Ask things like: What does this page do? How can I use voice controls?"></textarea>
        <div class="aa-row" style="justify-content:flex-end; margin-top:4px;">
          <button type="button" id="aa-chat-send-btn" class="aa-btn aa-btn-primary">Send</button>
        </div>
      </div>

      <div class="aa-section" id="aa-voice-section">
        <div class="aa-section-title">Voice Control</div>
        <div class="aa-label">
          Say commands like <strong>"Simplify the page"</strong> or <strong>"Explain this page"</strong>.
        </div>
        <div class="aa-row" style="margin-top:4px;">
          <button type="button" id="aa-voice-toggle-btn" class="aa-btn aa-btn-primary">Start Voice Input</button>
        </div>
        <div id="aa-voice-status" class="aa-voice-status" aria-live="polite">Voice idle.</div>
      </div>
    `;

    root.appendChild(panel);

    const profileRef = { current: profile };
    applyAdaptiveClasses(root, profileRef.current);

    // Wire up controls
    const impairmentSelect = panel.querySelector("#aa-impairment-type");
    const voicePref = panel.querySelector("#aa-pref-voice-output");
    const hcPref = panel.querySelector("#aa-pref-high-contrast");
    const saveProfileBtn = panel.querySelector("#aa-save-profile-btn");
    const simplifiedView = panel.querySelector("#aa-simplified-view");
    const simplifyBtn = panel.querySelector("#aa-simplify-page-btn");
    const explainBtn = panel.querySelector("#aa-explain-page-btn");
    const chatLog = panel.querySelector("#aa-chat-log");
    const chatInput = panel.querySelector("#aa-chat-input");
    const chatSendBtn = panel.querySelector("#aa-chat-send-btn");
    const voiceToggleBtn = panel.querySelector("#aa-voice-toggle-btn");
    const voiceStatusEl = panel.querySelector("#aa-voice-status");
    const screenReaderStatusEl = panel.querySelector("#aa-screen-reader-status");
    const closeBtn = panel.querySelector(".aa-close-btn");

    // Sync form with profile
    if (impairmentSelect) impairmentSelect.value = profile.impairment_type || "none";
    if (voicePref) voicePref.checked = !!profile.preferences.voice_output;
    if (hcPref) hcPref.checked = !!profile.preferences.high_contrast;

    function appendChatMessage(role, text) {
      if (!chatLog) return;
      const div = document.createElement("div");
      div.className =
        "aa-chat-message " +
        (role === "user" ? "aa-chat-message-user" : "aa-chat-message-assistant");
      const roleSpan = document.createElement("span");
      roleSpan.className = "aa-chat-role";
      roleSpan.textContent = role === "user" ? "You:" : "Assistant:";
      const textSpan = document.createElement("span");
      textSpan.textContent = text;
      div.appendChild(roleSpan);
      div.appendChild(textSpan);
      chatLog.appendChild(div);
      chatLog.scrollTop = chatLog.scrollHeight;
    }

    const voiceController = createVoiceController(
      profileRef,
      async (transcript) => {
        if (voiceStatusEl) voiceStatusEl.textContent = `Heard: "${transcript}"`;
        appendChatMessage("user", `[Voice] ${transcript}`);
        try {
          const result = await apiRequest("/api/voice-command", {
            transcript,
            profile_id: profileRef.current.profile_id,
          });
          console.debug("voice-command result", result);
          const responseText =
            result.response_text || "I processed your voice command.";
          appendChatMessage("assistant", responseText);
          voiceController.speak(responseText);
          if (simplifiedView) {
            simplifiedView.classList.add("aa-highlight");
            setTimeout(() => simplifiedView.classList.remove("aa-highlight"), 1200);
          }
          if (result.action === "simplify_page" && simplifyBtn) {
            simplifyBtn.click();
          } else if (result.action === "explain_page" && explainBtn) {
            explainBtn.click();
          } else if (result.action === "increase_font") {
            document.documentElement.style.fontSize = "110%";
          } else if (result.action === "decrease_font") {
            document.documentElement.style.fontSize = "100%";
          }
        } catch (err) {
          console.error("voice command processing failed", err);
          appendChatMessage(
            "assistant",
            "I could not process your voice command. Please check that the backend server is running."
          );
        }
      },
      (msg) => {
        if (voiceStatusEl) voiceStatusEl.textContent = msg;
        if (voiceToggleBtn) {
          voiceToggleBtn.textContent = msg.startsWith("Listening")
            ? "Stop Voice Input"
            : "Start Voice Input";
        }
      }
    );

    // Initialize screen reader controller
    const screenReaderController = createScreenReaderController(profileRef, voiceController);
    if (screenReaderController.isEnabled()) {
      screenReaderController.enable();
    }

    if (!voiceController.recognition && voiceStatusEl && voiceToggleBtn) {
      voiceStatusEl.textContent =
        "Speech recognition is not supported in this browser. Try Chrome on desktop for the full demo.";
      voiceToggleBtn.disabled = true;
    }

    if (saveProfileBtn) {
      saveProfileBtn.addEventListener("click", async () => {
        const updated = {
          ...profileRef.current,
          impairment_type: impairmentSelect ? impairmentSelect.value : "none",
          preferences: {
            ...profileRef.current.preferences,
            voice_output: !!(voicePref && voicePref.checked),
            high_contrast: !!(hcPref && hcPref.checked),
          },
        };
        profileRef.current = updated;
        saveProfile(updated);
        applyAdaptiveClasses(root, updated);
        
        // Update screen reader based on new preferences
        if (screenReaderController.isEnabled()) {
          screenReaderController.enable();
          if (screenReaderStatusEl) {
            screenReaderStatusEl.textContent = "✓ Screen reader enabled";
          }
        } else {
          screenReaderController.disable();
          if (screenReaderStatusEl) {
            screenReaderStatusEl.textContent = "Screen reader disabled";
          }
        }
        
        await syncProfileWithBackend(updated);
      });
      
      // Update screen reader status display on load
      if (screenReaderStatusEl) {
        if (screenReaderController.isEnabled()) {
          screenReaderStatusEl.textContent = "✓ Screen reader enabled";
        } else {
          screenReaderStatusEl.textContent = "Screen reader disabled";
        }
      }
    }

    if (simplifyBtn && simplifiedView) {
      simplifyBtn.addEventListener("click", async () => {
        simplifyBtn.disabled = true;
        simplifyBtn.textContent = "Simplifying...";
        simplifiedView.textContent = "Simplifying this page...";
        simplifiedView.classList.add("aa-highlight");
        try {
          const summary = getPageSummary();
          console.debug("simplify page: sending summary length", summary.length);
          const data = await apiRequest("/api/simplify", {
            text: summary,
            profile_id: profileRef.current.profile_id,
          });
          console.debug("simplify result", data);
          simplifiedView.textContent = data.simplified_text;
          voiceController.speak(data.simplified_text);
        } catch (err) {
          console.error("simplify page failed", err);
          simplifiedView.textContent =
            "Unable to simplify the page right now. Please check that the backend server is running.";
          // Visually simplify the page layout while this view is active
          document.documentElement.classList.add("aa-page-simplified");
        } finally {
          simplifyBtn.disabled = false;
          simplifyBtn.textContent = "Simplify Page";
          setTimeout(() => simplifiedView.classList.remove("aa-highlight"), 1200);
        }
      });
    }

    if (explainBtn && simplifiedView) {
      explainBtn.addEventListener("click", async () => {
        explainBtn.disabled = true;
        explainBtn.textContent = "Explaining...";
        simplifiedView.textContent = "Explaining what this page does...";
        simplifiedView.classList.add("aa-highlight");
        try {
          const pageSummary = getPageSummary();
          console.debug("explain page: sending summary length", pageSummary.length);
          const data = await apiRequest("/api/explain", {
            page_title: document.title || "",
            page_summary: pageSummary,
            profile_id: profileRef.current.profile_id,
          });
          console.debug("explain result", data);
          simplifiedView.textContent = data.explanation;
          voiceController.speak(data.explanation);
        } catch (err) {
          console.error("explain page failed", err);
          simplifiedView.textContent =
            "Unable to explain the page right now. Please check that the backend server is running.";
          document.documentElement.classList.add("aa-page-simplified");
        } finally {
          explainBtn.disabled = false;
          explainBtn.textContent = "Explain Page";
          setTimeout(() => simplifiedView.classList.remove("aa-highlight"), 1200);
        }
      });
    }

    if (chatSendBtn && chatInput) {
      async function sendChat() {
        const text = chatInput.value.trim();
        if (!text) return;
        appendChatMessage("user", text);
        chatInput.value = "";
        chatSendBtn.disabled = true;
        chatSendBtn.textContent = "Sending...";
        try {
          const data = await apiRequest("/api/chat", {
            message: text,
            profile_id: profileRef.current.profile_id,
            context: {
              page_title: document.title || "",
              page_summary: getPageSummary(),
            },
          });
          appendChatMessage("assistant", data.reply);
          voiceController.speak(data.reply);
        } catch (err) {
          appendChatMessage(
            "assistant",
            "I could not reach the accessibility assistant. Please check that the backend server is running."
          );
        } finally {
          chatSendBtn.disabled = false;
          chatSendBtn.textContent = "Send";
        }
      }

      chatSendBtn.addEventListener("click", sendChat);
      chatInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          sendChat();
        }
      });
    }

    if (voiceToggleBtn) {
      voiceToggleBtn.addEventListener("click", () => {
        voiceController.startListening();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        root.remove();
        toggle.remove();
      });
    }

    toggle.addEventListener("click", () => {
      const isHidden = root.style.display === "none";
      root.style.display = isHidden ? "block" : "none";
      toggle.textContent = isHidden ? "Accessibility Assistant" : "Show Accessibility Assistant";
      if (!isHidden) {
        // Focus on first interactive element in panel when opening
        const firstFocusable = panel.querySelector("button, input, select, textarea");
        if (firstFocusable) {
          firstFocusable.focus();
        }
      }
    });
  }

  // Setup keyboard shortcut for accessibility panel (Alt+A)
  document.addEventListener("keydown", (e) => {
    if (e.altKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      const root = document.getElementById("aa-root");
      const toggle = document.getElementById("aa-toggle-tab");
      if (root && toggle) {
        const isHidden = root.style.display === "none";
        root.style.display = isHidden ? "block" : "none";
        toggle.textContent = isHidden ? "Accessibility Assistant" : "Show Accessibility Assistant";
        const panel = root.querySelector(".aa-panel");
        const firstFocusable = panel?.querySelector("button, input, select, textarea");
        if (firstFocusable) {
          firstFocusable.focus();
        }
      }
    }
  });

  // Initialize on this page
  loadProfile().then((profile) => {
    injectPanel(profile);
    syncProfileWithBackend(profile);
  });
})();

