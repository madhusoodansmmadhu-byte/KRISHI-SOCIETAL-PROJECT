/**
 * Deterministic Farmer Price and Profit Engine.
 *
 * Pure JavaScript calculation module shared by:
 * - Farmer Portal Buyer Offers & My Orders analysis UI
 * - Farmer Native Voice Assistant read-only function tools
 * - Automated Node unit tests
 *
 * Mandatory rules:
 * - Zero AI/LLM arithmetic.
 * - Never invents prices, transport charges, road distances, or production costs.
 * - Never treats Net Sale Proceeds as "Profit" unless allocated production cost is supplied.
 * - Never averages GPS coordinates or naively merges multi-farm stops for combined listings.
 */

const UNIT_FACTORS_KG = Object.freeze({
  kg: 1,
  quintal: 100,
  tonne: 1000,
  ton: 1000,
});

export function normalizeQuantityUnit(unit) {
  const raw = String(unit ?? "").trim().toLowerCase();
  if (raw === "ton") return "tonne";
  if (raw === "kg" || raw === "quintal" || raw === "tonne") return raw;
  return "";
}

export function convertQuantityUnit(quantity, fromUnit, toUnit) {
  const qty = Number(quantity);
  const fromNorm = normalizeQuantityUnit(fromUnit);
  const toNorm = normalizeQuantityUnit(toUnit);
  if (!Number.isFinite(qty) || qty < 0 || !fromNorm || !toNorm) {
    return null;
  }
  const kg = qty * UNIT_FACTORS_KG[fromNorm];
  return Math.round((kg / UNIT_FACTORS_KG[toNorm]) * 1000000) / 1000000;
}

function roundCurrency(val) {
  return Math.round(Number(val) * 100) / 100;
}

function parseNonNegativeCost(value, fieldName, errors) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return 0;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    errors.push(`invalid_${fieldName}`);
    return 0;
  }
  return roundCurrency(num);
}

