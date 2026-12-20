import { GoogleGenAI, Type } from "@google/genai";

import { env } from "../config/env.js";

const ALLOWED_VOICE_ROLES = new Set(["small-farmer", "farmer"]);
const ALLOWED_LANGUAGES = new Set(["en", "kn", "hi"]);
const PLACEHOLDER_API_KEYS = new Set([
  "your_gemini_api_key_here",
  "your_google_api_key_here",
]);
const PLACEHOLDER_MODELS = new Set(["your_configured_gemini_model"]);

const TOKEN_TTL_MS = 15 * 60 * 1000;
const NEW_SESSION_WINDOW_MS = 90 * 1000;

export class VoiceLiveError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "VoiceLiveError";
    this.code = code;
    this.status = status;
  }
}

export function getVoiceGreetingPrompt(language = "en") {
  if (language === "kn") {
    return "ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ಕೃಷಿಕನೆಕ್ಟ್ AI ಸಹಾಯಕ. ನಿಮಗೆ ಕೃಷಿ ಅಥವಾ ಈ ಅಪ್ಲಿಕೇಶನ್ ಬಳಸುವ ಬಗ್ಗೆ ಯಾವ ಸಹಾಯ ಬೇಕು? ನನ್ನನ್ನು ಕೇಳಿ.";
  }
  if (language === "hi") {
    return "नमस्कार! मैं आपका कृषि कनेक्ट AI सहायक हूँ। आपको खेती या इस एप्लिकेशन का उपयोग करने में क्या मदद चाहिए? मुझसे पूछिए।";
  }
  return "Hello! I am your KrishiConnect AI assistant. How can I help you with farming or using this application today?";
}

function getLanguageName(lang) {
  if (lang === "kn") return "Kannada";
  if (lang === "hi") return "Hindi";
  return "English";
}

