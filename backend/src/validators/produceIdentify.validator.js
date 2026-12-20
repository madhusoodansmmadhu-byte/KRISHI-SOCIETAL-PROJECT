/**
 * Server-side image validation and canonical produce catalogue helpers
 * for POST /api/produce/identify.
 */

export const MAX_PRODUCE_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

export const ACCEPTED_IMAGE_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export const PRODUCE_CATEGORIES = Object.freeze([
  { id: "vegetables", label: "Vegetables" },
  { id: "fruits", label: "Fruits" },
  { id: "flowers", label: "Flowers" },
  { id: "grains_cereals", label: "Grains and Cereals" },
  { id: "pulses_legumes", label: "Pulses and Legumes" },
  { id: "spices_other", label: "Spices and Other Produce" },
]);

export const CANONICAL_CROPS = Object.freeze([
  // Vegetables
  { crop_id: "tomato", category_id: "vegetables", name: "Tomato" },
  { crop_id: "onion", category_id: "vegetables", name: "Onion" },
  { crop_id: "potato", category_id: "vegetables", name: "Potato" },
  { crop_id: "carrot", category_id: "vegetables", name: "Carrot" },
  { crop_id: "beans", category_id: "vegetables", name: "Beans" },
  { crop_id: "cabbage", category_id: "vegetables", name: "Cabbage" },
  { crop_id: "brinjal", category_id: "vegetables", name: "Brinjal" },
  { crop_id: "green_chilli", category_id: "vegetables", name: "Green Chilli" },
  { crop_id: "cucumber", category_id: "vegetables", name: "Cucumber" },
  // Fruits
  { crop_id: "apple", category_id: "fruits", name: "Apple" },
  { crop_id: "banana", category_id: "fruits", name: "Banana" },
  { crop_id: "mango", category_id: "fruits", name: "Mango" },
  { crop_id: "grapes", category_id: "fruits", name: "Grapes" },
  { crop_id: "orange", category_id: "fruits", name: "Orange" },
  { crop_id: "papaya", category_id: "fruits", name: "Papaya" },
  { crop_id: "watermelon", category_id: "fruits", name: "Watermelon" },
  // Flowers
  { crop_id: "rose", category_id: "flowers", name: "Rose" },
  { crop_id: "jasmine", category_id: "flowers", name: "Jasmine" },
  { crop_id: "marigold", category_id: "flowers", name: "Marigold" },
  { crop_id: "chrysanthemum", category_id: "flowers", name: "Chrysanthemum" },
  { crop_id: "lotus", category_id: "flowers", name: "Lotus" },
  // Grains and Cereals
  { crop_id: "rice", category_id: "grains_cereals", name: "Rice" },
  { crop_id: "wheat", category_id: "grains_cereals", name: "Wheat" },
  { crop_id: "maize", category_id: "grains_cereals", name: "Maize" },
  { crop_id: "ragi", category_id: "grains_cereals", name: "Ragi" },
  { crop_id: "jowar", category_id: "grains_cereals", name: "Jowar" },
  // Pulses and Legumes
  { crop_id: "toor_dal", category_id: "pulses_legumes", name: "Toor Dal" },
  { crop_id: "green_gram", category_id: "pulses_legumes", name: "Green Gram" },
  { crop_id: "black_gram", category_id: "pulses_legumes", name: "Black Gram" },
  { crop_id: "chickpeas", category_id: "pulses_legumes", name: "Chickpeas" },
  // Spices and Other Produce
  { crop_id: "turmeric", category_id: "spices_other", name: "Turmeric" },
  { crop_id: "ginger", category_id: "spices_other", name: "Ginger" },
  { crop_id: "garlic", category_id: "spices_other", name: "Garlic" },
  { crop_id: "coriander", category_id: "spices_other", name: "Coriander" },
]);

const CATEGORY_MAP = new Map(
  PRODUCE_CATEGORIES.map((cat) => [cat.label.toLowerCase(), cat]),
);
const CATEGORY_ID_MAP = new Map(
  PRODUCE_CATEGORIES.map((cat) => [cat.id, cat]),
);

const CROP_BY_ID = new Map(CANONICAL_CROPS.map((crop) => [crop.crop_id, crop]));
const CROP_BY_NAME = new Map(
  CANONICAL_CROPS.map((crop) => [crop.name.toLowerCase(), crop]),
);

const CROP_ALIASES = Object.freeze({
  eggplant: "brinjal",
  aubergine: "brinjal",
  chili: "green_chilli",
  chilli: "green_chilli",
  "green chili": "green_chilli",
  "green pepper": "green_chilli",
  corn: "maize",
  "finger millet": "ragi",
  sorghum: "jowar",
  "pigeon pea": "toor_dal",
  "pigeon peas": "toor_dal",
  moong: "green_gram",
  "mung bean": "green_gram",
  urad: "black_gram",
  chana: "chickpeas",
  garbanzo: "chickpeas",
  cilantro: "coriander",
  "green bean": "beans",
  "green beans": "beans",
  "french beans": "beans",
});

/**
 * Inspect magic bytes to confirm buffer content matches JPEG, PNG, or WEBP.
 * @param {Buffer} buffer
 * @returns {"image/jpeg"|"image/png"|"image/webp"|null}
 */
export function detectImageMimeFromMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Validate uploaded image file from Multer memoryStorage.
 * @param {Express.Multer.File|undefined} file
 * @returns {{ valid: boolean, status?: number, code?: string, message?: string, mimeType?: string }}
 */
