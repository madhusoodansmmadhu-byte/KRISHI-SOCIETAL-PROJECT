import { showBanner } from "../../shared/js/components/language-switcher.js";
import { getCurrentLanguage, setLanguage } from "../../shared/js/onboarding/language.js";
import { updateSupabaseProfile } from "../../shared/js/services/supabase-auth.js";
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
  const gpsBtn = document.getElementById("bp-gps-btn");
  const gpsClearBtn = document.getElementById("bp-gps-clear");
  const gpsReadout = document.getElementById("bp-gps-readout");
  const gpsConfirmWrap = document.getElementById("bp-gps-confirm-wrap");
  const gpsConfirmCheckbox = document.getElementById("bp-gps-confirmed");
  const gpsErrorEl = document.getElementById("bp-gps-error");
  let capturedCoords = { lat: null, lng: null, confirmedAt: "" };

  function renderBuyerGpsStatus() {
    if (!gpsReadout) return;
    if (capturedCoords.lat !== null && capturedCoords.lng !== null) {
      gpsReadout.textContent = `${t("farmerPortal.farms.gpsCapturedPrefix")}: ${capturedCoords.lat.toFixed(5)}, ${capturedCoords.lng.toFixed(5)}`;
      if (gpsConfirmWrap) gpsConfirmWrap.hidden = false;
      if (gpsClearBtn) gpsClearBtn.hidden = false;
      if (gpsConfirmCheckbox && capturedCoords.confirmedAt) {
        gpsConfirmCheckbox.checked = true;
      }
    } else {
      gpsReadout.textContent = t("farmerPortal.farms.gpsNotCaptured");
      if (gpsConfirmWrap) gpsConfirmWrap.hidden = true;
      if (gpsClearBtn) gpsClearBtn.hidden = true;
      if (gpsConfirmCheckbox) gpsConfirmCheckbox.checked = false;
    }
  }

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
    if (
      accountRef.address?.lat !== null &&
      accountRef.address?.lat !== undefined &&
      String(accountRef.address?.lat).trim() !== "" &&
      accountRef.address?.lng !== null &&
      accountRef.address?.lng !== undefined &&
      String(accountRef.address?.lng).trim() !== "" &&
      Number.isFinite(Number(accountRef.address?.lat)) &&
      Number.isFinite(Number(accountRef.address?.lng))
    ) {
      capturedCoords = {
        lat: Number(accountRef.address.lat),
        lng: Number(accountRef.address.lng),
        confirmedAt: accountRef.address.gpsConfirmedAt || accountRef.updatedAt || "",
      };
    } else {
      capturedCoords = { lat: null, lng: null, confirmedAt: "" };
    }
    if (gpsErrorEl) gpsErrorEl.textContent = "";
    renderBuyerGpsStatus();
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

  gpsBtn?.addEventListener("click", () => {
    if (gpsErrorEl) gpsErrorEl.textContent = "";
    if (!navigator.geolocation) {
      if (gpsErrorEl) gpsErrorEl.textContent = t("farmerPortal.farms.gpsUnsupported");
      return;
    }
    gpsBtn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        gpsBtn.disabled = false;
        capturedCoords = {
          lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
          lng: Math.round(pos.coords.longitude * 1e6) / 1e6,
          confirmedAt: "",
        };
        if (gpsConfirmCheckbox) gpsConfirmCheckbox.checked = false;
        renderBuyerGpsStatus();
      },
      () => {
        gpsBtn.disabled = false;
        if (gpsErrorEl) gpsErrorEl.textContent = t("farmerPortal.farms.gpsCaptureFailed");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });

  gpsClearBtn?.addEventListener("click", () => {
    capturedCoords = { lat: null, lng: null, confirmedAt: "" };
    if (gpsErrorEl) gpsErrorEl.textContent = "";
    renderBuyerGpsStatus();
  });

  formEl?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();
    if (gpsErrorEl) gpsErrorEl.textContent = "";
    showBanner(feedbackEl, "error", "");

    const hasCaptured = capturedCoords.lat !== null && capturedCoords.lng !== null;
    if (hasCaptured && gpsConfirmCheckbox && !gpsConfirmCheckbox.checked) {
      if (gpsErrorEl) gpsErrorEl.textContent = t("buyerPortal.profile.gpsConfirmRequired");
      showBanner(feedbackEl, "error", t("validation.fixErrors"));
      return;
    }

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
      lat: hasCaptured ? capturedCoords.lat : null,
      lng: hasCaptured ? capturedCoords.lng : null,
      gpsConfirmedAt: hasCaptured ? capturedCoords.confirmedAt || new Date().toISOString() : "",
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

    const chosenLang = document.getElementById("bp-lang").value;
    let profile;
    try {
      profile = await updateSupabaseProfile({
        fullName,
        email,
        address,
        roleDetails: {
          ...roleDetails,
          language: chosenLang,
        },
      });
    } catch {
      showBanner(feedbackEl, "error", t("errors.backendUnavailable"));
      return;
    }

    accountRef = {
      ...accountRef,
      fullName: profile.full_name,
      email: profile.email ?? "",
      address: profile.address ?? {},
      roleDetails: profile.role_details ?? {},
    };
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
