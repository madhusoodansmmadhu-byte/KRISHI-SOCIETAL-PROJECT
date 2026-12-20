import { showBanner } from "../../shared/js/components/language-switcher.js";
import { getCurrentLanguage, setLanguage } from "../../shared/js/onboarding/language.js";
import { updateDemoAccountProfile } from "../../shared/js/onboarding/storage.js";
import { validateStep2, validateStep3 } from "../../shared/js/onboarding/validation.js";
import { initBuyerPage, t } from "./buyer-shared.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function runBuyerProfilePage() {
  let accountRef = null;

  const active = await initBuyerPage({
    activeNav: "profile",
    onLanguageUpdated: () => renderProfileReadView(),
  });
  if (!active) return;

  accountRef = active.account;
  const feedbackEl = document.getElementById("kc-bp-feedback");
  const viewWrap = document.getElementById("kc-bp-view");
  const formEl = document.getElementById("kc-bp-form");
  const editBtn = document.getElementById("kc-bp-edit-btn");
  const businessWrap = document.getElementById("kc-bp-business-wrap");

  function renderProfileReadView() {
    if (!accountRef) return;
    const dl = document.getElementById("kc-bp-dl");
    if (!dl) return;

    const addr = accountRef.address ?? {};
    const fullAddr = [
      addr.doorNumber,
      addr.street,
      addr.villageCity,
      addr.taluk,
      addr.district,
      addr.state,
      addr.pinCode,
    ]
      .filter(Boolean)
      .join(", ");

    const bType = accountRef.roleDetails?.buyerType === "business" ? "business" : "individual";
    const rows = [
      [t("registration.step1.fullNameLabel"), accountRef.fullName],
      [t("registration.step1.mobileLabel"), accountRef.mobile],
      [t("registration.step1.emailLabel"), accountRef.email?.trim() || t("review.notProvided")],
      [t("dashboard.locationLabel"), fullAddr],
      [t("registration.step3.buyerTypeLabel"), t(`registration.step3.buyerTypes.${bType}`)],
      [t("common.languageLabel"), t(`languages.${getCurrentLanguage()}`)],
    ];

    if (bType === "business") {
      rows.push([t("registration.step3.businessNameLabel"), accountRef.roleDetails?.businessName || t("review.notProvided")]);
      rows.push([
        t("registration.step3.businessCategoryLabel"),
        accountRef.roleDetails?.businessCategory
          ? t(`registration.step3.categories.${accountRef.roleDetails.businessCategory}`)
          : t("review.notProvided"),
      ]);
    }

    dl.innerHTML = rows.map(() => `<div class="kc-review-row"><dt></dt><dd></dd></div>`).join("");
    const rowNodes = dl.querySelectorAll(".kc-review-row");
    rows.forEach(([label, val], idx) => {
      rowNodes[idx].querySelector("dt").textContent = label;
      rowNodes[idx].querySelector("dd").textContent = val;
    });
  }

  function populateForm() {
    document.getElementById("bp-fullName").value = accountRef.fullName ?? "";
    document.getElementById("bp-email").value = accountRef.email ?? "";
    document.getElementById("bp-doorNumber").value = accountRef.address?.doorNumber ?? "";
    document.getElementById("bp-street").value = accountRef.address?.street ?? "";
    document.getElementById("bp-villageCity").value = accountRef.address?.villageCity ?? "";
    document.getElementById("bp-taluk").value = accountRef.address?.taluk ?? "";
    document.getElementById("bp-district").value = accountRef.address?.district ?? "";
    document.getElementById("bp-state").value = accountRef.address?.state ?? "";
    document.getElementById("bp-pinCode").value = accountRef.address?.pinCode ?? "";
    document.getElementById("bp-lang").value = getCurrentLanguage();

    const bType = accountRef.roleDetails?.buyerType === "business" ? "business" : "individual";
    document.querySelectorAll('input[name="bp-buyerType"]').forEach((r) => {
      r.checked = r.value === bType;
    });
    document.getElementById("bp-businessName").value = accountRef.roleDetails?.businessName ?? "";
    document.getElementById("bp-businessCategory").value = accountRef.roleDetails?.businessCategory ?? "";
    if (businessWrap) businessWrap.hidden = bType !== "business";
  }

  function clearErrors() {
    [
      "fullName",
      "email",
      "doorNumber",
      "street",
      "villageCity",
      "taluk",
      "district",
      "state",
      "pinCode",
      "businessName",
      "businessCategory",
    ].forEach((f) => {
      const inp = document.getElementById(`bp-${f}`);
      const err = document.getElementById(`bp-${f}-error`);
      if (inp) inp.classList.remove("is-invalid");
      if (err) err.textContent = "";
    });
  }

  renderProfileReadView();

  editBtn?.addEventListener("click", () => {
    showBanner(feedbackEl, "error", "");
    clearErrors();
    populateForm();
    viewWrap.hidden = true;
    formEl.hidden = false;
    editBtn.hidden = true;
  });

  document.getElementById("kc-bp-cancel")?.addEventListener("click", () => {
    formEl.hidden = true;
    viewWrap.hidden = false;
    editBtn.hidden = false;
  });

  document.querySelectorAll('input[name="bp-buyerType"]').forEach((r) => {
    r.addEventListener("change", () => {
      const isBus = document.querySelector('input[name="bp-buyerType"]:checked')?.value === "business";
      if (businessWrap) businessWrap.hidden = !isBus;
    });
  });

  formEl?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();
    showBanner(feedbackEl, "error", "");

    const fullName = document.getElementById("bp-fullName").value.trim();
    const email = document.getElementById("bp-email").value.trim();
    const address = {
      doorNumber: document.getElementById("bp-doorNumber").value.trim(),
      street: document.getElementById("bp-street").value.trim(),
      villageCity: document.getElementById("bp-villageCity").value.trim(),
      taluk: document.getElementById("bp-taluk").value.trim(),
      district: document.getElementById("bp-district").value.trim(),
      state: document.getElementById("bp-state").value.trim(),
      pinCode: document.getElementById("bp-pinCode").value.trim(),
      landmark: accountRef.address?.landmark ?? "",
    };
    const buyerType = document.querySelector('input[name="bp-buyerType"]:checked')?.value || "individual";
    const roleDetails = {
      buyerType,
      businessName: buyerType === "business" ? document.getElementById("bp-businessName").value.trim() : "",
      businessCategory: buyerType === "business" ? document.getElementById("bp-businessCategory").value : "",
    };

    const errs = {};
    if (fullName.length < 2) errs.fullName = "validation.fullNameRequired";
    if (email && !EMAIL_REGEX.test(email)) errs.email = "validation.emailInvalid";

    const addrCheck = validateStep2(address);
    Object.assign(errs, addrCheck.errors);

    const roleCheck = validateStep3("buyer", roleDetails);
    Object.assign(errs, roleCheck.errors);

    if (Object.keys(errs).length > 0) {
      Object.entries(errs).forEach(([field, key]) => {
        const inp = document.getElementById(`bp-${field}`);
        const err = document.getElementById(`bp-${field}-error`);
        if (inp) inp.classList.add("is-invalid");
        if (err) err.textContent = t(key);
      });
      showBanner(feedbackEl, "error", t("validation.fixErrors"));
      return;
    }

    const res = updateDemoAccountProfile(accountRef.id, {
      fullName,
      email,
      address,
      roleDetails,
    });
    if (!res.ok) {
      showBanner(feedbackEl, "error", t(res.errorKey || "errors.storageUnavailable"));
      return;
    }

    accountRef = res.account;
    const chosenLang = document.getElementById("bp-lang").value;
    if (chosenLang && chosenLang !== getCurrentLanguage()) {
      await setLanguage(chosenLang);
    }

    formEl.hidden = true;
    viewWrap.hidden = false;
    editBtn.hidden = false;
    renderProfileReadView();
    showBanner(feedbackEl, "success", t("buyerPortal.profile.saveSuccess"));
  });
}

runBuyerProfilePage();
