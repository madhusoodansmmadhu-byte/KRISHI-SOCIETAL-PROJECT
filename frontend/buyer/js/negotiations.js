/**
 * Shared Seller-Buyer Negotiation & Order Lifecycle State Machine.
 *
 * Mandatory rules enforced:
 * - Counteroffers update the linked request without creating duplicate requests.
 * - Stock is reserved (`stockReserved = true`) ONLY when accepted/confirmed, after
 *   re-verifying live available stock in kg so two buyers cannot over-commit stock.
 * - Cancelling or rejecting releases any reserved stock (`stockReserved = false`).
 * - Creates in-app notifications for Buyer and Seller on real state transitions.
 */

import {
  addNotificationIfUnique,
  getAllPurchaseRequests,
  updatePurchaseRequest,
} from "./buyer-storage.js";
import {
  convertListingQtyToKg,
  getLiveListingAvailabilityKg,
} from "./marketplace-service.js";

async function computeLiveAvailableExcludingRequest(req) {
  const liveKg = await getLiveListingAvailabilityKg(
    req.listingId,
    req.marketplaceSource,
  );
  const ownReserved = req.stockReserved
    ? Number(req.agreedQuantityKg || req.requestedQuantityKg || 0)
    : 0;
  return Math.round((liveKg + ownReserved) * 1000) / 1000;
}

async function updateRequestRecord(requestId, mutatorFn) {
  const state = await getAllPurchaseRequests();
  if (!state.ok) return { ok: false, errorKey: state.errorKey };

  const idx = state.data.findIndex((r) => r.id === requestId);
  if (idx === -1) return { ok: false, errorKey: "buyerPortal.errors.requestNotFound" };

  const current = state.data[idx];
  const result = await mutatorFn(current);
  if (!result.ok) return result;

  const nextData = [...state.data];
  nextData[idx] = result.updated;
  try {
    await updatePurchaseRequest(requestId, result.updated);
  } catch {
    return { ok: false, errorKey: "errors.backendUnavailable" };
  }

  return { ok: true, request: result.updated };
}

/* ---------------- Seller Actions ---------------- */

export async function sellerAcceptRequest(sellerAccount, requestId, message = "") {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.sellerId !== sellerAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (!["submitted", "counteroffer"].includes(req.status)) {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }

    const offerQty = Number(req.latestOfferedQuantity ?? req.requestedQuantity);
    const offerUnit = req.latestOfferedUnit ?? req.requestedUnit;
    const offerKg = convertListingQtyToKg(offerQty, offerUnit);
    const liveKg = await computeLiveAvailableExcludingRequest(req);

    if (!Number.isFinite(offerKg) || offerKg <= 0 || offerKg > liveKg + 0.001) {
      return { ok: false, errorKey: "buyerPortal.errors.insufficientStock" };
    }

    const agreedPrice = req.latestOfferedPricePerUnit ?? req.expectedPricePerUnit ?? null;
    const agreedPriceUnit =
      agreedPrice !== null
        ? (req.latestOfferedPriceUnit ?? req.priceUnit ?? offerUnit)
        : null;
    return {
      ok: true,
      updated: {
        ...req,
        status: "accepted",
        stockReserved: true,
        agreedQuantity: offerQty,
        agreedUnit: offerUnit,
        agreedQuantityKg: offerKg,
        agreedPricePerUnit: agreedPrice,
        agreedPriceUnit,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: "seller",
            action: "accepted",
            quantity: offerQty,
            unit: offerUnit,
            pricePerUnit: agreedPrice,
            message: String(message ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "request_accepted",
      titleKey: "buyerPortal.notifications.types.acceptedTitle",
      bodyKey: "buyerPortal.notifications.types.acceptedBody",
      params: {
        sellerName: res.request.sellerName,
        crop: res.request.cropName,
        quantity: res.request.agreedQuantity,
        unit: res.request.agreedUnit,
      },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `acc_${res.request.id}_${now}`,
    });
  }
  return res;
}

