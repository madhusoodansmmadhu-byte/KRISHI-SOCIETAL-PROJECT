import { showBanner } from "../../shared/js/components/language-switcher.js";
import {
  PRODUCE_CATEGORIES,
  findCropById,
  getCategoryDisplayName,
  getCropDisplayName,
  getCropsByCategory,
} from "./produce-catalogue.js";
import {
  createStoredImageObjectUrl,
  getSellProduceDraft,
  saveSellProduceDraft,
} from "./produce-storage.js";
import {
  initSmallFarmerPage,
  releaseAllObjectUrls,
  t,
  trackObjectUrl,
} from "./sell-produce-shared.js";

async function runIdentifyProducePage() {
  let editingTempId = null;

  const active = await initSmallFarmerPage({
    onLanguageUpdated: () => {
      renderNotes();
      renderItems();
      populateAddManualSelects();
    },
  });
  if (!active) return;

  const { account } = active;
  let draft = await getSellProduceDraft(account.id);
  if (!draft) {
    window.location.href = "./sell-produce.html";
    return;
  }

  const errorBanner = document.getElementById("kc-id-error");
  const notesBanner = document.getElementById("kc-id-notes");
  const photoWrap = document.getElementById("kc-id-photo-wrap");
  const photoImg = document.getElementById("kc-id-photo-img");
  const itemsContainer = document.getElementById("kc-id-items");
  const addPanel = document.getElementById("kc-id-add-panel");
  const addCatSelect = document.getElementById("kc-add-category");
  const addCropSelect = document.getElementById("kc-add-crop");

  if (draft.imageId) {
    const imgRes = await createStoredImageObjectUrl(draft.imageId);
    if (imgRes.ok && imgRes.url) {
      trackObjectUrl(imgRes.url);
      photoImg.src = imgRes.url;
      photoWrap.hidden = false;
    }
  }

  async function persistDraft() {
    await saveSellProduceDraft(account.id, draft);
  }

  function renderNotes() {
    if (!notesBanner) return;
    const ai = draft.aiResult;
    if (!ai) {
      notesBanner.hidden = true;
      return;
    }

    const parts = [];
    if (draft.items.length === 0) {
      parts.push(t("identifyProduce.noProduceDetected"));
    }
    if (Array.isArray(ai.uncertain_items) && ai.uncertain_items.length > 0) {
      const names = ai.uncertain_items.map((u) => u.label).filter(Boolean).join(", ");
      if (names) {
        parts.push(t("identifyProduce.uncertainNotice", { items: names }));
      }
    }
    if (ai.image_notes) {
      parts.push(ai.image_notes);
    }

    if (parts.length > 0) {
      showBanner(notesBanner, "warning", parts.join(" "));
    } else {
      notesBanner.hidden = true;
    }
  }

  function populateCategoryOptions(selectEl, selectedCatId) {
    selectEl.innerHTML = PRODUCE_CATEGORIES.map(
      (cat) =>
        `<option value="${cat.id}" ${cat.id === selectedCatId ? "selected" : ""}>${getCategoryDisplayName(cat.id, t)}</option>`,
    ).join("");
  }

  function populateCropOptions(selectEl, categoryId, selectedCropId) {
    const crops = getCropsByCategory(categoryId);
    selectEl.innerHTML = crops
      .map(
        (crop) =>
          `<option value="${crop.crop_id}" ${crop.crop_id === selectedCropId ? "selected" : ""}>${getCropDisplayName(crop, t)}</option>`,
      )
      .join("");
  }

  function populateAddManualSelects() {
    const currentCat = addCatSelect.value || PRODUCE_CATEGORIES[0].id;
    populateCategoryOptions(addCatSelect, currentCat);
    populateCropOptions(addCropSelect, currentCat, addCropSelect.value);
  }

  function renderItems() {
    if (!itemsContainer) return;

    if (!Array.isArray(draft.items) || draft.items.length === 0) {
      itemsContainer.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("identifyProduce.emptyTitle")}</strong></p>
          <p>${t("identifyProduce.emptyDesc")}</p>
        </div>
      `;
      return;
    }

    itemsContainer.innerHTML = "";

    draft.items.forEach((item) => {
      const card = document.createElement("article");
      card.className = `kc-sp-item-card ${item.confirmed ? "is-confirmed" : ""}`;
      card.dataset.tempId = item.tempId;

      const statusClass = item.confirmed
        ? "kc-status-confirmed"
        : item.source === "manual"
          ? "kc-status-manual"
          : "kc-status-pending";

      const statusText = item.confirmed
        ? t("identifyProduce.statusConfirmed")
        : item.confidence_level === "low"
          ? t("identifyProduce.statusUncertain")
          : t("identifyProduce.statusPending");

      const cropDisplay = getCropDisplayName(item, t);
      const catDisplay = getCategoryDisplayName(item.category_id, t);

      card.innerHTML = `
        <div class="kc-sp-item-head">
          <div>
            <h2 class="kc-sp-item-title"></h2>
            <p class="kc-sp-item-sub"></p>
          </div>
          <span class="kc-status-pill ${statusClass}"></span>
        </div>

        <div class="kc-sp-btn-group" style="justify-content: flex-start;">
          ${
            !item.confirmed
              ? `<button type="button" class="kc-btn kc-btn-primary" data-action="confirm" data-id="${item.tempId}">${t("identifyProduce.confirmItemButton")}</button>`
              : `<span class="kc-status-tag">${t("identifyProduce.confirmedReadyTag")}</span>`
          }
          <button type="button" class="kc-btn kc-btn-secondary" data-action="edit" data-id="${item.tempId}">
            ${t("identifyProduce.correctItemButton")}
          </button>
          <button type="button" class="kc-btn kc-btn-danger-outline" data-action="remove" data-id="${item.tempId}">
            ${t("identifyProduce.removeItemButton")}
          </button>
        </div>

        <div class="kc-conditional-box" data-correction-box="${item.tempId}" ${editingTempId === item.tempId ? "" : "hidden"}>
          <div class="kc-form-grid kc-form-grid-2">
            <div class="kc-field">
              <label class="kc-label">${t("produceDetails.categoryLabel")}</label>
              <select class="kc-select" data-corr-cat="${item.tempId}"></select>
            </div>
            <div class="kc-field">
              <label class="kc-label">${t("produceDetails.cropLabel")}</label>
              <select class="kc-select" data-corr-crop="${item.tempId}"></select>
            </div>
          </div>
          <div style="margin-top: 0.75rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <button type="button" class="kc-btn kc-btn-primary" data-action="save-correction" data-id="${item.tempId}">
              ${t("identifyProduce.saveCorrectionButton")}
            </button>
            <button type="button" class="kc-btn kc-btn-secondary" data-action="cancel-correction">
              ${t("myProduce.confirmDeleteCancel")}
            </button>
          </div>
        </div>
      `;

      card.querySelector(".kc-sp-item-title").textContent = cropDisplay;
      card.querySelector(".kc-sp-item-sub").textContent = `${t("produceDetails.categoryLabel")}: ${catDisplay}`;
      card.querySelector(".kc-status-pill").textContent = statusText;

      if (editingTempId === item.tempId) {
        const catSel = card.querySelector(`[data-corr-cat="${item.tempId}"]`);
        const cropSel = card.querySelector(`[data-corr-crop="${item.tempId}"]`);
        populateCategoryOptions(catSel, item.category_id);
        populateCropOptions(cropSel, item.category_id, item.crop_id);

        catSel.addEventListener("change", () => {
          populateCropOptions(cropSel, catSel.value, "");
        });
      }

      itemsContainer.appendChild(card);
    });
  }

  renderNotes();
  renderItems();
  populateAddManualSelects();

  addCatSelect.addEventListener("change", () => {
    populateCropOptions(addCropSelect, addCatSelect.value, "");
  });

  document.getElementById("kc-id-toggle-add")?.addEventListener("click", () => {
    addPanel.hidden = !addPanel.hidden;
  });

  document.getElementById("kc-id-confirm-add")?.addEventListener("click", async () => {
    const crop = findCropById(addCropSelect.value);
    if (!crop) return;
    draft.items.push({
      tempId: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category_id: crop.category_id,
      crop_id: crop.crop_id,
      produce_name: crop.defaultName,
      confidence_level: "manual",
      confirmed: true,
      source: "manual",
      useUploadedImage: Boolean(draft.imageId),
    });
    await persistDraft();
    showBanner(errorBanner, "error", "");
    addPanel.hidden = true;
    renderNotes();
    renderItems();
  });

  itemsContainer.addEventListener("click", async (event) => {
    const btn = event.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    const id = btn.getAttribute("data-id");

    if (action === "confirm") {
      draft.items = draft.items.map((item) =>
        item.tempId === id ? { ...item, confirmed: true } : item,
      );
      await persistDraft();
      showBanner(errorBanner, "error", "");
      renderItems();
      return;
    }

    if (action === "edit") {
      editingTempId = editingTempId === id ? null : id;
      renderItems();
      return;
    }

    if (action === "cancel-correction") {
      editingTempId = null;
      renderItems();
      return;
    }

    if (action === "save-correction") {
      const catSel = itemsContainer.querySelector(`[data-corr-cat="${id}"]`);
      const cropSel = itemsContainer.querySelector(`[data-corr-crop="${id}"]`);
      const chosenCrop = findCropById(cropSel?.value);
      if (!chosenCrop) return;
      draft.items = draft.items.map((item) =>
        item.tempId === id
          ? {
              ...item,
              category_id: catSel.value,
              crop_id: chosenCrop.crop_id,
              produce_name: chosenCrop.defaultName,
              confirmed: true,
            }
          : item,
      );
      editingTempId = null;
      await persistDraft();
      showBanner(errorBanner, "error", "");
      renderItems();
      return;
    }

    if (action === "remove") {
      draft.items = draft.items.filter((item) => item.tempId !== id);
      if (editingTempId === id) editingTempId = null;
      await persistDraft();
      renderNotes();
      renderItems();
    }
  });

  document.getElementById("kc-id-continue")?.addEventListener("click", async () => {
    showBanner(errorBanner, "error", "");
    if (!Array.isArray(draft.items) || draft.items.length === 0) {
      showBanner(errorBanner, "error", t("identifyProduce.errors.noItems"));
      return;
    }

    const hasUnconfirmed = draft.items.some((item) => !item.confirmed);
    if (hasUnconfirmed) {
      showBanner(errorBanner, "error", t("identifyProduce.errors.confirmAllItems"));
      return;
    }

    await persistDraft();
    releaseAllObjectUrls();
    window.location.href = "./produce-details.html";
  });
}

runIdentifyProducePage();
