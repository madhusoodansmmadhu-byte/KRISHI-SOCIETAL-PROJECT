/**
 * Shared portal dashboard initializer for Small Farmer, Farmer, and Buyer portals.
 * Enforces matching role session before revealing dashboard UI.
 */

import { initLanguage, onLanguageChange, getRoleDisplayName, t } from "../onboarding/language.js";
import { logoutSupabaseSession, requireRoleSession } from "../onboarding/authentication.js";
import { mountLanguageSwitcher, renderPageStatusBanner } from "./language-switcher.js";
import { renderIcon } from "./icons.js";
import { initVoiceAssistant } from "./voice-assistant.js";

const PORTAL_CONFIG = Object.freeze({
  "small-farmer": {
    i18nKey: "smallFarmer",
    roleIcon: "smallFarmer",
    cards: [
      { key: "sellProduce", icon: "package", href: "./pages/sell-produce.html", ctaKey: "dashboard.smallFarmer.cards.sellProduce.cta" },
      { key: "myProduce", icon: "tag", href: "#kc-my-produce-section", ctaKey: "dashboard.smallFarmer.cards.myProduce.cta" },
      { key: "collective", icon: "users" },
      { key: "bids", icon: "chart", href: "#kc-sf-offers-section", ctaKey: "dashboard.smallFarmer.cards.bids.cta" },
    ],
  },
  farmer: {
    i18nKey: "farmer",
    roleIcon: "farmer",
    cards: [
      { key: "bulk", icon: "package" },
      { key: "bids", icon: "tag" },
      { key: "insights", icon: "chart" },
    ],
  },
  buyer: {
    i18nKey: "buyer",
    roleIcon: "buyer",
    cards: [
      { key: "browse", icon: "search" },
      { key: "orders", icon: "tag" },
      { key: "suppliers", icon: "users" },
    ],
  },
});