export function hasValidGpsCoords(loc) {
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

/**
 * Evaluate route leg metadata for single-farm or combined multi-farm origins.
 * Expects optional pre-fetched OSRM leg results keyed by `farmId` (`osrmRoutesByFarmId`).
 */
export function evaluateOriginRoutes({
  origins = [],
  buyerLocation = null,
  deliveryResponsibility = "buyer_collects",
  journeyType = "one_way",
  osrmRoutesByFarmId = {},
}) {
  const buyerHasCoords = hasValidGpsCoords(buyerLocation);
  const multiplier = journeyType === "return_trip" ? 2 : 1;

  const legs = (Array.isArray(origins) ? origins : []).map((origin, index) => {
    const farmId = origin.farmId || `origin_${index}`;
    const farmHasCoords = hasValidGpsCoords(origin.location);
    const osrm = osrmRoutesByFarmId?.[farmId] ?? null;

    if (deliveryResponsibility !== "farmer_delivers") {
      return {
        farmId,
        farmName: origin.farmName || "",
        allocatedQuantity: origin.quantity ?? null,
        allocatedUnit: origin.unit || "",
        hasFarmCoordinates: farmHasCoords,
        hasBuyerCoordinates: buyerHasCoords,
        available: false,
        status: "not_required_buyer_collects",
        oneWayDistanceKm: null,
        effectiveDistanceKm: null,
        durationMinutes: null,
      };
    }

    if (!farmHasCoords || !buyerHasCoords) {
      return {
        farmId,
        farmName: origin.farmName || "",
        allocatedQuantity: origin.quantity ?? null,
        allocatedUnit: origin.unit || "",
        hasFarmCoordinates: farmHasCoords,
        hasBuyerCoordinates: buyerHasCoords,
        available: false,
        status: !farmHasCoords ? "missing_farm_coordinates" : "missing_buyer_coordinates",
        oneWayDistanceKm: null,
        effectiveDistanceKm: null,
        durationMinutes: null,
      };
    }

    if (osrm && osrm.available && Number.isFinite(Number(osrm.distanceKm))) {
      const oneWay = Math.round(Number(osrm.distanceKm) * 100) / 100;
      const effective = Math.round(oneWay * multiplier * 100) / 100;
      return {
        farmId,
        farmName: origin.farmName || "",
        allocatedQuantity: origin.quantity ?? null,
        allocatedUnit: origin.unit || "",
        hasFarmCoordinates: true,
        hasBuyerCoordinates: true,
        available: true,
        status: "osrm_resolved",
        oneWayDistanceKm: oneWay,
        effectiveDistanceKm: effective,
        durationMinutes: Number.isFinite(Number(osrm.durationMinutes))
          ? Math.round(Number(osrm.durationMinutes) * multiplier * 10) / 10
          : null,
        cached: Boolean(osrm.cached),
        isPublicDemoServer: Boolean(osrm.isPublicDemoServer),
      };
    }

    return {
      farmId,
      farmName: origin.farmName || "",
      allocatedQuantity: origin.quantity ?? null,
      allocatedUnit: origin.unit || "",
      hasFarmCoordinates: true,
      hasBuyerCoordinates: true,
      available: false,
      status: osrm?.errorCode || "route_not_fetched_or_unavailable",
      oneWayDistanceKm: null,
      effectiveDistanceKm: null,
      durationMinutes: null,
    };
  });

  const isMultiFarm = legs.length > 1;
  const resolvedLegs = legs.filter((l) => l.available);
  const singleLeg = !isMultiFarm && resolvedLegs.length === 1 ? resolvedLegs[0] : null;

  return {
    isMultiFarm,
    buyerHasCoords,
    legs,
    allRoutesResolved: legs.length > 0 && resolvedLegs.length === legs.length,
    singleRouteDistanceKm: singleLeg ? singleLeg.oneWayDistanceKm : null,
    singleEffectiveDistanceKm: singleLeg ? singleLeg.effectiveDistanceKm : null,
    singleDurationMinutes: singleLeg ? singleLeg.durationMinutes : null,
  };
}

/**
 * Deterministic calculation for an offer or what-if scenario.
 */
export function calculatePriceAndProfit(input = {}) {
  const missingInputs = [];
  const validationErrors = [];
  const warnings = [];

  const qtyRaw = input.quantity;
  const qtyNum = Number(qtyRaw);
  const qtyUnit = normalizeQuantityUnit(input.quantityUnit);

  if (qtyRaw === null || qtyRaw === undefined || String(qtyRaw).trim() === "" || !Number.isFinite(qtyNum) || qtyNum <= 0) {
    missingInputs.push("quantity");
  }
  if (!qtyUnit) {
    missingInputs.push("quantityUnit");
  }

  const priceRaw = input.offerPrice;
  const hasPrice = priceRaw !== null && priceRaw !== undefined && String(priceRaw).trim() !== "";
  const unitPrice = hasPrice ? Number(priceRaw) : null;
  if (!hasPrice) {
    missingInputs.push("offerPrice");
  } else if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    validationErrors.push("invalid_offerPrice");
  }

  const priceUnit = normalizeQuantityUnit(input.priceUnit);
  if (hasPrice && !priceUnit) {
    missingInputs.push("priceUnit");
    warnings.push("price_unit_ambiguous");
  }

  const quantityInKg =
    Number.isFinite(qtyNum) && qtyNum > 0 && qtyUnit ? convertQuantityUnit(qtyNum, qtyUnit, "kg") : null;
  const quantityInPriceUnit =
    Number.isFinite(qtyNum) && qtyNum > 0 && qtyUnit && priceUnit
      ? convertQuantityUnit(qtyNum, qtyUnit, priceUnit)
      : null;

  const canComputeRevenue =
    quantityInPriceUnit !== null &&
    hasPrice &&
    Number.isFinite(unitPrice) &&
    unitPrice >= 0 &&
    Boolean(priceUnit);

  const grossRevenue = canComputeRevenue ? roundCurrency(quantityInPriceUnit * unitPrice) : null;

  const deliveryResponsibility =
    input.deliveryResponsibility === "farmer_delivers" ? "farmer_delivers" : "buyer_collects";
  const journeyType = input.journeyType === "return_trip" ? "return_trip" : "one_way";

  const origins = Array.isArray(input.origins) ? input.origins : [];
  const routeEval = evaluateOriginRoutes({
    origins,
    buyerLocation: input.buyerLocation ?? null,
    deliveryResponsibility,
    journeyType,
    osrmRoutesByFarmId: input.osrmRoutesByFarmId ?? {},
  });

  // Parse itemized expenses safely (preventing double-counting between farmer-paid vs buyer-deducted)
  const packagingCost = parseNonNegativeCost(input.packagingCost, "packagingCost", validationErrors);
  const loadingUnloadingCost = parseNonNegativeCost(
    input.loadingUnloadingCost,
    "loadingUnloadingCost",
    validationErrors,
  );
  const handlingCost = parseNonNegativeCost(input.handlingCost, "handlingCost", validationErrors);
  const tollsCost =
    deliveryResponsibility === "farmer_delivers"
      ? parseNonNegativeCost(input.tollsCost, "tollsCost", validationErrors)
      : 0;
  const otherFarmerCosts = parseNonNegativeCost(input.otherFarmerCosts, "otherFarmerCosts", validationErrors);

  const transportReimbursement = parseNonNegativeCost(
    input.transportReimbursement,
    "transportReimbursement",
    validationErrors,
  );

  // Deductions subtracted from farmer's payout (buyer-arranged transport deducted, payment fees, other deductions)
  const buyerTransportDeduction = parseNonNegativeCost(
    input.buyerTransportDeduction,
    "buyerTransportDeduction",
    validationErrors,
  );
  const paymentFees = parseNonNegativeCost(input.paymentFees, "paymentFees", validationErrors);
  const otherBuyerDeductions = parseNonNegativeCost(
    input.otherBuyerDeductions,
    "otherBuyerDeductions",
    validationErrors,
  );
  const totalBuyerDeductions = roundCurrency(
    buyerTransportDeduction + paymentFees + otherBuyerDeductions,
  );

  // Transport cost handling
  let transportExpense = 0;
  let transportCostSource = "none_buyer_collects";
  let transportInputStatus = "actual";
  let transportDependentIncomplete = false;

  if (deliveryResponsibility === "farmer_delivers") {
    const hasExplicitTransportCost =
      input.transportCost !== null &&
      input.transportCost !== undefined &&
      String(input.transportCost).trim() !== "";
    const explicitCostNum = hasExplicitTransportCost
      ? parseNonNegativeCost(input.transportCost, "transportCost", validationErrors)
      : null;

    const hasPerKmRate =
      input.estimatedRatePerKm !== null &&
      input.estimatedRatePerKm !== undefined &&
      String(input.estimatedRatePerKm).trim() !== "";
    const ratePerKmNum = hasPerKmRate
      ? parseNonNegativeCost(input.estimatedRatePerKm, "estimatedRatePerKm", validationErrors)
      : null;

    if (routeEval.isMultiFarm) {
      warnings.push("multi_farm_combined_origins");
      if (hasExplicitTransportCost) {
        transportExpense = explicitCostNum;
        transportCostSource =
          input.transportCostMode === "estimate" ? "user_estimate_quotation" : "actual_quotation";
        transportInputStatus = input.transportCostMode === "estimate" ? "estimated" : "actual";
      } else {
        transportDependentIncomplete = true;
        missingInputs.push("multiFarmTransportQuotation");
        transportCostSource = "missing_multi_farm_quotation";
        transportInputStatus = "incomplete";
      }
    } else if (hasExplicitTransportCost) {
      transportExpense = explicitCostNum;
      transportCostSource =
        input.transportCostMode === "estimate" ? "user_estimate_quotation" : "actual_quotation";
      transportInputStatus = input.transportCostMode === "estimate" ? "estimated" : "actual";
    } else if (hasPerKmRate && routeEval.singleEffectiveDistanceKm !== null) {
      transportExpense = roundCurrency(routeEval.singleEffectiveDistanceKm * ratePerKmNum);
      transportCostSource = "estimated_from_osrm_rate";
      transportInputStatus = "estimated";
      warnings.push("transport_estimated_from_rate");
    } else {
      transportDependentIncomplete = true;
      if (!routeEval.allRoutesResolved) {
        missingInputs.push("roadDistance");
      }
      missingInputs.push("transportCost");
      transportCostSource = "missing_transport_cost";
      transportInputStatus = "incomplete";
    }

    if (!routeEval.allRoutesResolved) {
      warnings.push("road_route_unavailable_or_unfetched");
    }
  } else {
    // Buyer collects: Farmer transport cost is 0 unless Buyer deducts transport from payout
    transportExpense = 0;
    if (input.transportCost !== null && input.transportCost !== undefined && Number(input.transportCost) > 0) {
      warnings.push("ignored_farmer_transport_in_buyer_collects");
    }
  }

  const totalFarmerPaidExpenses = roundCurrency(
    transportExpense + packagingCost + loadingUnloadingCost + handlingCost + tollsCost + otherFarmerCosts,
  );

  // Net Sale Proceeds = Gross Revenue + Transport Reimbursement - Farmer-Paid Expenses - Buyer Deductions
  const netSaleProceeds =
    grossRevenue !== null
      ? roundCurrency(grossRevenue + transportReimbursement - totalFarmerPaidExpenses - totalBuyerDeductions)
      : null;

  const hasProductionCost =
    input.allocatedProductionCost !== null &&
    input.allocatedProductionCost !== undefined &&
    String(input.allocatedProductionCost).trim() !== "";
  const allocatedProductionCost = hasProductionCost
    ? parseNonNegativeCost(input.allocatedProductionCost, "allocatedProductionCost", validationErrors)
    : null;

  if (!hasProductionCost) {
    missingInputs.push("allocatedProductionCost");
  }

  const netProfit =
    netSaleProceeds !== null && allocatedProductionCost !== null
      ? roundCurrency(netSaleProceeds - allocatedProductionCost)
      : null;

  const effectiveRealizedPerKg =
    netSaleProceeds !== null && quantityInKg > 0
      ? roundCurrency(netSaleProceeds / quantityInKg)
      : null;

  const isPriceAndProceedsComplete =
    validationErrors.length === 0 &&
    canComputeRevenue &&
    !transportDependentIncomplete;

  const isFullProfitComplete = isPriceAndProceedsComplete && netProfit !== null;

  return {
    requestId: input.requestId || "",
    cropId: input.cropId || "",
    cropName: input.cropName || "",
    gradeId: input.gradeId || "",
    gradeNamespace: input.gradeNamespace || "farmer",
    quantity: Number.isFinite(qtyNum) ? qtyNum : null,
    quantityUnit: qtyUnit || String(input.quantityUnit ?? ""),
    quantityInKg,
    offerPrice: unitPrice,
    priceUnit: priceUnit || null,
    quantityInPriceUnit,
    deliveryResponsibility,
    journeyType,
    originsCount: origins.length,
    isCombinedMultiFarm: routeEval.isMultiFarm,
    routeEvaluation: routeEval,
    grossRevenue,
    expensesBreakdown: {
      transportExpense,
      packagingCost,
      loadingUnloadingCost,
      handlingCost,
      tollsCost,
      otherFarmerCosts,
      totalFarmerPaidExpenses,
    },
    transportReimbursement,
    deductionsBreakdown: {
      buyerTransportDeduction,
      paymentFees,
      otherBuyerDeductions,
      totalBuyerDeductions,
    },
    netSaleProceeds,
    allocatedProductionCost,
    netProfit,
    effectiveRealizedPerKg,
    transportCostSource,
    inputStatus: transportDependentIncomplete
      ? "incomplete"
      : transportInputStatus === "estimated" || !hasProductionCost
        ? "partial_or_estimated"
        : "complete_actual",
    transportDependentIncomplete,
    isPriceAndProceedsComplete,
    isFullProfitComplete,
    missingInputs: [...new Set(missingInputs)],
    validationErrors: [...new Set(validationErrors)],
    warnings: [...new Set(warnings)],
  };
}

