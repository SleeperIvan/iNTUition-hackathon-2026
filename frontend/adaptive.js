// Adaptive interface module
// Applies CSS classes based on the current user profile.

import { loadProfile } from "./userProfile.js";

export function applyAdaptiveStyles(profile) {
  console.debug("applyAdaptiveStyles", profile);
  const body = document.body;
  body.classList.remove("mode-visual", "mode-cognitive", "mode-motor", "high-contrast");

  switch (profile.impairment_type) {
    case "visual":
      body.classList.add("mode-visual");
      break;
    case "cognitive":
      body.classList.add("mode-cognitive");
      break;
    case "motor":
      body.classList.add("mode-motor");
      break;
    default:
      break;
  }

  if (profile.preferences.high_contrast) {
    body.classList.add("high-contrast");
  }
}

// Convenience helper for startup
export function initAdaptiveFromStorage() {
  const profile = loadProfile();
  applyAdaptiveStyles(profile);
  return profile;
}

