/**
 * Farmer Portal produce estimation, harvest tracking, individual listings,
 * combined multi-farm listings (within the SAME Farmer account), and draft storage.
 *
 * Uses isolated localStorage keys (`krishiconnect_farmer_*`) separate from Small Farmer.
 */

import { isStorageAvailable } from "../../shared/js/onboarding/storage.js";
import { getReservedBuyerKgForListing } from "../../buyer/js/buyer-storage.js";
import {
  FARMER_QUANTITY_UNITS,
  HARVEST_STATUSES,
  LISTING_STATUSES,
  convertFromKg,
  convertToKg,
  getGradesForCategory,
  validateEstimateInput,
} from "./farmer-catalogue.js";
import { deleteFarmerImageBlob, getFarmById, getFarmerImageRecord } from "./farm-storage.js";

export const FARMER_PRODUCE_KEYS = Object.freeze({
  estimates: "krishiconnect_farmer_estimates",
  combined: "krishiconnect_farmer_combined_listings",
  harvestLogs: "krishiconnect_farmer_harvest_logs",
  draft: "krishiconnect_farmer_sell_draft",
  settings: "krishiconnect_farmer_settings",
});

function readArray(key) {
  if (!isStorageAvailable()) {
    return { ok: false, data: [], corrupted: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ok: true, data: [], corrupted: false };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      window.localStorage.setItem(key, "[]");
      return { ok: true, data: [], corrupted: true };
    }
    const valid = parsed.filter((x) => x && typeof x === "object" && typeof x.id === "string" && typeof x.accountId === "string");
    const corrupted = valid.length !== parsed.length;
    if (corrupted) {
      window.localStorage.setItem(key, JSON.stringify(valid));
    }
    return { ok: true, data: valid, corrupted };
  } catch {
    try {
      window.localStorage.setItem(key, "[]");
    } catch {
      // Ignore
    }
    return { ok: true, data: [], corrupted: true };
  }
}

function writeArray(key, data) {
  if (!isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
    return { ok: true };
  } catch (error) {
    const isQuota = error?.name === "QuotaExceededError" || error?.code === 22;
    return {
      ok: false,
      errorKey: isQuota ? "produceErrors.storageQuota" : "errors.storageUnavailable",
    };
  }
}

/* ---------------- Draft Management ---------------- */

export function getFarmerSellDraft(accountId) {
  if (!accountId || !isStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(FARMER_PRODUCE_KEYS.draft);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.accountId !== accountId) {
      return null;
    }
    if (!Array.isArray(parsed.selectedFarmIds)) parsed.selectedFarmIds = [];
    if (!Array.isArray(parsed.items)) parsed.items = [];
    return parsed;
  } catch {
    try {
      window.localStorage.removeItem(FARMER_PRODUCE_KEYS.draft);
    } catch {
      // Ignore
    }
    return null;
  }
}

