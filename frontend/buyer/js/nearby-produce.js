import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import { getSavedBuyerFilters, saveBuyerFilters } from "./buyer-storage.js";
import {
  filterAndSortListings,
  getEligibleNearbyListings,
} from "./marketplace-service.js";
import {
  buildBuyerListingCard,
  initBuyerPage,
  mountFilterToolbar,
  releaseAllBuyerObjectUrls,
  t,
} from "./buyer-shared.js";

async function runNearbyProducePage() {
  let accountRef = null;
  let currentFilters = {};
  let rerenderToolbar = () => {};

  const active = await initBuyerPage({
    activeNav: "browse",
    onLanguageUpdated: async () => {
      rerenderToolbar();
      await renderNearbyResults();
    },
  });
  if (!active) return;

  accountRef = active.account;
  currentFilters = await getSavedBuyerFilters(accountRef.id, "nearby") ?? {};

  const locAlert = document.getElementById("kc-bn-location-alert");
  const countEl = document.getElementById("kc-bn-results-count");
  const listEl = document.getElementById("kc-bn-listings");

  async function renderNearbyResults() {
    if (!accountRef || !listEl) return;
    releaseAllBuyerObjectUrls();
    const lang = getCurrentLanguage();

    const { buyerLocationStatus, listings } = await getEligibleNearbyListings(accountRef);

    if (!buyerLocationStatus.complete) {
      if (locAlert) {
        locAlert.hidden = false;
        locAlert.innerHTML = `
          <span>${t("buyerPortal.nearby.buyerLocationIncomplete")}</span>
          <a href="./profile.html" class="kc-btn kc-btn-secondary" style="min-height: 36px; padding: 0.3rem 0.75rem; margin-left: auto;">
            <span>${t("buyerPortal.nearby.updateLocationButton")}</span>
          </a>
        `;
      }
    } else if (locAlert) {
      locAlert.hidden = true;
    }

    const filtered = filterAndSortListings(listings, currentFilters, t);

    if (countEl) {
      countEl.textContent = t("buyerPortal.browse.resultsCount", { count: filtered.length });
    }

    if (!buyerLocationStatus.complete && listings.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.nearby.locationNeededTitle")}</strong></p>
          <p>${t("buyerPortal.nearby.locationNeededDesc")}</p>
          <a href="./profile.html" class="kc-btn kc-btn-primary">${t("buyerPortal.nearby.updateLocationButton")}</a>
        </div>
      `;
      return;
    }

    if (listings.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.nearby.emptyTitle")}</strong></p>
          <p>${t("buyerPortal.nearby.emptyDesc")}</p>
          <a href="./bulk-produce.html" class="kc-btn kc-btn-secondary">${t("buyerPortal.nearby.tryBulkButton")}</a>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.filters.noResultsTitle")}</strong></p>
          <p>${t("buyerPortal.filters.noResultsDesc")}</p>
        </div>
      `;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "kc-b-cards-grid";
    for (const item of filtered) {
      grid.appendChild(await buildBuyerListingCard(item, lang));
    }
    listEl.innerHTML = "";
    listEl.appendChild(grid);
  }

  rerenderToolbar = mountFilterToolbar({
    scope: "nearby",
    initialFilters: currentFilters,
    onApply: async (nextFilters) => {
      currentFilters = nextFilters;
      await saveBuyerFilters(accountRef.id, "nearby", currentFilters);
      await renderNearbyResults();
    },
    onClear: async (cleared) => {
      currentFilters = cleared;
      await saveBuyerFilters(accountRef.id, "nearby", currentFilters);
      await renderNearbyResults();
    },
  });

  await renderNearbyResults();
}

runNearbyProducePage();
