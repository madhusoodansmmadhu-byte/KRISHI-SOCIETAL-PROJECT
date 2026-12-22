/**
 * Multilingual translation loader and DOM translator for English, Kannada, and Hindi.
 * Loads project-owned JSON files without external translation APIs.
 */

import { VALID_LANGUAGES, getStoredLanguage, setStoredLanguage } from "./onboarding-state.js";
import { resolveFrontendUrl } from "./navigation.js";
import {
  getSupabaseSession,
  updateSupabaseProfile,
} from "../services/supabase-auth.js";

let currentLanguage = getStoredLanguage();
let translationsCache = {};
const changeListeners = new Set();

function lookupNestedKey(obj, dottedKey) {
  if (!obj || typeof dottedKey !== "string") {
    return undefined;
  }
  return dottedKey.split(".").reduce((acc, part) => {
    if (acc && typeof acc === "object" && Object.prototype.hasOwnProperty.call(acc, part)) {
      return acc[part];
    }
    return undefined;
  }, obj);
}

function interpolate(template, params = {}) {
  if (typeof template !== "string") {
    return "";
  }
  return template.replace(/\{(\w+)\}/g, (_match, key) => {
    return Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : `{${key}}`;
  });
}

async function fetchTranslationJson(lang) {
  if (translationsCache[lang]) {
    return translationsCache[lang];
  }
  const url = resolveFrontendUrl(`shared/translations/${lang}.json`);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to load translation file for '${lang}' (${response.status})`);
  }
  const data = await response.json();
  translationsCache[lang] = data;
  return data;
}

/**
 * Initialize translations for the persisted language (and preload English fallback).
 * Updates `document.documentElement.lang` and translates static `[data-i18n]` elements.
 * @returns {Promise<"en"|"kn"|"hi">}
 */
export async function initLanguage() {
  currentLanguage = getStoredLanguage();
  try {
    const data = await getSupabaseSession();
    const preferred = data?.profile?.role_details?.language;
    if (VALID_LANGUAGES.includes(preferred)) {
      currentLanguage = preferred;
      setStoredLanguage(preferred);
    }
  } catch (error) {
    if (error?.status !== 401) {
      throw error;
    }
  }
  document.documentElement.lang = currentLanguage;

  try {
    await fetchTranslationJson("en");
  } catch (err) {
    console.warn("Unable to load English fallback translations:", err);
  }

  if (currentLanguage !== "en") {
    try {
      await fetchTranslationJson(currentLanguage);
    } catch (err) {
      console.warn(`Unable to load '${currentLanguage}' translations, falling back to 'en':`, err);
      currentLanguage = "en";
      document.documentElement.lang = "en";
    }
  }

  applyTranslationsToDocument();
  return currentLanguage;
}

/**
 * Change active language, persist the profile preference, update `<html lang>`, and re-translate page.
 * @param {string} lang
 * @returns {Promise<"en"|"kn"|"hi">}
 */
export async function setLanguage(lang) {
  const normalized = VALID_LANGUAGES.includes(lang) ? lang : "en";
  currentLanguage = normalized;
  setStoredLanguage(normalized);
  document.documentElement.lang = normalized;

  if (!translationsCache[normalized]) {
    try {
      await fetchTranslationJson(normalized);
    } catch (err) {
      console.warn(`Unable to load '${normalized}' translations:`, err);
    }
  }

  applyTranslationsToDocument();
  try {
    await updateSupabaseProfile({
      roleDetails: { language: normalized },
    });
  } catch (error) {
    if (error?.status !== 401) {
      throw error;
    }
  }
  for (const listener of changeListeners) {
    try {
      listener(currentLanguage);
    } catch (err) {
      console.error("Language change listener error:", err);
    }
  }
  return currentLanguage;
}

/**
 * Return the currently active language code.
 * @returns {"en"|"kn"|"hi"}
 */
export function getCurrentLanguage() {
  return currentLanguage;
}

/**
 * Subscribe a callback to run whenever the user changes the active language.
 * @param {(lang: string) => void} callback
 * @returns {() => void} unsubscribe function
 */
export function onLanguageChange(callback) {
  changeListeners.add(callback);
  return () => changeListeners.delete(callback);
}

/**
 * Translate a key using the active language, falling back gracefully to English or the key itself.
 * @param {string} key
 * @param {object} [params]
 * @returns {string}
 */
export function t(key, params = {}) {
  const activeDict = translationsCache[currentLanguage];
  let value = lookupNestedKey(activeDict, key);

  if (typeof value !== "string") {
    if (activeDict) {
      console.warn(`Missing translation key '${key}' in '${currentLanguage}'`);
    }
    const fallbackDict = translationsCache.en;
    value = lookupNestedKey(fallbackDict, key);
  }

  if (typeof value !== "string") {
    return key;
  }

  return interpolate(value, params);
}

/**
 * Translate a role code (`small-farmer`, `farmer`, `buyer`) into its localized display label.
 * @param {string} role
 * @returns {string}
 */
export function getRoleDisplayName(role) {
  const keyMap = {
    "small-farmer": "roles.smallFarmer.title",
    farmer: "roles.farmer.title",
    buyer: "roles.buyer.title",
  };
  return keyMap[role] ? t(keyMap[role]) : String(role ?? "");
}

/**
 * Apply translations to all elements with `data-i18n`, `data-i18n-placeholder`,
 * `data-i18n-aria-label`, and `<title data-i18n-title>`.
 * @param {ParentNode} [root=document]
 */
export function applyTranslationsToDocument(root = document) {
  const titleEl = document.querySelector("title[data-i18n-title]");
  if (titleEl) {
    const titleKey = titleEl.getAttribute("data-i18n-title");
    if (titleKey) {
      document.title = t(titleKey);
    }
  }

  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) {
      el.textContent = t(key);
    }
  });

  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) {
      el.setAttribute("placeholder", t(key));
    }
  });

  root.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria-label");
    if (key) {
      el.setAttribute("aria-label", t(key));
    }
  });
}