export function saveFarmerSellDraft(accountId, draft) {
  if (!accountId || !isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    const payload = {
      ...draft,
      accountId,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(FARMER_PRODUCE_KEYS.draft, JSON.stringify(payload));
    return { ok: true, draft: payload };
  } catch (error) {
    const isQuota = error?.name === "QuotaExceededError";
    return {
      ok: false,
      errorKey: isQuota ? "produceErrors.storageQuota" : "errors.storageUnavailable",
    };
  }
}

export async function clearFarmerSellDraft(accountId, { removeUnreferencedImage = true } = {}) {
  const existing = getFarmerSellDraft(accountId);
  if (isStorageAvailable()) {
    try {
      window.localStorage.removeItem(FARMER_PRODUCE_KEYS.draft);
    } catch {
      // Ignore
    }
  }
  if (removeUnreferencedImage && existing?.imageId) {
    const est = readArray(FARMER_PRODUCE_KEYS.estimates).data;
    const stillUsed = est.some((item) => item.imageId === existing.imageId);
    if (!stillUsed) {
      await deleteFarmerImageBlob(existing.imageId);
    }
  }
}

/* ---------------- Inventory & Availability Calculations ---------------- */

/**
 * Compute committed kg for an estimate across active/paused combined listings.
 */
export function getCommittedKgInCombinedListings(accountId, estimateId, excludeCombinedId = null) {
  const combined = getCombinedListingsForAccount(accountId).listings;
  let totalKg = 0;
  for (const cl of combined) {
    if (cl.id === excludeCombinedId || cl.listingStatus === "closed") continue;
    for (const c of cl.contributions ?? []) {
      if (c.estimateId === estimateId) {
        totalKg += convertToKg(c.quantity, c.unit) || 0;
      }
    }
  }
  return Math.round(totalKg * 1000) / 1000;
}

/**
 * Calculate live inventory metrics for an estimate/listing without ever mixing
 * estimated production with confirmed physical stock.
 */
export function computeEstimateMetrics(estimate, accountId) {
  const estTotalKg = convertToKg(estimate.estimatedTotalQuantity, estimate.unit) || 0;
  const actualHarvestedKg =
    Number(estimate.actualHarvestedQuantity) > 0
      ? convertToKg(estimate.actualHarvestedQuantity, estimate.unit) || 0
      : 0;
  const soldKg =
    Number(estimate.soldQuantity) > 0
      ? convertToKg(estimate.soldQuantity, estimate.unit) || 0
      : 0;
  const committedCombinedKg = getCommittedKgInCombinedListings(accountId, estimate.id);

  // Confirmed available stock can ONLY come from actual harvested produce.
  const confirmedAvailableKg = Math.max(
    0,
    Math.round((actualHarvestedKg - soldKg - committedCombinedKg) * 1000) / 1000,
  );

  // Maximum quantity eligible for allocation into combined listings:
  // if harvested, capped by actual remaining; if pre-harvest, capped by estimated minus already committed.
  const baseCapacityKg = actualHarvestedKg > 0 ? actualHarvestedKg - soldKg : estTotalKg;
  const unallocatedCapacityKg = Math.max(
    0,
    Math.round((baseCapacityKg - committedCombinedKg) * 1000) / 1000,
  );

  return {
    estimatedTotalKg: estTotalKg,
    actualHarvestedKg,
    soldKg,
    committedCombinedKg,
    confirmedAvailableKg,
    unallocatedCapacityKg,
    isConfirmedPhysicalStock: actualHarvestedKg > 0,
  };
}

/* ---------------- Individual Produce Estimates & Listings ---------------- */

export function getEstimatesForAccount(accountId) {
  const state = readArray(FARMER_PRODUCE_KEYS.estimates);
  if (!state.ok) return { ok: false, estimates: [], corrupted: false, errorKey: state.errorKey };
  const own = state.data
    .filter((item) => item.accountId === accountId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, estimates: own, corrupted: state.corrupted };
}

export function getEstimateById(accountId, estimateId) {
  if (!accountId || !estimateId) return null;
  return getEstimatesForAccount(accountId).estimates.find((e) => e.id === estimateId) ?? null;
}

export function hasActiveFarmDependencies(accountId, farmId) {
  const estimates = getEstimatesForAccount(accountId).estimates;
  const hasActiveEst = estimates.some(
    (e) =>
      e.farmId === farmId &&
      e.listingStatus !== "closed" &&
      e.harvestStatus !== "closed" &&
      e.harvestStatus !== "sold",
  );
  if (hasActiveEst) return true;

  const combined = getCombinedListingsForAccount(accountId).listings;
  return combined.some(
    (cl) =>
      cl.listingStatus !== "closed" &&
      (cl.contributions ?? []).some((c) => c.farmId === farmId),
  );
}

/**
 * Submit one or more pre-harvest estimates from Sell Produce Review & Submit.
 */
export async function submitFarmerEstimates({ accountId, items, imageId = null }) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, errorKey: "produceErrors.noItemsToSubmit" };
  }

  for (const item of items) {
    const check = validateEstimateInput(item);
    if (!check.valid) {
      return { ok: false, errorKey: "validation.fixErrors" };
    }
    const farm = getFarmById(accountId, item.farmId);
    if (!farm) {
      return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
    }
  }

  if (imageId) {
    const imgCheck = await getFarmerImageRecord(imageId);
    if (!imgCheck.ok || imgCheck.missing) {
      return { ok: false, errorKey: "produceErrors.imageMissingOnSubmit" };
    }
  }

  const state = readArray(FARMER_PRODUCE_KEYS.estimates);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const now = new Date().toISOString();
  const created = items.map((item, idx) => {
    const farm = getFarmById(accountId, item.farmId);
    const totalQty = Number(item.estimatedTotalQuantity);
    const grades = (item.estimatedGrades ?? []).map((g) => ({
      gradeId: g.gradeId,
      quantity: Number(g.quantity || 0),
    }));

    const isPublished = item.visibility === "publish_now";

    return {
      id: `fest_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      accountId,
      farmId: farm.id,
      farmSnapshot: {
        id: farm.id,
        name: farm.name,
        location: { ...farm.location },
      },
      categoryId: item.categoryId,
      cropId: item.cropId,
      cropName: String(item.cropName ?? "").trim(),
      variety: String(item.variety ?? "").trim(),
      listingType: "individual",
      estimatedTotalQuantity: totalQty,
      unit: item.unit,
      estimatedGrades: grades,
      actualHarvestedQuantity: 0,
      actualGrades: getGradesForCategory(item.categoryId).map((gId) => ({
        gradeId: gId,
        quantity: 0,
      })),
      soldQuantity: 0,
      expectedHarvestDate: item.expectedHarvestDate,
      expectedHarvestEndDate: item.expectedHarvestEndDate ?? "",
      actualHarvestDate: "",
      cropCondition: item.cropCondition,
      expectedPricePerKg:
        item.expectedPricePerKg !== "" && item.expectedPricePerKg !== null && item.expectedPricePerKg !== undefined
          ? Number(item.expectedPricePerKg)
          : null,
      visibility: item.visibility,
      harvestStatus: isPublished ? "published" : "estimated",
      listingStatus: "active",
      notes: String(item.notes ?? "").trim(),
      imageId: item.useUploadedImage === false ? null : imageId,
      source: item.source ?? (imageId ? "gemini" : "manual"),
      history: [
        {
          timestamp: now,
          type: "created",
          estimatedTotalQuantity: totalQty,
          unit: item.unit,
          harvestStatus: isPublished ? "published" : "estimated",
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
  });

  const writeRes = writeArray(FARMER_PRODUCE_KEYS.estimates, [...created, ...state.data]);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };

  await clearFarmerSellDraft(accountId, { removeUnreferencedImage: false });
  return { ok: true, created };
}

/**
 * Update an existing estimate while preserving original estimate snapshot in history
 * and protecting combined listing commitments.
 */
export function updateFarmerEstimate(accountId, estimateId, updatedInput) {
  const check = validateEstimateInput(updatedInput);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  }

  const state = readArray(FARMER_PRODUCE_KEYS.estimates);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.data.findIndex((e) => e.id === estimateId && e.accountId === accountId);
  if (idx === -1) {
    return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
  }

  const existing = state.data[idx];
  const newTotalKg = convertToKg(updatedInput.estimatedTotalQuantity, updatedInput.unit);
  const committedKg = getCommittedKgInCombinedListings(accountId, estimateId);
  if (committedKg > 0 && existing.actualHarvestedQuantity <= 0 && newTotalKg < committedKg) {
    return { ok: false, errorKey: "farmerPortal.errors.belowCommittedQuantity" };
  }

  const farm = getFarmById(accountId, updatedInput.farmId);
  const now = new Date().toISOString();

  const updated = {
    ...existing,
    farmId: farm ? farm.id : existing.farmId,
    farmSnapshot: farm ? { id: farm.id, name: farm.name, location: { ...farm.location } } : existing.farmSnapshot,
    variety: String(updatedInput.variety ?? "").trim(),
    estimatedTotalQuantity: Number(updatedInput.estimatedTotalQuantity),
    unit: updatedInput.unit,
    estimatedGrades: (updatedInput.estimatedGrades ?? []).map((g) => ({
      gradeId: g.gradeId,
      quantity: Number(g.quantity || 0),
    })),
    expectedHarvestDate: updatedInput.expectedHarvestDate,
    expectedHarvestEndDate: updatedInput.expectedHarvestEndDate ?? "",
    cropCondition: updatedInput.cropCondition,
    expectedPricePerKg:
      updatedInput.expectedPricePerKg !== "" &&
      updatedInput.expectedPricePerKg !== null &&
      updatedInput.expectedPricePerKg !== undefined
        ? Number(updatedInput.expectedPricePerKg)
        : null,
    visibility: updatedInput.visibility,
    notes: String(updatedInput.notes ?? "").trim(),
    history: [
      ...(existing.history ?? []),
      {
        timestamp: now,
        type: "estimate_updated",
        previousEstimatedQuantity: existing.estimatedTotalQuantity,
        newEstimatedQuantity: Number(updatedInput.estimatedTotalQuantity),
        unit: updatedInput.unit,
      },
    ],
    updatedAt: now,
  };

  const next = [...state.data];
  next[idx] = updated;
  const writeRes = writeArray(FARMER_PRODUCE_KEYS.estimates, next);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true, estimate: updated };
}

export function updateEstimateListingStatus(accountId, estimateId, newStatus) {
  if (!LISTING_STATUSES.includes(newStatus)) {
    return { ok: false, errorKey: "validation.fixErrors" };
  }
  const state = readArray(FARMER_PRODUCE_KEYS.estimates);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.data.findIndex((e) => e.id === estimateId && e.accountId === accountId);
  if (idx === -1) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };

  const committedKg = getCommittedKgInCombinedListings(accountId, estimateId);
  if (newStatus === "closed" && committedKg > 0) {
    return { ok: false, errorKey: "farmerPortal.errors.hasCombinedCommitment" };
  }

  const now = new Date().toISOString();
  const next = [...state.data];
  next[idx] = {
    ...next[idx],
    listingStatus: newStatus,
    harvestStatus: newStatus === "closed" ? "closed" : next[idx].harvestStatus,
    history: [...(next[idx].history ?? []), { timestamp: now, type: "status_changed", listingStatus: newStatus }],
    updatedAt: now,
  };
  const writeRes = writeArray(FARMER_PRODUCE_KEYS.estimates, next);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true, estimate: next[idx] };
}

export async function deleteFarmerEstimateSafely(accountId, estimateId) {
  const state = readArray(FARMER_PRODUCE_KEYS.estimates);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const target = state.data.find((e) => e.id === estimateId && e.accountId === accountId);
  if (!target) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };

  const committedKg = getCommittedKgInCombinedListings(accountId, estimateId);
  const buyerReservedKg = getReservedBuyerKgForListing(estimateId);
  if (committedKg > 0 || buyerReservedKg > 0 || Number(target.soldQuantity) > 0) {
    return { ok: false, errorKey: buyerReservedKg > 0 ? "sellerOffers.hasActiveBuyerCommitment" : "farmerPortal.errors.hasCombinedCommitment" };
  }

  const remaining = state.data.filter((e) => !(e.id === estimateId && e.accountId === accountId));
  const writeRes = writeArray(FARMER_PRODUCE_KEYS.estimates, remaining);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };

  if (target.imageId && !remaining.some((e) => e.imageId === target.imageId)) {
    await deleteFarmerImageBlob(target.imageId);
  }
  return { ok: true };
}

/* ---------------- Harvest Management (Actual vs. Estimated) ---------------- */

export function getHarvestLogsForAccount(accountId) {
  const state = readArray(FARMER_PRODUCE_KEYS.harvestLogs);
  if (!state.ok) return [];
  return state.data
    .filter((l) => l.accountId === accountId)
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
}

/**
 * Record a partial or complete actual harvest update without overwriting the original estimate.
 * Supports incremental harvests (`mode: "add"` or `"set"`).
 */
export function recordHarvestUpdate(accountId, estimateId, payload) {
  const state = readArray(FARMER_PRODUCE_KEYS.estimates);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.data.findIndex((e) => e.id === estimateId && e.accountId === accountId);
  if (idx === -1) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };

  const existing = state.data[idx];
  const actualTotal = Number(payload.actualHarvestedQuantity);
  if (!Number.isFinite(actualTotal) || actualTotal < 0) {
    return { ok: false, errorKey: "farmerPortal.harvest.validation.actualInvalid" };
  }

  const gradeEntries = Array.isArray(payload.actualGrades) ? payload.actualGrades : [];
  let gradeSum = 0;
  for (const g of gradeEntries) {
    const val = Number(g.quantity || 0);
    if (!Number.isFinite(val) || val < 0) {
      return { ok: false, errorKey: "farmerPortal.estimation.validation.gradeNegative" };
    }
    gradeSum += val;
  }
  if (Math.abs(gradeSum - actualTotal) > 0.01) {
    return { ok: false, errorKey: "farmerPortal.estimation.validation.gradeSumMismatch" };
  }

  if (!String(payload.actualHarvestDate ?? "").trim()) {
    return { ok: false, errorKey: "farmerPortal.harvest.validation.dateRequired" };
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  if (payload.actualHarvestDate > todayStr) {
    return { ok: false, errorKey: "produceDetails.validation.harvestDateFuture" };
  }

  const nextStatus = HARVEST_STATUSES.includes(payload.harvestStatus)
    ? payload.harvestStatus
    : actualTotal > 0
      ? actualTotal >= existing.estimatedTotalQuantity
        ? "harvested"
        : "partially_harvested"
      : existing.harvestStatus;

  const isAdditive = payload.updateMode === "add";
  const newActualTotal = isAdditive
    ? Math.round((Number(existing.actualHarvestedQuantity || 0) + actualTotal) * 1000) / 1000
    : actualTotal;

  const mergedGrades = getGradesForCategory(existing.categoryId).map((gId) => {
    const prev = (existing.actualGrades ?? []).find((x) => x.gradeId === gId)?.quantity ?? 0;
    const incoming = gradeEntries.find((x) => x.gradeId === gId)?.quantity ?? 0;
    return {
      gradeId: gId,
      quantity: isAdditive
        ? Math.round((Number(prev) + Number(incoming)) * 1000) / 1000
        : Number(incoming),
    };
  });

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    // Preserve original estimatedTotalQuantity & estimatedGrades untouched!
    actualHarvestedQuantity: newActualTotal,
    actualGrades: mergedGrades,
    actualHarvestDate: payload.actualHarvestDate,
    harvestStatus: nextStatus,
    history: [
      ...(existing.history ?? []),
      {
        timestamp: now,
        type: "harvest_updated",
        updateMode: payload.updateMode ?? "set",
        deltaQuantity: actualTotal,
        actualHarvestedQuantity: newActualTotal,
        unit: existing.unit,
        harvestStatus: nextStatus,
        notes: String(payload.notes ?? "").trim(),
      },
    ],
    updatedAt: now,
  };

  const nextEstimates = [...state.data];
  nextEstimates[idx] = updated;
  const writeEst = writeArray(FARMER_PRODUCE_KEYS.estimates, nextEstimates);
  if (!writeEst.ok) return { ok: false, errorKey: writeEst.errorKey };

  // Also log to dedicated harvest logs
  const logState = readArray(FARMER_PRODUCE_KEYS.harvestLogs);
  if (logState.ok) {
    const logEntry = {
      id: `hlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId,
      estimateId: existing.id,
      farmId: existing.farmId,
      farmName: existing.farmSnapshot?.name ?? "",
      cropId: existing.cropId,
      cropName: existing.cropName,
      estimatedQuantity: existing.estimatedTotalQuantity,
      actualHarvestedQuantity: newActualTotal,
      deltaFromEstimate: Math.round((newActualTotal - existing.estimatedTotalQuantity) * 1000) / 1000,
      unit: existing.unit,
      harvestStatus: nextStatus,
      actualHarvestDate: payload.actualHarvestDate,
      notes: String(payload.notes ?? "").trim(),
      createdAt: now,
    };
    writeArray(FARMER_PRODUCE_KEYS.harvestLogs, [logEntry, ...logState.data]);
  }

  // Re-sync any active combined listings referencing this estimate
  syncCombinedListingsActuals(accountId);

  return { ok: true, estimate: updated };
}

