/**
 * Account page controller (`frontend/pages/account.html`).
 * Handles secure Supabase login and account creation initiation for the selected role.
 */

import {
  initLanguage,
  onLanguageChange,
  getRoleDisplayName,
  t,
} from "./language.js";
import {
  navigateTo,
  navigateToDashboard,
  requireSelectedRole,
} from "./navigation.js";
import {
  clearRegistrationDraft,
  getRegistrationDraft,
} from "./onboarding-state.js";
import { validateLoginForm } from "./validation.js";
import { loginSupabaseSession } from "./authentication.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
  resolveTranslationParams,
  showBanner,
  wirePasswordToggles,
} from "../components/language-switcher.js";

function renderRoleContext(role) {
  const roleBadge = document.getElementById("kc-selected-role-name");
  if (roleBadge) {
    roleBadge.textContent = getRoleDisplayName(role);
  }

}

function clearLoginFieldErrors() {
  ["email", "password"].forEach((field) => {
    const input = document.getElementById(`login-${field}`);
    const errorEl = document.getElementById(`login-${field}-error`);
    if (input) {
      input.classList.remove("is-invalid");
      input.removeAttribute("aria-invalid");
    }
    if (errorEl) {
      errorEl.textContent = "";
    }
  });
}

function showLoginFieldErrors(errors) {
  Object.entries(errors).forEach(([field, messageKey]) => {
    const input = document.getElementById(`login-${field}`);
    const errorEl = document.getElementById(`login-${field}-error`);
    if (input) {
      input.classList.add("is-invalid");
      input.setAttribute("aria-invalid", "true");
    }
    if (errorEl) {
      errorEl.textContent = t(messageKey);
    }
  });
}

async function initAccountPage() {
  await initLanguage();
  const role = requireSelectedRole();
  if (!role) {
    return;
  }

  mountLanguageSwitcher();
  let lastErrorState = null;
  const pageBanner = document.getElementById("kc-page-banner");
  const flash = renderPageStatusBanner();
  if (flash && flash.key) {
    lastErrorState = { target: pageBanner, type: flash.type || "info", key: flash.key, params: flash.params };
  }

  renderRoleContext(role);
  wirePasswordToggles();

  const loginErrorBanner = document.getElementById("kc-login-error");
  const createErrorBanner = document.getElementById("kc-create-error");

  onLanguageChange(() => {
    renderRoleContext(role);
    wirePasswordToggles();
    if (lastErrorState) {
      showBanner(
        lastErrorState.target,
        lastErrorState.type,
        t(lastErrorState.key, resolveTranslationParams(lastErrorState.params)),
      );
    }
  });

  const loginForm = document.getElementById("kc-login-form");
  const emailInput = document.getElementById("login-email");
  const passwordInput = document.getElementById("login-password");

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearLoginFieldErrors();
      showBanner(loginErrorBanner, "error", "");

      const email = emailInput?.value ?? "";
      const password = passwordInput?.value ?? "";

      const validation = validateLoginForm({ email, password });
      if (!validation.valid) {
        showLoginFieldErrors(validation.errors);
        showBanner(loginErrorBanner, "error", t("validation.fixErrors"));
        lastErrorState = { target: loginErrorBanner, type: "error", key: "validation.fixErrors" };
        return;
      }

      const result = await loginSupabaseSession({ email, password, selectedRole: role });
      if (!result.ok) {
        const msg = t(result.errorKey, resolveTranslationParams(result.errorParams));
        showBanner(loginErrorBanner, "error", msg);
        lastErrorState = {
          target: loginErrorBanner,
          type: "error",
          key: result.errorKey,
          params: result.errorParams,
        };
        return;
      }

      navigateToDashboard(result.account.role);
    });
  }

  const createBtn = document.getElementById("kc-create-account-btn");
  if (createBtn) {
    createBtn.addEventListener("click", async () => {
      showBanner(createErrorBanner, "error", "");
      const existingDraft = await getRegistrationDraft();
      if (existingDraft && existingDraft.role !== role) {
        await clearRegistrationDraft();
      }
      navigateTo("pages/registration.html");
    });
  }

  const changeRoleBtn = document.getElementById("kc-change-role-btn");
  if (changeRoleBtn) {
    changeRoleBtn.addEventListener("click", () => {
      navigateTo("pages/role-selection.html");
    });
  }

  const backBtn = document.getElementById("kc-account-back");
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      navigateTo("pages/role-selection.html");
    });
  }
}

initAccountPage();
