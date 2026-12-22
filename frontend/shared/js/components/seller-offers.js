/**
 * Shared Seller Offers & Orders component used by Small Farmer Dashboard and
 * Farmer Portal (Buyer Offers & My Orders pages) to inspect and respond to
 * Buyer purchase requests and counteroffers using the shared negotiation state machine.
 */

import { getCurrentLanguage, t } from "../onboarding/language.js";
import { showBanner } from "./language-switcher.js";
import { getCropDisplayName } from "../../../small-farmer/js/produce-catalogue.js";
import { getRequestsForSeller } from "../../../buyer/js/buyer-storage.js";
import {
  cancelOrderOrRequest,
  completeConfirmedOrder,
  confirmAcceptedOrder,
  sellerAcceptRequest,
  sellerRejectRequest,
  sellerSendCounteroffer,
} from "../../../buyer/js/negotiations.js";

function formatNumber(val, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return Number(num.toFixed(decimals)).toLocaleString("en-IN");
}

function formatDate(isoStr, lang = "en") {
  if (!isoStr) return "";
  try {
    const locale = lang === "kn" ? "kn-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    return new Date(isoStr).toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return String(isoStr).slice(0, 10);
  }
}

function formatDateTime(isoStr, lang = "en") {
  if (!isoStr) return "";
  try {
    const locale = lang === "kn" ? "kn-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    return new Date(isoStr).toLocaleString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(isoStr).slice(0, 16);
  }
}

function unitLabel(unit) {
  const normalized = unit === "ton" ? "tonne" : unit || "kg";
  return t(`farmerPortal.units.${normalized}`);
}

