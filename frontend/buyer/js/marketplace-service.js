/**
 * Read-only Marketplace Adapter & Query Engine for the Unified Buyer Portal.
 *
 * Reads seller records across all accounts from:
 * - Small Farmer: `krishiconnect_small_farmer_produce` + `KrishiConnectProduceDB` (`produceImages`)
 * - Farmer: `krishiconnect_farmer_estimates`, `krishiconnect_farmer_combined_listings`,
 *   `krishiconnect_farmer_farms` + `KrishiConnectFarmerMediaDB` (`farmerImages`)
 * - Accounts: `krishiconnect_demo_accounts` (non-sensitive display name only)
 *
 * Original seller records are NEVER modified by buyer browsing operations.
 */

import { isStorageAvailable } from "../../shared/js/onboarding/storage.js";
import { resolveFrontendUrl } from "../../shared/js/onboarding/navigation.js";
import {
  PRODUCE_CATEGORIES,
  findCropById,
  getCategoryDisplayName,
  getCropDisplayName,
} from "../../small-farmer/js/produce-catalogue.js";
import {
  getReservedBuyerKgForListing,
} from "./buyer-storage.js";
import {
  checkBuyerLocationCompleteness,
  evaluateNearbyEligibility,
} from "./location-matcher.js";

const SMALL_FARMER_KEY = "krishiconnect_small_farmer_produce";
const FARMER_ESTIMATES_KEY = "krishiconnect_farmer_estimates";
const FARMER_COMBINED_KEY = "krishiconnect_farmer_combined_listings";
const FARMER_FARMS_KEY = "krishiconnect_farmer_farms";
const DEMO_ACCOUNTS_KEY = "krishiconnect_demo_accounts";

const SF_DB_NAME = "KrishiConnectProduceDB";
const SF_IMAGE_STORE = "produceImages";
const FARMER_DB_NAME = "KrishiConnectFarmerMediaDB";
const FARMER_IMAGE_STORE = "farmerImages";

const NEW_LISTING_WINDOW_MS = 72 * 60 * 60 * 1000; // 72 hours from actual createdAt/updatedAt

const UNIT_KG_FACTOR = Object.freeze({
  kg: 1,
  quintal: 100,
  ton: 1000,
  tonne: 1000,
});

let cachedMultiLangCropTerms = null;

export function convertListingQtyToKg(quantity, unit) {
  const num = Number(quantity);
  const factor = UNIT_KG_FACTOR[String(unit ?? "").toLowerCase()];
  if (!Number.isFinite(num) || !factor) return NaN;
  return Math.round(num * factor * 1000) / 1000;
}

export function convertKgToListingUnit(kg, unit) {
  const num = Number(kg);
  const factor = UNIT_KG_FACTOR[String(unit ?? "").toLowerCase()];
  if (!Number.isFinite(num) || !factor) return NaN;
  return Math.round((num / factor) * 1000) / 1000;
}

