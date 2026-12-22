/**
 * Farmer farm and image persistence through the existing Supabase business APIs.
 */

import { apiRequest, apiUploadFormData } from "../../shared/js/services/api-client.js";
import {
  createBusinessResource,
  deleteBusinessResource,
  listBusinessResource,
  updateBusinessResource,
} from "../../shared/js/services/supabase-data.js";
import { validateFarmInput } from "./farmer-catalogue.js";

function toUiFarm(row) {
  if (!row) return null;
  return {
    id: row.id,
    accountId: row.owner_profile_id,
    farmCode: row.farm_code,
    name: row.name,
    location: row.location ?? {},
    area: row.area,
    areaUnit: row.area_unit,
    managementType: row.management_type,
    crops: row.crops ?? [],
    season: row.season ?? "kharif",
    sowingDate: row.sowing_date ?? "",
    expectedHarvestDate: row.expected_harvest_date ?? "",
    imageId: row.image_id ?? null,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseCoord(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toFarmPayload(input) {
  return {
    farm_code: String(input.farmCode ?? "").trim(),
    name: String(input.name).trim(),
    location: {
      village: String(input.location?.village ?? "").trim(),
      taluk: String(input.location?.taluk ?? "").trim(),
      district: String(input.location?.district ?? "").trim(),
      state: String(input.location?.state ?? "").trim(),
      pinCode: String(input.location?.pinCode ?? "").trim(),
      lat: parseCoord(input.location?.lat),
      lng: parseCoord(input.location?.lng),
      gpsConfirmedAt: input.location?.gpsConfirmedAt ? String(input.location.gpsConfirmedAt) : "",
    },
    area: Number(input.area),
    area_unit: input.areaUnit,
    management_type: input.managementType,
    crops: [...new Set(input.crops ?? [])],
    season: input.season ?? "kharif",
    sowing_date: input.sowingDate || null,
    expected_harvest_date: input.expectedHarvestDate || null,
    image_id: input.imageId ?? null,
    notes: String(input.notes ?? "").trim(),
  };
}

function apiErrorResult(error, fallbackKey = "errors.backendUnavailable") {
  if (error?.status === 401) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  return { ok: false, errorKey: fallbackKey };
}

export async function saveFarmerImageBlob(blob, meta = {}) {
  if (!blob) {
    return { ok: false, errorKey: "sellProduce.errors.noImageSelected" };
  }
  if (!meta.farmId) {
    return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
  }

  const formData = new FormData();
  formData.append("image", blob, meta.fileName ?? "farmer-photo.jpg");
  formData.append("kind", "farmer");
  formData.append("legacyId", `fimg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  formData.append("farmId", meta.farmId);
  if (meta.estimateId) formData.append("estimateId", meta.estimateId);

  try {
    const result = await apiUploadFormData("/business/images", formData);
    return { ok: true, imageId: result.data.id };
  } catch (error) {
    return apiErrorResult(error, "produceErrors.imageStorageFailed");
  }
}

export async function getFarmerImageRecord(imageId) {
  if (!imageId) return { ok: true, record: null, missing: true };
  try {
    const result = await apiRequest(`/business/images/${encodeURIComponent(imageId)}/signed-url`);
    const response = await fetch(result.data.signedUrl);
    if (!response.ok) throw new Error("IMAGE_FETCH_FAILED");
    const blob = await response.blob();
    return {
      ok: true,
      record: {
        imageId,
        blob,
        mimeType: blob.type,
        fileName: "farmer-photo",
        size: blob.size,
      },
      missing: false,
    };
  } catch (error) {
    if (error?.status === 404) return { ok: true, record: null, missing: true };
    return { ok: false, errorKey: "produceErrors.imageStorageFailed" };
  }
}

export async function deleteFarmerImageBlob(imageId) {
  if (!imageId) return true;
  try {
    await apiRequest(`/business/images/${encodeURIComponent(imageId)}`, { method: "DELETE" });
    return true;
  } catch {
    return false;
  }
}

export async function createFarmerImageObjectUrl(imageId) {
  const result = await getFarmerImageRecord(imageId);
  if (!result.ok) return { ok: false, url: null };
  if (result.missing || !result.record?.blob) return { ok: true, url: null, missing: true };
  return { ok: true, url: URL.createObjectURL(result.record.blob), missing: false };
}

export async function getFarmsForAccount(accountId) {
  try {
    const rows = await listBusinessResource("farms");
    const own = rows
      .filter((row) => row.owner_profile_id === accountId)
      .map(toUiFarm)
      .sort((a, b) =>
        String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")),
      );
    return { ok: true, farms: own, corrupted: false };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function getFarmById(accountId, farmId) {
  if (!accountId || !farmId) return null;
  const result = await getFarmsForAccount(accountId);
  return result.ok ? result.farms.find((farm) => farm.id === farmId) ?? null : null;
}

export async function createFarm(accountId, input) {
  if (!accountId) return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  const check = validateFarmInput(input);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  }

  try {
    const existing = await getFarmsForAccount(accountId);
    const farmNumber = existing.ok ? existing.farms.length + 1 : 1;
    const payload = toFarmPayload(input);
    if (!payload.farm_code) {
      payload.farm_code = `FARM-${String(farmNumber).padStart(3, "0")}`;
    }
    const row = await createBusinessResource("farms", payload);
    return { ok: true, farm: toUiFarm(row) };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function updateFarm(accountId, farmId, input) {
  if (!accountId || !farmId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  const check = validateFarmInput(input);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  }

  try {
    const existing = await getFarmById(accountId, farmId);
    if (!existing) return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
    const payload = toFarmPayload({
      ...input,
      farmCode: String(input.farmCode ?? existing.farmCode).trim() || existing.farmCode,
      imageId: input.imageId !== undefined ? input.imageId : existing.imageId,
    });
    const row = await updateBusinessResource("farms", farmId, payload);
    return { ok: true, farm: toUiFarm(row) };
  } catch (error) {
    return apiErrorResult(error);
  }
}

export async function deleteFarmSafely(accountId, farmId, dependentCheckFn) {
  try {
    const target = await getFarmById(accountId, farmId);
    if (!target) return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
    if (typeof dependentCheckFn === "function" && (await dependentCheckFn(farmId))) {
      return { ok: false, errorKey: "farmerPortal.farms.errors.hasActiveDependencies" };
    }
    await deleteBusinessResource("farms", farmId);
    if (target.imageId) await deleteFarmerImageBlob(target.imageId);
    return { ok: true };
  } catch (error) {
    return apiErrorResult(error);
  }
}
