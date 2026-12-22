import { apiUploadFormData } from "../../shared/js/services/api-client.js";
import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import {
  PRODUCE_CATEGORIES,
  findCropById,
  formatNumber,
  getCategoryDisplayName,
  getCropDisplayName,
  searchCrops,
  validateProduceImageFile,
} from "./farmer-catalogue.js";
import {
  createFarmerImageObjectUrl,
  deleteFarmerImageBlob,
  getFarmById,
  getFarmerImageRecord,
  getFarmsForAccount,
  saveFarmerImageBlob,
} from "./farm-storage.js";
import {
  getFarmerSellDraft,
  saveFarmerSellDraft,
} from "./farmer-produce-storage.js";
import {
  initFarmerPage,
  mapFarmerApiErrorKey,
  releaseAllFarmerObjectUrls,
  t,
  trackFarmerObjectUrl,
} from "./farmer-shared.js";

async function runFarmerSellProduce() {
  const params = new URLSearchParams(window.location.search);
  const preselectedFarmId = params.get("farmId");

  let farms = [];
  let selectedFarmIds = new Set();
  let activeCategoryId = PRODUCE_CATEGORIES[0].id;
  let manualEntries = [];
  let lastTrigger = "gallery";
  let isIdentifying = false;
  let activeFile = null;
  let draft = null;

  const active = await initFarmerPage({
    activeNav: "sell",
    onLanguageUpdated: async () => {
      renderFarmsSelector();
      renderTargetFarmSelect();
      renderManualCategories();
      renderManualCrops();
      await renderSelectedPills();
      renderPhotoMeta();
    },
  });
  if (!active) return;

  const { account } = active;
  const farmsResult = await getFarmsForAccount(account.id);
  farms = farmsResult.farms;

  draft = (await getFarmerSellDraft(account.id)) ?? {
    accountId: account.id,
    selectedFarmIds: [],
    mode: "photo",
    imageId: null,
    imageName: "",
    imageMimeType: "",
    imageSize: 0,
    items: [],
  };

  // Initialize selected farms cleanly
  const validFarmIds = new Set(farms.map((f) => f.id));
  for (const id of draft.selectedFarmIds ?? []) {
    if (validFarmIds.has(id)) selectedFarmIds.add(id);
  }
  if (preselectedFarmId && validFarmIds.has(preselectedFarmId)) {
    selectedFarmIds.add(preselectedFarmId);
  }
  if (selectedFarmIds.size === 0 && farms.length === 1) {
    selectedFarmIds.add(farms[0].id);
  }

  manualEntries = (draft.items ?? [])
    .filter((item) => item.source === "manual" && validFarmIds.has(item.farmId))
    .map((item) => ({ ...item }));

  const errorBanner = document.getElementById("kc-fs-error");
  const farmsContainer = document.getElementById("kc-fs-farms-container");
  const cropStage = document.getElementById("kc-fs-crop-stage");
  const cameraInput = document.getElementById("kc-fs-camera-input");
  const galleryInput = document.getElementById("kc-fs-gallery-input");
  const photoPanel = document.getElementById("kc-fs-photo-panel");
  const manualPanel = document.getElementById("kc-fs-manual-panel");
  const previewImg = document.getElementById("kc-fs-preview-img");
  const photoMeta = document.getElementById("kc-fs-photo-meta");
  const loadingEl = document.getElementById("kc-fs-ai-loading");
  const fallbackRow = document.getElementById("kc-fs-fallback-row");
  const targetFarmSel = document.getElementById("kc-fs-target-farm");
  const searchInput = document.getElementById("kc-fs-crop-search");
  const btnManualContinue = document.getElementById("kc-fs-manual-continue");
  const btnCamera = document.getElementById("kc-fs-btn-camera");
  const btnGallery = document.getElementById("kc-fs-btn-gallery");
  const btnManual = document.getElementById("kc-fs-btn-manual");
  const btnIdentifyAi = document.getElementById("kc-fs-identify-ai");
  const btnRetake = document.getElementById("kc-fs-retake");
  const btnRemovePhoto = document.getElementById("kc-fs-remove-photo");

  async function persistDraft() {
    draft.selectedFarmIds = [...selectedFarmIds];
    await saveFarmerSellDraft(account.id, draft);
  }

  function renderFarmsSelector() {
    if (!farmsContainer) return;
    if (farms.length === 0) {
      farmsContainer.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("farmerPortal.sell.noFarmsTitle")}</strong></p>
          <p>${t("farmerPortal.sell.noFarmsDesc")}</p>
          <a href="./add-farm.html" class="kc-btn kc-btn-primary">${t("farmerPortal.farms.addButton")}</a>
        </div>
      `;
      if (cropStage) cropStage.hidden = true;
      return;
    }

    if (cropStage) cropStage.hidden = false;
    farmsContainer.innerHTML = `
      <div class="kc-f-farm-check-grid">
        ${farms
          .map((farm) => {
            const checked = selectedFarmIds.has(farm.id);
            const loc = [farm.location?.village, farm.location?.district].filter(Boolean).join(", ");
            const cropsText = (farm.crops ?? []).map((id) => getCropDisplayName(id, t)).join(", ");
            return `
              <label class="kc-f-farm-check-card">
                <input type="checkbox" data-farm-check="${farm.id}" ${checked ? "checked" : ""} />
                <div>
                  <strong>${farm.name}</strong> (${formatNumber(farm.area)} ${t(`registration.step3.units.${farm.areaUnit}`)})
                  <div class="kc-f-stat-sub">${loc}</div>
                  <div class="kc-f-stat-sub">${t("farmerPortal.farms.cropsLabel")}: ${cropsText || t("review.notProvided")}</div>
                </div>
              </label>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderTargetFarmSelect() {
    if (!targetFarmSel) return;
    const pool = selectedFarmIds.size > 0
      ? farms.filter((f) => selectedFarmIds.has(f.id))
      : farms;
    const current = targetFarmSel.value;
    targetFarmSel.innerHTML = pool
      .map((f) => `<option value="${f.id}" ${f.id === current ? "selected" : ""}>${f.name}</option>`)
      .join("");
  }

  function setMethodHighlight(method) {
    btnCamera.classList.toggle("is-active", method === "camera");
    btnGallery.classList.toggle("is-active", method === "gallery");
    btnManual.classList.toggle("is-active", method === "manual");
  }

  function renderPhotoMeta() {
    if (!photoMeta) return;
    if (!draft.imageName) {
      photoMeta.textContent = "";
      return;
    }
    const kb = Math.max(1, Math.round((draft.imageSize || 0) / 1024));
    photoMeta.textContent = `${draft.imageName} (${kb} KB)`;
  }

  async function showPreviewFromImageId(imageId) {
    releaseAllFarmerObjectUrls();
    const res = await createFarmerImageObjectUrl(imageId);
    if (res.ok && res.url) {
      trackFarmerObjectUrl(res.url);
      previewImg.src = res.url;
      photoPanel.hidden = false;
      manualPanel.hidden = true;
      renderPhotoMeta();
    }
  }

  function renderManualCategories() {
    const catWrap = document.getElementById("kc-fs-categories");
    if (!catWrap) return;
    catWrap.innerHTML = PRODUCE_CATEGORIES.map(
      (cat) => `
      <button type="button" class="kc-sp-cat-btn" data-cat-id="${cat.id}" aria-pressed="${cat.id === activeCategoryId}">
        <span aria-hidden="true">${renderIcon(cat.icon, "kc-btn-icon")}</span>
        <span>${getCategoryDisplayName(cat.id, t)}</span>
      </button>
    `,
    ).join("");
  }

  function renderManualCrops() {
    const cropWrap = document.getElementById("kc-fs-crops");
    if (!cropWrap) return;
    const query = searchInput?.value ?? "";
    const crops = searchCrops(query, query.trim() ? "" : activeCategoryId, t);
    const activeFarmId = targetFarmSel?.value || [...selectedFarmIds][0] || "";

    if (crops.length === 0) {
      cropWrap.innerHTML = `<p class="kc-page-subtitle" style="grid-column: 1 / -1;">${t("sellProduce.noSearchMatches")}</p>`;
      return;
    }

    cropWrap.innerHTML = crops
      .map((crop) => {
        const alreadyInTargetFarm = manualEntries.some(
          (e) => e.farmId === activeFarmId && e.cropId === crop.crop_id,
        );
        return `
          <button type="button" class="kc-sp-crop-chip ${alreadyInTargetFarm ? "is-selected" : ""}" data-crop-id="${crop.crop_id}">
            <span>${getCropDisplayName(crop, t)}</span>
            <span aria-hidden="true">${alreadyInTargetFarm ? "✓" : "+"}</span>
          </button>
        `;
      })
      .join("");
  }

  async function renderSelectedPills() {
    const listEl = document.getElementById("kc-fs-selected-pills");
    if (!listEl) return;

    if (manualEntries.length === 0) {
      listEl.innerHTML = `<span class="kc-page-subtitle">${t("sellProduce.noneSelected")}</span>`;
      btnManualContinue.disabled = true;
      return;
    }

    btnManualContinue.disabled = false;
    const farms = await Promise.all(
      manualEntries.map((entry) => getFarmById(account.id, entry.farmId)),
    );
    listEl.innerHTML = manualEntries
      .map((entry, idx) => {
        const farm = farms[idx];
        const crop = findCropById(entry.cropId);
        const label = `${farm?.name ?? ""} — ${getCropDisplayName(crop ?? entry, t)}`;
        return `
          <span class="kc-sp-selected-pill">
            <span></span>
            <button type="button" class="kc-sp-pill-remove" data-remove-entry="${idx}" aria-label="${t("common.remove")}">×</button>
          </span>
        `;
      })
      .join("");

    const spans = listEl.querySelectorAll(".kc-sp-selected-pill > span");
    manualEntries.forEach((entry, idx) => {
      const farm = farms[idx];
      const crop = findCropById(entry.cropId);
      spans[idx].textContent = `${farm?.name ?? ""} — ${getCropDisplayName(crop ?? entry, t)}`;
    });
  }

  async function showManualMode() {
    setMethodHighlight("manual");
    photoPanel.hidden = true;
    manualPanel.hidden = false;
    renderTargetFarmSelect();
    renderManualCategories();
    renderManualCrops();
    await renderSelectedPills();
  }

  async function handleChosenFile(file, sourceKind) {
    showBanner(errorBanner, "error", "");
    fallbackRow.hidden = true;

    const validation = validateProduceImageFile(file);
    if (!validation.valid) {
      showBanner(errorBanner, "error", t(validation.errorKey));
      return;
    }

    const prevId = draft.imageId;
    const saved = await saveFarmerImageBlob(file, {
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
      farmId: selectedFarmIds.values().next().value,
    });
    if (!saved.ok) {
      showBanner(errorBanner, "error", t(saved.errorKey));
      return;
    }
    if (prevId && prevId !== saved.imageId) {
      await deleteFarmerImageBlob(prevId);
    }

    activeFile = file;
    draft = {
      ...draft,
      mode: "photo",
      imageId: saved.imageId,
      imageName: file.name,
      imageMimeType: file.type || "image/jpeg",
      imageSize: file.size,
    };
    await persistDraft();
    setMethodHighlight(sourceKind);
    await showPreviewFromImageId(saved.imageId);
  }

  renderFarmsSelector();
  renderTargetFarmSelect();

  if (draft.mode === "manual" || (manualEntries.length > 0 && !draft.imageId)) {
    await showManualMode();
  } else if (draft.imageId) {
    setMethodHighlight("gallery");
    await showPreviewFromImageId(draft.imageId);
  }

  farmsContainer?.addEventListener("change", async (e) => {
    const chk = e.target.closest("[data-farm-check]");
    if (!chk) return;
    const farmId = chk.getAttribute("data-farm-check");
    if (chk.checked) selectedFarmIds.add(farmId);
    else selectedFarmIds.delete(farmId);
    await persistDraft();
    renderTargetFarmSelect();
    renderManualCrops();
  });

  function ensureFarmSelected() {
    if (selectedFarmIds.size === 0) {
      showBanner(errorBanner, "error", t("farmerPortal.sell.errors.selectAtLeastOneFarm"));
      return false;
    }
    return true;
  }

  btnCamera?.addEventListener("click", () => {
    if (!ensureFarmSelected()) return;
    lastTrigger = "camera";
    setMethodHighlight("camera");
    showBanner(errorBanner, "error", "");
    try {
      cameraInput.value = "";
      cameraInput.click();
    } catch {
      showBanner(errorBanner, "error", t("sellProduce.errors.cameraUnavailable"));
    }
  });

  btnGallery?.addEventListener("click", () => {
    if (!ensureFarmSelected()) return;
    lastTrigger = "gallery";
    setMethodHighlight("gallery");
    showBanner(errorBanner, "error", "");
    galleryInput.value = "";
    galleryInput.click();
  });

  btnManual?.addEventListener("click", async () => {
    if (!ensureFarmSelected()) return;
    showBanner(errorBanner, "error", "");
    await showManualMode();
  });

  cameraInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (file) await handleChosenFile(file, "camera");
  });

  galleryInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (file) await handleChosenFile(file, "gallery");
  });

  btnRetake?.addEventListener("click", () => {
    if (lastTrigger === "camera") {
      cameraInput.value = "";
      cameraInput.click();
    } else {
      galleryInput.value = "";
      galleryInput.click();
    }
  });

  btnRemovePhoto?.addEventListener("click", async () => {
    releaseAllFarmerObjectUrls();
    const oldId = draft.imageId;
    activeFile = null;
    draft = {
      ...draft,
      imageId: null,
      imageName: "",
      imageMimeType: "",
      imageSize: 0,
      aiResult: null,
    };
    await persistDraft();
    if (oldId) await deleteFarmerImageBlob(oldId);
    previewImg.removeAttribute("src");
    photoPanel.hidden = true;
    fallbackRow.hidden = true;
    showBanner(errorBanner, "error", "");
  });

  btnIdentifyAi?.addEventListener("click", async () => {
    if (isIdentifying || !ensureFarmSelected()) return;
    showBanner(errorBanner, "error", "");
    fallbackRow.hidden = true;

    let uploadBlob = activeFile;
    if (!uploadBlob && draft.imageId) {
      const rec = await getFarmerImageRecord(draft.imageId);
      if (rec.ok && rec.record?.blob) uploadBlob = rec.record.blob;
    }
    if (!uploadBlob) {
      showBanner(errorBanner, "error", t("sellProduce.errors.noImageSelected"));
      return;
    }

    isIdentifying = true;
    loadingEl.hidden = false;
    btnIdentifyAi.disabled = true;
    btnRetake.disabled = true;
    btnRemovePhoto.disabled = true;

    try {
      const formData = new FormData();
      formData.append("image", uploadBlob, draft.imageName || "produce.jpg");

      const response = await apiUploadFormData("/produce/identify", formData, { timeoutMs: 30000 });
      const payload = response?.data ?? { items: [], uncertain_items: [], image_notes: "" };
      const defaultFarmId = [...selectedFarmIds][0];

      draft.mode = "photo";
      draft.aiResult = {
        uncertain_items: payload.uncertain_items ?? [],
        image_notes: payload.image_notes ?? "",
        empty: Boolean(payload.empty),
      };
      draft.items = (payload.items ?? []).map((item, idx) => ({
        tempId: `fitem_${Date.now()}_${idx}`,
        farmId: defaultFarmId,
        categoryId: item.category_id || "spices_other",
        cropId: item.crop_id || "",
        cropName: item.produce_name || "",
        confidence_level: item.confidence_level || "medium",
        confirmed: false,
        source: "gemini",
        useUploadedImage: true,
      }));
      await persistDraft();
      window.location.href = "./identify-produce.html";
    } catch (error) {
      const key = mapFarmerApiErrorKey(error?.code);
      showBanner(errorBanner, "error", t(key));
      fallbackRow.hidden = false;
    } finally {
      isIdentifying = false;
      loadingEl.hidden = true;
      btnIdentifyAi.disabled = false;
      btnRetake.disabled = false;
      btnRemovePhoto.disabled = false;
    }
  });

  document.getElementById("kc-fs-switch-manual")?.addEventListener("click", async () => {
    if (!ensureFarmSelected()) return;
    await showManualMode();
  });

  targetFarmSel?.addEventListener("change", () => {
    renderManualCrops();
  });

  document.getElementById("kc-fs-categories")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat-id]");
    if (!btn) return;
    activeCategoryId = btn.getAttribute("data-cat-id");
    renderManualCategories();
    renderManualCrops();
  });

  searchInput?.addEventListener("input", renderManualCrops);

  document.getElementById("kc-fs-crops")?.addEventListener("click", async (e) => {
    const chip = e.target.closest("[data-crop-id]");
    if (!chip || !ensureFarmSelected()) return;
    const cropId = chip.getAttribute("data-crop-id");
    const targetFarmId = targetFarmSel?.value || [...selectedFarmIds][0];
    const existingIdx = manualEntries.findIndex(
      (x) => x.farmId === targetFarmId && x.cropId === cropId,
    );
    if (existingIdx !== -1) {
      manualEntries.splice(existingIdx, 1);
    } else {
      const crop = findCropById(cropId);
      if (!crop) return;
      manualEntries.push({
        tempId: `fman_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        farmId: targetFarmId,
        categoryId: crop.category_id,
        cropId: crop.crop_id,
        cropName: crop.defaultName,
        confidence_level: "manual",
        confirmed: true,
        source: "manual",
        useUploadedImage: Boolean(draft.imageId),
      });
    }
    draft.mode = "manual";
    draft.items = manualEntries;
    await persistDraft();
    renderManualCrops();
    await renderSelectedPills();
  });

  document.getElementById("kc-fs-selected-pills")?.addEventListener("click", async (e) => {
    const rm = e.target.closest("[data-remove-entry]");
    if (!rm) return;
    const idx = Number(rm.getAttribute("data-remove-entry"));
    manualEntries.splice(idx, 1);
    draft.items = manualEntries;
    await persistDraft();
    renderManualCrops();
    await renderSelectedPills();
  });

  btnManualContinue?.addEventListener("click", async () => {
    if (!ensureFarmSelected()) return;
    if (manualEntries.length === 0) {
      showBanner(errorBanner, "error", t("sellProduce.errors.selectAtLeastOneManual"));
      return;
    }
    draft.mode = "manual";
    draft.aiResult = null;
    draft.items = manualEntries;
    await persistDraft();
    window.location.href = "./identify-produce.html";
  });
}

runFarmerSellProduce();
