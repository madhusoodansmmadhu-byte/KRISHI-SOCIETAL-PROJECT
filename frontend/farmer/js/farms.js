/**
 * Controller for My Farms (`my-farms.html`), Add Farm (`add-farm.html`),
 * Edit Farm (`edit-farm.html`), and Farm Details (`farm-details.html`).
 */

import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  CULTIVATION_SEASONS,
  FARM_AREA_UNITS,
  FARM_MANAGEMENT_TYPES,
  PRODUCE_CATEGORIES,
  findCropById,
  formatNumber,
  getCategoryDisplayName,
  getCropDisplayName,
  getCropsByCategory,
  validateProduceImageFile,
} from "./farmer-catalogue.js";
import {
  createFarm,
  createFarmerImageObjectUrl,
  deleteFarmSafely,
  deleteFarmerImageBlob,
  getFarmById,
  getFarmsForAccount,
  saveFarmerImageBlob,
  updateFarm,
} from "./farm-storage.js";
import {
  getEstimatesForAccount,
  hasActiveFarmDependencies,
} from "./farmer-produce-storage.js";
import {
  formatFarmerDate,
  initFarmerPage,
  releaseAllFarmerObjectUrls,
  t,
  trackFarmerObjectUrl,
} from "./farmer-shared.js";

/* ---------------- My Farms List View ---------------- */

