import { showBanner } from "../../shared/js/components/language-switcher.js";
import { renderIcon } from "../../shared/js/components/icons.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  HARVEST_STATUSES,
  LISTING_STATUSES,
  VISIBILITY_OPTIONS,
  convertFromKg,
  formatNumber,
  getCropDisplayName,
  getGradeDisplayName,
  getUnitDisplayName,
} from "./farmer-catalogue.js";
import { createFarmerImageObjectUrl, getFarmsForAccount } from "./farm-storage.js";
import {
  computeEstimateMetrics,
  deleteCombinedListing,
  deleteFarmerEstimateSafely,
  getCombinedListingsForAccount,
  getEstimateById,
  getEstimatesForAccount,
  updateCombinedListingStatus,
  updateEstimateListingStatus,
} from "./farmer-produce-storage.js";
import {
  formatFarmerDate,
  initFarmerPage,
  releaseAllFarmerObjectUrls,
  t,
  trackFarmerObjectUrl,
} from "./farmer-shared.js";

async function runFarmerMyProduce() {
  let pendingDelete = null; // { kind: "individual"|"combined", id }

  const active = await initFarmerPage({
    activeNav: "produce",
    onLanguageUpdated: async () => {
      await populateFilterSelects();
      await renderListings();
    },
  });
  if (!active) return;

  const { account } = active;
  const feedbackEl = document.getElementById("kc-fmp-feedback");
  const listEl = document.getElementById("kc-fmp-list");
  const modalWrap = document.getElementById("kc-fmp-modal-wrap");
  const modalBody = document.getElementById("kc-fmp-modal-body");
  const modalTitle = document.getElementById("kc-fmp-modal-title");

  const fltType = document.getElementById("flt-type");
  const fltFarm = document.getElementById("flt-farm");
  const fltCrop = document.getElementById("flt-crop");
  const fltGrade = document.getElementById("flt-grade");
  const fltHarvest = document.getElementById("flt-harvest");
  const fltVis = document.getElementById("flt-visibility");
  const fltStatus = document.getElementById("flt-status");

  async function populateFilterSelects() {
    const [farmsResult, estimatesResult, combinedResult] = await Promise.all([
      getFarmsForAccount(account.id),
      getEstimatesForAccount(account.id),
      getCombinedListingsForAccount(account.id),
    ]);
    const farms = farmsResult.farms;
    const estimates = estimatesResult.estimates;
    const combined = combinedResult.listings;

    const cur = {
      type: fltType.value || "all",
      farm: fltFarm.value || "all",
      crop: fltCrop.value || "all",
      grade: fltGrade.value || "all",
      harvest: fltHarvest.value || "all",
      vis: fltVis.value || "all",
      status: fltStatus.value || "all",
    };

    fltType.innerHTML = `
      <option value="all">${t("farmerPortal.myProduce.allOption")}</option>
      <option value="individual">${t("farmerPortal.myProduce.individualType")}</option>
      <option value="combined">${t("farmerPortal.myProduce.combinedType")}</option>
    `;
    fltType.value = cur.type;

    fltFarm.innerHTML =
      `<option value="all">${t("farmerPortal.myProduce.allOption")}</option>` +
      farms.map((f) => `<option value="${f.id}">${f.name}</option>`).join("");
    fltFarm.value = cur.farm;

    const uniqueCrops = new Map();
    [...estimates, ...combined].forEach((x) => {
      if (!uniqueCrops.has(x.cropId)) uniqueCrops.set(x.cropId, x.cropName);
    });
    fltCrop.innerHTML =
      `<option value="all">${t("farmerPortal.myProduce.allOption")}</option>` +
      [...uniqueCrops.entries()]
        .map(([id, name]) => `<option value="${id}">${getCropDisplayName({ crop_id: id, produce_name: name }, t)}</option>`)
        .join("");
    fltCrop.value = cur.crop;

    const gradeKeys = ["premium", "export_grade", "grade_a", "grade_b", "grade_c", "faq"];
    fltGrade.innerHTML =
      `<option value="all">${t("farmerPortal.myProduce.allOption")}</option>` +
      gradeKeys.map((g) => `<option value="${g}">${getGradeDisplayName(g, t)}</option>`).join("");
    fltGrade.value = cur.grade;

    fltHarvest.innerHTML =
      `<option value="all">${t("farmerPortal.myProduce.allOption")}</option>` +
      HARVEST_STATUSES.map((s) => `<option value="${s}">${t(`farmerPortal.harvestStatuses.${s}`)}</option>`).join("");
    fltHarvest.value = cur.harvest;

    fltVis.innerHTML =
      `<option value="all">${t("farmerPortal.myProduce.allOption")}</option>` +
      VISIBILITY_OPTIONS.map((v) => `<option value="${v}">${t(`farmerPortal.visibility.${v}`)}</option>`).join("");
    fltVis.value = cur.vis;

    fltStatus.innerHTML =
      `<option value="all">${t("farmerPortal.myProduce.allOption")}</option>` +
      LISTING_STATUSES.map((s) => `<option value="${s}">${t(`farmerPortal.listingStatuses.${s}`)}</option>`).join("");
    fltStatus.value = cur.status;
  }

  async function openHistoryModal(kind, id) {
    const lang = getCurrentLanguage();
    if (kind === "individual") {
      const est = await getEstimateById(account.id, id);
      if (!est) return;
      modalTitle.textContent = `${getCropDisplayName({ crop_id: est.cropId, produce_name: est.cropName }, t)} — ${est.farmSnapshot?.name ?? ""}`;
      const unitLabel = getUnitDisplayName(est.unit, t);
      const metrics = await computeEstimateMetrics(est, account.id);

      const estGrades = (est.estimatedGrades ?? [])
        .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)} ${unitLabel}`)
        .join(" | ");
      const actGrades = (est.actualGrades ?? [])
        .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)} ${unitLabel}`)
        .join(" | ");

      const historyHtml = (est.history ?? [])
        .slice()
        .reverse()
        .map(
          (h) => `
          <li class="kc-f-list-item">
            <div>
              <strong>${h.type}</strong>
              <div class="kc-f-stat-sub">${formatFarmerDate(h.timestamp, lang)}${h.notes ? ` — ${h.notes}` : ""}</div>
            </div>
            <span>${h.actualHarvestedQuantity !== undefined ? `${formatNumber(h.actualHarvestedQuantity)} ${unitLabel}` : h.newEstimatedQuantity !== undefined ? `${formatNumber(h.newEstimatedQuantity)} ${unitLabel}` : ""}</span>
          </li>
        `,
        )
        .join("");

      modalBody.innerHTML = `
        <dl class="kc-review-dl" style="margin-bottom: 1rem;">
          <div class="kc-review-row"><dt>${t("farmerPortal.estimation.estimatedTotalLabel")}</dt><dd>${formatNumber(est.estimatedTotalQuantity)} ${unitLabel}</dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.harvest.actualTotalLabel")}</dt><dd>${formatNumber(est.actualHarvestedQuantity || 0)} ${unitLabel}</dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.harvest.confirmedAvailableLabel")}</dt><dd>${formatNumber(convertFromKg(metrics.confirmedAvailableKg, est.unit))} ${unitLabel}</dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.combined.alreadyCommitted")}</dt><dd>${formatNumber(convertFromKg(metrics.committedCombinedKg, est.unit))} ${unitLabel}</dd></div>
          <div class="kc-review-row" style="grid-column: 1 / -1;"><dt>${t("farmerPortal.estimation.gradesHeading")}</dt><dd>${estGrades}</dd></div>
          <div class="kc-review-row" style="grid-column: 1 / -1;"><dt>${t("farmerPortal.harvest.actualGradesLabel")}</dt><dd>${actGrades}</dd></div>
        </dl>
        <h3 class="kc-panel-title">${t("farmerPortal.myProduce.historyHeading")}</h3>
        <ul class="kc-f-list">${historyHtml}</ul>
      `;
    } else {
      const cl = (await getCombinedListingsForAccount(account.id)).listings.find(
        (x) => x.id === id,
      );
      if (!cl) return;
      const unitLabel = getUnitDisplayName(cl.displayUnit || "kg", t);
      modalTitle.textContent = `${getCropDisplayName({ crop_id: cl.cropId, produce_name: cl.cropName }, t)} (${t("farmerPortal.myProduce.combinedType")})`;
      modalBody.innerHTML = `
        <dl class="kc-review-dl" style="margin-bottom: 1rem;">
          <div class="kc-review-row"><dt>${t("farmerPortal.combined.combinedTotalLabel")}</dt><dd>${formatNumber(cl.totalEstimatedQuantity)} ${unitLabel}</dd></div>
          <div class="kc-review-row"><dt>${t("farmerPortal.harvest.actualTotalLabel")}</dt><dd>${formatNumber(cl.totalActualQuantity || 0)} ${unitLabel}</dd></div>
        </dl>
        <h3 class="kc-panel-title">${t("farmerPortal.combined.contributionsLabel")}</h3>
        <ul class="kc-f-list">
          ${(cl.contributions ?? [])
            .map(
              (c) => `
            <li class="kc-f-list-item">
              <div><strong>${c.farmName}</strong> (${c.farmLocation?.district ?? ""})</div>
              <span>${formatNumber(c.quantity)} ${getUnitDisplayName(c.unit, t)}</span>
            </li>
          `,
            )
            .join("")}
        </ul>
      `;
    }
    modalWrap.hidden = false;
  }

  async function renderListings() {
    if (!listEl) return;
    releaseAllFarmerObjectUrls();
    const lang = getCurrentLanguage();

    const [estimatesResult, combinedResult] = await Promise.all([
      getEstimatesForAccount(account.id),
      getCombinedListingsForAccount(account.id),
    ]);
    const estimates = estimatesResult.estimates;
    const combined = combinedResult.listings;

    const unified = [
      ...estimates.map((e) => ({ kind: "individual", record: e })),
      ...combined.map((c) => ({ kind: "combined", record: c })),
    ].sort((a, b) =>
      String(b.record.updatedAt ?? b.record.createdAt ?? "").localeCompare(
        String(a.record.updatedAt ?? a.record.createdAt ?? ""),
      ),
    );

    const fType = fltType.value;
    const fFarm = fltFarm.value;
    const fCrop = fltCrop.value;
    const fGrade = fltGrade.value;
    const fHarvest = fltHarvest.value;
    const fVis = fltVis.value;
    const fStatus = fltStatus.value;

    const filtered = unified.filter(({ kind, record }) => {
      if (fType !== "all" && kind !== fType) return false;
      if (fCrop !== "all" && record.cropId !== fCrop) return false;
      if (fHarvest !== "all" && record.harvestStatus !== fHarvest) return false;
      if (fVis !== "all" && record.visibility !== fVis) return false;
      if (fStatus !== "all" && record.listingStatus !== fStatus) return false;

      if (fFarm !== "all") {
        if (kind === "individual" && record.farmId !== fFarm) return false;
        if (kind === "combined" && !(record.contributions ?? []).some((c) => c.farmId === fFarm)) {
          return false;
        }
      }

      if (fGrade !== "all") {
        if (kind === "individual") {
          const hasG = (record.estimatedGrades ?? []).some((g) => g.gradeId === fGrade && Number(g.quantity) > 0);
          if (!hasG) return false;
        } else {
          const hasG = (record.gradeSummaryKg ?? []).some((g) => g.gradeId === fGrade && Number(g.quantityKg) > 0);
          if (!hasG) return false;
        }
      }
      return true;
    });

    if (unified.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("farmerPortal.myProduce.emptyTitle")}</strong></p>
          <p>${t("farmerPortal.myProduce.emptyDesc")}</p>
          <a href="./sell-produce.html" class="kc-btn kc-btn-primary">${t("farmerPortal.nav.sellProduce")}</a>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="kc-empty-state">
          <p><strong>${t("farmerPortal.myProduce.noFilterMatches")}</strong></p>
        </div>
      `;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "kc-f-cards-grid";

    for (const { kind, record } of filtered) {
      const card = document.createElement("article");
      card.className = "kc-produce-card";
      const cropLabel = getCropDisplayName({ crop_id: record.cropId, produce_name: record.cropName }, t);

      if (kind === "individual") {
        const unitLabel = getUnitDisplayName(record.unit, t);
        const gradesText = (record.estimatedGrades ?? [])
          .filter((g) => Number(g.quantity) > 0)
          .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)}`)
          .join(", ");
        const priceText =
          record.expectedPricePerKg !== null && record.expectedPricePerKg !== undefined
            ? `₹${record.expectedPricePerKg} / ${t("produce.units.kg")}`
            : t("review.notProvided");

        card.innerHTML = `
          <div class="kc-produce-card-top">
            <div class="kc-produce-thumb-slot"></div>
            <div style="min-width: 0; flex: 1;">
              <h2 class="kc-sp-item-title"></h2>
              <p class="kc-sp-item-sub"></p>
              <div class="kc-f-badge-row" style="margin-top: 0.4rem;">
                <span class="kc-f-pill kc-f-pill-estimate">${t("farmerPortal.myProduce.individualType")}</span>
                <span class="kc-f-pill ${record.actualHarvestedQuantity > 0 ? "kc-f-pill-confirmed" : "kc-f-pill-estimate"}">
                  ${t(`farmerPortal.harvestStatuses.${record.harvestStatus}`)}
                </span>
                <span class="kc-f-pill kc-f-pill-private">${t(`farmerPortal.visibility.${record.visibility}`)}</span>
                <span class="kc-f-pill ${record.listingStatus === "active" ? "kc-f-pill-active" : "kc-f-pill-paused"}">
                  ${t(`farmerPortal.listingStatuses.${record.listingStatus}`)}
                </span>
              </div>
            </div>
          </div>

          <dl class="kc-review-dl">
            <div class="kc-review-row"><dt>${t("farmerPortal.estimation.estimatedTotalLabel")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("farmerPortal.harvest.actualTotalLabel")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("farmerPortal.estimation.gradesHeading")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("farmerPortal.farms.expectedHarvestLabel")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("myProduce.priceLabel")}</dt><dd></dd></div>
          </dl>

          <div class="kc-produce-card-actions">
            <button type="button" class="kc-btn kc-btn-secondary" data-view-kind="individual" data-view-id="${record.id}">${t("farmerPortal.farms.viewDetailsButton")}</button>
            <a href="./estimate-produce.html?edit=${encodeURIComponent(record.id)}" class="kc-btn kc-btn-secondary">${t("farmerPortal.myProduce.editEstimateButton")}</a>
            <a href="./harvest-management.html?id=${encodeURIComponent(record.id)}" class="kc-btn kc-btn-primary">${t("farmerPortal.myProduce.updateHarvestButton")}</a>
            ${
              record.listingStatus === "active"
                ? `<button type="button" class="kc-btn kc-btn-secondary" data-status-kind="individual" data-status-val="paused" data-id="${record.id}">${t("farmerPortal.myProduce.pauseButton")}</button>`
                : record.listingStatus === "paused"
                  ? `<button type="button" class="kc-btn kc-btn-secondary" data-status-kind="individual" data-status-val="active" data-id="${record.id}">${t("farmerPortal.myProduce.reactivateButton")}</button>`
                  : ""
            }
            ${
              record.listingStatus !== "closed"
                ? `<button type="button" class="kc-btn kc-btn-secondary" data-status-kind="individual" data-status-val="closed" data-id="${record.id}">${t("farmerPortal.myProduce.closeButton")}</button>`
                : ""
            }
            <button type="button" class="kc-btn kc-btn-danger-outline" data-del-kind="individual" data-del-id="${record.id}">${t("myProduce.deleteButton")}</button>
          </div>
        `;

        card.querySelector(".kc-sp-item-title").textContent = cropLabel;
        card.querySelector(".kc-sp-item-sub").textContent = record.farmSnapshot?.name ?? "";

        const dds = card.querySelectorAll("dd");
        dds[0].textContent = `${formatNumber(record.estimatedTotalQuantity)} ${unitLabel}`;
        dds[1].textContent =
          record.actualHarvestedQuantity > 0
            ? `${formatNumber(record.actualHarvestedQuantity)} ${unitLabel}`
            : t("farmerPortal.harvest.notYetHarvested");
        dds[2].textContent = gradesText || t("review.notProvided");
        dds[3].textContent = record.expectedHarvestDate
          ? formatFarmerDate(record.expectedHarvestDate, lang)
          : t("review.notProvided");
        dds[4].textContent = priceText;

        const thumbSlot = card.querySelector(".kc-produce-thumb-slot");
        if (record.imageId) {
          const imgRes = await createFarmerImageObjectUrl(record.imageId);
          if (imgRes.ok && imgRes.url) {
            trackFarmerObjectUrl(imgRes.url);
            const img = document.createElement("img");
            img.className = "kc-produce-thumb";
            img.src = imgRes.url;
            img.alt = cropLabel;
            thumbSlot.appendChild(img);
          } else {
            thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("package")}</div>`;
          }
        } else {
          thumbSlot.innerHTML = `<div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("package")}</div>`;
        }
      } else {
        const unitLabel = getUnitDisplayName(record.displayUnit || "kg", t);
        const farmNames = (record.contributions ?? []).map((c) => c.farmName).join(", ");
        const gradeText = (record.gradeSummaryKg ?? [])
          .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(convertFromKg(g.quantityKg, record.displayUnit || "kg"))}`)
          .join(", ");

        card.innerHTML = `
          <div class="kc-produce-card-top">
            <div class="kc-produce-thumb-placeholder" aria-hidden="true">${renderIcon("layers")}</div>
            <div style="min-width: 0; flex: 1;">
              <h2 class="kc-sp-item-title"></h2>
              <p class="kc-sp-item-sub"></p>
              <div class="kc-f-badge-row" style="margin-top: 0.4rem;">
                <span class="kc-f-pill kc-f-pill-combined">${t("farmerPortal.myProduce.combinedType")}</span>
                <span class="kc-f-pill ${record.totalActualKg > 0 ? "kc-f-pill-confirmed" : "kc-f-pill-estimate"}">
                  ${t(`farmerPortal.harvestStatuses.${record.harvestStatus}`)}
                </span>
                <span class="kc-f-pill ${record.listingStatus === "active" ? "kc-f-pill-active" : "kc-f-pill-paused"}">
                  ${t(`farmerPortal.listingStatuses.${record.listingStatus}`)}
                </span>
              </div>
            </div>
          </div>

          <dl class="kc-review-dl">
            <div class="kc-review-row"><dt>${t("farmerPortal.combined.combinedTotalLabel")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("farmerPortal.harvest.actualTotalLabel")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("farmerPortal.combined.gradeTotalsLabel")}</dt><dd></dd></div>
            <div class="kc-review-row"><dt>${t("myProduce.priceLabel")}</dt><dd></dd></div>
          </dl>

          <div class="kc-produce-card-actions">
            <button type="button" class="kc-btn kc-btn-secondary" data-view-kind="combined" data-view-id="${record.id}">${t("farmerPortal.farms.viewDetailsButton")}</button>
            <a href="./combined-selling.html" class="kc-btn kc-btn-secondary">${t("farmerPortal.nav.combinedSelling")}</a>
            ${
              record.listingStatus === "active"
                ? `<button type="button" class="kc-btn kc-btn-secondary" data-status-kind="combined" data-status-val="paused" data-id="${record.id}">${t("farmerPortal.myProduce.pauseButton")}</button>`
                : record.listingStatus === "paused"
                  ? `<button type="button" class="kc-btn kc-btn-secondary" data-status-kind="combined" data-status-val="active" data-id="${record.id}">${t("farmerPortal.myProduce.reactivateButton")}</button>`
                  : ""
            }
            <button type="button" class="kc-btn kc-btn-danger-outline" data-del-kind="combined" data-del-id="${record.id}">${t("myProduce.deleteButton")}</button>
          </div>
        `;

        card.querySelector(".kc-sp-item-title").textContent = cropLabel;
        card.querySelector(".kc-sp-item-sub").textContent = farmNames;

        const dds = card.querySelectorAll("dd");
        dds[0].textContent = `${formatNumber(record.totalEstimatedQuantity)} ${unitLabel}`;
        dds[1].textContent =
          record.totalActualKg > 0
            ? `${formatNumber(record.totalActualQuantity)} ${unitLabel}`
            : t("farmerPortal.harvest.notYetHarvested");
        dds[2].textContent = gradeText || t("review.notProvided");
        dds[3].textContent =
          record.expectedPricePerKg !== null && record.expectedPricePerKg !== undefined
            ? `₹${record.expectedPricePerKg} / ${t("produce.units.kg")}`
            : t("review.notProvided");
      }

      if (pendingDelete && pendingDelete.kind === kind && pendingDelete.id === record.id) {
        const confirmBox = document.createElement("div");
        confirmBox.className = "kc-inline-confirm";
        confirmBox.innerHTML = `
          <p>${t("myProduce.confirmDeletePrompt")}</p>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <button type="button" class="kc-btn kc-btn-danger-outline" data-confirm-del="true">${t("myProduce.confirmDeleteYes")}</button>
            <button type="button" class="kc-btn kc-btn-secondary" data-cancel-del="true">${t("myProduce.confirmDeleteCancel")}</button>
          </div>
        `;
        card.appendChild(confirmBox);
      }

      grid.appendChild(card);
    }

    listEl.innerHTML = "";
    listEl.appendChild(grid);
  }

  await populateFilterSelects();
  await renderListings();

  [fltType, fltFarm, fltCrop, fltGrade, fltHarvest, fltVis, fltStatus].forEach((sel) => {
    sel?.addEventListener("change", async () => {
      await renderListings();
    });
  });

  document.getElementById("flt-reset")?.addEventListener("click", async () => {
    [fltType, fltFarm, fltCrop, fltGrade, fltHarvest, fltVis, fltStatus].forEach((sel) => {
      if (sel) sel.value = "all";
    });
    await renderListings();
  });

  document.getElementById("kc-fmp-modal-close")?.addEventListener("click", () => {
    modalWrap.hidden = true;
  });
  modalWrap?.addEventListener("click", (e) => {
    if (e.target === modalWrap) modalWrap.hidden = true;
  });

  listEl?.addEventListener("click", async (event) => {
    const viewBtn = event.target.closest("[data-view-id]");
    if (viewBtn) {
      await openHistoryModal(
        viewBtn.getAttribute("data-view-kind"),
        viewBtn.getAttribute("data-view-id"),
      );
      return;
    }

    const statusBtn = event.target.closest("[data-status-val]");
    if (statusBtn) {
      showBanner(feedbackEl, "error", "");
      const kind = statusBtn.getAttribute("data-status-kind");
      const id = statusBtn.getAttribute("data-id");
      const val = statusBtn.getAttribute("data-status-val");
      const res =
        kind === "individual"
          ? await updateEstimateListingStatus(account.id, id, val)
          : await updateCombinedListingStatus(account.id, id, val);
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else showBanner(feedbackEl, "success", t("farmerPortal.myProduce.statusUpdated"));
      await renderListings();
      return;
    }

    const delBtn = event.target.closest("[data-del-id]");
    if (delBtn) {
      pendingDelete = {
        kind: delBtn.getAttribute("data-del-kind"),
        id: delBtn.getAttribute("data-del-id"),
      };
      showBanner(feedbackEl, "error", "");
      await renderListings();
      return;
    }

    if (event.target.closest("[data-cancel-del]")) {
      pendingDelete = null;
      await renderListings();
      return;
    }

    if (event.target.closest("[data-confirm-del]") && pendingDelete) {
      const { kind, id } = pendingDelete;
      pendingDelete = null;
      const res =
        kind === "individual"
          ? await deleteFarmerEstimateSafely(account.id, id)
          : await deleteCombinedListing(account.id, id);
      if (!res.ok) showBanner(feedbackEl, "error", t(res.errorKey));
      else showBanner(feedbackEl, "success", t("myProduce.deleteSuccess"));
      await populateFilterSelects();
      await renderListings();
    }
  });
}

runFarmerMyProduce();
