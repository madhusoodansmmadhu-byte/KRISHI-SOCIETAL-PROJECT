/**
 * Review & Registration Success controller (`frontend/pages/review.html`).
 * Displays entered registration details, validates again on final confirmation,
 * registers the user through Supabase, and shows success UI.
 */

import { initLanguage, onLanguageChange, getRoleDisplayName, t } from "./language.js";
import { navigateTo, navigateToDashboard, isValidRole } from "./navigation.js";
import {
  clearRegistrationDraft,
  getRegistrationDraft,
  setFlashNotice,
} from "./onboarding-state.js";
import { validateFullRegistration } from "./validation.js";
import { registerSupabaseUser } from "../services/supabase-auth.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
  resolveTranslationParams,
  showBanner,
} from "../components/language-switcher.js";

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) {
    el.textContent = value;
  }
}

function renderReviewSummary(draft) {
  const { role, personal, address, roleDetails } = draft;

  setText("rev-role", getRoleDisplayName(role));
  setText("rev-fullName", personal.fullName || t("review.notProvided"));
  setText("rev-mobile", personal.mobile || t("review.notProvided"));
  setText("rev-email", personal.email?.trim() ? personal.email.trim() : t("review.notProvided"));
  setText("rev-password", t("review.passwordStatus"));

  setText("rev-doorNumber", address.doorNumber || t("review.notProvided"));
  setText("rev-street", address.street || t("review.notProvided"));
  setText("rev-villageCity", address.villageCity || t("review.notProvided"));
  setText("rev-taluk", address.taluk || t("review.notProvided"));
  setText("rev-district", address.district || t("review.notProvided"));
  setText("rev-state", address.state || t("review.notProvided"));
  setText("rev-pinCode", address.pinCode || t("review.notProvided"));
  setText("rev-landmark", address.landmark?.trim() ? address.landmark.trim() : t("review.notProvided"));

  const farmerRows = document.getElementById("rev-role-farmer");
  const buyerRows = document.getElementById("rev-role-buyer");

  if (role === "buyer") {
    if (farmerRows) farmerRows.hidden = true;
    if (buyerRows) buyerRows.hidden = false;

    const buyerTypeKey = roleDetails?.buyerType === "business" ? "business" : "individual";
    setText("rev-buyerType", t(`registration.step3.buyerTypes.${buyerTypeKey}`));

    const businessWrap = document.getElementById("rev-buyer-business-wrap");
    if (buyerTypeKey === "business") {
      if (businessWrap) businessWrap.hidden = false;
      setText("rev-businessName", roleDetails?.businessName || t("review.notProvided"));
      setText(
        "rev-businessCategory",
        roleDetails?.businessCategory
          ? t(`registration.step3.categories.${roleDetails.businessCategory}`)
          : t("review.notProvided"),
      );
    } else if (businessWrap) {
      businessWrap.hidden = true;
    }
  } else {
    if (farmerRows) farmerRows.hidden = false;
    if (buyerRows) buyerRows.hidden = true;

    const unitKey = roleDetails?.landUnit === "hectare" ? "hectare" : "acre";
    setText("rev-landArea", `${roleDetails?.landArea ?? ""} ${t(`registration.step3.units.${unitKey}`)}`.trim());
  }
}

async function initReviewPage() {
  await initLanguage();
  mountLanguageSwitcher();
  renderPageStatusBanner();

  const draft = await getRegistrationDraft();
  if (!draft || !isValidRole(draft.role)) {
    setFlashNotice({ type: "error", key: "errors.incompleteRegistration" });
    navigateTo("pages/role-selection.html");
    return;
  }

  let createdAccount = null;
  let requiresEmailConfirmation = false;
  let lastError = null;

  const reviewPanel = document.getElementById("kc-review-panel");
  const successPanel = document.getElementById("kc-success-panel");
  const errorBanner = document.getElementById("kc-review-error");

  function renderActiveView() {
    if (createdAccount) {
      setText("succ-name", createdAccount.fullName);
      setText("succ-role", getRoleDisplayName(createdAccount.role));
      setText("succ-mobile", createdAccount.mobile);
      document.title = t("success.pageTitle");
    } else {
      renderReviewSummary(draft);
      if (lastError) {
        showBanner(
          errorBanner,
          "error",
          t(lastError.key, resolveTranslationParams(lastError.params)),
        );
      }
    }
  }

  renderActiveView();

  onLanguageChange(() => {
    renderActiveView();
  });

  document.querySelectorAll("[data-edit-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const step = btn.getAttribute("data-edit-step");
      navigateTo(`pages/registration.html?step=${step}`);
    });
  });

  const backBtn = document.getElementById("kc-review-back");
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      navigateTo("pages/registration.html?step=3");
    });
  }

  const confirmBtn = document.getElementById("kc-confirm-create");
  if (confirmBtn) {
    confirmBtn.addEventListener("click", async () => {
      showBanner(errorBanner, "error", "");
      lastError = null;

      const validation = validateFullRegistration(draft);
      if (!validation.valid) {
        lastError = { key: "errors.incompleteRegistration" };
        showBanner(errorBanner, "error", t("errors.incompleteRegistration"));
        return;
      }

      let registration;
      try {
        registration = await registerSupabaseUser({
          role: draft.role,
          fullName: draft.personal.fullName,
          mobile: draft.personal.mobile,
          email: draft.personal.email,
          password: draft.personal.password,
          address: draft.address,
          roleDetails: draft.roleDetails,
        });
      } catch (error) {
        lastError = {
          key:
            error?.status === 409
              ? "errors.accountAlreadyExists"
              : "errors.backendUnavailable",
        };
        showBanner(errorBanner, "error", t(lastError.key));
        return;
      }

      requiresEmailConfirmation = Boolean(registration.requiresEmailConfirmation);
      createdAccount = registration.profile
        ? {
            id: registration.profile.id,
            role: registration.profile.role,
            fullName: registration.profile.full_name,
            mobile: registration.profile.mobile,
          }
        : {
            role: draft.role,
            fullName: draft.personal.fullName,
            mobile: draft.personal.mobile,
          };
      await clearRegistrationDraft();

      if (reviewPanel) reviewPanel.hidden = true;
      if (successPanel) successPanel.hidden = false;
      renderActiveView();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  const goDashboardBtn = document.getElementById("kc-go-dashboard");
  if (goDashboardBtn) {
    goDashboardBtn.addEventListener("click", () => {
      if (createdAccount && !requiresEmailConfirmation) {
        navigateToDashboard(createdAccount.role);
      } else if (createdAccount) {
        navigateTo("pages/account.html");
      }
    });
  }
}

initReviewPage();
