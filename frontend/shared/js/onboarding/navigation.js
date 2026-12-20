/**
 * Relative path resolution, role selection state, and onboarding navigation helpers.
 */

import {
  VALID_ROLES,
  getSelectedRole,
  setSelectedRole,
  clearRegistrationDraft,
  getRegistrationDraft,
} from "./storage.js";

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
export function selectRole(role) {
  if (!isValidRole(role)) {
    return false;
  }
  const existingDraft = getRegistrationDraft();
  if (existingDraft && existingDraft.role && existingDraft.role !== role) {
    clearRegistrationDraft();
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
  window.location.href = resolveFrontendUrl(targetPathFromFrontendRoot);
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