function renderDashboardContent(expectedRole, account) {
  const config = PORTAL_CONFIG[expectedRole];
  const ns = config.i18nKey;

  document.title = t(`dashboard.${ns}.pageTitle`);

  const roleBadge = document.getElementById("kc-dash-role-badge");
  if (roleBadge) {
    roleBadge.innerHTML = `${renderIcon(config.roleIcon, "kc-btn-icon")}<span></span>`;
    roleBadge.querySelector("span").textContent = getRoleDisplayName(expectedRole);
  }

  const titleEl = document.getElementById("kc-dash-welcome-title");
  if (titleEl) {
    titleEl.textContent = t(`dashboard.${ns}.welcomeTitle`, { name: account.fullName });
  }

  const subtitleEl = document.getElementById("kc-dash-welcome-subtitle");
  if (subtitleEl) {
    subtitleEl.textContent = t(`dashboard.${ns}.welcomeSubtitle`);
  }

  const metaEl = document.getElementById("kc-dash-meta");
  if (metaEl) {
    const locationParts = [
      account.address?.villageCity,
      account.address?.district,
      account.address?.state,
    ].filter(Boolean);
    const locationValue = locationParts.join(", ");

    let roleSpecificText = "";
    if (expectedRole === "buyer") {
      const bType = account.roleDetails?.buyerType === "business" ? "business" : "individual";
      roleSpecificText = t(`registration.step3.buyerTypes.${bType}`);
      if (bType === "business" && account.roleDetails?.businessName) {
        roleSpecificText = `${account.roleDetails.businessName} (${roleSpecificText})`;
      }
    } else {
      const unitKey = account.roleDetails?.landUnit === "hectare" ? "hectare" : "acre";
      roleSpecificText = `${account.roleDetails?.landArea ?? ""} ${t(`registration.step3.units.${unitKey}`)}`.trim();
    }

    metaEl.innerHTML = `
      <span><strong>${t("dashboard.mobileLabel")}:</strong> <span data-user-mobile></span></span>
      <span><strong>${t("dashboard.locationLabel")}:</strong> <span data-user-location></span></span>
      <span><strong>${expectedRole === "buyer" ? t("dashboard.buyerTypeLabel") : t("dashboard.landLabel")}:</strong> <span data-user-role-detail></span></span>
    `;
    metaEl.querySelector("[data-user-mobile]").textContent = account.mobile;
    metaEl.querySelector("[data-user-location]").textContent = locationValue;
    metaEl.querySelector("[data-user-role-detail]").textContent = roleSpecificText;
  }

  const cardsGrid = document.getElementById("kc-dash-cards");
  if (cardsGrid) {
    cardsGrid.innerHTML = config.cards
      .map(
        (card) => `
      <article class="kc-action-card">
        <div class="kc-action-card-head">
          <div class="kc-action-icon">${renderIcon(card.icon)}</div>
          <h3 class="kc-action-title">${t(`dashboard.${ns}.cards.${card.key}.title`)}</h3>
        </div>
        <p class="kc-action-desc">${t(`dashboard.${ns}.cards.${card.key}.desc`)}</p>
        <div class="kc-action-footer">
          ${
            card.href
              ? `<a href="${card.href}" class="kc-btn kc-btn-primary" style="min-height: 40px; padding: 0.45rem 1rem; font-size: 0.92rem;">${t(card.ctaKey)}</a>`
              : `<span class="kc-status-tag">${t(`dashboard.${ns}.cards.${card.key}.tag`)}</span>`
          }
        </div>
      </article>
    `,
      )
      .join("");
  }

  // Account summary card (user-entered fields are never translated)
  const summaryEl = document.getElementById("kc-dash-profile-dl");
  if (summaryEl) {
    const addr = account.address ?? {};
    const fullAddress = [
      addr.doorNumber,
      addr.street,
      addr.villageCity,
      addr.taluk,
      addr.district,
      addr.state,
      addr.pinCode,
    ]
      .filter(Boolean)
      .join(", ");

    const rows = [
      { label: t("registration.step1.fullNameLabel"), value: account.fullName },
      { label: t("review.roleLabel"), value: getRoleDisplayName(account.role) },
      { label: t("registration.step1.mobileLabel"), value: account.mobile },
      {
        label: t("registration.step1.emailLabel"),
        value: account.email?.trim() ? account.email.trim() : t("review.notProvided"),
      },
      { label: t("dashboard.locationLabel"), value: fullAddress },
    ];

    if (expectedRole === "buyer") {
      const bType = account.roleDetails?.buyerType === "business" ? "business" : "individual";
      rows.push({
        label: t("dashboard.buyerTypeLabel"),
        value: t(`registration.step3.buyerTypes.${bType}`),
      });
      if (bType === "business") {
        rows.push({
          label: t("registration.step3.businessNameLabel"),
          value: account.roleDetails?.businessName || t("review.notProvided"),
        });
        rows.push({
          label: t("registration.step3.businessCategoryLabel"),
          value: account.roleDetails?.businessCategory
            ? t(`registration.step3.categories.${account.roleDetails.businessCategory}`)
            : t("review.notProvided"),
        });
      }
    } else {
      const unitKey = account.roleDetails?.landUnit === "hectare" ? "hectare" : "acre";
      rows.push({
        label: t("dashboard.landLabel"),
        value: `${account.roleDetails?.landArea ?? ""} ${t(`registration.step3.units.${unitKey}`)}`.trim(),
      });
    }

    summaryEl.innerHTML = rows
      .map(
        () => `
      <div class="kc-review-row">
        <dt></dt>
        <dd></dd>
      </div>
    `,
      )
      .join("");

    const rowNodes = summaryEl.querySelectorAll(".kc-review-row");
    rows.forEach((row, index) => {
      rowNodes[index].querySelector("dt").textContent = row.label;
      rowNodes[index].querySelector("dd").textContent = row.value;
    });
  }
}

/**
 * Initialize one of the three role dashboards.
 * @param {"small-farmer"|"farmer"|"buyer"} expectedRole
 */
export async function initPortalDashboard(expectedRole, options = {}) {
  const active = await requireRoleSession(expectedRole);
  if (!active) {
    return null;
  }

  await initLanguage();
  mountLanguageSwitcher();
  renderPageStatusBanner();

  const mainEl = document.getElementById("kc-dashboard-main");
  if (mainEl) {
    mainEl.hidden = false;
  }

  renderDashboardContent(expectedRole, active.account);
  if (typeof options.onDashboardRender === "function") {
    await options.onDashboardRender(active);
  }

  onLanguageChange(async () => {
    renderDashboardContent(expectedRole, active.account);
    if (typeof options.onDashboardRender === "function") {
      await options.onDashboardRender(active);
    }
  });

  const logoutBtn = document.getElementById("kc-logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      logoutSupabaseSession();
    });
  }

  if (expectedRole === "small-farmer" || expectedRole === "farmer") {
    initVoiceAssistant({ portalRole: expectedRole, account: active.account });
  }

  return active;
}
