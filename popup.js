(() => {
  "use strict";

  const DEFAULT_SETTINGS = {
    mode: "text",
    replacementText: "Ad blocked · Replaced with custom content",
    replacementImageUrl: "myReplacement.png",
    replacementLinkUrl: "https://github.com/JacobRuiz3415"
  };

  const form = document.getElementById("settingsForm");
  const modeInputs = document.querySelectorAll('input[name="mode"]');
  const textInputLabel = document.getElementById("textInputLabel");
  const replacementTextInput = document.getElementById("replacementText");
  const imageUrlGroup = document.getElementById("imageUrlGroup");
  const replacementImageUrlInput = document.getElementById("replacementImageUrl");
  const replacementLinkUrlInput = document.getElementById("replacementLinkUrl");
  const statusBanner = document.getElementById("statusBanner");
  const resetBtn = document.getElementById("resetBtn");

  let statusTimer = null;

  function showStatus(message, type) {
    if (statusTimer) {
      window.clearTimeout(statusTimer);
    }

    statusBanner.textContent = message;
    statusBanner.className = `status ${type}`;

    if (type === "success") {
      statusTimer = window.setTimeout(() => {
        statusBanner.className = "status hidden";
      }, 3000);
    }
  }

  function clearStatus() {
    if (statusTimer) {
      window.clearTimeout(statusTimer);
      statusTimer = null;
    }
    statusBanner.className = "status hidden";
    statusBanner.textContent = "";
  }

  function getSelectedMode() {
    const checked = document.querySelector('input[name="mode"]:checked');
    return checked && checked.value === "image" ? "image" : "text";
  }

  function updateModeVisibility(mode) {
    if (mode === "image") {
      imageUrlGroup.classList.remove("hidden");
      textInputLabel.textContent = "Alt / Fallback Text";
    } else {
      imageUrlGroup.classList.add("hidden");
      textInputLabel.textContent = "Replacement Message";
    }
  }

  function validateHttpUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { valid: true, value: "" };
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return { valid: true, value: parsed.href };
      }
    } catch {
      return {
        valid: false,
        error: "Click-through URL must be a valid http:// or https:// URL."
      };
    }

    return {
      valid: false,
      error: "Unsafe URL scheme rejected. Use only http:// or https://."
    };
  }

  function validateImageUrl(rawUrl, mode) {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      if (mode === "image") {
        return {
          valid: false,
          error: "Please enter an https:// image URL or bundled asset path (e.g., assets/banner.png)."
        };
      }
      return { valid: true, value: "" };
    }

    if (trimmed.startsWith("https://")) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:") {
          return { valid: true, value: parsed.href };
        }
      } catch {
        return { valid: false, error: "Invalid https:// image URL." };
      }
    }

    const extensionOrigin = chrome.runtime.getURL("").replace(/\/$/, "");
    if (trimmed.startsWith("chrome-extension://")) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.origin === extensionOrigin) {
          return { valid: true, value: parsed.href };
        }
      } catch {
        return { valid: false, error: "Invalid extension asset URL." };
      }
      return { valid: false, error: "Extension URL must belong to this extension." };
    }

    if (
      !trimmed.includes(":") &&
      !trimmed.startsWith("//") &&
      !trimmed.includes("..")
    ) {
      const normalized = trimmed.replace(/^\/+/, "");
      if (normalized.length > 0) {
        return { valid: true, value: normalized };
      }
    }

    return {
      valid: false,
      error: "Image URL must use https:// or a relative extension path like assets/banner.png."
    };
  }

  function populateForm(settings) {
    const mode = settings.mode === "image" ? "image" : "text";
    for (const input of modeInputs) {
      input.checked = input.value === mode;
    }

    replacementTextInput.value = settings.replacementText || "";
    replacementImageUrlInput.value = settings.replacementImageUrl || "";
    replacementLinkUrlInput.value = settings.replacementLinkUrl || "";
    updateModeVisibility(mode);
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
      populateForm({ ...DEFAULT_SETTINGS, ...stored });
    } catch {
      populateForm(DEFAULT_SETTINGS);
      showStatus("Failed to load saved settings.", "error");
    }
  }

  for (const input of modeInputs) {
    input.addEventListener("change", () => {
      clearStatus();
      updateModeVisibility(getSelectedMode());
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearStatus();

    const mode = getSelectedMode();
    const rawText = replacementTextInput.value.trim();
    const replacementText = rawText || DEFAULT_SETTINGS.replacementText;

    const imageCheck = validateImageUrl(replacementImageUrlInput.value, mode);
    if (!imageCheck.valid) {
      showStatus(imageCheck.error, "error");
      replacementImageUrlInput.focus();
      return;
    }

    const linkCheck = validateHttpUrl(replacementLinkUrlInput.value);
    if (!linkCheck.valid) {
      showStatus(linkCheck.error, "error");
      replacementLinkUrlInput.focus();
      return;
    }

    const nextSettings = {
      mode,
      replacementText,
      replacementImageUrl: imageCheck.value,
      replacementLinkUrl: linkCheck.value
    };

    try {
      await chrome.storage.sync.set(nextSettings);
      populateForm(nextSettings);
      showStatus("Settings saved and applied to open tabs.", "success");
    } catch {
      showStatus("Failed to save settings to Chrome storage.", "error");
    }
  });

  resetBtn.addEventListener("click", async () => {
    clearStatus();
    try {
      await chrome.storage.sync.set(DEFAULT_SETTINGS);
      populateForm(DEFAULT_SETTINGS);
      showStatus("Defaults restored.", "success");
    } catch {
      showStatus("Failed to reset settings.", "error");
    }
  });

  document.addEventListener("DOMContentLoaded", loadSettings);
})();
