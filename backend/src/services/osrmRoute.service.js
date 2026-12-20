import { env } from "../config/env.js";

const ROUTE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const routeCache = new Map();

export class RouteServiceError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "RouteServiceError";
    this.code = code;
    this.status = status;
  }
}

export function clearRouteCache() {
  routeCache.clear();
}

export function parseAndValidateCoordinate(value, type) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return null;
  }
  if (type === "lat" && (num < -90 || num > 90)) {
    return null;
  }
  if (type === "lng" && (num < -180 || num > 180)) {
    return null;
  }
  return Math.round(num * 1e6) / 1e6;
}

function buildCacheKey(oLat, oLng, dLat, dLng, baseUrl) {
  return `${baseUrl}|${oLat},${oLng}->${dLat},${dLng}`;
}

function setBoundedCache(key, value) {
  if (routeCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = routeCache.keys().next().value;
    if (firstKey) {
      routeCache.delete(firstKey);
    }
  }
  routeCache.set(key, {
    value,
    expiresAt: Date.now() + ROUTE_CACHE_TTL_MS,
  });
}

function isPublicDemoOsrm(url) {
  return /router\.project-osrm\.org/i.test(String(url ?? ""));
}

/**
 * Retrieve road-route distance and duration from OSRM.
 * Note: OSRM expects `{longitude},{latitude};{longitude},{latitude}`.
 */
export async function getDrivingRoute({
  originLat,
  originLng,
  destLat,
  destLng,
  osrmBaseUrl = env.osrmBaseUrl,
  timeoutMs = env.osrmTimeoutMs,
  fetchFn = globalThis.fetch,
}) {
  const oLat = parseAndValidateCoordinate(originLat, "lat");
  const oLng = parseAndValidateCoordinate(originLng, "lng");
  const dLat = parseAndValidateCoordinate(destLat, "lat");
  const dLng = parseAndValidateCoordinate(destLng, "lng");

  if (oLat === null || oLng === null || dLat === null || dLng === null) {
    throw new RouteServiceError(
      "INVALID_COORDINATES",
      400,
      "Valid origin and destination GPS coordinates (lat/lng) are required for road routing.",
    );
  }

  const normalizedBase = String(osrmBaseUrl || env.osrmBaseUrl).replace(/\/+$/, "");
  const cacheKey = buildCacheKey(oLat, oLng, dLat, dLng, normalizedBase);
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.value,
      cached: true,
    };
  }
  if (cached) {
    routeCache.delete(cacheKey);
  }

  // Handle identical origin and destination coordinates safely without network hop
  if (Math.abs(oLat - dLat) < 1e-6 && Math.abs(oLng - dLng) < 1e-6) {
    const samePoint = {
      available: true,
      distanceMeters: 0,
      distanceKm: 0,
      durationSeconds: 0,
      durationMinutes: 0,
      provider: "osrm",
      isPublicDemoServer: isPublicDemoOsrm(normalizedBase),
      cached: false,
    };
    setBoundedCache(cacheKey, samePoint);
    return samePoint;
  }

  if (typeof fetchFn !== "function") {
    throw new RouteServiceError(
      "OSRM_UNAVAILABLE",
      503,
      "Server fetch client is unavailable for OSRM routing.",
    );
  }

  // OSRM route API format strictly requires longitude first, latitude second
  const requestUrl = `${normalizedBase}/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=false`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(timeoutMs || 8000));

  try {
    const response = await fetchFn(requestUrl, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new RouteServiceError(
        "OSRM_UNAVAILABLE",
        503,
        `OSRM routing service returned HTTP ${response.status}. Road distance is currently unavailable.`,
      );
    }

    const payload = await response.json();
    const firstRoute = payload?.routes?.[0];
    if (
      payload?.code !== "Ok" ||
      !firstRoute ||
      !Number.isFinite(Number(firstRoute.distance)) ||
      !Number.isFinite(Number(firstRoute.duration))
    ) {
      throw new RouteServiceError(
        "NO_DRIVING_ROUTE",
        422,
        "No driving road route could be resolved between the confirmed farm and buyer coordinates.",
      );
    }

    const distanceMeters = Math.round(Number(firstRoute.distance));
    const durationSeconds = Math.round(Number(firstRoute.duration));
    const result = {
      available: true,
      distanceMeters,
      distanceKm: Math.round((distanceMeters / 1000) * 100) / 100,
      durationSeconds,
      durationMinutes: Math.round((durationSeconds / 60) * 10) / 10,
      provider: "osrm",
      isPublicDemoServer: isPublicDemoOsrm(normalizedBase),
      cached: false,
    };

    setBoundedCache(cacheKey, result);
    return result;
  } catch (error) {
    if (error instanceof RouteServiceError) {
      throw error;
    }
    if (error?.name === "AbortError") {
      throw new RouteServiceError(
        "OSRM_TIMEOUT",
        504,
        "OSRM road-routing request timed out. You can still calculate price proceeds without automated road distance.",
      );
    }
    throw new RouteServiceError(
      "OSRM_UNAVAILABLE",
      503,
      "Unable to reach the OSRM road-routing service right now.",
    );
  } finally {
    clearTimeout(timer);
  }
}
