import assert from "node:assert/strict";
import test from "node:test";

import app from "../src/app.js";
import { env } from "../src/config/env.js";
import {
  clearRouteCache,
  getDrivingRoute,
  parseAndValidateCoordinate,
} from "../src/services/osrmRoute.service.js";
import {
  buildVoiceSystemInstruction,
  buildVoiceToolDeclarations,
  createLiveVoiceEphemeralToken,
  getVoiceGreetingPrompt,
} from "../src/services/geminiLiveToken.service.js";
import { resetVoiceTokenRateLimit } from "../src/controllers/liveVoice.controller.js";

test("parseAndValidateCoordinate enforces valid lat/lng bounds", () => {
  assert.equal(parseAndValidateCoordinate(12.5218, "lat"), 12.5218);
  assert.equal(parseAndValidateCoordinate(76.8951, "lng"), 76.8951);
  assert.equal(parseAndValidateCoordinate(95, "lat"), null);
  assert.equal(parseAndValidateCoordinate(-190, "lng"), null);
  assert.equal(parseAndValidateCoordinate("", "lat"), null);
});

test("getDrivingRoute sends lng,lat order, converts meters to km, and caches identical pairs", async () => {
  clearRouteCache();
  let calls = 0;
  let capturedUrl = "";

  const mockFetch = async (url) => {
    calls += 1;
    capturedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        code: "Ok",
        routes: [{ distance: 18450, duration: 1560 }],
      }),
    };
  };

  const first = await getDrivingRoute({
    originLat: 12.5218,
    originLng: 76.8951,
    destLat: 12.5844,
    destLng: 77.0439,
    osrmBaseUrl: "http://mock-osrm.local",
    fetchFn: mockFetch,
  });

  assert.equal(
    capturedUrl,
    "http://mock-osrm.local/route/v1/driving/76.8951,12.5218;77.0439,12.5844?overview=false",
  );
  assert.equal(first.available, true);
  assert.equal(first.distanceMeters, 18450);
  assert.equal(first.distanceKm, 18.45);
  assert.equal(first.durationMinutes, 26);
  assert.equal(first.cached, false);

  const second = await getDrivingRoute({
    originLat: 12.5218,
    originLng: 76.8951,
    destLat: 12.5844,
    destLng: 77.0439,
    osrmBaseUrl: "http://mock-osrm.local",
    fetchFn: mockFetch,
  });
  assert.equal(calls, 1);
  assert.equal(second.cached, true);
});

test("getDrivingRoute handles OSRM timeouts and provider errors without straight-line fallback", async () => {
  clearRouteCache();

  await assert.rejects(
    () =>
      getDrivingRoute({
        originLat: 12.5,
        originLng: 76.8,
        destLat: 12.9,
        destLng: 77.5,
        osrmBaseUrl: "http://mock-osrm.local",
        fetchFn: async () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          throw err;
        },
      }),
    (err) => err.code === "OSRM_TIMEOUT" && err.status === 504,
  );

  await assert.rejects(
    () =>
      getDrivingRoute({
        originLat: 12.5,
        originLng: 76.8,
        destLat: 12.9,
        destLng: 77.5,
        osrmBaseUrl: "http://mock-osrm.local",
        fetchFn: async () => ({ ok: false, status: 502 }),
      }),
    (err) => err.code === "OSRM_UNAVAILABLE" && err.status === 503,
  );
});

test("Gemini Live config separates GEMINI_LIVE_MODEL from GEMINI_MODEL and forbids buyer/admin roles", async () => {
  assert.notEqual(env.geminiLiveModel, "");
  assert.equal(env.geminiLiveApiVersion, "v1beta");

  const sfInstr = buildVoiceSystemInstruction("small-farmer", "kn");
  const fInstr = buildVoiceSystemInstruction("farmer", "hi");
  assert.match(sfInstr, /SMALL FARMER PORTAL ONLY/);
  assert.match(fInstr, /FARMER PORTAL ONLY/);

  const sfTools = buildVoiceToolDeclarations("small-farmer")[0].functionDeclarations.map((t) => t.name);
  const fTools = buildVoiceToolDeclarations("farmer")[0].functionDeclarations.map((t) => t.name);
  assert.equal(sfTools.includes("calculate_offer_price_and_profit"), false);
  assert.equal(fTools.includes("calculate_offer_price_and_profit"), true);
  assert.equal(fTools.includes("compare_farmer_offers"), true);

  await assert.rejects(
    () =>
      createLiveVoiceEphemeralToken(
        { portalRole: "buyer", language: "en" },
        { apiKey: "dummy_valid_shape_key", liveModel: "gemini-live-1" },
      ),
    (err) => err.code === "VOICE_ROLE_NOT_ALLOWED" && err.status === 403,
  );

  await assert.rejects(
    () =>
      createLiveVoiceEphemeralToken(
        { portalRole: "farmer", language: "en" },
        { apiKey: "your_google_api_key_here", liveModel: "gemini-live-1" },
      ),
    (err) => err.code === "MISSING_API_KEY" && err.status === 503,
  );
});

