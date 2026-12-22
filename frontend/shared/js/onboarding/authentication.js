import {
  getSupabaseSession,
  loginSupabaseUser,
  logoutSupabaseUser,
} from "../services/supabase-auth.js";
import { setFlashNotice } from "./onboarding-state.js";
import { navigateTo } from "./navigation.js";

function mapProfile(profile) {
  if (!profile) return null;
  return {
    id: profile.id,
    role: profile.role,
    fullName: profile.full_name,
    mobile: profile.mobile ?? "",
    email: profile.email ?? "",
    address: profile.address ?? {},
    roleDetails: profile.role_details ?? {},
    createdAt: profile.created_at,
    updatedAt: profile.updated_at,
  };
}

export async function getActiveAuthenticatedUser() {
  try {
    const data = await getSupabaseSession();
    const account = mapProfile(data?.profile);
    if (!account) return null;
    return {
      session: {
        accountId: account.id,
        role: account.role,
        fullName: account.fullName,
        mobile: account.mobile,
      },
      account,
    };
  } catch (error) {
    if (error?.status === 401) {
      return null;
    }
    throw error;
  }
}

export async function requireRoleSession(expectedRole) {
  let active;
  try {
    active = await getActiveAuthenticatedUser();
  } catch {
    setFlashNotice({
      type: "error",
      key: "errors.backendUnavailable",
    });
    navigateTo("pages/role-selection.html");
    return null;
  }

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

export async function loginSupabaseSession({ email, password, selectedRole }) {
  try {
    const data = await loginSupabaseUser({
      email,
      password,
      role: selectedRole,
    });
    return {
      ok: true,
      account: mapProfile(data.profile),
      session: data.profile,
    };
  } catch (error) {
    return {
      ok: false,
      errorKey:
        error?.status === 401
          ? "errors.invalidCredentials"
          : error?.status === 403
            ? "errors.roleMismatch"
            : "errors.backendUnavailable",
      errorParams: {},
    };
  }
}

export async function logoutSupabaseSession() {
  try {
    await logoutSupabaseUser();
  } finally {
    setFlashNotice({
      type: "info",
      key: "errors.loggedOut",
    });
    navigateTo("pages/account.html");
  }
}
