/**
 * Shared topbar language switcher, alert banner rendering, and password toggle helpers.
 */

import {
  VALID_LANGUAGES,
  consumeFlashNotice,
  getAccountsState,
  isStorageAvailable,
} from "../onboarding/storage.js";
import {
  getCurrentLanguage,
  getRoleDisplayName,
  setLanguage,
  t,
} from "../onboarding/language.js";
import { renderIcon } from "./icons.js";

const LANGUAGE_LABELS = Object.freeze({
  en: "English",
  kn: "ಕನ್ನಡ",
  hi: "हिन्दी",
});

/**
 * Resolve role keys in translation parameter objects into localized role names.
 * @param {object} [params]
 * @returns {object}
 */
export function resolveTranslationParams(params = {}) {
  const resolved = { ...params };
  if (resolved.roleKey) {
    resolved.role = getRoleDisplayName(resolved.roleKey);
  }
  if (resolved.actualRoleKey) {
    resolved.actualRole = getRoleDisplayName(resolved.actualRoleKey);
  }
  if (resolved.selectedRoleKey) {
    resolved.selectedRole = getRoleDisplayName(resolved.selectedRoleKey);
  }
  return resolved;
}

/**
 * Initialize a header language switcher inside `#kc-lang-switcher`.
 * @param {(lang: string) => void} [onAfterSwitch]
 */
export function mountLanguageSwitcher(onAfterSwitch) {
  const container = document.getElementById("kc-lang-switcher");
  if (!container) {
    return;
  }

  container.innerHTML = VALID_LANGUAGES.map((code) => {
    const active = code === getCurrentLanguage();
    return `<button type="button" class="kc-lang-chip" data-lang="${code}" aria-pressed="${active ? "true" : "false"}">${LANGUAGE_LABELS[code]}</button>`;
  }).join("");

  container.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-lang]");
    if (!button) {
      return;
    }
    const lang = button.getAttribute("data-lang");
    await setLanguage(lang);
    syncLanguageSwitcherState(container);
    if (typeof onAfterSwitch === "function") {
      onAfterSwitch(lang);
    }
  });
}

/**
 * Update `aria-pressed` state on language switcher buttons.
 * @param {HTMLElement} [container]
 */
export function syncLanguageSwitcherState(container = document.getElementById("kc-lang-switcher")) {
  if (!container) {
    return;
  }
  const active = getCurrentLanguage();
  container.querySelectorAll("[data-lang]").forEach((btn) => {
    const isMatch = btn.getAttribute("data-lang") === active;
    btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
  });
}

/**
 * Render an alert banner inside a container element.
 * @param {HTMLElement|null} container
 * @param {"error"|"success"|"info"|"warning"} type
 * @param {string} message
 */
export function showBanner(container, type, message) {
  if (!container) {
    return;
  }
  if (!message) {
    container.hidden = true;
    container.innerHTML = "";
    return;
  }
  const iconName = type === "success" ? "check" : type === "info" ? "info" : "alert";
  container.className = `kc-alert kc-alert-${type}`;
  container.hidden = false;
  container.innerHTML = `${renderIcon(iconName, "kc-alert-icon")}<span></span>`;
  container.querySelector("span").textContent = message;
}

/**
 * Check storage availability/corruption and any one-time flash notice, displaying them in `#kc-page-banner`.
 * @returns {{ type: string, key: string, params?: object }|null}
 */
export function renderPageStatusBanner() {
  const banner = document.getElementById("kc-page-banner");
  if (!banner) {
    return null;
  }

  if (!isStorageAvailable()) {
    showBanner(banner, "error", t("errors.storageUnavailable"));
    return { type: "error", key: "errors.storageUnavailable" };
  }

  const accountsState = getAccountsState();
  if (accountsState.corrupted) {
    showBanner(banner, "warning", t("errors.storageCorrupted"));
    return { type: "warning", key: "errors.storageCorrupted" };
  }

  const flash = consumeFlashNotice();
  if (flash && flash.key) {
    showBanner(banner, flash.type || "info", t(flash.key, resolveTranslationParams(flash.params)));
    return flash;
  }

  return null;
}

/**
 * Wire password show/hide toggle buttons (`[data-toggle-password="inputId"]`).
 * @param {ParentNode} [root=document]
 */
export function wirePasswordToggles(root = document) {
  root.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    const updateLabel = (isVisible) => {
      btn.textContent = isVisible ? t("common.hide") : t("common.show");
      btn.setAttribute("aria-pressed", isVisible ? "true" : "false");
    };

    const targetId = btn.getAttribute("data-toggle-password");
    const input = document.getElementById(targetId);
    if (!input) {
      return;
    }

    updateLabel(input.type === "text");

    if (!btn.dataset.kcBound) {
      btn.dataset.kcBound = "true";
      btn.addEventListener("click", () => {
        const nextVisible = input.type === "password";
        input.type = nextVisible ? "text" : "password";
        updateLabel(nextVisible);
      });
    }
  });
}