test("English Gemini Live greeting uses the required welcome phrase", () => {
  assert.equal(
    getVoiceGreetingPrompt("en"),
    "Welcome to KrishiConnect. Welcome to the Krishi Portal. How can I help you?",
  );
});

test("createLiveVoiceEphemeralToken creates constrained single-use ephemeral token without leaking API key", async () => {
  let capturedParams = null;
  const mockClient = {
    authTokens: {
      create: async (params) => {
        capturedParams = params;
        return { name: "auth_tokens/mock_ephemeral_123" };
      },
    },
  };

  const result = await createLiveVoiceEphemeralToken(
    { portalRole: "farmer", language: "kn" },
    { apiKey: "AIzaFakeDoNotLeak", liveModel: "gemini-live-1", aiClient: mockClient },
  );

  assert.equal(result.token, "auth_tokens/mock_ephemeral_123");
  assert.equal(result.model, "gemini-live-1");
  assert.equal(result.uses, 1);
  assert.equal(result.websocketUrl.includes("BidiGenerateContentConstrained"), true);
  assert.equal(result.websocketUrl.includes("AIzaFakeDoNotLeak"), false);
  assert.equal(capturedParams.config.uses, 1);
  assert.deepEqual(capturedParams.config.liveConnectConstraints.config.responseModalities, ["AUDIO"]);
  assert.equal(result.apiVersion, "v1beta");
  assert.match(result.websocketUrl, /generativelanguage\.v1beta\.GenerativeService\.BidiGenerateContentConstrained/);
});

test("Gemini Live accepts English, Kannada, and Hindi for both seller portals", async () => {
  for (const portalRole of ["small-farmer", "farmer"]) {
    for (const language of ["en", "kn", "hi"]) {
      const result = await createLiveVoiceEphemeralToken(
        { portalRole, language },
        {
          apiKey: "synthetic-test-key",
          liveModel: "gemini-live-1",
          aiClient: { authTokens: { create: async () => ({ name: "auth_tokens/test" }) } },
        },
      );
      assert.equal(result.portalRole, portalRole);
      assert.equal(result.language, language);
      assert.equal(result.apiVersion, "v1beta");
      assert.ok(result.greetingText);
    }
  }
});

test("HTTP /api/voice/token and /api/route/driving enforce validation and fail closed", async () => {
  resetVoiceTokenRateLimit();
  const server = app.listen(0);
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Disallow Buyer voice token request
    const buyerRes = await fetch(`${baseUrl}/api/voice/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ portalRole: "buyer", language: "en" }),
    });
    assert.equal(buyerRes.status, 403);
    const buyerJson = await buyerRes.json();
    assert.equal(buyerJson.error.code, "VOICE_ROLE_NOT_ALLOWED");

    // Reject disallowed Origin
    const originRes = await fetch(`${baseUrl}/api/voice/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil-untrusted.example.com",
      },
      body: JSON.stringify({ portalRole: "farmer", language: "en" }),
    });
    assert.equal(originRes.status, 403);
    const originJson = await originRes.json();
    assert.equal(originJson.error.code, "ORIGIN_NOT_ALLOWED");

    // Reject missing coordinates on /api/route/driving
    const routeRes = await fetch(`${baseUrl}/api/route/driving?originLat=abc&originLng=77`);
    assert.equal(routeRes.status, 400);
    const routeJson = await routeRes.json();
    assert.equal(routeJson.error.code, "INVALID_COORDINATES");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
