/**
 * Shared Purchase Request creation & validation for Nearby Produce and Bulk Produce.
 * Submitting a request NEVER automatically reserves seller stock.
 */

import {
  addNotificationIfUnique,
  getAllPurchaseRequests,
  saveAllPurchaseRequests,
} from "./buyer-storage.js";
import {
  convertListingQtyToKg,
  getLiveListingAvailabilityKg,
} from "./marketplace-service.js";

export const FULFILMENT_PREFERENCES = Object.freeze(["pickup", "delivery"]);

/**
 * Validate a Buyer's Request to Buy form inputs against live listing availability.
 */
export function validatePurchaseRequestInput(input, listing) {
  const errors = {};
  const rawQty = String(input?.requestedQuantity ?? "").trim();
  const qty = Number(rawQty);

  if (!rawQty) {
    errors.requestedQuantity = "buyerPortal.request.validation.quantityRequired";
  } else if (!Number.isFinite(qty) || qty <= 0) {
    errors.requestedQuantity = "buyerPortal.request.validation.quantityInvalid";
  } else if (listing) {
    const reqKg = convertListingQtyToKg(qty, input.requestedUnit || listing.unit);
    const liveKg = getLiveListingAvailabilityKg(listing.id, listing.marketplaceSource);
    if (!Number.isFinite(reqKg) || reqKg > liveKg + 0.001) {
      errors.requestedQuantity = "buyerPortal.request.validation.exceedsAvailable";
    }
  }

  const rawPrice = String(input?.expectedPricePerUnit ?? "").trim();
  if (rawPrice !== "") {
    const price = Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) {
      errors.expectedPricePerUnit = "buyerPortal.request.validation.priceInvalid";
    }
  }

  if (!FULFILMENT_PREFERENCES.includes(input?.fulfilmentPreference)) {
    errors.fulfilmentPreference = "buyerPortal.request.validation.fulfilmentRequired";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Submit a new purchase request for a Nearby or Bulk listing.
 * Stock is NOT reserved upon submission (`stockReserved: false`).
 */
export function submitPurchaseRequest({
  buyerAccount,
  listing,
  requestedQuantity,
  requestedUnit,
  expectedPricePerUnit,
  fulfilmentPreference,
  buyerMessage,
}) {
  if (!buyerAccount || buyerAccount.role !== "buyer") {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  if (!listing) {
    return { ok: false, errorKey: "buyerPortal.errors.listingUnavailable" };
  }

  const unit = requestedUnit || listing.unit;
  const check = validatePurchaseRequestInput(
    {
      requestedQuantity,
      requestedUnit: unit,
      expectedPricePerUnit,
      fulfilmentPreference,
    },
    listing,
  );
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors", errors: check.errors };
  }

  const state = getAllPurchaseRequests();
  if (!state.ok) {
    return { ok: false, errorKey: state.errorKey };
  }

  const qtyNum = Number(requestedQuantity);
  const qtyKg = convertListingQtyToKg(qtyNum, unit);
  const priceNum =
    String(expectedPricePerUnit ?? "").trim() !== ""
      ? Number(expectedPricePerUnit)
      : null;

  const now = new Date().toISOString();
  const requestRecord = {
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    buyerId: buyerAccount.id,
    buyerName: buyerAccount.fullName,
    buyerLocation: [
      buyerAccount.address?.villageCity,
      buyerAccount.address?.district,
      buyerAccount.address?.state,
    ]
      .filter(Boolean)
      .join(", "),
    buyerDeliveryLocation: {
      village: buyerAccount.address?.villageCity ?? "",
      taluk: buyerAccount.address?.taluk ?? "",
      district: buyerAccount.address?.district ?? "",
      state: buyerAccount.address?.state ?? "",
      pinCode: buyerAccount.address?.pinCode ?? "",
      lat:
        buyerAccount.address?.lat !== null &&
        buyerAccount.address?.lat !== undefined &&
        String(buyerAccount.address?.lat).trim() !== "" &&
        Number.isFinite(Number(buyerAccount.address?.lat))
          ? Number(buyerAccount.address.lat)
          : null,
      lng:
        buyerAccount.address?.lng !== null &&
        buyerAccount.address?.lng !== undefined &&
        String(buyerAccount.address?.lng).trim() !== "" &&
        Number.isFinite(Number(buyerAccount.address?.lng))
          ? Number(buyerAccount.address.lng)
          : null,
    },
    sellerId: listing.sellerId,
    sellerName: listing.sellerName,
    sellerRole: listing.sellerRole,
    listingId: listing.id,
    listingKind: listing.listingKind,
    marketplaceSource: listing.marketplaceSource,
    categoryId: listing.categoryId,
    cropId: listing.cropId,
    cropName: listing.cropName,
    gradeId: listing.primaryGradeId,
    gradeNamespace: listing.gradeNamespace,
    isPreHarvestEstimate: Boolean(listing.isPreHarvestEstimate),
    farmName: listing.farmName || "",
    farmLocation: listing.location ?? {},
    imageId: listing.imageId || null,
    imageDbKind: listing.imageDbKind || "small_farmer",
    requestedQuantity: qtyNum,
    requestedUnit: unit,
    requestedQuantityKg: qtyKg,
    expectedPricePerUnit: priceNum,
    priceUnit: priceNum !== null ? unit : null,
    fulfilmentPreference,
    buyerMessage: String(buyerMessage ?? "").trim(),
    agreedQuantity: null,
    agreedUnit: unit,
    agreedQuantityKg: null,
    agreedPricePerUnit: null,
    agreedPriceUnit: null,
    stockReserved: false,
    status: "submitted",
    latestOfferBy: "buyer",
    latestOfferedQuantity: qtyNum,
    latestOfferedUnit: unit,
    latestOfferedPricePerUnit: priceNum,
    latestOfferedPriceUnit: priceNum !== null ? unit : null,
    negotiationHistory: [
      {
        timestamp: now,
        actorRole: "buyer",
        action: "submitted",
        quantity: qtyNum,
        unit,
        pricePerUnit: priceNum,
        message: String(buyerMessage ?? "").trim(),
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  const writeRes = saveAllPurchaseRequests([requestRecord, ...state.data]);
  if (!writeRes.ok) {
    return { ok: false, errorKey: writeRes.errorKey };
  }

  // Notify the Seller of the new purchase request
  addNotificationIfUnique({
    userId: listing.sellerId,
    type: "new_purchase_request",
    titleKey: "buyerPortal.notifications.types.newPurchaseRequestTitle",
    bodyKey: "buyerPortal.notifications.types.newPurchaseRequestBody",
    params: {
      buyerName: buyerAccount.fullName,
      crop: listing.cropName,
      quantity: qtyNum,
      unit,
    },
    refId: requestRecord.id,
    eventKey: `req_new_${requestRecord.id}`,
  });

  return { ok: true, request: requestRecord };
}
