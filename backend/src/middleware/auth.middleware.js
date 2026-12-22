import {
  getAuthenticatedSupabaseClient,
  getSupabaseClient,
} from "../config/supabase.js";
import {
  getAuthenticatedSession,
  updateAuthenticatedSession,
} from "../services/authSession.service.js";

function unauthorized(response, message = "Authentication required") {
  response.status(401).json({
    error: {
      code: "UNAUTHORIZED",
      message,
    },
  });
}

async function refreshSession(session) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: session.refreshToken,
  });
  if (error || !data.session || !data.user) {
    return null;
  }
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: new Date(data.session.expires_at * 1000).toISOString(),
    user: data.user,
  };
}

async function verifySession(request, response) {
  const authenticated = await getAuthenticatedSession(request);
  if (!authenticated) {
    unauthorized(response);
    return null;
  }

  let session = authenticated.session;
  let accessToken = session.accessToken;
  let user;

  const expiresAtMs = Date.parse(session.expiresAt);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now() + 60_000) {
    const refreshed = await refreshSession(session);
    if (!refreshed) {
      unauthorized(response, "The authenticated session has expired");
      return null;
    }
    accessToken = refreshed.accessToken;
    user = refreshed.user;
    session = {
      ...session,
      accessToken,
      refreshToken: refreshed.refreshToken,
      expiresAt: refreshed.expiresAt,
      updatedAt: new Date().toISOString(),
    };
    await updateAuthenticatedSession(authenticated.sessionId, session);
  } else {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data?.user) {
      unauthorized(response, "The authenticated session is invalid");
      return null;
    }
    user = data.user;
  }

  const authenticatedSupabase = getAuthenticatedSupabaseClient(accessToken);
  const { data: profile, error: profileError } = await authenticatedSupabase
    .from("profiles")
    .select("id, auth_user_id, legacy_id, role, full_name, mobile, email, address, role_details")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile) {
    response.status(403).json({
      error: {
        code: "PROFILE_REQUIRED",
        message: "Complete your KrishiConnect profile before accessing application data.",
      },
    });
    return null;
  }

  session.profile = profile;
  await updateAuthenticatedSession(authenticated.sessionId, session);
  return {
    accessToken,
    user,
    profile,
    sessionId: authenticated.sessionId,
  };
}

export async function requireSupabaseUser(request, response, next) {
  try {
    const verified = await verifySession(request, response);
    if (!verified) return;
    request.auth = verified;
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireSupabaseAuth(request, response, next) {
  try {
    const verified = await verifySession(request, response);
    if (!verified) return;
    request.auth = verified;
    next();
  } catch (error) {
    next(error);
  }
}
