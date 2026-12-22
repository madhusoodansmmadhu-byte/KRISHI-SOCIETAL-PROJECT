import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const configDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(configDirectory, "../../../.env") });

const normalizeSupabaseUrl = (value) =>
  String(value ?? "")
    .trim()
    .replace(/^https?:\/\/(?=https?:\/\/)/i, "");

const port = Number(process.env.PORT ?? 4173);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const osrmTimeoutMs = Number(process.env.OSRM_TIMEOUT_MS ?? 8000);
const sessionCookieMaxAgeMs = Number(process.env.SESSION_COOKIE_MAX_AGE_MS ?? 604800000);
const csrfSessionMaxAgeMs = Number(process.env.CSRF_SESSION_MAX_AGE_MS ?? 1800000);

const defaultOrigins = [
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

const configuredOrigins = String(process.env.ALLOWED_FRONTEND_ORIGINS ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port,
  supabaseUrl: normalizeSupabaseUrl(process.env.SUPABASE_URL),
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "",
  geminiLiveModel: process.env.GEMINI_LIVE_MODEL ?? "gemini-live-1",
  geminiLiveApiVersion: process.env.GEMINI_LIVE_API_VERSION ?? "v1beta",
  osrmBaseUrl: String(process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org").replace(/\/+$/, ""),
  osrmTimeoutMs: Number.isFinite(osrmTimeoutMs) && osrmTimeoutMs > 0 ? osrmTimeoutMs : 8000,
  allowedOrigins: configuredOrigins.length > 0 ? configuredOrigins : defaultOrigins,
  hasExplicitAllowedOrigins: configuredOrigins.length > 0,
  sessionEncryptionKey: process.env.SESSION_ENCRYPTION_KEY ?? "",
  sessionStoreDirectory:
    process.env.SESSION_STORE_DIR
      ? path.resolve(configDirectory, "../../../", process.env.SESSION_STORE_DIR)
      : path.resolve(configDirectory, "../../.sessions"),
  sessionCookieMaxAgeMs:
    Number.isFinite(sessionCookieMaxAgeMs) && sessionCookieMaxAgeMs > 0
      ? sessionCookieMaxAgeMs
      : 604800000,
  csrfSessionMaxAgeMs:
    Number.isFinite(csrfSessionMaxAgeMs) && csrfSessionMaxAgeMs > 0
      ? csrfSessionMaxAgeMs
      : 1800000,
  cookieSecure: process.env.NODE_ENV === "production",
};