export function buildVoiceSystemInstruction(portalRole, language = "en") {
  const langName = getLanguageName(language);
  const greetingText = getVoiceGreetingPrompt(language);

  const commonRules = `
You are the KrishiConnect voice assistant.
Primary spoken response language: ${langName} (${language}). You also understand natural spoken Kannada, Hindi, and English. Respond in the farmer's selected language (${langName}) unless they clearly ask you to switch to Kannada, Hindi, or English.
Speak warmly, clearly, concisely, and in simple farmer-friendly language.
When asked to deliver your opening greeting, say this greeting naturally in ${langName}: "${greetingText}"

Strict Truth & Safety Rules:
1. Never invent market prices, buyer offers, transport charges, road distances, production expenses, earnings, or buyer demand.
2. Never claim a feature exists if it is not implemented in KrishiConnect.
3. Never perform financial arithmetic in your head when deterministic tool data is available—always invoke the appropriate read-only tool and read back the verified numbers accurately.
4. You CANNOT submit listings, delete farms or crops, accept/reject offers, send counteroffers, confirm orders, or modify any database/storage record. If the farmer wants to take an action, explain which screen/button to use and remind them to confirm it themselves in the interface.
5. Keep spoken answers clear and practical (2 to 5 concise sentences unless the farmer asks for step-by-step details).
`.trim();

  if (portalRole === "small-farmer") {
    return `${commonRules}

Portal Scope: SMALL FARMER PORTAL ONLY.
You help Small Farmers understand and use ONLY Small Farmer features:
- Small Farmer Dashboard: Sell Produce card, My Produce section, Buyer Offers & Orders section, and Account Summary.
- Sell Produce workflow: Take Photo, Upload from Gallery (JPEG/PNG/WEBP up to 8 MB, Gemini crop identification), or Select Produce Manually across 6 categories and 34 crops.
- Identify Produce page: Confirm, correct, remove, or add crops manually before entering details.
- Produce Details page: Quantity, unit (kg, quintal, ton), grade (Premium, Grade A, Grade B, Mixed/Other), optional harvest date, optional expected price per kg, selling preference ("Sell Individually" or "Open to Collective Selling"), optional confirmed farm location (for Nearby Buyers within 50 km), and optional description/photo.
- Review & Submit page: Check details and publish immediately as an active demo listing stored in browser localStorage and IndexedDB.
- My Produce & Buyer Offers: Edit or delete eligible listings (deletion is blocked if a buyer order is accepted/confirmed), and respond to incoming Buyer purchase requests (Accept, Send Counteroffer, Reject, Mark Completed, Cancel).
Honesty limits:
- Selecting "Open to Collective Selling" only records the farmer's preference on the listing; cross-farmer cooperative pooling groups are NOT implemented yet.
- Do NOT claim Farmer Portal features (multi-farm management, pre-harvest estimation, Price & Profit Engine, or multi-farm combined selling) exist inside the Small Farmer portal.
Always use get_current_page_context, get_small_farmer_listings, or get_small_farmer_buyer_offers when the farmer asks about their current screen, listings, or offers.`;
  }

  return `${commonRules}

Portal Scope: FARMER PORTAL ONLY.
You help Farmers understand and use all Farmer Portal features accurately:
- Farmer Dashboard: 8 live computed stats, 6 quick actions, Farm Overview, Recent Produce Estimates, Upcoming Harvest Dates, Individual & Combined Selling Summary, Recently Updated Listings, and Buyer Offers & Orders summary.
- My Farms (Add Farm, Edit Farm, Farm Details): Register multiple farms with location, optional confirmed GPS coordinates ("Use Current Farm Location"), area (acre/hectare), ownership/management type (Owned/Leased/Managed), season, dates, cultivated crops, and optional farm photo.
- Sell Produce & Pre-Harvest Estimation: Select one or multiple farms, identify crops via photo (Gemini AI) or manually, enter pre-harvest total and grade-wise breakdown (must sum to total), units (kg, quintal, tonne), crop condition, optional price/kg, and visibility ("Publish immediately as expected produce" vs "Keep private until harvest confirmation").
- Combined Selling: Combine the SAME crop across 2 or more farms owned by the SAME Farmer account while preserving each farm's contribution and grade totals. Cross-farmer combining across different farmer accounts is NOT supported.
- Harvest Management & My Produce: Update full or partial actual harvested quantities without overwriting original pre-harvest estimates; filter and manage individual and combined listings.
- Buyer Offers & My Orders: Negotiate Buyer purchase requests and counteroffers (Accept, Counteroffer, Reject, Confirm, Mark Completed, Cancel). This is direct request negotiation and counteroffers — NOT a public bidding auction.
- Earnings & Profit page: Currently shows an honest empty state because verified sales settlement and expense records are not yet connected. Never invent past earnings or payments.
- Price & Profit Engine: Available on Buyer Offers and via your tools to compute Gross Revenue, Net Sale Proceeds, and Net Profit (only when production cost is provided), and to compare eligible offers using OSRM road distance when GPS coordinates are confirmed.

Critical Farmer Distinctions:
- Always distinguish Expected Pre-Harvest Estimates from Confirmed Actual Harvested Stock.
- Always distinguish Individual Listings from Multi-Farm Combined Listings.
- Always distinguish Available Stock from Committed/Reserved Stock.
- Always distinguish Pending Buyer Requests/Counteroffers from Accepted/Confirmed Orders.
- Never call Net Sale Proceeds "Profit" when production cost is missing.
Always call the Farmer read-only tools before answering questions about the farmer's current page, farms, estimates, combined listings, offers, orders, or profit calculations.`;
}

