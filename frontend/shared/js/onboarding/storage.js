/**
 * Modular localStorage persistence for the KrishiConnect onboarding demo.
 *
 * SECURITY LIMITATION:
 * This module stores demo accounts and demo passwords in browser localStorage
 * strictly for offline/local demonstration purposes. Do NOT use localStorage for
 * real user authentication or production password storage. Replace this service
 * with secure backend API calls and hashed credentials before production use.
 */

export const VALID_ROLES = Object.freeze(["small-farmer", "farmer", "buyer"]);
export const VALID_LANGUAGES = Object.freeze(["en", "kn", "hi"]);

export const ACCOUNT_LIMITS = Object.freeze({
  perRole: 10,
  total: 30,
});

export const STORAGE_KEYS = Object.freeze({
  accounts: "krishiconnect_demo_accounts",
  session: "krishiconnect_demo_session",
  language: "krishiconnect_language",
  selectedRole: "krishiconnect_selected_role",
  registrationDraft: "krishiconnect_registration_draft",
});

const FLASH_NOTICE_KEY = "krishiconnect_flash_notice";

/**
 * Normalize a mobile number string to digits only.
 * @param {string} value
 * @returns {string}
 */
export function normalizeMobile(value) {
  return String(value ?? "").replace(/\D/g, "");
}

/**
 * Check whether browser localStorage is accessible and writable.
 * @returns {boolean}
 */
export function isStorageAvailable() {
  try {
    const testKey = "__kc_storage_test__";
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

function readJson(key, fallbackValue) {
  if (!isStorageAvailable()) {
    return { ok: false, value: fallbackValue, corrupted: false, unavailable: true };
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null || raw === "") {
      return { ok: true, value: fallbackValue, corrupted: false, unavailable: false };
    }
    const parsed = JSON.parse(raw);
    return { ok: true, value: parsed, corrupted: false, unavailable: false };
  } catch {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore cleanup failures
    }
    return { ok: true, value: fallbackValue, corrupted: true, unavailable: false };
  }
}

