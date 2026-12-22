import { showBanner } from "../../shared/js/components/language-switcher.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  getCategoryDisplayName,
  getCropDisplayName,
  validateProduceItemDetails,
} from "./produce-catalogue.js";
import {
  createStoredImageObjectUrl,
  getSellProduceDraft,
  saveSellProduceDraft,
  submitProduceListings,
} from "./produce-storage.js";
import {
  formatProduceDate,
  initSmallFarmerPage,
  releaseAllObjectUrls,
  t,
  trackObjectUrl,
} from "./sell-produce-shared.js";

async function runReviewSubmitPage() {
  let submittedCount = 0;
  let isSubmitting = false;

  const active = await initSmallFarmerPage({
    onLanguageUpdated: () => {
      if (submittedCount > 0) {
        renderSuccessText();
      } else {
        renderReviewItems();
      }
    },
  });
  if (!active) return;

  const { account } = active;
  let draft = await getSellProduceDraft(account.id);
  if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) {
    window.location.href = "./sell-produce.html";
    return;
  }

  const errorBanner = document.getElementById("kc-rs-error");
  const photoWrap = document.getElementById("kc-rs-photo-wrap");
  const photoImg = document.getElementById("kc-rs-photo-img");
  const itemsContainer = document.getElementById("kc-rs-items");
  const reviewPanel = document.getElementById("kc-rs-review-panel");
  const successPanel = document.getElementById("kc-rs-success-panel");
  const submitBtn = document.getElementById("kc-rs-submit");

  let photoUrl = null;
  if (draft.imageId) {
    const imgRes = await createStoredImageObjectUrl(draft.imageId);
    if (imgRes.ok && imgRes.url) {
      photoUrl = trackObjectUrl(imgRes.url);
      photoImg.src = photoUrl;
      photoWrap.hidden = false;
    }
  }

  function renderSuccessText() {
    const subEl = document.getElementById("kc-rs-success-subtitle");
    if (subEl) {
      subEl.textContent = t("reviewProduce.successSubtitle", { count: submittedCount });
    }
  }

  function renderReviewItems() {
    if (!itemsContainer) return;
    const lang = getCurrentLanguage();
    itemsContainer.innerHTML = "";

    if (draft.items.length === 0) {
      itemsContainer.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("identifyProduce.emptyTitle")}</strong></p>
          <a href="./sell-produce.html" class="kc-btn kc-btn-primary">${t("myProduce.sellNewButton")}</a>
        </div>
      `;
      if (submitBtn) submitBtn.disabled = true;
      return;
    }

    if (submitBtn) submitBtn.disabled = false;

    draft.items.forEach((item, index) => {
      const check = validateProduceItemDetails(item);
      const card = document.createElement("article");
      card.className = "kc-sp-item-card";

      const cropLabel = getCropDisplayName(item, t);
      const catLabel = getCategoryDisplayName(item.category_id, t);
      const unitLabel = t(`produce.units.${item.unit}`);
      const gradeLabel = t(`produce.grades.${item.grade}`);
      const prefLabel = t(`produceDetails.sellingPreferences.${item.sellingPreference}`);
      const priceText =
        item.expectedPricePerKg !== "" &&
        item.expectedPricePerKg !== null &&
        item.expectedPricePerKg !== undefined
          ? `₹${item.expectedPricePerKg} / ${t("produce.units.kg")}`
          : t("review.notProvided");
      const harvestText = item.harvestDate
        ? formatProduceDate(item.harvestDate, lang)
        : t("review.notProvided");
      const descText = item.description?.trim() ? item.description.trim() : t("review.notProvided");

      card.innerHTML = `
        <div class="kc-sp-item-head">
          <div>
            <h2 class="kc-sp-item-title"></h2>
            <p class="kc-sp-item-sub"></p>
          </div>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <a href="./produce-details.html" class="kc-btn kc-btn-secondary">${t("common.edit")}</a>
            <button type="button" class="kc-btn kc-btn-danger-outline" data-remove-idx="${index}">
              ${t("identifyProduce.removeItemButton")}
            </button>
          </div>
        </div>

        ${
          !check.valid
            ? `<div class="kc-alert kc-alert-error" role="alert"><span>${t("validation.fixErrors")}</span></div>`
            : ""
        }

        <dl class="kc-review-dl">
          <div class="kc-review-row">
            <dt>${t("myProduce.quantityLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("myProduce.gradeLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("produceDetails.harvestDateLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("myProduce.priceLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("produceDetails.sellingPreferenceLabel")}</dt>
            <dd></dd>
          </div>
          <div class="kc-review-row">
            <dt>${t("produceDetails.descriptionLabel")}</dt>
            <dd></dd>
          </div>
        </dl>
      `;

      card.querySelector(".kc-sp-item-title").textContent = cropLabel;
      card.querySelector(".kc-sp-item-sub").textContent = `${t("produceDetails.categoryLabel")}: ${catLabel}`;

      const dds = card.querySelectorAll("dd");
      dds[0].textContent = `${item.quantity} ${unitLabel}`;
      dds[1].textContent = gradeLabel;
      dds[2].textContent = harvestText;
      dds[3].textContent = priceText;
      dds[4].textContent = prefLabel;
      dds[5].textContent = descText;

      itemsContainer.appendChild(card);
    });
  }

  renderReviewItems();

  itemsContainer?.addEventListener("click", async (event) => {
    const rm = event.target.closest("[data-remove-idx]");
    if (!rm) return;
    const idx = Number(rm.getAttribute("data-remove-idx"));
    draft.items.splice(idx, 1);
    await saveSellProduceDraft(account.id, draft);
    renderReviewItems();
  });

  submitBtn?.addEventListener("click", async () => {
    if (isSubmitting) return;
    showBanner(errorBanner, "error", "");

    if (draft.items.length === 0) {
      showBanner(errorBanner, "error", t("produceErrors.noItemsToSubmit"));
      return;
    }

    const anyInvalid = draft.items.some((item) => !validateProduceItemDetails(item).valid);
    if (anyInvalid) {
      showBanner(errorBanner, "error", t("validation.fixErrors"));
      return;
    }

    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.setAttribute("aria-busy", "true");

    try {
      const anyNeedsImage = draft.items.some(
        (item) => Boolean(draft.imageId) && item.useUploadedImage !== false,
      );
      const result = await submitProduceListings({
        accountId: account.id,
        items: draft.items,
        imageId: anyNeedsImage ? draft.imageId : null,
      });

      if (!result.ok) {
        showBanner(errorBanner, "error", t(result.errorKey || "produceErrors.imageStorageFailed"));
        return;
      }

      submittedCount = result.created.length;
      releaseAllObjectUrls();
      if (reviewPanel) reviewPanel.hidden = true;
      if (successPanel) successPanel.hidden = false;
      renderSuccessText();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.removeAttribute("aria-busy");
    }
  });
}

runReviewSubmitPage();
