let csrfToken = "";
let csrfTokenPromise = null;

function resolveDefaultApiBaseUrl() {
  return "/api";
}

async function ensureCsrfToken() {
  if (csrfToken) return csrfToken;
  if (csrfTokenPromise) return csrfTokenPromise;

  csrfTokenPromise = (async () => {
    const response = await fetch("/api/auth/csrf", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error("Unable to initialize the secure request session.");
    }

    const data = await response.json();
    csrfToken = String(data?.data?.csrfToken ?? "");
    if (!csrfToken) {
      throw new Error("The secure request session did not return a CSRF token.");
    }
    return csrfToken;
  })();

  try {
    return await csrfTokenPromise;
  } finally {
    csrfTokenPromise = null;
  }
}

export function clearCsrfToken() {
  csrfToken = "";
  csrfTokenPromise = null;
}

function isMutation(method) {
  return ["POST", "PATCH", "PUT", "DELETE"].includes(String(method ?? "GET").toUpperCase());
}

async function buildHeaders(options) {
  const headers = {
    ...options.headers,
  };
  if (isMutation(options.method)) {
    headers["X-CSRF-Token"] = await ensureCsrfToken();
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers["Content-Type"]
  ) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "REQUEST_FAILED" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseResponse(response) {
  const contentType = response.headers.get("content-type") ?? "";
  return contentType.includes("application/json")
    ? response.json()
    : response.text();
}

function mapApiError(response, data) {
  return new ApiError(
    typeof data === "object" && data?.error?.message
      ? data.error.message
      : `Request failed with status ${response.status}`,
    {
      status: response.status,
      code:
        typeof data === "object" && data?.error?.code
          ? data.error.code
          : "REQUEST_FAILED",
    },
  );
}

export async function apiRequest(path, options = {}) {
  const baseUrl = resolveDefaultApiBaseUrl();
  const headers = await buildHeaders(options);
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    credentials: "same-origin",
    headers,
  });
  const data = await parseResponse(response);

  if (!response.ok) {
    throw mapApiError(response, data);
  }
  return data;
}

export async function apiUploadFormData(path, formData, options = {}) {
  const timeoutMs = Number(options.timeoutMs ?? 30000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = await buildHeaders({ ...options, method: "POST" });
    const response = await fetch(`${resolveDefaultApiBaseUrl()}${path}`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
      credentials: "same-origin",
      headers,
    });
    const data = await parseResponse(response);
    if (!response.ok) {
      throw mapApiError(response, data);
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