function gradeLabel(gradeId, gradeNamespace = "small_farmer") {
  if (!gradeId) return t("review.notProvided");
  if (gradeNamespace === "farmer") {
    return t(`farmerPortal.grades.${gradeId}`);
  }
  return t(`produce.grades.${gradeId}`);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Render and wire interactive incoming Buyer requests / orders inside `containerId`.
 * @param {string} containerId
 * @param {object} sellerAccount
 * @param {object} [options]
 * @param {"all"|"offers"|"orders"} [options.mode="all"]
 * @param {string} [options.feedbackId]
 * @param {Function} [options.onChanged]
 */
export async function renderSellerOffersPanel(containerId, sellerAccount, options = {}) {
  const container = document.getElementById(containerId);
  if (!container || !sellerAccount) return;

  const mode = options.mode || "all";
  const feedbackEl = options.feedbackId ? document.getElementById(options.feedbackId) : null;
  let expandedId = null;
  let counterBoxId = null;

  async function render() {
    const lang = getCurrentLanguage();
    const state = await getRequestsForSeller(sellerAccount.id);
    const all = state.requests ?? [];

    const filtered = all.filter((r) => {
      if (mode === "offers") {
        return ["submitted", "counteroffer"].includes(r.status);
      }
      if (mode === "orders") {
        return ["accepted", "confirmed", "completed", "cancelled", "rejected"].includes(r.status);
      }
      return true;
    });

    if (filtered.length === 0) {
      const emptyTitle =
        mode === "orders" ? t("farmerPortal.orders.emptyTitle") : t("sellerOffers.emptyTitle");
      const emptyDesc =
        mode === "orders" ? t("farmerPortal.orders.emptyDesc") : t("sellerOffers.emptyDesc");
      container.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${escapeHtml(emptyTitle)}</strong></p>
          <p>${escapeHtml(emptyDesc)}</p>
        </div>
      `;
      return;
    }

    const stack = document.createElement("div");
    stack.className = "kc-sp-items-stack";

    for (const r of filtered) {
      const card = document.createElement("article");
      card.className = "kc-produce-card";

      const cropName = getCropDisplayName({ crop_id: r.cropId, produce_name: r.cropName }, t);
      const statusBadgeClass = ["accepted", "confirmed", "completed"].includes(r.status)
        ? "kc-f-pill-confirmed"
        : r.status === "counteroffer"
          ? "kc-f-pill-estimate"
          : ["rejected", "cancelled"].includes(r.status)
            ? "kc-f-pill-danger"
            : "kc-f-pill-private";

      const agreedQtyText =
        r.agreedQuantity !== null && r.agreedQuantity !== undefined
          ? `${formatNumber(r.agreedQuantity)} ${unitLabel(r.agreedUnit)}`
          : t("review.notProvided");

      const agreedPriceText =
        r.agreedPricePerUnit !== null && r.agreedPricePerUnit !== undefined
          ? `₹${formatNumber(r.agreedPricePerUnit)}`
          : r.expectedPricePerUnit !== null && r.expectedPricePerUnit !== undefined
            ? `₹${formatNumber(r.expectedPricePerUnit)} (${t("buyerPortal.orders.requestedTag")})`
            : t("buyerPortal.common.negotiablePrice");

      const canSellerRespond =
        r.status === "submitted" || (r.status === "counteroffer" && r.latestOfferBy === "buyer");
      const isWaitingBuyer = r.status === "counteroffer" && r.latestOfferBy === "seller";
      const isExpanded = expandedId === r.id;
      const isCounterOpen = counterBoxId === r.id;

      const offeredPriceFmt =
        r.latestOfferedPricePerUnit !== null && r.latestOfferedPricePerUnit !== undefined
          ? `₹${formatNumber(r.latestOfferedPricePerUnit)}`
          : t("buyerPortal.common.negotiablePrice");

      const buyerLocation = r.buyerLocation || r.buyerLocationText || "";

      card.innerHTML = `
        <div class="kc-produce-card-top">
          <div style="min-width: 0; flex: 1;">
            <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
              <h3 class="kc-sp-item-title">${escapeHtml(cropName)}</h3>
              <span class="kc-f-pill ${statusBadgeClass}">${escapeHtml(t(`buyerPortal.orderStatuses.${r.status}`))}</span>
            </div>
            <p class="kc-sp-item-sub">${escapeHtml(t("sellerOffers.buyerLabel"))}: ${escapeHtml(r.buyerName)}${buyerLocation ? ` (${escapeHtml(buyerLocation)})` : ""}</p>
          </div>
        </div>

        <dl class="kc-review-dl">
          <div class="kc-review-row"><dt>${escapeHtml(t("buyerPortal.orders.requestedQtyLabel"))}</dt><dd>${formatNumber(r.requestedQuantity)} ${escapeHtml(unitLabel(r.requestedUnit))}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("buyerPortal.orders.agreedQtyLabel"))}</dt><dd>${escapeHtml(agreedQtyText)}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("buyerPortal.orders.agreedPriceLabel"))}</dt><dd>${escapeHtml(agreedPriceText)}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("myProduce.gradeLabel"))}</dt><dd>${escapeHtml(gradeLabel(r.gradeId, r.gradeNamespace))}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("buyerPortal.request.fulfilmentLabel"))}</dt><dd>${escapeHtml(t(`buyerPortal.request.fulfilmentOptions.${r.fulfilmentPreference}`))}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("buyerPortal.orders.requestDateLabel"))}</dt><dd>${escapeHtml(formatDate(r.createdAt, lang))}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("sellerOffers.reservedLabel"))}</dt><dd>${escapeHtml(r.stockReserved ? t("sellerOffers.yes") : t("sellerOffers.no"))}</dd></div>
        </dl>

        ${
          r.status === "counteroffer" && r.latestOfferBy === "buyer"
            ? `
          <div class="kc-alert kc-alert-warning" style="margin-bottom: 0;">
            <span>${escapeHtml(
              t("sellerOffers.buyerCounterNotice", {
                qty: formatNumber(r.latestOfferedQuantity),
                unit: unitLabel(r.latestOfferedUnit),
                price: offeredPriceFmt,
              }),
            )}</span>
          </div>`
            : ""
        }

        ${
          isWaitingBuyer
            ? `
          <div class="kc-alert kc-alert-info" style="margin-bottom: 0;">
            <span>${escapeHtml(
              t("sellerOffers.waitingBuyerNotice", {
                qty: formatNumber(r.latestOfferedQuantity),
                unit: unitLabel(r.latestOfferedUnit),
                price: offeredPriceFmt,
              }),
            )}</span>
          </div>`
            : ""
        }

        <div class="kc-produce-card-actions">
          <button type="button" class="kc-btn kc-btn-secondary" data-so-history="${r.id}">
            <span>${escapeHtml(isExpanded ? t("buyerPortal.orders.hideHistory") : t("buyerPortal.orders.viewHistory"))}</span>
          </button>

          ${
            options.enableFarmerPriceCalculator
              ? `<button type="button" class="kc-btn kc-btn-secondary" data-so-analyze="${r.id}">${escapeHtml(t("priceEngine.analyzeButton"))}</button>`
              : ""
          }

          ${
            canSellerRespond
              ? `
            <button type="button" class="kc-btn kc-btn-primary" data-so-accept="${r.id}">${escapeHtml(t("sellerOffers.acceptButton"))}</button>
            <button type="button" class="kc-btn kc-btn-secondary" data-so-open-counter="${r.id}">${escapeHtml(t("sellerOffers.counterofferButton"))}</button>
            <button type="button" class="kc-btn kc-btn-danger-outline" data-so-reject="${r.id}">${escapeHtml(t("buyerPortal.orders.rejectButton"))}</button>
          `
              : ""
          }

          ${
            r.status === "accepted"
              ? `<button type="button" class="kc-btn kc-btn-primary" data-so-confirm="${r.id}">${escapeHtml(t("buyerPortal.orders.confirmOrderButton"))}</button>`
              : ""
          }

          ${
            r.status === "confirmed"
              ? `<button type="button" class="kc-btn kc-btn-primary" data-so-complete="${r.id}">${escapeHtml(t("sellerOffers.markCompletedButton"))}</button>`
              : ""
          }

          ${
            ["accepted", "confirmed"].includes(r.status)
              ? `<button type="button" class="kc-btn kc-btn-danger-outline" data-so-cancel="${r.id}">${escapeHtml(t("buyerPortal.orders.cancelOrderButton"))}</button>`
              : ""
          }
        </div>

        ${
          isCounterOpen
            ? `
          <div class="kc-conditional-box">
            <h4 class="kc-panel-title" style="font-size: 1rem;">${escapeHtml(t("sellerOffers.counterofferButton"))}</h4>
            <div class="kc-form-grid kc-form-grid-2">
              <div class="kc-field">
                <label class="kc-label" for="so-qty-${r.id}">${escapeHtml(t("buyerPortal.request.quantityLabel"))} (${escapeHtml(unitLabel(r.latestOfferedUnit ?? r.requestedUnit))})</label>
                <input type="number" step="0.01" min="0.01" class="kc-input" id="so-qty-${r.id}" value="${r.latestOfferedQuantity ?? r.requestedQuantity}" />
              </div>
              <div class="kc-field">
                <label class="kc-label" for="so-price-${r.id}">${escapeHtml(t("buyerPortal.request.expectedPriceLabel"))}</label>
                <input type="number" step="0.5" min="0" class="kc-input" id="so-price-${r.id}" value="${r.latestOfferedPricePerUnit ?? r.expectedPricePerUnit ?? ""}" />
              </div>
              <div class="kc-field kc-form-col-span-2">
                <label class="kc-label" for="so-msg-${r.id}">${escapeHtml(t("buyerPortal.request.messageLabel"))}</label>
                <input type="text" class="kc-input" id="so-msg-${r.id}" />
              </div>
            </div>
            <div style="margin-top: 0.75rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <button type="button" class="kc-btn kc-btn-primary" data-so-submit-counter="${r.id}">${escapeHtml(t("buyerPortal.request.confirmSubmitButton"))}</button>
              <button type="button" class="kc-btn kc-btn-secondary" data-so-close-counter="true">${escapeHtml(t("myProduce.confirmDeleteCancel"))}</button>
            </div>
          </div>`
            : ""
        }

        ${
          isExpanded
            ? `
          <div style="margin-top: 0.5rem; padding-top: 0.75rem; border-top: 1px solid var(--kc-border);">
            <strong>${escapeHtml(t("farmerPortal.myProduce.historyHeading"))}</strong>
            <ul class="kc-b-timeline">
              ${(r.negotiationHistory ?? [])
                .slice()
                .reverse()
                .map(
                  (h) => `
                <li class="kc-b-timeline-item">
                  <div style="display: flex; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
                    <strong>${escapeHtml(t(`buyerPortal.orders.historyActions.${h.action}`))} (${escapeHtml(h.actorRole === "buyer" ? t("roles.buyer.title") : t("buyerPortal.common.farmerLabel"))})</strong>
                    <span class="kc-f-stat-sub">${escapeHtml(formatDateTime(h.timestamp, lang))}</span>
                  </div>
                  <div>
                    ${formatNumber(h.quantity)} ${escapeHtml(unitLabel(h.unit))}
                    ${h.pricePerUnit !== null && h.pricePerUnit !== undefined ? ` • ₹${formatNumber(h.pricePerUnit)}` : ""}
                  </div>
                  ${h.message ? `<div class="kc-f-stat-sub">${escapeHtml(h.message)}</div>` : ""}
                </li>`,
                )
                .join("")}
            </ul>
          </div>`
            : ""
        }
      `;

      stack.appendChild(card);
    }

    container.innerHTML = "";
    container.appendChild(stack);
  }

  container.onclick = async (event) => {
    const historyBtn = event.target.closest("[data-so-history]");
    if (historyBtn) {
      const id = historyBtn.dataset.soHistory;
      expandedId = expandedId === id ? null : id;
      await render();
      return;
    }

    const openCounterBtn = event.target.closest("[data-so-open-counter]");
    if (openCounterBtn) {
      counterBoxId = openCounterBtn.dataset.soOpenCounter;
      await render();
      return;
    }

    if (event.target.closest("[data-so-close-counter]")) {
      counterBoxId = null;
      render();
      return;
    }

    const notifyDone = async (res, successKey) => {
      if (!res.ok) {
        if (feedbackEl) showBanner(feedbackEl, "error", t(res.errorKey));
        return;
      }
      counterBoxId = null;
      if (feedbackEl) showBanner(feedbackEl, "success", t(successKey));
      await render();
      if (typeof options.onChanged === "function") {
        await options.onChanged(res.request);
      }
    };

    const acceptBtn = event.target.closest("[data-so-accept]");
    if (acceptBtn) {
      await notifyDone(
        await sellerAcceptRequest(sellerAccount, acceptBtn.dataset.soAccept),
        "sellerOffers.acceptedSuccess",
      );
      return;
    }

    const rejectBtn = event.target.closest("[data-so-reject]");
    if (rejectBtn) {
      await notifyDone(
        await sellerRejectRequest(sellerAccount, rejectBtn.dataset.soReject),
        "sellerOffers.rejectedSuccess",
      );
      return;
    }

    const submitCounterBtn = event.target.closest("[data-so-submit-counter]");
    if (submitCounterBtn) {
      const id = submitCounterBtn.dataset.soSubmitCounter;
      const requestState = await getRequestsForSeller(sellerAccount.id);
      const req = (requestState.requests ?? []).find((x) => x.id === id);
      const qtyVal = document.getElementById(`so-qty-${id}`)?.value;
      const priceVal = document.getElementById(`so-price-${id}`)?.value;
      const msgVal = document.getElementById(`so-msg-${id}`)?.value;
      await notifyDone(
        await sellerSendCounteroffer(sellerAccount, id, {
          quantity: qtyVal,
          unit: req?.latestOfferedUnit ?? req?.requestedUnit ?? "kg",
          pricePerUnit: priceVal,
          message: msgVal,
        }),
        "sellerOffers.counterSentSuccess",
      );
      return;
    }

    const confirmBtn = event.target.closest("[data-so-confirm]");
    if (confirmBtn) {
      await notifyDone(
        await confirmAcceptedOrder(sellerAccount, confirmBtn.dataset.soConfirm),
        "sellerOffers.confirmedSuccess",
      );
      return;
    }

    const completeBtn = event.target.closest("[data-so-complete]");
    if (completeBtn) {
      await notifyDone(
        await completeConfirmedOrder(sellerAccount, completeBtn.dataset.soComplete),
        "sellerOffers.completedSuccess",
      );
      return;
    }

    const cancelBtn = event.target.closest("[data-so-cancel]");
    if (cancelBtn) {
      await notifyDone(
        await cancelOrderOrRequest(sellerAccount, cancelBtn.dataset.soCancel),
        "sellerOffers.cancelledSuccess",
      );
      return;
    }

    const analyzeBtn = event.target.closest("[data-so-analyze]");
    if (analyzeBtn && typeof options.onAnalyzeOffer === "function") {
      const requestState = await getRequestsForSeller(sellerAccount.id);
      const target = (requestState.requests ?? []).find(
        (x) => x.id === analyzeBtn.dataset.soAnalyze,
      );
      if (target) options.onAnalyzeOffer(target);
    }
  };

  await render();
}
