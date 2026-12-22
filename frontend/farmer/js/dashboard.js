import { initPortalDashboard } from "../../shared/js/components/portal-dashboard.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { getCurrentLanguage, t } from "../../shared/js/onboarding/language.js";
import {
  convertAreaToAcres,
  convertToKg,
  formatNumber,
  getCropDisplayName,
  getUnitDisplayName,
} from "./farmer-catalogue.js";
import { getFarmsForAccount } from "./farm-storage.js";
import { getCombinedListingsForAccount, getEstimatesForAccount } from "./farmer-produce-storage.js";
import { getRequestsForSeller } from "../../buyer/js/buyer-storage.js";
import { formatFarmerDate, renderFarmerNavigation } from "./farmer-shared.js";

async function renderFarmerDashboardModules(account) {
  renderFarmerNavigation("dashboard");

  const lang = getCurrentLanguage();
  const [farmsResult, estimatesResult, combinedResult] = await Promise.all([
    getFarmsForAccount(account.id),
    getEstimatesForAccount(account.id),
    getCombinedListingsForAccount(account.id),
  ]);
  const farms = farmsResult.farms ?? [];
  const estimates = estimatesResult.estimates ?? [];
  const combined = combinedResult.listings ?? [];

  // Compute all 8 stats strictly from actual stored records
  const totalFarms = farms.length;
  const totalAcres = farms.reduce((sum, f) => sum + convertAreaToAcres(f.area, f.areaUnit), 0);

  const uniqueCropIds = new Set();
  farms.forEach((f) => (f.crops ?? []).forEach((c) => uniqueCropIds.add(c)));
  estimates.forEach((e) => uniqueCropIds.add(e.cropId));

  const totalEstimatedKg = estimates.reduce(
    (sum, e) => sum + (convertToKg(e.estimatedTotalQuantity, e.unit) || 0),
    0,
  );
  const totalActualKg = estimates.reduce(
    (sum, e) => sum + (convertToKg(e.actualHarvestedQuantity || 0, e.unit) || 0),
    0,
  );

  const activeIndividual = estimates.filter((e) => e.listingStatus === "active").length;
  const activeCombined = combined.filter((c) => c.listingStatus === "active").length;

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingHarvests = estimates
    .filter((e) => e.expectedHarvestDate && e.expectedHarvestDate >= todayStr && e.listingStatus !== "closed")
    .sort((a, b) => a.expectedHarvestDate.localeCompare(b.expectedHarvestDate));

  const statsGrid = document.getElementById("kc-f-stats-grid");
  if (statsGrid) {
    const cards = [
      { label: t("farmerPortal.stats.totalFarms"), value: String(totalFarms), sub: "" },
      { label: t("farmerPortal.stats.cultivatedArea"), value: `${formatNumber(totalAcres, 1)}`, sub: t("registration.step3.units.acre") },
      { label: t("farmerPortal.stats.cropsCultivated"), value: String(uniqueCropIds.size), sub: "" },
      { label: t("farmerPortal.stats.estimatedProduce"), value: `${formatNumber(totalEstimatedKg)} kg`, sub: t("farmerPortal.estimation.preHarvestTag") },
      { label: t("farmerPortal.stats.actualHarvested"), value: `${formatNumber(totalActualKg)} kg`, sub: "" },
      { label: t("farmerPortal.stats.activeIndividual"), value: String(activeIndividual), sub: "" },
      { label: t("farmerPortal.stats.activeCombined"), value: String(activeCombined), sub: "" },
      { label: t("farmerPortal.stats.upcomingHarvests"), value: String(upcomingHarvests.length), sub: "" },
    ];

    statsGrid.innerHTML = cards
      .map(
        (c) => `
      <article class="kc-f-stat-card">
        <span class="kc-f-stat-label">${c.label}</span>
        <strong class="kc-f-stat-value">${c.value}</strong>
        ${c.sub ? `<span class="kc-f-stat-sub">${c.sub}</span>` : ""}
      </article>
    `,
      )
      .join("");
  }

  const quickGrid = document.getElementById("kc-f-quick-grid");
  if (quickGrid) {
    const actions = [
      { href: "./pages/add-farm.html", icon: "plus", label: t("farmerPortal.farms.addButton") },
      { href: "./pages/my-farms.html", icon: "farm", label: t("farmerPortal.nav.myFarms") },
      { href: "./pages/sell-produce.html", icon: "package", label: t("farmerPortal.nav.sellProduce") },
      { href: "./pages/combined-selling.html", icon: "layers", label: t("farmerPortal.dashboard.createCombinedAction") },
      { href: "./pages/my-produce.html", icon: "tag", label: t("farmerPortal.nav.myProduce") },
      { href: "./pages/harvest-management.html", icon: "clipboard", label: t("farmerPortal.dashboard.manageHarvestAction") },
    ];
    quickGrid.innerHTML = actions
      .map(
        (a) => `
      <a href="${a.href}" class="kc-f-quick-btn">
        ${renderIcon(a.icon)}
        <span>${a.label}</span>
      </a>
    `,
      )
      .join("");
  }

  // Panel 1: Farm Overview
  const farmsPanel = document.getElementById("kc-f-panel-farms");
  if (farmsPanel) {
    if (farms.length === 0) {
      farmsPanel.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.farms.emptyDesc")}</p>`;
    } else {
      farmsPanel.innerHTML = `
        <ul class="kc-f-list">
          ${farms
            .slice(0, 4)
            .map(
              (f) => `
            <li class="kc-f-list-item">
              <div>
                <strong>${f.name}</strong>
                <div class="kc-f-stat-sub">${f.location?.village ?? ""}, ${f.location?.district ?? ""}</div>
              </div>
              <a href="./pages/farm-details.html?id=${encodeURIComponent(f.id)}" class="kc-badge">${formatNumber(f.area)} ${t(`registration.step3.units.${f.areaUnit}`)}</a>
            </li>
          `,
            )
            .join("")}
        </ul>
      `;
    }
  }

  // Panel 2: Recent Produce Estimates
  const estPanel = document.getElementById("kc-f-panel-estimates");
  if (estPanel) {
    if (estimates.length === 0) {
      estPanel.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.myProduce.emptyDesc")}</p>`;
    } else {
      estPanel.innerHTML = `
        <ul class="kc-f-list">
          ${estimates
            .slice(0, 4)
            .map(
              (e) => `
            <li class="kc-f-list-item">
              <div>
                <strong>${getCropDisplayName({ crop_id: e.cropId, produce_name: e.cropName }, t)}</strong>
                <div class="kc-f-stat-sub">${e.farmSnapshot?.name ?? ""} — ${formatNumber(e.estimatedTotalQuantity)} ${getUnitDisplayName(e.unit, t)}</div>
              </div>
              <span class="kc-f-pill ${e.actualHarvestedQuantity > 0 ? "kc-f-pill-confirmed" : "kc-f-pill-estimate"}">
                ${t(`farmerPortal.harvestStatuses.${e.harvestStatus}`)}
              </span>
            </li>
          `,
            )
            .join("")}
        </ul>
      `;
    }
  }

  // Panel 3: Upcoming Harvest Dates
  const harvPanel = document.getElementById("kc-f-panel-harvests");
  if (harvPanel) {
    if (upcomingHarvests.length === 0) {
      harvPanel.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.dashboard.noUpcomingHarvests")}</p>`;
    } else {
      harvPanel.innerHTML = `
        <ul class="kc-f-list">
          ${upcomingHarvests
            .slice(0, 4)
            .map(
              (e) => `
            <li class="kc-f-list-item">
              <div>
                <strong>${getCropDisplayName({ crop_id: e.cropId, produce_name: e.cropName }, t)}</strong>
                <div class="kc-f-stat-sub">${e.farmSnapshot?.name ?? ""}</div>
              </div>
              <span class="kc-badge">${formatFarmerDate(e.expectedHarvestDate, lang)}</span>
            </li>
          `,
            )
            .join("")}
        </ul>
      `;
    }
  }

  // Panel 4: Individual & Combined Selling Summary
  const sellPanel = document.getElementById("kc-f-panel-selling");
  if (sellPanel) {
    const combinedKg = combined.reduce((sum, c) => sum + (c.totalEstimatedKg || 0), 0);
    sellPanel.innerHTML = `
      <dl class="kc-review-dl">
        <div class="kc-review-row"><dt>${t("farmerPortal.myProduce.individualType")}</dt><dd>${activeIndividual} (${formatNumber(totalEstimatedKg)} kg)</dd></div>
        <div class="kc-review-row"><dt>${t("farmerPortal.myProduce.combinedType")}</dt><dd>${activeCombined} (${formatNumber(combinedKg)} kg)</dd></div>
      </dl>
    `;
  }

  // Panel 5: Recently Updated Listings
  const updPanel = document.getElementById("kc-f-panel-updated");
  if (updPanel) {
    const recent = [
      ...estimates.map((e) => ({
        title: `${getCropDisplayName({ crop_id: e.cropId, produce_name: e.cropName }, t)} (${e.farmSnapshot?.name ?? ""})`,
        status: t(`farmerPortal.listingStatuses.${e.listingStatus}`),
        updatedAt: e.updatedAt || e.createdAt,
      })),
      ...combined.map((c) => ({
        title: `${getCropDisplayName({ crop_id: c.cropId, produce_name: c.cropName }, t)} (${t("farmerPortal.myProduce.combinedType")})`,
        status: t(`farmerPortal.listingStatuses.${c.listingStatus}`),
        updatedAt: c.updatedAt || c.createdAt,
      })),
    ]
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, 4);

    if (recent.length === 0) {
      updPanel.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.myProduce.emptyDesc")}</p>`;
    } else {
      updPanel.innerHTML = `
        <ul class="kc-f-list">
          ${recent
            .map(
              (r) => `
            <li class="kc-f-list-item">
              <div>
                <strong>${r.title}</strong>
                <div class="kc-f-stat-sub">${formatFarmerDate(r.updatedAt, lang)}</div>
              </div>
              <span class="kc-badge">${r.status}</span>
            </li>
          `,
            )
            .join("")}
        </ul>
      `;
    }
  }

  // Panel 6: Live Buyer Offers & Orders summary
  const buyerPanel = document.getElementById("kc-f-panel-buyer-offers");
  if (buyerPanel) {
    const requests = getRequestsForSeller(account.id).requests ?? [];
    if (requests.length === 0) {
      buyerPanel.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.dashboard.buyerModuleEmpty")}</p>`;
    } else {
      const pendingOffers = requests.filter((r) => ["submitted", "counteroffer"].includes(r.status)).length;
      const activeOrders = requests.filter((r) => ["accepted", "confirmed"].includes(r.status)).length;
      buyerPanel.innerHTML = `
        <dl class="kc-review-dl">
          <div class="kc-review-row"><dt>${t("farmerPortal.nav.offers")}</dt><dd>${pendingOffers}</dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.nav.orders")}</dt><dd>${activeOrders}</dd></div>
        </dl>
        <div style="margin-top: 0.65rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
          <a href="./pages/buyer-offers.html" class="kc-btn kc-btn-primary">${t("farmerPortal.nav.offers")} (${pendingOffers})</a>
          <a href="./pages/my-orders.html" class="kc-btn kc-btn-secondary">${t("farmerPortal.nav.orders")} (${activeOrders})</a>
        </div>
      `;
    }
  }
}

initPortalDashboard("farmer", {
  onDashboardRender: async ({ account }) => {
    await renderFarmerDashboardModules(account);
  },
});
