/**
 * Farmer-only Price, Route & Profit Analyzer UI mounted on Farmer Buyer Offers & My Orders pages.
 * Uses the deterministic `price-profit-engine.mjs` and backend `/api/route/*` OSRM service.
 */

import { apiRequest } from "../../shared/js/services/api-client.js";
import { getCurrentLanguage, t } from "../../shared/js/onboarding/language.js";
import { getCropDisplayName } from "../../small-farmer/js/produce-catalogue.js";
import { getRequestsForSeller } from "../../buyer/js/buyer-storage.js";
import { getFarmsForAccount } from "./farm-storage.js";
import {
  getCombinedListingsForAccount,
  getEstimatesForAccount,
} from "./farmer-produce-storage.js";
import {
  buildEngineInputFromRequest,
  calculatePriceAndProfit,
  compareEligibleOffers,
  hasValidGpsCoords,
} from "./price-profit-engine.mjs";

function fmtInr(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) {
    return "—";
  }
  return `₹${Number(val).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtNum(val, decimals = 2) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  return Number(Number(val).toFixed(decimals)).toLocaleString("en-IN");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function resolveGradeLabel(gradeId, gradeNamespace = "farmer") {
  if (!gradeId) return t("review.notProvided");
  if (gradeNamespace === "farmer") return t(`farmerPortal.grades.${gradeId}`);
  return t(`produce.grades.${gradeId}`);
}

export async function createFarmerOfferAnalyzer(containerId, farmerAccount) {
  const container = document.getElementById(containerId);
  if (!container || !farmerAccount) {
    return { openForRequest: () => {}, refreshComparison: () => {} };
  }

  let selectedRequestId = null;
  let routeErrorText = "";
  let routeLoading = false;
  // Per-request preserved form overrides & OSRM leg cache
  const stateByRequest = new Map();

  async function getContextData() {
    const [farmsResult, estimatesResult, combinedResult] = await Promise.all([
      getFarmsForAccount(farmerAccount.id),
      getEstimatesForAccount(farmerAccount.id),
      getCombinedListingsForAccount(farmerAccount.id),
    ]);
    const farms = farmsResult.farms ?? [];
    const estimates = estimatesResult.estimates ?? [];
    const combinedListings = combinedResult.listings ?? [];
    const requests = getRequestsForSeller(farmerAccount.id).requests ?? [];
    return { farms, estimates, combinedListings, requests };
  }

  function getOverrides(reqId) {
    if (!stateByRequest.has(reqId)) {
      stateByRequest.set(reqId, {});
    }
    return stateByRequest.get(reqId);
  }

  async function fetchOsrmForSelected() {
    if (!selectedRequestId) return;
    const { farms, estimates, combinedListings, requests } = await getContextData();
    const req = requests.find((r) => r.id === selectedRequestId);
    if (!req) return;

    const overrides = getOverrides(req.id);
    const engineInput = buildEngineInputFromRequest(req, {
      farms,
      estimates,
      combinedListings,
      overrides,
    });

    const buyerLoc = engineInput.buyerLocation;
    if (!hasValidGpsCoords(buyerLoc)) {
      routeErrorText = t("priceEngine.errors.missingBuyerCoords");
      await render();
      return;
    }

    const validLegs = (engineInput.origins ?? []).filter((o) => hasValidGpsCoords(o.location));
    if (validLegs.length === 0) {
      routeErrorText = t("priceEngine.errors.missingFarmCoords");
      await render();
      return;
    }

    routeLoading = true;
    routeErrorText = "";
    await render();

    try {
      const nextRoutes = { ...(overrides.osrmRoutesByFarmId ?? {}) };

      if (validLegs.length === 1 && engineInput.origins.length === 1) {
        const leg = validLegs[0];
        const query = new URLSearchParams({
          originLat: String(leg.location.lat),
          originLng: String(leg.location.lng),
          destLat: String(buyerLoc.lat),
          destLng: String(buyerLoc.lng),
        });
        const res = await apiRequest(`/route/driving?${query.toString()}`);
        nextRoutes[leg.farmId] = res.data;
      } else {
        const res = await apiRequest("/route/legs", {
          method: "POST",
          body: JSON.stringify({
            legs: validLegs.map((leg) => ({
              id: leg.farmId,
              originLat: leg.location.lat,
              originLng: leg.location.lng,
              destLat: buyerLoc.lat,
              destLng: buyerLoc.lng,
            })),
          }),
        });
        for (const legRes of res.data?.legs ?? []) {
          nextRoutes[legRes.id] = legRes.available
            ? legRes
            : { available: false, errorCode: legRes.error?.code || "OSRM_UNAVAILABLE" };
        }
      }

      overrides.osrmRoutesByFarmId = nextRoutes;
    } catch (err) {
      routeErrorText = err?.message || t("priceEngine.errors.osrmUnavailable");
    } finally {
      routeLoading = false;
      await render();
    }
  }

  function renderComparisonSection(ctx) {
    const eligible = ctx.requests.filter((r) =>
      ["submitted", "counteroffer", "accepted", "confirmed"].includes(r.status),
    );
    if (eligible.length < 2) {
      return `
        <div class="kc-conditional-box" style="margin-top: 1rem;">
          <h3 class="kc-panel-title" style="font-size: 1rem;">${escapeHtml(t("priceEngine.comparisonHeading"))}</h3>
          <p class="kc-page-subtitle" style="margin: 0;">${escapeHtml(t("priceEngine.comparisonNeedTwo"))}</p>
        </div>
      `;
    }

    const entries = eligible.map((req) => {
      const overrides = getOverrides(req.id);
      const input = buildEngineInputFromRequest(req, { ...ctx, overrides });
      const analysis = calculatePriceAndProfit(input);
      return { request: req, analysis };
    });

    const comparison = compareEligibleOffers(entries);

    return `
      <div class="kc-conditional-box" style="margin-top: 1rem;">
        <h3 class="kc-panel-title" style="font-size: 1rem;">${escapeHtml(t("priceEngine.comparisonHeading"))}</h3>
        <p class="kc-page-subtitle" style="margin-bottom: 0.75rem;">${escapeHtml(t("priceEngine.comparisonNote"))}</p>
        ${comparison.groups
          .map((group) => {
            const cropLabel = getCropDisplayName({ crop_id: group.cropId, produce_name: group.cropName }, t);
            const gradeLabel = resolveGradeLabel(group.gradeId, group.gradeNamespace);
            return `
              <div style="margin-bottom: 0.9rem;">
                <strong>${escapeHtml(cropLabel)} • ${escapeHtml(gradeLabel)}</strong>
                ${
                  group.offers.length < 2
                    ? `<p class="kc-f-stat-sub">${escapeHtml(t("priceEngine.comparisonSingleInGroup"))}</p>`
                    : `
                  <div class="kc-f-table-wrap" style="margin-top: 0.45rem;">
                    <table class="kc-f-table">
                      <thead>
                        <tr>
                          <th>${escapeHtml(t("sellerOffers.buyerLabel"))}</th>
                          <th>${escapeHtml(t("myProduce.quantityLabel"))}</th>
                          <th>${escapeHtml(t("priceEngine.grossRevenueLabel"))}</th>
                          <th>${escapeHtml(t("priceEngine.netProceedsLabel"))}</th>
                          <th>${escapeHtml(t("priceEngine.statusLabel"))}</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        ${group.offers
                          .map(
                            (o) => `
                          <tr>
                            <td>${escapeHtml(o.request.buyerName)}</td>
                            <td>${fmtNum(o.analysis.quantity)} ${escapeHtml(t(`farmerPortal.units.${o.analysis.quantityUnit || "kg"}`))}</td>
                            <td>${fmtInr(o.analysis.grossRevenue)}</td>
                            <td><strong>${fmtInr(o.analysis.netSaleProceeds)}</strong></td>
                            <td>${escapeHtml(t(`priceEngine.inputStatuses.${o.analysis.inputStatus}`))}</td>
                            <td>
                              <button type="button" class="kc-btn kc-btn-secondary" style="min-height: 34px; padding: 0.25rem 0.65rem; font-size: 0.82rem;" data-pa-select="${escapeHtml(o.request.id)}">
                                ${escapeHtml(t("priceEngine.analyzeButton"))}
                              </button>
                            </td>
                          </tr>`,
                          )
                          .join("")}
                      </tbody>
                    </table>
                  </div>
                `
                }
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  async function render() {
    const ctx = await getContextData();
    const lang = getCurrentLanguage();
    const selectedReq = selectedRequestId
      ? ctx.requests.find((r) => r.id === selectedRequestId)
      : null;

    if (!selectedReq) {
      container.innerHTML = `
        <section class="kc-card" style="margin-top: 1.25rem;" aria-label="${escapeHtml(t("priceEngine.heading"))}">
          <div class="kc-page-header">
            <h2 class="kc-page-title" style="font-size: 1.25rem;">${escapeHtml(t("priceEngine.heading"))}</h2>
            <p class="kc-page-subtitle">${escapeHtml(t("priceEngine.emptySelectHint"))}</p>
          </div>
          ${renderComparisonSection(ctx)}
        </section>
      `;
      return;
    }

    const overrides = getOverrides(selectedReq.id);
    const engineInput = buildEngineInputFromRequest(selectedReq, { ...ctx, overrides });
    const result = calculatePriceAndProfit(engineInput);

    const cropLabel = getCropDisplayName(
      { crop_id: result.cropId, produce_name: result.cropName },
      t,
    );
    const gradeLabel = resolveGradeLabel(result.gradeId, result.gradeNamespace);

    const originSummaries = (engineInput.origins ?? []).map((o) => {
      const locText = [o.location?.village, o.location?.taluk, o.location?.district]
        .filter(Boolean)
        .join(", ");
      const gpsBadge = hasValidGpsCoords(o.location)
        ? `GPS: ${Number(o.location.lat).toFixed(4)}, ${Number(o.location.lng).toFixed(4)}`
        : t("priceEngine.noGpsBadge");
      return `${o.farmName || t("farmerPortal.farms.farmNameLabel")} (${locText || t("review.notProvided")}) • ${gpsBadge}`;
    });

    const buyerLoc = engineInput.buyerLocation;
    const buyerLocText = buyerLoc
      ? [buyerLoc.village, buyerLoc.taluk, buyerLoc.district, buyerLoc.state]
          .filter(Boolean)
          .join(", ")
      : selectedReq.buyerLocation || t("review.notProvided");
    const buyerGpsText = hasValidGpsCoords(buyerLoc)
      ? `GPS: ${Number(buyerLoc.lat).toFixed(4)}, ${Number(buyerLoc.lng).toFixed(4)}`
      : t("priceEngine.noGpsBadge");

    const statusClass =
      result.inputStatus === "complete_actual"
        ? "kc-f-pill-confirmed"
        : result.inputStatus === "partial_or_estimated"
          ? "kc-f-pill-estimate"
          : "kc-f-pill-danger";

    const missingListHtml =
      result.missingInputs.length > 0
        ? `<div class="kc-alert kc-alert-warning" style="margin-top: 0.75rem;">
            <div>
              <strong>${escapeHtml(t("priceEngine.missingInputsHeading"))}:</strong>
              <ul style="margin: 0.35rem 0 0 1.2rem; padding: 0;">
                ${result.missingInputs.map((m) => `<li>${escapeHtml(t(`priceEngine.missing.${m}`))}</li>`).join("")}
              </ul>
            </div>
          </div>`
        : "";

    const routeLegsHtml = (result.routeEvaluation?.legs ?? [])
      .map((leg) => {
        const legText = leg.available
          ? `${fmtNum(leg.oneWayDistanceKm)} km (${t("priceEngine.effectiveDistance")}: ${fmtNum(leg.effectiveDistanceKm)} km)`
          : t(`priceEngine.routeStatuses.${leg.status}`);
        return `<li><strong>${escapeHtml(leg.farmName || leg.farmId)}:</strong> ${escapeHtml(legText)}</li>`;
      })
      .join("");

    container.innerHTML = `
      <section id="kc-f-price-engine-card" class="kc-card" style="margin-top: 1.25rem;" aria-label="${escapeHtml(t("priceEngine.heading"))}">
        <div class="kc-my-produce-header">
          <div>
            <h2 class="kc-page-title" style="font-size: 1.25rem;">${escapeHtml(t("priceEngine.heading"))}</h2>
            <p class="kc-page-subtitle">${escapeHtml(t("priceEngine.subtitle"))}</p>
          </div>
          <span class="kc-f-pill ${statusClass}">${escapeHtml(t(`priceEngine.inputStatuses.${result.inputStatus}`))}</span>
        </div>

        <dl class="kc-review-dl" style="margin-bottom: 1rem;">
          <div class="kc-review-row"><dt>${escapeHtml(t("sellerOffers.buyerLabel"))}</dt><dd>${escapeHtml(selectedReq.buyerName)}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("produceDetails.cropLabel"))}</dt><dd>${escapeHtml(cropLabel)} (${escapeHtml(gradeLabel)})</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.originLabel"))}</dt><dd>${escapeHtml(originSummaries.join(" | "))}</dd></div>
          <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.destinationLabel"))}</dt><dd>${escapeHtml(buyerLocText)} • ${escapeHtml(buyerGpsText)}</dd></div>
        </dl>

        <div class="kc-form-grid kc-form-grid-2">
          <div class="kc-field">
            <label class="kc-label" for="pa-qty">${escapeHtml(t("myProduce.quantityLabel"))}</label>
            <input id="pa-qty" type="number" step="0.01" min="0.01" class="kc-input" data-pa-field="quantity" value="${escapeHtml(engineInput.quantity ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-qtyUnit">${escapeHtml(t("produceDetails.unitLabel"))}</label>
            <select id="pa-qtyUnit" class="kc-select" data-pa-field="quantityUnit">
              <option value="kg" ${engineInput.quantityUnit === "kg" ? "selected" : ""}>${escapeHtml(t("farmerPortal.units.kg"))}</option>
              <option value="quintal" ${engineInput.quantityUnit === "quintal" ? "selected" : ""}>${escapeHtml(t("farmerPortal.units.quintal"))}</option>
              <option value="tonne" ${engineInput.quantityUnit === "tonne" ? "selected" : ""}>${escapeHtml(t("farmerPortal.units.tonne"))}</option>
            </select>
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-price">${escapeHtml(t("priceEngine.offerPriceLabel"))}</label>
            <input id="pa-price" type="number" step="0.5" min="0" class="kc-input" data-pa-field="offerPrice" value="${escapeHtml(engineInput.offerPrice ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-priceUnit">${escapeHtml(t("priceEngine.priceUnitLabel"))}</label>
            <select id="pa-priceUnit" class="kc-select" data-pa-field="priceUnit">
              <option value="" ${!engineInput.priceUnit ? "selected" : ""}>${escapeHtml(t("priceEngine.selectPriceUnit"))}</option>
              <option value="kg" ${engineInput.priceUnit === "kg" ? "selected" : ""}>${escapeHtml(t("farmerPortal.units.kg"))}</option>
              <option value="quintal" ${engineInput.priceUnit === "quintal" ? "selected" : ""}>${escapeHtml(t("farmerPortal.units.quintal"))}</option>
              <option value="tonne" ${engineInput.priceUnit === "tonne" ? "selected" : ""}>${escapeHtml(t("farmerPortal.units.tonne"))}</option>
            </select>
          </div>

          <div class="kc-field">
            <label class="kc-label" for="pa-delivery">${escapeHtml(t("priceEngine.deliveryResponsibilityLabel"))}</label>
            <select id="pa-delivery" class="kc-select" data-pa-field="deliveryResponsibility">
              <option value="buyer_collects" ${engineInput.deliveryResponsibility === "buyer_collects" ? "selected" : ""}>${escapeHtml(t("priceEngine.buyerCollectsOption"))}</option>
              <option value="farmer_delivers" ${engineInput.deliveryResponsibility === "farmer_delivers" ? "selected" : ""}>${escapeHtml(t("priceEngine.farmerDeliversOption"))}</option>
            </select>
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-journey">${escapeHtml(t("priceEngine.journeyTypeLabel"))}</label>
            <select id="pa-journey" class="kc-select" data-pa-field="journeyType" ${engineInput.deliveryResponsibility !== "farmer_delivers" ? "disabled" : ""}>
              <option value="one_way" ${engineInput.journeyType === "one_way" ? "selected" : ""}>${escapeHtml(t("priceEngine.oneWayOption"))}</option>
              <option value="return_trip" ${engineInput.journeyType === "return_trip" ? "selected" : ""}>${escapeHtml(t("priceEngine.returnTripOption"))}</option>
            </select>
          </div>
        </div>

        ${
          engineInput.deliveryResponsibility === "farmer_delivers"
            ? `
          <div class="kc-conditional-box" style="margin-top: 0.9rem;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;">
              <div>
                <strong>${escapeHtml(t("priceEngine.osrmHeading"))}</strong>
                <p class="kc-field-hint" style="margin: 0.2rem 0 0;">${escapeHtml(t("priceEngine.osrmDisclaimer"))}</p>
              </div>
              <button type="button" id="kc-pa-fetch-route" class="kc-btn kc-btn-secondary" ${routeLoading ? "disabled" : ""}>
                <span>${escapeHtml(routeLoading ? t("common.loading") : t("priceEngine.fetchRouteButton"))}</span>
              </button>
            </div>
            ${routeErrorText ? `<div class="kc-alert kc-alert-warning" style="margin-top: 0.65rem;"><span>${escapeHtml(routeErrorText)}</span></div>` : ""}
            <ul style="margin: 0.55rem 0 0 1.2rem; padding: 0;">${routeLegsHtml}</ul>
            ${
              result.isCombinedMultiFarm
                ? `<p class="kc-field-hint" style="margin-top: 0.45rem;"><strong>${escapeHtml(t("priceEngine.multiFarmRouteNotice"))}</strong></p>`
                : ""
            }
          </div>
        `
            : ""
        }

        <div class="kc-form-grid kc-form-grid-2" style="margin-top: 0.9rem;">
          ${
            engineInput.deliveryResponsibility === "farmer_delivers"
              ? `
            <div class="kc-field">
              <label class="kc-label" for="pa-transportCost">${escapeHtml(t("priceEngine.transportCostLabel"))}</label>
              <input id="pa-transportCost" type="number" step="1" min="0" class="kc-input" data-pa-field="transportCost" value="${escapeHtml(engineInput.transportCost ?? "")}" />
            </div>
            <div class="kc-field">
              <label class="kc-label" for="pa-transportMode">${escapeHtml(t("priceEngine.transportCostTypeLabel"))}</label>
              <select id="pa-transportMode" class="kc-select" data-pa-field="transportCostMode">
                <option value="actual" ${engineInput.transportCostMode !== "estimate" ? "selected" : ""}>${escapeHtml(t("priceEngine.actualQuotationOption"))}</option>
                <option value="estimate" ${engineInput.transportCostMode === "estimate" ? "selected" : ""}>${escapeHtml(t("priceEngine.estimateOption"))}</option>
              </select>
            </div>
            ${
              !result.isCombinedMultiFarm
                ? `
              <div class="kc-field">
                <label class="kc-label" for="pa-perKm">${escapeHtml(t("priceEngine.ratePerKmLabel"))}</label>
                <input id="pa-perKm" type="number" step="1" min="0" class="kc-input" data-pa-field="estimatedRatePerKm" value="${escapeHtml(engineInput.estimatedRatePerKm ?? "")}" />
              </div>`
                : ""
            }
            <div class="kc-field">
              <label class="kc-label" for="pa-tolls">${escapeHtml(t("priceEngine.tollsCostLabel"))}</label>
              <input id="pa-tolls" type="number" step="1" min="0" class="kc-input" data-pa-field="tollsCost" value="${escapeHtml(engineInput.tollsCost ?? "")}" />
            </div>
          `
              : ""
          }

          <div class="kc-field">
            <label class="kc-label" for="pa-packaging">${escapeHtml(t("priceEngine.packagingCostLabel"))}</label>
            <input id="pa-packaging" type="number" step="1" min="0" class="kc-input" data-pa-field="packagingCost" value="${escapeHtml(engineInput.packagingCost ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-loading">${escapeHtml(t("priceEngine.loadingCostLabel"))}</label>
            <input id="pa-loading" type="number" step="1" min="0" class="kc-input" data-pa-field="loadingUnloadingCost" value="${escapeHtml(engineInput.loadingUnloadingCost ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-handling">${escapeHtml(t("priceEngine.handlingCostLabel"))}</label>
            <input id="pa-handling" type="number" step="1" min="0" class="kc-input" data-pa-field="handlingCost" value="${escapeHtml(engineInput.handlingCost ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-otherCosts">${escapeHtml(t("priceEngine.otherCostsLabel"))}</label>
            <input id="pa-otherCosts" type="number" step="1" min="0" class="kc-input" data-pa-field="otherFarmerCosts" value="${escapeHtml(engineInput.otherFarmerCosts ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-reimburse">${escapeHtml(t("priceEngine.reimbursementLabel"))}</label>
            <input id="pa-reimburse" type="number" step="1" min="0" class="kc-input" data-pa-field="transportReimbursement" value="${escapeHtml(engineInput.transportReimbursement ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-buyerDeductTransport">${escapeHtml(t("priceEngine.buyerTransportDeductLabel"))}</label>
            <input id="pa-buyerDeductTransport" type="number" step="1" min="0" class="kc-input" data-pa-field="buyerTransportDeduction" value="${escapeHtml(engineInput.buyerTransportDeduction ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-fees">${escapeHtml(t("priceEngine.paymentFeesLabel"))}</label>
            <input id="pa-fees" type="number" step="1" min="0" class="kc-input" data-pa-field="paymentFees" value="${escapeHtml(engineInput.paymentFees ?? "")}" />
          </div>
          <div class="kc-field">
            <label class="kc-label" for="pa-prodCost">${escapeHtml(t("priceEngine.productionCostLabel"))}</label>
            <input id="pa-prodCost" type="number" step="1" min="0" class="kc-input" data-pa-field="allocatedProductionCost" value="${escapeHtml(engineInput.allocatedProductionCost ?? "")}" />
          </div>
        </div>

        <!-- Calculated Summary -->
        <div class="kc-conditional-box" style="margin-top: 1rem; background: var(--kc-green-50);">
          <h3 class="kc-panel-title" style="font-size: 1.05rem;">${escapeHtml(t("priceEngine.resultsHeading"))}</h3>
          <dl class="kc-review-dl">
            <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.grossRevenueLabel"))}</dt><dd><strong>${fmtInr(result.grossRevenue)}</strong></dd></div>
            <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.reimbursementLabel"))}</dt><dd>${fmtInr(result.transportReimbursement)}</dd></div>
            <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.farmerExpensesTotalLabel"))}</dt><dd>${fmtInr(result.expensesBreakdown.totalFarmerPaidExpenses)}</dd></div>
            <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.buyerDeductionsTotalLabel"))}</dt><dd>${fmtInr(result.deductionsBreakdown.totalBuyerDeductions)}</dd></div>
            <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.netProceedsLabel"))}</dt><dd><strong>${fmtInr(result.netSaleProceeds)}</strong></dd></div>
            <div class="kc-review-row">
              <dt>${escapeHtml(t("priceEngine.netProfitLabel"))}</dt>
              <dd><strong>${result.netProfit !== null ? fmtInr(result.netProfit) : escapeHtml(t("priceEngine.profitNeedsProdCost"))}</strong></dd>
            </div>
            <div class="kc-review-row"><dt>${escapeHtml(t("priceEngine.effectivePerKgLabel"))}</dt><dd>${fmtInr(result.effectiveRealizedPerKg)}</dd></div>
          </dl>
          ${missingListHtml}
          <p class="kc-field-hint" style="margin-top: 0.65rem;" data-lang="${escapeHtml(lang)}">${escapeHtml(t("priceEngine.advisoryNote"))}</p>
        </div>

        ${renderComparisonSection(ctx)}
      </section>
    `;
  }

  container.addEventListener("input", (event) => {
    const fieldEl = event.target.closest("[data-pa-field]");
    if (!fieldEl || !selectedRequestId) return;
    const key = fieldEl.dataset.paField;
    const overrides = getOverrides(selectedRequestId);
    overrides[key] = fieldEl.value;
    // Re-render only calculated numbers smoothly without losing focus on active input?
    // Wait: full re-render on every keystroke steals input focus! So for text/number inputs we update on 'change' OR keep focus!
  });

  container.addEventListener("change", async (event) => {
    const fieldEl = event.target.closest("[data-pa-field]");
    if (!fieldEl || !selectedRequestId) return;
    const key = fieldEl.dataset.paField;
    const overrides = getOverrides(selectedRequestId);
    overrides[key] = fieldEl.value;
    await render();
  });

  container.addEventListener("click", async (event) => {
    if (event.target.closest("#kc-pa-fetch-route")) {
      await fetchOsrmForSelected();
      return;
    }
    const selectBtn = event.target.closest("[data-pa-select]");
    if (selectBtn) {
      selectedRequestId = selectBtn.dataset.paSelect;
      routeErrorText = "";
      await render();
      container.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  await render();

  return {
    async openForRequest(request) {
      if (!request) return;
      selectedRequestId = request.id;
      routeErrorText = "";
      await render();
      container.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    async refresh() {
      await render();
    },
    async getSelectedAnalysis() {
      if (!selectedRequestId) return null;
      const ctx = await getContextData();
      const req = ctx.requests.find((r) => r.id === selectedRequestId);
      if (!req) return null;
      return calculatePriceAndProfit(
        buildEngineInputFromRequest(req, { ...ctx, overrides: getOverrides(req.id) }),
      );
    },
  };
}