export async function sellerRejectRequest(sellerAccount, requestId, message = "") {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.sellerId !== sellerAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (!["submitted", "counteroffer", "accepted"].includes(req.status)) {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }
    return {
      ok: true,
      updated: {
        ...req,
        status: "rejected",
        stockReserved: false,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: "seller",
            action: "rejected",
            quantity: req.latestOfferedQuantity ?? req.requestedQuantity,
            unit: req.latestOfferedUnit ?? req.requestedUnit,
            pricePerUnit: req.latestOfferedPricePerUnit ?? req.expectedPricePerUnit,
            message: String(message ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "request_rejected",
      titleKey: "buyerPortal.notifications.types.rejectedTitle",
      bodyKey: "buyerPortal.notifications.types.rejectedBody",
      params: {
        sellerName: res.request.sellerName,
        crop: res.request.cropName,
      },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `rej_${res.request.id}_${now}`,
    });
  }
  return res;
}

export async function sellerSendCounteroffer(sellerAccount, requestId, { quantity, unit, pricePerUnit, message = "" }) {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.sellerId !== sellerAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (!["submitted", "counteroffer"].includes(req.status)) {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }

    const qtyNum = Number(quantity);
    const chosenUnit = unit || req.requestedUnit;
    const qtyKg = convertListingQtyToKg(qtyNum, chosenUnit);
    const liveKg = await computeLiveAvailableExcludingRequest(req);

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      return { ok: false, errorKey: "buyerPortal.request.validation.quantityInvalid" };
    }
    if (!Number.isFinite(qtyKg) || qtyKg > liveKg + 0.001) {
      return { ok: false, errorKey: "buyerPortal.errors.insufficientStock" };
    }

    const rawPrice = String(pricePerUnit ?? "").trim();
    const priceNum = rawPrice !== "" ? Number(rawPrice) : null;
    if (priceNum !== null && (!Number.isFinite(priceNum) || priceNum < 0)) {
      return { ok: false, errorKey: "buyerPortal.request.validation.priceInvalid" };
    }

    return {
      ok: true,
      updated: {
        ...req,
        status: "counteroffer",
        stockReserved: false,
        latestOfferBy: "seller",
        latestOfferedQuantity: qtyNum,
        latestOfferedUnit: chosenUnit,
        latestOfferedPricePerUnit: priceNum,
        latestOfferedPriceUnit: priceNum !== null ? chosenUnit : null,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: "seller",
            action: "counteroffer",
            quantity: qtyNum,
            unit: chosenUnit,
            pricePerUnit: priceNum,
            message: String(message ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "counteroffer",
      titleKey: "buyerPortal.notifications.types.counterofferTitle",
      bodyKey: "buyerPortal.notifications.types.counterofferBody",
      params: {
        sellerName: res.request.sellerName,
        crop: res.request.cropName,
        quantity: res.request.latestOfferedQuantity,
        unit: res.request.latestOfferedUnit,
      },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `cnt_${res.request.id}_${now}`,
    });
  }
  return res;
}

/* ---------------- Buyer Negotiation Responses ---------------- */