export function buildVoiceToolDeclarations(portalRole) {
  const sharedPageTool = {
    name: "get_current_page_context",
    description:
      "Read the currently open KrishiConnect page title, URL path, active UI language, and summary of controls on screen.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  };

  if (portalRole === "small-farmer") {
    return [
      {
        functionDeclarations: [
          sharedPageTool,
          {
            name: "get_small_farmer_listings",
            description:
              "Read the authenticated Small Farmer's active produce listings stored in this browser.",
            parameters: {
              type: Type.OBJECT,
              properties: {},
            },
          },
          {
            name: "get_small_farmer_buyer_offers",
            description:
              "Read incoming Buyer purchase requests, counteroffers, and confirmed orders for the authenticated Small Farmer.",
            parameters: {
              type: Type.OBJECT,
              properties: {},
            },
          },
        ],
      },
    ];
  }

  return [
    {
      functionDeclarations: [
        sharedPageTool,
        {
          name: "get_farmer_farms",
          description:
            "Read the authenticated Farmer's registered farms including location, area, crops, and whether GPS coordinates are confirmed.",
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: "get_farmer_estimates",
          description:
            "Read the authenticated Farmer's individual produce estimates, actual harvested quantities, and remaining available stock.",
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: "get_farmer_combined_listings",
          description:
            "Read the authenticated Farmer's same-account multi-farm combined listings and farm-wise contributions.",
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: "get_farmer_buyer_offers_and_orders",
          description:
            "Read incoming Buyer purchase requests, counteroffers, and orders for the authenticated Farmer.",
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: "calculate_offer_price_and_profit",
          description:
            "Run the deterministic Price & Profit Engine on a specific Buyer offer/request ID belonging to the current Farmer, optionally supplying delivery scenario and costs.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              requestId: {
                type: Type.STRING,
                description: "The Buyer offer/request ID to analyze.",
              },
              deliveryResponsibility: {
                type: Type.STRING,
                description: "Either 'farmer_delivers' or 'buyer_collects'.",
              },
              journeyType: {
                type: Type.STRING,
                description: "Either 'one_way' or 'return_trip'.",
              },
              transportCost: {
                type: Type.NUMBER,
                description: "Actual or estimated transport cost paid by farmer in INR.",
              },
              packagingCost: {
                type: Type.NUMBER,
                description: "Packaging cost in INR.",
              },
              loadingUnloadingCost: {
                type: Type.NUMBER,
                description: "Loading/unloading cost in INR.",
              },
              handlingCost: {
                type: Type.NUMBER,
                description: "Handling cost in INR.",
              },
              tollsCost: {
                type: Type.NUMBER,
                description: "Toll charges in INR.",
              },
              otherFarmerCosts: {
                type: Type.NUMBER,
                description: "Other farmer-paid expenses in INR.",
              },
              transportReimbursement: {
                type: Type.NUMBER,
                description: "Transport reimbursement paid by buyer in INR.",
              },
              buyerDeductions: {
                type: Type.NUMBER,
                description: "Deductions by buyer (e.g., transport or quality deduction) in INR.",
              },
              paymentFees: {
                type: Type.NUMBER,
                description: "Payment/mandi fees in INR.",
              },
              allocatedProductionCost: {
                type: Type.NUMBER,
                description: "Optional allocated cultivation/production cost in INR.",
              },
            },
            required: ["requestId"],
          },
        },
        {
          name: "compare_farmer_offers",
          description:
            "Compare two or more eligible Buyer offers for the same crop belonging to the current Farmer using the deterministic Price & Profit Engine.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              cropId: {
                type: Type.STRING,
                description: "Optional crop ID filter (e.g., 'tomato', 'onion').",
              },
            },
          },
        },
      ],
    },
  ];
}

export function validateVoiceTokenRequest({ portalRole, language }) {
  const normalizedRole = String(portalRole ?? "").trim();
  const normalizedLang = String(language ?? "en").trim();

  if (!ALLOWED_VOICE_ROLES.has(normalizedRole)) {
    throw new VoiceLiveError(
      "VOICE_ROLE_NOT_ALLOWED",
      403,
      "Native voice assistant is restricted to authenticated Small Farmer and Farmer portals only.",
    );
  }

  if (!ALLOWED_LANGUAGES.has(normalizedLang)) {
    throw new VoiceLiveError(
      "VOICE_LANGUAGE_UNSUPPORTED",
      400,
      "Supported voice assistant languages are English (en), Kannada (kn), and Hindi (hi).",
    );
  }

  return { portalRole: normalizedRole, language: normalizedLang };
}