function safeReadJsonArray(key) {
  if (!isStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getSellerNameMap() {
  const accounts = safeReadJsonArray(DEMO_ACCOUNTS_KEY);
  const map = new Map();
  for (const acc of accounts) {
    if (acc && typeof acc.id === "string") {
      map.set(acc.id, String(acc.fullName ?? "").trim());
    }
  }
  return map;
}

function isGenuinelyRecent(createdAt, updatedAt) {
  const ts = Date.parse(updatedAt || createdAt || "");
  if (!Number.isFinite(ts)) return false;
  const age = Date.now() - ts;
  return age >= 0 && age <= NEW_LISTING_WINDOW_MS;
}

/**
 * Preload English, Kannada, and Hindi crop translations once so Buyers can search
 * crop names in any of the three languages regardless of current UI language.
 */
export async function ensureMultilingualCropSearchIndex() {
  if (cachedMultiLangCropTerms) return cachedMultiLangCropTerms;
  const index = new Map();
  for (const lang of ["en", "kn", "hi"]) {
    try {
      const url = resolveFrontendUrl(`shared/translations/${lang}.json`);
      const res = await fetch(url, { cache: "force-cache" });
      if (!res.ok) continue;
      const json = await res.json();
      const crops = json?.produce?.crops ?? {};
      for (const [cropId, label] of Object.entries(crops)) {
        const list = index.get(cropId) ?? [];
        list.push(String(label).toLowerCase());
        index.set(cropId, list);
      }
    } catch {
      // Ignore fetch issues in unit tests
    }
  }
  cachedMultiLangCropTerms = index;
  return index;
}

function getCommittedCombinedKgMap(combinedListings) {
  const map = new Map();
  for (const cl of combinedListings) {
    if (!cl || cl.listingStatus === "closed") continue;
    for (const c of cl.contributions ?? []) {
      const kg = convertListingQtyToKg(c.quantity, c.unit) || 0;
      map.set(c.estimateId, Math.round(((map.get(c.estimateId) ?? 0) + kg) * 1000) / 1000);
    }
  }
  return map;
}

/**
 * Read-only image URL loader from Small Farmer or Farmer IndexedDB stores.
 * Returns `{ url: string|null }` without failing if store/record is missing.
 */
export async function loadMarketplaceImageUrl(imageId, imageDbKind) {
  if (!imageId || typeof window === "undefined" || !window.indexedDB) {
    return null;
  }
  const dbName = imageDbKind === "farmer" ? FARMER_DB_NAME : SF_DB_NAME;
  const storeName = imageDbKind === "farmer" ? FARMER_IMAGE_STORE : SF_IMAGE_STORE;

  let db;
  try {
    db = await new Promise((resolve, reject) => {
      const req = window.indexedDB.open(dbName, 1);
      req.onupgradeneeded = (event) => {
        const d = event.target.result;
        if (!d.objectStoreNames.contains(storeName)) {
          d.createObjectStore(storeName, { keyPath: "imageId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!db.objectStoreNames.contains(storeName)) {
      return null;
    }
    const record = await new Promise((resolve) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(imageId);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (!record?.blob) return null;
    return URL.createObjectURL(record.blob);
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/**
 * Fetch all eligible Nearby Produce listings (Small Farmer Portal, <= 50 km).
 * @param {object} buyerAccount
 * @returns {{ buyerLocationStatus: object, listings: Array<object> }}
 */
export function getEligibleNearbyListings(buyerAccount) {
  const buyerLocStatus = checkBuyerLocationCompleteness(buyerAccount?.address);
  const rawListings = safeReadJsonArray(SMALL_FARMER_KEY);
  const sellerNames = getSellerNameMap();

  const eligible = [];

  for (const item of rawListings) {
    if (!item || item.status !== "active") continue;

    const totalKg = convertListingQtyToKg(item.quantity, item.unit);
    if (!Number.isFinite(totalKg) || totalKg <= 0) continue;

    const reservedKg = getReservedBuyerKgForListing(item.id);
    const availableKg = Math.max(0, Math.round((totalKg - reservedKg) * 1000) / 1000);
    if (availableKg <= 0) continue;

    // Strict 50 km check using ONLY confirmed farmLocation on the listing
    const geo = evaluateNearbyEligibility(item.farmLocation, buyerAccount?.address);
    if (!geo.eligible) continue;

    const availableQty = convertKgToListingUnit(availableKg, item.unit);
    const pricePerKg =
      item.expectedPricePerKg !== null &&
      item.expectedPricePerKg !== undefined &&
      item.expectedPricePerKg !== ""
        ? Number(item.expectedPricePerKg)
        : null;

    eligible.push({
      id: item.id,
      marketplaceSource: "nearby",
      listingKind: "small_farmer",
      sellerId: item.accountId,
      sellerRole: "small-farmer",
      sellerName: sellerNames.get(item.accountId) || "",
      categoryId: item.category_id,
      cropId: item.crop_id,
      cropName: item.produce_name,
      listingQuantity: Number(item.quantity),
      availableQuantity: availableQty,
      availableKg,
      unit: item.unit,
      gradeIds: [item.grade],
      primaryGradeId: item.grade,
      gradeNamespace: "small_farmer",
      gradeBreakdown: [{ gradeId: item.grade, quantity: availableQty, unit: item.unit }],
      expectedPricePerKg: pricePerKg,
      priceType: pricePerKg !== null ? "fixed" : "negotiable",
      sellingPreference: item.sellingPreference || "individual",
      isCollective: item.sellingPreference === "collective",
      isCombined: false,
      isPreHarvestEstimate: false,
      harvestStatus: "available_for_sale",
      harvestDate: item.harvestDate || "",
      expectedHarvestDate: "",
      farmName: "",
      location: {
        village: item.farmLocation?.village ?? "",
        taluk: item.farmLocation?.taluk ?? "",
        district: item.farmLocation?.district ?? "",
        state: item.farmLocation?.state ?? "",
        pinCode: item.farmLocation?.pinCode ?? "",
      },
      distanceKm: geo.distanceKm,
      description: item.description || "",
      imageId: item.imageId || null,
      imageDbKind: "small_farmer",
      isNew: isGenuinelyRecent(item.createdAt, item.updatedAt),
      createdAt: item.createdAt || "",
      updatedAt: item.updatedAt || item.createdAt || "",
    });
  }

  eligible.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { buyerLocationStatus: buyerLocStatus, listings: eligible };
}

/**
 * Fetch all eligible Bulk Produce listings (Farmer Portal across Karnataka/statewide).
 * Includes individual farm listings and same-Farmer combined listings without double-counting.
 * @returns {Array<object>}
 */
export function getEligibleBulkListings() {
  const estimates = safeReadJsonArray(FARMER_ESTIMATES_KEY);
  const combined = safeReadJsonArray(FARMER_COMBINED_KEY);
  const farms = safeReadJsonArray(FARMER_FARMS_KEY);
  const sellerNames = getSellerNameMap();

  const farmById = new Map(farms.map((f) => [f.id, f]));
  const combinedCommittedKgMap = getCommittedCombinedKgMap(combined);

  const results = [];

  // 1. Individual Farmer Estimates / Confirmed Harvests
  for (const est of estimates) {
    if (!est || est.listingStatus !== "active") continue;

    const actualQty = Number(est.actualHarvestedQuantity || 0);
    const isPreHarvest = actualQty <= 0;

    // Respect privacy rule: private_until_harvest stays hidden until harvest > 0
    if (isPreHarvest && est.visibility !== "publish_now") {
      continue;
    }

    const baseQty = isPreHarvest ? Number(est.estimatedTotalQuantity) : actualQty;
    const baseKg = convertListingQtyToKg(baseQty, est.unit);
    if (!Number.isFinite(baseKg) || baseKg <= 0) continue;

    const soldKg = convertListingQtyToKg(est.soldQuantity || 0, est.unit) || 0;
    const combinedKg = combinedCommittedKgMap.get(est.id) ?? 0;
    const reservedBuyerKg = getReservedBuyerKgForListing(est.id);

    const availableKg = Math.max(
      0,
      Math.round((baseKg - soldKg - combinedKg - reservedBuyerKg) * 1000) / 1000,
    );
    if (availableKg <= 0) continue;

    const availableQty = convertKgToListingUnit(availableKg, est.unit);
    const farm = farmById.get(est.farmId);
    const loc = farm?.location ?? est.farmSnapshot?.location ?? {};

    const sourceGrades = isPreHarvest ? est.estimatedGrades : est.actualGrades;
    const nonZeroGrades = (sourceGrades ?? []).filter((g) => Number(g.quantity) > 0);
    const ratio = baseKg > 0 ? Math.min(1, availableKg / baseKg) : 1;
    const gradeBreakdown = nonZeroGrades.map((g) => ({
      gradeId: g.gradeId,
      quantity: Math.round(Number(g.quantity) * ratio * 100) / 100,
      unit: est.unit,
    }));

    const pricePerKg =
      est.expectedPricePerKg !== null &&
      est.expectedPricePerKg !== undefined &&
      est.expectedPricePerKg !== ""
        ? Number(est.expectedPricePerKg)
        : null;

    results.push({
      id: est.id,
      marketplaceSource: "bulk",
      listingKind: "farmer_individual",
      sellerId: est.accountId,
      sellerRole: "farmer",
      sellerName: sellerNames.get(est.accountId) || "",
      categoryId: est.categoryId,
      cropId: est.cropId,
      cropName: est.cropName,
      variety: est.variety || "",
      listingQuantity: baseQty,
      availableQuantity: availableQty,
      availableKg,
      unit: est.unit,
      gradeIds: nonZeroGrades.map((g) => g.gradeId),
      primaryGradeId: nonZeroGrades[0]?.gradeId ?? "grade_a",
      gradeNamespace: "farmer",
      gradeBreakdown,
      expectedPricePerKg: pricePerKg,
      priceType: pricePerKg !== null ? "fixed" : "negotiable",
      sellingPreference: "individual",
      isCollective: false,
      isCombined: false,
      isPreHarvestEstimate: isPreHarvest,
      harvestStatus: est.harvestStatus || (isPreHarvest ? "published" : "harvested"),
      harvestDate: est.actualHarvestDate || "",
      expectedHarvestDate: est.expectedHarvestDate || "",
      farmName: farm?.name ?? est.farmSnapshot?.name ?? "",
      location: {
        village: loc.village ?? "",
        taluk: loc.taluk ?? "",
        district: loc.district ?? "",
        state: loc.state ?? "",
        pinCode: loc.pinCode ?? "",
        lat:
          loc.lat !== null && loc.lat !== undefined && String(loc.lat).trim() !== "" && Number.isFinite(Number(loc.lat))
            ? Number(loc.lat)
            : null,
        lng:
          loc.lng !== null && loc.lng !== undefined && String(loc.lng).trim() !== "" && Number.isFinite(Number(loc.lng))
            ? Number(loc.lng)
            : null,
      },
      distanceKm: null,
      description: est.notes || "",
      imageId: est.imageId || null,
      imageDbKind: "farmer",
      isNew: isGenuinelyRecent(est.createdAt, est.updatedAt),
      createdAt: est.createdAt || "",
      updatedAt: est.updatedAt || est.createdAt || "",
    });
  }

  // 2. Same-Farmer Multi-Farm Combined Listings
  for (const cl of combined) {
    if (!cl || cl.listingStatus !== "active") continue;

    const actualKg = Number(cl.totalActualKg || 0);
    const isPreHarvest = actualKg <= 0;

    if (isPreHarvest && cl.visibility !== "publish_now") {
      continue;
    }

    const baseKg = isPreHarvest ? Number(cl.totalEstimatedKg || 0) : actualKg;
    if (!Number.isFinite(baseKg) || baseKg <= 0) continue;

    const reservedBuyerKg = getReservedBuyerKgForListing(cl.id);
    const availableKg = Math.max(0, Math.round((baseKg - reservedBuyerKg) * 1000) / 1000);
    if (availableKg <= 0) continue;

    const displayUnit = cl.displayUnit || "kg";
    const availableQty = convertKgToListingUnit(availableKg, displayUnit);
    const listingQty = convertKgToListingUnit(baseKg, displayUnit);

    const ratio = baseKg > 0 ? Math.min(1, availableKg / baseKg) : 1;
    const nonZeroGrades = (cl.gradeSummaryKg ?? []).filter((g) => Number(g.quantityKg) > 0);
    const gradeBreakdown = nonZeroGrades.map((g) => ({
      gradeId: g.gradeId,
      quantity: Math.round(convertKgToListingUnit(g.quantityKg * ratio, displayUnit) * 100) / 100,
      unit: displayUnit,
    }));

    const firstContrib = (cl.contributions ?? [])[0];
    const firstLoc = firstContrib?.farmLocation ?? {};
    const pricePerKg =
      cl.expectedPricePerKg !== null &&
      cl.expectedPricePerKg !== undefined &&
      cl.expectedPricePerKg !== ""
        ? Number(cl.expectedPricePerKg)
        : null;

    const farmNames = (cl.contributions ?? []).map((c) => c.farmName).filter(Boolean).join(", ");

    results.push({
      id: cl.id,
      marketplaceSource: "bulk",
      listingKind: "farmer_combined",
      sellerId: cl.accountId,
      sellerRole: "farmer",
      sellerName: sellerNames.get(cl.accountId) || "",
      categoryId: cl.categoryId,
      cropId: cl.cropId,
      cropName: cl.cropName,
      variety: "",
      listingQuantity: listingQty,
      availableQuantity: availableQty,
      availableKg,
      unit: displayUnit,
      gradeIds: nonZeroGrades.map((g) => g.gradeId),
      primaryGradeId: nonZeroGrades[0]?.gradeId ?? "grade_a",
      gradeNamespace: "farmer",
      gradeBreakdown,
      expectedPricePerKg: pricePerKg,
      priceType: pricePerKg !== null ? "fixed" : "negotiable",
      sellingPreference: "combined",
      isCollective: false,
      isCombined: true,
      contributions: cl.contributions ?? [],
      isPreHarvestEstimate: isPreHarvest,
      harvestStatus: cl.harvestStatus || (isPreHarvest ? "estimated" : "harvested"),
      harvestDate: "",
      expectedHarvestDate: (cl.expectedHarvestDates ?? [])[0] || "",
      farmName: farmNames,
      location: {
        village: firstLoc.village ?? "",
        taluk: firstLoc.taluk ?? "",
        district: firstLoc.district ?? "",
        state: firstLoc.state ?? "",
        pinCode: firstLoc.pinCode ?? "",
        lat:
          firstLoc.lat !== null && firstLoc.lat !== undefined && String(firstLoc.lat).trim() !== "" && Number.isFinite(Number(firstLoc.lat))
            ? Number(firstLoc.lat)
            : null,
        lng:
          firstLoc.lng !== null && firstLoc.lng !== undefined && String(firstLoc.lng).trim() !== "" && Number.isFinite(Number(firstLoc.lng))
            ? Number(firstLoc.lng)
            : null,
      },
      distanceKm: null,
      description: cl.notes || "",
      imageId: null,
      imageDbKind: "farmer",
      isNew: isGenuinelyRecent(cl.createdAt, cl.updatedAt),
      createdAt: cl.createdAt || "",
      updatedAt: cl.updatedAt || cl.createdAt || "",
    });
  }

  results.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return results;
}

/**
 * Look up a single eligible listing by ID and source (`nearby` or `bulk`).
 */
export function getMarketplaceListingById(buyerAccount, listingId, source) {
  if (source === "nearby") {
    const { listings } = getEligibleNearbyListings(buyerAccount);
    return listings.find((l) => l.id === listingId) ?? null;
  }
  if (source === "bulk") {
    return getEligibleBulkListings().find((l) => l.id === listingId) ?? null;
  }
  // Try both if source omitted
  const { listings: nearby } = getEligibleNearbyListings(buyerAccount);
  return nearby.find((l) => l.id === listingId) ?? getEligibleBulkListings().find((l) => l.id === listingId) ?? null;
}

/**
 * Get live remaining available kg for a listing (authoritative check before request/acceptance).
 */
export function getLiveListingAvailabilityKg(listingId, source, buyerAccount = null) {
  if (source === "nearby") {
    const raw = safeReadJsonArray(SMALL_FARMER_KEY).find((x) => x.id === listingId && x.status === "active");
    if (!raw) return 0;
    const totalKg = convertListingQtyToKg(raw.quantity, raw.unit);
    if (!Number.isFinite(totalKg) || totalKg <= 0) return 0;
    const reservedKg = getReservedBuyerKgForListing(raw.id);
    return Math.max(0, Math.round((totalKg - reservedKg) * 1000) / 1000);
  }

  const bulk = getEligibleBulkListings().find((l) => l.id === listingId);
  if (bulk) return bulk.availableKg;

  if (buyerAccount) {
    const match = getMarketplaceListingById(buyerAccount, listingId, source);
    return match ? match.availableKg : 0;
  }
  return 0;
}

/**
 * Apply multi-criteria search, filters, and sorting to normalized marketplace listings.
 */
export function filterAndSortListings(listings, filters = {}, translateFn = (k) => k) {
  const query = String(filters.search ?? "").trim().toLowerCase();
  const categoryId = filters.categoryId || "";
  const gradeId = filters.gradeId || "";
  const minQty = filters.minQuantity !== "" && filters.minQuantity !== undefined ? Number(filters.minQuantity) : NaN;
  const qtyUnit = filters.quantityUnit || "kg";
  const minQtyKg = Number.isFinite(minQty) && minQty > 0 ? convertListingQtyToKg(minQty, qtyUnit) : 0;

  const village = String(filters.village ?? "").trim().toLowerCase();
  const taluk = String(filters.taluk ?? "").trim().toLowerCase();
  const district = String(filters.district ?? "").trim().toLowerCase();
  const state = String(filters.state ?? "").trim().toLowerCase();

  const dateType = filters.dateType || "any"; // "any" | "actual" | "expected"
  const availableByDate = String(filters.availableByDate ?? "").trim();

  const priceType = filters.priceType || "all"; // "all" | "fixed" | "negotiable"
  const minPrice = filters.minPrice !== "" && filters.minPrice !== undefined ? Number(filters.minPrice) : NaN;
  const maxPrice = filters.maxPrice !== "" && filters.maxPrice !== undefined ? Number(filters.maxPrice) : NaN;

  const filtered = listings.filter((item) => {
    if (query) {
      const catLabel = getCategoryDisplayName(item.categoryId, translateFn).toLowerCase();
      const activeCrop = getCropDisplayName({ crop_id: item.cropId, produce_name: item.cropName }, translateFn).toLowerCase();
      const defCrop = (findCropById(item.cropId)?.defaultName ?? item.cropName ?? "").toLowerCase();
      const multiLangTerms = cachedMultiLangCropTerms?.get(item.cropId) ?? [];
      const matchesCrop =
        activeCrop.includes(query) ||
        defCrop.includes(query) ||
        catLabel.includes(query) ||
        multiLangTerms.some((term) => term.includes(query));
      if (!matchesCrop) return false;
    }

    if (categoryId && item.categoryId !== categoryId) return false;
    if (gradeId && !(item.gradeIds ?? []).includes(gradeId)) return false;
    if (minQtyKg > 0 && item.availableKg < minQtyKg) return false;

    if (village && !String(item.location?.village ?? "").toLowerCase().includes(village)) return false;
    if (taluk && !String(item.location?.taluk ?? "").toLowerCase().includes(taluk)) return false;
    if (district && !String(item.location?.district ?? "").toLowerCase().includes(district)) return false;
    if (state && !String(item.location?.state ?? "").toLowerCase().includes(state)) return false;

    if (dateType === "actual" && item.isPreHarvestEstimate) return false;
    if (dateType === "expected" && !item.isPreHarvestEstimate) return false;
    if (availableByDate) {
      const relevantDate = item.isPreHarvestEstimate ? item.expectedHarvestDate : item.harvestDate;
      if (!relevantDate || relevantDate > availableByDate) return false;
    }

    if (priceType === "fixed" && item.priceType !== "fixed") return false;
    if (priceType === "negotiable" && item.priceType !== "negotiable") return false;

    if (Number.isFinite(minPrice) && minPrice >= 0) {
      if (item.expectedPricePerKg === null || item.expectedPricePerKg < minPrice) return false;
    }
    if (Number.isFinite(maxPrice) && maxPrice >= 0) {
      if (item.expectedPricePerKg === null || item.expectedPricePerKg > maxPrice) return false;
    }

    return true;
  });

  const sortBy = filters.sortBy || "latest";
  const sorted = [...filtered];

  sorted.sort((a, b) => {
    if (sortBy === "qty_desc") return b.availableKg - a.availableKg;
    if (sortBy === "qty_asc") return a.availableKg - b.availableKg;
    if (sortBy === "price_asc") {
      if (a.expectedPricePerKg === null && b.expectedPricePerKg === null) return 0;
      if (a.expectedPricePerKg === null) return 1;
      if (b.expectedPricePerKg === null) return -1;
      return a.expectedPricePerKg - b.expectedPricePerKg;
    }
    if (sortBy === "price_desc") {
      if (a.expectedPricePerKg === null && b.expectedPricePerKg === null) return 0;
      if (a.expectedPricePerKg === null) return 1;
      if (b.expectedPricePerKg === null) return -1;
      return b.expectedPricePerKg - a.expectedPricePerKg;
    }
    if (sortBy === "nearest") {
      const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
      const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
      return da - db;
    }
    if (sortBy === "harvest_asc") {
      const ha = a.expectedHarvestDate || a.harvestDate || "9999-12-31";
      const hb = b.expectedHarvestDate || b.harvestDate || "9999-12-31";
      return ha.localeCompare(hb);
    }
    // Default: latest
    return String(b.updatedAt).localeCompare(String(a.updatedAt));
  });

  return sorted;
}

export function countActiveFilters(filters = {}) {
  let count = 0;
  if (filters.categoryId) count += 1;
  if (filters.gradeId) count += 1;
  if (filters.minQuantity !== "" && Number(filters.minQuantity) > 0) count += 1;
  if (String(filters.village ?? "").trim()) count += 1;
  if (String(filters.taluk ?? "").trim()) count += 1;
  if (String(filters.district ?? "").trim()) count += 1;
  if (String(filters.state ?? "").trim()) count += 1;
  if (filters.dateType && filters.dateType !== "any") count += 1;
  if (String(filters.availableByDate ?? "").trim()) count += 1;
  if (filters.priceType && filters.priceType !== "all") count += 1;
  if (filters.minPrice !== "" && filters.minPrice !== undefined) count += 1;
  if (filters.maxPrice !== "" && filters.maxPrice !== undefined) count += 1;
  return count;
}

/**
 * Aggregate eligible confirmed vs expected quantities per crop across Bulk Produce listings
 * (without mixing grades or adding pre-harvest estimates into confirmed physical stock).
 */
export function getBulkCropSummaries(listings) {
  const byCrop = new Map();
  for (const item of listings) {
    const entry = byCrop.get(item.cropId) ?? {
      cropId: item.cropId,
      cropName: item.cropName,
      confirmedKg: 0,
      expectedKg: 0,
      listingCount: 0,
    };
    entry.listingCount += 1;
    if (item.isPreHarvestEstimate) {
      entry.expectedKg = Math.round((entry.expectedKg + item.availableKg) * 1000) / 1000;
    } else {
      entry.confirmedKg = Math.round((entry.confirmedKg + item.availableKg) * 1000) / 1000;
    }
    byCrop.set(item.cropId, entry);
  }
  return [...byCrop.values()];
}

export { PRODUCE_CATEGORIES };