export async function buyerAcceptCounteroffer(buyerAccount, requestId, message = "") {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.buyerId !== buyerAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (req.status !== "counteroffer" || req.latestOfferBy !== "seller") {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }

    const offerQty = Number(req.latestOfferedQuantity);
    const offerUnit = req.latestOfferedUnit || req.requestedUnit;
    const offerKg = convertListingQtyToKg(offerQty, offerUnit);
    const liveKg = await computeLiveAvailableExcludingRequest(req);

    if (!Number.isFinite(offerKg) || offerKg <= 0 || offerKg > liveKg + 0.001) {
      return { ok: false, errorKey: "buyerPortal.errors.insufficientStock" };
    }

    return {
      ok: true,
      updated: {
        ...req,
        status: "confirmed",
        stockReserved: true,
        agreedQuantity: offerQty,
        agreedUnit: offerUnit,
        agreedQuantityKg: offerKg,
        agreedPricePerUnit: req.latestOfferedPricePerUnit ?? null,
        agreedPriceUnit:
          req.latestOfferedPricePerUnit !== null && req.latestOfferedPricePerUnit !== undefined
            ? (req.latestOfferedPriceUnit ?? req.priceUnit ?? offerUnit)
            : null,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: "buyer",
            action: "confirmed",
            quantity: offerQty,
            unit: offerUnit,
            pricePerUnit: req.latestOfferedPricePerUnit ?? null,
            message: String(message ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "order_confirmed",
      titleKey: "buyerPortal.notifications.types.confirmedTitle",
      bodyKey: "buyerPortal.notifications.types.confirmedBody",
      params: {
        crop: res.request.cropName,
        quantity: res.request.agreedQuantity,
        unit: res.request.agreedUnit,
      },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `conf_${res.request.id}_${now}`,
    });
    await addNotificationIfUnique({
      userId: res.request.sellerId,
      type: "buyer_offer_accepted",
      titleKey: "buyerPortal.notifications.types.buyerAcceptedTitle",
      bodyKey: "buyerPortal.notifications.types.buyerAcceptedBody",
      params: {
        buyerName: res.request.buyerName,
        crop: res.request.cropName,
        quantity: res.request.agreedQuantity,
        unit: res.request.agreedUnit,
      },
      refId: res.request.id,
      eventKey: `b_acc_${res.request.id}_${now}`,
    });
  }
  return res;
}

