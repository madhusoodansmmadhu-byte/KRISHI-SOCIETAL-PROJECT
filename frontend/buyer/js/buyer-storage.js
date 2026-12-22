/**
 * Buyer portal persistence backed by the existing Supabase business APIs.
 */

import {
  createBusinessResource,
  listBusinessResource,
  updateBusinessResource,
} from "../../shared/js/services/supabase-data.js";

export const BUYER_STORAGE_KEYS = Object.freeze({
  requests: "buyer_requests",
  notifications: "notifications",
  filterState: "buyer_filter_state",
});

function joinLocation(address = {}) {
  return [
    address.villageCity,
    address.village,
    address.district,
    address.state,
  ].filter(Boolean).join(", ");
}

function mapProfileAddress(address = {}) {
  return {
    village: address.villageCity ?? address.village ?? "",
    taluk: address.taluk ?? "",
    district: address.district ?? "",
    state: address.state ?? "",
    pinCode: address.pinCode ?? "",
    lat: address.lat ?? null,
    lng: address.lng ?? null,
  };
}

function mapOffer(row) {
  return {
    timestamp: row.created_at,
    actorRole: row.actor_role,
    action: row.action,
    quantity: row.quantity,
    unit: row.unit,
    pricePerUnit: row.price_per_unit,
    message: row.message ?? "",
  };
}

