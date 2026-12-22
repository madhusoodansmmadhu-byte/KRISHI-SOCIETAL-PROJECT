import { showBanner } from "../../shared/js/components/language-switcher.js";
import {
  PRODUCE_GRADES,
  QUANTITY_UNITS,
  SELLING_PREFERENCES,
  getCategoryDisplayName,
  getCropDisplayName,
  validateProduceItemDetails,
} from "./produce-catalogue.js";
import {
  getListingById,
  getSellProduceDraft,
  saveSellProduceDraft,
  updateProduceListing,
} from "./produce-storage.js";
import { initSmallFarmerPage, t } from "./sell-produce-shared.js";

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeEditableItem(raw, defaultUseImage = false) {
  return {
    tempId: raw.tempId ?? raw.id ?? `item_${Date.now()}`,
    category_id: raw.category_id,
    crop_id: raw.crop_id,
    produce_name: raw.produce_name,
    quantity: raw.quantity !== undefined && raw.quantity !== null ? String(raw.quantity) : "",
    unit: QUANTITY_UNITS.includes(raw.unit) ? raw.unit : "kg",
    grade: PRODUCE_GRADES.includes(raw.grade) ? raw.grade : "grade_a",
    harvestDate: raw.harvestDate ?? "",
    expectedPricePerKg:
      raw.expectedPricePerKg !== undefined && raw.expectedPricePerKg !== null
        ? String(raw.expectedPricePerKg)
        : "",
    sellingPreference: SELLING_PREFERENCES.includes(raw.sellingPreference)
      ? raw.sellingPreference
      : "",
    description: raw.description ?? "",
    farmLocation: {
      village: raw.farmLocation?.village ?? "",
      taluk: raw.farmLocation?.taluk ?? "",
      district: raw.farmLocation?.district ?? "",
      state: raw.farmLocation?.state ?? "",
      pinCode: raw.farmLocation?.pinCode ?? "",
    },
    source: raw.source ?? "manual",
    confirmed: true,
    useUploadedImage: raw.useUploadedImage ?? defaultUseImage,
  };
}

