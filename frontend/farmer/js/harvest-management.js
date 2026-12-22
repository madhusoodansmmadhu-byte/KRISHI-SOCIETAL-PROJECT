import { showBanner } from "../../shared/js/components/language-switcher.js";
import { getCurrentLanguage } from "../../shared/js/onboarding/language.js";
import {
  HARVEST_STATUSES,
  convertFromKg,
  formatNumber,
  getCropDisplayName,
  getGradeDisplayName,
  getGradesForCategory,
  getUnitDisplayName,
} from "./farmer-catalogue.js";
import { getFarmsForAccount } from "./farm-storage.js";
import {
  computeEstimateMetrics,
  getEstimateById,
  getEstimatesForAccount,
  getHarvestLogsForAccount,
  recordHarvestUpdate,
} from "./farmer-produce-storage.js";
import { formatFarmerDate, initFarmerPage, t } from "./farmer-shared.js";

async function runHarvestManagement() {
  const params = new URLSearchParams(window.location.search);
  const initialEstimateId = params.get("id");

  let selectedFarmId = "";
  let selectedEstimateId = initialEstimateId || "";

  const active = await initFarmerPage({
    activeNav: "harvest",
    onLanguageUpdated: () => {
      renderSelectors();
      renderComparisonAndGrades();
      renderLogs();
    },
  });
  if (!active) return;

  const { account } = active;
  const errorBanner = document.getElementById("kc-hm-error");
  const successBanner = document.getElementById("kc-hm-success");
  const emptyWrap = document.getElementById("kc-hm-empty");
  const formEl = document.getElementById("kc-hm-form");
  const farmSel = document.getElementById("hm-farm");
  const estSel = document.getElementById("hm-estimate");
  const statusSel = document.getElementById("hm-status");
  const compWrap = document.getElementById("kc-hm-comparison");
  const gradesGrid = document.getElementById("hm-grades-grid");
  const gradeMeter = document.getElementById("hm-grade-meter");
  const actualTotalInput = document.getElementById("hm-actual-total");
  const dateInput = document.getElementById("hm-date");
  const logsWrap = document.getElementById("kc-hm-logs");

  async function renderSelectors() {
    const estimates = (await getEstimatesForAccount(account.id)).estimates;
    if (estimates.length === 0) {
      if (emptyWrap) emptyWrap.hidden = false;
      if (formEl) formEl.hidden = true;
      return;
    }

    if (emptyWrap) emptyWrap.hidden = true;
    if (formEl) formEl.hidden = false;

    const farms = (await getFarmsForAccount(account.id)).farms;
    const farmIdsWithEst = new Set(estimates.map((e) => e.farmId));
    const eligibleFarms = farms.filter((f) => farmIdsWithEst.has(f.id));

    if (selectedEstimateId) {
      const target = estimates.find((e) => e.id === selectedEstimateId);
      if (target) selectedFarmId = target.farmId;
    }
    if (!selectedFarmId || !farmIdsWithEst.has(selectedFarmId)) {
      selectedFarmId = eligibleFarms[0]?.id ?? estimates[0].farmId;
    }

    farmSel.innerHTML = eligibleFarms
      .map((f) => `<option value="${f.id}" ${f.id === selectedFarmId ? "selected" : ""}>${f.name}</option>`)
      .join("");

    const farmEstimates = estimates.filter((e) => e.farmId === selectedFarmId);
    if (!selectedEstimateId || !farmEstimates.some((e) => e.id === selectedEstimateId)) {
      selectedEstimateId = farmEstimates[0]?.id ?? "";
    }

    estSel.innerHTML = farmEstimates
      .map((e) => {
        const label = `${getCropDisplayName({ crop_id: e.cropId, produce_name: e.cropName }, t)} — ${formatNumber(e.estimatedTotalQuantity)} ${getUnitDisplayName(e.unit, t)}`;
        return `<option value="${e.id}" ${e.id === selectedEstimateId ? "selected" : ""}>${label}</option>`;
      })
      .join("");

    const est = await getEstimateById(account.id, selectedEstimateId);
    const curStatus = est?.harvestStatus || "harvested";
    statusSel.innerHTML = HARVEST_STATUSES.map(
      (s) => `<option value="${s}" ${s === curStatus ? "selected" : ""}>${t(`farmerPortal.harvestStatuses.${s}`)}</option>`,
    ).join("");
  }

  async function updateMeter() {
    const est = await getEstimateById(account.id, selectedEstimateId);
    if (!est || !gradeMeter) return;
    const total = Number(actualTotalInput.value || 0);
    let sum = 0;
    gradesGrid.querySelectorAll("[data-hm-grade]").forEach((inp) => {
      sum += Number(inp.value || 0);
    });
    const rounded = Math.round(sum * 1000) / 1000;
    const isMatch = Math.abs(rounded - total) <= 0.01;
    const unitLabel = getUnitDisplayName(est.unit, t);
    gradeMeter.className = `kc-f-grade-summary ${isMatch ? "is-match" : "is-mismatch"}`;
    gradeMeter.textContent = `${t("farmerPortal.estimation.gradeSumLabel")}: ${formatNumber(rounded)} / ${formatNumber(total)} ${unitLabel}`;
  }

  async function renderComparisonAndGrades() {
    const est = await getEstimateById(account.id, selectedEstimateId);
    if (!est) return;

    const unitLabel = getUnitDisplayName(est.unit, t);
    const metrics = await computeEstimateMetrics(est, account.id);
    const estGradesText = (est.estimatedGrades ?? [])
      .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)} ${unitLabel}`)
      .join(" | ");
    const actGradesText = (est.actualGrades ?? [])
      .map((g) => `${getGradeDisplayName(g.gradeId, t)}: ${formatNumber(g.quantity)} ${unitLabel}`)
      .join(" | ");
    const variance = Number(est.actualHarvestedQuantity || 0) - Number(est.estimatedTotalQuantity || 0);

    compWrap.innerHTML = `
      <div class="kc-review-header">
        <h2 class="kc-review-heading">${getCropDisplayName({ crop_id: est.cropId, produce_name: est.cropName }, t)} — ${t("farmerPortal.harvest.comparisonHeading")}</h2>
      </div>
      <dl class="kc-review-dl">
        <div class="kc-review-row"><dt>${t("farmerPortal.estimation.estimatedTotalLabel")}</dt><dd>${formatNumber(est.estimatedTotalQuantity)} ${unitLabel}</dd></div>
        <div class="kc-review-row"><dt>${t("farmerPortal.harvest.actualTotalLabel")}</dt><dd>${formatNumber(est.actualHarvestedQuantity || 0)} ${unitLabel}</dd></div>
        <div class="kc-review-row"><dt>${t("farmerPortal.harvest.varianceLabel")}</dt><dd>${est.actualHarvestedQuantity > 0 ? `${variance >= 0 ? "+" : ""}${formatNumber(variance)} ${unitLabel}` : t("farmerPortal.harvest.notYetHarvested")}</dd></div>
        <div class="kc-review-row"><dt>${t("farmerPortal.harvest.confirmedAvailableLabel")}</dt><dd>${formatNumber(convertFromKg(metrics.confirmedAvailableKg, est.unit))} ${unitLabel}</dd></div>
        <div class="kc-review-row" style="grid-column: 1 / -1;"><dt>${t("farmerPortal.estimation.gradesHeading")}</dt><dd>${estGradesText}</dd></div>
        <div class="kc-review-row" style="grid-column: 1 / -1;"><dt>${t("farmerPortal.harvest.actualGradesLabel")}</dt><dd>${actGradesText}</dd></div>
      </dl>
    `;

    const gradeIds = getGradesForCategory(est.categoryId);
    const mode = document.querySelector('input[name="hm-mode"]:checked')?.value || "set";
    actualTotalInput.value = mode === "set" ? String(est.actualHarvestedQuantity || 0) : "";

    const todayStr = new Date().toISOString().slice(0, 10);
    dateInput.max = todayStr;
    dateInput.value = est.actualHarvestDate || todayStr;

    gradesGrid.innerHTML = gradeIds
      .map((gId) => {
        const curVal =
          mode === "set"
            ? (est.actualGrades ?? []).find((x) => x.gradeId === gId)?.quantity ?? 0
            : "";
        return `
          <div class="kc-field">
            <label class="kc-label" for="hm-g-${gId}">${getGradeDisplayName(gId, t)} (${unitLabel})</label>
            <input id="hm-g-${gId}" type="number" step="0.01" min="0" class="kc-input" data-hm-grade="${gId}" value="${curVal}" placeholder="0" />
          </div>
        `;
      })
      .join("");

    await updateMeter();
  }

  async function renderLogs() {
    if (!logsWrap) return;
    const lang = getCurrentLanguage();
    const logs = await getHarvestLogsForAccount(account.id);
    if (logs.length === 0) {
      logsWrap.innerHTML = `<p class="kc-page-subtitle">${t("farmerPortal.harvest.noLogs")}</p>`;
      return;
    }

    logsWrap.innerHTML = `
      <div class="kc-f-table-wrap">
        <table class="kc-f-table">
          <thead>
            <tr>
              <th>${t("farmerPortal.farms.farmLabel")}</th>
              <th>${t("produceDetails.cropLabel")}</th>
              <th>${t("farmerPortal.estimation.estimatedTotalLabel")}</th>
              <th>${t("farmerPortal.harvest.actualTotalLabel")}</th>
              <th>${t("farmerPortal.harvest.statusLabel")}</th>
              <th>${t("produceDetails.harvestDateLabel")}</th>
            </tr>
          </thead>
          <tbody>
            ${logs
              .map((l) => {
                const unitLabel = getUnitDisplayName(l.unit, t);
                return `
                  <tr>
                    <td>${l.farmName}</td>
                    <td>${getCropDisplayName({ crop_id: l.cropId, produce_name: l.cropName }, t)}</td>
                    <td>${formatNumber(l.estimatedQuantity)} ${unitLabel}</td>
                    <td>${formatNumber(l.actualHarvestedQuantity)} ${unitLabel}</td>
                    <td>${t(`farmerPortal.harvestStatuses.${l.harvestStatus}`)}</td>
                    <td>${formatFarmerDate(l.actualHarvestDate, lang)}</td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  await renderSelectors();
  await renderComparisonAndGrades();
  await renderLogs();

  farmSel?.addEventListener("change", async () => {
    selectedFarmId = farmSel.value;
    selectedEstimateId = "";
    await renderSelectors();
    await renderComparisonAndGrades();
  });

  estSel?.addEventListener("change", async () => {
    selectedEstimateId = estSel.value;
    await renderSelectors();
    await renderComparisonAndGrades();
  });

  document.querySelectorAll('input[name="hm-mode"]').forEach((r) => {
    r.addEventListener("change", async () => {
      await renderComparisonAndGrades();
    });
  });

  actualTotalInput?.addEventListener("input", async () => {
    await updateMeter();
  });
  gradesGrid?.addEventListener("input", async () => {
    await updateMeter();
  });

  formEl?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showBanner(errorBanner, "error", "");
    showBanner(successBanner, "success", "");

    const actualGrades = [];
    gradesGrid.querySelectorAll("[data-hm-grade]").forEach((inp) => {
      actualGrades.push({
        gradeId: inp.getAttribute("data-hm-grade"),
        quantity: inp.value === "" ? 0 : Number(inp.value),
      });
    });

    const updateMode = document.querySelector('input[name="hm-mode"]:checked')?.value || "set";
    const res = await recordHarvestUpdate(account.id, selectedEstimateId, {
      updateMode,
      actualHarvestedQuantity: actualTotalInput.value,
      actualGrades,
      actualHarvestDate: dateInput.value,
      harvestStatus: statusSel.value,
      notes: document.getElementById("hm-notes").value,
    });

    if (!res.ok) {
      showBanner(errorBanner, "error", t(res.errorKey || "validation.fixErrors"));
      return;
    }

    document.getElementById("hm-notes").value = "";
    showBanner(successBanner, "success", t("farmerPortal.harvest.saveSuccess"));
    await renderSelectors();
    await renderComparisonAndGrades();
    await renderLogs();
  });
}

runHarvestManagement();
