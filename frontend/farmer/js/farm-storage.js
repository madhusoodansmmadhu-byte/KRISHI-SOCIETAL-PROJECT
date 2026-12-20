/**
 * Farm & media demo persistence for the Farmer Portal.
 * Uses isolated localStorage key `krishiconnect_farmer_farms` and
 * separate IndexedDB database `KrishiConnectFarmerMediaDB` (`farmerImages`).
 */

import { isStorageAvailable } from "../../shared/js/onboarding/storage.js";
import { validateFarmInput } from "./farmer-catalogue.js";

export const FARMER_FARM_STORAGE_KEY = "krishiconnect_farmer_farms";
export const FARMER_MEDIA_DB_NAME = "KrishiConnectFarmerMediaDB";
export const FARMER_MEDIA_DB_VERSION = 1;
export const FARMER_IMAGE_STORE = "farmerImages";

function readFarmsState() {
  if (!isStorageAvailable()) {
    return { ok: false, farms: [], corrupted: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    const raw = window.localStorage.getItem(FARMER_FARM_STORAGE_KEY);
    if (!raw) {
      return { ok: true, farms: [], corrupted: false };
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      window.localStorage.setItem(FARMER_FARM_STORAGE_KEY, "[]");
      return { ok: true, farms: [], corrupted: true };
    }
    const valid = parsed.filter(
      (f) => f && typeof f === "object" && typeof f.id === "string" && typeof f.accountId === "string",
    );
    const corrupted = valid.length !== parsed.length;
    if (corrupted) {
      window.localStorage.setItem(FARMER_FARM_STORAGE_KEY, JSON.stringify(valid));
    }
    return { ok: true, farms: valid, corrupted };
  } catch {
    try {
      window.localStorage.setItem(FARMER_FARM_STORAGE_KEY, "[]");
    } catch {
      // Ignore
    }
    return { ok: true, farms: [], corrupted: true };
  }
}

function writeAllFarms(farms) {
  if (!isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    window.localStorage.setItem(FARMER_FARM_STORAGE_KEY, JSON.stringify(farms));
    return { ok: true };
  } catch (error) {
    const isQuota = error?.name === "QuotaExceededError" || error?.code === 22;
    return {
      ok: false,
      errorKey: isQuota ? "farmerPortal.errors.storageQuota" : "errors.storageUnavailable",
    };
  }
}

/* ---------------- IndexedDB Media Store (Farmer Portal Only) ---------------- */

function openFarmerMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("INDEXEDDB_UNAVAILABLE"));
      return;
    }
    const request = window.indexedDB.open(FARMER_MEDIA_DB_NAME, FARMER_MEDIA_DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(FARMER_IMAGE_STORE)) {
        db.createObjectStore(FARMER_IMAGE_STORE, { keyPath: "imageId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("INDEXEDDB_OPEN_FAILED"));
  });
}

export async function saveFarmerImageBlob(blob, meta = {}) {
  if (!blob) {
    return { ok: false, errorKey: "sellProduce.errors.noImageSelected" };
  }
  const imageId = `fimg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let db;
  try {
    db = await openFarmerMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(FARMER_IMAGE_STORE, "readwrite");
      tx.objectStore(FARMER_IMAGE_STORE).put({
        imageId,
        blob,
        mimeType: meta.mimeType ?? blob.type ?? "image/jpeg",
        fileName: meta.fileName ?? "farmer-photo.jpg",
        size: meta.size ?? blob.size ?? 0,
        createdAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("INDEXEDDB_WRITE_FAILED"));
      tx.onabort = () => reject(tx.error ?? new Error("INDEXEDDB_ABORTED"));
    });
    return { ok: true, imageId };
  } catch (error) {
    const isQuota = error?.name === "QuotaExceededError";
    return {
      ok: false,
      errorKey: isQuota ? "produceErrors.imageQuota" : "produceErrors.indexedDbFailed",
    };
  } finally {
    db?.close();
  }
}

export async function getFarmerImageRecord(imageId) {
  if (!imageId) return { ok: true, record: null, missing: true };
  let db;
  try {
    db = await openFarmerMediaDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(FARMER_IMAGE_STORE, "readonly");
      const req = tx.objectStore(FARMER_IMAGE_STORE).get(imageId);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error ?? new Error("INDEXEDDB_READ_FAILED"));
    });
    if (!record || !record.blob) {
      return { ok: true, record: null, missing: true };
    }
    return { ok: true, record, missing: false };
  } catch {
    return { ok: false, errorKey: "produceErrors.indexedDbFailed" };
  } finally {
    db?.close();
  }
}

export async function deleteFarmerImageBlob(imageId) {
  if (!imageId) return true;
  let db;
  try {
    db = await openFarmerMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(FARMER_IMAGE_STORE, "readwrite");
      tx.objectStore(FARMER_IMAGE_STORE).delete(imageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function createFarmerImageObjectUrl(imageId) {
  const res = await getFarmerImageRecord(imageId);
  if (!res.ok) return { ok: false, url: null };
  if (res.missing || !res.record?.blob) return { ok: true, url: null, missing: true };
  return { ok: true, url: URL.createObjectURL(res.record.blob), missing: false };
}

/* ---------------- Farm CRUD (Account-Isolated) ---------------- */

export function getFarmsForAccount(accountId) {
  const state = readFarmsState();
  if (!state.ok) return state;
  const own = state.farms
    .filter((f) => f.accountId === accountId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, farms: own, corrupted: state.corrupted };
}

export function getFarmById(accountId, farmId) {
  if (!accountId || !farmId) return null;
  const state = getFarmsForAccount(accountId);
  return state.farms.find((f) => f.id === farmId) ?? null;
}

function parseCoord(val) {
  if (val === null || val === undefined || String(val).trim() === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function createFarm(accountId, input) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  const check = validateFarmInput(input);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  }
  const state = readFarmsState();
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const now = new Date().toISOString();
  const farmNumber = state.farms.filter((f) => f.accountId === accountId).length + 1;
  const farmCode = String(input.farmCode ?? "").trim() || `FARM-${String(farmNumber).padStart(3, "0")}`;

  const newFarm = {
    id: `farm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    accountId,
    farmCode,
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
    areaUnit: input.areaUnit,
    managementType: input.managementType,
    crops: [...new Set(input.crops)],
    season: input.season ?? "kharif",
    sowingDate: input.sowingDate ?? "",
    expectedHarvestDate: input.expectedHarvestDate ?? "",
    imageId: input.imageId ?? null,
    notes: String(input.notes ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  };

  const writeRes = writeAllFarms([newFarm, ...state.farms]);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true, farm: newFarm };
}