function classifyLiveTokenError(error) {
  if (error instanceof VoiceLiveError) return error;
  const msg = String(error?.message ?? "");
  const status = Number(error?.status ?? 0);

  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|permission/i.test(msg)) {
    return new VoiceLiveError(
      "INVALID_API_KEY",
      401,
      "Gemini Live API credentials were rejected. Check GEMINI_API_KEY in backend .env.",
    );
  }
  if (status === 404 || /not found|unsupported.*model/i.test(msg)) {
    return new VoiceLiveError(
      "LIVE_MODEL_UNAVAILABLE",
      502,
      "Configured GEMINI_LIVE_MODEL is unavailable or does not support ephemeral Live sessions.",
    );
  }
  if (status === 429 || /quota|rate limit|RESOURCE_EXHAUSTED/i.test(msg)) {
    return new VoiceLiveError(
      "AI_QUOTA_EXHAUSTED",
      429,
      "Gemini Live API rate limit or quota reached. Please try again shortly.",
    );
  }
  if (/timeout|abort/i.test(msg)) {
    return new VoiceLiveError(
      "LIVE_TOKEN_TIMEOUT",
      504,
      "Timed out while requesting an ephemeral Gemini Live token.",
    );
  }
  return new VoiceLiveError(
    "LIVE_TOKEN_FAILED",
    502,
    "Unable to initialize a Gemini Live voice session right now.",
  );
}

/**
 * Mint a single-use, short-lived, server-constrained Gemini Live ephemeral token.
 * Permanent `env.geminiApiKey` never leaves the backend.
 */
export async function createLiveVoiceEphemeralToken(
  { portalRole, language },
  { apiKey = env.geminiApiKey, liveModel = env.geminiLiveModel, apiVersion = env.geminiLiveApiVersion, aiClient } = {},
) {
  const validated = validateVoiceTokenRequest({ portalRole, language });

  const trimmedKey = String(apiKey ?? "").trim();
  if (!trimmedKey || PLACEHOLDER_API_KEYS.has(trimmedKey)) {
    throw new VoiceLiveError(
      "MISSING_API_KEY",
      503,
      "Gemini Live voice assistant is not configured on the backend (missing GEMINI_API_KEY).",
    );
  }

  const trimmedModel = String(liveModel ?? "").trim();
  if (!trimmedModel || PLACEHOLDER_MODELS.has(trimmedModel)) {
    throw new VoiceLiveError(
      "LIVE_MODEL_UNAVAILABLE",
      500,
      "GEMINI_LIVE_MODEL is not configured properly on the backend.",
    );
  }

  const client =
    aiClient ??
    new GoogleGenAI({
      apiKey: trimmedKey,
      httpOptions: { apiVersion: apiVersion || "v1alpha" },
    });

  const now = Date.now();
  const expireTime = new Date(now + TOKEN_TTL_MS).toISOString();
  const newSessionExpireTime = new Date(now + NEW_SESSION_WINDOW_MS).toISOString();
  const systemInstruction = buildVoiceSystemInstruction(validated.portalRole, validated.language);
  const tools = buildVoiceToolDeclarations(validated.portalRole);

  try {
    const tokenRes = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: trimmedModel,
          config: {
            responseModalities: ["AUDIO"],
            systemInstruction,
            tools,
            sessionResumption: {},
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        },
      },
    });

    if (!tokenRes?.name || typeof tokenRes.name !== "string") {
      throw new VoiceLiveError(
        "LIVE_TOKEN_FAILED",
        502,
        "Gemini returned an empty ephemeral auth token.",
      );
    }

    const effectiveVersion = apiVersion || "v1alpha";
    const websocketUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${effectiveVersion}.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenRes.name)}`;

    return {
      token: tokenRes.name,
      model: trimmedModel,
      apiVersion: effectiveVersion,
      websocketUrl,
      portalRole: validated.portalRole,
      language: validated.language,
      greetingText: getVoiceGreetingPrompt(validated.language),
      expiresAt: expireTime,
      newSessionExpiresAt: newSessionExpireTime,
      uses: 1,
      demoOnly: true,
    };
  } catch (error) {
    throw classifyLiveTokenError(error);
  }
}
