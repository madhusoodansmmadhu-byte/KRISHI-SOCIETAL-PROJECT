import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  getCategoryDisplayName,
  getCropDisplayName,
} from "../../small-farmer/js/produce-catalogue.js";
import {
  getMarketplaceListingById,
  loadMarketplaceImageUrl,
} from "./marketplace-service.js";
import {
  submitPurchaseRequest,
  validatePurchaseRequestInput,
} from "./purchase-requests.js";
import {
  formatBuyerDate,
  formatBuyerNumber,
  initBuyerPage,
  releaseAllBuyerObjectUrls,
  resolveGradeLabel,
  resolveUnitLabel,
  t,
  trackBuyerObjectUrl,
} from "./buyer-shared.js";

async function runBuyerProduceDetails() {
  const params = new URLSearchParams(window.location.search);
  const listingId = params.get("id");
  const source = params.get("source") || "";

  let accountRef = null;
  let listing = null;
  let pendingDraft = null;
  let isSubmitting = false;

  const active = await initBuyerPage({
    activeNav: "browse",
    onLanguageUpdated: () => renderListingDetails(),
  });
  if (!active) return;

  accountRef = active.account;
  listing = await getMarketplaceListingById(accountRef, listingId, source);

  const unavailWrap = document.getElementById("kc-bdp-unavailable");
  const contentWrap = document.getElementById("kc-bdp-content");
  const summaryWrap = document.getElementById("kc-bdp-summary");
  const ctaWrap = document.getElementById("kc-bdp-cta-wrap");
  const reqForm = document.getElementById("kc-bdp-request-form");
  const reviewBox = document.getElementById("kc-bdp-review-box");
  const successBox = document.getElementById("kc-bdp-success-box");
  const reqErrorBanner = document.getElementById("kc-bdp-req-error");

  const backHref = source === "bulk" ? "./bulk-produce.html" : "./nearby-produce.html";
  document.getElementById("kc-bdp-back-link").href = backHref;
  document.getElementById("kc-bdp-back-browse").href = backHref;

  if (!listing) {
    unavailWrap.hidden = false;
    contentWrap.hidden = true;
    return;
  }

  unavailWrap.hidden = true;
  contentWrap.hidden = false;

  async function renderListingDetails() {
    if (!listing || !summaryWrap) return;
    releaseAllBuyerObjectUrls();
    const lang = getCurrentLanguage();

    const cropLabel = getCropDisplayName({ crop_id: listing.cropId, produce_name: listing.cropName }, t);
    const catLabel = getCategoryDisplayName(listing.categoryId, t);
    const unitLabel = resolveUnitLabel(listing.unit);

    const gradesDisplay = (listing.gradeBreakdown ?? [])
      .map((g) => `${resolveGradeLabel(g.gradeId, listing.gradeNamespace)}: ${formatBuyerNumber(g.quantity)} ${resolveUnitLabel(g.unit)}`)
      .join(" | ");

    const priceDisplay =
      listing.expectedPricePerKg !== null && listing.expectedPricePerKg !== undefined
        ? `₹${formatBuyerNumber(listing.expectedPricePerKg)} / ${t("produce.units.kg")} (${t("buyerPortal.filters.priceFixed")})`
        : t("buyerPortal.common.negotiablePrice");

    const locFull = [
      listing.location?.village,
      listing.location?.taluk,
      listing.location?.district,
      listing.location?.state,
    ]
      .filter(Boolean)
      .join(", ");

    const harvestDateText = listing.isPreHarvestEstimate
      ? listing.expectedHarvestDate
        ? `${formatBuyerDate(listing.expectedHarvestDate, lang)} (${t("buyerPortal.browse.expectedSupplyBadge")})`
        : t("review.notProvided")
      : listing.harvestDate
        ? formatBuyerDate(listing.harvestDate, lang)
        : t("review.notProvided");

    const sourceBadge =
      listing.marketplaceSource === "nearby"
        ? t("buyerPortal.nearby.title")
        : t("buyerPortal.bulk.title");

    summaryWrap.innerHTML = `
      <div class="kc-b-detail-hero">
        <div class="kc-b-detail-img-box" id="kc-bdp-img-box">
          <div class="kc-b-listing-placeholder">
            ${renderIcon("package")}
            <span>${catLabel}</span>
          </div>
        </div>

        <div>
          <div class="kc-f-badge-row" style="margin-bottom: 0.5rem;">
            <span class="kc-badge">${sourceBadge}</span>
            ${
              listing.isPreHarvestEstimate
                ? `<span class="kc-f-pill kc-f-pill-estimate">${t("buyerPortal.browse.expectedSupplyBadge")}</span>`
                : `<span class="kc-f-pill kc-f-pill-confirmed">${t("buyerPortal.browse.confirmedStockBadge")}</span>`
            }
            ${
              listing.isCombined
                ? `<span class="kc-f-pill kc-f-pill-combined">${t("farmerPortal.myProduce.combinedType")}</span>`
                : listing.isCollective
                  ? `<span class="kc-f-pill kc-f-pill-private">${t("buyerPortal.browse.collectiveBadge")}</span>`
                  : ""
            }
          </div>

          <h1 class="kc-page-title">${cropLabel}${listing.variety ? ` (${listing.variety})` : ""}</h1>
          <p class="kc-page-subtitle">${catLabel}</p>
          <p class="kc-b-listing-price" style="margin: 0.65rem 0;">${priceDisplay}</p>

          <dl class="kc-review-dl">
            <div class="kc-review-row"><dt>${t("buyerPortal.details.listingQtyLabel")}</dt><dd>${formatBuyerNumber(listing.listingQuantity)} ${unitLabel}</dd></div>
            <div class="kc-review-row"><dt>${t("buyerPortal.common.availableLabel")}</dt><dd><strong>${formatBuyerNumber(listing.availableQuantity)} ${unitLabel}</strong></dd></div>
            <div class="kc-review-row"><dt>${t("myProduce.gradeLabel")}</dt><dd>${gradesDisplay}</dd></div>
            <div class="kc-review-row"><dt>${listing.isPreHarvestEstimate ? t("farmerPortal.farms.expectedHarvestLabel") : t("produceDetails.harvestDateLabel")}</dt><dd>${harvestDateText}</dd></div>
            <div class="kc-review-row"><dt>${t("buyerPortal.common.farmerLabel")}</dt><dd></dd></div>
            ${listing.farmName ? `<div class="kc-review-row"><dt>${t("farmerPortal.farms.farmLabel")}</dt><dd></dd></div>` : ""}
            <div class="kc-review-row"><dt>${t("dashboard.locationLabel")}</dt><dd>${locFull}${listing.distanceKm !== null && listing.distanceKm !== undefined ? ` (${listing.distanceKm} ${t("buyerPortal.common.kmAway")})` : ""}</dd></div>
            <div class="kc-review-row"><dt>${t("buyerPortal.details.fulfilmentInfoLabel")}</dt><dd>${t("buyerPortal.details.fulfilmentInfoValue")}</dd></div>
          </dl>
        </div>
      </div>

      ${
        listing.description
          ? `<div class="kc-review-section"><strong data-i18n="produceDetails.descriptionLabel">${t("produceDetails.descriptionLabel")}</strong><p style="margin: 0.35rem 0 0;" id="kc-bdp-desc"></p></div>`
          : ""
      }

      ${
        listing.isCombined && Array.isArray(listing.contributions)
          ? `
        <div class="kc-review-section">
          <div class="kc-review-header">
            <h2 class="kc-review-heading">${t("farmerPortal.combined.contributionsLabel")}</h2>
          </div>
          <ul class="kc-f-list">
            ${listing.contributions
              .map(
                (c) => `
              <li class="kc-f-list-item">
                <div><strong>${c.farmName}</strong> (${[c.farmLocation?.village, c.farmLocation?.district].filter(Boolean).join(", ")})</div>
                <span>${formatBuyerNumber(c.quantity)} ${resolveUnitLabel(c.unit)}</span>
              </li>
            `,
              )
              .join("")}
          </ul>
        </div>`
          : ""
      }
    `;

    // Safe text assignments for user-entered fields
    const dds = summaryWrap.querySelectorAll(".kc-review-dl dd");
    dds[4].textContent = listing.sellerName || t("buyerPortal.common.localFarmer");
    if (listing.farmName) {
      dds[5].textContent = listing.farmName;
    }
    const descP = document.getElementById("kc-bdp-desc");
    if (descP) descP.textContent = listing.description;

    if (listing.imageId) {
      const url = await loadMarketplaceImageUrl(listing.imageId, listing.imageDbKind);
      if (url) {
        trackBuyerObjectUrl(url);
        const imgBox = document.getElementById("kc-bdp-img-box");
        imgBox.innerHTML = `<img src="${url}" alt="" />`;
        imgBox.querySelector("img").alt = cropLabel;
      }
    }

    // Populate unit select on form
    const unitSel = document.getElementById("req-unit");
    if (unitSel) {
      const units = ["kg", "quintal", "tonne"];
      const current = unitSel.value || (listing.unit === "ton" ? "tonne" : listing.unit);
      unitSel.innerHTML = units
        .map((u) => `<option value="${u}" ${u === current ? "selected" : ""}>${t(`farmerPortal.units.${u}`)}</option>`)
        .join("");
    }
  }

  await renderListingDetails();

  document.getElementById("kc-bdp-open-request")?.addEventListener("click", () => {
    ctaWrap.hidden = true;
    reqForm.hidden = false;
    reviewBox.hidden = true;
    document.getElementById("req-qty")?.focus();
  });

  document.getElementById("kc-bdp-cancel-form")?.addEventListener("click", () => {
    reqForm.hidden = true;
    ctaWrap.hidden = false;
    showBanner(reqErrorBanner, "error", "");
  });

  function clearFieldErrors() {
    ["qty", "price", "fulfilment"].forEach((k) => {
      const err = document.getElementById(`req-${k}-error`);
      if (err) err.textContent = "";
    });
    ["req-qty", "req-price"].forEach((id) => {
      document.getElementById(id)?.classList.remove("is-invalid");
    });
  }

  reqForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors();
    showBanner(reqErrorBanner, "error", "");

    const qty = document.getElementById("req-qty").value.trim();
    const unit = document.getElementById("req-unit").value;
    const price = document.getElementById("req-price").value.trim();
    const fulfilment = document.querySelector('input[name="req-fulfilment"]:checked')?.value || "";
    const message = document.getElementById("req-message").value;

    const check = await validatePurchaseRequestInput(
      {
        requestedQuantity: qty,
        requestedUnit: unit,
        expectedPricePerUnit: price,
        fulfilmentPreference: fulfilment,
      },
      listing,
    );

    if (!check.valid) {
      if (check.errors.requestedQuantity) {
        document.getElementById("req-qty")?.classList.add("is-invalid");
        document.getElementById("req-qty-error").textContent = t(check.errors.requestedQuantity);
      }
      if (check.errors.expectedPricePerUnit) {
        document.getElementById("req-price")?.classList.add("is-invalid");
        document.getElementById("req-price-error").textContent = t(check.errors.expectedPricePerUnit);
      }
      if (check.errors.fulfilmentPreference) {
        document.getElementById("req-fulfilment-error").textContent = t(check.errors.fulfilmentPreference);
      }
      showBanner(reqErrorBanner, "error", t("validation.fixErrors"));
      return;
    }

    pendingDraft = {
      requestedQuantity: qty,
      requestedUnit: unit,
      expectedPricePerUnit: price,
      fulfilmentPreference: fulfilment,
      buyerMessage: message,
    };

    const reviewDl = document.getElementById("kc-bdp-review-dl");
    const cropLabel = getCropDisplayName({ crop_id: listing.cropId, produce_name: listing.cropName }, t);
    reviewDl.innerHTML = `
      <div class="kc-review-row"><dt>${t("produceDetails.cropLabel")}</dt><dd></dd></div>
      <div class="kc-review-row"><dt>${t("buyerPortal.request.quantityLabel")}</dt><dd></dd></div>
      <div class="kc-review-row"><dt>${t("buyerPortal.request.expectedPriceLabel")}</dt><dd></dd></div>
      <div class="kc-review-row"><dt>${t("buyerPortal.request.fulfilmentLabel")}</dt><dd></dd></div>
      <div class="kc-review-row" style="grid-column: 1 / -1;"><dt>${t("buyerPortal.request.messageLabel")}</dt><dd></dd></div>
    `;
    const dds = reviewDl.querySelectorAll("dd");
    dds[0].textContent = cropLabel;
    dds[1].textContent = `${formatBuyerNumber(qty)} ${resolveUnitLabel(unit)}`;
    dds[2].textContent = price ? `₹${formatBuyerNumber(price)}` : t("buyerPortal.common.negotiablePrice");
    dds[3].textContent = t(`buyerPortal.request.fulfilmentOptions.${fulfilment}`);
    dds[4].textContent = message.trim() || t("review.notProvided");

    reqForm.hidden = true;
    reviewBox.hidden = false;
  });

  document.getElementById("kc-bdp-edit-req")?.addEventListener("click", () => {
    reviewBox.hidden = true;
    reqForm.hidden = false;
  });

  const confirmBtn = document.getElementById("kc-bdp-confirm-submit");
  confirmBtn?.addEventListener("click", async () => {
    if (isSubmitting || !pendingDraft) return;
    isSubmitting = true;
    confirmBtn.disabled = true;

    try {
      // Re-fetch live listing right before submission to prevent stale stock issues
      const liveListing = await getMarketplaceListingById(accountRef, listing.id, listing.marketplaceSource);
      const res = await submitPurchaseRequest({
        buyerAccount: accountRef,
        listing: liveListing,
        ...pendingDraft,
      });

      if (!res.ok) {
        reviewBox.hidden = true;
        reqForm.hidden = false;
        showBanner(reqErrorBanner, "error", t(res.errorKey || "validation.fixErrors"));
        return;
      }

      reviewBox.hidden = true;
      successBox.hidden = false;
    } finally {
      isSubmitting = false;
      confirmBtn.disabled = false;
    }
  });
}

runBuyerProduceDetails();
