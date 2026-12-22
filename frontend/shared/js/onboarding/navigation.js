/**
 * Relative path resolution, role selection state, and onboarding navigation helpers.
 */

import {
  VALID_ROLES,
  getSelectedRole,
  setSelectedRole,
  clearRegistrationDraft,
  getRegistrationDraft,
  getStoredLanguage,
  getFlashNotice,
} from "./onboarding-state.js";

/**
 * Compute the relative prefix to reach `frontend/` from the current HTML page.
 * Supports `frontend/index.html`, `frontend/pages/*.html`, and `frontend/<role>/index.html`.
 * @returns {string}
 */
export function getFrontendRootPrefix() {
  const path = window.location.pathname.replace(/\\/g, "/");
  if (
    path.includes("/small-farmer/pages/") ||
    path.includes("/farmer/pages/") ||
    path.includes("/buyer/pages/")
  ) {
    return "../../";
  }
  if (
    path.includes("/pages/") ||
    path.includes("/small-farmer/") ||
    path.includes("/farmer/") ||
    path.includes("/buyer/")
  ) {
    return "../";
  }
  return "./";
}

/**
 * Build a relative URL to a path inside `frontend/`.
 * @param {string} targetPathFromFrontendRoot - e.g. "pages/account.html" or "index.html"
 * @returns {string}
 */
export function resolveFrontendUrl(targetPathFromFrontendRoot) {
  const cleanTarget = targetPathFromFrontendRoot.replace(/^\/+/, "");
  return `${getFrontendRootPrefix()}${cleanTarget}`;
}

export const ROLE_DASHBOARD_PATHS = Object.freeze({
  "small-farmer": "small-farmer/index.html",
  farmer: "farmer/index.html",
  buyer: "buyer/index.html",
});

/**
 * Check whether a role identifier is one of the three permitted portals.
 * @param {string|null|undefined} role
 * @returns {boolean}
 */
export function isValidRole(role) {
  return VALID_ROLES.includes(role);
}

/**
 * Select and persist a role, resetting any draft belonging to a different role.
 * @param {string} role
 * @returns {boolean}
 */
export async function selectRole(role) {
  if (!isValidRole(role)) {
    return false;
  }
  const existingDraft = await getRegistrationDraft();
  if (existingDraft && existingDraft.role && existingDraft.role !== role) {
    await clearRegistrationDraft();
  }
  return setSelectedRole(role);
}

/**
 * Return the currently selected valid role or null.
 * @returns {string|null}
 */
export function getCurrentRole() {
  return getSelectedRole();
}

/**
 * Redirect to a frontend-relative route.
 * @param {string} targetPathFromFrontendRoot
 */
export function navigateTo(targetPathFromFrontendRoot) {
  const targetUrl = new URL(
    resolveFrontendUrl(targetPathFromFrontendRoot),
    window.location.href,
  );
  const role = getCurrentRole();
  const lang = getStoredLanguage();
  if (lang) {
    targetUrl.searchParams.set("lang", lang);
  }
  const flash = getFlashNotice();
  if (flash) {
    targetUrl.searchParams.set("notice", JSON.stringify(flash));
  }
  if (
    role &&
    (targetPathFromFrontendRoot.includes("pages/account.html") ||
      targetPathFromFrontendRoot.includes("pages/registration.html") ||
      targetPathFromFrontendRoot.includes("pages/review.html"))
  ) {
    targetUrl.searchParams.set("role", role);
  }
  window.location.href = targetUrl.href;
}

/**
 * Navigate to the dashboard for a validated role.
 * @param {string} role
 * @returns {boolean}
 */
export function navigateToDashboard(role) {
  if (!isValidRole(role)) {
    return false;
  }
  const dashboardPath = ROLE_DASHBOARD_PATHS[role];
  if (!dashboardPath) {
    return false;
  }
  navigateTo(dashboardPath);
  return true;
}

/**
 * Ensure a valid role is selected on pages that require one (`account.html`, `registration.html`).
 * Redirects back to `pages/role-selection.html` if missing/invalid.
 * @returns {string|null}
 */
export function requireSelectedRole() {
  const role = getCurrentRole();
  if (!isValidRole(role)) {
    navigateTo("pages/role-selection.html");
    return null;
  }
  return role;
}