function mapRequestRow(row, context) {
  const buyer = context.profiles.get(row.buyer_profile_id) ?? {};
  const seller = context.profiles.get(row.seller_profile_id) ?? {};
  const listingKind = row.listing_kind;
  const produce = listingKind === "small_farmer"
    ? context.produce.get(row.produce_listing_id)
    : null;
  const estimate = listingKind === "farmer_individual"
    ? context.estimates.get(row.harvest_estimate_id)
    : null;
  const combined = listingKind === "farmer_combined"
    ? context.combined.get(row.combined_listing_id)
    : null;
  const listing = produce ?? estimate ?? combined ?? {};
  const farm = estimate ? context.farms.get(estimate.farm_id) : null;
  const contributions = combined
    ? context.contributions.filter((item) => item.combined_listing_id === combined.id)
    : [];
  const firstContribution = contributions[0] ?? {};
  const imageRecord = produce
    ? context.images.find((item) => item.listing_id === produce.id)
    : null;

  return {
    id: row.legacy_id ?? row.id,
    buyerId: row.buyer_profile_id,
    buyerName: buyer.full_name ?? "",
    buyerLocation: joinLocation(buyer.address),
    buyerDeliveryLocation: mapProfileAddress(buyer.address),
    sellerId: row.seller_profile_id,
    sellerName: seller.full_name ?? "",
    sellerRole: seller.role ?? "",
    listingId: listing.legacy_id ?? listing.id ?? "",
    listingKind,
    marketplaceSource: listingKind === "small_farmer" ? "nearby" : "bulk",
    categoryId: listing.category_id ?? "",
    cropId: listing.crop_id ?? "",
    cropName: listing.produce_name ?? listing.crop_name ?? "",
    gradeId: produce?.grade ?? "",
    gradeNamespace: listingKind === "small_farmer" ? "small_farmer" : "farmer",
    isPreHarvestEstimate: listingKind === "farmer_individual"
      ? Number(estimate?.actual_harvested_quantity ?? 0) <= 0
      : listingKind === "farmer_combined"
        ? Number(combined?.total_actual_kg ?? 0) <= 0
        : false,
    farmName: listingKind === "farmer_individual"
      ? farm?.name ?? ""
      : contributions.map((item) => item.farm_name).filter(Boolean).join(", "),
    farmLocation: listingKind === "small_farmer"
      ? listing.farm_location ?? {}
      : listingKind === "farmer_individual"
        ? farm?.location ?? estimate?.farm_snapshot?.location ?? {}
        : firstContribution.farm_location ?? {},
    imageId: listingKind === "small_farmer"
      ? imageRecord?.id ?? null
      : estimate?.image_id ?? null,
    imageDbKind: listingKind === "small_farmer" ? "small_farmer" : "farmer",
    requestedQuantity: Number(row.requested_quantity),
    requestedUnit: row.requested_unit,
    requestedQuantityKg: Number(row.requested_quantity_kg),
    expectedPricePerUnit: row.expected_price_per_unit,
    priceUnit: row.price_unit,
    fulfilmentPreference: row.fulfilment_preference,
    buyerMessage: row.buyer_message ?? "",
    agreedQuantity: row.agreed_quantity,
    agreedUnit: row.agreed_unit,
    agreedQuantityKg: row.agreed_quantity_kg,
    agreedPricePerUnit: row.agreed_price_per_unit,
    agreedPriceUnit: row.agreed_price_unit,
    stockReserved: row.stock_reserved ?? false,
    status: row.status,
    latestOfferBy: row.latest_offer_by,
    latestOfferedQuantity: row.latest_offered_quantity,
    latestOfferedUnit: row.latest_offered_unit,
    latestOfferedPricePerUnit: row.latest_offered_price_per_unit,
    latestOfferedPriceUnit: row.latest_offered_price_unit,
    negotiationHistory: context.offers
      .filter((item) => item.request_id === row.id)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map(mapOffer),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRequestPayload(request) {
  const listingReference = {};
  if (request.listingKind === "small_farmer") {
    listingReference.produce_listing_id = request.listingId;
  } else if (request.listingKind === "farmer_individual") {
    listingReference.harvest_estimate_id = request.listingId;
  } else if (request.listingKind === "farmer_combined") {
    listingReference.combined_listing_id = request.listingId;
  }
  return {
    legacy_id: request.id,
    seller_profile_id: request.sellerId,
    listing_kind: request.listingKind,
    ...listingReference,
    requested_quantity: request.requestedQuantity,
    requested_unit: request.requestedUnit,
    requested_quantity_kg: request.requestedQuantityKg,
    expected_price_per_unit: request.expectedPricePerUnit,
    price_unit: request.priceUnit,
    agreed_quantity: request.agreedQuantity,
    agreed_unit: request.agreedUnit,
    agreed_quantity_kg: request.agreedQuantityKg,
    agreed_price_per_unit: request.agreedPricePerUnit,
    agreed_price_unit: request.agreedPriceUnit,
    fulfilment_preference: request.fulfilmentPreference,
    buyer_message: request.buyerMessage ?? "",
    status: request.status,
    stock_reserved: request.stockReserved ?? false,
    latest_offer_by: request.latestOfferBy,
    latest_offered_quantity: request.latestOfferedQuantity,
    latest_offered_unit: request.latestOfferedUnit,
    latest_offered_price_per_unit: request.latestOfferedPricePerUnit,
    latest_offered_price_unit: request.latestOfferedPriceUnit,
    created_at: request.createdAt,
    updated_at: request.updatedAt,
  };
}

function indexById(rows) {
  const map = new Map();
  for (const row of rows ?? []) {
    map.set(row.id, row);
    if (row.legacy_id) map.set(row.legacy_id, row);
  }
  return map;
}

async function loadRequestContext() {
  const [requests, profiles, produce, estimates, combined, contributions, farms, images, offers] =
    await Promise.all([
      listBusinessResource("requests"),
      listBusinessResource("profiles"),
      listBusinessResource("produce"),
      listBusinessResource("estimates"),
      listBusinessResource("combined"),
      listBusinessResource("combined_contributions"),
      listBusinessResource("farms"),
      listBusinessResource("produce_images"),
      listBusinessResource("offers"),
    ]);
  return {
    requests,
    profiles: indexById(profiles),
    produce: indexById(produce),
    estimates: indexById(estimates),
    combined: indexById(combined),
    contributions,
    farms: indexById(farms),
    images,
    offers,
  };
}

export async function getAllPurchaseRequests() {
  try {
    const context = await loadRequestContext();
    return {
      ok: true,
      data: context.requests.map((row) => mapRequestRow(row, context)),
      corrupted: false,
    };
  } catch {
    return { ok: false, data: [], corrupted: false, errorKey: "errors.backendUnavailable" };
  }
}

export async function getRequestsForBuyer(buyerId) {
  const state = await getAllPurchaseRequests();
  if (!state.ok) return { ok: false, requests: [], errorKey: state.errorKey };
  const requests = state.data
    .filter((request) => request.buyerId === buyerId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, requests, corrupted: state.corrupted };
}

export async function getRequestsForSeller(sellerId) {
  const state = await getAllPurchaseRequests();
  if (!state.ok) return { ok: false, requests: [], errorKey: state.errorKey };
  const requests = state.data
    .filter((request) => request.sellerId === sellerId)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? "").localeCompare(String(a.updatedAt ?? a.createdAt ?? "")));
  return { ok: true, requests, corrupted: state.corrupted };
}

export async function getPurchaseRequestById(requestId) {
  const state = await getAllPurchaseRequests();
  return state.ok
    ? state.data.find((request) => request.id === requestId) ?? null
    : null;
}

export async function createPurchaseRequest(request) {
  const context = await loadRequestContext();
  const listingMap = request.listingKind === "small_farmer"
    ? context.produce
    : request.listingKind === "farmer_individual"
      ? context.estimates
      : context.combined;
  const listing = listingMap.get(request.listingId);
  if (!listing) throw new Error("Listing not found");
  const payload = mapRequestPayload({ ...request, listingId: listing.id });
  const created = await createBusinessResource("requests", payload);
  return { ...request, id: created.legacy_id ?? created.id };
}

