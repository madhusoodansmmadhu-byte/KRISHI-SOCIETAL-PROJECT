const API_BASE_URL =
  globalThis.KRISHICONNECT_API_BASE_URL ?? "/api";

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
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
    throw new Error(
      typeof data === "object" && data?.error?.message
        ? data.error.message
        : `Request failed with status ${response.status}`,
    );
  }

  return data;
}
