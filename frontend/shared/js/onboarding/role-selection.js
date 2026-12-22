/**
 * Role Selection page controller (`frontend/pages/role-selection.html`).
 * Allows selecting strictly one of: small-farmer, farmer, buyer.
 */

import { initLanguage, onLanguageChange, t } from "./language.js";
import {
  getCurrentRole,
  isValidRole,
  navigateTo,
  selectRole,
} from "./navigation.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
  resolveTranslationParams,
  showBanner,
} from "../components/language-switcher.js";

function syncRoleSelectionUI(selectedRole) {
  const cards = document.querySelectorAll(".kc-role-card[data-role]");
  cards.forEach((card) => {
    const role = card.getAttribute("data-role");
    const isSelected = role === selectedRole;
    card.setAttribute("aria-checked", isSelected ? "true" : "false");
    card.classList.toggle("is-selected", isSelected);
  });

  const continueBtn = document.getElementById("kc-role-continue");
  if (continueBtn) {
    continueBtn.disabled = !isValidRole(selectedRole);
  }
}

async function initRoleSelectionPage() {
  await initLanguage();
  mountLanguageSwitcher();
  let currentFlash = renderPageStatusBanner();

  onLanguageChange(() => {
    if (currentFlash && currentFlash.key) {
      const banner = document.getElementById("kc-page-banner");
      showBanner(
        banner,
        currentFlash.type || "info",
        t(currentFlash.key, resolveTranslationParams(currentFlash.params)),
      );
    }
  });

  let selectedRole = getCurrentRole();
  syncRoleSelectionUI(selectedRole);

  const errorBanner = document.getElementById("kc-role-error");

  document.querySelectorAll(".kc-role-card[data-role]").forEach((card) => {
    card.addEventListener("click", async () => {
      const candidate = card.getAttribute("data-role");
      if (!isValidRole(candidate)) {
        showBanner(errorBanner, "error", t("validation.invalidRole"));
        return;
      }
      currentFlash = null;
      showBanner(errorBanner, "error", "");
      selectedRole = candidate;
      await selectRole(candidate);
      syncRoleSelectionUI(selectedRole);
    });
  });

  const continueBtn = document.getElementById("kc-role-continue");
  if (continueBtn) {
    continueBtn.addEventListener("click", async () => {
      if (!isValidRole(selectedRole)) {
        showBanner(errorBanner, "error", t("validation.roleRequired"));
        return;
      }
      await selectRole(selectedRole);
      navigateTo("pages/account.html");
    });
  }

  const backBtn = document.getElementById("kc-role-back");
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      navigateTo("index.html");
    });
  }
}

initRoleSelectionPage();
