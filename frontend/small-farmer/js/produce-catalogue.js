/**
 * Modular, language-independent produce catalogue and constants for Sell Produce.
 * Display names are resolved via translation keys (`produce.categories.*`, `produce.crops.*`).
 */

export const MAX_PRODUCE_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const ACCEPTED_PRODUCE_IMAGE_TYPES = Object.freeze([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export const PRODUCE_CATEGORIES = Object.freeze([
  { id: "vegetables", icon: "smallFarmer" },
  { id: "fruits", icon: "package" },
  { id: "flowers", icon: "tag" },
  { id: "grains_cereals", icon: "chart" },
  { id: "pulses_legumes", icon: "users" },
  { id: "spices_other", icon: "search" },
]);

export const PRODUCE_CROPS = Object.freeze([
  // Vegetables
  { crop_id: "tomato", category_id: "vegetables", defaultName: "Tomato" },
  { crop_id: "onion", category_id: "vegetables", defaultName: "Onion" },
  { crop_id: "potato", category_id: "vegetables", defaultName: "Potato" },
  { crop_id: "carrot", category_id: "vegetables", defaultName: "Carrot" },
  { crop_id: "beans", category_id: "vegetables", defaultName: "Beans" },
  { crop_id: "cabbage", category_id: "vegetables", defaultName: "Cabbage" },
  { crop_id: "brinjal", category_id: "vegetables", defaultName: "Brinjal" },
  { crop_id: "green_chilli", category_id: "vegetables", defaultName: "Green Chilli" },
  { crop_id: "cucumber", category_id: "vegetables", defaultName: "Cucumber" },
  // Fruits
  { crop_id: "apple", category_id: "fruits", defaultName: "Apple" },
  { crop_id: "banana", category_id: "fruits", defaultName: "Banana" },
  { crop_id: "mango", category_id: "fruits", defaultName: "Mango" },
  { crop_id: "grapes", category_id: "fruits", defaultName: "Grapes" },
  { crop_id: "orange", category_id: "fruits", defaultName: "Orange" },
  { crop_id: "papaya", category_id: "fruits", defaultName: "Papaya" },
  { crop_id: "watermelon", category_id: "fruits", defaultName: "Watermelon" },
  // Flowers
  { crop_id: "rose", category_id: "flowers", defaultName: "Rose" },
  { crop_id: "jasmine", category_id: "flowers", defaultName: "Jasmine" },
  { crop_id: "marigold", category_id: "flowers", defaultName: "Marigold" },
  { crop_id: "chrysanthemum", category_id: "flowers", defaultName: "Chrysanthemum" },
  { crop_id: "lotus", category_id: "flowers", defaultName: "Lotus" },
  // Grains and Cereals
  { crop_id: "rice", category_id: "grains_cereals", defaultName: "Rice" },
  { crop_id: "wheat", category_id: "grains_cereals", defaultName: "Wheat" },
  { crop_id: "maize", category_id: "grains_cereals", defaultName: "Maize" },
  { crop_id: "ragi", category_id: "grains_cereals", defaultName: "Ragi" },
  { crop_id: "jowar", category_id: "grains_cereals", defaultName: "Jowar" },
  // Pulses and Legumes
  { crop_id: "toor_dal", category_id: "pulses_legumes", defaultName: "Toor Dal" },
  { crop_id: "green_gram", category_id: "pulses_legumes", defaultName: "Green Gram" },
  { crop_id: "black_gram", category_id: "pulses_legumes", defaultName: "Black Gram" },
  { crop_id: "chickpeas", category_id: "pulses_legumes", defaultName: "Chickpeas" },
  // Spices and Other Produce
  { crop_id: "turmeric", category_id: "spices_other", defaultName: "Turmeric" },
  { crop_id: "ginger", category_id: "spices_other", defaultName: "Ginger" },
  { crop_id: "garlic", category_id: "spices_other", defaultName: "Garlic" },
  { crop_id: "coriander", category_id: "spices_other", defaultName: "Coriander" },
]);

export const QUANTITY_UNITS = Object.freeze(["kg", "quintal", "ton"]);
export const PRODUCE_GRADES = Object.freeze(["premium", "grade_a", "grade_b", "mixed"]);
export const SELLING_PREFERENCES = Object.freeze(["individual", "collective"]);

export function findCategoryById(categoryId) {
  return PRODUCE_CATEGORIES.find((cat) => cat.id === categoryId) ?? null;
}

export function findCropById(cropId) {
  return PRODUCE_CROPS.find((crop) => crop.crop_id === cropId) ?? null;
}

export function getCropsByCategory(categoryId) {
  return PRODUCE_CROPS.filter((crop) => crop.category_id === categoryId);
}

export function getCategoryDisplayName(categoryId, translateFn) {
  if (!findCategoryById(categoryId)) {
    return String(categoryId ?? "");
  }
  return translateFn(`produce.categories.${categoryId}`);
}

export function getCropDisplayName(itemOrCropId, translateFn) {
  const cropId =
    typeof itemOrCropId === "string" ? itemOrCropId : itemOrCropId?.crop_id;
  const catalogueMatch = findCropById(cropId);
  if (catalogueMatch) {
    return translateFn(`produce.crops.${catalogueMatch.crop_id}`);
  }
  if (typeof itemOrCropId === "object" && itemOrCropId?.produce_name) {
    return itemOrCropId.produce_name;
  }
  return String(cropId ?? "");
}

/**
 * Search crops within a category (or across all categories when categoryId is empty)
 * matching localized name, default English name, or canonical crop_id.
 * @param {string} query
 * @param {string} [categoryId]
 * @param {(key: string) => string} translateFn
 * @returns {Array<{ crop_id: string, category_id: string, defaultName: string }>}
 */
export function searchCrops(query, categoryId = "", translateFn = (k) => k) {
  const normalizedQuery = String(query ?? "").trim().toLowerCase();
  const pool = categoryId ? getCropsByCategory(categoryId) : PRODUCE_CROPS;
  if (!normalizedQuery) {
    return pool;
  }

  return pool.filter((crop) => {
    const localized = String(translateFn(`produce.crops.${crop.crop_id}`)).toLowerCase();
    const defaultName = crop.defaultName.toLowerCase();
    const cropId = crop.crop_id.toLowerCase();
    return (
      localized.includes(normalizedQuery) ||
      defaultName.includes(normalizedQuery) ||
      cropId.includes(normalizedQuery)
    );
  });
}

/**
 * Validate an image File object selected via Camera or Gallery before upload/preview.
 * @param {File|null|undefined} file
 * @returns {{ valid: boolean, errorKey?: string }}
 */
export function validateProduceImageFile(file) {
  if (!file) {
    return { valid: false, errorKey: "sellProduce.errors.noImageSelected" };
  }
  const mime = String(file.type ?? "").toLowerCase();
  const name = String(file.name ?? "").toLowerCase();
  const hasAllowedExtension = /\.(jpe?g|png|webp)$/i.test(name);
  if (!ACCEPTED_PRODUCE_IMAGE_TYPES.includes(mime) && !hasAllowedExtension) {
    return { valid: false, errorKey: "sellProduce.errors.unsupportedFormat" };
  }
  if (!file.size || file.size <= 0) {
    return { valid: false, errorKey: "sellProduce.errors.emptyImage" };
  }
  if (file.size > MAX_PRODUCE_IMAGE_BYTES) {
    return { valid: false, errorKey: "sellProduce.errors.fileTooLarge" };
  }
  return { valid: true };
}

/**
 * Validate a single produce item's details before saving/submitting.
 * @param {object} item
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export function validateProduceItemDetails(item) {
  const errors = {};
  if (!findCategoryById(item?.category_id)) {
    errors.category_id = "produceDetails.validation.categoryRequired";
  }

  const cropName = String(item?.produce_name ?? "").trim();
  const cropMatch = findCropById(item?.crop_id);
  if (!cropMatch && !cropName) {
    errors.produce_name = "produceDetails.validation.cropRequired";
  }

  const rawQty = String(item?.quantity ?? "").trim();
  const qty = Number(rawQty);
  if (!rawQty) {
    errors.quantity = "produceDetails.validation.quantityRequired";
  } else if (!Number.isFinite(qty) || qty <= 0) {
    errors.quantity = "produceDetails.validation.quantityInvalid";
  }

  if (!QUANTITY_UNITS.includes(item?.unit)) {
    errors.unit = "produceDetails.validation.unitRequired";
  }

  if (!PRODUCE_GRADES.includes(item?.grade)) {
    errors.grade = "produceDetails.validation.gradeRequired";
  }

  if (item?.harvestDate) {
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.harvestDate) || item.harvestDate > todayStr) {
      errors.harvestDate = "produceDetails.validation.harvestDateFuture";
    }
  }

  const rawPrice = String(item?.expectedPricePerKg ?? "").trim();
  if (rawPrice !== "") {
    const price = Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) {
      errors.expectedPricePerKg = "produceDetails.validation.priceInvalid";
    }
  }

  if (!SELLING_PREFERENCES.includes(item?.sellingPreference)) {
    errors.sellingPreference = "produceDetails.validation.sellingPreferenceRequired";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
