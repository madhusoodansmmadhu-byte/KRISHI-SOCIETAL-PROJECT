/**
 * Demo storage service for Buyer Portal purchase requests, negotiations,
 * in-app notifications, and browse filter preferences.
 *
 * LIMITATION: Browser-local demo storage via localStorage only; not shared across devices
 * or backed by a database transaction lock.
 */

import { isStorageAvailable } from "../../shared/js/onboarding/storage.js";

export const BUYER_STORAGE_KEYS = Object.freeze({
  requests: "krishiconnect_purchase_requests",
  notifications: "krishiconnect_buyer_notifications",
  filterState: "krishiconnect_buyer_filter_state",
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
    const valid = parsed.filter((x) => x && typeof x === "object" && typeof x.id === "string");
    if (valid.length !== parsed.length) {
      window.localStorage.setItem(key, JSON.stringify(valid));
      return { ok: true, data: valid, corrupted: true };
    }
    return { ok: true, data: valid, corrupted: false };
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

/* ---------------- Purchase Requests & Orders ---------------- */

export function getAllPurchaseRequests() {
  return readArray(BUYER_STORAGE_KEYS.requests);
}

export function getRequestsForBuyer(buyerId) {
  const state = readArray(BUYER_STORAGE_KEYS.requests);
  if (!state.ok) return { ok: false, requests: [], errorKey: state.errorKey };
  const own = state.data
    .filter((r) => r.buyerId === buyerId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, requests: own, corrupted: state.corrupted };
}

export function getRequestsForSeller(sellerId) {
  const state = readArray(BUYER_STORAGE_KEYS.requests);
  if (!state.ok) return { ok: false, requests: [], errorKey: state.errorKey };
  const own = state.data
    .filter((r) => r.sellerId === sellerId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, requests: own, corrupted: state.corrupted };
}

export function getPurchaseRequestById(requestId) {
  const state = readArray(BUYER_STORAGE_KEYS.requests);
  if (!state.ok) return null;
  return state.data.find((r) => r.id === requestId) ?? null;
}

export function saveAllPurchaseRequests(requests) {
  return writeArray(BUYER_STORAGE_KEYS.requests, requests);
}

/**
 * Sum reserved/committed kg for a given listing ID across active committed requests.
 * Excludes an optional `excludeRequestId` (useful when checking re-acceptance/confirmation).
 */
export function getReservedBuyerKgForListing(listingId, excludeRequestId = null) {
  if (!listingId) return 0;
  const state = readArray(BUYER_STORAGE_KEYS.requests);
  if (!state.ok) return 0;
  let totalKg = 0;
  for (const req of state.data) {
    if (req.listingId !== listingId || req.id === excludeRequestId) continue;
    if (
      req.stockReserved === true &&
      ["accepted", "confirmed", "completed"].includes(req.status)
    ) {
      totalKg += Number(req.agreedQuantityKg || req.requestedQuantityKg || 0);
    }
  }
  return Math.round(totalKg * 1000) / 1000;
}

/* ---------------- Notifications (Per User, Deduplicated) ---------------- */

export function getNotificationsForUser(userId) {
  const state = readArray(BUYER_STORAGE_KEYS.notifications);
  if (!state.ok) return { ok: false, notifications: [], errorKey: state.errorKey };
  const own = state.data
    .filter((n) => n.userId === userId)
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  return { ok: true, notifications: own };
}

export function getUnreadNotificationCount(userId) {
  const res = getNotificationsForUser(userId);
  if (!res.ok) return 0;
  return res.notifications.filter((n) => !n.read).length;
}

export function addNotificationIfUnique(notificationInput) {
  const state = readArray(BUYER_STORAGE_KEYS.notifications);
  if (!state.ok) return { ok: false };

  if (
    notificationInput.eventKey &&
    state.data.some(
      (n) =>
        n.userId === notificationInput.userId &&
        n.eventKey === notificationInput.eventKey,
    )
  ) {
    return { ok: true, duplicate: true };
  }

  const entry = {
    id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId: notificationInput.userId,
    type: notificationInput.type,
    titleKey: notificationInput.titleKey,
    bodyKey: notificationInput.bodyKey,
    params: notificationInput.params ?? {},
    linkUrl: notificationInput.linkUrl ?? "",
    refId: notificationInput.refId ?? "",
    eventKey: notificationInput.eventKey ?? "",
    read: false,
    createdAt: new Date().toISOString(),
  };

  const writeRes = writeArray(BUYER_STORAGE_KEYS.notifications, [entry, ...state.data]);
  return writeRes.ok ? { ok: true, notification: entry } : { ok: false };
}

export function markNotificationRead(userId, notificationId) {
  const state = readArray(BUYER_STORAGE_KEYS.notifications);
  if (!state.ok) return false;
  const next = state.data.map((n) =>
    n.userId === userId && n.id === notificationId ? { ...n, read: true } : n,
  );
  return writeArray(BUYER_STORAGE_KEYS.notifications, next).ok;
}

export function markAllNotificationsRead(userId) {
  const state = readArray(BUYER_STORAGE_KEYS.notifications);
  if (!state.ok) return false;
  const next = state.data.map((n) =>
    n.userId === userId ? { ...n, read: true } : n,
  );
  return writeArray(BUYER_STORAGE_KEYS.notifications, next).ok;
}

/* ---------------- Filter State ---------------- */

export function getSavedBuyerFilters(buyerId, scope) {
  if (!buyerId || !isStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(BUYER_STORAGE_KEYS.filterState);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.[buyerId]?.[scope] ?? null;
  } catch {
    return null;
  }
}

export function saveBuyerFilters(buyerId, scope, filters) {
  if (!buyerId || !isStorageAvailable()) return;
  try {
    const raw = window.localStorage.getItem(BUYER_STORAGE_KEYS.filterState);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed[buyerId]) parsed[buyerId] = {};
    parsed[buyerId][scope] = filters;
    window.localStorage.setItem(BUYER_STORAGE_KEYS.filterState, JSON.stringify(parsed));
  } catch {
    // Ignore filter persistence errors
  }
}
