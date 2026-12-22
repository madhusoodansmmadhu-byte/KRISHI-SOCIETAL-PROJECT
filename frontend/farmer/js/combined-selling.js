import { showBanner } from "../../shared/js/components/language-switcher.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  FARMER_QUANTITY_UNITS,
  convertFromKg,
  convertToKg,
  formatNumber,
  getCropDisplayName,
  getGradeDisplayName,
  getUnitDisplayName,
} from "./farmer-catalogue.js";
import { getFarmById } from "./farm-storage.js";
import {
  computeEstimateMetrics,
  createCombinedListing,
  deleteCombinedListing,
  getCombinedListingsForAccount,
  getEstimatesForAccount,
  removeContributionFromCombined,
  updateCombinedListingStatus,
} from "./farmer-produce-storage.js";
import { formatFarmerDate, initFarmerPage, t } from "./farmer-shared.js";

async function runCombinedSelling() {
  let selectedCropId = "";
  let selectedMap = new Map(); // estimateId -> { checked, quantity, unit }

  const active = await initFarmerPage({
    activeNav: "combined",
    onLanguageUpdated: async () => {
      await renderCropDropdown();
      renderUnitDropdown();
      await renderEligibleEstimates();
      await renderCombinedSummary();
      await renderExistingCombinedListings();
    },
  });
  if (!active) return;

  const { account } = active;
  const errorBanner = document.getElementById("kc-comb-error");
  const successBanner = document.getElementById("kc-comb-success");
  const cropSel = document.getElementById("comb-crop");
  const unitSel = document.getElementById("comb-unit");
  const eligibleWrap = document.getElementById("kc-comb-eligible-list");
  const summaryWrap = document.getElementById("kc-comb-summary-content");
  const existingWrap = document.getElementById("kc-comb-existing-list");
  const submitBtn = document.getElementById("kc-comb-submit");

  async function getEligibleEstimates() {
    const all = (await getEstimatesForAccount(account.id)).estimates;
    const entries = await Promise.all(
      all
        .filter((est) => est.listingStatus !== "closed")
        .map(async (est) => ({
          est,
          metrics: await computeEstimateMetrics(est, account.id),
        })),
    );
    return entries.filter(({ metrics }) => metrics.unallocatedCapacityKg > 0.01);
  }

  async function renderCropDropdown() {
    const eligible = await getEligibleEstimates();
    const cropsMap = new Map();
    for (const { est } of eligible) {
      if (!cropsMap.has(est.cropId)) {
        cropsMap.set(est.cropId, {
          cropId: est.cropId,
          cropName: est.cropName,
          farms: new Set(),
        });
      }
      cropsMap.get(est.cropId).farms.add(est.farmId);
    }

    const entries = [...cropsMap.values()];
    if (entries.length === 0) {
      cropSel.innerHTML = `<option value="">${t("farmerPortal.combined.noEligibleCrops")}</option>`;
      selectedCropId = "";
      return;
    }

    if (!selectedCropId || !cropsMap.has(selectedCropId)) {
      const multiFarm = entries.find((e) => e.farms.size >= 2);
      selectedCropId = (multiFarm ?? entries[0]).cropId;
    }

    cropSel.innerHTML = entries
      .map((entry) => {
        const label = `${getCropDisplayName({ crop_id: entry.cropId, produce_name: entry.cropName }, t)} (${entry.farms.size} ${t("farmerPortal.combined.farmsCountSuffix")})`;
        return `<option value="${entry.cropId}" ${entry.cropId === selectedCropId ? "selected" : ""}>${label}</option>`;
      })
      .join("");
  }

  function renderUnitDropdown() {
    const cur = unitSel.value || "kg";
    unitSel.innerHTML = FARMER_QUANTITY_UNITS.map(
      (u) => `<option value="${u}" ${u === cur ? "selected" : ""}>${getUnitDisplayName(u, t)}</option>`,
    ).join("");
  }

  async function renderEligibleEstimates() {
    if (!eligibleWrap) return;
    const lang = getCurrentLanguage();
    const eligible = (await getEligibleEstimates()).filter(
      ({ est }) => est.cropId === selectedCropId,
    );

    if (eligible.length === 0) {
      eligibleWrap.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("farmerPortal.combined.noEligibleTitle")}</strong></p>
          <p>${t("farmerPortal.combined.noEligibleDesc")}</p>
          <a href="./sell-produce.html" class="kc-btn kc-btn-primary">${t("farmerPortal.nav.sellProduce")}</a>
        </div>
      `;
      if (submitBtn) submitBtn.disabled = true;
      return;
    }

    const distinctFarms = new Set(eligible.map(({ est }) => est.farmId));
    if (submitBtn) submitBtn.disabled = distinctFarms.size < 2;

    const farms = await Promise.all(
      eligible.map(({ est }) => getFarmById(account.id, est.farmId)),
    );
    eligibleWrap.innerHTML = eligible
      .map(({ est, metrics }, index) => {
        const farm = farms[index] ?? est.farmSnapshot;
        const loc = [farm?.location?.village, farm?.location?.district].filter(Boolean).join(", ");
        const maxInEstUnit = convertFromKg(metrics.unallocatedCapacityKg, est.unit);

        if (!selectedMap.has(est.id)) {
          selectedMap.set(est.id, {
            checked: false,
            quantity: String(maxInEstUnit),
            unit: est.unit,
          });
        }
        const rowState = selectedMap.get(est.id);
        const unitLabel = getUnitDisplayName(est.unit, t);
        const gradesText = (est.estimatedGrades ?? [])
          .filter((g) => Number(g.quantity) > 0)
          .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)} ${unitLabel}`)
          .join(" | ");

        return `
          <div class="kc-sp-item-card ${rowState.checked ? "is-confirmed" : ""}" data-est-row="${est.id}">
            <div class="kc-sp-item-head">
              <label style="display: flex; align-items: flex-start; gap: 0.65rem; cursor: pointer;">
                <input type="checkbox" data-comb-check="${est.id}" ${rowState.checked ? "checked" : ""} style="width: 20px; height: 20px; margin-top: 3px; accent-color: var(--kc-green-700);" />
                <div>
                  <h3 class="kc-sp-item-title">${farm?.name ?? ""} — ${getCropDisplayName({ crop_id: est.cropId, produce_name: est.cropName }, t)}</h3>
                  <p class="kc-sp-item-sub">${loc}</p>
                </div>
              </label>
              <span class="kc-f-pill ${metrics.isConfirmedPhysicalStock ? "kc-f-pill-confirmed" : "kc-f-pill-estimate"}">
                ${metrics.isConfirmedPhysicalStock ? t("farmerPortal.combined.confirmedStockTag") : t("farmerPortal.estimation.preHarvestTag")}
              </span>
            </div>

            <div class="kc-f-stat-sub" style="margin-bottom: 0.65rem;">
              ${t("farmerPortal.combined.availableToAllocate")}: <strong>${formatNumber(maxInEstUnit)} ${unitLabel}</strong>
              ${metrics.committedCombinedKg > 0 ? ` (${t("farmerPortal.combined.alreadyCommitted")}: ${formatNumber(convertFromKg(metrics.committedCombinedKg, est.unit))} ${unitLabel})` : ""}
              ${est.expectedHarvestDate ? ` | ${t("farmerPortal.farms.expectedHarvestLabel")}: ${formatFarmerDate(est.expectedHarvestDate, lang)}` : ""}
            </div>
            <div class="kc-f-stat-sub" style="margin-bottom: 0.75rem;">${t("farmerPortal.estimation.gradesHeading")}: ${gradesText}</div>

            <div class="kc-form-grid kc-form-grid-2">
              <div class="kc-field">
                <label class="kc-label" for="comb-qty-${est.id}">${t("farmerPortal.combined.contributionQtyLabel")}</label>
                <input id="comb-qty-${est.id}" type="number" step="0.01" min="0.01" max="${maxInEstUnit}" class="kc-input" data-comb-qty="${est.id}" value="${rowState.quantity}" />
              </div>
              <div class="kc-field">
                <label class="kc-label" for="comb-u-${est.id}">${t("produceDetails.unitLabel")}</label>
                <select id="comb-u-${est.id}" class="kc-select" data-comb-unit="${est.id}">
                  ${FARMER_QUANTITY_UNITS.map(
                    (u) => `<option value="${u}" ${u === rowState.unit ? "selected" : ""}>${getUnitDisplayName(u, t)}</option>`,
                  ).join("")}
                </select>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function renderCombinedSummary() {
    if (!summaryWrap) return;
    const eligible = await getEligibleEstimates();
    const eligibleById = new Map(eligible.map((x) => [x.est.id, x]));
    const displayUnit = unitSel.value || "kg";
    const chosen = [];
    const distinctFarms = new Set();
    let totalKg = 0;
    const gradeSumsKg = {};

    for (const [estId, rowState] of selectedMap.entries()) {
      if (!rowState.checked) continue;
      const entry = eligibleById.get(estId);
      if (!entry || entry.est.cropId !== selectedCropId) continue;

      const qty = Number(rowState.quantity);
      const qKg = convertToKg(qty, rowState.unit);
      if (!Number.isFinite(qKg) || qKg <= 0) continue;

      distinctFarms.add(entry.est.farmId);
      totalKg += qKg;

      const sourceTotalKg =
        entry.metrics.actualHarvestedKg > 0
          ? entry.metrics.actualHarvestedKg
          : entry.metrics.estimatedTotalKg;
      const ratio = sourceTotalKg > 0 ? Math.min(1, qKg / sourceTotalKg) : 1;
      const sourceGrades =
        entry.metrics.actualHarvestedKg > 0 ? entry.est.actualGrades : entry.est.estimatedGrades;

      for (const g of sourceGrades ?? []) {
        if (Number(g.quantity) > 0) {
          const gKg = (convertToKg(g.quantity, entry.est.unit) || 0) * ratio;
          gradeSumsKg[g.gradeId] = (gradeSumsKg[g.gradeId] ?? 0) + gKg;
        }
      }

      const farm = (await getFarmById(account.id, entry.est.farmId)) ?? entry.est.farmSnapshot;
      chosen.push({
        farmName: farm?.name ?? "",
        qty,
        unit: rowState.unit,
      });
    }

    if (chosen.length === 0) {
      summaryWrap.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.combined.summaryEmpty")}</p>`;
      return;
    }

    const totalInDisplay = convertFromKg(totalKg, displayUnit);
    const displayUnitLabel = getUnitDisplayName(displayUnit, t);
    const gradeLines = Object.entries(gradeSumsKg)
      .map(
        ([gId, gKg]) =>
          `${getGradeDisplayName(gId, t)}: ${formatNumber(convertFromKg(gKg, displayUnit))} ${displayUnitLabel}`,
      )
      .join(" | ");

    summaryWrap.innerHTML = `
      <dl class="kc-review-dl">
        <div class="kc-review-row">
          <dt>${t("farmerPortal.combined.selectedFarmsCountLabel")}</dt>
          <dd>${distinctFarms.size}</dd>
        </div>
        <div class="kc-review-row">
          <dt>${t("farmerPortal.combined.combinedTotalLabel")}</dt>
          <dd><strong>${formatNumber(totalInDisplay)} ${displayUnitLabel}</strong></dd>
        </div>
        <div class="kc-review-row" style="grid-column: 1 / -1;">
          <dt>${t("farmerPortal.combined.gradeTotalsLabel")}</dt>
          <dd>${gradeLines || t("review.notProvided")}</dd>
        </div>
        <div class="kc-review-row" style="grid-column: 1 / -1;">
          <dt>${t("farmerPortal.combined.contributionsLabel")}</dt>
          <dd>${chosen.map((c) => `${c.farmName}: ${formatNumber(c.qty)} ${getUnitDisplayName(c.unit, t)}`).join(" • ")}</dd>
        </div>
      </dl>
    `;
  }

  async function renderExistingCombinedListings() {
    if (!existingWrap) return;
    const lang = getCurrentLanguage();
    const list = (await getCombinedListingsForAccount(account.id)).listings;

    if (list.length === 0) {
      existingWrap.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.combined.noCombinedListings")}</p>`;
      return;
    }

    existingWrap.innerHTML = `
      <div class="kc-sp-items-stack">
        ${list
          .map((cl) => {
            const unitLabel = getUnitDisplayName(cl.displayUnit || "kg", t);
            const cropLabel = getCropDisplayName({ crop_id: cl.cropId, produce_name: cl.cropName }, t);
            const gradeText = (cl.gradeSummaryKg ?? [])
              .map(
                (g) =>
                  `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(convertFromKg(g.quantityKg, cl.displayUnit || "kg"))} ${unitLabel}`,
              )
              .join(" | ");

            return `
              <article class="kc-sp-item-card" data-combined-id="${cl.id}">
                <div class="kc-sp-item-head">
                  <div>
                    <h3 class="kc-sp-item-title">${cropLabel} — ${formatNumber(cl.totalEstimatedQuantity)} ${unitLabel}</h3>
                    <p class="kc-sp-item-sub">
                      ${t("farmerPortal.combined.selectedFarmsCountLabel")}: ${cl.contributions.length} |
                      ${t(`farmerPortal.harvestStatuses.${cl.harvestStatus}`)}
                    </p>
                  </div>
                  <div class="kc-f-badge-row">
                    <span class="kc-f-pill kc-f-pill-combined">${t("farmerPortal.myProduce.combinedType")}</span>
                    <span class="kc-f-pill ${cl.listingStatus === "active" ? "kc-f-pill-active" : "kc-f-pill-paused"}">
                      ${t(`farmerPortal.listingStatuses.${cl.listingStatus}`)}
                    </span>
                  </div>
                </div>

                <div class="kc-f-stat-sub" style="margin-bottom: 0.5rem;">
                  <strong>${t("farmerPortal.combined.gradeTotalsLabel")}:</strong> ${gradeText}
                </div>

                <ul class="kc-f-list" style="margin-bottom: 0.75rem;">
                  ${(cl.contributions ?? [])
                    .map((c) => {
                      const loc = [c.farmLocation?.village, c.farmLocation?.district].filter(Boolean).join(", ");
                      return `
                        <li class="kc-f-list-item">
                          <div>
                            <strong>${c.farmName}</strong> (${loc})
                            <div class="kc-f-stat-sub">
                              ${formatNumber(c.quantity)} ${getUnitDisplayName(c.unit, t)}
                              ${c.expectedHarvestDate ? ` | ${formatFarmerDate(c.expectedHarvestDate, lang)}` : ""}
                            </div>
                          </div>
                          ${
                            cl.contributions.length > 2 && cl.listingStatus !== "closed"
                              ? `<button type="button" class="kc-btn kc-btn-ghost" data-remove-contrib="${cl.id}" data-est-id="${c.estimateId}">${t("common.remove")}</button>`
                              : ""
                          }
                        </li>
                      `;
                    })
                    .join("")}
                </ul>

                <div class="kc-produce-card-actions">
                  ${
                    cl.listingStatus === "active"
                      ? `<button type="button" class="kc-btn kc-btn-secondary" data-comb-status="paused" data-id="${cl.id}">${t("farmerPortal.myProduce.pauseButton")}</button>`
                      : cl.listingStatus === "paused"
                        ? `<button type="button" class="kc-btn kc-btn-primary" data-comb-status="active" data-id="${cl.id}">${t("farmerPortal.myProduce.reactivateButton")}</button>`
                        : ""
                  }
                  ${
                    cl.listingStatus !== "closed"
                      ? `<button type="button" class="kc-btn kc-btn-secondary" data-comb-status="closed" data-id="${cl.id}">${t("farmerPortal.myProduce.closeButton")}</button>`
                      : ""
                  }
                  <button type="button" class="kc-btn kc-btn-danger-outline" data-comb-delete="${cl.id}">
                    ${t("myProduce.deleteButton")}
                  </button>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  await renderCropDropdown();
  renderUnitDropdown();
  await renderEligibleEstimates();
  await renderCombinedSummary();
  await renderExistingCombinedListings();

  cropSel?.addEventListener("change", async () => {
    selectedCropId = cropSel.value;
    selectedMap.clear();
    await renderEligibleEstimates();
    await renderCombinedSummary();
  });

  unitSel?.addEventListener("change", async () => {
    await renderCombinedSummary();
  });

  eligibleWrap?.addEventListener("change", async (e) => {
    const chk = e.target.closest("[data-comb-check]");
    if (chk) {
      const id = chk.getAttribute("data-comb-check");
      const entry = selectedMap.get(id) ?? { checked: false, quantity: "", unit: "kg" };
      entry.checked = chk.checked;
      selectedMap.set(id, entry);
      chk.closest("[data-est-row]")?.classList.toggle("is-confirmed", chk.checked);
      await renderCombinedSummary();
      return;
    }

    const uSel = e.target.closest("[data-comb-unit]");
    if (uSel) {
      const id = uSel.getAttribute("data-comb-unit");
      const entry = selectedMap.get(id);
      if (entry) {
        entry.unit = uSel.value;
        selectedMap.set(id, entry);
      }
      await renderCombinedSummary();
    }
  });

  eligibleWrap?.addEventListener("input", async (e) => {
    const qtyEl = e.target.closest("[data-comb-qty]");
    if (!qtyEl) return;
    const id = qtyEl.getAttribute("data-comb-qty");
    const entry = selectedMap.get(id);
    if (entry) {
      entry.quantity = qtyEl.value.trim();
      selectedMap.set(id, entry);
    }
    await renderCombinedSummary();
  });

  document.getElementById("kc-comb-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showBanner(errorBanner, "error", "");
    showBanner(successBanner, "success", "");

    const contributions = [];
    for (const [estimateId, rowState] of selectedMap.entries()) {
      if (rowState.checked) {
        contributions.push({
          estimateId,
          quantity: rowState.quantity,
          unit: rowState.unit,
        });
      }
    }

    const visEl = document.querySelector('input[name="comb-visibility"]:checked');
    const result = await createCombinedListing(account.id, {
      cropId: selectedCropId,
      displayUnit: unitSel.value,
      contributions,
      expectedPricePerKg: document.getElementById("comb-price").value.trim(),
      visibility: visEl ? visEl.value : "private_until_harvest",
      notes: document.getElementById("comb-notes").value,
    });

    if (!result.ok) {
      showBanner(errorBanner, "error", t(result.errorKey || "validation.fixErrors"));
      return;
    }

    selectedMap.clear();
    document.getElementById("comb-price").value = "";
    document.getElementById("comb-notes").value = "";
    showBanner(successBanner, "success", t("farmerPortal.combined.createSuccess"));
    await renderCropDropdown();
    await renderEligibleEstimates();
    await renderCombinedSummary();
    await renderExistingCombinedListings();
  });

  existingWrap?.addEventListener("click", async (e) => {
    const statusBtn = e.target.closest("[data-comb-status]");
    if (statusBtn) {
      const res = await updateCombinedListingStatus(
        account.id,
        statusBtn.getAttribute("data-id"),
        statusBtn.getAttribute("data-comb-status"),
      );
      if (!res.ok) showBanner(errorBanner, "error", t(res.errorKey));
      else {
        await renderCropDropdown();
        await renderEligibleEstimates();
        await renderExistingCombinedListings();
      }
      return;
    }

    const rmContrib = e.target.closest("[data-remove-contrib]");
    if (rmContrib) {
      const res = await removeContributionFromCombined(
        account.id,
        rmContrib.getAttribute("data-remove-contrib"),
        rmContrib.getAttribute("data-est-id"),
      );
      if (!res.ok) showBanner(errorBanner, "error", t(res.errorKey));
      else {
        await renderCropDropdown();
        await renderEligibleEstimates();
        await renderExistingCombinedListings();
      }
      return;
    }

    const delBtn = e.target.closest("[data-comb-delete]");
    if (delBtn) {
      await deleteCombinedListing(account.id, delBtn.getAttribute("data-comb-delete"));
      await renderCropDropdown();
      await renderEligibleEstimates();
      await renderCombinedSummary();
      await renderExistingCombinedListings();
    }
  });
}

runCombinedSelling();
