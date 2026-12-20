/**
 * Demo authentication, session management, logout, and dashboard role guards.
 * Uses localStorage only via storage.js (never connects to Supabase or external auth).
 */

import {
  VALID_ROLES,
  isStorageAvailable,
  findAccountByMobile,
  findAccountById,
  getStoredSession,
  saveStoredSession,
  clearStoredSession,
  setFlashNotice,
} from "./storage.js";
import { navigateTo } from "./navigation.js";

/**
 * Create and persist a demo session for a validated account.
 * @param {object} account
 * @returns {{ ok: boolean, session?: object, errorKey?: string }}
 */
export function startDemoSession(account) {
  if (!account || !VALID_ROLES.includes(account.role)) {
    return { ok: false, errorKey: "validation.invalidRole" };
  }

  const session = {
    accountId: account.id,
    role: account.role,
    fullName: account.fullName,
    mobile: account.mobile,
    loggedInAt: new Date().toISOString(),
  };

  const result = saveStoredSession(session);
  if (!result.ok) {
    return { ok: false, errorKey: result.errorKey };
  }
  return { ok: true, session };
}

/**
 * Attempt demo login using mobile number, password, and currently selected role.
 * Rejects missing accounts, wrong passwords, and role mismatches.
 * @param {{ mobile: string, password: string, selectedRole: string }} credentials
 * @returns {{ ok: boolean, account?: object, session?: object, errorKey?: string, errorParams?: object }}
 */
export function loginDemoUser({ mobile, password, selectedRole }) {
  if (!isStorageAvailable()) {
    return { ok: false, errorKey: "errors.storageUnavailable" };
  }

  if (!VALID_ROLES.includes(selectedRole)) {
    return { ok: false, errorKey: "validation.invalidRole" };
  }

  const account = findAccountByMobile(mobile);
  if (!account) {
    return { ok: false, errorKey: "errors.accountNotFound" };
  }

  if (account.password !== String(password ?? "")) {
    return { ok: false, errorKey: "errors.wrongPassword" };
  }

  if (account.role !== selectedRole) {
    return {
      ok: false,
      errorKey: "errors.roleMismatch",
      errorParams: {
        actualRoleKey: account.role,
        selectedRoleKey: selectedRole,
      },
    };
  }

  const sessionResult = startDemoSession(account);
  if (!sessionResult.ok) {
    return { ok: false, errorKey: sessionResult.errorKey };
  }

  return {
    ok: true,
    account,
    session: sessionResult.session,
  };
}

/**
 * Retrieve the currently signed-in account if the session is valid and matches an existing account.
 * @returns {{ session: object, account: object }|null}
 */
export function getActiveAuthenticatedUser() {
  const session = getStoredSession();
  if (!session) {
    return null;
  }
  const account = findAccountById(session.accountId);
  if (!account || account.role !== session.role) {
    clearStoredSession();
    return null;
  }
  return { session, account };
}

/**
 * Guard a role dashboard against unauthorized direct access or mismatched-role sessions.
 * @param {"small-farmer"|"farmer"|"buyer"} expectedRole
 * @returns {{ session: object, account: object }|null}
 */
export function requireRoleSession(expectedRole) {
  if (!VALID_ROLES.includes(expectedRole)) {
    navigateTo("pages/role-selection.html");
    return null;
  }

  const active = getActiveAuthenticatedUser();
  if (!active || active.account.role !== expectedRole) {
    setFlashNotice({
      type: "error",
      key: "errors.unauthorizedDashboard",
      params: { roleKey: expectedRole },
    });
    navigateTo("pages/role-selection.html");
    return null;
  }

  return active;
}

/**
 * Log out the current demo user and return to the account or role-selection screen.
 */
export function logoutDemoUser() {
  clearStoredSession();
  setFlashNotice({
    type: "info",
    key: "errors.loggedOut",
  });
  navigateTo("pages/account.html");
}
