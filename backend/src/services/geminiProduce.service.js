import { GoogleGenAI, Type } from "@google/genai";

import { env } from "../config/env.js";
import {
  CANONICAL_CROPS,
  PRODUCE_CATEGORIES,
  validateGeminiIdentificationPayload,
} from "../validators/produceIdentify.validator.js";

const DEFAULT_TIMEOUT_MS = 25000;
const PLACEHOLDER_API_KEY = "your_gemini_api_key_here";
const PLACEHOLDER_MODEL = "your_configured_gemini_model";

export class ProduceAiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "ProduceAiError";
    this.code = code;
    this.status = status;
  }
}

const PRODUCE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          crop_id: { type: Type.STRING },
          produce_name: { type: Type.STRING },
          confidence_level: { type: Type.STRING },
          needs_confirmation: { type: Type.BOOLEAN },
        },
        required: [
          "category",
          "crop_id",
          "produce_name",
          "confidence_level",
          "needs_confirmation",
        ],
      },
    },
    uncertain_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          produce_name: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
      },
    },
    image_notes: { type: Type.STRING },
  },
  required: ["items", "uncertain_items", "image_notes"],
};

function buildProducePrompt() {
  const categoryList = PRODUCE_CATEGORIES.map((c) => c.label).join(", ");
  const cropMapping = CANONICAL_CROPS.map(
    (c) => `${c.crop_id} (${c.name} -> ${c.category_id})`,
  ).join("; ");

  return [
    "You are an agricultural produce identification assistant for farmers.",
    "Carefully inspect the uploaded photograph and identify ONLY clearly visible harvested agricultural produce.",
    "Rules:",
    "1. Identify all clearly visible distinct harvested produce types.",
    `2. Assign each item to one of these exact categories: ${categoryList}.`,
    "3. Return a clear common produce_name and canonical English crop_id.",
    `4. Prefer these canonical crop_id mappings when applicable: ${cropMapping}.`,
    "5. If any visible produce is blurry, partially hidden, or uncertain, list it in uncertain_items instead of guessing.",
    "6. Avoid guessing when an item cannot be identified reliably.",
    "7. Do NOT identify background objects, baskets, tables, hands, soil, packaging, or walls as produce.",
    "8. Do NOT claim quality, grade, freshness, weight, or market value.",
    "9. Do NOT infer exact quantities from the photograph.",
    "10. If multiple distinct crops are visible in the photo, return each crop as a separate entry in items.",
    '11. Always set needs_confirmation to true and confidence_level to "high", "medium", or "low".',
    "Return valid JSON matching the requested schema.",
  ].join("\n");
}

function stripJsonCodeFences(text) {
  const trimmed = String(text ?? "").trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function mapProviderError(error) {
  if (error instanceof ProduceAiError) {
    return error;
  }

  const message = String(error?.message ?? "");
  const status = Number(error?.status ?? error?.statusCode ?? 0);
  const lower = message.toLowerCase();

  if (
    error?.name === "AbortError" ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("aborted")
  ) {
    return new ProduceAiError(
      "AI_TIMEOUT",
      504,
      "Produce recognition timed out. Please retry or select your produce manually.",
    );
  }

  if (
    status === 429 ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted")
  ) {
    return new ProduceAiError(
      "AI_QUOTA_EXHAUSTED",
      429,
      "AI recognition quota limit reached temporarily. Please try again later or select produce manually.",
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission denied") ||
    lower.includes("unauthenticated")
  ) {
    return new ProduceAiError(
      "INVALID_API_KEY",
      502,
      "AI recognition service authentication failed. Please check server Gemini configuration or use manual selection.",
    );
  }

  if (
    status === 404 ||
    (lower.includes("model") &&
      (lower.includes("not found") ||
        lower.includes("unsupported") ||
        lower.includes("invalid")))
  ) {
    return new ProduceAiError(
      "INVALID_MODEL",
      502,
      "Configured Gemini model is unavailable or invalid. Please check GEMINI_MODEL on the server.",
    );
  }

  if (
    status === 400 &&
    (lower.includes("image") || lower.includes("mime") || lower.includes("unable to process"))
  ) {
    return new ProduceAiError(
      "UNSUPPORTED_IMAGE",
      400,
      "The uploaded image could not be processed by AI. Please upload a clearer JPEG, PNG, or WEBP photo.",
    );
  }

  return new ProduceAiError(
    "AI_PROVIDER_ERROR",
    502,
    "Unable to identify produce with AI right now. You can retry or select produce manually.",
  );
}

/**
 * Identify produce items from an uploaded image buffer via Google Gemini.
 * Supports dependency injection (`clientOverride`, `configOverride`) for safe unit testing.
 *
 * @param {{ buffer: Buffer, mimeType: string }} imageInput
 * @param {{ client?: object, apiKey?: string, model?: string, timeoutMs?: number }} [options]
 * @returns {Promise<{ modelUsed: string, items: Array<object>, uncertain_items: Array<object>, image_notes: string, empty: boolean }>}
 */
export async function identifyProduceFromImage(imageInput, options = {}) {
  const apiKey = String(options.apiKey ?? env.geminiApiKey ?? "").trim();
  const model = String(options.model ?? env.geminiModel ?? "").trim();
  const timeoutMs = Number(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  if (!apiKey || apiKey === PLACEHOLDER_API_KEY) {
    throw new ProduceAiError(
      "MISSING_API_KEY",
      503,
      "Gemini AI recognition is not configured on the server yet. Please use manual crop selection.",
    );
  }

  if (!model || model === PLACEHOLDER_MODEL) {
    throw new ProduceAiError(
      "INVALID_MODEL",
      500,
      "Gemini model is not configured on the server. Please set GEMINI_MODEL in the server environment.",
    );
  }

  const ai = options.client ?? new GoogleGenAI({ apiKey });
  const controller = new AbortController();
  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(
        new ProduceAiError(
          "AI_TIMEOUT",
          504,
          "Produce recognition timed out. Please retry or select your produce manually.",
        ),
      );
    }, timeoutMs);
  });

  try {
    const responsePromise = ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                data: imageInput.buffer.toString("base64"),
                mimeType: imageInput.mimeType,
              },
            },
            { text: buildProducePrompt() },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: PRODUCE_RESPONSE_SCHEMA,
        abortSignal: controller.signal,
      },
    });

    const response = await Promise.race([responsePromise, timeoutPromise]);
    const rawText =
      typeof response?.text === "function" ? response.text() : response?.text;

    if (!rawText || typeof rawText !== "string") {
      throw new ProduceAiError(
        "INVALID_AI_RESPONSE",
        502,
        "AI returned an empty or unreadable response. Please retry or select produce manually.",
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(stripJsonCodeFences(rawText));
    } catch {
      throw new ProduceAiError(
        "INVALID_AI_RESPONSE",
        502,
        "AI returned an unexpected format. Please retry or select produce manually.",
      );
    }

    const validated = validateGeminiIdentificationPayload(parsed);
    if (!validated.valid) {
      throw new ProduceAiError(
        "INVALID_AI_RESPONSE",
        502,
        "AI response did not match the expected produce structure. Please select produce manually.",
      );
    }

    return {
      modelUsed: model,
      ...validated.data,
      empty: validated.data.items.length === 0,
    };
  } catch (error) {
    throw mapProviderError(error);
  } finally {
    clearTimeout(timeoutId);
  }
}
