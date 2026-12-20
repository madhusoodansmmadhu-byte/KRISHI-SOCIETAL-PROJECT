function resolveDefaultApiBaseUrl() {
  if (globalThis.KRISHICONNECT_API_BASE_URL) {
    return globalThis.KRISHICONNECT_API_BASE_URL;
  }
  if (typeof window !== "undefined" && window.location) {
    const { hostname, port } = window.location;
    if (
      (hostname === "localhost" || hostname === "127.0.0.1") &&
      port &&
      port !== "3000"
    ) {
      return `http://${hostname}:3000/api`;
    }
  }
  return "/api";
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "REQUEST_FAILED" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(path, options = {}) {
  const baseUrl = resolveDefaultApiBaseUrl();
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const contentType = response.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    throw new ApiError(
      typeof data === "object" && data?.error?.message
        ? data.error.message
        : `Request failed with status ${response.status}`,
      {
        status: response.status,
        code: typeof data === "object" && data?.error?.code ? data.error.code : "REQUEST_FAILED",
      },
    );
  }

  return data;
}

/**
 * Send multipart/form-data to the backend API with a timeout.
 * @param {string} path
 * @param {FormData} formData
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
export async function apiUploadFormData(path, formData, options = {}) {
  const baseUrl = resolveDefaultApiBaseUrl();
  const timeoutMs = Number(options.timeoutMs ?? 30000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      throw new ApiError(
        typeof data === "object" && data?.error?.message
          ? data.error.message
          : `Request failed with status ${response.status}`,
        {
          status: response.status,
          code: typeof data === "object" && data?.error?.code ? data.error.code : "REQUEST_FAILED",
        },
      );
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.name === "AbortError") {
      throw new ApiError("Request timed out", {
        status: 504,
        code: "AI_TIMEOUT",
      });
    }
    throw new ApiError("Unable to reach the backend server", {
      status: 0,
      code: "BACKEND_UNREACHABLE",
    });
  } finally {
    clearTimeout(timer);
  }
}
