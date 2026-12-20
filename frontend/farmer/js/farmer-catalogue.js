/**
 * Farmer-specific crop catalogue extension, grade configurations, unit conversions,
 * and validation helpers. Reuses existing Small Farmer catalogue IDs without modifying it.
 */

export {
  MAX_PRODUCE_IMAGE_BYTES,
  ACCEPTED_PRODUCE_IMAGE_TYPES,
  PRODUCE_CATEGORIES,
  PRODUCE_CROPS,
  findCategoryById,
  findCropById,
  getCropsByCategory,
  getCategoryDisplayName,
  getCropDisplayName,
  searchCrops,
  validateProduceImageFile,
} from "../../small-farmer/js/produce-catalogue.js";

export const FARM_AREA_UNITS = Object.freeze(["acre", "hectare"]);
export const FARM_MANAGEMENT_TYPES = Object.freeze(["owned", "leased", "managed"]);
export const CULTIVATION_SEASONS = Object.freeze(["kharif", "rabi", "zaid", "perennial"]);

export const FARMER_QUANTITY_UNITS = Object.freeze(["kg", "quintal", "tonne"]);

const UNIT_FACTOR_TO_KG = Object.freeze({
  kg: 1,
  quintal: 100,
  tonne: 1000,
});

export const CROP_CONDITIONS = Object.freeze([
  "excellent",
  "good",
  "fair",
  "weather_affected",
]);

export const VISIBILITY_OPTIONS = Object.freeze([
  "publish_now",
  "private_until_harvest",
]);

export const HARVEST_STATUSES = Object.freeze([
  "estimated",
  "published",
  "not_harvested",
  "partially_harvested",
  "harvested",
  "available_for_sale",
  "partially_sold",
  "sold",
  "closed",
]);

export const LISTING_STATUSES = Object.freeze(["active", "paused", "closed"]);

/**
 * Category-specific grade sets so grade labels fit crop types meaningfully.
 */
const CATEGORY_GRADE_MAP = Object.freeze({
  vegetables: ["grade_a", "grade_b", "grade_c"],
  fruits: ["premium", "grade_a", "grade_b", "grade_c"],
  flowers: ["export_grade", "grade_a", "grade_b"],
  grains_cereals: ["grade_a", "grade_b", "faq"],
  pulses_legumes: ["grade_a", "grade_b", "faq"],
  spices_other: ["premium", "grade_a", "grade_b", "faq"],
});

export function getGradesForCategory(categoryId) {
  return CATEGORY_GRADE_MAP[categoryId] ?? ["grade_a", "grade_b", "grade_c"];
}

export function getGradeDisplayName(gradeId, translateFn) {
  return translateFn(`farmerPortal.grades.${gradeId}`);
}

export function getUnitDisplayName(unitId, translateFn) {
  return translateFn(`farmerPortal.units.${unitId}`);
}

/**
 * Convert a numeric quantity from `unit` into kilograms.
 * Returns NaN if unit or quantity is invalid.
 */
export function convertToKg(quantity, unit) {
  const num = Number(quantity);
  const factor = UNIT_FACTOR_TO_KG[unit];
  if (!Number.isFinite(num) || !factor) {
    return NaN;
  }
  return Math.round(num * factor * 1000) / 1000;
}

/**
 * Convert kilograms into `targetUnit` (rounded to 3 decimals).
 */
export function convertFromKg(kg, targetUnit) {
  const num = Number(kg);
  const factor = UNIT_FACTOR_TO_KG[targetUnit];
  if (!Number.isFinite(num) || !factor) {
    return NaN;
  }
  return Math.round((num / factor) * 1000) / 1000;
}

export function convertQuantity(quantity, fromUnit, toUnit) {
  if (fromUnit === toUnit) {
    return Math.round(Number(quantity) * 1000) / 1000;
  }
  const kg = convertToKg(quantity, fromUnit);
  if (!Number.isFinite(kg)) return NaN;
  return convertFromKg(kg, toUnit);
}

/**
 * Convert farm area (`acre` or `hectare`) to acres for uniform total reporting.
 * 1 hectare = 2.47105 acres.
 */
export function convertAreaToAcres(area, unit) {
  const num = Number(area);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return unit === "hectare" ? num * 2.47105 : num;
}

export function formatNumber(value, maxDecimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return Number(num.toFixed(maxDecimals)).toLocaleString("en-IN");
}

/**
 * Validate a Farm form record.
 */
