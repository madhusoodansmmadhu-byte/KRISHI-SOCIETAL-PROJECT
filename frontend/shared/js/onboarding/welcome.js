/**
 * Welcome & Language Selection page controller (`frontend/index.html`).
 */

import {
  initLanguage,
  setLanguage,
  getCurrentLanguage,
  onLanguageChange,
  t,
} from "./language.js";
import { navigateTo } from "./navigation.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
  syncLanguageSwitcherState,
} from "../components/language-switcher.js";

function syncWelcomeLanguageCards() {
  const activeLang = getCurrentLanguage();
  document.querySelectorAll(".kc-lang-card[data-lang]").forEach((card) => {
    const isSelected = card.getAttribute("data-lang") === activeLang;
    card.setAttribute("aria-pressed", isSelected ? "true" : "false");
  });

  const indicator = document.getElementById("kc-selected-lang-value");
  if (indicator) {
    indicator.textContent = t(`languages.${activeLang}`);
  }
}

async function initWelcomePage() {
  await initLanguage();
  mountLanguageSwitcher();
  renderPageStatusBanner();
  syncWelcomeLanguageCards();

  onLanguageChange(() => {
    syncLanguageSwitcherState();
    syncWelcomeLanguageCards();
  });

  document.querySelectorAll(".kc-lang-card[data-lang]").forEach((card) => {
    card.addEventListener("click", async () => {
      const lang = card.getAttribute("data-lang");
      await setLanguage(lang);
      syncLanguageSwitcherState();
      syncWelcomeLanguageCards();
    });
  });

  const continueBtn = document.getElementById("kc-welcome-continue");
  if (continueBtn) {
    continueBtn.addEventListener("click", () => {
      navigateTo("pages/role-selection.html");
    });
  }
}

initWelcomePage();
