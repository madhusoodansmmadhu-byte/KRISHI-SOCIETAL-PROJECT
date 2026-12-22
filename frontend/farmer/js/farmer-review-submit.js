import { showBanner } from "../../shared/js/components/language-switcher.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  formatNumber,
  getCategoryDisplayName,
  getCropDisplayName,
  getGradeDisplayName,
  getUnitDisplayName,
  validateEstimateInput,
} from "./farmer-catalogue.js";
import { createFarmerImageObjectUrl, getFarmById } from "./farm-storage.js";
import {
  getFarmerSellDraft,
  saveFarmerSellDraft,
  submitFarmerEstimates,
} from "./farmer-produce-storage.js";
import {
  formatFarmerDate,
  initFarmerPage,
  releaseAllFarmerObjectUrls,
  t,
  trackFarmerObjectUrl,
} from "./farmer-shared.js";

async function runFarmerReviewSubmit() {
  let savedCount = 0;
  let isSubmitting = false;

  const active = await initFarmerPage({
    activeNav: "sell",
    onLanguageUpdated: async () => {
      if (savedCount > 0) renderSuccessText();
      else await renderItems();
    },
  });
  if (!active) return;

  const { account } = active;
  const draft = await getFarmerSellDraft(account.id);
  if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) {
    window.location.href = "./sell-produce.html";
    return;
  }

  const errorBanner = document.getElementById("kc-fr-error");
  const photoWrap = document.getElementById("kc-fr-photo-wrap");
  const photoImg = document.getElementById("kc-fr-photo-img");
  const itemsWrap = document.getElementById("kc-fr-items");
  const reviewPanel = document.getElementById("kc-fr-review-panel");
  const successPanel = document.getElementById("kc-fr-success-panel");
  const submitBtn = document.getElementById("kc-fr-submit");

  if (draft.imageId) {
    const imgRes = await createFarmerImageObjectUrl(draft.imageId);
    if (imgRes.ok && imgRes.url) {
      trackFarmerObjectUrl(imgRes.url);
      photoImg.src = imgRes.url;
      photoWrap.hidden = false;
    }
  }

  function renderSuccessText() {
    const el = document.getElementById("kc-fr-success-subtitle");
    if (el) el.textContent = t("farmerPortal.review.successSubtitle", { count: savedCount });
  }

  async function renderItems() {
    if (!itemsWrap) return;
    const lang = getCurrentLanguage();
    itemsWrap.innerHTML = "";

    if (draft.items.length === 0) {
      itemsWrap.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("identifyProduce.emptyTitle")}</strong></p>
          <a href="./sell-produce.html" class="kc-btn kc-btn-primary">${t("farmerPortal.nav.sellProduce")}</a>
        </div>
      `;
      if (submitBtn) submitBtn.disabled = true;
      return;
    }

    if (submitBtn) submitBtn.disabled = false;

    for (let idx = 0; idx < draft.items.length; idx += 1) {
      const item = draft.items[idx];
      const check = validateEstimateInput(item);
      const farm = await getFarmById(account.id, item.farmId);
      const cropLabel = getCropDisplayName({ crop_id: item.cropId, produce_name: item.cropName }, t);
      const catLabel = getCategoryDisplayName(item.categoryId, t);
      const unitLabel = getUnitDisplayName(item.unit, t);

      const gradesText = (item.estimatedGrades ?? [])
        .filter((g) => Number(g.quantity) > 0)
        .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)} ${unitLabel}`)
        .join(" | ");

      const priceText =
        item.expectedPricePerKg !== "" && item.expectedPricePerKg !== null && item.expectedPricePerKg !== undefined
          ? `₹${item.expectedPricePerKg} / ${t("produce.units.kg")}`
          : t("review.notProvided");

      const card = document.createElement("article");
      card.className = "kc-sp-item-card";
      card.innerHTML = `
        <div class="kc-sp-item-head">
          <div>
            <h2 class="kc-sp-item-title"></h2>
            <p class="kc-sp-item-sub"></p>
          </div>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <span class="kc-f-pill kc-f-pill-estimate">${t("farmerPortal.estimation.preHarvestTag")}</span>
            <a href="./estimate-produce.html" class="kc-btn kc-btn-secondary">${t("common.edit")}</a>
            <button type="button" class="kc-btn kc-btn-danger-outline" data-rm-idx="${idx}">${t("identifyProduce.removeItemButton")}</button>
          </div>
        </div>

        ${!check.valid ? `<div class="kc-alert kc-alert-error" role="alert"><span>${t("validation.fixErrors")}</span></div>` : ""}

        <dl class="kc-review-dl">
          <div class="kc-review-row"><dt>${t("farmerPortal.farms.farmLabel")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.estimation.estimatedTotalLabel")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.estimation.gradesHeading")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.farms.expectedHarvestLabel")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.estimation.conditionLabel")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.estimation.visibilityLabel")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("myProduce.priceLabel")}</dt><dd></dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.farms.notesLabel")}</dt><dd></dd></div>
        </dl>
      `;

      card.querySelector(".kc-sp-item-title").textContent = `${cropLabel}${item.variety ? ` (${item.variety})` : ""}`;
      card.querySelector(".kc-sp-item-sub").textContent = `${t("produceDetails.categoryLabel")}: ${catLabel}`;

      const dds = card.querySelectorAll("dd");
      dds[0].textContent = farm ? `${farm.name} (${farm.location?.village ?? ""})` : t("review.notProvided");
      dds[1].textContent = `${formatNumber(item.estimatedTotalQuantity)} ${unitLabel}`;
      dds[2].textContent = gradesText || t("review.notProvided");
      dds[3].textContent = item.expectedHarvestDate
        ? `${formatFarmerDate(item.expectedHarvestDate, lang)}${item.expectedHarvestEndDate ? ` – ${formatFarmerDate(item.expectedHarvestEndDate, lang)}` : ""}`
        : t("review.notProvided");
      dds[4].textContent = t(`farmerPortal.conditions.${item.cropCondition}`);
      dds[5].textContent = t(`farmerPortal.visibility.${item.visibility}`);
      dds[6].textContent = priceText;
      dds[7].textContent = item.notes?.trim() ? item.notes.trim() : t("review.notProvided");

      itemsWrap.appendChild(card);
    }
  }

  await renderItems();

  itemsWrap?.addEventListener("click", async (e) => {
    const rm = e.target.closest("[data-rm-idx]");
    if (!rm) return;
    draft.items.splice(Number(rm.getAttribute("data-rm-idx")), 1);
    await saveFarmerSellDraft(account.id, draft);
    await renderItems();
  });

  submitBtn?.addEventListener("click", async () => {
    if (isSubmitting) return;
    showBanner(errorBanner, "error", "");

    if (draft.items.some((item) => !validateEstimateInput(item).valid)) {
      showBanner(errorBanner, "error", t("validation.fixErrors"));
      return;
    }

    isSubmitting = true;
    submitBtn.disabled = true;
    try {
      const anyNeedsImg = draft.items.some((i) => Boolean(draft.imageId) && i.useUploadedImage !== false);
      const res = await submitFarmerEstimates({
        accountId: account.id,
        items: draft.items,
        imageId: anyNeedsImg ? draft.imageId : null,
      });

      if (!res.ok) {
        showBanner(errorBanner, "error", t(res.errorKey || "produceErrors.imageStorageFailed"));
        return;
      }

      savedCount = res.created.length;
      releaseAllFarmerObjectUrls();
      if (reviewPanel) reviewPanel.hidden = true;
      if (successPanel) successPanel.hidden = false;
      renderSuccessText();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
    }
  });
}

runFarmerReviewSubmit();
