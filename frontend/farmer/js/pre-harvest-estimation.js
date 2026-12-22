import { showBanner } from "../../shared/js/components/language-switcher.js";
import {
  CROP_CONDITIONS,
  FARMER_QUANTITY_UNITS,
  VISIBILITY_OPTIONS,
  formatNumber,
  getCategoryDisplayName,
  getCropDisplayName,
  getGradeDisplayName,
  getGradesForCategory,
  getUnitDisplayName,
  validateEstimateInput,
} from "./farmer-catalogue.js";
import { getFarmById, getFarmsForAccount } from "./farm-storage.js";
import {
  getEstimateById,
  getFarmerSellDraft,
  saveFarmerSellDraft,
  updateFarmerEstimate,
} from "./farmer-produce-storage.js";
import { initFarmerPage, t } from "./farmer-shared.js";

function normalizeEstimateItem(raw, defaultUseImage = false) {
  const gradeIds = getGradesForCategory(raw.categoryId);
  const existingGrades = Array.isArray(raw.estimatedGrades) ? raw.estimatedGrades : [];

  return {
    tempId: raw.tempId ?? raw.id ?? `est_${Date.now()}`,
    farmId: raw.farmId,
    categoryId: raw.categoryId,
    cropId: raw.cropId,
    cropName: raw.cropName,
    variety: raw.variety ?? "",
    estimatedTotalQuantity:
      raw.estimatedTotalQuantity !== undefined && raw.estimatedTotalQuantity !== null
        ? String(raw.estimatedTotalQuantity)
        : "",
    unit: FARMER_QUANTITY_UNITS.includes(raw.unit) ? raw.unit : "kg",
    estimatedGrades: gradeIds.map((gId) => {
      const match = existingGrades.find((g) => g.gradeId === gId);
      return {
        gradeId: gId,
        quantity: match && match.quantity !== undefined && match.quantity !== null ? String(match.quantity) : "",
      };
    }),
    expectedHarvestDate: raw.expectedHarvestDate ?? "",
    expectedHarvestEndDate: raw.expectedHarvestEndDate ?? "",
    cropCondition: CROP_CONDITIONS.includes(raw.cropCondition) ? raw.cropCondition : "good",
    expectedPricePerKg:
      raw.expectedPricePerKg !== undefined && raw.expectedPricePerKg !== null
        ? String(raw.expectedPricePerKg)
        : "",
    visibility: VISIBILITY_OPTIONS.includes(raw.visibility)
      ? raw.visibility
      : "private_until_harvest",
    notes: raw.notes ?? "",
    source: raw.source ?? "manual",
    confirmed: true,
    useUploadedImage: raw.useUploadedImage ?? defaultUseImage,
  };
}