export async function updatePurchaseRequest(requestId, request) {
  const context = await loadRequestContext();
  const currentRow = context.requests.find((row) => row.id === requestId || row.legacy_id === requestId);
  if (!currentRow) throw new Error("Request not found");
  const current = mapRequestRow(currentRow, context);
  const listingId = request.listingKind === "small_farmer"
    ? currentRow.produce_listing_id
    : request.listingKind === "farmer_individual"
      ? currentRow.harvest_estimate_id
      : currentRow.combined_listing_id;
  const payload = mapRequestPayload({ ...request, listingId });
  delete payload.legacy_id;
  await updateBusinessResource("requests", currentRow.id, payload);

  const existingCount = current.negotiationHistory.length;
  const newEntries = (request.negotiationHistory ?? []).slice(existingCount);
  for (const entry of newEntries) {
    await createBusinessResource("offers", {
      request_id: currentRow.id,
      actor_profile_id: entry.actorRole === "buyer" ? current.buyerId : current.sellerId,
      actor_role: entry.actorRole,
      action: entry.action,
      quantity: entry.quantity,
      unit: entry.unit,
      price_per_unit: entry.pricePerUnit,
      message: entry.message ?? "",
      created_at: entry.timestamp,
    });
  }
  return request;
}

export async function getReservedBuyerKgForListing(
  listingId,
  excludeRequestId = null,
  requests = null,
) {
  if (!listingId) return 0;
  const state = requests
    ? { ok: true, data: requests }
    : await getAllPurchaseRequests();
  if (!state.ok) return 0;
  let totalKg = 0;
  for (const request of state.data) {
    if (request.listingId !== listingId || request.id === excludeRequestId) continue;
    if (
      request.stockReserved &&
      ["accepted", "confirmed", "completed"].includes(request.status)
    ) {
      totalKg += Number(request.agreedQuantityKg || request.requestedQuantityKg || 0);
    }
  }
  return Math.round(totalKg * 1000) / 1000;
}

export async function getNotificationsForUser(userId) {
  try {
    const rows = await listBusinessResource("notifications");
    const notifications = rows
      .filter((row) => row.owner_profile_id === userId)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((row) => ({
        id: row.legacy_id ?? row.id,
        userId: row.owner_profile_id,
        type: row.type,
        titleKey: row.title_key,
        bodyKey: row.body_key,
        params: row.params ?? {},
        linkUrl: row.link_url ?? "",
        refId: row.ref_id ?? "",
        eventKey: row.event_key ?? "",
        read: row.read ?? false,
        createdAt: row.created_at,
      }));
    return { ok: true, notifications };
  } catch {
    return { ok: false, notifications: [], errorKey: "errors.backendUnavailable" };
  }
}

export async function getUnreadNotificationCount(userId) {
  const result = await getNotificationsForUser(userId);
  return result.ok
    ? result.notifications.filter((notification) => !notification.read).length
    : 0;
}

export async function addNotificationIfUnique(notificationInput) {
  try {
    const result = await getNotificationsForUser(notificationInput.userId);
    if (!result.ok) return { ok: false };
    if (
      notificationInput.eventKey &&
      result.notifications.some((notification) =>
        notification.eventKey === notificationInput.eventKey)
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
    await createBusinessResource("notifications", {
      legacy_id: entry.id,
      event_key: entry.eventKey,
      type: entry.type,
      title_key: entry.titleKey,
      body_key: entry.bodyKey,
      params: entry.params,
      link_url: entry.linkUrl,
      ref_id: entry.refId,
      read: false,
      created_at: entry.createdAt,
    });
    return { ok: true, notification: entry };
  } catch {
    return { ok: false };
  }
}

async function updateNotificationRead(userId, notificationId, readAll) {
  try {
    const rows = await listBusinessResource("notifications");
    const matching = rows.filter((row) =>
      row.owner_profile_id === userId &&
      (readAll || (row.legacy_id ?? row.id) === notificationId)
    );
    await Promise.all(matching.map((row) =>
      updateBusinessResource("notifications", row.id, { read: true })
    ));
    return true;
  } catch {
    return false;
  }
}

export async function markNotificationRead(userId, notificationId) {
  return updateNotificationRead(userId, notificationId, false);
}

export async function markAllNotificationsRead(userId) {
  return updateNotificationRead(userId, null, true);
}

export async function getSavedBuyerFilters(buyerId, scope) {
  if (!buyerId) return null;
  try {
    const profiles = await listBusinessResource("profiles");
    const profile = profiles.find((item) => item.id === buyerId);
    return profile?.role_details?.buyerFilters?.[scope] ?? null;
  } catch {
    return null;
  }
}

export async function saveBuyerFilters(buyerId, scope, filters) {
  if (!buyerId) return;
  try {
    const profiles = await listBusinessResource("profiles");
    const profile = profiles.find((item) => item.id === buyerId);
    if (!profile) return;
    const roleDetails = profile.role_details ?? {};
    await updateBusinessResource("profiles", buyerId, {
      role_details: {
        ...roleDetails,
        buyerFilters: {
          ...(roleDetails.buyerFilters ?? {}),
          [scope]: filters,
        },
      },
    });
  } catch {
    // Preserve prior UI behavior: filter persistence failure is non-fatal.
  }
}
