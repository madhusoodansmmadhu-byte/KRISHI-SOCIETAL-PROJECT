import { initPortalDashboard } from "../../shared/js/components/portal-dashboard.js";
import { renderSellerOffersPanel } from "../../shared/js/components/seller-offers.js";
import { getCurrentLanguage, t } from "../../shared/js/onboarding/language.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { showBanner } from "../../shared/js/components/language-switcher.js";
import {
  getCategoryDisplayName,
  getCropDisplayName,
} from "./produce-catalogue.js";
import {
  createStoredImageObjectUrl,
  deleteProduceListing,
  getListingsForAccount,
} from "./produce-storage.js";
import {
  formatProduceDate,
  releaseAllObjectUrls,
  trackObjectUrl,
} from "./sell-produce-shared.js";

let pendingDeleteId = null;

async function renderMyProduceSection(account) {
  const container = document.getElementById("kc-my-produce-list");
  const feedbackEl = document.getElementById("kc-my-produce-feedback");
  if (!container) {
    return;
  }

  releaseAllObjectUrls();
  const state = await getListingsForAccount(account.id);
  if (!state.ok) {
    showBanner(feedbackEl, "error", t(state.errorKey || "errors.backendUnavailable"));
    container.innerHTML = "";
    return;
  }

  if (state.corrupted) {
    showBanner(feedbackEl, "warning", t("errors.backendUnavailable"));
  }

  if (state.listings.length === 0) {
    container.innerHTML = `
      <div class="kc-empty-state">
        <p><strong>${t("myProduce.emptyTitle")}</strong></p>
        <p>${t("myProduce.emptyDesc")}</p>
        <a href="./pages/sell-produce.html" class="kc-btn kc-btn-primary">
          <span>${t("myProduce.sellNewButton")}</span>
        </a>
      </div>
    `;
    return;
  }

  const lang = getCurrentLanguage();
  const grid = document.createElement("div");
  grid.className = "kc-produce-grid";

  for (const listing of state.listings) {
    const card = document.createElement("article");
    card.className = "kc-produce-card";
    card.dataset.listingId = listing.id;

    const cropLabel = getCropDisplayName(listing, t);
    const catLabel = getCategoryDisplayName(listing.category_id, t);
    const unitLabel = t(`produce.units.${listing.unit}`);
    const gradeLabel = t(`produce.grades.${listing.grade}`);
    const prefLabel = t(`produceDetails.sellingPreferences.${listing.sellingPreference}`);
    const dateLabel = formatProduceDate(listing.createdAt, lang);
    const statusLabel = t(`myProduce.statuses.${listing.status || "active"}`);
    const priceText =
      listing.expectedPricePerKg !== null &&
      listing.expectedPricePerKg !== undefined &&
      listing.expectedPricePerKg !== ""
        ? `₹${listing.expectedPricePerKg} / ${t("produce.units.kg")}`
        : t("review.notProvided");

    card.innerHTML = `
      <div class="kc-produce-card-top">
        <div class="kc-produce-thumb-slot"></div>
        <div style="min-width: 0; flex: 1;">
          <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
            <h3 class="kc-sp-item-title"></h3>
            <span class="kc-status-pill kc-status-active"></span>
          </div>
          <p class="kc-sp-item-sub"></p>
        </div>
      </div>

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
          <dt>${t("myProduce.priceLabel")}</dt>
          <dd></dd>
        </div>
        <div class="kc-review-row">
          <dt>${t("myProduce.submittedLabel")}</dt>
          <dd></dd>
        </div>
        <div class="kc-review-row">
          <dt>${t("produceDetails.sellingPreferenceLabel")}</dt>
          <dd></dd>
        </div>
      </dl>

      <div class="kc-produce-card-actions">
        <a href="./pages/produce-details.html?edit=${encodeURIComponent(listing.id)}" class="kc-btn kc-btn-secondary">
          <span>${t("common.edit")}</span>
        </a>
        <button type="button" class="kc-btn kc-btn-danger-outline" data-delete-id="${listing.id}">
          <span>${t("myProduce.deleteButton")}</span>
        </button>
      </div>
    `;

    card.querySelector(".kc-sp-item-title").textContent = cropLabel;
    card.querySelector(".kc-status-active").textContent = statusLabel;
    card.querySelector(".kc-sp-item-sub").textContent = catLabel;

    const dds = card.querySelectorAll("dd");
    dds[0].textContent = `${listing.quantity} ${unitLabel}`;
    dds[1].textContent = gradeLabel;
    dds[2].textContent = priceText;
    dds[3].textContent = dateLabel;
    dds[4].textContent = prefLabel;

    const thumbSlot = card.querySelector(".kc-produce-thumb-slot");
    if (listing.imageId) {
      const imgRes = await createStoredImageObjectUrl(listing.imageId);
      if (imgRes.ok && imgRes.url) {
        trackObjectUrl(imgRes.url);
        const img = document.createElement("img");
        img.className = "kc-produce-thumb";
        img.src = imgRes.url;
        img.alt = cropLabel;
        thumbSlot.appendChild(img);
      } else {
        thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("package")}</div>`;
      }
    } else {
      thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("package")}</div>`;
    }

    if (pendingDeleteId === listing.id) {
      const confirmBox = document.createElement("div");
      confirmBox.className = "kc-inline-confirm";
      confirmBox.setAttribute("role", "alertdialog");
      confirmBox.innerHTML = `
        <p>${t("myProduce.confirmDeletePrompt")}</p>
        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
          <button type="button" class="kc-btn kc-btn-danger-outline" data-confirm-delete="${listing.id}">${t("myProduce.confirmDeleteYes")}</button>
          <button type="button" class="kc-btn kc-btn-secondary" data-cancel-delete="true">${t("myProduce.confirmDeleteCancel")}</button>
        </div>
      `;
      card.appendChild(confirmBox);
    }

    grid.appendChild(card);
  }

  container.innerHTML = "";
  container.appendChild(grid);

  grid.addEventListener("click", async (event) => {
    const deleteBtn = event.target.closest("[data-delete-id]");
    if (deleteBtn) {
      pendingDeleteId = deleteBtn.getAttribute("data-delete-id");
      await renderMyProduceSection(account);
      return;
    }

    const cancelBtn = event.target.closest("[data-cancel-delete]");
    if (cancelBtn) {
      pendingDeleteId = null;
      await renderMyProduceSection(account);
      return;
    }

    const confirmBtn = event.target.closest("[data-confirm-delete]");
    if (confirmBtn) {
      const targetId = confirmBtn.getAttribute("data-confirm-delete");
      const res = await deleteProduceListing(account.id, targetId);
      pendingDeleteId = null;
      if (!res.ok) {
        showBanner(feedbackEl, "error", t(res.errorKey || "produceErrors.listingNotFound"));
      } else {
        showBanner(feedbackEl, "success", t("myProduce.deleteSuccess"));
      }
      await renderMyProduceSection(account);
    }
  });
}

initPortalDashboard("small-farmer", {
  onDashboardRender: async ({ account }) => {
    await renderMyProduceSection(account);
    await renderSellerOffersPanel("kc-sf-offers-list", account, {
      mode: "all",
      feedbackId: "kc-sf-offers-feedback",
      onChanged: async () => {
        await renderMyProduceSection(account);
      },
    });
  },
});
