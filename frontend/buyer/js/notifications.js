/**
 * In-app Notification Centre controller & relevant listing notification sync.
 * Syncs only genuinely relevant Nearby (<= 50 km) and Bulk (matching Buyer state/Karnataka)
 * listings without generating fake notifications or duplicate alerts.
 */

import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import { resolveFrontendUrl } from "../../shared/js/onboarding/navigation.js";
import { getCropDisplayName } from "../../small-farmer/js/produce-catalogue.js";
import {
  addNotificationIfUnique,
  getNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from "./buyer-storage.js";
import {
  getEligibleBulkListings,
  getEligibleNearbyListings,
} from "./marketplace-service.js";
import {
  formatBuyerDateTime,
  initBuyerPage,
  refreshHeaderNotificationBadge,
  t,
} from "./buyer-shared.js";

/**
 * Sync relevant new listing notifications for `buyerAccount` without broadcasting
 * irrelevant or duplicate alerts.
 */
export async function syncRelevantListingNotifications(buyerAccount) {
  if (!buyerAccount || buyerAccount.role !== "buyer") return;

  // 1. Relevant Nearby Produce (already strictly filtered to <= 50 km)
  const { listings: nearby } = await getEligibleNearbyListings(buyerAccount);
  for (const item of nearby) {
    if (!item.isNew) continue;
    await addNotificationIfUnique({
      userId: buyerAccount.id,
      type: "new_nearby_produce",
      titleKey: "buyerPortal.notifications.types.newNearbyTitle",
      bodyKey: "buyerPortal.notifications.types.newNearbyBody",
      params: {
        crop: item.cropName,
        cropId: item.cropId,
        district: item.location?.district || item.location?.village || "",
        distance: item.distanceKm ?? "",
      },
      linkUrl: `buyer/pages/produce-details.html?id=${encodeURIComponent(item.id)}&source=nearby`,
      refId: item.id,
      eventKey: `nearby_${item.id}`,
    });
  }

  // 2. Relevant Bulk Produce (same state as buyer, or Karnataka listings when buyer state is Karnataka/unset)
  const buyerState = String(buyerAccount.address?.state ?? "").trim().toLowerCase();
  const bulk = await getEligibleBulkListings();
  for (const item of bulk) {
    if (!item.isNew) continue;
    const itemState = String(item.location?.state ?? "").trim().toLowerCase();
    const isStateMatch =
      !buyerState || !itemState || itemState === buyerState || itemState === "karnataka";
    if (!isStateMatch) continue;

    await addNotificationIfUnique({
      userId: buyerAccount.id,
      type: "new_bulk_produce",
      titleKey: "buyerPortal.notifications.types.newBulkTitle",
      bodyKey: "buyerPortal.notifications.types.newBulkBody",
      params: {
        crop: item.cropName,
        cropId: item.cropId,
        district: item.location?.district || item.location?.state || "",
      },
      linkUrl: `buyer/pages/produce-details.html?id=${encodeURIComponent(item.id)}&source=bulk`,
      refId: item.id,
      eventKey: `bulk_${item.id}`,
    });
  }
}

async function runNotificationsPage() {
  let accountRef = null;

  const active = await initBuyerPage({
    activeNav: "home",
    onLanguageUpdated: async () => renderNotificationsList(),
  });
  if (!active) return;

  accountRef = active.account;
  await syncRelevantListingNotifications(accountRef);
  await refreshHeaderNotificationBadge(accountRef.id);

  const listEl = document.getElementById("kc-bn-list");
  const markAllBtn = document.getElementById("kc-bn-mark-all");

  function resolveNotificationParams(params = {}) {
    const resolved = { ...params };
    if (resolved.cropId) {
      resolved.crop = getCropDisplayName({ crop_id: resolved.cropId, produce_name: resolved.crop }, t);
    }
    if (resolved.unit) {
      resolved.unitLabel = t(`farmerPortal.units.${resolved.unit === "ton" ? "tonne" : resolved.unit}`);
    }
    return resolved;
  }

  async function renderNotificationsList() {
    if (!listEl || !accountRef) return;
    const lang = getCurrentLanguage();
    const res = await getNotificationsForUser(accountRef.id);
    const items = res.notifications ?? [];

    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("buyerPortal.notifications.emptyTitle")}</strong></p>
          <p>${t("buyerPortal.notifications.emptyDesc")}</p>
        </div>
      `;
      if (markAllBtn) markAllBtn.disabled = true;
      return;
    }

    const unreadCount = items.filter((n) => !n.read).length;
    if (markAllBtn) markAllBtn.disabled = unreadCount === 0;

    listEl.innerHTML = `
      <div class="kc-sp-items-stack">
        ${items
          .map((n) => {
            const params = resolveNotificationParams(n.params);
            const title = t(n.titleKey, params);
            const body = t(n.bodyKey, params);
            const timeText = formatBuyerDateTime(n.createdAt, lang);
            const openHref = n.linkUrl ? resolveFrontendUrl(n.linkUrl) : "";

            return `
              <article class="kc-b-notif-card ${n.read ? "" : "is-unread"}" data-notif-id="${n.id}">
                <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
                  <strong>${title}</strong>
                  <span class="kc-f-pill ${n.read ? "kc-f-pill-private" : "kc-f-pill-active"}">
                    ${n.read ? t("buyerPortal.notifications.readLabel") : t("buyerPortal.notifications.unreadLabel")}
                  </span>
                </div>
                <p style="margin: 0; color: var(--kc-text-muted);">${body}</p>
                <div class="kc-f-stat-sub">${timeText}</div>
                <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.35rem;">
                  ${openHref ? `<a href="${openHref}" class="kc-btn kc-btn-primary" data-open-notif="${n.id}" style="min-height: 38px; padding: 0.4rem 0.85rem; font-size: 0.88rem;">${t("buyerPortal.notifications.openButton")}</a>` : ""}
                  ${!n.read ? `<button type="button" class="kc-btn kc-btn-secondary" data-read-notif="${n.id}" style="min-height: 38px; padding: 0.4rem 0.85rem; font-size: 0.88rem;">${t("buyerPortal.notifications.markReadButton")}</button>` : ""}
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  await renderNotificationsList();

  markAllBtn?.addEventListener("click", async () => {
    await markAllNotificationsRead(accountRef.id);
    await refreshHeaderNotificationBadge(accountRef.id);
    await renderNotificationsList();
  });

  listEl?.addEventListener("click", async (e) => {
    const readBtn = e.target.closest("[data-read-notif]");
    if (readBtn) {
      await markNotificationRead(accountRef.id, readBtn.getAttribute("data-read-notif"));
      await refreshHeaderNotificationBadge(accountRef.id);
      await renderNotificationsList();
      return;
    }

    const openLink = e.target.closest("[data-open-notif]");
    if (openLink) {
      await markNotificationRead(accountRef.id, openLink.getAttribute("data-open-notif"));
      await refreshHeaderNotificationBadge(accountRef.id);
    }
  });
}

if (typeof document !== "undefined" && document.body?.dataset?.buyerPage === "notifications") {
  runNotificationsPage();
}
