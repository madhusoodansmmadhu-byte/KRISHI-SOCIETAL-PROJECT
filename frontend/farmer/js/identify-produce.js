import { showBanner } from "../../shared/js/components/language-switcher.js";
import {
  PRODUCE_CATEGORIES,
  findCropById,
  getCategoryDisplayName,
  getCropDisplayName,
  getCropsByCategory,
} from "./farmer-catalogue.js";
import { createFarmerImageObjectUrl, getFarmsForAccount } from "./farm-storage.js";
import { getFarmerSellDraft, saveFarmerSellDraft } from "./farmer-produce-storage.js";
import {
  initFarmerPage,
  releaseAllFarmerObjectUrls,
  t,
  trackFarmerObjectUrl,
} from "./farmer-shared.js";

async function runFarmerIdentifyProduce() {
  let editingTempId = null;

  const active = await initFarmerPage({
    activeNav: "sell",
    onLanguageUpdated: () => {
      renderNotes();
      renderItems();
      populateAddManualSelects();
    },
  });
  if (!active) return;

  const { account } = active;
  const farmsResult = await getFarmsForAccount(account.id);
  const farms = farmsResult.farms;
  const draft = await getFarmerSellDraft(account.id);
  if (!draft || farms.length === 0) {
    window.location.href = "./sell-produce.html";
    return;
  }

  const errorBanner = document.getElementById("kc-fi-error");
  const notesBanner = document.getElementById("kc-fi-notes");
  const photoWrap = document.getElementById("kc-fi-photo-wrap");
  const photoImg = document.getElementById("kc-fi-photo-img");
  const itemsContainer = document.getElementById("kc-fi-items");
  const addPanel = document.getElementById("kc-fi-add-panel");
  const addFarmSel = document.getElementById("kc-fi-add-farm");
  const addCatSel = document.getElementById("kc-fi-add-cat");
  const addCropSel = document.getElementById("kc-fi-add-crop");

  if (draft.imageId) {
    const imgRes = await createFarmerImageObjectUrl(draft.imageId);
    if (imgRes.ok && imgRes.url) {
      trackFarmerObjectUrl(imgRes.url);
      photoImg.src = imgRes.url;
      photoWrap.hidden = false;
    }
  }

  async function persistDraft() {
    await saveFarmerSellDraft(account.id, draft);
  }

  function renderNotes() {
    if (!notesBanner) return;
    const ai = draft.aiResult;
    if (!ai) {
      notesBanner.hidden = true;
      return;
    }
    const parts = [];
    if (draft.items.length === 0) parts.push(t("identifyProduce.noProduceDetected"));
    if (Array.isArray(ai.uncertain_items) && ai.uncertain_items.length > 0) {
      const names = ai.uncertain_items.map((u) => u.label).filter(Boolean).join(", ");
      if (names) parts.push(t("identifyProduce.uncertainNotice", { items: names }));
    }
    if (ai.image_notes) parts.push(ai.image_notes);
    if (parts.length > 0) showBanner(notesBanner, "warning", parts.join(" "));
    else notesBanner.hidden = true;
  }

  function getFarmPoolForDropdown() {
    if (Array.isArray(draft.selectedFarmIds) && draft.selectedFarmIds.length > 0) {
      const selected = farms.filter((f) => draft.selectedFarmIds.includes(f.id));
      if (selected.length > 0) return selected;
    }
    return farms;
  }

  function populateAddManualSelects() {
    const pool = getFarmPoolForDropdown();
    const curFarm = addFarmSel.value || pool[0]?.id || "";
    addFarmSel.innerHTML = pool
      .map((f) => `<option value="${f.id}" ${f.id === curFarm ? "selected" : ""}>${f.name}</option>`)
      .join("");

    const curCat = addCatSel.value || PRODUCE_CATEGORIES[0].id;
    addCatSel.innerHTML = PRODUCE_CATEGORIES.map(
      (c) => `<option value="${c.id}" ${c.id === curCat ? "selected" : ""}>${getCategoryDisplayName(c.id, t)}</option>`,
    ).join("");

    const crops = getCropsByCategory(curCat);
    const curCrop = addCropSel.value || crops[0]?.crop_id || "";
    addCropSel.innerHTML = crops
      .map((c) => `<option value="${c.crop_id}" ${c.crop_id === curCrop ? "selected" : ""}>${getCropDisplayName(c, t)}</option>`)
      .join("");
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

    const farmPool = farms;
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

      const cropDisplay = getCropDisplayName({ crop_id: item.cropId, produce_name: item.cropName }, t);
      const catDisplay = getCategoryDisplayName(item.categoryId, t);

      card.innerHTML = `
        <div class="kc-sp-item-head">
          <div>
            <h2 class="kc-sp-item-title"></h2>
            <p class="kc-sp-item-sub"></p>
          </div>
          <span class="kc-status-pill ${statusClass}"></span>
        </div>

        <div class="kc-field" style="margin-bottom: 0.85rem;">
          <label class="kc-label">${t("farmerPortal.farms.farmLabel")}</label>
          <select class="kc-select" data-item-farm="${item.tempId}">
            ${farmPool
              .map(
                (f) =>
                  `<option value="${f.id}" ${f.id === item.farmId ? "selected" : ""}>${f.name}</option>`,
              )
              .join("")}
          </select>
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

        <div class="kc-conditional-box" data-corr-box="${item.tempId}" ${editingTempId === item.tempId ? "" : "hidden"}>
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
        catSel.innerHTML = PRODUCE_CATEGORIES.map(
          (c) => `<option value="${c.id}" ${c.id === item.categoryId ? "selected" : ""}>${getCategoryDisplayName(c.id, t)}</option>`,
        ).join("");
        const fillCrops = (catId, chosenId) => {
          cropSel.innerHTML = getCropsByCategory(catId)
            .map((c) => `<option value="${c.crop_id}" ${c.crop_id === chosenId ? "selected" : ""}>${getCropDisplayName(c, t)}</option>`)
            .join("");
        };
        fillCrops(item.categoryId, item.cropId);
        catSel.addEventListener("change", () => fillCrops(catSel.value, ""));
      }

      itemsContainer.appendChild(card);
    });
  }

  renderNotes();
  renderItems();
  populateAddManualSelects();

  addCatSel.addEventListener("change", () => {
    const crops = getCropsByCategory(addCatSel.value);
    addCropSel.innerHTML = crops
      .map((c) => `<option value="${c.crop_id}">${getCropDisplayName(c, t)}</option>`)
      .join("");
  });

  document.getElementById("kc-fi-toggle-add")?.addEventListener("click", () => {
    addPanel.hidden = !addPanel.hidden;
  });

  document.getElementById("kc-fi-confirm-add")?.addEventListener("click", async () => {
    const crop = findCropById(addCropSel.value);
    if (!crop) return;
    draft.items.push({
      tempId: `fman_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      farmId: addFarmSel.value || farms[0].id,
      categoryId: crop.category_id,
      cropId: crop.crop_id,
      cropName: crop.defaultName,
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

  itemsContainer.addEventListener("change", async (event) => {
    const sel = event.target.closest("[data-item-farm]");
    if (!sel) return;
    const id = sel.getAttribute("data-item-farm");
    draft.items = draft.items.map((item) =>
      item.tempId === id ? { ...item, farmId: sel.value } : item,
    );
    await persistDraft();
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
      const chosen = findCropById(cropSel?.value);
      if (!chosen) return;
      draft.items = draft.items.map((item) =>
        item.tempId === id
          ? {
              ...item,
              categoryId: catSel.value,
              cropId: chosen.crop_id,
              cropName: chosen.defaultName,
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

  document.getElementById("kc-fi-continue")?.addEventListener("click", async () => {
    showBanner(errorBanner, "error", "");
    if (!Array.isArray(draft.items) || draft.items.length === 0) {
      showBanner(errorBanner, "error", t("identifyProduce.errors.noItems"));
      return;
    }
    if (draft.items.some((item) => !item.confirmed)) {
      showBanner(errorBanner, "error", t("identifyProduce.errors.confirmAllItems"));
      return;
    }
    if (draft.items.some((item) => !item.farmId)) {
      showBanner(errorBanner, "error", t("farmerPortal.estimation.validation.farmRequired"));
      return;
    }
    await persistDraft();
    releaseAllFarmerObjectUrls();
    window.location.href = "./estimate-produce.html";
  });
}

runFarmerIdentifyProduce();
