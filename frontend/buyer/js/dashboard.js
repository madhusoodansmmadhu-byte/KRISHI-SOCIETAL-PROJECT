import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import { getCropDisplayName } from "../../small-farmer/js/produce-catalogue.js";
import { getRequestsForBuyer } from "./buyer-storage.js";
import {
  getEligibleBulkListings,
  getEligibleNearbyListings,
} from "./marketplace-service.js";
import { syncRelevantListingNotifications } from "./notifications.js";
import {
  buildBuyerListingCard,
  formatBuyerDate,
  formatBuyerNumber,
  initBuyerPage,
  refreshHeaderNotificationBadge,
  releaseAllBuyerObjectUrls,
  resolveUnitLabel,
  t,
} from "./buyer-shared.js";

async function runBuyerDashboard() {
  let accountRef = null;

  const active = await initBuyerPage({
    activeNav: "home",
    onLanguageUpdated: () => renderDashboard(),
  });
  if (!active) return;

  accountRef = active.account;
  await syncRelevantListingNotifications(accountRef);
  await refreshHeaderNotificationBadge(accountRef.id);

  async function renderDashboard() {
    if (!accountRef) return;
    releaseAllBuyerObjectUrls();

    const lang = getCurrentLanguage();
    document.title = t("dashboard.buyer.pageTitle");

    // 1. Welcome, Buyer Name, Registered Location
    const welcomeEl = document.getElementById("kc-bd-welcome");
    if (welcomeEl) {
      welcomeEl.textContent = t("dashboard.buyer.welcomeTitle", { name: accountRef.fullName });
    }

    const locParts = [
      accountRef.address?.villageCity,
      accountRef.address?.taluk,
      accountRef.address?.district,
      accountRef.address?.state,
    ].filter(Boolean);
    const locEl = document.getElementById("kc-bd-location");
    if (locEl) {
      locEl.textContent =
        locParts.length > 0
          ? `${t("dashboard.locationLabel")}: ${locParts.join(", ")}`
          : t("buyerPortal.nearby.buyerLocationIncomplete");
    }

    // 2 & 3. Marketplace counts
    const { listings: nearbyListings } = await getEligibleNearbyListings(accountRef);
    const bulkListings = await getEligibleBulkListings();

    const nearbyCountEl = document.getElementById("kc-bd-nearby-count");
    if (nearbyCountEl) {
      nearbyCountEl.textContent = t("buyerPortal.dashboard.availableCount", {
        count: nearbyListings.length,
      });
    }

    const bulkCountEl = document.getElementById("kc-bd-bulk-count");
    if (bulkCountEl) {
      bulkCountEl.textContent = t("buyerPortal.dashboard.availableCount", {
        count: bulkListings.length,
      });
    }

    // 4. Recent Orders (no fake data)
    const ordersWrap = document.getElementById("kc-bd-recent-orders");
    if (ordersWrap) {
      const requestResult = await getRequestsForBuyer(accountRef.id);
      const reqs = requestResult.requests.slice(0, 3);
      if (reqs.length === 0) {
        ordersWrap.innerHTML = `<p class="kc-page-subtitle">${t("buyerPortal.dashboard.noOrdersYet")}</p>`;
      } else {
        ordersWrap.innerHTML = `
          <ul class="kc-f-list">
            ${reqs
              .map((r) => {
                const crop = getCropDisplayName({ crop_id: r.cropId, produce_name: r.cropName }, t);
                const qty = r.agreedQuantity ?? r.requestedQuantity;
                const unit = resolveUnitLabel(r.agreedUnit ?? r.requestedUnit);
                return `
                  <li class="kc-f-list-item">
                    <div>
                      <strong>${crop}</strong> — ${formatBuyerNumber(qty)} ${unit}
                      <div class="kc-f-stat-sub">
                        ${t("buyerPortal.common.farmerLabel")}: ${r.sellerName || t("buyerPortal.common.localFarmer")} • ${formatBuyerDate(r.createdAt, lang)}
                      </div>
                    </div>
                    <span class="kc-f-pill ${["confirmed", "completed", "accepted"].includes(r.status) ? "kc-f-pill-confirmed" : r.status === "counteroffer" ? "kc-f-pill-estimate" : "kc-f-pill-private"}">
                      ${t(`buyerPortal.orderStatuses.${r.status}`)}
                    </span>
                  </li>
                `;
              })
              .join("")}
          </ul>
        `;
      }
    }

    // 5. Recently Added Produce (genuine eligible Nearby <= 50 km + Bulk sorted by timestamp)
    const recentWrap = document.getElementById("kc-bd-recent-produce");
    if (recentWrap) {
      const combinedRecent = [...nearbyListings, ...bulkListings]
        .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
        .slice(0, 6);

      if (combinedRecent.length === 0) {
        recentWrap.innerHTML = `
          <div class="kc-empty-state">
            <p><strong>${t("buyerPortal.dashboard.noProduceYetTitle")}</strong></p>
            <p>${t("buyerPortal.dashboard.noProduceYetDesc")}</p>
          </div>
        `;
      } else {
        const grid = document.createElement("div");
        grid.className = "kc-b-cards-grid";
        for (const item of combinedRecent) {
          grid.appendChild(await buildBuyerListingCard(item, lang));
        }
        recentWrap.innerHTML = "";
        recentWrap.appendChild(grid);
      }
    }
  }

  await renderDashboard();
}

runBuyerDashboard();