export function validateFarmInput(farm) {
  const errors = {};
  const name = String(farm?.name ?? "").trim();
  if (name.length < 2) {
    errors.name = "farmerPortal.farms.validation.nameRequired";
  }

  const areaRaw = String(farm?.area ?? "").trim();
  const areaNum = Number(areaRaw);
  if (!areaRaw) {
    errors.area = "farmerPortal.farms.validation.areaRequired";
  } else if (!Number.isFinite(areaNum) || areaNum <= 0) {
    errors.area = "farmerPortal.farms.validation.areaInvalid";
  }

  if (!FARM_AREA_UNITS.includes(farm?.areaUnit)) {
    errors.areaUnit = "farmerPortal.farms.validation.areaUnitRequired";
  }

  if (!FARM_MANAGEMENT_TYPES.includes(farm?.managementType)) {
    errors.managementType = "farmerPortal.farms.validation.managementRequired";
  }

  const loc = farm?.location ?? {};
  if (!String(loc.village ?? "").trim()) {
    errors.village = "farmerPortal.farms.validation.villageRequired";
  }
  if (!String(loc.taluk ?? "").trim()) {
    errors.taluk = "farmerPortal.farms.validation.talukRequired";
  }
  if (!String(loc.district ?? "").trim()) {
    errors.district = "farmerPortal.farms.validation.districtRequired";
  }
  if (!String(loc.state ?? "").trim()) {
    errors.state = "farmerPortal.farms.validation.stateRequired";
  }
  const pin = String(loc.pinCode ?? "").trim();
  if (pin && !/^\d{6}$/.test(pin)) {
    errors.pinCode = "farmerPortal.farms.validation.pinInvalid";
  }

  if (!Array.isArray(farm?.crops) || farm.crops.length === 0) {
    errors.crops = "farmerPortal.farms.validation.cropsRequired";
  }

  if (farm?.sowingDate && farm?.expectedHarvestDate) {
    if (farm.expectedHarvestDate < farm.sowingDate) {
      errors.expectedHarvestDate = "farmerPortal.farms.validation.harvestBeforeSowing";
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate a pre-harvest estimate entry including `sum(grades) === total`.
 */
export function validateEstimateInput(item) {
  const errors = {};
  if (!String(item?.farmId ?? "").trim()) {
    errors.farmId = "farmerPortal.estimation.validation.farmRequired";
  }
  if (!String(item?.cropId ?? "").trim() || !String(item?.categoryId ?? "").trim()) {
    errors.cropId = "farmerPortal.estimation.validation.cropRequired";
  }

  const totalRaw = String(item?.estimatedTotalQuantity ?? "").trim();
  const totalNum = Number(totalRaw);
  if (!totalRaw) {
    errors.estimatedTotalQuantity = "farmerPortal.estimation.validation.totalRequired";
  } else if (!Number.isFinite(totalNum) || totalNum <= 0) {
    errors.estimatedTotalQuantity = "farmerPortal.estimation.validation.totalInvalid";
  }

  if (!FARMER_QUANTITY_UNITS.includes(item?.unit)) {
    errors.unit = "farmerPortal.estimation.validation.unitRequired";
  }

  // Validate grade-wise breakdown
  const grades = Array.isArray(item?.estimatedGrades) ? item.estimatedGrades : [];
  let gradeSum = 0;
  let hasNegativeGrade = false;
  for (const g of grades) {
    const val = g?.quantity === "" || g?.quantity === undefined || g?.quantity === null ? 0 : Number(g.quantity);
    if (!Number.isFinite(val) || val < 0) {
      hasNegativeGrade = true;
      break;
    }
    gradeSum += val;
  }

  if (hasNegativeGrade) {
    errors.estimatedGrades = "farmerPortal.estimation.validation.gradeNegative";
  } else if (Number.isFinite(totalNum) && totalNum > 0) {
    if (Math.abs(gradeSum - totalNum) > 0.01) {
      errors.estimatedGrades = "farmerPortal.estimation.validation.gradeSumMismatch";
    }
  }

  if (!String(item?.expectedHarvestDate ?? "").trim()) {
    errors.expectedHarvestDate = "farmerPortal.estimation.validation.harvestDateRequired";
  }
  if (item?.expectedHarvestEndDate && item?.expectedHarvestDate) {
    if (item.expectedHarvestEndDate < item.expectedHarvestDate) {
      errors.expectedHarvestEndDate = "farmerPortal.estimation.validation.harvestRangeInvalid";
    }
  }

  if (!CROP_CONDITIONS.includes(item?.cropCondition)) {
    errors.cropCondition = "farmerPortal.estimation.validation.conditionRequired";
  }

  const rawPrice = String(item?.expectedPricePerKg ?? "").trim();
  if (rawPrice !== "") {
    const price = Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) {
      errors.expectedPricePerKg = "farmerPortal.estimation.validation.priceInvalid";
    }
  }

  if (!VISIBILITY_OPTIONS.includes(item?.visibility)) {
    errors.visibility = "farmerPortal.estimation.validation.visibilityRequired";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    gradeSum: Math.round(gradeSum * 1000) / 1000,
  };
}