export async function buyerRejectCounteroffer(buyerAccount, requestId, message = "") {
  const now = new Date().toISOString();
  return updateRequestRecord(requestId, async (req) => {
    if (req.buyerId !== buyerAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (req.status !== "counteroffer") {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }
    return {
      ok: true,
      updated: {
        ...req,
        status: "rejected",
        stockReserved: false,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: "buyer",
            action: "rejected",
            quantity: req.latestOfferedQuantity,
            unit: req.latestOfferedUnit,
            pricePerUnit: req.latestOfferedPricePerUnit,
            message: String(message ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });
}

export async function buyerSubmitCounteroffer(buyerAccount, requestId, { quantity, unit, pricePerUnit, message = "" }) {
  const now = new Date().toISOString();
  return updateRequestRecord(requestId, async (req) => {
    if (req.buyerId !== buyerAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (req.status !== "counteroffer") {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }

    const qtyNum = Number(quantity);
    const chosenUnit = unit || req.requestedUnit;
    const qtyKg = convertListingQtyToKg(qtyNum, chosenUnit);
    const liveKg = await computeLiveAvailableExcludingRequest(req);

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      return { ok: false, errorKey: "buyerPortal.request.validation.quantityInvalid" };
    }
    if (!Number.isFinite(qtyKg) || qtyKg > liveKg + 0.001) {
      return { ok: false, errorKey: "buyerPortal.errors.insufficientStock" };
    }

    const rawPrice = String(pricePerUnit ?? "").trim();
    const priceNum = rawPrice !== "" ? Number(rawPrice) : null;
    if (priceNum !== null && (!Number.isFinite(priceNum) || priceNum < 0)) {
      return { ok: false, errorKey: "buyerPortal.request.validation.priceInvalid" };
    }

    return {
      ok: true,
      updated: {
        ...req,
        status: "submitted",
        stockReserved: false,
        latestOfferBy: "buyer",
        latestOfferedQuantity: qtyNum,
        latestOfferedUnit: chosenUnit,
        latestOfferedPricePerUnit: priceNum,
        latestOfferedPriceUnit: priceNum !== null ? chosenUnit : null,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: "buyer",
            action: "counteroffer",
            quantity: qtyNum,
            unit: chosenUnit,
            pricePerUnit: priceNum,
            message: String(message ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });
}

/* ---------------- Order Confirmation, Completion & Cancellation ---------------- */

export async function confirmAcceptedOrder(actorAccount, requestId) {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.buyerId !== actorAccount?.id && req.sellerId !== actorAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (req.status !== "accepted") {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }
    const agreedKg = Number(req.agreedQuantityKg || req.requestedQuantityKg || 0);
    const liveKg = await computeLiveAvailableExcludingRequest(req);
    if (agreedKg > liveKg + 0.001) {
      return { ok: false, errorKey: "buyerPortal.errors.insufficientStock" };
    }

    return {
      ok: true,
      updated: {
        ...req,
        status: "confirmed",
        stockReserved: true,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: actorAccount.role === "buyer" ? "buyer" : "seller",
            action: "confirmed",
            quantity: req.agreedQuantity,
            unit: req.agreedUnit,
            pricePerUnit: req.agreedPricePerUnit,
            message: "",
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "order_confirmed",
      titleKey: "buyerPortal.notifications.types.confirmedTitle",
      bodyKey: "buyerPortal.notifications.types.confirmedBody",
      params: {
        crop: res.request.cropName,
        quantity: res.request.agreedQuantity,
        unit: res.request.agreedUnit,
      },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `conf_${res.request.id}_${now}`,
    });
  }
  return res;
}

export async function completeConfirmedOrder(actorAccount, requestId) {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.sellerId !== actorAccount?.id && req.buyerId !== actorAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (req.status !== "confirmed") {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }
    return {
      ok: true,
      updated: {
        ...req,
        status: "completed",
        stockReserved: true,
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: actorAccount.role === "buyer" ? "buyer" : "seller",
            action: "completed",
            quantity: req.agreedQuantity,
            unit: req.agreedUnit,
            pricePerUnit: req.agreedPricePerUnit,
            message: "",
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "order_completed",
      titleKey: "buyerPortal.notifications.types.completedTitle",
      bodyKey: "buyerPortal.notifications.types.completedBody",
      params: {
        crop: res.request.cropName,
        quantity: res.request.agreedQuantity,
        unit: res.request.agreedUnit,
      },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `comp_${res.request.id}_${now}`,
    });
  }
  return res;
}

export async function cancelOrderOrRequest(actorAccount, requestId, reason = "") {
  const now = new Date().toISOString();
  const res = await updateRequestRecord(requestId, async (req) => {
    if (req.buyerId !== actorAccount?.id && req.sellerId !== actorAccount?.id) {
      return { ok: false, errorKey: "errors.unauthorizedDashboard" };
    }
    if (!["submitted", "counteroffer", "accepted", "confirmed"].includes(req.status)) {
      return { ok: false, errorKey: "buyerPortal.errors.invalidStateTransition" };
    }
    return {
      ok: true,
      updated: {
        ...req,
        status: "cancelled",
        stockReserved: false, // Releases any reserved stock
        negotiationHistory: [
          ...(req.negotiationHistory ?? []),
          {
            timestamp: now,
            actorRole: actorAccount.role === "buyer" ? "buyer" : "seller",
            action: "cancelled",
            quantity: req.agreedQuantity ?? req.requestedQuantity,
            unit: req.agreedUnit ?? req.requestedUnit,
            pricePerUnit: req.agreedPricePerUnit ?? req.expectedPricePerUnit,
            message: String(reason ?? "").trim(),
          },
        ],
        updatedAt: now,
      },
    };
  });

  if (res.ok) {
    await addNotificationIfUnique({
      userId: res.request.buyerId,
      type: "order_cancelled",
      titleKey: "buyerPortal.notifications.types.cancelledTitle",
      bodyKey: "buyerPortal.notifications.types.cancelledBody",
      params: { crop: res.request.cropName },
      linkUrl: "buyer/pages/my-orders.html",
      refId: res.request.id,
      eventKey: `canc_${res.request.id}_${now}`,
    });
  }
  return res;
}
