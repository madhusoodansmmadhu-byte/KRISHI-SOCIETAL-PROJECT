export const VALID_ROLES = Object.freeze(["small-farmer", "farmer", "buyer"]);
export const VALID_LANGUAGES = Object.freeze(["en", "kn", "hi"]);

const FLASH_NOTICE_KEY = "flashNotice";

function getHistoryState() {
  return window.history.state && typeof window.history.state === "object"
    ? window.history.state
    : {};
}

function updateHistoryState(patch) {
  const current = getHistoryState();
  window.history.replaceState({ ...current, ...patch }, "");
}

export function normalizeMobile(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function getStoredLanguage() {
  const queryLang = new URLSearchParams(window.location.search).get("lang");
  if (VALID_LANGUAGES.includes(queryLang)) {
    return queryLang;
  }
  const lang = getHistoryState().language;
  return VALID_LANGUAGES.includes(lang) ? lang : "en";
}

export function setStoredLanguage(lang) {
  if (!VALID_LANGUAGES.includes(lang)) return false;
  updateHistoryState({ language: lang });
  return true;
}

export function getSelectedRole() {
  const queryRole = new URLSearchParams(window.location.search).get("role");
  if (VALID_ROLES.includes(queryRole)) {
    return queryRole;
  }
  const role = getHistoryState().selectedRole;
  return VALID_ROLES.includes(role) ? role : null;
}

export function setSelectedRole(role) {
  if (!VALID_ROLES.includes(role)) return false;
  updateHistoryState({ selectedRole: role });
  return true;
}

export async function getRegistrationDraft() {
  try {
    const result = await apiRequest("/auth/draft");
    const draft = result?.data?.draft;
    return draft && typeof draft === "object" ? draft : null;
  } catch {
    return null;
  }
}

export async function saveRegistrationDraft(draft) {
  try {
    await apiRequest("/auth/draft", {
      method: "POST",
      body: JSON.stringify({ draft }),
    });
    return { ok: true };
  } catch {
    return { ok: false, errorKey: "errors.backendUnavailable" };
  }
}

export async function clearRegistrationDraft() {
  try {
    await apiRequest("/auth/draft", { method: "DELETE" });
  } catch {
    // Registration draft cleanup is non-fatal.
  }
}

export function setFlashNotice(notice) {
  updateHistoryState({ [FLASH_NOTICE_KEY]: notice });
}

export function getFlashNotice() {
  const stateNotice = getHistoryState()[FLASH_NOTICE_KEY];
  if (stateNotice) return stateNotice;
  const queryNotice = new URLSearchParams(window.location.search).get("notice");
  if (!queryNotice) return null;
  try {
    return JSON.parse(queryNotice);
  } catch {
    return null;
  }
}

export function consumeFlashNotice() {
  const state = getHistoryState();
  const notice = getFlashNotice();
  if (notice) {
    delete state[FLASH_NOTICE_KEY];
    const url = new URL(window.location.href);
    url.searchParams.delete("notice");
    window.history.replaceState(state, "", url);
  }
  return notice;
}
import { apiRequest } from "../services/api-client.js";

