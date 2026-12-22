import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import { getCropDisplayName } from "../../small-farmer/js/produce-catalogue.js";
import { getSavedBuyerFilters, saveBuyerFilters } from "./buyer-storage.js";
import {
  filterAndSortListings,
  getBulkCropSummaries,
  getEligibleBulkListings,
} from "./marketplace-service.js";
import {
  buildBuyerListingCard,
  formatBuyerNumber,
  initBuyerPage,
  mountFilterToolbar,
  releaseAllBuyerObjectUrls,
  t,
} from "./buyer-shared.js";

async function runBulkProducePage() {
  let accountRef = null;
  let currentFilters = {};
  let rerenderToolbar = () => {};

  const active = await initBuyerPage({
    activeNav: "browse",
    onLanguageUpdated: async () => {
      rerenderToolbar();
      await renderBulkResults();
    },
  });
  if (!active) return;

  accountRef = active.account;
  currentFilters = await getSavedBuyerFilters(accountRef.id, "bulk") ?? {};

  const summaryWrap = document.getElementById("kc-bb-crop-summary");
  const countEl = document.getElementById("kc-bb-results-count");
  const listEl = document.getElementById("kc-bb-listings");

  async function renderBulkResults() {
    if (!accountRef || !listEl) return;
    releaseAllBuyerObjectUrls();
    const lang = getCurrentLanguage();

    const listings = await getEligibleBulkListings();
    const filtered = filterAndSortListings(listings, currentFilters, t);

    if (countEl) {
      countEl.textContent = t("buyerPortal.browse.resultsCount", { count: filtered.length });
    }

    if (summaryWrap) {
      const summaries = getBulkCropSummaries(filtered);
      if (summaries.length > 0) {
        summaryWrap.hidden = false;
        summaryWrap.innerHTML = `
          <details class="kc-sp-panel" style="margin-top: 0; padding: 0.85rem 1rem;">
            <summary style="cursor: pointer; font-weight: 800; color: var(--kc-green-900);">
              ${t("buyerPortal.bulk.cropSummaryToggle")} (${summaries.length})
            </summary>
            <div class="kc-sp-pill-list" style="margin-top: 0.75rem;">
              ${summaries
                .map((s) => {
                  const cropLabel = getCropDisplayName({ crop_id: s.cropId, produce_name: s.cropName }, t);
                  const parts = [];
                  if (s.confirmedKg > 0) {
                    parts.push(`${t("buyerPortal.browse.confirmedStockBadge")}: ${formatBuyerNumber(s.confirmedKg)} kg`);
                  }
                  if (s.expectedKg > 0) {
                    parts.push(`${t("buyerPortal.browse.expectedSupplyBadge")}: ${formatBuyerNumber(s.expectedKg)} kg`);
                  }
                  return `<span class="kc-sp-selected-pill"><span>${cropLabel} (${parts.join(" | ")})</span></span>`;
                })
                .join("")}
            </div>
          </details>
        `;
      } else {
        summaryWrap.hidden = true;
      }
    }

    if (listings.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.bulk.emptyTitle")}</strong></p>
          <p>${t("buyerPortal.bulk.emptyDesc")}</p>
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
    scope: "bulk",
    initialFilters: currentFilters,
    onApply: async (nextFilters) => {
      currentFilters = nextFilters;
      await saveBuyerFilters(accountRef.id, "bulk", currentFilters);
      await renderBulkResults();
    },
    onClear: async (cleared) => {
      currentFilters = cleared;
      await saveBuyerFilters(accountRef.id, "bulk", currentFilters);
      await renderBulkResults();
    },
  });

  await renderBulkResults();
}

runBulkProducePage();