export function validateUploadedProduceImage(file) {
  if (!file) {
    return {
      valid: false,
      status: 400,
      code: "IMAGE_REQUIRED",
      message: "Please upload or capture a produce photograph before identifying.",
    };
  }

  const declaredMime = String(file.mimetype ?? "").toLowerCase();
  if (!ACCEPTED_IMAGE_MIME_TYPES.includes(declaredMime)) {
    return {
      valid: false,
      status: 400,
      code: "UNSUPPORTED_IMAGE_FORMAT",
      message: "Unsupported image format. Please upload a JPEG, PNG, or WEBP photograph.",
    };
  }

  if (!file.size || file.size <= 0 || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return {
      valid: false,
      status: 400,
      code: "EMPTY_IMAGE",
      message: "The uploaded image file is empty.",
    };
  }

  if (file.size > MAX_PRODUCE_IMAGE_BYTES) {
    return {
      valid: false,
      status: 413,
      code: "IMAGE_TOO_LARGE",
      message: "Image size exceeds the 8 MB limit. Please upload a smaller photograph.",
    };
  }

  const detectedMime = detectImageMimeFromMagicBytes(file.buffer);
  if (!detectedMime) {
    return {
      valid: false,
      status: 400,
      code: "INVALID_IMAGE_CONTENT",
      message: "The uploaded file does not appear to be a valid JPEG, PNG, or WEBP image.",
    };
  }

  return {
    valid: true,
    mimeType: detectedMime,
  };
}

/**
 * Resolve category string/id into a valid canonical category record.
 * @param {string} rawCategory
 * @returns {{ id: string, label: string }|null}
 */
export function normalizeCategory(rawCategory) {
  const value = String(rawCategory ?? "").trim();
  if (!value) return null;
  const byId = CATEGORY_ID_MAP.get(value.toLowerCase());
  if (byId) return byId;
  return CATEGORY_MAP.get(value.toLowerCase()) ?? null;
}

/**
 * Map a raw model crop_id or produce_name into our canonical catalogue when known.
 * @param {string} rawCropId
 * @param {string} rawProduceName
 * @returns {{ crop_id: string, category_id: string, name: string }|null}
 */
export function resolveCanonicalCrop(rawCropId, rawProduceName) {
  const cleanId = String(rawCropId ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (CROP_BY_ID.has(cleanId)) {
    return CROP_BY_ID.get(cleanId);
  }

  const cleanName = String(rawProduceName ?? "").trim().toLowerCase();
  if (CROP_BY_NAME.has(cleanName)) {
    return CROP_BY_NAME.get(cleanName);
  }

  if (CROP_ALIASES[cleanName]) {
    return CROP_BY_ID.get(CROP_ALIASES[cleanName]) ?? null;
  }

  return null;
}

/**
 * Validate and sanitize raw JSON returned by Gemini into a safe structured response.
 * @param {unknown} rawData
 * @returns {{ valid: boolean, data?: { items: Array<object>, uncertain_items: Array<object>, image_notes: string } }}
 */
export function validateGeminiIdentificationPayload(rawData) {
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    return { valid: false };
  }

  if (!Array.isArray(rawData.items)) {
    return { valid: false };
  }

  const ALLOWED_CONFIDENCE = new Set(["high", "medium", "low"]);
  const seenKeys = new Set();
  const normalizedItems = [];

  for (const entry of rawData.items) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const rawName = String(entry.produce_name ?? "").trim();
    const rawCropId = String(entry.crop_id ?? "").trim();
    const canonicalCrop = resolveCanonicalCrop(rawCropId, rawName);
    const canonicalCategory = canonicalCrop
      ? CATEGORY_ID_MAP.get(canonicalCrop.category_id)
      : normalizeCategory(entry.category);

    const produceName = canonicalCrop ? canonicalCrop.name : rawName;
    if (!produceName) {
      continue;
    }

    const categoryLabel = canonicalCategory
      ? canonicalCategory.label
      : "Spices and Other Produce";
    const categoryId = canonicalCategory ? canonicalCategory.id : "spices_other";
    const cropId = canonicalCrop
      ? canonicalCrop.crop_id
      : produceName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

    const dedupeKey = `${categoryId}:${cropId}`;
    if (seenKeys.has(dedupeKey)) {
      continue;
    }
    seenKeys.add(dedupeKey);

    const rawConfidence = String(entry.confidence_level ?? "medium").toLowerCase();
    const confidenceLevel = ALLOWED_CONFIDENCE.has(rawConfidence) ? rawConfidence : "medium";

    normalizedItems.push({
      category: categoryLabel,
      category_id: categoryId,
      crop_id: cropId,
      produce_name: produceName,
      is_catalogue_match: Boolean(canonicalCrop),
      confidence_level: confidenceLevel,
      needs_confirmation: true,
    });
  }

  const uncertainItems = Array.isArray(rawData.uncertain_items)
    ? rawData.uncertain_items
        .map((item) => {
          if (typeof item === "string") {
            return { label: item.trim(), reason: "" };
          }
          if (item && typeof item === "object") {
            const label = String(item.produce_name ?? item.label ?? "").trim();
            const reason = String(item.reason ?? "").trim();
            return label ? { label, reason } : null;
          }
          return null;
        })
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const imageNotes =
    typeof rawData.image_notes === "string"
      ? rawData.image_notes.trim().slice(0, 300)
      : "";

  return {
    valid: true,
    data: {
      items: normalizedItems,
      uncertain_items: uncertainItems,
      image_notes: imageNotes,
    },
  };
}
