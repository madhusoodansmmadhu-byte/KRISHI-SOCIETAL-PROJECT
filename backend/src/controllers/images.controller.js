import { randomUUID } from "node:crypto";

import {
  getAuthenticatedSupabaseClient,
} from "../config/supabase.js";
import {
  detectImageMimeFromMagicBytes,
} from "../validators/produceIdentify.validator.js";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function appError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function validateImage(file) {
  if (!file) {
    throw appError(400, "IMAGE_REQUIRED", "An image file is required.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw appError(413, "IMAGE_TOO_LARGE", "Image size exceeds the 8 MB limit.");
  }
  const declaredMime = String(file.mimetype ?? "").toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(declaredMime)) {
    throw appError(400, "UNSUPPORTED_IMAGE_FORMAT", "Unsupported image format.");
  }
  const detectedMime = detectImageMimeFromMagicBytes(file.buffer);
  if (!detectedMime) {
    throw appError(400, "INVALID_IMAGE_CONTENT", "The image content is invalid.");
  }
  return detectedMime;
}

function getBucketAndPath(request, file, mimeType) {
  const kind = String(request.body?.kind ?? "");
  const authUserId = request.auth.user.id;
  const imageId = String(request.body?.legacyId ?? "").trim() || randomUUID();
  if (kind === "small-farmer") {
    const listingId = String(request.body?.listingId ?? "").trim();
    if (!listingId) {
      throw appError(400, "LISTING_ID_REQUIRED", "listingId is required.");
    }
    return {
      bucketId: "krishiconnect-small-farmer-images",
      objectPath: `small-farmer/${authUserId}/${listingId}/${imageId}`,
      imageId,
      mimeType,
      fileName: file.originalname || `${imageId}.jpg`,
    };
  }
  if (kind === "farmer") {
    const farmId = String(request.body?.farmId ?? "").trim();
    if (!farmId) {
      throw appError(400, "FARM_ID_REQUIRED", "farmId is required.");
    }
    return {
      bucketId: "krishiconnect-farmer-images",
      objectPath: `farmer/${authUserId}/${farmId}/${imageId}`,
      imageId,
      mimeType,
      fileName: file.originalname || `${imageId}.jpg`,
    };
  }
  throw appError(400, "INVALID_IMAGE_KIND", "Image kind must be small-farmer or farmer.");
}

export async function upload(request, response, next) {
  try {
    const mimeType = validateImage(request.file);
    const { bucketId, objectPath, imageId, fileName } =
      getBucketAndPath(request, request.file, mimeType);
    const client = getAuthenticatedSupabaseClient(request.auth.accessToken);

    const { error: uploadError } = await client.storage
      .from(bucketId)
      .upload(objectPath, request.file.buffer, {
        contentType: mimeType,
        upsert: false,
      });
    if (uploadError) {
      throw appError(409, "IMAGE_UPLOAD_FAILED", uploadError.message);
    }

    const metadata = {
      legacy_id: imageId,
      owner_profile_id: request.auth.profile.id,
      listing_id: request.body?.listingId ?? null,
      farm_id: request.body?.farmId ?? null,
      harvest_estimate_id: request.body?.estimateId ?? null,
      bucket_id: bucketId,
      object_path: objectPath,
      file_name: fileName,
      mime_type: mimeType,
      size_bytes: request.file.size,
    };

    const { data, error } = await client
      .from("produce_images")
      .insert(metadata)
      .select("*")
      .single();
    if (error) {
      const orphan = {
        bucketId,
        objectPath,
        reason: error.message,
      };
      const orphanError = appError(500, "IMAGE_METADATA_FAILED", "The image uploaded but metadata could not be saved.");
      orphanError.name = "ImageServiceError";
      orphanError.orphan = orphan;
      throw orphanError;
    }

    response.status(201).json({ status: "ok", data });
  } catch (error) {
    next(error);
  }
}

export async function signedUrl(request, response, next) {
  try {
    const client = getAuthenticatedSupabaseClient(request.auth.accessToken);
    const { data: image, error } = await client
      .from("produce_images")
      .select("bucket_id, object_path")
      .eq("id", request.params.id)
      .maybeSingle();
    if (error) throw error;
    if (!image) {
      throw appError(404, "IMAGE_NOT_FOUND", "Image record not found.");
    }

    const { data, error: signedError } = await client.storage
      .from(image.bucket_id)
      .createSignedUrl(image.object_path, 3600);
    if (signedError) throw signedError;
    response.status(200).json({ status: "ok", data });
  } catch (error) {
    next(error);
  }
}

export async function remove(request, response, next) {
  try {
    const client = getAuthenticatedSupabaseClient(request.auth.accessToken);
    const { data: image, error } = await client
      .from("produce_images")
      .select("id, bucket_id, object_path")
      .eq("id", request.params.id)
      .maybeSingle();
    if (error) throw error;
    if (!image) {
      throw appError(404, "IMAGE_NOT_FOUND", "Image record not found.");
    }

    const { error: storageError } = await client.storage
      .from(image.bucket_id)
      .remove([image.object_path]);
    if (storageError) throw storageError;

    const { error: metadataError } = await client
      .from("produce_images")
      .delete()
      .eq("id", image.id);
    if (metadataError) throw metadataError;
    response.status(204).end();
  } catch (error) {
    next(error);
  }
}
