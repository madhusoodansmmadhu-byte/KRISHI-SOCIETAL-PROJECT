import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import { getCropDisplayName } from "../../small-farmer/js/produce-catalogue.js";
import { getRequestsForBuyer } from "./buyer-storage.js";
import { loadMarketplaceImageUrl } from "./marketplace-service.js";
import {
  buyerAcceptCounteroffer,
  buyerRejectCounteroffer,
  buyerSubmitCounteroffer,
  cancelOrderOrRequest,
  confirmAcceptedOrder,
} from "./negotiations.js";
import {
  formatBuyerDate,
  formatBuyerDateTime,
  formatBuyerNumber,
  initBuyerPage,
  refreshHeaderNotificationBadge,
  releaseAllBuyerObjectUrls,
  resolveGradeLabel,
  resolveUnitLabel,
  t,
  trackBuyerObjectUrl,
} from "./buyer-shared.js";

const ORDER_FILTERS = Object.freeze([
  { id: "all", key: "farmerPortal.myProduce.allOption" },
  { id: "submitted", key: "buyerPortal.orders.filters.pending" },
  { id: "counteroffer", key: "buyerPortal.orders.filters.negotiation" },
  { id: "accepted", key: "buyerPortal.orderStatuses.accepted" },
  { id: "confirmed", key: "buyerPortal.orderStatuses.confirmed" },
  { id: "completed", key: "buyerPortal.orderStatuses.completed" },
  { id: "closed", key: "buyerPortal.orders.filters.cancelledRejected" },
]);

