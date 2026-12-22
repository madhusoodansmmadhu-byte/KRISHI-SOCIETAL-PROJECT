/**
 * Farmer produce persistence through the existing Supabase business APIs.
 */

import {
  createBusinessResource,
  deleteBusinessResource,
  listBusinessResource,
  updateBusinessResource,
} from "../../shared/js/services/supabase-data.js";
import {
  FARMER_QUANTITY_UNITS,
  HARVEST_STATUSES,
  LISTING_STATUSES,
  convertFromKg,
  convertToKg,
  getGradesForCategory,
  validateEstimateInput,
} from "./farmer-catalogue.js";
import {
  deleteFarmerImageBlob,
  getFarmById,
  getFarmerImageRecord,
} from "./farm-storage.js";

function apiErrorResult(error, fallbackKey = "errors.backendUnavailable") {
  if (error?.status === 401) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  return { ok: false, errorKey: fallbackKey };
}

async function getProfile(accountId) {
  const profiles = await listBusinessResource("profiles");
  return profiles.find((profile) => profile.id === accountId) ?? null;
}

async function updateProfilePortalState(accountId, mutate) {
  const profile = await getProfile(accountId);
  if (!profile) return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  const roleDetails = profile.role_details ?? {};
  const portal = roleDetails.farmerPortal ?? {};
  const nextPortal = mutate(portal);
  const row = await updateBusinessResource("profiles", accountId, {
    role_details: { ...roleDetails, farmerPortal: nextPortal },
  });
  return { ok: true, profile: row };
}

