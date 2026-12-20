/**
 * Role-isolated, strictly read-only tool handlers for KrishiConnect Native Voice Assistants.
 * - Never executes transactions (no accept, reject, counteroffer, publish, or delete).
 * - Never allows arbitrary account IDs; always uses the authenticated session account.
 * - Routes financial math strictly through the deterministic `price-profit-engine.mjs`.
 */

import { apiRequest } from "../services/api-client.js";
import { getCurrentLanguage } from "../onboarding/language.js";
import { isStorageAvailable } from "../onboarding/storage.js";

let enginePromise = null;
async function loadPriceProfitEngine() {
  if (!enginePromise) {
    enginePromise = import("../../../farmer/js/price-profit-engine.mjs");
  }
  return enginePromise;
}

function hasValidCoordsLocal(loc) {
  if (!loc || typeof loc !== "object") return false;
  const lat = loc.lat;
  const lng = loc.lng;
  if (lat === null || lat === undefined || String(lat).trim() === "") return false;
  if (lng === null || lng === undefined || String(lng).trim() === "") return false;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  return (
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lngNum >= -180 &&
    lngNum <= 180
  );
}

function readArraySafe(key) {
  if (!isStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getPageContextSummary(portalRole) {
  const heading = document.querySelector("main h1, h1")?.textContent?.trim() || document.title;
  const subHeadings = Array.from(document.querySelectorAll("main h2"))
    .slice(0, 6)
    .map((el) => el.textContent.trim())
    .filter(Boolean);
  const visibleActions = Array.from(document.querySelectorAll("main button, main a.kc-btn"))
    .slice(0, 12)
    .map((el) => el.textContent.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  return {
    portalRole,
    pageTitle: document.title,
    pathname: window.location.pathname,
    activeLanguage: getCurrentLanguage(),
    mainHeading: heading,
    sectionHeadings: subHeadings,
    visibleButtonsAndActions: [...new Set(visibleActions)],
  };
}

async function resolveRoutesForEngineInput(engineInput) {
  if (!engineInput || engineInput.deliveryResponsibility !== "farmer_delivers") {
    return {};
  }
  const buyerLoc = engineInput.buyerLocation;
  if (!hasValidCoordsLocal(buyerLoc)) {
    return {};
  }
  const validOrigins = (engineInput.origins ?? []).filter((o) => hasValidCoordsLocal(o.location));
  if (validOrigins.length === 0) {
    return {};
  }

  const routesMap = {};
  try {
    if (validOrigins.length === 1 && engineInput.origins.length === 1) {
      const o = validOrigins[0];
      const query = new URLSearchParams({
        originLat: String(o.location.lat),
        originLng: String(o.location.lng),
        destLat: String(buyerLoc.lat),
        destLng: String(buyerLoc.lng),
      });
      const res = await apiRequest(`/route/driving?${query.toString()}`);
      routesMap[o.farmId] = res.data;
    } else {
      const res = await apiRequest("/route/legs", {
        method: "POST",
        body: JSON.stringify({
          legs: validOrigins.map((o) => ({
            id: o.farmId,
            originLat: o.location.lat,
            originLng: o.location.lng,
            destLat: buyerLoc.lat,
            destLng: buyerLoc.lng,
          })),
        }),
      });
      for (const leg of res.data?.legs ?? []) {
        routesMap[leg.id] = leg.available
          ? leg
          : { available: false, errorCode: leg.error?.code || "OSRM_UNAVAILABLE" };
      }
    }
  } catch {
    // Route unavailable: deterministic engine marks roadDistance missing without fallback
  }
  return routesMap;
}

/**
 * Execute one read-only tool call on behalf of the authenticated Small Farmer or Farmer.
 */
export async function executeVoiceToolCall({ portalRole, account, name, args = {} }) {
  if (!account || account.role !== portalRole) {
    return { ok: false, error: "UNAUTHORIZED_PORTAL_CONTEXT" };
  }

  if (name === "get_current_page_context") {
    return { ok: true, data: getPageContextSummary(portalRole) };
  }

  if (portalRole === "small-farmer") {
    if (name === "get_small_farmer_listings") {
      const listings = readArraySafe("krishiconnect_small_farmer_produce")
        .filter((item) => item && item.accountId === account.id)
        .map((item) => ({
          id: item.id,
          cropId: item.crop_id,
          produceName: item.produce_name,
          categoryId: item.category_id,
          quantity: item.quantity,
          unit: item.unit,
          grade: item.grade,
          expectedPricePerKg: item.expectedPricePerKg,
          sellingPreference: item.sellingPreference,
          harvestDate: item.harvestDate,
          hasConfirmedFarmLocation: Boolean(
            item.farmLocation?.village || item.farmLocation?.district || item.farmLocation?.pinCode,
          ),
          status: item.status,
        }));
      return { ok: true, count: listings.length, listings };
    }

    if (name === "get_small_farmer_buyer_offers") {
      const offers = readArraySafe("krishiconnect_purchase_requests")
        .filter((r) => r && r.sellerId === account.id)
        .map((r) => ({
          requestId: r.id,
          buyerName: r.buyerName,
          cropName: r.cropName,
          gradeId: r.gradeId,
          requestedQuantity: r.requestedQuantity,
          requestedUnit: r.requestedUnit,
          expectedPricePerUnit: r.expectedPricePerUnit,
          latestOfferedQuantity: r.latestOfferedQuantity,
          latestOfferedUnit: r.latestOfferedUnit,
          latestOfferedPricePerUnit: r.latestOfferedPricePerUnit,
          latestOfferBy: r.latestOfferBy,
          status: r.status,
          stockReserved: Boolean(r.stockReserved),
          fulfilmentPreference: r.fulfilmentPreference,
        }));
      return { ok: true, count: offers.length, offers };
    }

    return { ok: false, error: `TOOL_NOT_ALLOWED_FOR_SMALL_FARMER:${name}` };
  }

  if (portalRole === "farmer") {
    const farms = readArraySafe("krishiconnect_farmer_farms").filter((f) => f.accountId === account.id);
    const estimates = readArraySafe("krishiconnect_farmer_estimates").filter((e) => e.accountId === account.id);
    const combinedListings = readArraySafe("krishiconnect_farmer_combined_listings").filter(
      (c) => c.accountId === account.id,
    );
    const requests = readArraySafe("krishiconnect_purchase_requests").filter((r) => r.sellerId === account.id);

    if (name === "get_farmer_farms") {
      return {
        ok: true,
        count: farms.length,
        farms: farms.map((f) => ({
          id: f.id,
          name: f.name,
          farmCode: f.farmCode,
          area: f.area,
          areaUnit: f.areaUnit,
          managementType: f.managementType,
          location: f.location,
          hasGpsCoordinates: hasValidCoordsLocal(f.location),
          crops: f.crops,
          season: f.season,
        })),
      };
    }

    if (name === "get_farmer_estimates") {
      return {
        ok: true,
        count: estimates.length,
        estimates: estimates.map((e) => ({
          id: e.id,
          farmId: e.farmId,
          farmName: e.farmSnapshot?.name || "",
          cropId: e.cropId,
          cropName: e.cropName,
          estimatedTotalQuantity: e.estimatedTotalQuantity,
          actualHarvestedQuantity: e.actualHarvestedQuantity,
          soldQuantity: e.soldQuantity,
          unit: e.unit,
          expectedPricePerKg: e.expectedPricePerKg,
          expectedHarvestDate: e.expectedHarvestDate,
          visibility: e.visibility,
          harvestStatus: e.harvestStatus,
          listingStatus: e.listingStatus,
        })),
      };
    }

    if (name === "get_farmer_combined_listings") {
      return {
        ok: true,
        count: combinedListings.length,
        combinedListings: combinedListings.map((c) => ({
          id: c.id,
          cropId: c.cropId,
          cropName: c.cropName,
          totalEstimatedQuantity: c.totalEstimatedQuantity,
          totalActualQuantity: c.totalActualQuantity,
          displayUnit: c.displayUnit,
          expectedPricePerKg: c.expectedPricePerKg,
          visibility: c.visibility,
          harvestStatus: c.harvestStatus,
          listingStatus: c.listingStatus,
          contributions: (c.contributions ?? []).map((x) => ({
            farmId: x.farmId,
            farmName: x.farmName,
            quantity: x.quantity,
            unit: x.unit,
          })),
        })),
      };
    }

    if (name === "get_farmer_buyer_offers_and_orders") {
      return {
        ok: true,
        count: requests.length,
        offersAndOrders: requests.map((r) => ({
          requestId: r.id,
          buyerName: r.buyerName,
          listingKind: r.listingKind,
          cropId: r.cropId,
          cropName: r.cropName,
          gradeId: r.gradeId,
          requestedQuantity: r.requestedQuantity,
          requestedUnit: r.requestedUnit,
          expectedPricePerUnit: r.expectedPricePerUnit,
          priceUnit: r.priceUnit ?? null,
          latestOfferedQuantity: r.latestOfferedQuantity,
          latestOfferedUnit: r.latestOfferedUnit,
          latestOfferedPricePerUnit: r.latestOfferedPricePerUnit,
          latestOfferedPriceUnit: r.latestOfferedPriceUnit ?? null,
          agreedQuantity: r.agreedQuantity,
          agreedPricePerUnit: r.agreedPricePerUnit,
          fulfilmentPreference: r.fulfilmentPreference,
          status: r.status,
          stockReserved: Boolean(r.stockReserved),
          buyerHasGps: hasValidCoordsLocal(r.buyerDeliveryLocation),
        })),
      };
    }

    if (name === "calculate_offer_price_and_profit") {
      const req = requests.find((r) => r.id === String(args?.requestId ?? "").trim());
      if (!req) {
        return {
          ok: false,
          error: "REQUEST_NOT_FOUND_FOR_AUTHENTICATED_FARMER",
        };
      }

      const overrides = {};
      const allowedFields = [
        "deliveryResponsibility",
        "journeyType",
        "transportCost",
        "packagingCost",
        "loadingUnloadingCost",
        "handlingCost",
        "tollsCost",
        "otherFarmerCosts",
        "transportReimbursement",
        "buyerDeductions",
        "paymentFees",
        "allocatedProductionCost",
      ];
      for (const f of allowedFields) {
        if (args && args[f] !== undefined && args[f] !== null) {
          if (f === "buyerDeductions") {
            overrides.otherBuyerDeductions = args[f];
          } else {
            overrides[f] = args[f];
          }
        }
      }

      const { buildEngineInputFromRequest, calculatePriceAndProfit } = await loadPriceProfitEngine();
      const baseInput = buildEngineInputFromRequest(req, {
        farms,
        estimates,
        combinedListings,
        overrides,
      });
      baseInput.osrmRoutesByFarmId = await resolveRoutesForEngineInput(baseInput);
      const calculation = calculatePriceAndProfit(baseInput);

      return {
        ok: true,
        advisoryOnly: true,
        calculation,
      };
    }

    if (name === "compare_farmer_offers") {
      const {
        buildEngineInputFromRequest,
        calculatePriceAndProfit,
        compareEligibleOffers,
      } = await loadPriceProfitEngine();
      const cropFilter = String(args?.cropId ?? "").trim().toLowerCase();
      const eligible = requests.filter(
        (r) =>
          ["submitted", "counteroffer", "accepted", "confirmed"].includes(r.status) &&
          (!cropFilter || String(r.cropId ?? "").toLowerCase() === cropFilter),
      );
      const entries = [];
      for (const req of eligible) {
        const input = buildEngineInputFromRequest(req, { farms, estimates, combinedListings });
        input.osrmRoutesByFarmId = await resolveRoutesForEngineInput(input);
        entries.push({
          requestId: req.id,
          buyerName: req.buyerName,
          status: req.status,
          analysis: calculatePriceAndProfit(input),
        });
      }
      return {
        ok: true,
        advisoryOnly: true,
        comparison: compareEligibleOffers(entries),
      };
    }
  }

  return { ok: false, error: `UNSUPPORTED_TOOL:${name}` };
}
