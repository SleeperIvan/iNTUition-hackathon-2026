// User profile module
// Handles storing impairment type, preferences, and history in localStorage

const STORAGE_KEY = "adaptive_accessibility_profile_v1";

export function getDefaultProfile() {
  return {
    profile_id: "demo-user-1",
    impairment_type: "none",
    preferences: {
      voice_output: false,
      high_contrast: false,
    },
    history: [],
  };
}

export function loadProfile() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultProfile();
    const parsed = JSON.parse(raw);
    return {
      ...getDefaultProfile(),
      ...parsed,
      preferences: {
        ...getDefaultProfile().preferences,
        ...(parsed.preferences || {}),
      },
    };
  } catch {
    return getDefaultProfile();
  }
}

export function saveProfile(profile) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
}

export function updateProfileFromForm(profile) {
  const impairmentSelect = document.getElementById("impairment-type");
  const voiceCheckbox = document.getElementById("pref-voice-output");
  const contrastCheckbox = document.getElementById("pref-high-contrast");

  if (!impairmentSelect || !voiceCheckbox || !contrastCheckbox) return profile;

  const updated = {
    ...profile,
    impairment_type: impairmentSelect.value,
    preferences: {
      ...profile.preferences,
      voice_output: voiceCheckbox.checked,
      high_contrast: contrastCheckbox.checked,
    },
  };

  saveProfile(updated);
  return updated;
}

export function syncFormWithProfile(profile) {
  const impairmentSelect = document.getElementById("impairment-type");
  const voiceCheckbox = document.getElementById("pref-voice-output");
  const contrastCheckbox = document.getElementById("pref-high-contrast");

  if (!impairmentSelect || !voiceCheckbox || !contrastCheckbox) return;

  impairmentSelect.value = profile.impairment_type || "none";
  voiceCheckbox.checked = !!profile.preferences.voice_output;
  contrastCheckbox.checked = !!profile.preferences.high_contrast;
}

