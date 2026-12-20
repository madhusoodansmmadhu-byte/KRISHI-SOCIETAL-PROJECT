import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const configDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(configDirectory, "../../../.env") });

const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const osrmTimeoutMs = Number(process.env.OSRM_TIMEOUT_MS ?? 8000);

const defaultOrigins = [
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const configuredOrigins = String(process.env.ALLOWED_FRONTEND_ORIGINS ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port,
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "",
  geminiLiveModel: process.env.GEMINI_LIVE_MODEL ?? "gemini-live-1",
  geminiLiveApiVersion: process.env.GEMINI_LIVE_API_VERSION ?? "v1alpha",
  osrmBaseUrl: String(process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org").replace(/\/+$/, ""),
  osrmTimeoutMs: Number.isFinite(osrmTimeoutMs) && osrmTimeoutMs > 0 ? osrmTimeoutMs : 8000,
  allowedOrigins: configuredOrigins.length > 0 ? configuredOrigins : defaultOrigins,
  hasExplicitAllowedOrigins: configuredOrigins.length > 0,
};