/**
 * Resolve farm origins, buyer destination, active price & unit from a Purchase Request
 * plus Farmer farms / combined listings stored locally.
 */
export function buildEngineInputFromRequest(request, { farms = [], estimates = [], combinedListings = [], overrides = {} } = {}) {
  if (!request) return null;

  const farmById = new Map(farms.map((f) => [f.id, f]));
  let origins = [];

  if (request.listingKind === "farmer_combined") {
    const cl = combinedListings.find((c) => c.id === request.listingId);
    if (cl && Array.isArray(cl.contributions) && cl.contributions.length > 0) {
      origins = cl.contributions.map((c) => {
        const liveFarm = farmById.get(c.farmId);
        return {
          farmId: c.farmId,
          farmName: liveFarm?.name || c.farmName || "",
          quantity: c.quantity,
          unit: c.unit,
          location: liveFarm?.location ?? c.farmLocation ?? {},
        };
      });
    }
  } else {
    const est = estimates.find((e) => e.id === request.listingId);
    const liveFarm = est ? farmById.get(est.farmId) : null;
    origins = [
      {
        farmId: est?.farmId || request.listingId,
        farmName: liveFarm?.name || est?.farmSnapshot?.name || request.farmName || "",
        quantity: request.agreedQuantity ?? request.latestOfferedQuantity ?? request.requestedQuantity,
        unit: request.agreedUnit ?? request.latestOfferedUnit ?? request.requestedUnit,
        location: liveFarm?.location ?? est?.farmSnapshot?.location ?? request.farmLocation ?? {},
      },
    ];
  }

  const activeQty =
    request.agreedQuantity ?? request.latestOfferedQuantity ?? request.requestedQuantity;
  const activeUnit =
    request.agreedUnit ?? request.latestOfferedUnit ?? request.requestedUnit;
  const activePrice =
    request.agreedPricePerUnit ??
    request.latestOfferedPricePerUnit ??
    request.expectedPricePerUnit ??
    null;

  // Explicit priceUnit resolution without silent guessing when unit != kg and priceUnit wasn't recorded
  const recordedPriceUnit =
    request.agreedPriceUnit ??
    request.latestOfferedPriceUnit ??
    request.priceUnit ??
    (normalizeQuantityUnit(activeUnit) === "kg" ? "kg" : "");

  const defaultDelivery =
    request.fulfilmentPreference === "delivery" ? "farmer_delivers" : "buyer_collects";

  return {
    requestId: request.id,
    cropId: request.cropId,
    cropName: request.cropName,
    gradeId: request.gradeId,
    gradeNamespace: request.gradeNamespace || "farmer",
    quantity: overrides.quantity ?? activeQty,
    quantityUnit: overrides.quantityUnit ?? activeUnit,
    offerPrice: Object.prototype.hasOwnProperty.call(overrides, "offerPrice")
      ? overrides.offerPrice
      : activePrice,
    priceUnit: Object.prototype.hasOwnProperty.call(overrides, "priceUnit")
      ? overrides.priceUnit
      : recordedPriceUnit,
    deliveryResponsibility: overrides.deliveryResponsibility ?? defaultDelivery,
    journeyType: overrides.journeyType ?? "one_way",
    origins,
    buyerLocation: request.buyerDeliveryLocation ?? null,
    osrmRoutesByFarmId: overrides.osrmRoutesByFarmId ?? {},
    transportCost: overrides.transportCost ?? "",
    transportCostMode: overrides.transportCostMode ?? "actual",
    estimatedRatePerKm: overrides.estimatedRatePerKm ?? "",
    packagingCost: overrides.packagingCost ?? "",
    loadingUnloadingCost: overrides.loadingUnloadingCost ?? "",
    handlingCost: overrides.handlingCost ?? "",
    tollsCost: overrides.tollsCost ?? "",
    otherFarmerCosts: overrides.otherFarmerCosts ?? "",
    transportReimbursement: overrides.transportReimbursement ?? "",
    buyerTransportDeduction: overrides.buyerTransportDeduction ?? "",
    paymentFees: overrides.paymentFees ?? "",
    otherBuyerDeductions: overrides.otherBuyerDeductions ?? "",
    allocatedProductionCost: overrides.allocatedProductionCost ?? "",
  };
}