async function runPreHarvestEstimation() {
  const params = new URLSearchParams(window.location.search);
  const editId = params.get("edit");
  const isEditMode = Boolean(editId);

  let items = [];
  let draft = null;
  let farms = [];
  let lastErrorsMap = {};

  const active = await initFarmerPage({
    activeNav: isEditMode ? "produce" : "sell",
    onLanguageUpdated: async () => {
      updateHeaderTexts();
      await renderItemCards();
      applyErrors(lastErrorsMap);
    },
  });
  if (!active) return;

  const { account } = active;
  const farmsResult = await getFarmsForAccount(account.id);
  farms = farmsResult.farms;

  if (isEditMode) {
    const existing = await getEstimateById(account.id, editId);
    if (!existing) {
      window.location.href = "./my-produce.html";
      return;
    }
    items = [normalizeEstimateItem(existing, Boolean(existing.imageId))];
    const stepper = document.getElementById("kc-fe-stepper");
    if (stepper) stepper.hidden = true;
    const backLink = document.getElementById("kc-fe-back-link");
    if (backLink) backLink.href = "./my-produce.html";
  } else {
    draft = await getFarmerSellDraft(account.id);
    if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) {
      window.location.href = "./sell-produce.html";
      return;
    }
    const confirmed = draft.items.filter((i) => i.confirmed);
    if (confirmed.length === 0) {
      window.location.href = "./identify-produce.html";
      return;
    }
    items = confirmed.map((item) => normalizeEstimateItem(item, Boolean(draft.imageId)));
  }

  const errorBanner = document.getElementById("kc-fe-error");
  const itemsWrap = document.getElementById("kc-fe-items");
  const submitBtn = document.getElementById("kc-fe-submit-btn");

  function updateHeaderTexts() {
    const h1 = document.getElementById("kc-fe-heading");
    const sub = document.getElementById("kc-fe-subtitle");
    if (isEditMode) {
      if (h1) h1.textContent = t("farmerPortal.estimation.editHeading");
      if (sub) sub.textContent = t("farmerPortal.estimation.editSubtitle");
      if (submitBtn) submitBtn.querySelector("span").textContent = t("produceDetails.saveChangesButton");
    } else {
      if (h1) h1.textContent = t("farmerPortal.estimation.heading");
      if (sub) sub.textContent = t("farmerPortal.estimation.subtitle");
      if (submitBtn) submitBtn.querySelector("span").textContent = t("produceDetails.continueButton");
    }
  }

  async function syncFromDom() {
    items.forEach((item, idx) => {
      const p = `fe-${idx}`;
      const farmSel = document.getElementById(`${p}-farmId`);
      const varEl = document.getElementById(`${p}-variety`);
      const totalEl = document.getElementById(`${p}-estimatedTotalQuantity`);
      const unitEl = document.getElementById(`${p}-unit`);
      const hDateEl = document.getElementById(`${p}-expectedHarvestDate`);
      const hEndEl = document.getElementById(`${p}-expectedHarvestEndDate`);
      const condEl = document.getElementById(`${p}-cropCondition`);
      const priceEl = document.getElementById(`${p}-expectedPricePerKg`);
      const visEl = document.querySelector(`input[name="${p}-visibility"]:checked`);
      const notesEl = document.getElementById(`${p}-notes`);
      const useImgEl = document.getElementById(`${p}-useUploadedImage`);

      if (farmSel) item.farmId = farmSel.value;
      if (varEl) item.variety = varEl.value;
      if (totalEl) item.estimatedTotalQuantity = totalEl.value.trim();
      if (unitEl) item.unit = unitEl.value;
      if (hDateEl) item.expectedHarvestDate = hDateEl.value;
      if (hEndEl) item.expectedHarvestEndDate = hEndEl.value;
      if (condEl) item.cropCondition = condEl.value;
      if (priceEl) item.expectedPricePerKg = priceEl.value.trim();
      if (visEl) item.visibility = visEl.value;
      if (notesEl) item.notes = notesEl.value;
      if (useImgEl) item.useUploadedImage = useImgEl.checked;

      item.estimatedGrades.forEach((g) => {
        const gEl = document.getElementById(`${p}-grade-${g.gradeId}`);
        if (gEl) g.quantity = gEl.value.trim();
      });

      updateLiveGradeMeter(idx);
    });

    if (!isEditMode && draft) {
      draft.items = items;
      await saveFarmerSellDraft(account.id, draft);
    }
  }

  function updateLiveGradeMeter(idx) {
    const item = items[idx];
    const meter = document.getElementById(`fe-${idx}-grade-meter`);
    if (!meter || !item) return;

    const total = Number(item.estimatedTotalQuantity || 0);
    const sum = item.estimatedGrades.reduce((acc, g) => acc + Number(g.quantity || 0), 0);
    const roundedSum = Math.round(sum * 1000) / 1000;
    const isMatch = total > 0 && Math.abs(roundedSum - total) <= 0.01;
    const unitLabel = getUnitDisplayName(item.unit, t);

    meter.className = `kc-f-grade-summary ${isMatch ? "is-match" : total > 0 ? "is-mismatch" : ""}`;
    meter.textContent = `${t("farmerPortal.estimation.gradeSumLabel")}: ${formatNumber(roundedSum)} / ${formatNumber(total)} ${unitLabel}`;
  }

  function applyErrors(errorsMap) {
    items.forEach((_, idx) => {
      const p = `fe-${idx}`;
      const fields = [
        "farmId",
        "estimatedTotalQuantity",
        "unit",
        "estimatedGrades",
        "expectedHarvestDate",
        "expectedHarvestEndDate",
        "cropCondition",
        "expectedPricePerKg",
        "visibility",
      ];
      fields.forEach((f) => {
        const input = document.getElementById(`${p}-${f}`);
        const errEl = document.getElementById(`${p}-${f}-error`);
        const key = errorsMap[idx]?.[f];
        if (input) input.classList.toggle("is-invalid", Boolean(key));
        if (errEl) errEl.textContent = key ? t(key) : "";
      });
    });
  }

  async function renderItemCards() {
    if (!itemsWrap) return;
    const hasPhoto = !isEditMode && Boolean(draft?.imageId);

    const farms = await Promise.all(
      items.map((item) => getFarmById(account.id, item.farmId)),
    );
    itemsWrap.innerHTML = items
      .map((item, idx) => {
        const p = `fe-${idx}`;
        const farm = farms[idx];
        const cropLabel = getCropDisplayName({ crop_id: item.cropId, produce_name: item.cropName }, t);
        const catLabel = getCategoryDisplayName(item.categoryId, t);

        return `
          <article class="kc-sp-item-card" data-est-index="${idx}">
            <div class="kc-sp-item-head">
              <div>
                <h2 class="kc-sp-item-title">${farm?.name ?? ""} — ${cropLabel}</h2>
                <p class="kc-sp-item-sub">${t("produceDetails.categoryLabel")}: ${catLabel}</p>
              </div>
              <span class="kc-f-pill kc-f-pill-estimate">${t("farmerPortal.estimation.preHarvestTag")}</span>
            </div>

            <div class="kc-form-grid kc-form-grid-2">
              <div class="kc-field">
                <label class="kc-label" for="${p}-farmId">${t("farmerPortal.farms.farmLabel")}</label>
                <select id="${p}-farmId" class="kc-select">
                  ${farms
                    .map((f) => `<option value="${f.id}" ${f.id === item.farmId ? "selected" : ""}>${f.name}</option>`)
                    .join("")}
                </select>
                <span id="${p}-farmId-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-variety">
                  <span>${t("farmerPortal.estimation.varietyLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <input id="${p}-variety" type="text" class="kc-input" value="${item.variety}" placeholder="${t("farmerPortal.estimation.varietyPlaceholder")}" />
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-estimatedTotalQuantity">
                  <span>${t("farmerPortal.estimation.estimatedTotalLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <input id="${p}-estimatedTotalQuantity" type="number" step="0.01" min="0.01" class="kc-input" value="${item.estimatedTotalQuantity}" placeholder="e.g., 2000" />
                <span id="${p}-estimatedTotalQuantity-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-unit">
                  <span>${t("produceDetails.unitLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <select id="${p}-unit" class="kc-select">
                  ${FARMER_QUANTITY_UNITS.map(
                    (u) => `<option value="${u}" ${item.unit === u ? "selected" : ""}>${getUnitDisplayName(u, t)}</option>`,
                  ).join("")}
                </select>
                <span id="${p}-unit-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <span class="kc-label">
                  <span>${t("farmerPortal.estimation.gradesHeading")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </span>
                <div class="kc-f-grade-grid">
                  ${item.estimatedGrades
                    .map(
                      (g) => `
                    <div class="kc-field">
                      <label class="kc-label" for="${p}-grade-${g.gradeId}">${getGradeDisplayName(g.gradeId, t)}</label>
                      <input id="${p}-grade-${g.gradeId}" type="number" step="0.01" min="0" class="kc-input" value="${g.quantity}" placeholder="0" />
                    </div>
                  `,
                    )
                    .join("")}
                </div>
                <div id="${p}-grade-meter" class="kc-f-grade-summary"></div>
                <span id="${p}-estimatedGrades-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-expectedHarvestDate">
                  <span>${t("farmerPortal.farms.expectedHarvestLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <input id="${p}-expectedHarvestDate" type="date" class="kc-input" value="${item.expectedHarvestDate}" />
                <span id="${p}-expectedHarvestDate-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-expectedHarvestEndDate">
                  <span>${t("farmerPortal.estimation.harvestEndDateLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <input id="${p}-expectedHarvestEndDate" type="date" class="kc-input" value="${item.expectedHarvestEndDate}" />
                <span id="${p}-expectedHarvestEndDate-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-cropCondition">
                  <span>${t("farmerPortal.estimation.conditionLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </label>
                <select id="${p}-cropCondition" class="kc-select">
                  ${CROP_CONDITIONS.map(
                    (c) => `<option value="${c}" ${item.cropCondition === c ? "selected" : ""}>${t(`farmerPortal.conditions.${c}`)}</option>`,
                  ).join("")}
                </select>
                <span id="${p}-cropCondition-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field">
                <label class="kc-label" for="${p}-expectedPricePerKg">
                  <span>${t("produceDetails.pricePerKgLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <input id="${p}-expectedPricePerKg" type="number" step="0.5" min="0" class="kc-input" value="${item.expectedPricePerKg}" placeholder="${t("produceDetails.pricePerKgPlaceholder")}" />
                <span id="${p}-expectedPricePerKg-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <span class="kc-label">
                  <span>${t("farmerPortal.estimation.visibilityLabel")}</span>
                  <span class="kc-required-mark" aria-hidden="true">*</span>
                </span>
                <div class="kc-radio-group kc-radio-group-2" id="${p}-visibility">
                  ${VISIBILITY_OPTIONS.map(
                    (v) => `
                    <label class="kc-radio-card">
                      <input type="radio" name="${p}-visibility" value="${v}" ${item.visibility === v ? "checked" : ""} />
                      <span>${t(`farmerPortal.visibility.${v}`)}</span>
                    </label>
                  `,
                  ).join("")}
                </div>
                <span id="${p}-visibility-error" class="kc-field-error" role="status"></span>
              </div>

              <div class="kc-field kc-form-col-span-2">
                <label class="kc-label" for="${p}-notes">
                  <span>${t("farmerPortal.farms.notesLabel")}</span>
                  <span class="kc-optional-tag">${t("common.optional")}</span>
                </label>
                <textarea id="${p}-notes" class="kc-textarea" maxlength="400"></textarea>
              </div>

              ${
                hasPhoto
                  ? `
              <div class="kc-field kc-form-col-span-2">
                <label class="kc-radio-card" style="min-height: 46px;">
                  <input id="${p}-useUploadedImage" type="checkbox" ${item.useUploadedImage !== false ? "checked" : ""} />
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

    items.forEach((item, idx) => {
      const notesEl = document.getElementById(`fe-${idx}-notes`);
      if (notesEl) notesEl.value = item.notes ?? "";
      updateLiveGradeMeter(idx);
    });
  }

  updateHeaderTexts();
  await renderItemCards();

  const form = document.getElementById("kc-fe-form");
  form?.addEventListener("input", async () => {
    await syncFromDom();
  });
  form?.addEventListener("change", async () => {
    await syncFromDom();
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    await syncFromDom();
    showBanner(errorBanner, "error", "");

    const nextErrs = {};
    let allValid = true;
    items.forEach((item, idx) => {
      const res = validateEstimateInput(item);
      if (!res.valid) {
        allValid = false;
        nextErrs[idx] = res.errors;
      }
    });

    lastErrorsMap = nextErrs;
    applyErrors(nextErrs);

    if (!allValid) {
      showBanner(errorBanner, "error", t("validation.fixErrors"));
      return;
    }

    if (isEditMode) {
      const res = await updateFarmerEstimate(account.id, editId, items[0]);
      if (!res.ok) {
        showBanner(errorBanner, "error", t(res.errorKey || "validation.fixErrors"));
        return;
      }
      window.location.href = "./my-produce.html";
      return;
    }

    draft.items = items;
    const saved = await saveFarmerSellDraft(account.id, draft);
    if (!saved.ok) {
      showBanner(errorBanner, "error", t(saved.errorKey || "errors.backendUnavailable"));
      return;
    }
    window.location.href = "./review-submit.html";
  });
}

runPreHarvestEstimation();
