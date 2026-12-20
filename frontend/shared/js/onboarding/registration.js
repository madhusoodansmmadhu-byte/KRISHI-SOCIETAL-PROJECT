/**
 * Multi-step Registration controller (`frontend/pages/registration.html`).
 * Manages 3 steps inside a single HTML page while persisting form state in localStorage.
 */

import { initLanguage, onLanguageChange, getRoleDisplayName, t } from "./language.js";
import { navigateTo, requireSelectedRole } from "./navigation.js";
import {
  checkAccountCreationEligibility,
  getRegistrationDraft,
  normalizeMobile,
  saveRegistrationDraft,
} from "./storage.js";
import { validateStep1, validateStep2, validateStep3 } from "./validation.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
  resolveTranslationParams,
  showBanner,
  wirePasswordToggles,
} from "../components/language-switcher.js";

const TOTAL_STEPS = 3;

function createEmptyDraft(role) {
  return {
    role,
    personal: {
      fullName: "",
      mobile: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
    address: {
      doorNumber: "",
      street: "",
      villageCity: "",
      taluk: "",
      district: "",
      state: "",
      pinCode: "",
      landmark: "",
    },
    roleDetails:
      role === "buyer"
        ? {
            buyerType: "",
            businessName: "",
            businessCategory: "",
          }
        : {
            landArea: "",
            landUnit: "acre",
          },
  };
}

function getInitialStepFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const parsed = Number(params.get("step"));
  return parsed >= 1 && parsed <= TOTAL_STEPS ? parsed : 1;
}

function clearStepErrors(stepContainer) {
  if (!stepContainer) {
    return;
  }
  stepContainer.querySelectorAll(".is-invalid").forEach((el) => {
    el.classList.remove("is-invalid");
    el.removeAttribute("aria-invalid");
  });
  stepContainer.querySelectorAll(".kc-field-error").forEach((el) => {
    el.textContent = "";
  });
}

function showStepErrors(errors) {
  Object.entries(errors).forEach(([field, key]) => {
    const input = document.getElementById(`reg-${field}`);
    const errorEl = document.getElementById(`reg-${field}-error`);
    if (input) {
      input.classList.add("is-invalid");
      input.setAttribute("aria-invalid", "true");
    }
    if (errorEl) {
      errorEl.textContent = t(key);
    }
  });
}

