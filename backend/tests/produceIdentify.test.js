import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_PRODUCE_IMAGE_BYTES,
  detectImageMimeFromMagicBytes,
  validateGeminiIdentificationPayload,
  validateUploadedProduceImage,
} from "../src/validators/produceIdentify.validator.js";
import {
  ProduceAiError,
  identifyProduceFromImage,
} from "../src/services/geminiProduce.service.js";
import { env } from "../src/config/env.js";
import app from "../src/app.js";

const VALID_JPEG_HEADER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_WEBP_HEADER = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

test("detectImageMimeFromMagicBytes identifies JPEG, PNG, and WEBP and rejects text", () => {
  assert.equal(detectImageMimeFromMagicBytes(VALID_JPEG_HEADER), "image/jpeg");
  assert.equal(detectImageMimeFromMagicBytes(VALID_PNG_HEADER), "image/png");
  assert.equal(detectImageMimeFromMagicBytes(VALID_WEBP_HEADER), "image/webp");
  assert.equal(
    detectImageMimeFromMagicBytes(Buffer.from("not an image file")),
    null,
  );
});

test("validateUploadedProduceImage handles missing, unsupported, oversized, and fake images", () => {
  assert.equal(validateUploadedProduceImage(undefined).code, "IMAGE_REQUIRED");

  assert.equal(
    validateUploadedProduceImage({
      mimetype: "application/pdf",
      size: 100,
      buffer: Buffer.from("%PDF-1.4-fake-data"),
    }).code,
    "UNSUPPORTED_IMAGE_FORMAT",
  );

  assert.equal(
    validateUploadedProduceImage({
      mimetype: "image/jpeg",
      size: MAX_PRODUCE_IMAGE_BYTES + 1,
      buffer: VALID_JPEG_HEADER,
    }).code,
    "IMAGE_TOO_LARGE",
  );

  assert.equal(
    validateUploadedProduceImage({
      mimetype: "image/jpeg",
      size: 20,
      buffer: Buffer.from("plain text disguised"),
    }).code,
    "INVALID_IMAGE_CONTENT",
  );

  const ok = validateUploadedProduceImage({
    mimetype: "image/png",
    size: VALID_PNG_HEADER.length,
    buffer: VALID_PNG_HEADER,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.mimeType, "image/png");
});

test("validateGeminiIdentificationPayload normalizes single and multiple crops and enforces schema", () => {
  assert.equal(validateGeminiIdentificationPayload(null).valid, false);
  assert.equal(validateGeminiIdentificationPayload({ items: "bad" }).valid, false);

  const multi = validateGeminiIdentificationPayload({
    items: [
      {
        category: "Vegetables",
        crop_id: "tomato",
        produce_name: "Tomato",
        confidence_level: "high",
        needs_confirmation: false,
      },
      {
        category: "Spices and Other Produce",
        crop_id: "",
        produce_name: "Ginger",
        confidence_level: "medium",
        needs_confirmation: true,
      },
    ],
    uncertain_items: [{ produce_name: "Leafy greens", reason: "Partially blurred" }],
    image_notes: "Two harvested crops visible.",
  });

  assert.equal(multi.valid, true);
  assert.equal(multi.data.items.length, 2);
  assert.equal(multi.data.items[0].crop_id, "tomato");
  assert.equal(multi.data.items[0].needs_confirmation, true);
  assert.equal(multi.data.items[1].crop_id, "ginger");
  assert.equal(multi.data.items[1].category_id, "spices_other");
  assert.equal(multi.data.uncertain_items.length, 1);
});

test("identifyProduceFromImage handles missing API key and missing model safely", async () => {
  await assert.rejects(
    () =>
      identifyProduceFromImage(
        { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
        { apiKey: "", model: "gemini-2.5-flash" },
      ),
    (err) => err instanceof ProduceAiError && err.code === "MISSING_API_KEY",
  );

  await assert.rejects(
    () =>
      identifyProduceFromImage(
        { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
        { apiKey: "fake-test-key", model: "your_configured_gemini_model" },
      ),
    (err) => err instanceof ProduceAiError && err.code === "INVALID_MODEL",
  );
});

test("identifyProduceFromImage processes mocked valid, multi-crop, empty, malformed, quota, auth, and timeout responses", async () => {
  const makeClient = (handler) => ({
    models: {
      generateContent: handler,
    },
  });

  // Valid multi-crop response
  const multiResult = await identifyProduceFromImage(
    { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
    {
      apiKey: "mock-key",
      model: "gemini-2.5-flash",
      client: makeClient(async () => ({
        text: JSON.stringify({
          items: [
            {
              category: "Vegetables",
              crop_id: "tomato",
              produce_name: "Tomato",
              confidence_level: "high",
              needs_confirmation: true,
            },
            {
              category: "Vegetables",
              crop_id: "onion",
              produce_name: "Onion",
              confidence_level: "medium",
              needs_confirmation: true,
            },
          ],
          uncertain_items: [],
          image_notes: "",
        }),
      })),
    },
  );
  assert.equal(multiResult.items.length, 2);
  assert.equal(multiResult.empty, false);

  // Empty detection (no produce detected)
  const emptyResult = await identifyProduceFromImage(
    { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
    {
      apiKey: "mock-key",
      model: "gemini-2.5-flash",
      client: makeClient(async () => ({
        text: JSON.stringify({
          items: [],
          uncertain_items: [{ produce_name: "Unclear object", reason: "Too blurry" }],
          image_notes: "No clear harvested produce detected.",
        }),
      })),
    },
  );
  assert.equal(emptyResult.empty, true);
  assert.equal(emptyResult.uncertain_items.length, 1);

  // Malformed JSON response
  await assert.rejects(
    () =>
      identifyProduceFromImage(
        { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
        {
          apiKey: "mock-key",
          model: "gemini-2.5-flash",
          client: makeClient(async () => ({ text: "{broken json" })),
        },
      ),
    (err) => err.code === "INVALID_AI_RESPONSE",
  );

  // Quota error
  await assert.rejects(
    () =>
      identifyProduceFromImage(
        { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
        {
          apiKey: "mock-key",
          model: "gemini-2.5-flash",
          client: makeClient(async () => {
            const err = new Error("RESOURCE_EXHAUSTED quota exceeded");
            err.status = 429;
            throw err;
          }),
        },
      ),
    (err) => err.code === "AI_QUOTA_EXHAUSTED" && err.status === 429,
  );

  // Invalid API key error (must not expose key)
  await assert.rejects(
    () =>
      identifyProduceFromImage(
        { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
        {
          apiKey: "secret-abc-123",
          model: "gemini-2.5-flash",
          client: makeClient(async () => {
            const err = new Error("API_KEY_INVALID");
            err.status = 401;
            throw err;
          }),
        },
      ),
    (err) =>
      err.code === "INVALID_API_KEY" &&
      !err.message.includes("secret-abc-123"),
  );

  // Timeout
  await assert.rejects(
    () =>
      identifyProduceFromImage(
        { buffer: VALID_JPEG_HEADER, mimeType: "image/jpeg" },
        {
          apiKey: "mock-key",
          model: "gemini-2.5-flash",
          timeoutMs: 25,
          client: makeClient(
            ({ config }) =>
              new Promise((_, reject) => {
                config.abortSignal.addEventListener("abort", () => {
                  const e = new Error("Aborted");
                  e.name = "AbortError";
                  reject(e);
                });
              }),
          ),
        },
      ),
    (err) => err.code === "AI_TIMEOUT" && err.status === 504,
  );
});

test("HTTP POST /api/produce/identify validates uploads and returns safe JSON errors", async () => {
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    // Missing image
    const missingResp = await fetch(`${baseUrl}/api/produce/identify`, {
      method: "POST",
    });
    assert.equal(missingResp.status, 400);
    const missingJson = await missingResp.json();
    assert.equal(missingJson.error.code, "IMAGE_REQUIRED");

    // Unsupported MIME type
    const badForm = new FormData();
    badForm.append(
      "image",
      new Blob(["hello"], { type: "text/plain" }),
      "notes.txt",
    );
    const badResp = await fetch(`${baseUrl}/api/produce/identify`, {
      method: "POST",
      body: badForm,
    });
    assert.equal(badResp.status, 400);
    const badJson = await badResp.json();
    assert.equal(badJson.error.code, "UNSUPPORTED_IMAGE_FORMAT");

    // Valid PNG upload with unconfigured GEMINI_API_KEY returns 503 MISSING_API_KEY cleanly
    const prevKey = env.geminiApiKey;
    env.geminiApiKey = "";
    try {
      const validForm = new FormData();
      validForm.append(
        "image",
        new Blob([VALID_PNG_HEADER], { type: "image/png" }),
        "tomato.png",
      );
      const aiResp = await fetch(`${baseUrl}/api/produce/identify`, {
        method: "POST",
        body: validForm,
      });
      assert.equal(aiResp.status, 503);
      const aiJson = await aiResp.json();
      assert.equal(aiJson.error.code, "MISSING_API_KEY");
    } finally {
      env.geminiApiKey = prevKey;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