async function runBuyerOrdersPage() {
  let accountRef = null;
  let activeFilter = "all";
  let expandedId = null;
  let counterBoxId = null;

  const active = await initBuyerPage({
    activeNav: "orders",
    onLanguageUpdated: async () => {
      renderStatusTabs();
      await renderOrdersList();
    },
  });
  if (!active) return;

  accountRef = active.account;
  const tabsEl = document.getElementById("kc-bo-status-tabs");
  const feedbackEl = document.getElementById("kc-bo-feedback");
  const listEl = document.getElementById("kc-bo-list");

  function renderStatusTabs() {
    if (!tabsEl) return;
    tabsEl.innerHTML = ORDER_FILTERS.map(
      (f) => `
      <button type="button" class="kc-b-status-chip ${activeFilter === f.id ? "is-active" : ""}" data-status-filter="${f.id}">
        ${t(f.key)}
      </button>
    `,
    ).join("");
  }

  async function renderOrdersList() {
    if (!listEl || !accountRef) return;
    releaseAllBuyerObjectUrls();
    const lang = getCurrentLanguage();

    const state = await getRequestsForBuyer(accountRef.id);
    const all = state.requests ?? [];

    const filtered = all.filter((r) => {
      if (activeFilter === "all") return true;
      if (activeFilter === "closed") {
        return r.status === "cancelled" || r.status === "rejected";
      }
      return r.status === activeFilter;
    });

    if (all.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.orders.emptyTitle")}</strong></p>
          <p>${t("buyerPortal.orders.emptyDesc")}</p>
          <a href="./nearby-produce.html" class="kc-btn kc-btn-primary">${t("buyerPortal.nav.browse")}</a>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.filters.noResultsTitle")}</strong></p>
        </div>
      `;
      return;
    }

    const stack = document.createElement("div");
    stack.className = "kc-sp-items-stack";

    for (const r of filtered) {
      const card = document.createElement("article");
      card.className = "kc-produce-card";
      const cropLabel = getCropDisplayName({ crop_id: r.cropId, produce_name: r.cropName }, t);
      const sourceLabel =
        r.marketplaceSource === "nearby"
          ? t("buyerPortal.nearby.title")
          : t("buyerPortal.bulk.title");
      const reqUnitLabel = resolveUnitLabel(r.requestedUnit);
      const agreedQtyText =
        r.agreedQuantity !== null && r.agreedQuantity !== undefined
          ? `${formatBuyerNumber(r.agreedQuantity)} ${resolveUnitLabel(r.agreedUnit)}`
          : t("review.notProvided");
      const agreedPriceText =
        r.agreedPricePerUnit !== null && r.agreedPricePerUnit !== undefined
          ? `₹${formatBuyerNumber(r.agreedPricePerUnit)}`
          : r.expectedPricePerUnit !== null && r.expectedPricePerUnit !== undefined
            ? `₹${formatBuyerNumber(r.expectedPricePerUnit)} (${t("buyerPortal.orders.requestedTag")})`
            : t("buyerPortal.common.negotiablePrice");

      const statusBadgeClass =
        ["accepted", "confirmed", "completed"].includes(r.status)
          ? "kc-f-pill-confirmed"
          : r.status === "counteroffer"
            ? "kc-f-pill-estimate"
            : ["rejected", "cancelled"].includes(r.status)
              ? "kc-f-pill-danger"
              : "kc-f-pill-private";

      const isExpanded = expandedId === r.id;
      const isCounterOpen = counterBoxId === r.id;

      card.innerHTML = `
        <div class="kc-produce-card-top">
          <div class="kc-produce-thumb-slot"></div>
          <div style="min-width: 0; flex: 1;">
            <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
              <h2 class="kc-sp-item-title"></h2>
              <div class="kc-f-badge-row">
                <span class="kc-f-pill kc-f-pill-private">${sourceLabel}</span>
                <span class="kc-f-pill ${statusBadgeClass}">${t(`buyerPortal.orderStatuses.${r.status}`)}</span>
              </div>
            </div>
            <p class="kc-sp-item-sub" data-seller-sub></p>
          </div>
        </div>

        <dl class="kc-review-dl">
          <div class="kc-review-row"><dt>${t("buyerPortal.orders.requestedQtyLabel")}</dt><dd>${formatBuyerNumber(r.requestedQuantity)} ${reqUnitLabel}</dd></div>
          <div class="kc-review-row"><dt>${t("buyerPortal.orders.agreedQtyLabel")}</dt><dd>${agreedQtyText}</dd></div>
          <div class="kc-review-row"><dt>${t("buyerPortal.orders.agreedPriceLabel")}</dt><dd>${agreedPriceText}</dd></div>
          <div class="kc-review-row"><dt>${t("buyerPortal.orders.requestDateLabel")}</dt><dd>${formatBuyerDate(r.createdAt, lang)}</dd></div>
          <div class="kc-review-row"><dt>${t("myProduce.gradeLabel")}</dt><dd>${resolveGradeLabel(r.gradeId, r.gradeNamespace)}</dd></div>
          <div class="kc-review-row"><dt>${t("buyerPortal.request.fulfilmentLabel")}</dt><dd>${t(`buyerPortal.request.fulfilmentOptions.${r.fulfilmentPreference}`)}</dd></div>
        </dl>

        ${
          r.status === "counteroffer" && r.latestOfferBy === "seller"
            ? `
          <div class="kc-alert kc-alert-warning" style="margin-bottom: 0;">
            <span>${t("buyerPortal.orders.counterofferNotice", {
              qty: formatBuyerNumber(r.latestOfferedQuantity),
              unit: resolveUnitLabel(r.latestOfferedUnit),
              price: r.latestOfferedPricePerUnit !== null ? `₹${formatBuyerNumber(r.latestOfferedPricePerUnit)}` : t("buyerPortal.common.negotiablePrice"),
            })}</span>
          </div>`
            : ""
        }

        <div class="kc-produce-card-actions">
          <button type="button" class="kc-btn kc-btn-secondary" data-toggle-history="${r.id}">
            <span>${isExpanded ? t("buyerPortal.orders.hideHistory") : t("buyerPortal.orders.viewHistory")}</span>
          </button>

          ${
            r.status === "counteroffer" && r.latestOfferBy === "seller"
              ? `
            <button type="button" class="kc-btn kc-btn-primary" data-accept-counter="${r.id}">${t("buyerPortal.orders.acceptCounterButton")}</button>
            <button type="button" class="kc-btn kc-btn-secondary" data-open-counter="${r.id}">${t("buyerPortal.orders.sendAnotherOffer")}</button>
            <button type="button" class="kc-btn kc-btn-danger-outline" data-reject-counter="${r.id}">${t("buyerPortal.orders.rejectButton")}</button>
          `
              : ""
          }

          ${
            r.status === "accepted"
              ? `<button type="button" class="kc-btn kc-btn-primary" data-confirm-order="${r.id}">${t("buyerPortal.orders.confirmOrderButton")}</button>`
              : ""
          }

          ${
            ["submitted", "counteroffer", "accepted", "confirmed"].includes(r.status)
              ? `<button type="button" class="kc-btn kc-btn-danger-outline" data-cancel-order="${r.id}">${t("buyerPortal.orders.cancelOrderButton")}</button>`
              : ""
          }
        </div>

        ${
          isCounterOpen
            ? `
          <div class="kc-conditional-box">
            <h3 class="kc-panel-title" style="font-size: 1rem;">${t("buyerPortal.orders.sendAnotherOffer")}</h3>
            <div class="kc-form-grid kc-form-grid-2">
              <div class="kc-field">
                <label class="kc-label">${t("buyerPortal.request.quantityLabel")}</label>
                <input type="number" step="0.01" min="0.01" class="kc-input" id="bc-qty-${r.id}" value="${r.latestOfferedQuantity ?? r.requestedQuantity}" />
              </div>
              <div class="kc-field">
                <label class="kc-label">${t("buyerPortal.request.expectedPriceLabel")}</label>
                <input type="number" step="0.5" min="0" class="kc-input" id="bc-price-${r.id}" value="${r.latestOfferedPricePerUnit ?? ""}" />
              </div>
              <div class="kc-field kc-form-col-span-2">
                <label class="kc-label">${t("buyerPortal.request.messageLabel")}</label>
                <input type="text" class="kc-input" id="bc-msg-${r.id}" />
              </div>
            </div>
            <div style="margin-top: 0.75rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <button type="button" class="kc-btn kc-btn-primary" data-submit-counter="${r.id}">${t("buyerPortal.request.confirmSubmitButton")}</button>
              <button type="button" class="kc-btn kc-btn-secondary" data-close-counter="true">${t("myProduce.confirmDeleteCancel")}</button>
            </div>
          </div>`
            : ""
        }

        ${
          isExpanded
            ? `
          <div style="margin-top: 0.5rem; padding-top: 0.75rem; border-top: 1px solid var(--kc-border);">
            <strong>${t("farmerPortal.myProduce.historyHeading")}</strong>
            <ul class="kc-b-timeline">
              ${(r.negotiationHistory ?? [])
                .slice()
                .reverse()
                .map(
                  (h) => `
                <li class="kc-b-timeline-item">
                  <div style="display: flex; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
                    <strong>${t(`buyerPortal.orders.historyActions.${h.action}`)} (${h.actorRole === "buyer" ? t("roles.buyer.title") : t("buyerPortal.common.farmerLabel")})</strong>
                    <span class="kc-f-stat-sub">${formatBuyerDateTime(h.timestamp, lang)}</span>
                  </div>
                  <div>
                    ${formatBuyerNumber(h.quantity)} ${resolveUnitLabel(h.unit)}
                    ${h.pricePerUnit !== null && h.pricePerUnit !== undefined ? ` • ₹${formatBuyerNumber(h.pricePerUnit)}` : ""}
                  </div>
                  ${h.message ? `<div class="kc-f-stat-sub"></div>` : ""}
                </li>
              `,
                )
                .join("")}
            </ul>
          </div>`
            : ""
        }
      `;

      card.querySelector(".kc-sp-item-title").textContent = cropLabel;
      card.querySelector("[data-seller-sub]").textContent = `${t("buyerPortal.common.farmerLabel")}: ${r.sellerName || t("buyerPortal.common.localFarmer")}`;

      if (isExpanded) {
        const msgNodes = card.querySelectorAll(".kc-b-timeline-item .kc-f-stat-sub:last-child");
        const revHist = (r.negotiationHistory ?? []).slice().reverse().filter((h) => Boolean(h.message));
        const histWithMsg = card.querySelectorAll(".kc-b-timeline-item");
        let idxMsg = 0;
        (r.negotiationHistory ?? []).slice().reverse().forEach((h, i) => {
          if (h.message) {
            const target = histWithMsg[i]?.querySelectorAll(".kc-f-stat-sub")?.[1];
            if (target) target.textContent = h.message;
            idxMsg += 1;
          }
        });
        void msgNodes;
        void revHist;
        void idxMsg;
      }

      const thumbSlot = card.querySelector(".kc-produce-thumb-slot");
      if (r.imageId) {
        const url = await loadMarketplaceImageUrl(r.imageId, r.imageDbKind);
        if (url) {
          trackBuyerObjectUrl(url);
          const img = document.createElement("img");
          img.className = "kc-produce-thumb";
          img.src = url;
          img.alt = cropLabel;
          thumbSlot.appendChild(img);
        } else {
          thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("package")}</div>`;
        }
      } else {
        thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("package")}</div>`;
      }

      stack.appendChild(card);
    }

    listEl.innerHTML = "";
    listEl.appendChild(stack);
  }

  renderStatusTabs();
  await renderOrdersList();

  tabsEl?.addEventListener("click", async (e) => {
    const chip = e.target.closest("[data-status-filter]");
    if (!chip) return;
    activeFilter = chip.getAttribute("data-status-filter");
    renderStatusTabs();
    await renderOrdersList();
  });

  listEl?.addEventListener("click", async (e) => {
    const toggleBtn = e.target.closest("[data-toggle-history]");
    if (toggleBtn) {
      const id = toggleBtn.getAttribute("data-toggle-history");
      expandedId = expandedId === id ? null : id;
      await renderOrdersList();
      return;
    }

    const openCounter = e.target.closest("[data-open-counter]");
    if (openCounter) {
      counterBoxId = openCounter.getAttribute("data-open-counter");
      await renderOrdersList();
      return;
    }

    if (e.target.closest("[data-close-counter]")) {
      counterBoxId = null;
      await renderOrdersList();
      return;
    }

    const submitCounter = e.target.closest("[data-submit-counter]");
    if (submitCounter) {
      const id = submitCounter.getAttribute("data-submit-counter");
      const qty = document.getElementById(`bc-qty-${id}`)?.value;
      const price = document.getElementById(`bc-price-${id}`)?.value;
      const msg = document.getElementById(`bc-msg-${id}`)?.value;
      const res = await buyerSubmitCounteroffer(accountRef, id, {
        quantity: qty,
        pricePerUnit: price,
        message: msg,
      });
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else {
        counterBoxId = null;
        showBanner(feedbackEl, "success", t("buyerPortal.orders.offerUpdated"));
      }
      await renderOrdersList();
      return;
    }

    const acceptBtn = e.target.closest("[data-accept-counter]");
    if (acceptBtn) {
      const res = await buyerAcceptCounteroffer(accountRef, acceptBtn.getAttribute("data-accept-counter"));
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else showBanner(feedbackEl, "success", t("buyerPortal.orders.orderConfirmedMsg"));
      await refreshHeaderNotificationBadge(accountRef.id);
      await renderOrdersList();
      return;
    }

    const rejectBtn = e.target.closest("[data-reject-counter]");
    if (rejectBtn) {
      const res = await buyerRejectCounteroffer(accountRef, rejectBtn.getAttribute("data-reject-counter"));
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else showBanner(feedbackEl, "info", t("buyerPortal.orders.offerRejectedMsg"));
      await renderOrdersList();
      return;
    }

    const confirmBtn = e.target.closest("[data-confirm-order]");
    if (confirmBtn) {
      const res = await confirmAcceptedOrder(accountRef, confirmBtn.getAttribute("data-confirm-order"));
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else showBanner(feedbackEl, "success", t("buyerPortal.orders.orderConfirmedMsg"));
      await refreshHeaderNotificationBadge(accountRef.id);
      await renderOrdersList();
      return;
    }

    const cancelBtn = e.target.closest("[data-cancel-order]");
    if (cancelBtn) {
      const res = await cancelOrderOrRequest(accountRef, cancelBtn.getAttribute("data-cancel-order"));
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else showBanner(feedbackEl, "info", t("buyerPortal.orders.orderCancelledMsg"));
      await refreshHeaderNotificationBadge(accountRef.id);
      await renderOrdersList();
    }
  });
}

runBuyerOrdersPage();