async function runProduceDetailsPage() {
  const params = new URLSearchParams(window.location.search);
  const editListingId = params.get("edit");
  const isEditMode = Boolean(editListingId);

  let items = [];
  let draft = null;
  let lastValidationMap = {};

  const active = await initSmallFarmerPage({
    onLanguageUpdated: () => {
      renderAllItemCards();
      applyValidationErrors(lastValidationMap);
      updateModeTexts();
    },
  });
  if (!active) return;

  const { account } = active;
  const errorBanner = document.getElementById("kc-pd-error");
  const itemsContainer = document.getElementById("kc-pd-items");
  const backLink = document.getElementById("kc-pd-back-link");
  const submitBtn = document.getElementById("kc-pd-submit-btn");
  const stepper = document.getElementById("kc-pd-stepper");

  if (isEditMode) {
    const existing = await getListingById(account.id, editListingId);
    if (!existing) {
      window.location.href = "../index.html#kc-my-produce-section";
      return;
    }
    items = [normalizeEditableItem(existing, Boolean(existing.imageId))];
    if (stepper) stepper.hidden = true;
    if (backLink) backLink.href = "../index.html#kc-my-produce-section";
  } else {
    draft = await getSellProduceDraft(account.id);
    if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) {
      window.location.href = "./sell-produce.html";
      return;
    }
    const confirmedItems = draft.items.filter((i) => i.confirmed);
    if (confirmedItems.length === 0) {
      window.location.href = "./identify-produce.html";
      return;
    }
    items = confirmedItems.map((item) =>
      normalizeEditableItem(item, Boolean(draft.imageId)),
    );
  }

  function updateModeTexts() {
    const heading = document.getElementById("kc-pd-heading");
    const subtitle = document.getElementById("kc-pd-subtitle");
    if (isEditMode) {
      if (heading) heading.textContent = t("produceDetails.editHeading");
      if (subtitle) subtitle.textContent = t("produceDetails.editSubtitle");
      if (submitBtn) submitBtn.querySelector("span").textContent = t("produceDetails.saveChangesButton");
    } else {
      if (heading) heading.textContent = t("produceDetails.heading");
      if (subtitle) subtitle.textContent = t("produceDetails.subtitle");
      if (submitBtn) submitBtn.querySelector("span").textContent = t("produceDetails.continueButton");
    }
  }

  async function syncItemsFromDom() {
    items.forEach((item, index) => {
      const prefix = `pd-${index}`;
      const qtyEl = document.getElementById(`${prefix}-quantity`);
      const unitEl = document.getElementById(`${prefix}-unit`);
      const gradeEl = document.getElementById(`${prefix}-grade`);
      const dateEl = document.getElementById(`${prefix}-harvestDate`);
      const priceEl = document.getElementById(`${prefix}-expectedPricePerKg`);
      const descEl = document.getElementById(`${prefix}-description`);
      const prefEl = document.querySelector(`input[name="${prefix}-sellingPreference"]:checked`);
      const useImgEl = document.getElementById(`${prefix}-useUploadedImage`);

      if (qtyEl) item.quantity = qtyEl.value.trim();
      if (unitEl) item.unit = unitEl.value;
      if (gradeEl) item.grade = gradeEl.value;
      if (dateEl) item.harvestDate = dateEl.value;
      if (priceEl) item.expectedPricePerKg = priceEl.value.trim();
      if (descEl) item.description = descEl.value;
      item.sellingPreference = prefEl ? prefEl.value : "";
      if (useImgEl) item.useUploadedImage = useImgEl.checked;
      const vilEl = document.getElementById(`${prefix}-farmVillage`);
      const talEl = document.getElementById(`${prefix}-farmTaluk`);
      const disEl = document.getElementById(`${prefix}-farmDistrict`);
      const stEl = document.getElementById(`${prefix}-farmState`);
      const pinEl = document.getElementById(`${prefix}-farmPin`);
      if (vilEl || disEl) {
        item.farmLocation = {
          village: vilEl?.value?.trim() ?? "",
          taluk: talEl?.value?.trim() ?? "",
          district: disEl?.value?.trim() ?? "",
          state: stEl?.value?.trim() ?? "",
          pinCode: pinEl?.value?.trim() ?? "",
        };
      }
    });

    if (!isEditMode && draft) {
      draft.items = items;
      await saveSellProduceDraft(account.id, draft);
    }
  }

  function applyValidationErrors(validationMap) {
    items.forEach((_, index) => {
      const prefix = `pd-${index}`;
      const fields = [
        "quantity",
        "unit",
        "grade",
        "harvestDate",
        "expectedPricePerKg",
        "sellingPreference",
      ];
      fields.forEach((field) => {
        const input = document.getElementById(`${prefix}-${field}`);
        const errEl = document.getElementById(`${prefix}-${field}-error`);
        const errKey = validationMap[index]?.[field];
        if (input) {
          input.classList.toggle("is-invalid", Boolean(errKey));
        }
        if (errEl) {
          errEl.textContent = errKey ? t(errKey) : "";
        }
      });
    });
  }

  function renderAllItemCards() {
    if (!itemsContainer) return;
    const todayMax = getTodayIsoDate();
    const hasDraftPhoto = !isEditMode && Boolean(draft?.imageId);

    itemsContainer.innerHTML = items
      .map((item, index) => {
        const prefix = `pd-${index}`;
        const cropLabel = getCropDisplayName(item, t);
        const catLabel = getCategoryDisplayName(item.category_id, t);

        return `
          <article class="kc-sp-item-card" data-item-index="${index}">
            <div class="kc-sp-item-head">
              <div>
                <h2 class="kc-sp-item-title">${cropLabel}</h2>
                <p class="kc-sp-item-sub">${t("produceDetails.categoryLabel")}: ${catLabel}</p>
              </div>
              <span class="kc-badge">#${index + 1}</span>
            </div>

            <div class="kc-form-grid kc-form-grid-2">
              <div class="kc-field">
                <label class="kc-label" for="${prefix}-quantity">
                  <span>${t("produceDetails.quantityLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <input
                  id="${prefix}-quantity"
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputmode="decimal"
                  class="kc-input"
                  value="${item.quantity}"
                  placeholder="${t("produceDetails.quantityPlaceholder")}"
                />
                <span id="${prefix}-quantity-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${prefix}-unit">
                  <span>${t("produceDetails.unitLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <select id="${prefix}-unit" class="kc-select">
                  ${QUANTITY_UNITS.map(
                    (u) =>
                      `<option value="${u}" ${item.unit === u ? "selected" : ""}>${t(`produce.units.${u}`)}</option>`,
                  ).join("")}
                </select>
                <span id="${prefix}-unit-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${prefix}-grade">
                  <span>${t("produceDetails.gradeLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <select id="${prefix}-grade" class="kc-select">
                  ${PRODUCE_GRADES.map(
                    (g) =>
                      `<option value="${g}" ${item.grade === g ? "selected" : ""}>${t(`produce.grades.${g}`)}</option>`,
                  ).join("")}
                </select>
                <span id="${prefix}-grade-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${prefix}-harvestDate">
                  <span>${t("produceDetails.harvestDateLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <input
                  id="${prefix}-harvestDate"
                  type="date"
                  max="${todayMax}"
                  class="kc-input"
                  value="${item.harvestDate}"
                />
                <span id="${prefix}-harvestDate-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <label class="kc-label" for="${prefix}-expectedPricePerKg">
                  <span>${t("produceDetails.pricePerKgLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <input
                  id="${prefix}-expectedPricePerKg"
                  type="number"
                  step="0.5"
                  min="0"
                  inputmode="decimal"
                  class="kc-input"
                  value="${item.expectedPricePerKg}"
                  placeholder="${t("produceDetails.pricePerKgPlaceholder")}"
                />
                <span class="kc-field-hint">${t("produceDetails.priceHint")}</span>
                <span id="${prefix}-expectedPricePerKg-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <span class="kc-label">
                  <span>${t("produceDetails.sellingPreferenceLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </span>
                <div class="kc-radio-group kc-radio-group-2" id="${prefix}-sellingPreference">
                  ${SELLING_PREFERENCES.map(
                    (pref) => `
                    <label class="kc-radio-card">
                      <input
                        type="radio"
                        name="${prefix}-sellingPreference"
                        value="${pref}"
                        ${item.sellingPreference === pref ? "checked" : ""}
                      />
                      <span>${t(`produceDetails.sellingPreferences.${pref}`)}</span>
                    </label>
                  `,
                  ).join("")}
                </div>
                <span id="${prefix}-sellingPreference-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <label class="kc-label" for="${prefix}-description">
                  <span>${t("produceDetails.descriptionLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <textarea
                  id="${prefix}-description"
                  class="kc-textarea"
                  maxlength="400"
                  placeholder="${t("produceDetails.descriptionPlaceholder")}"
                ></textarea>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
                  <span class="kc-label">
                    <span>${t("produceDetails.farmLocationHeading")}</span>
                    <span class="kc-optional-tag">${t("common.optional")}</span>
                  </span>
                  <button type="button" class="kc-btn kc-btn-ghost" data-fill-farm-addr="${index}" style="min-height: 34px; padding: 0.25rem 0.65rem; font-size: 0.85rem;">
                    <span>${t("produceDetails.useRegisteredAddress")}</span>
                  </button>
                </div>
                <span class="kc-field-hint">${t("produceDetails.farmLocationHint")}</span>
                <div class="kc-form-grid kc-form-grid-2" style="margin-top: 0.45rem;">
                  <input id="${prefix}-farmVillage" type="text" class="kc-input" value="${item.farmLocation?.village ?? ""}" placeholder="${t("registration.step2.villageCityLabel")}" />
                  <input id="${prefix}-farmTaluk" type="text" class="kc-input" value="${item.farmLocation?.taluk ?? ""}" placeholder="${t("registration.step2.talukLabel")}" />
                  <input id="${prefix}-farmDistrict" type="text" class="kc-input" value="${item.farmLocation?.district ?? ""}" placeholder="${t("registration.step2.districtLabel")}" />
                  <input id="${prefix}-farmState" type="text" class="kc-input" value="${item.farmLocation?.state ?? ""}" placeholder="${t("registration.step2.stateLabel")}" />
                  <input id="${prefix}-farmPin" type="text" inputmode="numeric" maxlength="6" class="kc-input" value="${item.farmLocation?.pinCode ?? ""}" placeholder="${t("registration.step2.pinCodeLabel")}" />
                </div>
              </div>

              ${
                hasDraftPhoto
                  ? `
              <div class="kc-field kc-form-col-span-2">
                <label class="kc-radio-card" style="min-height: 46px;">
                  <input
                    id="${prefix}-useUploadedImage"
                    type="checkbox"
                    ${item.useUploadedImage !== false ? "checked" : ""}
                  />
                  <span>${t("produceDetails.attachPhotoLabel")}</span>
                </label>
              </div>`
                  : ""
              }
            </div>
          </article>
        `;
      })
      .join("");

    // Safely assign textarea values via textContent/value to avoid XSS
    items.forEach((item, index) => {
      const descEl = document.getElementById(`pd-${index}-description`);
      if (descEl) {
        descEl.value = item.description ?? "";
      }
    });
  }

  updateModeTexts();
  renderAllItemCards();

  const form = document.getElementById("kc-pd-form");
  form?.addEventListener("input", async () => {
    await syncItemsFromDom();
  });
  form?.addEventListener("change", async () => {
    await syncItemsFromDom();
  });
  form?.addEventListener("click", async (event) => {
    const fillBtn = event.target.closest("[data-fill-farm-addr]");
    if (!fillBtn) return;
    const idx = Number(fillBtn.getAttribute("data-fill-farm-addr"));
    const addr = account.address ?? {};
    const prefix = `pd-${idx}`;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val ?? "";
    };
    setVal(`${prefix}-farmVillage`, addr.villageCity);
    setVal(`${prefix}-farmTaluk`, addr.taluk);
    setVal(`${prefix}-farmDistrict`, addr.district);
    setVal(`${prefix}-farmState`, addr.state);
    setVal(`${prefix}-farmPin`, addr.pinCode);
    await syncItemsFromDom();
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    await syncItemsFromDom();
    showBanner(errorBanner, "error", "");

    const nextValidationMap = {};
    let allValid = true;
    items.forEach((item, index) => {
      const res = validateProduceItemDetails(item);
      if (!res.valid) {
        allValid = false;
        nextValidationMap[index] = res.errors;
      }
    });

    lastValidationMap = nextValidationMap;
    applyValidationErrors(nextValidationMap);

    if (!allValid) {
      showBanner(errorBanner, "error", t("validation.fixErrors"));
      return;
    }

    if (isEditMode) {
      const updated = await updateProduceListing(account.id, editListingId, items[0]);
      if (!updated.ok) {
        showBanner(errorBanner, "error", t(updated.errorKey || "produceErrors.listingNotFound"));
        return;
      }
      window.location.href = "../index.html#kc-my-produce-section";
      return;
    }

    draft.items = items;
    const saved = await saveSellProduceDraft(account.id, draft);
    if (!saved.ok) {
      showBanner(errorBanner, "error", t(saved.errorKey || "errors.backendUnavailable"));
      return;
    }
    window.location.href = "./review-submit.html";
  });
}

runProduceDetailsPage();