async function initRegistrationPage() {
  await initLanguage();
  const role = requireSelectedRole();
  if (!role) {
    return;
  }

  mountLanguageSwitcher();
  renderPageStatusBanner();
  wirePasswordToggles();

  let draft = getRegistrationDraft();
  if (!draft || draft.role !== role) {
    draft = createEmptyDraft(role);
    saveRegistrationDraft(draft);
  }

  let currentStep = getInitialStepFromUrl();
  let activeErrors = {};

  const stepSections = {
    1: document.getElementById("kc-step-1"),
    2: document.getElementById("kc-step-2"),
    3: document.getElementById("kc-step-3"),
  };

  const formBanner = document.getElementById("kc-reg-error");
  const backBtn = document.getElementById("kc-reg-back");
  const nextBtn = document.getElementById("kc-reg-next");

  function populateFormFromDraft() {
    document.getElementById("reg-fullName").value = draft.personal.fullName ?? "";
    document.getElementById("reg-mobile").value = draft.personal.mobile ?? "";
    document.getElementById("reg-email").value = draft.personal.email ?? "";
    document.getElementById("reg-password").value = draft.personal.password ?? "";
    document.getElementById("reg-confirmPassword").value = draft.personal.confirmPassword ?? "";

    document.getElementById("reg-doorNumber").value = draft.address.doorNumber ?? "";
    document.getElementById("reg-street").value = draft.address.street ?? "";
    document.getElementById("reg-villageCity").value = draft.address.villageCity ?? "";
    document.getElementById("reg-taluk").value = draft.address.taluk ?? "";
    document.getElementById("reg-district").value = draft.address.district ?? "";
    document.getElementById("reg-state").value = draft.address.state ?? "";
    document.getElementById("reg-pinCode").value = draft.address.pinCode ?? "";
    document.getElementById("reg-landmark").value = draft.address.landmark ?? "";

    if (role === "buyer") {
      const buyerType = draft.roleDetails?.buyerType ?? "";
      document.querySelectorAll('input[name="buyerType"]').forEach((radio) => {
        radio.checked = radio.value === buyerType;
      });
      document.getElementById("reg-businessName").value = draft.roleDetails?.businessName ?? "";
      document.getElementById("reg-businessCategory").value = draft.roleDetails?.businessCategory ?? "";
      syncBuyerConditionalFields();
    } else {
      document.getElementById("reg-landArea").value = draft.roleDetails?.landArea ?? "";
      const landUnit = draft.roleDetails?.landUnit || "acre";
      document.querySelectorAll('input[name="landUnit"]').forEach((radio) => {
        radio.checked = radio.value === landUnit;
      });
    }
  }

  function syncDraftFromInputs() {
    draft.personal = {
      fullName: document.getElementById("reg-fullName").value,
      mobile: normalizeMobile(document.getElementById("reg-mobile").value),
      email: document.getElementById("reg-email").value,
      password: document.getElementById("reg-password").value,
      confirmPassword: document.getElementById("reg-confirmPassword").value,
    };

    draft.address = {
      doorNumber: document.getElementById("reg-doorNumber").value,
      street: document.getElementById("reg-street").value,
      villageCity: document.getElementById("reg-villageCity").value,
      taluk: document.getElementById("reg-taluk").value,
      district: document.getElementById("reg-district").value,
      state: document.getElementById("reg-state").value,
      pinCode: document.getElementById("reg-pinCode").value.trim(),
      landmark: document.getElementById("reg-landmark").value,
    };

    if (role === "buyer") {
      const checkedBuyer = document.querySelector('input[name="buyerType"]:checked');
      const buyerType = checkedBuyer ? checkedBuyer.value : "";
      draft.roleDetails = {
        buyerType,
        businessName: buyerType === "business" ? document.getElementById("reg-businessName").value : "",
        businessCategory: buyerType === "business" ? document.getElementById("reg-businessCategory").value : "",
      };
    } else {
      const checkedUnit = document.querySelector('input[name="landUnit"]:checked');
      draft.roleDetails = {
        landArea: document.getElementById("reg-landArea").value.trim(),
        landUnit: checkedUnit ? checkedUnit.value : "acre",
      };
    }

    saveRegistrationDraft(draft);
  }

  function syncBuyerConditionalFields() {
    const businessBox = document.getElementById("kc-buyer-business-fields");
    const checkedBuyer = document.querySelector('input[name="buyerType"]:checked');
    const isBusiness = checkedBuyer?.value === "business";
    if (businessBox) {
      businessBox.hidden = !isBusiness;
    }
    if (!isBusiness) {
      const bnErr = document.getElementById("reg-businessName-error");
      const bcErr = document.getElementById("reg-businessCategory-error");
      if (bnErr) bnErr.textContent = "";
      if (bcErr) bcErr.textContent = "";
    }
  }

  function renderRoleSpecificStepLayout() {
    const roleBadge = document.getElementById("kc-reg-role-badge");
    if (roleBadge) {
      roleBadge.textContent = getRoleDisplayName(role);
    }

    const farmerPanel = document.getElementById("kc-step3-farmer");
    const buyerPanel = document.getElementById("kc-step3-buyer");
    const step3Title = document.getElementById("kc-step3-heading");
    const step3Subtitle = document.getElementById("kc-step3-subtitle");

    if (role === "buyer") {
      if (farmerPanel) farmerPanel.hidden = true;
      if (buyerPanel) buyerPanel.hidden = false;
      if (step3Title) step3Title.textContent = t("registration.step3.headingBuyer");
      if (step3Subtitle) step3Subtitle.textContent = t("registration.step3.subtitleBuyer");
    } else {
      if (farmerPanel) farmerPanel.hidden = false;
      if (buyerPanel) buyerPanel.hidden = true;
      if (step3Title) step3Title.textContent = t("registration.step3.headingFarmer");
      if (step3Subtitle) step3Subtitle.textContent = t("registration.step3.subtitleFarmer");
    }
  }

  function renderStepUI() {
    const counter = document.getElementById("kc-step-counter");
    if (counter) {
      counter.textContent = t("registration.stepCounter", {
        current: currentStep,
        total: TOTAL_STEPS,
      });
    }

    [1, 2, 3].forEach((stepNum) => {
      const section = stepSections[stepNum];
      if (section) {
        section.hidden = stepNum !== currentStep;
      }

      const indicator = document.getElementById(`kc-stepper-item-${stepNum}`);
      if (indicator) {
        indicator.classList.toggle("is-active", stepNum === currentStep);
        indicator.classList.toggle("is-done", stepNum < currentStep);
      }
    });

    if (nextBtn) {
      nextBtn.querySelector("span").textContent =
        currentStep === TOTAL_STEPS ? t("registration.reviewButton") : t("common.continue");
    }

    renderRoleSpecificStepLayout();
  }

  // Buyer type conditional toggle listeners
  document.querySelectorAll('input[name="buyerType"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      syncBuyerConditionalFields();
      syncDraftFromInputs();
    });
  });

  // Persist draft smoothly as the user types
  const regForm = document.getElementById("kc-registration-form");
  if (regForm) {
    regForm.addEventListener("input", () => {
      syncDraftFromInputs();
    });
    regForm.addEventListener("change", () => {
      syncDraftFromInputs();
    });
  }

  populateFormFromDraft();
  renderStepUI();

  onLanguageChange(() => {
    renderStepUI();
    wirePasswordToggles();
    if (Object.keys(activeErrors).length > 0) {
      showStepErrors(activeErrors);
      showBanner(formBanner, "error", t("validation.fixErrors"));
    }
  });

  if (backBtn) {
    backBtn.addEventListener("click", () => {
      syncDraftFromInputs();
      showBanner(formBanner, "error", "");
      clearStepErrors(stepSections[currentStep]);
      activeErrors = {};

      if (currentStep > 1) {
        currentStep -= 1;
        renderStepUI();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        navigateTo("pages/account.html");
      }
    });
  }

  if (regForm) {
    regForm.addEventListener("submit", (event) => {
      event.preventDefault();
      syncDraftFromInputs();
      clearStepErrors(stepSections[currentStep]);
      showBanner(formBanner, "error", "");
      activeErrors = {};

      if (currentStep === 1) {
        const result = validateStep1(draft.personal);
        if (!result.valid) {
          activeErrors = result.errors;
          showStepErrors(result.errors);
          showBanner(formBanner, "error", t("validation.fixErrors"));
          return;
        }

        const eligibility = checkAccountCreationEligibility(role, draft.personal.mobile);
        if (!eligibility.allowed) {
          if (eligibility.errorKey === "errors.duplicateMobile") {
            activeErrors = { mobile: eligibility.errorKey };
            showStepErrors(activeErrors);
          }
          const params = {
            ...(eligibility.errorParams ?? {}),
            roleKey: role,
          };
          showBanner(formBanner, "error", t(eligibility.errorKey, resolveTranslationParams(params)));
          return;
        }

        currentStep = 2;
        renderStepUI();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (currentStep === 2) {
        const result = validateStep2(draft.address);
        if (!result.valid) {
          activeErrors = result.errors;
          showStepErrors(result.errors);
          showBanner(formBanner, "error", t("validation.fixErrors"));
          return;
        }

        currentStep = 3;
        renderStepUI();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (currentStep === 3) {
        const result = validateStep3(role, draft.roleDetails);
        if (!result.valid) {
          activeErrors = result.errors;
          showStepErrors(result.errors);
          showBanner(formBanner, "error", t("validation.fixErrors"));
          return;
        }

        navigateTo("pages/review.html");
      }
    });
  }
}

initRegistrationPage();
