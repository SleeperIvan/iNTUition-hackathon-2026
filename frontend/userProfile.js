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
    if (!raw) {
      console.debug("userProfile.loadProfile: no data, using default");
      return getDefaultProfile();
    }
    const parsed = JSON.parse(raw);
    console.debug("userProfile.loadProfile: loaded", parsed);
    return {
      ...getDefaultProfile(),
      ...parsed,
      preferences: {
        ...getDefaultProfile().preferences,
        ...(parsed.preferences || {}),
      },
    };
  } catch (err) {
    console.error("userProfile.loadProfile failed", err);
    return getDefaultProfile();
  }
}

export function saveProfile(profile) {
  console.debug("userProfile.saveProfile", profile.profile_id);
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

  console.debug("updateProfileFromForm result", updated.profile_id, updated.impairment_type);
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

