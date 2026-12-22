import { randomBytes } from "node:crypto";

import { env } from "../config/env.js";
import { createSessionStore } from "./sessionStore.service.js";

const SESSION_COOKIE_NAME = "kc_session";
const CSRF_HEADER_NAME = "x-csrf-token";

const sessionStore = createSessionStore({
  directory: env.sessionStoreDirectory,
  encryptionKey: env.sessionEncryptionKey,
});

function parseCookies(header = "") {
  const cookies = {};
  for (const item of String(header).split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0) continue;
    const name = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if (name) {
      cookies[name] = decodeURIComponent(value);
    }
  }
  return cookies;
}

function cookieOptions({ maxAgeMs, clear = false } = {}) {
  const options = [
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (env.cookieSecure) options.push("Secure");
  if (clear) {
    options.push("Max-Age=0");
    options.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  } else if (maxAgeMs) {
    options.push(`Max-Age=${Math.floor(maxAgeMs / 1000)}`);
  }
  return options.join("; ");
}

function setSessionCookie(response, sessionId, maxAgeMs) {
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${cookieOptions({ maxAgeMs })}`,
  );
}

function clearSessionCookie(response) {
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; ${cookieOptions({ clear: true })}`,
  );
}

function getSessionId(request) {
  return parseCookies(request.headers.cookie)[SESSION_COOKIE_NAME] ?? "";
}

function createCsrfToken() {
  return randomBytes(32).toString("base64url");
}

export async function ensureCsrfSession(request, response) {
  const existingId = getSessionId(request);
  const existing = await sessionStore.get(existingId);
  if (existing?.csrfToken) {
    return { sessionId: existingId, csrfToken: existing.csrfToken };
  }

  const csrfToken = createCsrfToken();
  const sessionId = await sessionStore.create({
    csrfToken,
    expiresAt: new Date(Date.now() + env.csrfSessionMaxAgeMs).toISOString(),
    createdAt: new Date().toISOString(),
  });
  setSessionCookie(response, sessionId, env.csrfSessionMaxAgeMs);
  return { sessionId, csrfToken };
}

export async function requireCsrf(request, response, next) {
  try {
    const sessionId = getSessionId(request);
    const session = await sessionStore.get(sessionId);
    const supplied = String(request.get(CSRF_HEADER_NAME) ?? "");
    if (!session?.csrfToken || !supplied || supplied !== session.csrfToken) {
      response.status(403).json({
        error: {
          code: "CSRF_TOKEN_INVALID",
          message: "The request could not be verified.",
        },
      });
      return;
    }
    request.sessionId = sessionId;
    request.serverSession = session;
    next();
  } catch (error) {
    next(error);
  }
}

export async function createAuthenticatedSession({
  request,
  response,
  accessToken,
  refreshToken,
  expiresAt,
  user,
  profile,
}) {
  const oldSessionId = getSessionId(request);
  const oldSession = await sessionStore.get(oldSessionId);
  const csrfToken = oldSession?.csrfToken || createCsrfToken();
  const session = {
    accessToken,
    refreshToken,
    expiresAt,
    userId: user.id,
    profile,
    csrfToken,
    createdAt: oldSession?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const sessionId = await sessionStore.replace(oldSessionId, session);
  setSessionCookie(response, sessionId, env.sessionCookieMaxAgeMs);
  return { sessionId, csrfToken };
}

export async function getAuthenticatedSession(request) {
  const sessionId = getSessionId(request);
  const session = await sessionStore.get(sessionId);
  return session?.accessToken ? { sessionId, session } : null;
}

export async function getServerSession(request) {
  const sessionId = getSessionId(request);
  const session = await sessionStore.get(sessionId);
  return session ? { sessionId, session } : null;
}

export async function updateServerSession(sessionId, session) {
  await sessionStore.update(sessionId, session);
}

export async function updateAuthenticatedSession(sessionId, session) {
  await sessionStore.update(sessionId, session);
}

export async function destroySession(request, response) {
  const sessionId = getSessionId(request);
  await sessionStore.delete(sessionId);
  clearSessionCookie(response);
}

export function getSessionCookieName() {
  return SESSION_COOKIE_NAME;
}
