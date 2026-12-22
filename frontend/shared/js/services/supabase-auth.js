import { apiRequest, clearCsrfToken } from "./api-client.js";

export async function registerSupabaseUser(input) {
  const result = await apiRequest("/auth/signup", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.data;
}

export async function loginSupabaseUser({ email, password, role }) {
  const result = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, role }),
  });
  return result.data;
}

export async function getSupabaseSession() {
  const result = await apiRequest("/auth/session");
  return result.data;
}

export async function createSupabaseProfile(profileInput) {
  const result = await apiRequest("/auth/profile", {
    method: "POST",
    body: JSON.stringify(profileInput),
  });
  return result.data;
}

export async function updateSupabaseProfile(profileInput) {
  const result = await apiRequest("/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(profileInput),
  });
  return result.data;
}

export async function logoutSupabaseUser() {
  await apiRequest("/auth/logout", { method: "POST" });
  clearCsrfToken();
}
