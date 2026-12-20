/**
 * Demo storage service for Small Farmer produce listings and images.
 * - Listing metadata & drafts: browser localStorage (no Base64 image blobs).
 * - Image binary blobs: browser IndexedDB (`KrishiConnectProduceDB` / `produceImages`).
 *
 * LIMITATION: Browser-local demonstration persistence only; not shared across devices
 * and not a production database.
 */

import { isStorageAvailable } from "../../shared/js/onboarding/storage.js";
import { getReservedBuyerKgForListing } from "../../buyer/js/buyer-storage.js";
import { validateProduceItemDetails } from "./produce-catalogue.js";

export const PRODUCE_STORAGE_KEYS = Object.freeze({
  listings: "krishiconnect_small_farmer_produce",
  draft: "krishiconnect_sell_produce_draft",
});

export const PRODUCE_DB_NAME = "KrishiConnectProduceDB";
export const PRODUCE_DB_VERSION = 1;
export const PRODUCE_IMAGE_STORE = "produceImages";

function readListingsState() {
  if (!isStorageAvailable()) {
    return { ok: false, listings: [], corrupted: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    const raw = window.localStorage.getItem(PRODUCE_STORAGE_KEYS.listings);
    if (!raw) {
      return { ok: true, listings: [], corrupted: false };
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      window.localStorage.setItem(PRODUCE_STORAGE_KEYS.listings, "[]");
      return { ok: true, listings: [], corrupted: true };
    }
    const validListings = parsed.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.accountId === "string" &&
        typeof item.category_id === "string",
    );
    const corrupted = validListings.length !== parsed.length;
    if (corrupted) {
      window.localStorage.setItem(
        PRODUCE_STORAGE_KEYS.listings,
        JSON.stringify(validListings),
      );
    }
    return { ok: true, listings: validListings, corrupted };
  } catch {
    try {
      window.localStorage.setItem(PRODUCE_STORAGE_KEYS.listings, "[]");
    } catch {
      // Ignore
    }
    return { ok: true, listings: [], corrupted: true };
  }
}

function writeAllListings(listings) {
  if (!isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    window.localStorage.setItem(PRODUCE_STORAGE_KEYS.listings, JSON.stringify(listings));
    return { ok: true };
  } catch (error) {
    const isQuota =
      error?.name === "QuotaExceededError" ||
      error?.code === 22 ||
      error?.code === 1014;
    return {
      ok: false,
      errorKey: isQuota ? "produceErrors.storageQuota" : "errors.storageUnavailable",
    };
  }
}

/* ---------------- IndexedDB Blob Store ---------------- */

function openProduceDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("INDEXEDDB_UNAVAILABLE"));
      return;
    }
    const request = window.indexedDB.open(PRODUCE_DB_NAME, PRODUCE_DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(PRODUCE_IMAGE_STORE)) {
        db.createObjectStore(PRODUCE_IMAGE_STORE, { keyPath: "imageId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("INDEXEDDB_OPEN_FAILED"));
  });
}

/**
 * Persist an image Blob in IndexedDB under a unique `imageId`.
 * @param {Blob} blob
 * @param {{ fileName?: string, mimeType?: string, size?: number }} [meta]
 * @returns {Promise<{ ok: boolean, imageId?: string, errorKey?: string }>}
 */
