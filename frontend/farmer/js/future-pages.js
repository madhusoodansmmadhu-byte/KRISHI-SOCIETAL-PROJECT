/**
 * Controller for Farmer future-module preparation pages (`buyer-offers.html`,
 * `my-orders.html`, `earnings.html`) and Farmer `profile.html`.
 */

import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderSellerOffersPanel } from "../../shared/js/components/seller-offers.js";
import { getRoleDisplayName } from "../../shared/js/onboarding/language.js";
import { createFarmerOfferAnalyzer } from "./offer-price-analyzer.js";
import { getFarmsForAccount } from "./farm-storage.js";
import {
  getCombinedListingsForAccount,
  getEstimatesForAccount,
  getFarmerSettings,
  saveFarmerSettings,
} from "./farmer-produce-storage.js";
import { convertAreaToAcres, formatNumber } from "./farmer-catalogue.js";
import { initFarmerPage, t } from "./farmer-shared.js";

const pageType = document.body.dataset.farmerFuturePage;

async function initProfilePage() {
  const active = await initFarmerPage({
    activeNav: "profile",
    onLanguageUpdated: async () => {
      await renderProfile();
    },
  });
  if (!active) return;

  const { account } = active;
  const feedback = document.getElementById("kc-fp-feedback");
  const dl = document.getElementById("kc-fp-summary-dl");
  const chkHarvest = document.getElementById("fp-harvest-reminders");
  const chkOffers = document.getElementById("fp-offer-alerts");

  async function renderProfile() {
    const farmsResult = await getFarmsForAccount(account.id);
    const farms = farmsResult.farms;
    const totalAcres = farms.reduce((s, f) => s + convertAreaToAcres(f.area, f.areaUnit), 0);
    const [estimatesResult, combinedResult] = await Promise.all([
      getEstimatesForAccount(account.id),
      getCombinedListingsForAccount(account.id),
    ]);
    const estCount = estimatesResult.estimates.length;
    const combCount = combinedResult.listings.length;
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
      [t("registration.step1.fullNameLabel"), account.fullName],
      [t("review.roleLabel"), getRoleDisplayName(account.role)],
      [t("registration.step1.mobileLabel"), account.mobile],
      [t("registration.step1.emailLabel"), account.email?.trim() ? account.email.trim() : t("review.notProvided")],
      [t("dashboard.locationLabel"), fullAddress],
      [t("dashboard.landLabel"), `${account.roleDetails?.landArea ?? ""} ${t(`registration.step3.units.${account.roleDetails?.landUnit === "hectare" ? "hectare" : "acre"}`)}`],
      [t("farmerPortal.stats.totalFarms"), `${farms.length} (${formatNumber(totalAcres, 1)} ${t("registration.step3.units.acre")})`],
      [t("farmerPortal.nav.myProduce"), `${estCount} / ${combCount}`],
    ];

    dl.innerHTML = rows.map(() => `<div class="kc-review-row"><dt></dt><dd></dd></div>`).join("");
    const nodes = dl.querySelectorAll(".kc-review-row");
    rows.forEach(([label, val], idx) => {
      nodes[idx].querySelector("dt").textContent = label;
      nodes[idx].querySelector("dd").textContent = val;
    });
  }

  const savedSettings = await getFarmerSettings(account.id);
  if (chkHarvest) chkHarvest.checked = Boolean(savedSettings.harvestReminders);
  if (chkOffers) chkOffers.checked = Boolean(savedSettings.offerAlerts);

  await renderProfile();

  document.getElementById("kc-fp-save-prefs")?.addEventListener("click", async () => {
    await saveFarmerSettings(account.id, {
      harvestReminders: Boolean(chkHarvest?.checked),
      offerAlerts: Boolean(chkOffers?.checked),
    });
    showBanner(feedback, "success", t("farmerPortal.profile.prefsSaved"));
  });
}

async function initOffersOrOrdersPage(mode) {
  let accountRef = null;
  let analyzer = null;
  const activeNav = mode === "offers" ? "offers" : "orders";
  const containerId = mode === "offers" ? "kc-f-offers-list" : "kc-f-orders-list";
  const feedbackId = mode === "offers" ? "kc-f-offers-feedback" : "kc-f-orders-feedback";

  const active = await initFarmerPage({
    activeNav,
    onLanguageUpdated: async () => {
      if (accountRef) {
        await renderSellerOffersPanel(containerId, accountRef, {
          mode,
          feedbackId,
          enableFarmerPriceCalculator: true,
          onAnalyzeOffer: async (req) => {
            await analyzer?.openForRequest(req);
          },
          onChanged: () => analyzer?.refresh(),
        });
        analyzer?.refresh();
      }
    },
  });
  if (!active) return;

  accountRef = active.account;
  analyzer = await createFarmerOfferAnalyzer("kc-f-price-analyzer-slot", accountRef);
  await renderSellerOffersPanel(containerId, accountRef, {
    mode,
    feedbackId,
    enableFarmerPriceCalculator: true,
    onAnalyzeOffer: async (req) => {
      await analyzer?.openForRequest(req);
    },
    onChanged: () => analyzer?.refresh(),
  });
}

if (pageType === "profile") {
  initProfilePage();
} else if (pageType === "offers") {
  initOffersOrOrdersPage("offers");
} else if (pageType === "orders") {
  initOffersOrOrdersPage("orders");
} else if (pageType) {
  initFarmerPage({ activeNav: pageType });
}