function writeJson(key, value) {
  if (!isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
}

/**
 * Validate whether a stored account record has the minimum expected structure.
 * @param {unknown} record
 * @returns {boolean}
 */
function isValidAccountRecord(record) {
  if (!record || typeof record !== "object") {
    return false;
  }
  return (
    typeof record.id === "string" &&
    VALID_ROLES.includes(record.role) &&
    typeof record.fullName === "string" &&
    typeof record.mobile === "string" &&
    record.mobile.length === 10 &&
    typeof record.password === "string"
  );
}

/**
 * Retrieve all valid demo accounts from localStorage.
 * Safely recovers from empty or corrupted storage.
 * @returns {{ ok: boolean, accounts: Array<object>, corrupted: boolean, unavailable: boolean }}
 */
export function getAccountsState() {
  const result = readJson(STORAGE_KEYS.accounts, []);
  if (!result.ok) {
    return { ok: false, accounts: [], corrupted: false, unavailable: true };
  }

  if (!Array.isArray(result.value)) {
    writeJson(STORAGE_KEYS.accounts, []);
    return { ok: true, accounts: [], corrupted: true, unavailable: false };
  }

  const validAccounts = result.value.filter(isValidAccountRecord);
  const hadInvalidEntries = validAccounts.length !== result.value.length;
  if (hadInvalidEntries) {
    writeJson(STORAGE_KEYS.accounts, validAccounts);
  }

  return {
    ok: true,
    accounts: validAccounts,
    corrupted: result.corrupted || hadInvalidEntries,
    unavailable: false,
  };
}

/**
 * Return account count statistics across all roles and for a specific role.
 * @param {string} [role]
 * @returns {{ ok: boolean, totalCount: number, roleCount: number, totalMax: number, roleMax: number }}
 */
export function getAccountCounts(role) {
  const state = getAccountsState();
  const totalCount = state.accounts.length;
  const roleCount = role
    ? state.accounts.filter((acc) => acc.role === role).length
    : 0;

  return {
    ok: state.ok,
    totalCount,
    roleCount,
    totalMax: ACCOUNT_LIMITS.total,
    roleMax: ACCOUNT_LIMITS.perRole,
  };
}

/**
 * Find an existing demo account by mobile number across all roles.
 * @param {string} mobile
 * @returns {object|null}
 */
export function findAccountByMobile(mobile) {
  const normalized = normalizeMobile(mobile);
  if (!normalized) {
    return null;
  }
  const { accounts } = getAccountsState();
  return accounts.find((acc) => normalizeMobile(acc.mobile) === normalized) ?? null;
}

/**
 * Find an existing demo account by its ID.
 * @param {string} accountId
 * @returns {object|null}
 */
export function findAccountById(accountId) {
  if (!accountId) {
    return null;
  }
  const { accounts } = getAccountsState();
  return accounts.find((acc) => acc.id === accountId) ?? null;
}

/**
 * Check whether creating an account for `role` with `mobile` is permitted.
 * @param {string} role
 * @param {string} [mobile]
 * @returns {{ allowed: boolean, errorKey?: string, errorParams?: object }}
 */
export function checkAccountCreationEligibility(role, mobile = "") {
  if (!isStorageAvailable()) {
    return { allowed: false, errorKey: "errors.storageUnavailable" };
  }

  if (!VALID_ROLES.includes(role)) {
    return { allowed: false, errorKey: "validation.invalidRole" };
  }

  const { accounts } = getAccountsState();
  if (accounts.length >= ACCOUNT_LIMITS.total) {
    return {
      allowed: false,
      errorKey: "errors.totalLimitReached",
      errorParams: { max: ACCOUNT_LIMITS.total },
    };
  }

  const roleCount = accounts.filter((acc) => acc.role === role).length;
  if (roleCount >= ACCOUNT_LIMITS.perRole) {
    return {
      allowed: false,
      errorKey: "errors.roleLimitReached",
      errorParams: { role, max: ACCOUNT_LIMITS.perRole },
    };
  }

  const normalized = normalizeMobile(mobile);
  if (normalized && accounts.some((acc) => normalizeMobile(acc.mobile) === normalized)) {
    return { allowed: false, errorKey: "errors.duplicateMobile" };
  }

  return { allowed: true };
}

/**
 * Create and persist a new demo account in localStorage.
 * @param {object} accountInput
 * @returns {{ ok: boolean, account?: object, errorKey?: string, errorParams?: object }}
 */
export function createDemoAccount(accountInput) {
  const role = accountInput?.role;
  const mobile = normalizeMobile(accountInput?.mobile);

  const eligibility = checkAccountCreationEligibility(role, mobile);
  if (!eligibility.allowed) {
    return {
      ok: false,
      errorKey: eligibility.errorKey,
      errorParams: eligibility.errorParams,
    };
  }

  const { accounts } = getAccountsState();
  const newAccount = {
    id: `kc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    role,
    fullName: String(accountInput.fullName ?? "").trim(),
    mobile,
    email: String(accountInput.email ?? "").trim(),
    password: String(accountInput.password ?? ""),
    address: {
      doorNumber: String(accountInput.address?.doorNumber ?? "").trim(),
      street: String(accountInput.address?.street ?? "").trim(),
      villageCity: String(accountInput.address?.villageCity ?? "").trim(),
      taluk: String(accountInput.address?.taluk ?? "").trim(),
      district: String(accountInput.address?.district ?? "").trim(),
      state: String(accountInput.address?.state ?? "").trim(),
      pinCode: String(accountInput.address?.pinCode ?? "").trim(),
      landmark: String(accountInput.address?.landmark ?? "").trim(),
    },
    roleDetails: { ...(accountInput.roleDetails ?? {}) },
    createdAt: new Date().toISOString(),
  };

  const writeResult = writeJson(STORAGE_KEYS.accounts, [...accounts, newAccount]);
  if (!writeResult.ok) {
    return { ok: false, errorKey: writeResult.errorKey };
  }

  return { ok: true, account: newAccount };
}

/**
 * Update an existing demo account's profile fields (name, email, address, roleDetails)
 * without changing account ID, role, mobile number, or password.
 * @param {string} accountId
 * @param {object} profileInput
 * @returns {{ ok: boolean, account?: object, errorKey?: string }}
 */
export function updateDemoAccountProfile(accountId, profileInput) {
  if (!accountId) {
    return { ok: false, errorKey: "errors.accountNotFound" };
  }
  const state = getAccountsState();
  if (!state.ok) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }
  const idx = state.accounts.findIndex((acc) => acc.id === accountId);
  if (idx === -1) {
    return { ok: false, errorKey: "errors.accountNotFound" };
  }

  const existing = state.accounts[idx];
  const updatedAccount = {
    ...existing,
    fullName: String(profileInput?.fullName ?? existing.fullName).trim(),
    email: String(profileInput?.email ?? "").trim(),
    address: {
      doorNumber: String(profileInput?.address?.doorNumber ?? existing.address?.doorNumber ?? "").trim(),
      street: String(profileInput?.address?.street ?? existing.address?.street ?? "").trim(),
      villageCity: String(profileInput?.address?.villageCity ?? existing.address?.villageCity ?? "").trim(),
      taluk: String(profileInput?.address?.taluk ?? existing.address?.taluk ?? "").trim(),
      district: String(profileInput?.address?.district ?? existing.address?.district ?? "").trim(),
      state: String(profileInput?.address?.state ?? existing.address?.state ?? "").trim(),
      pinCode: String(profileInput?.address?.pinCode ?? existing.address?.pinCode ?? "").trim(),
      landmark: String(profileInput?.address?.landmark ?? "").trim(),
      lat:
        profileInput?.address && Object.prototype.hasOwnProperty.call(profileInput.address, "lat")
          ? profileInput.address.lat
          : (existing.address?.lat ?? null),
      lng:
        profileInput?.address && Object.prototype.hasOwnProperty.call(profileInput.address, "lng")
          ? profileInput.address.lng
          : (existing.address?.lng ?? null),
      gpsConfirmedAt:
        profileInput?.address && Object.prototype.hasOwnProperty.call(profileInput.address, "gpsConfirmedAt")
          ? profileInput.address.gpsConfirmedAt
          : (existing.address?.gpsConfirmedAt ?? ""),
    },
    roleDetails: {
      ...(existing.roleDetails ?? {}),
      ...(profileInput?.roleDetails ?? {}),
    },
    updatedAt: new Date().toISOString(),
  };

  const nextAccounts = [...state.accounts];
  nextAccounts[idx] = updatedAccount;
  const writeRes = writeJson(STORAGE_KEYS.accounts, nextAccounts);
  if (!writeRes.ok) {
    return { ok: false, errorKey: writeRes.errorKey };
  }

  const session = getStoredSession();
  if (session && session.accountId === accountId) {
    saveStoredSession({
      ...session,
      fullName: updatedAccount.fullName,
    });
  }

  return { ok: true, account: updatedAccount };
}

/**
 * Read persisted language code.
 * @returns {"en"|"kn"|"hi"}
 */
export function getStoredLanguage() {
  if (!isStorageAvailable()) {
    return "en";
  }
  const lang = window.localStorage.getItem(STORAGE_KEYS.language);
  return VALID_LANGUAGES.includes(lang) ? lang : "en";
}

/**
 * Save selected language code.
 * @param {string} lang
 * @returns {boolean}
 */
export function setStoredLanguage(lang) {
  if (!VALID_LANGUAGES.includes(lang) || !isStorageAvailable()) {
    return false;
  }
  try {
    window.localStorage.setItem(STORAGE_KEYS.language, lang);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read temporary selected role.
 * @returns {string|null}
 */
export function getSelectedRole() {
  if (!isStorageAvailable()) {
    return null;
  }
  const role = window.localStorage.getItem(STORAGE_KEYS.selectedRole);
  return VALID_ROLES.includes(role) ? role : null;
}

/**
 * Save temporary selected role.
 * @param {string} role
 * @returns {boolean}
 */
export function setSelectedRole(role) {
  if (!VALID_ROLES.includes(role) || !isStorageAvailable()) {
    return false;
  }
  try {
    window.localStorage.setItem(STORAGE_KEYS.selectedRole, role);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read temporary registration draft.
 * @returns {object|null}
 */
export function getRegistrationDraft() {
  const result = readJson(STORAGE_KEYS.registrationDraft, null);
  if (!result.ok || !result.value || typeof result.value !== "object") {
    return null;
  }
  if (result.value.role && !VALID_ROLES.includes(result.value.role)) {
    clearRegistrationDraft();
    return null;
  }
  return result.value;
}

/**
 * Save temporary registration draft.
 * @param {object} draft
 * @returns {{ ok: boolean, errorKey?: string }}
 */
export function saveRegistrationDraft(draft) {
  return writeJson(STORAGE_KEYS.registrationDraft, draft);
}

/**
 * Remove temporary registration draft.
 */
export function clearRegistrationDraft() {
  if (!isStorageAvailable()) {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEYS.registrationDraft);
  } catch {
    // Ignore
  }
}

/**
 * Read current demo session record.
 * @returns {object|null}
 */
export function getStoredSession() {
  const result = readJson(STORAGE_KEYS.session, null);
  if (!result.ok || !result.value || typeof result.value !== "object") {
    return null;
  }
  const session = result.value;
  if (
    typeof session.accountId !== "string" ||
    !VALID_ROLES.includes(session.role) ||
    typeof session.fullName !== "string"
  ) {
    clearStoredSession();
    return null;
  }
  return session;
}

/**
 * Persist current demo session record (kept separate from account records).
 * @param {object} session
 * @returns {{ ok: boolean, errorKey?: string }}
 */
export function saveStoredSession(session) {
  return writeJson(STORAGE_KEYS.session, session);
}

/**
 * Clear current demo session record.
 */
export function clearStoredSession() {
  if (!isStorageAvailable()) {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEYS.session);
  } catch {
    // Ignore
  }
}

/**
 * Store a one-time notice across page navigation using sessionStorage.
 * @param {{ type: "error"|"success"|"info"|"warning", key: string, params?: object }} notice
 */
export function setFlashNotice(notice) {
  try {
    window.sessionStorage.setItem(FLASH_NOTICE_KEY, JSON.stringify(notice));
  } catch {
    // Ignore if sessionStorage is unavailable
  }
}

/**
 * Consume and clear a one-time notice from sessionStorage.
 * @returns {{ type: string, key: string, params?: object }|null}
 */
export function consumeFlashNotice() {
  try {
    const raw = window.sessionStorage.getItem(FLASH_NOTICE_KEY);
    if (!raw) {
      return null;
    }
    window.sessionStorage.removeItem(FLASH_NOTICE_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
