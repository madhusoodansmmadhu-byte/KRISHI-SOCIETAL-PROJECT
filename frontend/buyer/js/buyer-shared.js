/**
 * Shared Buyer Portal bootstrap, 4-item navigation (Home, Browse, My Orders, Profile),
 * header notification bell with unread count, listing card renderer, and filter toolbar.
 */

import { initLanguage, onLanguageChange, t } from "../../shared/js/onboarding/language.js";
import { logoutSupabaseSession, requireRoleSession } from "../../shared/js/onboarding/authentication.js";
import { resolveFrontendUrl } from "../../shared/js/onboarding/navigation.js";
import {
  mountLanguageSwitcher,
  renderPageStatusBanner,
} from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import {
  getCategoryDisplayName,
  getCropDisplayName,
} from "../../small-farmer/js/produce-catalogue.js";
import { getUnreadNotificationCount } from "./buyer-storage.js";
import {
  PRODUCE_CATEGORIES,
  countActiveFilters,
  ensureMultilingualCropSearchIndex,
  loadMarketplaceImageUrl,
} from "./marketplace-service.js";

const activeBuyerUrls = new Set();

export function trackBuyerObjectUrl(url) {
  if (url) activeBuyerUrls.add(url);
  return url;
}

export function releaseAllBuyerObjectUrls() {
  for (const url of activeBuyerUrls) {
    URL.revokeObjectURL(url);
  }
  activeBuyerUrls.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", releaseAllBuyerObjectUrls);
}

const BUYER_NAV_ITEMS = Object.freeze([
  { id: "home", href: "buyer/index.html", icon: "home", key: "buyerPortal.nav.home" },
  { id: "browse", href: "buyer/pages/nearby-produce.html", icon: "search", key: "buyerPortal.nav.browse" },
  { id: "orders", href: "buyer/pages/my-orders.html", icon: "package", key: "buyerPortal.nav.orders" },
  { id: "profile", href: "buyer/pages/profile.html", icon: "user", key: "buyerPortal.nav.profile" },
]);

export async function refreshHeaderNotificationBadge(buyerId) {
  const badge = document.getElementById("kc-b-bell-badge");
  if (!badge) return;
  const count = await getUnreadNotificationCount(buyerId);
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.hidden = count <= 0;
}

export async function renderBuyerHeaderAndNav(activeNav, buyerAccount) {
  const bellWrap = document.getElementById("kc-b-bell-slot");
  if (bellWrap) {
    const notifUrl = resolveFrontendUrl("buyer/pages/notifications.html");
    const unread = await getUnreadNotificationCount(buyerAccount.id);
    bellWrap.innerHTML = `
      <a href="${notifUrl}" class="kc-b-bell-btn" aria-label="${t("buyerPortal.nav.notifications")}">
        ${renderIcon("bell")}
        <span id="kc-b-bell-badge" class="kc-b-bell-badge" ${unread > 0 ? "" : "hidden"}>${unread > 99 ? "99+" : unread}</span>
      </a>
    `;
  }

  const desktopNav = document.getElementById("kc-buyer-nav-desktop");
  if (desktopNav) {
    desktopNav.className = "kc-b-nav-desktop";
    desktopNav.innerHTML = `
      <nav class="kc-b-nav-desktop-inner" aria-label="${t("buyerPortal.nav.ariaLabel")}">
        ${BUYER_NAV_ITEMS.map((item) => {
          const isCur = item.id === activeNav;
          return `<a href="${resolveFrontendUrl(item.href)}" class="kc-b-nav-link ${isCur ? "is-active" : ""}" ${isCur ? 'aria-current="page"' : ""}>${renderIcon(item.icon)}<span>${t(item.key)}</span></a>`;
        }).join("")}
      </nav>
    `;
  }

  const mobileNav = document.getElementById("kc-buyer-nav-mobile");
  if (mobileNav) {
    mobileNav.className = "kc-b-nav-mobile";
    mobileNav.innerHTML = BUYER_NAV_ITEMS.map((item) => {
      const isCur = item.id === activeNav;
      return `<a href="${resolveFrontendUrl(item.href)}" class="kc-b-nav-mobile-link ${isCur ? "is-active" : ""}" ${isCur ? 'aria-current="page"' : ""}>${renderIcon(item.icon)}<span>${t(item.key)}</span></a>`;
    }).join("");
  }
}

