import { env } from "../config/env.js";
import {
  VoiceLiveError,
  createLiveVoiceEphemeralToken,
} from "../services/geminiLiveToken.service.js";

const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const ipHits = new Map();

export function resetVoiceTokenRateLimit() {
  ipHits.clear();
}

function checkRateLimit(clientKey) {
  const now = Date.now();
  const recent = (ipHits.get(clientKey) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    return false;
  }
  recent.push(now);
  ipHits.set(clientKey, recent);
  return true;
}

const LOCAL_LOOPBACK_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function isOriginAllowed(originHeader, allowedOrigins) {
  if (!originHeader) {
    // Allow same-host / server-to-server requests in local dev tests without an Origin header,
    // while failing closed whenever an explicit Origin header is disallowed.
    return true;
  }
  const trimmed = String(originHeader).trim();
  if (allowedOrigins.includes(trimmed)) {
    return true;
  }
  if (
    env.nodeEnv !== "production" &&
    LOCAL_LOOPBACK_ORIGIN_REGEX.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export async function issueLiveVoiceTokenController(request, response, next) {
  try {
    const originHeader = request.get("origin");
    if (!isOriginAllowed(originHeader, env.allowedOrigins)) {
      throw new VoiceLiveError(
        "ORIGIN_NOT_ALLOWED",
        403,
        "Origin is not authorized to request a Gemini Live voice session token.",
      );
    }

    const clientIp = request.ip || request.socket?.remoteAddress || "local";
    if (!checkRateLimit(clientIp)) {
      throw new VoiceLiveError(
        "VOICE_RATE_LIMITED",
        429,
        "Too many voice session requests. Please wait a few minutes before reconnecting.",
      );
    }

    const { portalRole, language } = request.body ?? {};
    const tokenPayload = await createLiveVoiceEphemeralToken({
      portalRole,
      language,
    });

    response.status(200).json({
      status: "ok",
      data: tokenPayload,
    });
  } catch (error) {
    next(error);
  }
}