function toUiEstimate(row, farm) {
  return {
    id: row.id,
    accountId: row.owner_profile_id,
    farmId: row.farm_id,
    farmSnapshot: farm
      ? { id: farm.id, name: farm.name, location: { ...farm.location } }
      : { id: row.farm_id, name: "", location: {} },
    categoryId: row.category_id,
    cropId: row.crop_id,
    cropName: row.crop_name,
    variety: row.variety ?? "",
    listingType: "individual",
    estimatedTotalQuantity: Number(row.estimated_total_quantity),
    unit: row.unit,
    estimatedGrades: row.estimated_grades ?? [],
    actualHarvestedQuantity: Number(row.actual_harvested_quantity ?? 0),
    actualGrades: row.actual_grades ?? [],
    soldQuantity: Number(row.sold_quantity ?? 0),
    expectedHarvestDate: row.expected_harvest_date ?? "",
    expectedHarvestEndDate: row.expected_harvest_end_date ?? "",
    actualHarvestDate: row.actual_harvest_date ?? "",
    cropCondition: row.crop_condition,
    expectedPricePerKg: row.expected_price_per_kg ?? null,
    visibility: row.visibility,
    harvestStatus: row.harvest_status,
    listingStatus: row.listing_status,
    notes: row.notes ?? "",
    imageId: row.image_id ?? null,
    source: row.source,
    history: row.history ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toEstimatePayload(input, farmId) {
  return {
    farm_id: farmId,
    category_id: input.categoryId,
    crop_id: input.cropId,
    crop_name: String(input.cropName ?? "").trim(),
    variety: String(input.variety ?? "").trim(),
    estimated_total_quantity: Number(input.estimatedTotalQuantity),
    unit: input.unit,
    estimated_grades: (input.estimatedGrades ?? []).map((grade) => ({
      gradeId: grade.gradeId,
      quantity: Number(grade.quantity || 0),
    })),
    actual_harvested_quantity: Number(input.actualHarvestedQuantity ?? 0),
    actual_grades: input.actualGrades ?? [],
    sold_quantity: Number(input.soldQuantity ?? 0),
    expected_harvest_date: input.expectedHarvestDate || null,
    expected_harvest_end_date: input.expectedHarvestEndDate || null,
    actual_harvest_date: input.actualHarvestDate || null,
    crop_condition: input.cropCondition,
    expected_price_per_kg:
      input.expectedPricePerKg !== "" &&
      input.expectedPricePerKg !== null &&
      input.expectedPricePerKg !== undefined
        ? Number(input.expectedPricePerKg)
        : null,
    visibility: input.visibility,
    harvest_status: input.harvestStatus,
    listing_status: input.listingStatus,
    notes: String(input.notes ?? "").trim(),
    source: input.source,
    image_id: input.imageId ?? null,
    history: input.history ?? [],
  };
}

function toUiHarvestLog(row) {
  return {
    id: row.id,
    accountId: row.owner_profile_id,
    estimateId: row.estimate_id,
    farmId: row.farm_id,
    farmName: row.farm_name,
    cropId: row.crop_id,
    cropName: row.crop_name,
    estimatedQuantity: Number(row.estimated_quantity),
    actualHarvestedQuantity: Number(row.actual_harvested_quantity),
    deltaFromEstimate: Number(row.delta_from_estimate),
    unit: row.unit,
    harvestStatus: row.harvest_status,
    actualHarvestDate: row.actual_harvest_date,
    notes: row.notes ?? "",
    createdAt: row.created_at,
  };
}

function toUiCombined(row, contributions) {
  return {
    id: row.id,
    accountId: row.owner_profile_id,
    categoryId: row.category_id,
    cropId: row.crop_id,
    cropName: row.crop_name,
    listingType: "combined",
    displayUnit: row.display_unit,
    contributions: contributions.map((item) => ({
      farmId: item.farm_id,
      farmName: item.farm_name,
      farmLocation: item.farm_location ?? {},
      estimateId: item.estimate_id,
      quantity: Number(item.quantity),
      unit: item.unit,
      quantityKg: Number(item.quantity_kg),
      isActualStock: item.is_actual_stock,
      expectedHarvestDate: item.expected_harvest_date ?? "",
      gradeBreakdown: item.grade_breakdown ?? [],
    })),
    totalEstimatedQuantity: Number(row.total_estimated_quantity),
    totalEstimatedKg: Number(row.total_estimated_kg),
    totalActualQuantity: Number(row.total_actual_quantity ?? 0),
    totalActualKg: Number(row.total_actual_kg ?? 0),
    gradeSummaryKg: row.grade_summary_kg ?? [],
    expectedHarvestDates: row.expected_harvest_dates ?? [],
    expectedPricePerKg: row.expected_price_per_kg ?? null,
    visibility: row.visibility,
    harvestStatus: row.harvest_status,
    listingStatus: row.listing_status,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toCombinedPayload(input) {
  return {
    category_id: input.categoryId,
    crop_id: input.cropId,
    crop_name: input.cropName,
    display_unit: input.displayUnit,
    total_estimated_quantity: input.totalEstimatedQuantity,
    total_estimated_kg: input.totalEstimatedKg,
    total_actual_quantity: input.totalActualQuantity ?? 0,
    total_actual_kg: input.totalActualKg ?? 0,
    grade_summary_kg: input.gradeSummaryKg ?? [],
    expected_harvest_dates: input.expectedHarvestDates ?? [],
    expected_price_per_kg: input.expectedPricePerKg ?? null,
    visibility: input.visibility,
    harvest_status: input.harvestStatus,
    listing_status: input.listingStatus,
    notes: input.notes ?? "",
  };
}

function toContributionPayload(combinedId, contribution) {
  return {
    combined_listing_id: combinedId,
    estimate_id: contribution.estimateId,
    farm_id: contribution.farmId,
    farm_name: contribution.farmName ?? "",
    farm_location: contribution.farmLocation ?? {},
    quantity: contribution.quantity,
    unit: contribution.unit,
    quantity_kg: contribution.quantityKg,
    is_actual_stock: contribution.isActualStock ?? false,
    expected_harvest_date: contribution.expectedHarvestDate || null,
    grade_breakdown: contribution.gradeBreakdown ?? [],
  };
}

/* ---------------- Draft and profile preferences ---------------- */

export async function getFarmerSellDraft(accountId) {
  if (!accountId) return null;
  try {
    const profile = await getProfile(accountId);
    const draft = profile?.role_details?.farmerPortal?.sellDraft;
    if (!draft || typeof draft !== "object" || draft.accountId !== accountId) return null;
    if (!Array.isArray(draft.selectedFarmIds)) draft.selectedFarmIds = [];
    if (!Array.isArray(draft.items)) draft.items = [];
    return draft;
  } catch {
    return null;
  }
}

export async function saveFarmerSellDraft(accountId, draft) {
  if (!accountId) return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  try {
    const payload = { ...draft, accountId, updatedAt: new Date().toISOString() };
    await updateProfilePortalState(accountId, (portal) => ({
      ...portal,
      sellDraft: payload,
    }));
    return { ok: true, draft: payload };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function clearFarmerSellDraft(accountId, { removeUnreferencedImage = true } = {}) {
  try {
    const existing = await getFarmerSellDraft(accountId);
    await updateProfilePortalState(accountId, (portal) => {
      const { sellDraft, ...rest } = portal;
      return rest;
    });
    if (removeUnreferencedImage && existing?.imageId) {
      const estimates = await getEstimatesForAccount(accountId);
      if (estimates.ok && !estimates.estimates.some((item) => item.imageId === existing.imageId)) {
        await deleteFarmerImageBlob(existing.imageId);
      }
    }
  } catch {
    // The API is authoritative; a failed cleanup must not block the UI.
  }
}

export async function getFarmerSettings(accountId) {
  const defaults = { harvestReminders: true, offerAlerts: true };
  if (!accountId) return defaults;
  try {
    const profile = await getProfile(accountId);
    return profile?.role_details?.farmerPortal?.settings ?? defaults;
  } catch {
    return defaults;
  }
}

export async function saveFarmerSettings(accountId, settings) {
  if (!accountId) return { ok: false };
  try {
    await updateProfilePortalState(accountId, (portal) => ({
      ...portal,
      settings: { ...settings, updatedAt: new Date().toISOString() },
    }));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/* ---------------- Inventory calculations ---------------- */

export async function getCommittedKgInCombinedListings(accountId, estimateId, excludeCombinedId = null) {
  const result = await getCombinedListingsForAccount(accountId);
  let totalKg = 0;
  for (const listing of result.ok ? result.listings : []) {
    if (listing.id === excludeCombinedId || listing.listingStatus === "closed") continue;
    for (const contribution of listing.contributions ?? []) {
      if (contribution.estimateId === estimateId) {
        totalKg += convertToKg(contribution.quantity, contribution.unit) || 0;
      }
    }
  }
  return Math.round(totalKg * 1000) / 1000;
}

export async function computeEstimateMetrics(estimate, accountId) {
  const estimatedKg = convertToKg(estimate.estimatedTotalQuantity, estimate.unit) || 0;
  const actualKg =
    Number(estimate.actualHarvestedQuantity) > 0
      ? convertToKg(estimate.actualHarvestedQuantity, estimate.unit) || 0
      : 0;
  const soldKg =
    Number(estimate.soldQuantity) > 0
      ? convertToKg(estimate.soldQuantity, estimate.unit) || 0
      : 0;
  const committedKg = await getCommittedKgInCombinedListings(accountId, estimate.id);
  const confirmedAvailableKg = Math.max(
    0,
    Math.round((actualKg - soldKg - committedKg) * 1000) / 1000,
  );
  const baseCapacityKg = actualKg > 0 ? actualKg - soldKg : estimatedKg;
  const unallocatedCapacityKg = Math.max(
    0,
    Math.round((baseCapacityKg - committedKg) * 1000) / 1000,
  );
  return {
    estimatedTotalKg: estimatedKg,
    actualHarvestedKg: actualKg,
    soldKg,
    committedCombinedKg: committedKg,
    confirmedAvailableKg,
    unallocatedCapacityKg,
    isConfirmedPhysicalStock: actualKg > 0,
  };
}

/* ---------------- Individual estimates ---------------- */

export async function getEstimatesForAccount(accountId) {
  try {
    const [rows, farmRows] = await Promise.all([
      listBusinessResource("estimates"),
      listBusinessResource("farms"),
    ]);
    const farmMap = new Map(
      farmRows
        .filter((row) => row.owner_profile_id === accountId)
        .map((row) => [row.id, row]),
    );
    const own = rows
      .filter((row) => row.owner_profile_id === accountId)
      .map((row) => toUiEstimate(row, farmMap.has(row.farm_id) ? {
        id: row.farm_id,
        name: farmMap.get(row.farm_id).name,
        location: farmMap.get(row.farm_id).location,
      } : null))
      .sort((a, b) =>
        String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")),
      );
    return { ok: true, estimates: own, corrupted: false };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function getEstimateById(accountId, estimateId) {
  if (!accountId || !estimateId) return null;
  const result = await getEstimatesForAccount(accountId);
  return result.ok ? result.estimates.find((estimate) => estimate.id === estimateId) ?? null : null;
}

export async function hasActiveFarmDependencies(accountId, farmId) {
  const estimates = await getEstimatesForAccount(accountId);
  if (
    estimates.ok &&
    estimates.estimates.some(
      (estimate) =>
        estimate.farmId === farmId &&
        estimate.listingStatus !== "closed" &&
        estimate.harvestStatus !== "closed" &&
        estimate.harvestStatus !== "sold",
    )
  ) {
    return true;
  }
  const combined = await getCombinedListingsForAccount(accountId);
  return (
    combined.ok &&
    combined.listings.some(
      (listing) =>
        listing.listingStatus !== "closed" &&
        (listing.contributions ?? []).some((contribution) => contribution.farmId === farmId),
    )
  );
}

export async function submitFarmerEstimates({ accountId, items, imageId = null }) {
  if (!accountId) return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, errorKey: "produceErrors.noItemsToSubmit" };
  }

  for (const item of items) {
    const check = validateEstimateInput(item);
    if (!check.valid) return { ok: false, errorKey: "validation.fixErrors" };
    if (!(await getFarmById(accountId, item.farmId))) {
      return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
    }
  }
  if (imageId) {
    const image = await getFarmerImageRecord(imageId);
    if (!image.ok || image.missing) {
      return { ok: false, errorKey: "produceErrors.imageMissingOnSubmit" };
    }
  }

  try {
    const now = new Date().toISOString();
    const created = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const farm = await getFarmById(accountId, item.farmId);
      const isPublished = item.visibility === "publish_now";
      const ui = {
        ...item,
        farmId: farm.id,
        accountId,
        farmSnapshot: { id: farm.id, name: farm.name, location: { ...farm.location } },
        listingType: "individual",
        estimatedGrades: (item.estimatedGrades ?? []).map((grade) => ({
          gradeId: grade.gradeId,
          quantity: Number(grade.quantity || 0),
        })),
        actualHarvestedQuantity: 0,
        actualGrades: getGradesForCategory(item.categoryId).map((gradeId) => ({
          gradeId,
          quantity: 0,
        })),
        soldQuantity: 0,
        expectedHarvestEndDate: item.expectedHarvestEndDate ?? "",
        actualHarvestDate: "",
        visibility: item.visibility,
        harvestStatus: isPublished ? "published" : "estimated",
        listingStatus: "active",
        imageId: item.useUploadedImage === false ? null : imageId,
        source: item.source ?? (imageId ? "gemini" : "manual"),
        history: [{
          timestamp: now,
          type: "created",
          estimatedTotalQuantity: Number(item.estimatedTotalQuantity),
          unit: item.unit,
          harvestStatus: isPublished ? "published" : "estimated",
        }],
        createdAt: now,
        updatedAt: now,
      };
      const row = await createBusinessResource("estimates", toEstimatePayload(ui, farm.id));
      created.push(toUiEstimate(row, farm));
    }
    await clearFarmerSellDraft(accountId, { removeUnreferencedImage: false });
    return { ok: true, created };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function updateFarmerEstimate(accountId, estimateId, updatedInput) {
  const check = validateEstimateInput(updatedInput);
  if (!check.valid) return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  try {
    const existing = await getEstimateById(accountId, estimateId);
    if (!existing) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
    const committedKg = await getCommittedKgInCombinedListings(accountId, estimateId);
    const newTotalKg = convertToKg(updatedInput.estimatedTotalQuantity, updatedInput.unit);
    if (committedKg > 0 && existing.actualHarvestedQuantity <= 0 && newTotalKg < committedKg) {
      return { ok: false, errorKey: "farmerPortal.errors.belowCommittedQuantity" };
    }
    const farm = await getFarmById(accountId, updatedInput.farmId);
    const now = new Date().toISOString();
    const updated = {
      ...existing,
      farmId: farm ? farm.id : existing.farmId,
      farmSnapshot: farm
        ? { id: farm.id, name: farm.name, location: { ...farm.location } }
        : existing.farmSnapshot,
      variety: String(updatedInput.variety ?? "").trim(),
      estimatedTotalQuantity: Number(updatedInput.estimatedTotalQuantity),
      unit: updatedInput.unit,
      estimatedGrades: (updatedInput.estimatedGrades ?? []).map((grade) => ({
        gradeId: grade.gradeId,
        quantity: Number(grade.quantity || 0),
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
    const row = await updateBusinessResource(
      "estimates",
      estimateId,
      toEstimatePayload(updated, updated.farmId),
    );
    return { ok: true, estimate: toUiEstimate(row, farm) };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function updateEstimateListingStatus(accountId, estimateId, newStatus) {
  if (!LISTING_STATUSES.includes(newStatus)) {
    return { ok: false, errorKey: "validation.fixErrors" };
  }
  try {
    const existing = await getEstimateById(accountId, estimateId);
    if (!existing) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
    const committedKg = await getCommittedKgInCombinedListings(accountId, estimateId);
    if (newStatus === "closed" && committedKg > 0) {
      return { ok: false, errorKey: "farmerPortal.errors.hasCombinedCommitment" };
    }
    const now = new Date().toISOString();
    const updated = {
      ...existing,
      listingStatus: newStatus,
      harvestStatus: newStatus === "closed" ? "closed" : existing.harvestStatus,
      history: [
        ...(existing.history ?? []),
        { timestamp: now, type: "status_changed", listingStatus: newStatus },
      ],
      updatedAt: now,
    };
    const row = await updateBusinessResource(
      "estimates",
      estimateId,
      toEstimatePayload(updated, existing.farmId),
    );
    return { ok: true, estimate: toUiEstimate(row, existing.farmSnapshot) };
  } catch (error) {
    return apiErrorResult(error);
  }
}

async function getReservedBuyerKgForListing(listingId) {
  try {
    const requests = await listBusinessResource("requests");
    return requests
      .filter(
        (request) =>
          request.stock_reserved &&
          ["accepted", "confirmed", "completed"].includes(request.status) &&
          (request.harvest_estimate_id === listingId || request.combined_listing_id === listingId),
      )
      .reduce(
        (sum, request) =>
          sum +
          Number(
            request.agreed_quantity_kg ??
              request.requested_quantity_kg ??
              0,
          ),
        0,
      );
  } catch {
    return 0;
  }
}

export async function deleteFarmerEstimateSafely(accountId, estimateId) {
  try {
    const target = await getEstimateById(accountId, estimateId);
    if (!target) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
    const committedKg = await getCommittedKgInCombinedListings(accountId, estimateId);
    const buyerReservedKg = await getReservedBuyerKgForListing(estimateId);
    if (committedKg > 0 || buyerReservedKg > 0 || Number(target.soldQuantity) > 0) {
      return {
        ok: false,
        errorKey:
          buyerReservedKg > 0
            ? "sellerOffers.hasActiveBuyerCommitment"
            : "farmerPortal.errors.hasCombinedCommitment",
      };
    }
    await deleteBusinessResource("estimates", estimateId);
    const remaining = await getEstimatesForAccount(accountId);
    if (
      target.imageId &&
      remaining.ok &&
      !remaining.estimates.some((estimate) => estimate.imageId === target.imageId)
    ) {
      await deleteFarmerImageBlob(target.imageId);
    }
    return { ok: true };
  } catch (error) {
    return apiErrorResult(error);
  }
}

/* ---------------- Harvest management ---------------- */

export async function getHarvestLogsForAccount(accountId) {
  try {
    const rows = await listBusinessResource("harvest_logs");
    return rows
      .filter((row) => row.owner_profile_id === accountId)
      .map(toUiHarvestLog)
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  } catch {
    return [];
  }
}

export async function recordHarvestUpdate(accountId, estimateId, payload) {
  try {
    const existing = await getEstimateById(accountId, estimateId);
    if (!existing) return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
    const actualTotal = Number(payload.actualHarvestedQuantity);
    if (!Number.isFinite(actualTotal) || actualTotal < 0) {
      return { ok: false, errorKey: "farmerPortal.harvest.validation.actualInvalid" };
    }
    const gradeEntries = Array.isArray(payload.actualGrades) ? payload.actualGrades : [];
    let gradeSum = 0;
    for (const grade of gradeEntries) {
      const value = Number(grade.quantity || 0);
      if (!Number.isFinite(value) || value < 0) {
        return { ok: false, errorKey: "farmerPortal.estimation.validation.gradeNegative" };
      }
      gradeSum += value;
    }
    if (Math.abs(gradeSum - actualTotal) > 0.01) {
      return { ok: false, errorKey: "farmerPortal.estimation.validation.gradeSumMismatch" };
    }
    if (!String(payload.actualHarvestDate ?? "").trim()) {
      return { ok: false, errorKey: "farmerPortal.harvest.validation.dateRequired" };
    }
    const today = new Date().toISOString().slice(0, 10);
    if (payload.actualHarvestDate > today) {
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
    const mergedGrades = getGradesForCategory(existing.categoryId).map((gradeId) => {
      const previous = (existing.actualGrades ?? []).find((item) => item.gradeId === gradeId)?.quantity ?? 0;
      const incoming = gradeEntries.find((item) => item.gradeId === gradeId)?.quantity ?? 0;
      return {
        gradeId,
        quantity: isAdditive
          ? Math.round((Number(previous) + Number(incoming)) * 1000) / 1000
          : Number(incoming),
      };
    });
    const now = new Date().toISOString();
    const updated = {
      ...existing,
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
    const row = await updateBusinessResource(
      "estimates",
      estimateId,
      toEstimatePayload(updated, existing.farmId),
    );
    await createBusinessResource("harvest_logs", {
      estimate_id: estimateId,
      farm_id: existing.farmId,
      farm_name: existing.farmSnapshot?.name ?? "",
      crop_id: existing.cropId,
      crop_name: existing.cropName,
      estimated_quantity: existing.estimatedTotalQuantity,
      actual_harvested_quantity: newActualTotal,
      delta_from_estimate:
        Math.round((newActualTotal - existing.estimatedTotalQuantity) * 1000) / 1000,
      unit: existing.unit,
      harvest_status: nextStatus,
      actual_harvest_date: payload.actualHarvestDate,
      notes: String(payload.notes ?? "").trim(),
    });
    await syncCombinedListingsActuals(accountId);
    return { ok: true, estimate: toUiEstimate(row, existing.farmSnapshot) };
  } catch (error) {
    return apiErrorResult(error);
  }
}

/* ---------------- Combined listings ---------------- */

export async function getCombinedListingsForAccount(accountId) {
  try {
    const [rows, contributions] = await Promise.all([
      listBusinessResource("combined"),
      listBusinessResource("combined_contributions"),
    ]);
    const own = rows
      .filter((row) => row.owner_profile_id === accountId)
      .map((row) =>
        toUiCombined(
          row,
          contributions.filter((item) => item.combined_listing_id === row.id),
        ),
      )
      .sort((a, b) =>
        String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")),
      );
    return { ok: true, listings: own, corrupted: false };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function createCombinedListing(accountId, input) {
  if (!accountId) return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  const contributions = Array.isArray(input?.contributions) ? input.contributions : [];
  if (contributions.length < 2) {
    return { ok: false, errorKey: "farmerPortal.combined.validation.minTwoContributions" };
  }

  try {
    const displayUnit = FARMER_QUANTITY_UNITS.includes(input?.displayUnit)
      ? input.displayUnit
      : "kg";
    const seenEstimates = new Set();
    const seenFarms = new Set();
    let targetCropId = input?.cropId;
    let targetCategoryId = input?.categoryId;
    let cropName = "";
    const normalized = [];
    const gradeTotalsKg = {};
    let combinedEstimatedKg = 0;
    let combinedActualKg = 0;
    const harvestDates = [];

    for (const contribution of contributions) {
      if (seenEstimates.has(contribution.estimateId)) {
        return { ok: false, errorKey: "farmerPortal.combined.validation.duplicateContribution" };
      }
      seenEstimates.add(contribution.estimateId);
      const estimate = await getEstimateById(accountId, contribution.estimateId);
      if (!estimate || estimate.accountId !== accountId) {
        return { ok: false, errorKey: "farmerPortal.errors.estimateNotFound" };
      }
      if (estimate.listingStatus === "closed") {
        return { ok: false, errorKey: "farmerPortal.combined.validation.closedEstimate" };
      }
      if (!targetCropId) targetCropId = estimate.cropId;
      if (!targetCategoryId) targetCategoryId = estimate.categoryId;
      cropName = estimate.cropName;
      if (estimate.cropId !== targetCropId) {
        return { ok: false, errorKey: "farmerPortal.combined.validation.cropMismatch" };
      }
      seenFarms.add(estimate.farmId);
      const quantity = Number(contribution.quantity);
      const unit = FARMER_QUANTITY_UNITS.includes(contribution.unit)
        ? contribution.unit
        : estimate.unit;
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return { ok: false, errorKey: "farmerPortal.estimation.validation.totalInvalid" };
      }
      const quantityKg = convertToKg(quantity, unit);
      const metrics = await computeEstimateMetrics(estimate, accountId);
      if (quantityKg - metrics.unallocatedCapacityKg > 0.01) {
        return { ok: false, errorKey: "farmerPortal.combined.validation.exceedsAvailable" };
      }
      const sourceTotalKg =
        metrics.actualHarvestedKg > 0 ? metrics.actualHarvestedKg : metrics.estimatedTotalKg;
      const ratio = sourceTotalKg > 0 ? Math.min(1, quantityKg / sourceTotalKg) : 1;
      const sourceGrades =
        metrics.actualHarvestedKg > 0 ? estimate.actualGrades : estimate.estimatedGrades;
      const gradeBreakdown = (sourceGrades ?? [])
        .filter((grade) => Number(grade.quantity) > 0)
        .map((grade) => {
          const gradeKg =
            Math.round((convertToKg(grade.quantity, estimate.unit) || 0) * ratio * 1000) / 1000;
          gradeTotalsKg[grade.gradeId] =
            Math.round(((gradeTotalsKg[grade.gradeId] ?? 0) + gradeKg) * 1000) / 1000;
          return { gradeId: grade.gradeId, quantityKg: gradeKg };
        });
      combinedEstimatedKg =
        Math.round((combinedEstimatedKg + quantityKg) * 1000) / 1000;
      if (metrics.actualHarvestedKg > 0) {
        combinedActualKg =
          Math.round(
            (combinedActualKg + Math.min(quantityKg, metrics.confirmedAvailableKg)) * 1000,
          ) / 1000;
      }
      if (estimate.expectedHarvestDate) harvestDates.push(estimate.expectedHarvestDate);
      const farm = await getFarmById(accountId, estimate.farmId);
      normalized.push({
        farmId: estimate.farmId,
        farmName: farm?.name ?? estimate.farmSnapshot?.name ?? "",
        farmLocation: farm?.location ?? estimate.farmSnapshot?.location ?? {},
        estimateId: estimate.id,
        quantity,
        unit,
        quantityKg,
        isActualStock: metrics.actualHarvestedKg > 0,
        expectedHarvestDate: estimate.expectedHarvestDate,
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
    const hasAnyActual = normalized.some((item) => item.isActualStock);
    const allActual = normalized.every((item) => item.isActualStock);
    const ui = {
      categoryId: targetCategoryId,
      cropId: targetCropId,
      cropName,
      displayUnit,
      contributions: normalized,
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
      visibility:
        input?.visibility === "publish_now" ? "publish_now" : "private_until_harvest",
      harvestStatus: allActual
        ? "harvested"
        : hasAnyActual
          ? "partially_harvested"
          : "estimated",
      listingStatus: "active",
      notes: String(input?.notes ?? "").trim(),
    };
    const row = await createBusinessResource("combined", toCombinedPayload(ui));
    try {
      for (const contribution of normalized) {
        await createBusinessResource(
          "combined_contributions",
          toContributionPayload(row.id, contribution),
        );
      }
    } catch (error) {
      await deleteBusinessResource("combined", row.id).catch(() => {});
      throw error;
    }
    return { ok: true, listing: toUiCombined(row, await listBusinessResource("combined_contributions").then((items) =>
      items.filter((item) => item.combined_listing_id === row.id),
    )) };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function syncCombinedListingsActuals(accountId) {
  const result = await getCombinedListingsForAccount(accountId);
  if (!result.ok) return;
  for (const listing of result.listings) {
    if (listing.listingStatus === "closed") continue;
    let totalActualKg = 0;
    let anyActual = false;
    let allActual = true;
    const updatedContributions = [];
    for (const contribution of listing.contributions ?? []) {
      const estimate = await getEstimateById(accountId, contribution.estimateId);
      if (!estimate) {
        allActual = false;
        updatedContributions.push(contribution);
        continue;
      }
      const actualKg = convertToKg(estimate.actualHarvestedQuantity, estimate.unit) || 0;
      if (actualKg > 0) {
        anyActual = true;
        totalActualKg += Math.min(contribution.quantityKg, actualKg);
      } else {
        allActual = false;
      }
      updatedContributions.push({ ...contribution, isActualStock: actualKg > 0 });
    }
    const rounded = Math.round(totalActualKg * 1000) / 1000;
    if (rounded !== listing.totalActualKg) {
      const updated = {
        ...listing,
        contributions: updatedContributions,
        totalActualKg: rounded,
        totalActualQuantity: convertFromKg(rounded, listing.displayUnit || "kg"),
        harvestStatus: allActual
          ? "harvested"
          : anyActual
            ? "partially_harvested"
            : "estimated",
        updatedAt: new Date().toISOString(),
      };
      await updateBusinessResource("combined", listing.id, toCombinedPayload(updated));
    }
  }
}

export async function updateCombinedListingStatus(accountId, combinedId, newStatus) {
  if (!LISTING_STATUSES.includes(newStatus)) {
    return { ok: false, errorKey: "validation.fixErrors" };
  }
  try {
    const result = await getCombinedListingsForAccount(accountId);
    const existing = result.ok
      ? result.listings.find((listing) => listing.id === combinedId)
      : null;
    if (!existing) return { ok: false, errorKey: "farmerPortal.errors.combinedNotFound" };
    const updated = { ...existing, listingStatus: newStatus, updatedAt: new Date().toISOString() };
    const row = await updateBusinessResource("combined", combinedId, toCombinedPayload(updated));
    return { ok: true, listing: { ...updated, id: row.id } };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function removeContributionFromCombined(accountId, combinedId, estimateId) {
  try {
    const result = await getCombinedListingsForAccount(accountId);
    const target = result.ok
      ? result.listings.find((listing) => listing.id === combinedId)
      : null;
    if (!target) return { ok: false, errorKey: "farmerPortal.errors.combinedNotFound" };
    const remaining = (target.contributions ?? []).filter(
      (contribution) => contribution.estimateId !== estimateId,
    );
    if (new Set(remaining.map((item) => item.farmId)).size < 2) {
      return { ok: false, errorKey: "farmerPortal.combined.validation.minTwoFarms" };
    }
    const rows = await listBusinessResource("combined_contributions");
    const contributionRow = rows.find(
      (item) => item.combined_listing_id === combinedId && item.estimate_id === estimateId,
    );
    if (contributionRow) {
      await deleteBusinessResource("combined_contributions", contributionRow.id);
    }
    let totalEstimatedKg = 0;
    let totalActualKg = 0;
    const gradeTotalsKg = {};
    for (const contribution of remaining) {
      totalEstimatedKg += contribution.quantityKg;
      if (contribution.isActualStock) totalActualKg += contribution.quantityKg;
      for (const grade of contribution.gradeBreakdown ?? []) {
        gradeTotalsKg[grade.gradeId] =
          Math.round(((gradeTotalsKg[grade.gradeId] ?? 0) + grade.quantityKg) * 1000) / 1000;
      }
    }
    const updated = {
      ...target,
      contributions: remaining,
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
    const row = await updateBusinessResource("combined", combinedId, toCombinedPayload(updated));
    return { ok: true, listing: { ...updated, id: row.id } };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function deleteCombinedListing(accountId, combinedId) {
  if ((await getReservedBuyerKgForListing(combinedId)) > 0) {
    return { ok: false, errorKey: "sellerOffers.hasActiveBuyerCommitment" };
  }
  try {
    await deleteBusinessResource("combined", combinedId);
    return { ok: true };
  } catch (error) {
    return apiErrorResult(error);
  }
}
