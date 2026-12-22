import { apiRequest, apiUploadFormData } from "../../shared/js/services/api-client.js";
import {
  createBusinessResource,
  deleteBusinessResource,
  listBusinessResource,
  updateBusinessResource,
} from "../../shared/js/services/supabase-data.js";
import { validateProduceItemDetails } from "./produce-catalogue.js";

const DRAFT_SOURCE = "sell-produce-draft";
const DRAFT_LEGACY_PREFIX = "sf-draft:";

function draftLegacyId(accountId) {
  return `${DRAFT_LEGACY_PREFIX}${accountId}`;
}

function mapListing(row, imageId = null) {
  return {
    id: row.id,
    accountId: row.owner_profile_id,
    category_id: row.category_id,
    crop_id: row.crop_id,
    produce_name: row.produce_name,
    quantity: Number(row.quantity),
    unit: row.unit,
    grade: row.grade,
    harvestDate: row.harvest_date ?? "",
    expectedPricePerKg: row.expected_price_per_kg ?? null,
    sellingPreference: row.selling_preference ?? "",
    description: row.description ?? "",
    farmLocation: row.farm_location ?? null,
    imageId,
    source: row.source,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toListingPayload(item, accountId) {
  return {
    legacy_id: item.id ?? undefined,
    owner_profile_id: accountId,
    category_id: item.category_id,
    crop_id: item.crop_id,
    produce_name: String(item.produce_name ?? "").trim(),
    quantity: Number(item.quantity),
    unit: item.unit,
    grade: item.grade,
    harvest_date: item.harvestDate || null,
    expected_price_per_kg:
      item.expectedPricePerKg !== "" &&
      item.expectedPricePerKg !== null &&
      item.expectedPricePerKg !== undefined
        ? Number(item.expectedPricePerKg)
        : null,
    selling_preference: item.sellingPreference,
    description: String(item.description ?? "").trim(),
    farm_location: item.farmLocation ?? {},
    source: item.source,
    status: item.status ?? "active",
  };
}

async function findDraftRecord(accountId) {
  const rows = await listBusinessResource("produce");
  return rows.find(
    (row) =>
      row.owner_profile_id === accountId &&
      row.source === DRAFT_SOURCE &&
      row.legacy_id === draftLegacyId(accountId),
  ) ?? null;
}

function draftPayload(accountId, draft) {
  return {
    legacy_id: draftLegacyId(accountId),
    category_id: "draft",
    crop_id: "draft",
    produce_name: "Sell produce draft",
    quantity: 1,
    unit: "kg",
    grade: "grade_a",
    description: JSON.stringify({
      ...draft,
      accountId,
      updatedAt: new Date().toISOString(),
    }),
    source: DRAFT_SOURCE,
    status: "paused",
  };
}

async function ensureDraftRecord(accountId) {
  const existing = await findDraftRecord(accountId);
  if (existing) return existing;
  return createBusinessResource("produce", draftPayload(accountId, {}));
}

async function findImageRecord(imageId) {
  if (!imageId) return null;
  const rows = await listBusinessResource("produce_images");
  return rows.find((row) => row.id === imageId || row.legacy_id === imageId) ?? null;
}

async function getImageBlob(record) {
  const result = await apiRequest(`/business/images/${record.id}/signed-url`);
  const signedUrl = result?.data?.signedUrl;
  if (!signedUrl) throw new Error("SIGNED_URL_MISSING");
  const response = await fetch(signedUrl);
  if (!response.ok) throw new Error("IMAGE_FETCH_FAILED");
  return response.blob();
}

export async function saveProduceImageBlob(blob, meta = {}, accountId) {
  if (!blob) {
    return { ok: false, errorKey: "sellProduce.errors.noImageSelected" };
  }
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }

  try {
    const draftRecord = await ensureDraftRecord(accountId);
    const formData = new FormData();
    formData.append("image", blob, meta.fileName ?? "produce.jpg");
    formData.append("kind", "small-farmer");
    formData.append("legacyId", `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    formData.append("listingId", draftRecord.id);
    const result = await apiUploadFormData("/business/images", formData);
    return { ok: true, imageId: result.data.id };
  } catch (error) {
    const isQuota = error?.status === 413;
    return {
      ok: false,
      errorKey: isQuota ? "produceErrors.imageQuota" : "produceErrors.imageStorageFailed",
    };
  }
}

export async function getProduceImageRecord(imageId) {
  if (!imageId) {
    return { ok: true, record: null, missing: true };
  }
  try {
    const record = await findImageRecord(imageId);
    if (!record) {
      return { ok: true, record: null, missing: true };
    }
    const blob = await getImageBlob(record);
    return {
      ok: true,
      record: { ...record, imageId: record.id, blob },
      missing: false,
    };
  } catch {
    return { ok: false, errorKey: "produceErrors.imageStorageFailed" };
  }
}

export async function deleteProduceImageBlob(imageId) {
  if (!imageId) return true;
  try {
    const record = await findImageRecord(imageId);
    if (!record) return true;
    await apiRequest(`/business/images/${record.id}`, { method: "DELETE" });
    return true;
  } catch {
    return false;
  }
}

export async function createStoredImageObjectUrl(imageId) {
  const result = await getProduceImageRecord(imageId);
  if (!result.ok) return { ok: false, url: null };
  if (result.missing || !result.record?.blob) {
    return { ok: true, url: null, missing: true };
  }
  return {
    ok: true,
    url: URL.createObjectURL(result.record.blob),
    missing: false,
  };
}

export async function getSellProduceDraft(accountId) {
  if (!accountId) return null;
  try {
    const record = await findDraftRecord(accountId);
    if (!record) return null;
    const parsed = JSON.parse(record.description);
    if (!parsed || typeof parsed !== "object" || parsed.accountId !== accountId) {
      return null;
    }
    if (!Array.isArray(parsed.items)) parsed.items = [];
    return parsed;
  } catch {
    return null;
  }
}

export async function saveSellProduceDraft(accountId, draft) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  try {
    const payload = draftPayload(accountId, draft);
    const existing = await findDraftRecord(accountId);
    const saved = existing
      ? await updateBusinessResource("produce", existing.id, payload)
      : await createBusinessResource("produce", payload);
    return { ok: true, draft: JSON.parse(saved.description) };
  } catch {
    return { ok: false, errorKey: "errors.backendUnavailable" };
  }
}

async function isImageIdReferencedByListings(imageId, excludeListingIds = []) {
  if (!imageId) return false;
  const state = await getListingsForAccount(null);
  if (!state.ok) return false;
  return state.listings.some(
    (item) => item.imageId === imageId && !excludeListingIds.includes(item.id),
  );
}

export async function clearSellProduceDraft(accountId, { removeUnreferencedImage = true } = {}) {
  try {
    const existing = await getSellProduceDraft(accountId);
    const record = await findDraftRecord(accountId);
    if (record) {
      await deleteBusinessResource("produce", record.id);
    }
    if (
      removeUnreferencedImage &&
      existing?.imageId &&
      !(await isImageIdReferencedByListings(existing.imageId))
    ) {
      await deleteProduceImageBlob(existing.imageId);
    }
  } catch {
    // The caller can continue when the draft cleanup fails.
  }
}

export async function getListingsForAccount(accountId) {
  try {
    const [rows, images] = await Promise.all([
      listBusinessResource("produce"),
      listBusinessResource("produce_images"),
    ]);
    const imageByListing = new Map(
      images
        .filter((image) => image.listing_id)
        .map((image) => [image.listing_id, image.id]),
    );
    const listings = rows
      .filter(
        (row) =>
          row.status === "active" &&
          row.source !== DRAFT_SOURCE &&
          (!accountId || row.owner_profile_id === accountId),
      )
      .map((row) => mapListing(row, imageByListing.get(row.id)))
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
    return { ok: true, listings, corrupted: false };
  } catch {
    return { ok: false, listings: [], corrupted: false, errorKey: "errors.backendUnavailable" };
  }
}

export async function getListingById(accountId, listingId) {
  if (!accountId || !listingId) return null;
  const state = await getListingsForAccount(accountId);
  return state.ok
    ? state.listings.find((item) => item.id === listingId) ?? null
    : null;
}

export async function submitProduceListings({ accountId, items, imageId = null }) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.unauthorizedDashboard" };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, errorKey: "produceErrors.noItemsToSubmit" };
  }
  for (const item of items) {
    if (!validateProduceItemDetails(item).valid) {
      return { ok: false, errorKey: "validation.fixErrors" };
    }
  }

  const effectiveImageId = imageId ?? items.find((item) => item.imageId)?.imageId ?? null;
  if (effectiveImageId) {
    const imageCheck = await getProduceImageRecord(effectiveImageId);
    if (!imageCheck.ok || imageCheck.missing) {
      return { ok: false, errorKey: "produceErrors.imageMissingOnSubmit" };
    }
  }

  try {
    const createdRows = await Promise.all(
      items.map((item, index) =>
        createBusinessResource(
          "produce",
          toListingPayload(
            {
              ...item,
              id: undefined,
              source: item.source ?? (effectiveImageId ? "gemini" : "manual"),
              status: "active",
            },
            accountId,
          ),
        ),
      ),
    );
    const created = createdRows.map((row) => mapListing(row));
    const imageItemIndex = items.findIndex(
      (item) => item.useUploadedImage !== false,
    );
    if (effectiveImageId && imageItemIndex >= 0) {
      const imageRecord = await findImageRecord(effectiveImageId);
      if (imageRecord) {
        await updateBusinessResource("produce_images", imageRecord.id, {
          listing_id: createdRows[imageItemIndex].id,
        });
      }
      created[imageItemIndex].imageId = effectiveImageId;
    }
    await clearSellProduceDraft(accountId, { removeUnreferencedImage: false });
    return { ok: true, created };
  } catch {
    return { ok: false, errorKey: "errors.backendUnavailable" };
  }
}

export async function updateProduceListing(accountId, listingId, updatedItem) {
  const check = validateProduceItemDetails(updatedItem);
  if (!check.valid) {
    return { ok: false, errorKey: "validation.fixErrors" };
  }
  try {
    const existing = await getListingById(accountId, listingId);
    if (!existing) {
      return { ok: false, errorKey: "produceErrors.listingNotFound" };
    }
    const row = await updateBusinessResource(
      "produce",
      listingId,
      toListingPayload(
        {
          ...existing,
          ...updatedItem,
          source: existing.source,
          status: existing.status,
        },
        accountId,
      ),
    );
    return { ok: true, listing: mapListing(row, existing.imageId) };
  } catch {
    return { ok: false, errorKey: "errors.backendUnavailable" };
  }
}

async function hasActiveBuyerCommitment(listingId) {
  try {
    const requests = await listBusinessResource("requests");
    return requests.some(
      (request) =>
        request.produce_listing_id === listingId &&
        request.stock_reserved &&
        ["accepted", "confirmed", "completed"].includes(request.status),
    );
  } catch {
    return false;
  }
}

export async function deleteProduceListing(accountId, listingId) {
  try {
    const target = await getListingById(accountId, listingId);
    if (!target) {
      return { ok: false, errorKey: "produceErrors.listingNotFound" };
    }
    if (await hasActiveBuyerCommitment(listingId)) {
      return { ok: false, errorKey: "sellerOffers.hasActiveBuyerCommitment" };
    }
    await deleteBusinessResource("produce", listingId);
    if (target.imageId) {
      const remaining = await getListingsForAccount(accountId);
      const draft = await getSellProduceDraft(accountId);
      const stillUsed =
        remaining.ok &&
        remaining.listings.some((item) => item.imageId === target.imageId);
      if (!stillUsed && draft?.imageId !== target.imageId) {
        await deleteProduceImageBlob(target.imageId);
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, errorKey: "errors.backendUnavailable" };
  }
}