export async function saveProduceImageBlob(blob, meta = {}) {
  if (!blob) {
    return { ok: false, errorKey: "sellProduce.errors.noImageSelected" };
  }
  const imageId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let db;
  try {
    db = await openProduceDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PRODUCE_IMAGE_STORE, "readwrite");
      const store = tx.objectStore(PRODUCE_IMAGE_STORE);
      store.put({
        imageId,
        blob,
        mimeType: meta.mimeType ?? blob.type ?? "image/jpeg",
        fileName: meta.fileName ?? "produce.jpg",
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

/**
 * Read an image record from IndexedDB by `imageId`.
 * @param {string} imageId
 * @returns {Promise<{ ok: boolean, record?: object, missing?: boolean, errorKey?: string }>}
 */
export async function getProduceImageRecord(imageId) {
  if (!imageId) {
    return { ok: true, record: null, missing: true };
  }
  let db;
  try {
    db = await openProduceDatabase();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(PRODUCE_IMAGE_STORE, "readonly");
      const store = tx.objectStore(PRODUCE_IMAGE_STORE);
      const req = store.get(imageId);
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

/**
 * Delete an image blob from IndexedDB by `imageId`.
 * @param {string} imageId
 * @returns {Promise<boolean>}
 */
export async function deleteProduceImageBlob(imageId) {
  if (!imageId) {
    return true;
  }
  let db;
  try {
    db = await openProduceDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PRODUCE_IMAGE_STORE, "readwrite");
      const store = tx.objectStore(PRODUCE_IMAGE_STORE);
      store.delete(imageId);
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

/**
 * Create an object URL for an image stored in IndexedDB.
 * Caller must revoke the URL when done (`URL.revokeObjectURL(url)`).
 * @param {string} imageId
 * @returns {Promise<{ ok: boolean, url: string|null, missing?: boolean }>}
 */
export async function createStoredImageObjectUrl(imageId) {
  const res = await getProduceImageRecord(imageId);
  if (!res.ok) {
    return { ok: false, url: null };
  }
  if (res.missing || !res.record?.blob) {
    return { ok: true, url: null, missing: true };
  }
  return {
    ok: true,
    url: URL.createObjectURL(res.record.blob),
    missing: false,
  };
}

function isImageIdReferencedByListings(imageId, excludeListingIds = []) {
  if (!imageId) return false;
  const { listings } = readListingsState();
  return listings.some(
    (item) => item.imageId === imageId && !excludeListingIds.includes(item.id),
  );
}

/* ---------------- Draft Management ---------------- */

export function getSellProduceDraft(accountId) {
  if (!accountId || !isStorageAvailable()) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(PRODUCE_STORAGE_KEYS.draft);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.accountId !== accountId) {
      return null;
    }
    if (!Array.isArray(parsed.items)) {
      parsed.items = [];
    }
    return parsed;
  } catch {
    try {
      window.localStorage.removeItem(PRODUCE_STORAGE_KEYS.draft);
    } catch {
      // Ignore
    }
    return null;
  }
}

export function saveSellProduceDraft(accountId, draft) {
  if (!accountId || !isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
  try {
    const payload = {
      ...draft,
      accountId,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(PRODUCE_STORAGE_KEYS.draft, JSON.stringify(payload));
    return { ok: true, draft: payload };
  } catch (error) {
    const isQuota = error?.name === "QuotaExceededError";
    return {
      ok: false,
      errorKey: isQuota ? "produceErrors.storageQuota" : "errors.storageUnavailable",
    };
  }
}

export async function clearSellProduceDraft(accountId, { removeUnreferencedImage = true } = {}) {
  const existing = getSellProduceDraft(accountId);
  if (isStorageAvailable()) {
    try {
      window.localStorage.removeItem(PRODUCE_STORAGE_KEYS.draft);
    } catch {
      // Ignore
    }
  }
  if (
    removeUnreferencedImage &&
    existing?.imageId &&
    !isImageIdReferencedByListings(existing.imageId)
  ) {
    await deleteProduceImageBlob(existing.imageId);
  }
}

/* ---------------- Listing CRUD (Account-Isolated) ---------------- */

export function getListingsForAccount(accountId) {
  const state = readListingsState();
  if (!state.ok) {
    return state;
  }
  const own = state.listings
    .filter((item) => item.accountId === accountId)
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  return {
    ok: true,
    listings: own,
    corrupted: state.corrupted,
  };
}

export function getListingById(accountId, listingId) {
  if (!accountId || !listingId) return null;
  const state = getListingsForAccount(accountId);
  return state.listings.find((item) => item.id === listingId) ?? null;
}

/**
 * Validate and persist confirmed produce items as `active` listings.
 * Verifies IndexedDB image presence whenever `imageId` is attached to items,
 * preventing active listings with broken required image references.
 *
 * @param {{ accountId: string, items: Array<object>, imageId?: string|null }} params
 * @returns {Promise<{ ok: boolean, created?: Array<object>, errorKey?: string }>}
 */
export async function submitProduceListings({ accountId, items, imageId = null }) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, errorKey: "produceErrors.noItemsToSubmit" };
  }

  for (const item of items) {
    const check = validateProduceItemDetails(item);
    if (!check.valid) {
      return { ok: false, errorKey: "validation.fixErrors" };
    }
  }

  const effectiveImageId = imageId ?? items.find((i) => i.imageId)?.imageId ?? null;
  if (effectiveImageId) {
    const imgCheck = await getProduceImageRecord(effectiveImageId);
    if (!imgCheck.ok || imgCheck.missing) {
      return { ok: false, errorKey: "produceErrors.imageMissingOnSubmit" };
    }
  }

  const state = readListingsState();
  if (!state.ok) {
    return { ok: false, errorKey: state.errorKey };
  }

  const now = new Date().toISOString();
  const created = items.map((item, idx) => ({
    id: `lst_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    accountId,
    category_id: item.category_id,
    crop_id: item.crop_id,
    produce_name: String(item.produce_name ?? "").trim(),
    quantity: Number(item.quantity),
    unit: item.unit,
    grade: item.grade,
    harvestDate: item.harvestDate ? String(item.harvestDate) : "",
    expectedPricePerKg:
      item.expectedPricePerKg !== "" && item.expectedPricePerKg !== null && item.expectedPricePerKg !== undefined
        ? Number(item.expectedPricePerKg)
        : null,
    sellingPreference: item.sellingPreference,
    description: String(item.description ?? "").trim(),
    farmLocation: item.farmLocation && typeof item.farmLocation === "object"
      ? {
          village: String(item.farmLocation.village ?? "").trim(),
          taluk: String(item.farmLocation.taluk ?? "").trim(),
          district: String(item.farmLocation.district ?? "").trim(),
          state: String(item.farmLocation.state ?? "").trim(),
          pinCode: String(item.farmLocation.pinCode ?? "").trim(),
        }
      : null,
    imageId: item.useUploadedImage === false ? null : effectiveImageId,
    source: item.source ?? (effectiveImageId ? "gemini" : "manual"),
    status: "active",
    createdAt: now,
    updatedAt: now,
  }));

  const writeResult = writeAllListings([...created, ...state.listings]);
  if (!writeResult.ok) {
    return { ok: false, errorKey: writeResult.errorKey };
  }

  await clearSellProduceDraft(accountId, { removeUnreferencedImage: false });
  return { ok: true, created };
}

/**
 * Update an existing listing owned by `accountId`.
 * @param {string} accountId
 * @param {string} listingId
 * @param {object} updatedItem
 * @returns {{ ok: boolean, listing?: object, errorKey?: string }}
 */
export function updateProduceListing(accountId, listingId, updatedItem) {
  const check = validateProduceItemDetails(updatedItem);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors" };
  }

  const state = readListingsState();
  if (!state.ok) {
    return { ok: false, errorKey: state.errorKey };
  }

  const idx = state.listings.findIndex(
    (item) => item.id === listingId && item.accountId === accountId,
  );
  if (idx === -1) {
    return { ok: false, errorKey: "produceErrors.listingNotFound" };
  }

  const existing = state.listings[idx];
  const merged = {
    ...existing,
    category_id: updatedItem.category_id,
    crop_id: updatedItem.crop_id,
    produce_name: String(updatedItem.produce_name ?? existing.produce_name).trim(),
    quantity: Number(updatedItem.quantity),
    unit: updatedItem.unit,
    grade: updatedItem.grade,
    harvestDate: updatedItem.harvestDate ? String(updatedItem.harvestDate) : "",
    expectedPricePerKg:
      updatedItem.expectedPricePerKg !== "" &&
      updatedItem.expectedPricePerKg !== null &&
      updatedItem.expectedPricePerKg !== undefined
        ? Number(updatedItem.expectedPricePerKg)
        : null,
    sellingPreference: updatedItem.sellingPreference,
    description: String(updatedItem.description ?? "").trim(),
    farmLocation: updatedItem.farmLocation && typeof updatedItem.farmLocation === "object"
      ? {
          village: String(updatedItem.farmLocation.village ?? "").trim(),
          taluk: String(updatedItem.farmLocation.taluk ?? "").trim(),
          district: String(updatedItem.farmLocation.district ?? "").trim(),
          state: String(updatedItem.farmLocation.state ?? "").trim(),
          pinCode: String(updatedItem.farmLocation.pinCode ?? "").trim(),
        }
      : existing.farmLocation ?? null,
    updatedAt: new Date().toISOString(),
  };

  const nextListings = [...state.listings];
  nextListings[idx] = merged;

  const writeResult = writeAllListings(nextListings);
  if (!writeResult.ok) {
    return { ok: false, errorKey: writeResult.errorKey };
  }

  return { ok: true, listing: merged };
}

/**
 * Delete a listing owned by `accountId` and clean up its IndexedDB image if unreferenced.
 * @param {string} accountId
 * @param {string} listingId
 * @returns {Promise<{ ok: boolean, errorKey?: string }>}
 */
export async function deleteProduceListing(accountId, listingId) {
  const state = readListingsState();
  if (!state.ok) {
    return { ok: false, errorKey: state.errorKey };
  }

  const target = state.listings.find(
    (item) => item.id === listingId && item.accountId === accountId,
  );
  if (!target) {
    return { ok: false, errorKey: "produceErrors.listingNotFound" };
  }

  if (getReservedBuyerKgForListing(target.id) > 0) {
    return { ok: false, errorKey: "sellerOffers.hasActiveBuyerCommitment" };
  }

  const remaining = state.listings.filter(
    (item) => !(item.id === listingId && item.accountId === accountId),
  );
  const writeResult = writeAllListings(remaining);
  if (!writeResult.ok) {
    return { ok: false, errorKey: writeResult.errorKey };
  }

  if (target.imageId) {
    const stillUsedByListing = remaining.some((item) => item.imageId === target.imageId);
    const draft = getSellProduceDraft(accountId);
    const stillUsedByDraft = draft?.imageId === target.imageId;
    if (!stillUsedByListing && !stillUsedByDraft) {
      await deleteProduceImageBlob(target.imageId);
    }
  }

  return { ok: true };
}
