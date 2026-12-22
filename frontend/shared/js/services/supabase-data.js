import { apiRequest } from "./api-client.js";

export async function listBusinessResource(resource) {
  const result = await apiRequest(`/business/${resource}`);
  return result.data;
}

export async function createBusinessResource(resource, payload) {
  const result = await apiRequest(`/business/${resource}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function updateBusinessResource(resource, id, payload) {
  const result = await apiRequest(`/business/${resource}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function deleteBusinessResource(resource, id) {
  await apiRequest(`/business/${resource}/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
