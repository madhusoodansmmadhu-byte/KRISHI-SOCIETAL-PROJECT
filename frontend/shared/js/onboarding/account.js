/**
 * Account page controller (`frontend/pages/account.html`).
 * Handles demo Login and Create Account initiation for the selected role.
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
  checkAccountCreationEligibility,
  clearRegistrationDraft,
  getAccountCounts,
  getRegistrationDraft,
  normalizeMobile,
} from "./storage.js";
import { validateLoginForm } from "./validation.js";
import { loginDemoUser } from "./authentication.js";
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

  const countsEl = document.getElementById("kc-account-counts");
  if (countsEl) {
    const counts = getAccountCounts(role);
    countsEl.textContent = t("account.accountCountInfo", {
      roleCount: counts.roleCount,
      roleMax: counts.roleMax,
      totalCount: counts.totalCount,
      totalMax: counts.totalMax,
    });
  }
}

function clearLoginFieldErrors() {
  ["mobile", "password"].forEach((field) => {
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
  const mobileInput = document.getElementById("login-mobile");
  const passwordInput = document.getElementById("login-password");

  if (loginForm) {
    loginForm.addEventListener("submit", (event) => {
      event.preventDefault();
      clearLoginFieldErrors();
      showBanner(loginErrorBanner, "error", "");

      const mobile = normalizeMobile(mobileInput?.value);
      const password = passwordInput?.value ?? "";

      const validation = validateLoginForm({ mobile, password });
      if (!validation.valid) {
        showLoginFieldErrors(validation.errors);
        showBanner(loginErrorBanner, "error", t("validation.fixErrors"));
        lastErrorState = { target: loginErrorBanner, type: "error", key: "validation.fixErrors" };
        return;
      }

      const result = loginDemoUser({ mobile, password, selectedRole: role });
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
    createBtn.addEventListener("click", () => {
      showBanner(createErrorBanner, "error", "");
      const eligibility = checkAccountCreationEligibility(role);
      if (!eligibility.allowed) {
        const params = {
          ...(eligibility.errorParams ?? {}),
          roleKey: role,
        };
        showBanner(createErrorBanner, "error", t(eligibility.errorKey, resolveTranslationParams(params)));
        lastErrorState = {
          target: createErrorBanner,
          type: "error",
          key: eligibility.errorKey,
          params,
        };
        return;
      }

      const existingDraft = getRegistrationDraft();
      if (existingDraft && existingDraft.role !== role) {
        clearRegistrationDraft();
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
