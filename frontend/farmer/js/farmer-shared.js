/**
 * Shared Farmer Portal bootstrap, responsive navigation bar, object-URL lifecycle,
 * and Gemini API error mapping. Enforces `requireRoleSession("farmer")`.
 */

import { initLanguage, onLanguageChange, t } from "../../shared/js/onboarding/language.js";
import { logoutSupabaseSession, requireRoleSession } from "../../shared/js/onboarding/authentication.js";
import { resolveFrontendUrl } from "../../shared/js/onboarding/navigation.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
} from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { initVoiceAssistant } from "../../shared/js/components/voice-assistant.js";

const activeObjectUrls = new Set();

export function trackFarmerObjectUrl(url) {
  if (url) activeObjectUrls.add(url);
  return url;
}

export function releaseAllFarmerObjectUrls() {
  for (const url of activeObjectUrls) {
    URL.revokeObjectURL(url);
  }
  activeObjectUrls.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", releaseAllFarmerObjectUrls);
}

const FARMER_NAV_ITEMS = Object.freeze([
  { id: "dashboard", href: "farmer/index.html", icon: "chart", key: "farmerPortal.nav.dashboard" },
  { id: "farms", href: "farmer/pages/my-farms.html", icon: "farm", key: "farmerPortal.nav.myFarms" },
  { id: "sell", href: "farmer/pages/sell-produce.html", icon: "package", key: "farmerPortal.nav.sellProduce" },
  { id: "combined", href: "farmer/pages/combined-selling.html", icon: "layers", key: "farmerPortal.nav.combinedSelling" },
  { id: "produce", href: "farmer/pages/my-produce.html", icon: "tag", key: "farmerPortal.nav.myProduce" },
  { id: "harvest", href: "farmer/pages/harvest-management.html", icon: "clipboard", key: "farmerPortal.nav.harvest" },
  { id: "offers", href: "farmer/pages/buyer-offers.html", icon: "users", key: "farmerPortal.nav.offers" },
  { id: "orders", href: "farmer/pages/my-orders.html", icon: "check", key: "farmerPortal.nav.orders" },
  { id: "earnings", href: "farmer/pages/earnings.html", icon: "currency", key: "farmerPortal.nav.earnings" },
  { id: "profile", href: "farmer/pages/profile.html", icon: "settings", key: "farmerPortal.nav.profile" },
]);

export function renderFarmerNavigation(activeNavId) {
  const navRoot = document.getElementById("kc-farmer-nav");
  if (!navRoot) return;

  const activeItem = FARMER_NAV_ITEMS.find((i) => i.id === activeNavId) ?? FARMER_NAV_ITEMS[0];

  navRoot.className = "kc-f-nav-bar";
  navRoot.innerHTML = `
    <div class="kc-f-nav-inner">
      <button
        type="button"
        id="kc-f-nav-toggle"
        class="kc-f-nav-mobile-toggle"
        aria-expanded="false"
        aria-controls="kc-f-nav-links"
      >
        <span>${t("farmerPortal.nav.menuPrefix")}: ${t(activeItem.key)}</span>
        ${renderIcon("menu", "kc-btn-icon")}
      </button>
      <nav id="kc-f-nav-links" class="kc-f-nav-links" aria-label="${t("farmerPortal.nav.ariaLabel")}">
        ${FARMER_NAV_ITEMS.map((item) => {
          const isCurrent = item.id === activeNavId;
          const url = resolveFrontendUrl(item.href);
          return `<a href="${url}" class="kc-f-nav-link ${isCurrent ? "is-active" : ""}" ${isCurrent ? 'aria-current="page"' : ""}>${renderIcon(item.icon)}<span>${t(item.key)}</span></a>`;
        }).join("")}
      </nav>
    </div>
  `;

  const toggleBtn = document.getElementById("kc-f-nav-toggle");
  const linksEl = document.getElementById("kc-f-nav-links");
  toggleBtn?.addEventListener("click", () => {
    const nextOpen = !linksEl.classList.contains("is-open");
    linksEl.classList.toggle("is-open", nextOpen);
    toggleBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
  });
}

/**
 * Initialize a protected Farmer Portal page.
 * @param {{ activeNav: string, mainId?: string, onLanguageUpdated?: () => void|Promise<void> }} options
 */
export async function initFarmerPage(options = {}) {
  const active = await requireRoleSession("farmer");
  if (!active) return null;

  await initLanguage();
  mountLanguageSwitcher();
  renderFarmerNavigation(options.activeNav || "dashboard");
  renderPageStatusBanner();

  const mainEl = document.getElementById(options.mainId || "kc-f-main");
  if (mainEl) mainEl.hidden = false;

  const logoutBtn = document.getElementById("kc-logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      logoutSupabaseSession();
    });
  }

  initVoiceAssistant({ portalRole: "farmer", account: active.account });

  onLanguageChange(async () => {
    renderFarmerNavigation(options.activeNav || "dashboard");
    if (typeof options.onLanguageUpdated === "function") {
      await options.onLanguageUpdated();
    }
  });

  return active;
}

export function formatFarmerDate(isoString, lang = "en") {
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

export function mapFarmerApiErrorKey(errorCode) {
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