/**
 * Compare multiple actual offers strictly on compatible crop & grade basis.
 * Never invents buyer reliability scores or acceptance probabilities.
 */
export function compareEligibleOffers(offerEntries = []) {
  if (!Array.isArray(offerEntries) || offerEntries.length === 0) {
    return { comparable: false, groups: [], uncomparableReasons: ["no_offers"] };
  }

  // Group strictly by (cropId + gradeId) so incompatible crops/grades are never silently merged
  const groupsMap = new Map();
  for (const entry of offerEntries) {
    const key = `${entry.analysis.cropId}::${entry.analysis.gradeId}`;
    const list = groupsMap.get(key) ?? [];
    list.push(entry);
    groupsMap.set(key, list);
  }

  const groups = [];
  for (const [key, items] of groupsMap.entries()) {
    const ranked = [...items].sort((a, b) => {
      const aComplete = a.analysis.isPriceAndProceedsComplete;
      const bComplete = b.analysis.isPriceAndProceedsComplete;
      if (aComplete !== bComplete) return aComplete ? -1 : 1;
      const aVal = a.analysis.netSaleProceeds ?? Number.NEGATIVE_INFINITY;
      const bVal = b.analysis.netSaleProceeds ?? Number.NEGATIVE_INFINITY;
      if (bVal !== aVal) return bVal - aVal;
      const aRate = a.analysis.effectiveRealizedPerKg ?? Number.NEGATIVE_INFINITY;
      const bRate = b.analysis.effectiveRealizedPerKg ?? Number.NEGATIVE_INFINITY;
      return bRate - aRate;
    });

    groups.push({
      groupKey: key,
      cropId: items[0].analysis.cropId,
      cropName: items[0].analysis.cropName,
      gradeId: items[0].analysis.gradeId,
      gradeNamespace: items[0].analysis.gradeNamespace,
      allHaveProfit: items.every((i) => i.analysis.netProfit !== null),
      offers: ranked,
    });
  }

  return {
    comparable: groups.some((g) => g.offers.length >= 2),
    groups,
  };
}
