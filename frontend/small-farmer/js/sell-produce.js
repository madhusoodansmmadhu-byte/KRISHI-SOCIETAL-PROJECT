import { apiUploadFormData } from "../../shared/js/services/api-client.js";
import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import {
  PRODUCE_CATEGORIES,
  findCropById,
  getCategoryDisplayName,
  getCropDisplayName,
  searchCrops,
  validateProduceImageFile,
} from "./produce-catalogue.js";
import {
  createStoredImageObjectUrl,
  deleteProduceImageBlob,
  getSellProduceDraft,
  saveProduceImageBlob,
  saveSellProduceDraft,
} from "./produce-storage.js";
import {
  initSmallFarmerPage,
  mapApiErrorToTranslationKey,
  releaseAllObjectUrls,
  t,
  trackObjectUrl,
} from "./sell-produce-shared.js";

async function runSellProducePage() {
  const active = await initSmallFarmerPage({
    onLanguageUpdated: () => {
      renderManualCategories();
      renderManualCrops();
      renderSelectedManualPills();
      renderPhotoMeta();
    },
  });
  if (!active) return;

  const { account } = active;
  let draft = (await getSellProduceDraft(account.id)) ?? {
    accountId: account.id,
    mode: "photo",
    imageId: null,
    imageName: "",
    imageMimeType: "",
    imageSize: 0,
    items: [],
  };

  let activeFile = null;
  let activeCategoryId = PRODUCE_CATEGORIES[0].id;
  let selectedManualIds = new Set(
    (draft.items ?? [])
      .filter((i) => i.source === "manual" && findCropById(i.crop_id))
      .map((i) => i.crop_id),
  );
  let lastTriggerMethod = "gallery";
  let isIdentifying = false;

  const errorBanner = document.getElementById("kc-sp-error");
  const photoPanel = document.getElementById("kc-photo-panel");
  const manualPanel = document.getElementById("kc-manual-panel");
  const cameraInput = document.getElementById("kc-camera-input");
  const galleryInput = document.getElementById("kc-gallery-input");
  const previewImg = document.getElementById("kc-photo-preview-img");
  const photoMeta = document.getElementById("kc-photo-meta");
  const loadingEl = document.getElementById("kc-ai-loading");
  const fallbackRow = document.getElementById("kc-ai-fallback-row");

  const btnTakePhoto = document.getElementById("kc-btn-take-photo");
  const btnGallery = document.getElementById("kc-btn-gallery");
  const btnManual = document.getElementById("kc-btn-manual");
  const btnRetake = document.getElementById("kc-btn-retake");
  const btnRemovePhoto = document.getElementById("kc-btn-remove-photo");
  const btnIdentifyAi = document.getElementById("kc-btn-identify-ai");
  const btnSwitchManual = document.getElementById("kc-btn-switch-manual");
  const searchInput = document.getElementById("kc-crop-search");
  const btnManualContinue = document.getElementById("kc-btn-manual-continue");

  function setMethodHighlight(method) {
    btnTakePhoto.classList.toggle("is-active", method === "camera");
    btnGallery.classList.toggle("is-active", method === "gallery");
    btnManual.classList.toggle("is-active", method === "manual");
  }

  function renderPhotoMeta() {
    if (!photoMeta) return;
    if (!draft.imageName) {
      photoMeta.textContent = "";
      return;
    }
    const sizeKb = Math.max(1, Math.round((draft.imageSize || 0) / 1024));
    photoMeta.textContent = `${draft.imageName} (${sizeKb} KB)`;
  }

  async function showPreviewFromImageId(imageId) {
    releaseAllObjectUrls();
    const res = await createStoredImageObjectUrl(imageId);
    if (res.ok && res.url) {
      trackObjectUrl(res.url);
      previewImg.src = res.url;
      photoPanel.hidden = false;
      manualPanel.hidden = true;
      renderPhotoMeta();
    }
  }

  function showManualMode() {
    setMethodHighlight("manual");
    photoPanel.hidden = true;
    manualPanel.hidden = false;
    renderManualCategories();
    renderManualCrops();
    renderSelectedManualPills();
  }

  async function handleChosenFile(file, sourceKind) {
    showBanner(errorBanner, "error", "");
    fallbackRow.hidden = true;

    const validation = validateProduceImageFile(file);
    if (!validation.valid) {
      showBanner(errorBanner, "error", t(validation.errorKey));
      return;
    }

    // Upload the image for the current Supabase-backed draft.
    const previousImageId = draft.imageId;
    const saved = await saveProduceImageBlob(file, {
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    }, account.id);
    if (!saved.ok) {
      showBanner(errorBanner, "error", t(saved.errorKey));
      return;
    }

    if (previousImageId && previousImageId !== saved.imageId) {
      await deleteProduceImageBlob(previousImageId);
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
    await saveSellProduceDraft(account.id, draft);

    setMethodHighlight(sourceKind);
    await showPreviewFromImageId(saved.imageId);
  }

  function renderManualCategories() {
    const container = document.getElementById("kc-manual-categories");
    if (!container) return;
    container.innerHTML = PRODUCE_CATEGORIES.map((cat) => {
      const pressed = cat.id === activeCategoryId;
      return `
        <button type="button" class="kc-sp-cat-btn" data-cat-id="${cat.id}" aria-pressed="${pressed}">
          <span aria-hidden="true">${renderIcon(cat.icon, "kc-btn-icon")}</span>
          <span>${getCategoryDisplayName(cat.id, t)}</span>
        </button>
      `;
    }).join("");
  }

  function renderManualCrops() {
    const container = document.getElementById("kc-manual-crops");
    if (!container) return;
    const query = searchInput?.value ?? "";
    const crops = searchCrops(query, query.trim() ? "" : activeCategoryId, t);

    if (crops.length === 0) {
      container.innerHTML = `<p class="kc-page-subtitle" style="grid-column: 1 / -1;">${t("sellProduce.noSearchMatches")}</p>`;
      return;
    }

    container.innerHTML = crops
      .map((crop) => {
        const selected = selectedManualIds.has(crop.crop_id);
        return `
          <button type="button" class="kc-sp-crop-chip ${selected ? "is-selected" : ""}" data-crop-id="${crop.crop_id}" aria-pressed="${selected}">
            <span>${getCropDisplayName(crop, t)}</span>
            <span aria-hidden="true">${selected ? "✓" : "+"}</span>
          </button>
        `;
      })
      .join("");
  }

  function renderSelectedManualPills() {
    const listEl = document.getElementById("kc-manual-selected-pills");
    if (!listEl) return;

    if (selectedManualIds.size === 0) {
      listEl.innerHTML = `<span class="kc-page-subtitle">${t("sellProduce.noneSelected")}</span>`;
      btnManualContinue.disabled = true;
      return;
    }

    btnManualContinue.disabled = false;
    listEl.innerHTML = [...selectedManualIds]
      .map((cropId) => {
        const crop = findCropById(cropId);
        if (!crop) return "";
        return `
          <span class="kc-sp-selected-pill">
            <span>${getCropDisplayName(crop, t)} (${getCategoryDisplayName(crop.category_id, t)})</span>
            <button type="button" class="kc-sp-pill-remove" data-remove-crop="${cropId}" aria-label="${t("common.remove")}">×</button>
          </span>
        `;
      })
      .join("");
  }

  function setAiLoading(loading) {
    isIdentifying = loading;
    loadingEl.hidden = !loading;
    btnIdentifyAi.disabled = loading;
    btnRetake.disabled = loading;
    btnRemovePhoto.disabled = loading;
  }

  // Restore existing draft preview if present
  if (draft.mode === "manual" || (selectedManualIds.size > 0 && !draft.imageId)) {
    showManualMode();
  } else if (draft.imageId) {
    setMethodHighlight("gallery");
    await showPreviewFromImageId(draft.imageId);
  }

  btnTakePhoto.addEventListener("click", () => {
    lastTriggerMethod = "camera";
    setMethodHighlight("camera");
    showBanner(errorBanner, "error", "");
    try {
      cameraInput.value = "";
      cameraInput.click();
    } catch {
      showBanner(errorBanner, "error", t("sellProduce.errors.cameraUnavailable"));
    }
  });

  btnGallery.addEventListener("click", () => {
    lastTriggerMethod = "gallery";
    setMethodHighlight("gallery");
    showBanner(errorBanner, "error", "");
    galleryInput.value = "";
    galleryInput.click();
  });

  btnManual.addEventListener("click", () => {
    showBanner(errorBanner, "error", "");
    showManualMode();
  });

  cameraInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleChosenFile(file, "camera");
    }
  });

  galleryInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleChosenFile(file, "gallery");
    }
  });

  btnRetake.addEventListener("click", () => {
    if (lastTriggerMethod === "camera") {
      cameraInput.value = "";
      cameraInput.click();
    } else {
      galleryInput.value = "";
      galleryInput.click();
    }
  });

  btnRemovePhoto.addEventListener("click", async () => {
    releaseAllObjectUrls();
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
    await saveSellProduceDraft(account.id, draft);
    if (oldId) {
      await deleteProduceImageBlob(oldId);
    }
    previewImg.removeAttribute("src");
    photoPanel.hidden = true;
    fallbackRow.hidden = true;
    showBanner(errorBanner, "error", "");
  });

  btnIdentifyAi.addEventListener("click", async () => {
    if (isIdentifying) return;
    showBanner(errorBanner, "error", "");
    fallbackRow.hidden = true;

    let uploadBlob = activeFile;
    if (!uploadBlob && draft.imageId) {
      const { getProduceImageRecord } = await import("./produce-storage.js");
      const rec = await getProduceImageRecord(draft.imageId);
      if (rec.ok && rec.record?.blob) {
        uploadBlob = rec.record.blob;
      }
    }

    if (!uploadBlob) {
      showBanner(errorBanner, "error", t("sellProduce.errors.noImageSelected"));
      return;
    }

    setAiLoading(true);
    try {
      const formData = new FormData();
      formData.append("image", uploadBlob, draft.imageName || "produce.jpg");

      const response = await apiUploadFormData("/produce/identify", formData, {
        timeoutMs: 30000,
      });

      const payload = response?.data ?? { items: [], uncertain_items: [], image_notes: "" };
      const mappedItems = (payload.items ?? []).map((item, idx) => ({
        tempId: `item_${Date.now()}_${idx}`,
        category_id: item.category_id || "spices_other",
        crop_id: item.crop_id || "",
        produce_name: item.produce_name || "",
        confidence_level: item.confidence_level || "medium",
        confirmed: false,
        source: "gemini",
        useUploadedImage: true,
      }));

      draft = {
        ...draft,
        mode: "photo",
        aiResult: {
          uncertain_items: payload.uncertain_items ?? [],
          image_notes: payload.image_notes ?? "",
          empty: Boolean(payload.empty),
        },
        items: mappedItems,
      };
      await saveSellProduceDraft(account.id, draft);
      window.location.href = "./identify-produce.html";
    } catch (error) {
      const key = mapApiErrorToTranslationKey(error?.code);
      showBanner(errorBanner, "error", t(key));
      fallbackRow.hidden = false;
    } finally {
      setAiLoading(false);
    }
  });

  btnSwitchManual.addEventListener("click", () => {
    showManualMode();
  });

  document.getElementById("kc-manual-categories")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat-id]");
    if (!btn) return;
    activeCategoryId = btn.getAttribute("data-cat-id");
    renderManualCategories();
    renderManualCrops();
  });

  searchInput?.addEventListener("input", () => {
    renderManualCrops();
  });

  document.getElementById("kc-manual-crops")?.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-crop-id]");
    if (!chip) return;
    const cropId = chip.getAttribute("data-crop-id");
    if (selectedManualIds.has(cropId)) {
      selectedManualIds.delete(cropId);
    } else {
      selectedManualIds.add(cropId);
    }
    renderManualCrops();
    renderSelectedManualPills();
  });

  document.getElementById("kc-manual-selected-pills")?.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove-crop]");
    if (!rm) return;
    selectedManualIds.delete(rm.getAttribute("data-remove-crop"));
    renderManualCrops();
    renderSelectedManualPills();
  });

  btnManualContinue.addEventListener("click", async () => {
    if (selectedManualIds.size === 0) {
      showBanner(errorBanner, "error", t("sellProduce.errors.selectAtLeastOneManual"));
      return;
    }

    const manualItems = [...selectedManualIds]
      .map((cropId, idx) => {
        const crop = findCropById(cropId);
        if (!crop) return null;
        return {
          tempId: `manual_${Date.now()}_${idx}`,
          category_id: crop.category_id,
          crop_id: crop.crop_id,
          produce_name: crop.defaultName,
          confidence_level: "manual",
          confirmed: true,
          source: "manual",
          useUploadedImage: Boolean(draft.imageId),
        };
      })
      .filter(Boolean);

    draft = {
      ...draft,
      mode: "manual",
      aiResult: null,
      items: manualItems,
    };
    await saveSellProduceDraft(account.id, draft);
    window.location.href = "./identify-produce.html";
  });
}

runSellProducePage();
