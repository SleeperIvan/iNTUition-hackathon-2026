# iNTUition-hackathon – Adaptive Accessibility Demo

This project is a hackathon-ready, end-to-end AI-powered adaptive accessibility system.
It provides an adaptive interface for users with **visual, cognitive, or motor**
impairments, with **multimodal interaction** (text, voice, visual adaptation).

The stack is:

- **Backend**: FastAPI (Python) with optional OpenAI integration
- **Frontend**: HTML + modular JavaScript
- **Voice**: Web Speech API (speech-to-text + text-to-speech)

---

## Folder structure

- `backend/`
  - `app.py` – FastAPI app with endpoints for profiles, simplification, explanations, chat, and voice commands
  - `ai_service.py` – AI integration and adaptive logic based on user profiles
  - `requirements.txt` – Python dependencies
- `frontend/`
  - `index.html` – Main page with all components (AccessibilitySelector, SimplifiedView, ChatInterface, VoiceControl)
  - `styles.css` – Adaptive and high-contrast styling
  - `userProfile.js` – User profile storage (impairment type, preferences, history)
  - `adaptive.js` – Applies visual, cognitive, and motor adaptation rules
  - `voice.js` – Voice input/output via Web Speech API
  - `api.js` – Client for FastAPI endpoints
  - `app.js` – Main wiring for interactions and demo scenarios

---

## Backend setup

1. Create and activate a virtual environment (optional but recommended):

   ```bash
   cd backend
   python -m venv .venv
   .venv\Scripts\activate
   ```

2. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

3. (Optional) Configure OpenAI for higher-quality AI:

   - Set environment variables:

     ```bash
     set OPENAI_API_KEY=YOUR_KEY_HERE
     set OPENAI_MODEL=gpt-4o-mini
     ```

   - If these are not set or the `openai` package is unavailable, the backend
     falls back to simple, deterministic heuristic simplification and responses.

4. Run the backend server:

   ```bash
   uvicorn backend.app:app --reload --host 0.0.0.0 --port 8000
   ```

The API root will be at `http://localhost:8000`, with health check at
`http://localhost:8000/api/health`.

---

## Frontend setup

The frontend is a simple static site; you can open it directly, but for full
APIs to work you should serve it via a local static server.

From the project root:

```bash
cd frontend
python -m http.server 5173
```

Then open:

- `http://localhost:5173/index.html`

Alternatively, any static HTTP server (VS Code Live Server, `npx serve`, etc.)
will work.

---

## Run as browser extension

To use the app with any website, it must be used as a browser extension.

Follow these steps to run it as a browser extension (Chrome):

1. Open extensions tab
2. Enable developer mode
3. Load unpacked and choose the root directory of the app

Use the keyboard shortcut Alt+A to open and close accessibility panel. Use the tab and shift-tab to navigate through the page as a visually impaired person.

## Demo scenarios

- **Visual impairment mode**
  - In the "Accessibility Mode" card, choose **Visual impairment**, enable
    **Prefer voice output**, and click **Save profile**.
  - The UI switches to larger fonts and high-emphasis styling; when you click
    **Simplify Page** or chat with the assistant, the response is read aloud.

- **Cognitive impairment mode**
  - Select **Cognitive impairment** and save.
  - Layout and styles favor clear borders and step-by-step explanations. Use
    **Simplify Page** to see shorter, bullet-style summaries.

- **Motor impairment mode**
  - Select **Motor impairment** and save.
  - Buttons become larger and easier to hit; voice input is emphasized. Click
    **Start Voice Input** and use commands like "Simplify the page" or
    "Explain this page".

- **Simplify Page**
  - Click **Simplify Page**. The current page description is sent to the
    backend, simplified using AI or heuristics, and displayed in the
    **Simplified View** card (and spoken aloud if enabled).

- **Explain Page**
  - Click **Explain Page**. The backend generates an explanation of what the
    page does and how to use it, tailored to the profile.

- **Voice command**
  - Click **Start Voice Input** (Chrome recommended).
  - Say commands like:
    - "Simplify the page"
    - "Explain this page"
    - "Increase font size"
  - The backend interprets the command and may trigger UI actions plus an
    assistant response, spoken aloud when appropriate.

- **Ask “What does this page do?”**
  - In the chat area, type "What does this page do?" and click **Send**.
  - The backend returns a clear explanation based on the current profile and
    page context; in visual mode, it is also spoken aloud.

This setup is designed for rapid hackathon demos: start the backend, start a
static server for `frontend/`, open the page, select a profile, and walk
through the scenarios above.