async function initMyFarmsList() {
  let pendingDeleteFarmId = null;

  const active = await initFarmerPage({
    activeNav: "farms",
    onLanguageUpdated: () => renderFarmsList(),
  });
  if (!active) return;

  const { account } = active;
  const searchInput = document.getElementById("kc-farm-search");
  const listContainer = document.getElementById("kc-farms-list");
  const feedbackEl = document.getElementById("kc-farms-feedback");

  async function renderFarmsList() {
    if (!listContainer) return;
    releaseAllFarmerObjectUrls();

    const state = await getFarmsForAccount(account.id);
    if (!state.ok) {
      showBanner(feedbackEl, "error", t(state.errorKey || "errors.backendUnavailable"));
      return;
    }

    const allEstimates = (await getEstimatesForAccount(account.id)).estimates;
    const query = String(searchInput?.value ?? "").trim().toLowerCase();
    const lang = getCurrentLanguage();

    const filtered = state.farms.filter((farm) => {
      if (!query) return true;
      const cropText = (farm.crops ?? [])
        .map((cId) => getCropDisplayName(cId, t).toLowerCase())
        .join(" ");
      const haystack = [
        farm.name,
        farm.farmCode,
        farm.location?.village,
        farm.location?.taluk,
        farm.location?.district,
        farm.location?.state,
        cropText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    if (state.farms.length === 0) {
      listContainer.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("farmerPortal.farms.emptyTitle")}</strong></p>
          <p>${t("farmerPortal.farms.emptyDesc")}</p>
          <a href="./add-farm.html" class="kc-btn kc-btn-primary">${t("farmerPortal.farms.addButton")}</a>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      listContainer.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("farmerPortal.farms.noSearchMatches")}</strong></p>
        </div>
      `;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "kc-f-cards-grid";

    for (const farm of filtered) {
      const farmEstimates = allEstimates.filter((e) => e.farmId === farm.id);
      const cropLabels = (farm.crops ?? []).map((id) => getCropDisplayName(id, t)).join(", ");
      const locationText = [
        farm.location?.village,
        farm.location?.taluk,
        farm.location?.district,
        farm.location?.state,
      ]
        .filter(Boolean)
        .join(", ");

      const card = document.createElement("article");
      card.className = "kc-produce-card";
      card.innerHTML = `
        <div class="kc-produce-card-top">
          <div class="kc-produce-thumb-slot"></div>
          <div style="min-width: 0; flex: 1;">
            <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
              <h2 class="kc-sp-item-title"></h2>
              <span class="kc-badge"></span>
            </div>
            <p class="kc-sp-item-sub"></p>
          </div>
        </div>

        <dl class="kc-review-dl">
          <div class="kc-review-row">
            <dt>${t("farmerPortal.farms.areaLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("farmerPortal.farms.managementLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("farmerPortal.farms.cropsLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("farmerPortal.farms.expectedHarvestLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("farmerPortal.farms.produceCountLabel")}</dt>
            <dd></dd>
          </div>
        </dl>

        <div class="kc-produce-card-actions">
          <a href="./farm-details.html?id=${encodeURIComponent(farm.id)}" class="kc-btn kc-btn-primary">
            <span>${t("farmerPortal.farms.viewDetailsButton")}</span>
          </a>
          <a href="./edit-farm.html?id=${encodeURIComponent(farm.id)}" class="kc-btn kc-btn-secondary">
            <span>${t("common.edit")}</span>
          </a>
          <button type="button" class="kc-btn kc-btn-danger-outline" data-delete-farm="${farm.id}">
            <span>${t("myProduce.deleteButton")}</span>
          </button>
        </div>
      `;

      card.querySelector(".kc-sp-item-title").textContent = farm.name;
      card.querySelector(".kc-badge").textContent = farm.farmCode;
      card.querySelector(".kc-sp-item-sub").textContent = locationText;

      const dds = card.querySelectorAll("dd");
      dds[0].textContent = `${formatNumber(farm.area)} ${t(`registration.step3.units.${farm.areaUnit}`)}`;
      dds[1].textContent = t(`farmerPortal.farms.managementTypes.${farm.managementType}`);
      dds[2].textContent = cropLabels || t("review.notProvided");
      dds[3].textContent = farm.expectedHarvestDate
        ? formatFarmerDate(farm.expectedHarvestDate, lang)
        : t("review.notProvided");
      dds[4].textContent = String(farmEstimates.length);

      const thumbSlot = card.querySelector(".kc-produce-thumb-slot");
      if (farm.imageId) {
        const imgRes = await createFarmerImageObjectUrl(farm.imageId);
        if (imgRes.ok && imgRes.url) {
          trackFarmerObjectUrl(imgRes.url);
          const img = document.createElement("img");
          img.className = "kc-produce-thumb";
          img.src = imgRes.url;
          img.alt = farm.name;
          thumbSlot.appendChild(img);
        } else {
          thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("farm")}</div>`;
        }
      } else {
        thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("farm")}</div>`;
      }

      if (pendingDeleteFarmId === farm.id) {
        const confirmBox = document.createElement("div");
        confirmBox.className = "kc-inline-confirm";
        confirmBox.setAttribute("role", "alertdialog");
        confirmBox.innerHTML = `
          <p>${t("farmerPortal.farms.confirmDeletePrompt")}</p>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <button type="button" class="kc-btn kc-btn-danger-outline" data-confirm-delete-farm="${farm.id}">${t("myProduce.confirmDeleteYes")}</button>
            <button type="button" class="kc-btn kc-btn-secondary" data-cancel-delete-farm="true">${t("myProduce.confirmDeleteCancel")}</button>
          </div>
        `;
        card.appendChild(confirmBox);
      }

      grid.appendChild(card);
    }

    listContainer.innerHTML = "";
    listContainer.appendChild(grid);
  }

  searchInput?.addEventListener("input", () => {
    renderFarmsList();
  });

  listContainer?.addEventListener("click", async (event) => {
    const delBtn = event.target.closest("[data-delete-farm]");
    if (delBtn) {
      pendingDeleteFarmId = delBtn.getAttribute("data-delete-farm");
      showBanner(feedbackEl, "error", "");
      await renderFarmsList();
      return;
    }

    const cancelBtn = event.target.closest("[data-cancel-delete-farm]");
    if (cancelBtn) {
      pendingDeleteFarmId = null;
      await renderFarmsList();
      return;
    }

    const confirmBtn = event.target.closest("[data-confirm-delete-farm]");
    if (confirmBtn) {
      const targetId = confirmBtn.getAttribute("data-confirm-delete-farm");
      const res = await deleteFarmSafely(account.id, targetId, (fId) =>
        hasActiveFarmDependencies(account.id, fId),
      );
      pendingDeleteFarmId = null;
      if (!res.ok) {
        showBanner(feedbackEl, "error", t(res.errorKey || "farmerPortal.farms.errors.hasActiveDependencies"));
      } else {
        showBanner(feedbackEl, "success", t("farmerPortal.farms.deleteSuccess"));
      }
      await renderFarmsList();
    }
  });

  await renderFarmsList();
}

/* ---------------- Add / Edit Farm Form ---------------- */

async function initFarmForm(mode) {
  const isEdit = mode === "edit";
  const params = new URLSearchParams(window.location.search);
  const editFarmId = params.get("id");

  let existingFarm = null;
  let selectedCropIds = new Set();
  let activeCategoryId = PRODUCE_CATEGORIES[0].id;
  let currentImageId = null;
  let pendingPhotoFile = null;
  let capturedCoords = { lat: null, lng: null, confirmedAt: "" };
  let lastErrors = {};

  const active = await initFarmerPage({
    activeNav: "farms",
    onLanguageUpdated: () => {
      renderSelectOptions();
      renderCropSelector();
      renderSelectedCropPills();
      renderGpsStatus();
      applyFormErrors(lastErrors);
    },
  });
  if (!active) return;

  const { account } = active;
  if (isEdit) {
    existingFarm = await getFarmById(account.id, editFarmId);
    if (!existingFarm) {
      window.location.href = "./my-farms.html";
      return;
    }
    selectedCropIds = new Set(existingFarm.crops ?? []);
    currentImageId = existingFarm.imageId ?? null;
    if (
      existingFarm.location?.lat !== null &&
      existingFarm.location?.lat !== undefined &&
      String(existingFarm.location?.lat).trim() !== "" &&
      existingFarm.location?.lng !== null &&
      existingFarm.location?.lng !== undefined &&
      String(existingFarm.location?.lng).trim() !== "" &&
      Number.isFinite(Number(existingFarm.location?.lat)) &&
      Number.isFinite(Number(existingFarm.location?.lng))
    ) {
      capturedCoords = {
        lat: Number(existingFarm.location.lat),
        lng: Number(existingFarm.location.lng),
        confirmedAt: existingFarm.location.gpsConfirmedAt || existingFarm.updatedAt || "",
      };
    }
  }

  const form = document.getElementById("kc-farm-form");
  const errorBanner = document.getElementById("kc-farm-form-error");
  const photoInput = document.getElementById("kc-farm-photo-input");
  const photoPreviewWrap = document.getElementById("kc-farm-photo-preview-wrap");
  const photoPreviewImg = document.getElementById("kc-farm-photo-preview");
  const removePhotoBtn = document.getElementById("kc-farm-remove-photo");
  const gpsBtn = document.getElementById("kc-farm-gps-btn");
  const gpsClearBtn = document.getElementById("kc-farm-gps-clear");
  const gpsReadout = document.getElementById("kc-farm-gps-readout");
  const gpsConfirmWrap = document.getElementById("kc-farm-gps-confirm-wrap");
  const gpsConfirmCheckbox = document.getElementById("farm-gps-confirmed");
  const gpsErrorEl = document.getElementById("farm-gps-error");

  function renderGpsStatus() {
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

  function renderSelectOptions() {
    const unitSel = document.getElementById("farm-areaUnit");
    const mgmtSel = document.getElementById("farm-managementType");
    const seasonSel = document.getElementById("farm-season");

    const curUnit = unitSel.value || existingFarm?.areaUnit || "acre";
    const curMgmt = mgmtSel.value || existingFarm?.managementType || "owned";
    const curSeason = seasonSel.value || existingFarm?.season || "kharif";

    unitSel.innerHTML = FARM_AREA_UNITS.map(
      (u) => `<option value="${u}" ${u === curUnit ? "selected" : ""}>${t(`registration.step3.units.${u}`)}</option>`,
    ).join("");
    mgmtSel.innerHTML = FARM_MANAGEMENT_TYPES.map(
      (m) => `<option value="${m}" ${m === curMgmt ? "selected" : ""}>${t(`farmerPortal.farms.managementTypes.${m}`)}</option>`,
    ).join("");
    seasonSel.innerHTML = CULTIVATION_SEASONS.map(
      (s) => `<option value="${s}" ${s === curSeason ? "selected" : ""}>${t(`farmerPortal.farms.seasons.${s}`)}</option>`,
    ).join("");
  }

  function renderCropSelector() {
    const catWrap = document.getElementById("kc-farm-crop-cats");
    const cropWrap = document.getElementById("kc-farm-crop-list");
    if (!catWrap || !cropWrap) return;

    catWrap.innerHTML = PRODUCE_CATEGORIES.map(
      (cat) => `
      <button type="button" class="kc-sp-cat-btn" data-farm-cat="${cat.id}" aria-pressed="${cat.id === activeCategoryId}">
        <span>${getCategoryDisplayName(cat.id, t)}</span>
      </button>
    `,
    ).join("");

    const crops = getCropsByCategory(activeCategoryId);
    cropWrap.innerHTML = crops
      .map((crop) => {
        const selected = selectedCropIds.has(crop.crop_id);
        return `
          <button type="button" class="kc-sp-crop-chip ${selected ? "is-selected" : ""}" data-farm-crop="${crop.crop_id}" aria-pressed="${selected}">
            <span>${getCropDisplayName(crop, t)}</span>
            <span aria-hidden="true">${selected ? "✓" : "+"}</span>
          </button>
        `;
      })
      .join("");
  }

  function renderSelectedCropPills() {
    const pillsEl = document.getElementById("kc-farm-selected-crops");
    if (!pillsEl) return;
    if (selectedCropIds.size === 0) {
      pillsEl.innerHTML = `<span class="kc-page-subtitle">${t("sellProduce.noneSelected")}</span>`;
      return;
    }
    pillsEl.innerHTML = [...selectedCropIds]
      .map((cropId) => {
        const crop = findCropById(cropId);
        if (!crop) return "";
        return `
          <span class="kc-sp-selected-pill">
            <span>${getCropDisplayName(crop, t)}</span>
            <button type="button" class="kc-sp-pill-remove" data-remove-farm-crop="${cropId}" aria-label="${t("common.remove")}">×</button>
          </span>
        `;
      })
      .join("");
  }

  function applyFormErrors(errors) {
    const fields = [
      "name",
      "area",
      "areaUnit",
      "managementType",
      "village",
      "taluk",
      "district",
      "state",
      "pinCode",
      "crops",
      "expectedHarvestDate",
    ];
    fields.forEach((f) => {
      const input = document.getElementById(`farm-${f}`);
      const errEl = document.getElementById(`farm-${f}-error`);
      const key = errors?.[f];
      if (input) input.classList.toggle("is-invalid", Boolean(key));
      if (errEl) errEl.textContent = key ? t(key) : "";
    });
  }

  renderSelectOptions();
  renderCropSelector();
  renderSelectedCropPills();
  renderGpsStatus();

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
        renderGpsStatus();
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
    renderGpsStatus();
  });

  if (existingFarm) {
    document.getElementById("farm-name").value = existingFarm.name ?? "";
    document.getElementById("farm-farmCode").value = existingFarm.farmCode ?? "";
    document.getElementById("farm-area").value = existingFarm.area ?? "";
    document.getElementById("farm-village").value = existingFarm.location?.village ?? "";
    document.getElementById("farm-taluk").value = existingFarm.location?.taluk ?? "";
    document.getElementById("farm-district").value = existingFarm.location?.district ?? "";
    document.getElementById("farm-state").value = existingFarm.location?.state ?? "";
    document.getElementById("farm-pinCode").value = existingFarm.location?.pinCode ?? "";
    document.getElementById("farm-sowingDate").value = existingFarm.sowingDate ?? "";
    document.getElementById("farm-expectedHarvestDate").value = existingFarm.expectedHarvestDate ?? "";
    document.getElementById("farm-notes").value = existingFarm.notes ?? "";

    if (existingFarm.imageId) {
      const imgRes = await createFarmerImageObjectUrl(existingFarm.imageId);
      if (imgRes.ok && imgRes.url) {
        trackFarmerObjectUrl(imgRes.url);
        photoPreviewImg.src = imgRes.url;
        photoPreviewWrap.hidden = false;
      }
    }
  } else {
    // Pre-fill district/state convenience from Farmer registration profile if present
    document.getElementById("farm-taluk").value = account.address?.taluk ?? "";
    document.getElementById("farm-district").value = account.address?.district ?? "";
    document.getElementById("farm-state").value = account.address?.state ?? "";
    document.getElementById("farm-pinCode").value = account.address?.pinCode ?? "";
  }

  document.getElementById("kc-farm-crop-cats")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-farm-cat]");
    if (!btn) return;
    activeCategoryId = btn.getAttribute("data-farm-cat");
    renderCropSelector();
  });

  document.getElementById("kc-farm-crop-list")?.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-farm-crop]");
    if (!chip) return;
    const id = chip.getAttribute("data-farm-crop");
    if (selectedCropIds.has(id)) selectedCropIds.delete(id);
    else selectedCropIds.add(id);
    renderCropSelector();
    renderSelectedCropPills();
  });

  document.getElementById("kc-farm-selected-crops")?.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove-farm-crop]");
    if (!rm) return;
    selectedCropIds.delete(rm.getAttribute("data-remove-farm-crop"));
    renderCropSelector();
    renderSelectedCropPills();
  });

  photoInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    showBanner(errorBanner, "error", "");
    const check = validateProduceImageFile(file);
    if (!check.valid) {
      showBanner(errorBanner, "error", t(check.errorKey));
      return;
    }
    if (isEdit) {
      const saved = await saveFarmerImageBlob(file, {
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        farmId: editFarmId,
      });
      if (!saved.ok) {
        showBanner(errorBanner, "error", t(saved.errorKey));
        return;
      }
      currentImageId = saved.imageId;
    } else {
      pendingPhotoFile = file;
      currentImageId = null;
      releaseAllFarmerObjectUrls();
      const url = URL.createObjectURL(file);
      trackFarmerObjectUrl(url);
      photoPreviewImg.src = url;
      photoPreviewWrap.hidden = false;
      return;
    }
    releaseAllFarmerObjectUrls();
    const imgRes = await createFarmerImageObjectUrl(currentImageId);
    if (imgRes.ok && imgRes.url) {
      trackFarmerObjectUrl(imgRes.url);
      photoPreviewImg.src = imgRes.url;
      photoPreviewWrap.hidden = false;
    }
  });

  removePhotoBtn?.addEventListener("click", async () => {
    releaseAllFarmerObjectUrls();
    if (currentImageId && (!isEdit || currentImageId !== existingFarm?.imageId)) {
      await deleteFarmerImageBlob(currentImageId);
    }
    pendingPhotoFile = null;
    currentImageId = null;
    photoPreviewImg.removeAttribute("src");
    photoPreviewWrap.hidden = true;
    if (photoInput) photoInput.value = "";
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showBanner(errorBanner, "error", "");
    if (gpsErrorEl) gpsErrorEl.textContent = "";

    const hasCaptured = capturedCoords.lat !== null && capturedCoords.lng !== null;
    if (hasCaptured && gpsConfirmCheckbox && !gpsConfirmCheckbox.checked) {
      if (gpsErrorEl) gpsErrorEl.textContent = t("farmerPortal.farms.gpsConfirmRequired");
      showBanner(errorBanner, "error", t("validation.fixErrors"));
      return;
    }

    const payload = {
      name: document.getElementById("farm-name").value,
      farmCode: document.getElementById("farm-farmCode").value,
      area: document.getElementById("farm-area").value,
      areaUnit: document.getElementById("farm-areaUnit").value,
      managementType: document.getElementById("farm-managementType").value,
      location: {
        village: document.getElementById("farm-village").value,
        taluk: document.getElementById("farm-taluk").value,
        district: document.getElementById("farm-district").value,
        state: document.getElementById("farm-state").value,
        pinCode: document.getElementById("farm-pinCode").value,
        lat: hasCaptured ? capturedCoords.lat : null,
        lng: hasCaptured ? capturedCoords.lng : null,
        gpsConfirmedAt: hasCaptured ? capturedCoords.confirmedAt || new Date().toISOString() : "",
      },
      crops: [...selectedCropIds],
      season: document.getElementById("farm-season").value,
      sowingDate: document.getElementById("farm-sowingDate").value,
      expectedHarvestDate: document.getElementById("farm-expectedHarvestDate").value,
      imageId: currentImageId,
      notes: document.getElementById("farm-notes").value,
    };

    let result = isEdit
      ? await updateFarm(account.id, editFarmId, payload)
      : await createFarm(account.id, payload);

    if (!result.ok) {
      lastErrors = result.errors ?? {};
      applyFormErrors(lastErrors);
      showBanner(errorBanner, "error", t(result.errorKey || "validation.fixErrors"));
      return;
    }

    if (!isEdit && pendingPhotoFile) {
      const saved = await saveFarmerImageBlob(pendingPhotoFile, {
        fileName: pendingPhotoFile.name,
        mimeType: pendingPhotoFile.type,
        size: pendingPhotoFile.size,
        farmId: result.farm.id,
      });
      if (!saved.ok) {
        showBanner(errorBanner, "error", t(saved.errorKey));
        return;
      }
      result = await updateFarm(account.id, result.farm.id, {
        ...payload,
        imageId: saved.imageId,
      });
      if (!result.ok) {
        showBanner(errorBanner, "error", t(result.errorKey || "validation.fixErrors"));
        return;
      }
    }

    if (isEdit && existingFarm?.imageId && existingFarm.imageId !== currentImageId) {
      await deleteFarmerImageBlob(existingFarm.imageId);
    }

    window.location.href = `./farm-details.html?id=${encodeURIComponent(result.farm.id)}`;
  });
}

/* ---------------- Farm Details View ---------------- */

async function initFarmDetails() {
  const params = new URLSearchParams(window.location.search);
  const farmId = params.get("id");

  const active = await initFarmerPage({
    activeNav: "farms",
    onLanguageUpdated: () => renderDetails(),
  });
  if (!active) return;

  const { account } = active;
  const farm = await getFarmById(account.id, farmId);
  if (!farm) {
    window.location.href = "./my-farms.html";
    return;
  }

  async function renderDetails() {
    releaseAllFarmerObjectUrls();
    const lang = getCurrentLanguage();
    document.getElementById("fd-name").textContent = farm.name;
    document.getElementById("fd-code").textContent = farm.farmCode;
    document.getElementById("fd-edit-link").href = `./edit-farm.html?id=${encodeURIComponent(farm.id)}`;
    document.getElementById("fd-sell-link").href = `./sell-produce.html?farmId=${encodeURIComponent(farm.id)}`;

    const imgWrap = document.getElementById("fd-photo-wrap");
    const imgEl = document.getElementById("fd-photo-img");
    if (farm.imageId) {
      const imgRes = await createFarmerImageObjectUrl(farm.imageId);
      if (imgRes.ok && imgRes.url) {
        trackFarmerObjectUrl(imgRes.url);
        imgEl.src = imgRes.url;
        imgWrap.hidden = false;
      } else {
        imgWrap.hidden = true;
      }
    } else {
      imgWrap.hidden = true;
    }

    const locText = [
      farm.location?.village,
      farm.location?.taluk,
      farm.location?.district,
      farm.location?.state,
      farm.location?.pinCode,
    ]
      .filter(Boolean)
      .join(", ");

    const dl = document.getElementById("fd-details-dl");
    const hasGps =
      farm.location?.lat !== null &&
      farm.location?.lat !== undefined &&
      String(farm.location?.lat).trim() !== "" &&
      farm.location?.lng !== null &&
      farm.location?.lng !== undefined &&
      String(farm.location?.lng).trim() !== "" &&
      Number.isFinite(Number(farm.location?.lat)) &&
      Number.isFinite(Number(farm.location?.lng));
    const gpsText = hasGps
      ? `${Number(farm.location.lat).toFixed(5)}, ${Number(farm.location.lng).toFixed(5)}`
      : t("review.notProvided");

    const rows = [
      [t("farmerPortal.farms.locationLabel"), locText],
      [t("farmerPortal.farms.gpsHeading"), gpsText],
      [t("farmerPortal.farms.areaLabel"), `${formatNumber(farm.area)} ${t(`registration.step3.units.${farm.areaUnit}`)}`],
      [t("farmerPortal.farms.managementLabel"), t(`farmerPortal.farms.managementTypes.${farm.managementType}`)],
      [t("farmerPortal.farms.seasonLabel"), t(`farmerPortal.farms.seasons.${farm.season || "kharif"}`)],
      [t("farmerPortal.farms.sowingDateLabel"), farm.sowingDate ? formatFarmerDate(farm.sowingDate, lang) : t("review.notProvided")],
      [t("farmerPortal.farms.expectedHarvestLabel"), farm.expectedHarvestDate ? formatFarmerDate(farm.expectedHarvestDate, lang) : t("review.notProvided")],
      [t("farmerPortal.farms.cropsLabel"), (farm.crops ?? []).map((id) => getCropDisplayName(id, t)).join(", ") || t("review.notProvided")],
      [t("farmerPortal.farms.notesLabel"), farm.notes?.trim() ? farm.notes.trim() : t("review.notProvided")],
    ];
    dl.innerHTML = rows.map(() => `<div class="kc-review-row"><dt></dt><dd></dd></div>`).join("");
    const nodes = dl.querySelectorAll(".kc-review-row");
    rows.forEach(([label, val], idx) => {
      nodes[idx].querySelector("dt").textContent = label;
      nodes[idx].querySelector("dd").textContent = val;
    });

    const produceWrap = document.getElementById("fd-produce-list");
    const farmEstimates = (await getEstimatesForAccount(account.id)).estimates.filter(
      (e) => e.farmId === farm.id,
    );
    if (farmEstimates.length === 0) {
      produceWrap.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.farms.noProduceYet")}</p>`;
    } else {
      produceWrap.innerHTML = `
        <ul class="kc-f-list">
          ${farmEstimates
            .map(
              (est) => `
            <li class="kc-f-list-item">
              <div>
                <strong>${getCropDisplayName({ crop_id: est.cropId, produce_name: est.cropName }, t)}</strong>
                <div class="kc-f-stat-sub">
                  ${t("farmerPortal.estimation.estimatedTotalLabel")}: ${formatNumber(est.estimatedTotalQuantity)} ${t(`farmerPortal.units.${est.unit}`)}
                  ${est.actualHarvestedQuantity > 0 ? ` | ${t("farmerPortal.harvest.actualTotalLabel")}: ${formatNumber(est.actualHarvestedQuantity)} ${t(`farmerPortal.units.${est.unit}`)}` : ""}
                </div>
              </div>
              <div class="kc-f-badge-row">
                <span class="kc-f-pill ${est.actualHarvestedQuantity > 0 ? "kc-f-pill-confirmed" : "kc-f-pill-estimate"}">
                  ${t(`farmerPortal.harvestStatuses.${est.harvestStatus}`)}
                </span>
                <a href="./harvest-management.html?id=${encodeURIComponent(est.id)}" class="kc-btn kc-btn-secondary" style="min-height: 36px; padding: 0.35rem 0.75rem; font-size: 0.85rem;">
                  ${t("farmerPortal.nav.harvest")}
                </a>
              </div>
            </li>
          `,
            )
            .join("")}
        </ul>
      `;
    }
  }

  await renderDetails();
}

const pageType = document.body.dataset.farmPage;
if (pageType === "list") initMyFarmsList();
else if (pageType === "add") initFarmForm("add");
else if (pageType === "edit") initFarmForm("edit");
else if (pageType === "details") initFarmDetails();