/**
 * Initialize any protected Buyer Portal page (`requireRoleSession("buyer")`).
 */
export async function initBuyerPage(options = {}) {
  const active = await requireRoleSession("buyer");
  if (!active) return null;

  await initLanguage();
  await ensureMultilingualCropSearchIndex();
  mountLanguageSwitcher();
  await renderBuyerHeaderAndNav(options.activeNav || "home", active.account);
  renderPageStatusBanner();

  const mainEl = document.getElementById(options.mainId || "kc-b-main");
  if (mainEl) mainEl.hidden = false;

  const logoutBtn = document.getElementById("kc-logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      logoutSupabaseSession();
    });
  }

  onLanguageChange(async () => {
    await renderBuyerHeaderAndNav(options.activeNav || "home", active.account);
    if (typeof options.onLanguageUpdated === "function") {
      await options.onLanguageUpdated();
    }
  });

  return active;
}

export function formatBuyerNumber(val, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return Number(num.toFixed(decimals)).toLocaleString("en-IN");
}

export function formatBuyerDate(isoStr, lang = "en") {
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

export function formatBuyerDateTime(isoStr, lang = "en") {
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

export function resolveUnitLabel(unit) {
  const normalized = unit === "ton" ? "tonne" : unit;
  return t(`farmerPortal.units.${normalized}`);
}

export function resolveGradeLabel(gradeId, gradeNamespace = "small_farmer") {
  if (gradeNamespace === "farmer") {
    return t(`farmerPortal.grades.${gradeId}`);
  }
  return t(`produce.grades.${gradeId}`);
}

/**
 * Build a Buyer marketplace produce card DOM element and load its Supabase thumbnail safely.
 */
export async function buildBuyerListingCard(item, lang = "en") {
  const card = document.createElement("article");
  card.className = "kc-b-listing-card";

  const cropLabel = getCropDisplayName({ crop_id: item.cropId, produce_name: item.cropName }, t);
  const catLabel = getCategoryDisplayName(item.categoryId, t);
  const unitLabel = resolveUnitLabel(item.unit);

  const gradeSummary =
    item.gradeBreakdown?.length > 1
      ? item.gradeBreakdown.map((g) => resolveGradeLabel(g.gradeId, item.gradeNamespace)).join(", ")
      : resolveGradeLabel(item.primaryGradeId, item.gradeNamespace);

  const priceText =
    item.expectedPricePerKg !== null && item.expectedPricePerKg !== undefined
      ? `₹${formatBuyerNumber(item.expectedPricePerKg)} / ${t("produce.units.kg")}`
      : t("buyerPortal.common.negotiablePrice");

  const locParts = [item.location?.village, item.location?.district].filter(Boolean);
  const locText = locParts.join(", ");

  const typeBadge =
    item.marketplaceSource === "nearby"
      ? item.isCollective
        ? t("buyerPortal.browse.collectiveBadge")
        : t("buyerPortal.browse.individualBadge")
      : item.isCombined
        ? t("farmerPortal.myProduce.combinedType")
        : t("farmerPortal.myProduce.individualType");

  const availabilityBadge = item.isPreHarvestEstimate
    ? `<span class="kc-f-pill kc-f-pill-estimate">${t("buyerPortal.browse.expectedSupplyBadge")}</span>`
    : `<span class="kc-f-pill kc-f-pill-confirmed">${t("buyerPortal.browse.confirmedStockBadge")}</span>`;

  const dateText = item.isPreHarvestEstimate
    ? item.expectedHarvestDate
      ? `${t("buyerPortal.browse.expectedDatePrefix")}: ${formatBuyerDate(item.expectedHarvestDate, lang)}`
      : ""
    : item.harvestDate
      ? `${t("buyerPortal.browse.harvestedOnPrefix")}: ${formatBuyerDate(item.harvestDate, lang)}`
      : "";

  const detailsUrl = resolveFrontendUrl(
    `buyer/pages/produce-details.html?id=${encodeURIComponent(item.id)}&source=${encodeURIComponent(item.marketplaceSource)}`,
  );

  card.innerHTML = `
    <div class="kc-b-listing-media">
      <div class="kc-b-listing-placeholder">
        ${renderIcon("package")}
        <span>${catLabel}</span>
      </div>
      ${item.isNew ? `<span class="kc-b-new-tag">${t("buyerPortal.common.newBadge")}</span>` : ""}
    </div>

    <div class="kc-f-badge-row">
      <span class="kc-f-pill ${item.isCombined ? "kc-f-pill-combined" : "kc-f-pill-private"}">${typeBadge}</span>
      ${availabilityBadge}
    </div>

    <div>
      <h3 class="kc-b-listing-title"></h3>
      <div class="kc-b-listing-meta">
        <span>${catLabel} • ${gradeSummary}</span>
        <span><strong>${t("buyerPortal.common.availableLabel")}:</strong> ${formatBuyerNumber(item.availableQuantity)} ${unitLabel}</span>
        <span class="kc-b-listing-price">${priceText}</span>
        <span data-seller-line></span>
        <span data-loc-line></span>
        ${dateText ? `<span>${dateText}</span>` : ""}
      </div>
    </div>

    <a href="${detailsUrl}" class="kc-btn kc-btn-primary kc-btn-full" style="margin-top: auto;">
      <span>${t("buyerPortal.common.viewDetails")}</span>
    </a>
  `;

  card.querySelector(".kc-b-listing-title").textContent = cropLabel;
  card.querySelector("[data-seller-line]").textContent = `${t("buyerPortal.common.farmerLabel")}: ${item.sellerName || t("buyerPortal.common.localFarmer")}${item.farmName ? ` (${item.farmName})` : ""}`;
  card.querySelector("[data-loc-line]").textContent =
    item.distanceKm !== null && item.distanceKm !== undefined
      ? `${locText} • ${item.distanceKm} ${t("buyerPortal.common.kmAway")}`
      : locText;

  if (item.imageId) {
    const url = await loadMarketplaceImageUrl(item.imageId, item.imageDbKind);
    if (url) {
      trackBuyerObjectUrl(url);
      const mediaBox = card.querySelector(".kc-b-listing-media");
      const newTag = mediaBox.querySelector(".kc-b-new-tag")?.outerHTML ?? "";
      mediaBox.innerHTML = `<img src="${url}" alt="" />${newTag}`;
      mediaBox.querySelector("img").alt = cropLabel;
    }
  }

  return card;
}

/**
 * Render and wire the unified Search + single Filter button + expandable Filter panel
 * for both Nearby Produce and Bulk Produce marketplaces.
 */
export function mountFilterToolbar({
  scope,
  initialFilters,
  onApply,
  onClear,
}) {
  const toolbarHost = document.getElementById("kc-b-filter-toolbar");
  if (!toolbarHost) return () => {};

  let state = {
    search: "",
    categoryId: "",
    gradeId: "",
    minQuantity: "",
    quantityUnit: "kg",
    village: "",
    taluk: "",
    district: "",
    state: "",
    dateType: "any",
    availableByDate: "",
    priceType: "all",
    minPrice: "",
    maxPrice: "",
    sortBy: "latest",
    ...(initialFilters ?? {}),
  };

  let isPanelOpen = false;

  function renderToolbar() {
    const activeCount = countActiveFilters(state);
    const gradeOptions =
      scope === "nearby"
        ? [
            ["premium", t("produce.grades.premium")],
            ["grade_a", t("produce.grades.grade_a")],
            ["grade_b", t("produce.grades.grade_b")],
            ["mixed", t("produce.grades.mixed")],
          ]
        : [
            ["premium", t("farmerPortal.grades.premium")],
            ["export_grade", t("farmerPortal.grades.export_grade")],
            ["grade_a", t("farmerPortal.grades.grade_a")],
            ["grade_b", t("farmerPortal.grades.grade_b")],
            ["grade_c", t("farmerPortal.grades.grade_c")],
            ["faq", t("farmerPortal.grades.faq")],
          ];

    toolbarHost.innerHTML = `
      <div class="kc-b-toolbar">
        <div class="kc-b-search-wrap">
          <label class="kc-sr-only" for="kc-b-search">${t("buyerPortal.filters.searchPlaceholder")}</label>
          <input
            id="kc-b-search"
            type="search"
            class="kc-input"
            value="${state.search}"
            placeholder="${t("buyerPortal.filters.searchPlaceholder")}"
          />
        </div>

        <button
          type="button"
          id="kc-b-filter-toggle"
          class="kc-btn kc-btn-secondary"
          aria-expanded="${isPanelOpen ? "true" : "false"}"
          aria-controls="kc-b-filter-panel"
        >
          ${renderIcon("filter", "kc-btn-icon")}
          <span>${t("buyerPortal.filters.filterButton")}${activeCount > 0 ? ` (${activeCount})` : ""}</span>
        </button>
      </div>

      <div id="kc-b-filter-panel" class="kc-b-filter-panel" ${isPanelOpen ? "" : "hidden"}>
        <div class="kc-b-filter-grid">
          <div class="kc-field">
            <label class="kc-label" for="bf-cat">${t("produceDetails.categoryLabel")}</label>
            <select id="bf-cat" class="kc-select">
              <option value="">${t("farmerPortal.myProduce.allOption")}</option>
              ${PRODUCE_CATEGORIES.map((c) => `<option value="${c.id}" ${state.categoryId === c.id ? "selected" : ""}>${getCategoryDisplayName(c.id, t)}</option>`).join("")}
            </select>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-grade">${t("myProduce.gradeLabel")}</label>
            <select id="bf-grade" class="kc-select">
              <option value="">${t("farmerPortal.myProduce.allOption")}</option>
              ${gradeOptions.map(([id, label]) => `<option value="${id}" ${state.gradeId === id ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-sort">${t("buyerPortal.filters.sortLabel")}</label>
            <select id="bf-sort" class="kc-select">
              <option value="latest" ${state.sortBy === "latest" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.latest")}</option>
              <option value="qty_desc" ${state.sortBy === "qty_desc" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.qtyDesc")}</option>
              <option value="qty_asc" ${state.sortBy === "qty_asc" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.qtyAsc")}</option>
              <option value="price_asc" ${state.sortBy === "price_asc" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.priceAsc")}</option>
              <option value="price_desc" ${state.sortBy === "price_desc" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.priceDesc")}</option>
              ${scope === "nearby" ? `<option value="nearest" ${state.sortBy === "nearest" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.nearest")}</option>` : ""}
              <option value="harvest_asc" ${state.sortBy === "harvest_asc" ? "selected" : ""}>${t("buyerPortal.filters.sortOptions.harvestAsc")}</option>
            </select>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-minQty">${t("buyerPortal.filters.minQuantityLabel")}</label>
            <div style="display: grid; grid-template-columns: 1fr 120px; gap: 0.45rem;">
              <input id="bf-minQty" type="number" min="0" step="0.1" class="kc-input" value="${state.minQuantity}" placeholder="0" />
              <select id="bf-qtyUnit" class="kc-select">
                <option value="kg" ${state.quantityUnit === "kg" ? "selected" : ""}>${t("farmerPortal.units.kg")}</option>
                <option value="quintal" ${state.quantityUnit === "quintal" ? "selected" : ""}>${t("farmerPortal.units.quintal")}</option>
                <option value="tonne" ${state.quantityUnit === "tonne" ? "selected" : ""}>${t("farmerPortal.units.tonne")}</option>
              </select>
            </div>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-village">${t("farmerPortal.farms.villageLabel")}</label>
            <input id="bf-village" type="text" class="kc-input" value="${state.village}" />
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-taluk">${t("registration.step2.talukLabel")}</label>
            <input id="bf-taluk" type="text" class="kc-input" value="${state.taluk}" />
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-district">${t("registration.step2.districtLabel")}</label>
            <input id="bf-district" type="text" class="kc-input" value="${state.district}" />
          </div>

          ${
            scope === "bulk"
              ? `
          <div class="kc-field">
            <label class="kc-label" for="bf-state">${t("registration.step2.stateLabel")}</label>
            <input id="bf-state" type="text" class="kc-input" value="${state.state}" />
          </div>`
              : ""
          }

          <div class="kc-field">
            <label class="kc-label" for="bf-dateType">${t("buyerPortal.filters.dateTypeLabel")}</label>
            <select id="bf-dateType" class="kc-select">
              <option value="any" ${state.dateType === "any" ? "selected" : ""}>${t("farmerPortal.myProduce.allOption")}</option>
              <option value="actual" ${state.dateType === "actual" ? "selected" : ""}>${t("buyerPortal.filters.dateActual")}</option>
              <option value="expected" ${state.dateType === "expected" ? "selected" : ""}>${t("buyerPortal.filters.dateExpected")}</option>
            </select>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-availDate">${t("buyerPortal.filters.availableByLabel")}</label>
            <input id="bf-availDate" type="date" class="kc-input" value="${state.availableByDate}" />
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-priceType">${t("buyerPortal.filters.priceTypeLabel")}</label>
            <select id="bf-priceType" class="kc-select">
              <option value="all" ${state.priceType === "all" ? "selected" : ""}>${t("farmerPortal.myProduce.allOption")}</option>
              <option value="fixed" ${state.priceType === "fixed" ? "selected" : ""}>${t("buyerPortal.filters.priceFixed")}</option>
              <option value="negotiable" ${state.priceType === "negotiable" ? "selected" : ""}>${t("buyerPortal.filters.priceNegotiable")}</option>
            </select>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="bf-minPrice">${t("buyerPortal.filters.priceRangeLabel")}</label>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem;">
              <input id="bf-minPrice" type="number" min="0" step="1" class="kc-input" value="${state.minPrice}" placeholder="${t("buyerPortal.filters.minPricePlaceholder")}" />
              <input id="bf-maxPrice" type="number" min="0" step="1" class="kc-input" value="${state.maxPrice}" placeholder="${t("buyerPortal.filters.maxPricePlaceholder")}" />
            </div>
          </div>
        </div>

        <div class="kc-actions-row">
          <button type="button" id="kc-b-clear-filters" class="kc-btn kc-btn-secondary">
            <span>${t("buyerPortal.filters.clearButton")}</span>
          </button>
          <button type="button" id="kc-b-apply-filters" class="kc-btn kc-btn-primary">
            <span>${t("buyerPortal.filters.applyButton")}</span>
          </button>
        </div>
      </div>
    `;

    // Wire events cleanly after render
    document.getElementById("kc-b-search")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      onApply({ ...state });
    });

    document.getElementById("kc-b-filter-toggle")?.addEventListener("click", () => {
      isPanelOpen = !isPanelOpen;
      renderToolbar();
    });

    const readInputs = () => {
      state = {
        ...state,
        search: document.getElementById("kc-b-search")?.value ?? state.search,
        categoryId: document.getElementById("bf-cat")?.value ?? "",
        gradeId: document.getElementById("bf-grade")?.value ?? "",
        sortBy: document.getElementById("bf-sort")?.value ?? "latest",
        minQuantity: document.getElementById("bf-minQty")?.value ?? "",
        quantityUnit: document.getElementById("bf-qtyUnit")?.value ?? "kg",
        village: document.getElementById("bf-village")?.value ?? "",
        taluk: document.getElementById("bf-taluk")?.value ?? "",
        district: document.getElementById("bf-district")?.value ?? "",
        state: document.getElementById("bf-state")?.value ?? "",
        dateType: document.getElementById("bf-dateType")?.value ?? "any",
        availableByDate: document.getElementById("bf-availDate")?.value ?? "",
        priceType: document.getElementById("bf-priceType")?.value ?? "all",
        minPrice: document.getElementById("bf-minPrice")?.value ?? "",
        maxPrice: document.getElementById("bf-maxPrice")?.value ?? "",
      };
    };

    document.getElementById("kc-b-apply-filters")?.addEventListener("click", () => {
      readInputs();
      isPanelOpen = false;
      renderToolbar();
      onApply({ ...state });
    });

    document.getElementById("kc-b-clear-filters")?.addEventListener("click", () => {
      state = {
        search: "",
        categoryId: "",
        gradeId: "",
        minQuantity: "",
        quantityUnit: "kg",
        village: "",
        taluk: "",
        district: "",
        state: "",
        dateType: "any",
        availableByDate: "",
        priceType: "all",
        minPrice: "",
        maxPrice: "",
        sortBy: "latest",
      };
      isPanelOpen = false;
      renderToolbar();
      onClear({ ...state });
    });
  }

  renderToolbar();
  return () => renderToolbar();
}

export { t };