/* ---------------- Combined Selling (Same Farmer's Multiple Farms) ---------------- */

export function getCombinedListingsForAccount(accountId) {
  const state = readArray(FARMER_PRODUCE_KEYS.combined);
  if (!state.ok) return { ok: false, listings: [], corrupted: false, errorKey: state.errorKey };
  const own = state.data
    .filter((item) => item.accountId === accountId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, listings: own, corrupted: state.corrupted };
}

/**
 * Create a combined listing across 2+ farms (or contributions) owned by the SAME Farmer account.
 * Enforces crop compatibility, grade preservation, unit conversion, and duplicate-inventory prevention.
 */
export function createCombinedListing(accountId, input) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }

  const contributions = Array.isArray(input?.contributions) ? input.contributions : [];
  if (contributions.length < 2) {
    return { ok: false, errorKey: "farmerPortal.combined.validation.minTwoContributions" };
  }

  const displayUnit = FARMER_QUANTITY_UNITS.includes(input?.displayUnit) ? input.displayUnit : "kg";
  const seenEstimates = new Set();
  const seenFarms = new Set();
  let targetCropId = input?.cropId;
  let targetCategoryId = input?.categoryId;
  let cropName = "";

  const normalizedContributions = [];
  const gradeTotalsKg = {};
  let combinedEstimatedKg = 0;
  let combinedActualKg = 0;
  const harvestDates = [];

  for (const contrib of contributions) {
    if (seenEstimates.has(contrib.estimateId)) {
      return { ok: false, errorKey: "farmerPortal.combined.validation.duplicateContribution" };
    }
    seenEstimates.add(contrib.estimateId);

    const est = getEstimateById(accountId, contrib.estimateId);
    if (!est || est.accountId !== accountId) {
      return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
    }
    if (est.listingStatus === "closed") {
      return { ok: false, errorKey: "farmerPortal.combined.validation.closedEstimate" };
    }

    if (!targetCropId) targetCropId = est.cropId;
    if (!targetCategoryId) targetCategoryId = est.categoryId;
    cropName = est.cropName;

    if (est.cropId !== targetCropId) {
      return { ok: false, errorKey: "farmerPortal.combined.validation.cropMismatch" };
    }

    seenFarms.add(est.farmId);

    const qty = Number(contrib.quantity);
    const unit = FARMER_QUANTITY_UNITS.includes(contrib.unit) ? contrib.unit : est.unit;
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, errorKey: "farmerPortal.estimation.validation.totalInvalid" };
    }

    const contribKg = convertToKg(qty, unit);
    const metrics = computeEstimateMetrics(est, accountId);

    // Prevent committing more than remaining unallocated quantity
    if (contribKg - metrics.unallocatedCapacityKg > 0.01) {
      return { ok: false, errorKey: "farmerPortal.combined.validation.exceedsAvailable" };
    }

    // Proportional grade breakdown preservation (never silently merge grades into one)
    const sourceTotalKg =
      metrics.actualHarvestedKg > 0 ? metrics.actualHarvestedKg : metrics.estimatedTotalKg;
    const ratio = sourceTotalKg > 0 ? Math.min(1, contribKg / sourceTotalKg) : 1;
    const sourceGrades =
      metrics.actualHarvestedKg > 0 ? est.actualGrades : est.estimatedGrades;

    const gradeBreakdown = (sourceGrades ?? [])
      .filter((g) => Number(g.quantity) > 0)
      .map((g) => {
        const gKg = Math.round((convertToKg(g.quantity, est.unit) || 0) * ratio * 1000) / 1000;
        gradeTotalsKg[g.gradeId] = Math.round(((gradeTotalsKg[g.gradeId] ?? 0) + gKg) * 1000) / 1000;
        return {
          gradeId: g.gradeId,
          quantityKg: gKg,
        };
      });

    combinedEstimatedKg = Math.round((combinedEstimatedKg + contribKg) * 1000) / 1000;
    if (metrics.actualHarvestedKg > 0) {
      combinedActualKg = Math.round((combinedActualKg + Math.min(contribKg, metrics.confirmedAvailableKg)) * 1000) / 1000;
    }

    if (est.expectedHarvestDate) {
      harvestDates.push(est.expectedHarvestDate);
    }

    const farm = getFarmById(accountId, est.farmId) ?? est.farmSnapshot;
    normalizedContributions.push({
      farmId: est.farmId,
      farmName: farm?.name ?? est.farmSnapshot?.name ?? "",
      farmLocation: farm?.location ?? est.farmSnapshot?.location ?? {},
      estimateId: est.id,
      quantity: qty,
      unit,
      quantityKg: contribKg,
      isActualStock: metrics.actualHarvestedKg > 0,
      expectedHarvestDate: est.expectedHarvestDate,
      gradeBreakdown,
    });
  }

  if (seenFarms.size < 2) {
    return { ok: false, errorKey: "farmerPortal.combined.validation.minTwoFarms" };
  }

  const rawPrice = String(input?.expectedPricePerKg ?? "").trim();
  if (rawPrice !== "" && (!Number.isFinite(Number(rawPrice)) || Number(rawPrice) < 0)) {
    return { ok: false, errorKey: "farmerPortal.estimation.validation.priceInvalid" };
  }

  const state = readArray(FARMER_PRODUCE_KEYS.combined);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const now = new Date().toISOString();
  const hasAnyActual = normalizedContributions.some((c) => c.isActualStock);
  const allActual = normalizedContributions.every((c) => c.isActualStock);

  const combinedRecord = {
    id: `fcomb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    accountId,
    categoryId: targetCategoryId,
    cropId: targetCropId,
    cropName,
    listingType: "combined",
    displayUnit,
    contributions: normalizedContributions,
    totalEstimatedQuantity: convertFromKg(combinedEstimatedKg, displayUnit),
    totalEstimatedKg: combinedEstimatedKg,
    totalActualQuantity: convertFromKg(combinedActualKg, displayUnit),
    totalActualKg: combinedActualKg,
    gradeSummaryKg: Object.entries(gradeTotalsKg).map(([gradeId, quantityKg]) => ({
      gradeId,
      quantityKg,
    })),
    expectedHarvestDates: [...new Set(harvestDates)].sort(),
    expectedPricePerKg: rawPrice !== "" ? Number(rawPrice) : null,
    visibility: input?.visibility === "publish_now" ? "publish_now" : "private_until_harvest",
    harvestStatus: allActual ? "harvested" : hasAnyActual ? "partially_harvested" : "estimated",
    listingStatus: "active",
    notes: String(input?.notes ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  };

  const writeRes = writeArray(FARMER_PRODUCE_KEYS.combined, [combinedRecord, ...state.data]);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };

  return { ok: true, listing: combinedRecord };
}

/**
 * Sync actual harvested totals on combined listings whenever underlying farm estimates update.
 */
export function syncCombinedListingsActuals(accountId) {
  const state = readArray(FARMER_PRODUCE_KEYS.combined);
  if (!state.ok) return;

  let changed = false;
  const next = state.data.map((cl) => {
    if (cl.accountId !== accountId || cl.listingStatus === "closed") return cl;
    let totalActualKg = 0;
    let anyActual = false;
    let allActual = true;

    const updatedContribs = (cl.contributions ?? []).map((c) => {
      const est = getEstimateById(accountId, c.estimateId);
      if (!est) {
        allActual = false;
        return c;
      }
      const actualKg = convertToKg(est.actualHarvestedQuantity, est.unit) || 0;
      if (actualKg > 0) {
        anyActual = true;
        totalActualKg += Math.min(c.quantityKg, actualKg);
      } else {
        allActual = false;
      }
      return { ...c, isActualStock: actualKg > 0 };
    });

    const roundedActual = Math.round(totalActualKg * 1000) / 1000;
    if (roundedActual !== cl.totalActualKg) {
      changed = true;
      return {
        ...cl,
        contributions: updatedContribs,
        totalActualKg: roundedActual,
        totalActualQuantity: convertFromKg(roundedActual, cl.displayUnit || "kg"),
        harvestStatus: allActual ? "harvested" : anyActual ? "partially_harvested" : "estimated",
        updatedAt: new Date().toISOString(),
      };
    }
    return cl;
  });

  if (changed) {
    writeArray(FARMER_PRODUCE_KEYS.combined, next);
  }
}

export function updateCombinedListingStatus(accountId, combinedId, newStatus) {
  if (!LISTING_STATUSES.includes(newStatus)) {
    return { ok: false, errorKey: "validation.fixErrors" };
  }
  const state = readArray(FARMER_PRODUCE_KEYS.combined);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.data.findIndex((c) => c.id === combinedId && c.accountId === accountId);
  if (idx === -1) return { ok: false, errorKey: "farmerPortal.errors.combinedNotFound" };

  const next = [...state.data];
  next[idx] = {
    ...next[idx],
    listingStatus: newStatus,
    updatedAt: new Date().toISOString(),
  };
  const writeRes = writeArray(FARMER_PRODUCE_KEYS.combined, next);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true, listing: next[idx] };
}

/**
 * Remove one farm contribution from a combined listing and recalculate totals.
 * If fewer than 2 farms would remain, instructs caller to close/delete instead.
 */
export function removeContributionFromCombined(accountId, combinedId, estimateId) {
  const state = readArray(FARMER_PRODUCE_KEYS.combined);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.data.findIndex((c) => c.id === combinedId && c.accountId === accountId);
  if (idx === -1) return { ok: false, errorKey: "farmerPortal.errors.combinedNotFound" };

  const target = state.data[idx];
  const remainingContribs = (target.contributions ?? []).filter((c) => c.estimateId !== estimateId);
  const distinctFarms = new Set(remainingContribs.map((c) => c.farmId));

  if (distinctFarms.size < 2) {
    return { ok: false, errorKey: "farmerPortal.combined.validation.minTwoFarms" };
  }

  let totalEstimatedKg = 0;
  let totalActualKg = 0;
  const gradeTotalsKg = {};
  for (const c of remainingContribs) {
    totalEstimatedKg += c.quantityKg;
    if (c.isActualStock) totalActualKg += c.quantityKg;
    for (const g of c.gradeBreakdown ?? []) {
      gradeTotalsKg[g.gradeId] = Math.round(((gradeTotalsKg[g.gradeId] ?? 0) + g.quantityKg) * 1000) / 1000;
    }
  }

  const next = [...state.data];
  next[idx] = {
    ...target,
    contributions: remainingContribs,
    totalEstimatedKg: Math.round(totalEstimatedKg * 1000) / 1000,
    totalEstimatedQuantity: convertFromKg(totalEstimatedKg, target.displayUnit || "kg"),
    totalActualKg: Math.round(totalActualKg * 1000) / 1000,
    totalActualQuantity: convertFromKg(totalActualKg, target.displayUnit || "kg"),
    gradeSummaryKg: Object.entries(gradeTotalsKg).map(([gradeId, quantityKg]) => ({
      gradeId,
      quantityKg,
    })),
    updatedAt: new Date().toISOString(),
  };

  const writeRes = writeArray(FARMER_PRODUCE_KEYS.combined, next);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true, listing: next[idx] };
}

export function deleteCombinedListing(accountId, combinedId) {
  if (getReservedBuyerKgForListing(combinedId) > 0) {
    return { ok: false, errorKey: "sellerOffers.hasActiveBuyerCommitment" };
  }
  const state = readArray(FARMER_PRODUCE_KEYS.combined);
  if (!state.ok) return { ok: false, errorKey: state.errorKey };
  const remaining = state.data.filter((c) => !(c.id === combinedId && c.accountId === accountId));
  const writeRes = writeArray(FARMER_PRODUCE_KEYS.combined, remaining);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true };
}

/* ---------------- Profile Preferences ---------------- */

export function getFarmerSettings(accountId) {
  if (!accountId || !isStorageAvailable()) {
    return { harvestReminders: true, offerAlerts: true };
  }
  try {
    const raw = window.localStorage.getItem(FARMER_PRODUCE_KEYS.settings);
    if (!raw) return { harvestReminders: true, offerAlerts: true };
    const map = JSON.parse(raw);
    return map?.[accountId] ?? { harvestReminders: true, offerAlerts: true };
  } catch {
    return { harvestReminders: true, offerAlerts: true };
  }
}

export function saveFarmerSettings(accountId, settings) {
  if (!accountId || !isStorageAvailable()) return { ok: false };
  try {
    const raw = window.localStorage.getItem(FARMER_PRODUCE_KEYS.settings);
    const map = raw ? JSON.parse(raw) : {};
    map[accountId] = { ...settings, updatedAt: new Date().toISOString() };
    window.localStorage.setItem(FARMER_PRODUCE_KEYS.settings, JSON.stringify(map));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
