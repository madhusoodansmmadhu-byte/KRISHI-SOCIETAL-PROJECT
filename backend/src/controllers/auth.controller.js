import {
  getAuthenticatedSupabaseClient,
  getSupabaseClient,
} from "../config/supabase.js";
import {
  createAuthenticatedSession,
  destroySession,
  ensureCsrfSession,
  getServerSession,
  updateServerSession,
} from "../services/authSession.service.js";

const VALID_ROLES = new Set(["small-farmer", "farmer", "buyer"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;

function appError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function validateRegistration(body) {
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const role = String(body?.role ?? "");
  const fullName = String(body?.fullName ?? "").trim();
  const mobile = String(body?.mobile ?? "").replace(/\D/g, "");

  if (!EMAIL_REGEX.test(email)) {
    throw appError(400, "INVALID_EMAIL", "A valid email address is required.");
  }

  if (password.length < 6) {
    throw appError(400, "INVALID_PASSWORD", "Password must be at least 6 characters.");
  }
  if (!VALID_ROLES.has(role)) {
    throw appError(400, "INVALID_ROLE", "Role must be small-farmer, farmer, or buyer.");
  }
  if (fullName.length < 2) {
    throw appError(400, "INVALID_PROFILE", "Full name is required.");
  }
  if (!MOBILE_REGEX.test(mobile)) {
    throw appError(400, "INVALID_MOBILE", "A valid 10-digit mobile number is required.");
  }

  return {
    email,
    password,
    role,
    fullName,
    mobile,
    address: body?.address ?? {},
    roleDetails: body?.roleDetails ?? {},
  };
}

function validateProfileInput(body) {
  const role = String(body?.role ?? "");
  const fullName = String(body?.fullName ?? "").trim();
  const mobile = String(body?.mobile ?? "").replace(/\D/g, "");
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (!VALID_ROLES.has(role)) {
    throw appError(400, "INVALID_ROLE", "Role must be small-farmer, farmer, or buyer.");
  }
  if (fullName.length < 2) {
    throw appError(400, "INVALID_PROFILE", "Full name is required.");
  }
  if (!MOBILE_REGEX.test(mobile)) {
    throw appError(400, "INVALID_MOBILE", "A valid 10-digit mobile number is required.");
  }
  if (!EMAIL_REGEX.test(email)) {
    throw appError(400, "INVALID_EMAIL", "A valid email address is required.");
  }
  return {
    role,
    fullName,
    mobile,
    email,
    address: body?.address ?? {},
    roleDetails: body?.roleDetails ?? {},
  };
}

async function ensureProfile(supabase, user, input) {
  const existing = await supabase
    .from("profiles")
    .select("id, auth_user_id, legacy_id, role, full_name, mobile, email, address, role_details")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data;

  const profileInput = {
    id: user.id,
    auth_user_id: user.id,
    role: input.role,
    full_name: input.fullName,
    mobile: input.mobile,
    email: input.email,
    address: input.address,
    role_details: input.roleDetails,
  };
  const created = await supabase
    .from("profiles")
    .insert(profileInput)
    .select("id, auth_user_id, legacy_id, role, full_name, mobile, email, address, role_details")
    .single();
  if (created.error) {
    throw appError(409, "PROFILE_CREATE_FAILED", "Unable to create the KrishiConnect profile.");
  }
  return created.data;
}

export async function csrf(request, response, next) {
  try {
    const session = await ensureCsrfSession(request, response);
    response.status(200).json({ status: "ok", data: { csrfToken: session.csrfToken } });
  } catch (error) {
    next(error);
  }
}

export async function getRegistrationDraft(request, response, next) {
  try {
    const serverSession = await getServerSession(request);
    response.status(200).json({
      status: "ok",
      data: { draft: serverSession?.session?.registrationDraft ?? null },
    });
  } catch (error) {
    next(error);
  }
}

export async function saveRegistrationDraft(request, response, next) {
  try {
    const draft = request.body?.draft;
    if (!draft || typeof draft !== "object") {
      throw appError(400, "INVALID_DRAFT", "A valid registration draft is required.");
    }
    await updateServerSession(request.sessionId, {
      ...request.serverSession,
      registrationDraft: draft,
      updatedAt: new Date().toISOString(),
    });
    response.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function clearRegistrationDraft(request, response, next) {
  try {
    const session = { ...request.serverSession };
    delete session.registrationDraft;
    await updateServerSession(request.sessionId, session);
    response.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function signup(request, response, next) {
  try {
    const input = validateRegistration(request.body);
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          role: input.role,
          full_name: input.fullName,
          mobile: input.mobile,
          address: input.address,
          role_details: input.roleDetails,
        },
      },
    });
    if (error) {
      const code =
        /already|exists|registered/i.test(error.message)
          ? "AUTH_ACCOUNT_EXISTS"
          : "AUTH_SIGNUP_FAILED";
      throw appError(409, code, "Unable to create the Supabase account.");
    }

    if (!data.session) {
      response.status(202).json({
        status: "ok",
        data: {
          requiresEmailConfirmation: true,
          userId: data.user?.id ?? null,
        },
      });
      return;
    }

    const authenticatedSupabase = getAuthenticatedSupabaseClient(data.session.access_token);
    const profile = await ensureProfile(authenticatedSupabase, data.user, input);
    await createAuthenticatedSession({
      request,
      response,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: new Date(data.session.expires_at * 1000).toISOString(),
      user: data.user,
      profile,
    });

    response.status(201).json({
      status: "ok",
      data: {
        requiresEmailConfirmation: false,
        userId: data.user.id,
        profile,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function login(request, response, next) {
  try {
    const email = String(request.body?.email ?? "").trim().toLowerCase();
    const password = String(request.body?.password ?? "");
    const role = String(request.body?.role ?? "");
    if (!EMAIL_REGEX.test(email) || password.length < 6 || !VALID_ROLES.has(role)) {
      throw appError(400, "INVALID_AUTH_INPUT", "Email, password and portal role are required.");
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      throw appError(401, "AUTH_LOGIN_FAILED", "Email or password is incorrect.");
    }

    const authenticatedSupabase = getAuthenticatedSupabaseClient(data.session.access_token);
    const { data: profile, error: profileError } = await authenticatedSupabase
      .from("profiles")
      .select("id, auth_user_id, legacy_id, role, full_name, mobile, email, address, role_details")
      .eq("auth_user_id", data.user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) {
      throw appError(403, "PROFILE_REQUIRED", "Complete your KrishiConnect profile.");
    }
    if (profile.role !== role) {
      throw appError(403, "ROLE_MISMATCH", "This account belongs to a different portal.");
    }

    await createAuthenticatedSession({
      request,
      response,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: new Date(data.session.expires_at * 1000).toISOString(),
      user: data.user,
      profile,
    });

    response.status(200).json({ status: "ok", data: { profile } });
  } catch (error) {
    next(error);
  }
}

export async function session(request, response, next) {
  try {
    response.status(200).json({
      status: "ok",
      data: { profile: request.auth.profile },
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(request, response, next) {
  try {
    await destroySession(request, response);
    response.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function createProfile(request, response, next) {
  try {
    const input = validateProfileInput(request.body);
    const supabase = getAuthenticatedSupabaseClient(request.auth.accessToken);
    const profile = await ensureProfile(supabase, request.auth.user, input);
    response.status(201).json({ status: "ok", data: profile });
  } catch (error) {
    next(error);
  }
}

export async function updateProfile(request, response, next) {
  try {
    const profileInput = {};
    if (Object.prototype.hasOwnProperty.call(request.body ?? {}, "fullName")) {
      profileInput.full_name = String(request.body.fullName ?? "").trim();
      if (!profileInput.full_name) {
        throw appError(400, "INVALID_PROFILE", "Full name is required.");
      }
    }
    if (Object.prototype.hasOwnProperty.call(request.body ?? {}, "mobile")) {
      const mobile = String(request.body.mobile ?? "").replace(/\D/g, "");
      profileInput.mobile = mobile || null;
      if (mobile && !MOBILE_REGEX.test(mobile)) {
        throw appError(400, "INVALID_MOBILE", "A valid 10-digit mobile number is required.");
      }
    }
    if (Object.prototype.hasOwnProperty.call(request.body ?? {}, "email")) {
      const email = String(request.body.email ?? "").trim().toLowerCase();
      profileInput.email = email || null;
      if (email && !EMAIL_REGEX.test(email)) {
        throw appError(400, "INVALID_EMAIL", "A valid email address is required.");
      }
    }
    if (Object.prototype.hasOwnProperty.call(request.body ?? {}, "address")) {
      profileInput.address = request.body.address ?? {};
    }
    if (Object.prototype.hasOwnProperty.call(request.body ?? {}, "roleDetails")) {
      profileInput.role_details = {
        ...(request.auth.profile.role_details ?? {}),
        ...(request.body.roleDetails ?? {}),
      };
    }
    if (Object.keys(profileInput).length === 0) {
      throw appError(400, "INVALID_PROFILE", "No profile fields were supplied.");
    }

    const supabase = getAuthenticatedSupabaseClient(request.auth.accessToken);
    const { data, error } = await supabase
      .from("profiles")
      .update(profileInput)
      .eq("auth_user_id", request.auth.user.id)
      .select("id, auth_user_id, legacy_id, role, full_name, mobile, email, address, role_details")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw appError(404, "PROFILE_NOT_FOUND", "The KrishiConnect profile was not found.");
    }
    response.status(200).json({ status: "ok", data });
  } catch (error) {
    next(error);
  }
}
