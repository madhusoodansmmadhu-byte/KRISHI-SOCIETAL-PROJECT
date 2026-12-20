/**
 * Field validation rules for login, multi-step registration, and review re-validation.
 * Returns structured translation keys (`{ valid, errors }`) so UI renders localized messages.
 */

import { VALID_ROLES, normalizeMobile } from "./storage.js";

const MOBILE_REGEX = /^[6-9]\d{9}$/;
const PIN_REGEX = /^\d{6}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const BUSINESS_CATEGORIES = Object.freeze([
  "retailer",
  "hotel",
  "restaurant",
  "supermarket",
  "wholesaler",
  "other",
]);

export const LAND_UNITS = Object.freeze(["acre", "hectare"]);
export const BUYER_TYPES = Object.freeze(["individual", "business"]);

function isBlank(value) {
  return String(value ?? "").trim().length === 0;
}

/**
 * Validate login form inputs.
 * @param {{ mobile: string, password: string }} values
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export function validateLoginForm(values) {
  const errors = {};
  const mobile = normalizeMobile(values?.mobile);

  if (!mobile) {
    errors.mobile = "validation.mobileRequired";
  } else if (!MOBILE_REGEX.test(mobile)) {
    errors.mobile = "validation.mobileInvalid";
  }

  if (isBlank(values?.password)) {
    errors.password = "validation.passwordRequired";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate Step 1 (Account & Personal Information).
 * @param {object} values
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export function validateStep1(values) {
  const errors = {};
  const fullName = String(values?.fullName ?? "").trim();
  const mobile = normalizeMobile(values?.mobile);
  const email = String(values?.email ?? "").trim();
  const password = String(values?.password ?? "");
  const confirmPassword = String(values?.confirmPassword ?? "");

  if (fullName.length < 2) {
    errors.fullName = "validation.fullNameRequired";
  }

  if (!mobile) {
    errors.mobile = "validation.mobileRequired";
  } else if (!MOBILE_REGEX.test(mobile)) {
    errors.mobile = "validation.mobileInvalid";
  }

  if (email.length > 0 && !EMAIL_REGEX.test(email)) {
    errors.email = "validation.emailInvalid";
  }

  if (password.length === 0) {
    errors.password = "validation.passwordRequired";
  } else if (password.length < 6) {
    errors.password = "validation.passwordMinLength";
  }

  if (confirmPassword.length === 0) {
    errors.confirmPassword = "validation.confirmPasswordRequired";
  } else if (password !== confirmPassword) {
    errors.confirmPassword = "validation.passwordMismatch";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate Step 2 (Complete Address).
 * @param {object} values
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export function validateStep2(values) {
  const errors = {};
  const requiredFields = [
    ["doorNumber", "validation.doorNumberRequired"],
    ["street", "validation.streetRequired"],
    ["villageCity", "validation.villageCityRequired"],
    ["taluk", "validation.talukRequired"],
    ["district", "validation.districtRequired"],
    ["state", "validation.stateRequired"],
  ];

  for (const [field, key] of requiredFields) {
    if (isBlank(values?.[field])) {
      errors[field] = key;
    }
  }

  const pinCode = String(values?.pinCode ?? "").trim();
  if (!pinCode) {
    errors.pinCode = "validation.pinCodeRequired";
  } else if (!PIN_REGEX.test(pinCode)) {
    errors.pinCode = "validation.pinCodeInvalid";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate Step 3 (Role-Specific Information).
 * @param {string} role
 * @param {object} values
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export function validateStep3(role, values) {
  const errors = {};

  if (!VALID_ROLES.includes(role)) {
    errors.role = "validation.invalidRole";
    return { valid: false, errors };
  }

  if (role === "small-farmer" || role === "farmer") {
    const rawArea = String(values?.landArea ?? "").trim();
    const numericArea = Number(rawArea);
    if (!rawArea) {
      errors.landArea = "validation.landAreaRequired";
    } else if (!Number.isFinite(numericArea) || numericArea <= 0) {
      errors.landArea = "validation.landAreaInvalid";
    }

    if (!LAND_UNITS.includes(values?.landUnit)) {
      errors.landUnit = "validation.landUnitRequired";
    }
  } else if (role === "buyer") {
    const buyerType = values?.buyerType;
    if (!BUYER_TYPES.includes(buyerType)) {
      errors.buyerType = "validation.buyerTypeRequired";
    } else if (buyerType === "business") {
      if (isBlank(values?.businessName)) {
        errors.businessName = "validation.businessNameRequired";
      }
      if (!BUSINESS_CATEGORIES.includes(values?.businessCategory)) {
        errors.businessCategory = "validation.businessCategoryRequired";
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate the complete registration draft before final account creation.
 * @param {object} draft
 * @returns {{ valid: boolean, step1: object, step2: object, step3: object }}
 */
export function validateFullRegistration(draft) {
  const roleValid = VALID_ROLES.includes(draft?.role);
  const step1 = validateStep1(draft?.personal ?? {});
  const step2 = validateStep2(draft?.address ?? {});
  const step3 = validateStep3(draft?.role, draft?.roleDetails ?? {});

  return {
    valid: roleValid && step1.valid && step2.valid && step3.valid,
    roleValid,
    step1,
    step2,
    step3,
  };
}
