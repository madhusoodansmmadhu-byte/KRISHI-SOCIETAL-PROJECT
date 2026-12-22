/**
 * Shared bootstrap and object-URL lifecycle helpers for Small Farmer Sell Produce pages.
 */

import { initLanguage, onLanguageChange, t } from "../../shared/js/onboarding/language.js";
import { requireRoleSession, logoutSupabaseSession } from "../../shared/js/onboarding/authentication.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
} from "../../shared/js/components/language-switcher.js";
import { initVoiceAssistant } from "../../shared/js/components/voice-assistant.js";

const activeObjectUrls = new Set();

export function trackObjectUrl(url) {
  if (url) {
    activeObjectUrls.add(url);
  }
  return url;
}

export function releaseObjectUrl(url) {
  if (url && activeObjectUrls.has(url)) {
    URL.revokeObjectURL(url);
    activeObjectUrls.delete(url);
  }
}

export function releaseAllObjectUrls() {
  for (const url of activeObjectUrls) {
    URL.revokeObjectURL(url);
  }
  activeObjectUrls.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", releaseAllObjectUrls);
}

/**
 * Initialize a protected Small Farmer workflow page.
 * @param {{ onLanguageUpdated?: () => void }} [options]
 * @returns {Promise<{ session: object, account: object }|null>}
 */
export async function initSmallFarmerPage(options = {}) {
  const active = await requireRoleSession("small-farmer");
  if (!active) {
    return null;
  }

  await initLanguage();
  mountLanguageSwitcher();
  renderPageStatusBanner();

  const mainEl = document.getElementById("kc-sp-main");
  if (mainEl) {
    mainEl.hidden = false;
  }

  const logoutBtn = document.getElementById("kc-logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      logoutSupabaseSession();
    });
  }

  if (typeof options.onLanguageUpdated === "function") {
    onLanguageChange(() => {
      options.onLanguageUpdated();
    });
  }

  initVoiceAssistant({ portalRole: "small-farmer", account: active.account });

  return active;
}

export function formatProduceDate(isoString, lang = "en") {
  if (!isoString) return "";
  try {
    const locale = lang === "kn" ? "kn-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    return new Date(isoString).toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return String(isoString).slice(0, 10);
  }
}

export function mapApiErrorToTranslationKey(errorCode) {
  const map = {
    MISSING_API_KEY: "sellProduce.aiErrors.missingApiKey",
    INVALID_API_KEY: "sellProduce.aiErrors.invalidApiKey",
    INVALID_MODEL: "sellProduce.aiErrors.invalidModel",
    AI_QUOTA_EXHAUSTED: "sellProduce.aiErrors.quotaExhausted",
    AI_TIMEOUT: "sellProduce.aiErrors.timeout",
    UNSUPPORTED_IMAGE: "sellProduce.aiErrors.unsupportedImage",
    UNSUPPORTED_IMAGE_FORMAT: "sellProduce.errors.unsupportedFormat",
    INVALID_IMAGE_CONTENT: "sellProduce.errors.unsupportedFormat",
    IMAGE_TOO_LARGE: "sellProduce.errors.fileTooLarge",
    IMAGE_REQUIRED: "sellProduce.errors.noImageSelected",
    INVALID_AI_RESPONSE: "sellProduce.aiErrors.invalidResponse",
    BACKEND_UNREACHABLE: "sellProduce.aiErrors.backendUnreachable",
    AI_PROVIDER_ERROR: "sellProduce.aiErrors.providerError",
  };
  return map[errorCode] ?? "sellProduce.aiErrors.providerError";
}

export { t };