export function updateFarm(accountId, farmId, input) {
  if (!accountId || !farmId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  const check = validateFarmInput(input);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  }
  const state = readFarmsState();
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.farms.findIndex((f) => f.id === farmId && f.accountId === accountId);
  if (idx === -1) {
    return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
  }

  const existing = state.farms[idx];
  const updated = {
    ...existing,
    farmCode: String(input.farmCode ?? existing.farmCode).trim() || existing.farmCode,
    name: String(input.name).trim(),
    location: {
      village: String(input.location?.village ?? "").trim(),
      taluk: String(input.location?.taluk ?? "").trim(),
      district: String(input.location?.district ?? "").trim(),
      state: String(input.location?.state ?? "").trim(),
      pinCode: String(input.location?.pinCode ?? "").trim(),
      lat:
        input.location && Object.prototype.hasOwnProperty.call(input.location, "lat")
          ? parseCoord(input.location.lat)
          : parseCoord(existing.location?.lat),
      lng:
        input.location && Object.prototype.hasOwnProperty.call(input.location, "lng")
          ? parseCoord(input.location.lng)
          : parseCoord(existing.location?.lng),
      gpsConfirmedAt:
        input.location && Object.prototype.hasOwnProperty.call(input.location, "gpsConfirmedAt")
          ? String(input.location.gpsConfirmedAt ?? "")
          : (existing.location?.gpsConfirmedAt ?? ""),
    },
    area: Number(input.area),
    areaUnit: input.areaUnit,
    managementType: input.managementType,
    crops: [...new Set(input.crops)],
    season: input.season ?? existing.season,
    sowingDate: input.sowingDate ?? "",
    expectedHarvestDate: input.expectedHarvestDate ?? "",
    imageId: input.imageId !== undefined ? input.imageId : existing.imageId,
    notes: String(input.notes ?? "").trim(),
    updatedAt: new Date().toISOString(),
  };

  const nextFarms = [...state.farms];
  nextFarms[idx] = updated;
  const writeRes = writeAllFarms(nextFarms);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };
  return { ok: true, farm: updated };
}

/**
 * Safely delete a farm only if no active produce estimates or commitments depend on it.
 * Historical/completed listings retain their embedded `farmSnapshot`.
 */
export async function deleteFarmSafely(accountId, farmId, dependentCheckFn) {
  const state = readFarmsState();
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const target = state.farms.find((f) => f.id === farmId && f.accountId === accountId);
  if (!target) {
    return { ok: false, errorKey: "farmerPortal.farms.errors.notFound" };
  }

  if (typeof dependentCheckFn === "function" && dependentCheckFn(farmId)) {
    return { ok: false, errorKey: "farmerPortal.farms.errors.hasActiveDependencies" };
  }

  const remaining = state.farms.filter((f) => !(f.id === farmId && f.accountId === accountId));
  const writeRes = writeAllFarms(remaining);
  if (!writeRes.ok) return { ok: false, errorKey: writeRes.errorKey };

  if (target.imageId) {
    await deleteFarmerImageBlob(target.imageId);
  }
  return { ok: true };
}
