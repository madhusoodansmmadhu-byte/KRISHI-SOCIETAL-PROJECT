const RESOURCE_CONFIG = Object.freeze({
  profiles: { table: "profiles", createRole: null, ownerColumn: null },
  farms: { table: "farms", createRole: "farmer", ownerColumn: "owner_profile_id" },
  produce: { table: "produce_listings", createRole: "small-farmer", ownerColumn: "owner_profile_id" },
  estimates: { table: "harvest_estimates", createRole: "farmer", ownerColumn: "owner_profile_id" },
  combined: { table: "combined_listings", createRole: "farmer", ownerColumn: "owner_profile_id" },
  combined_contributions: {
    table: "combined_listing_contributions",
    createRole: "farmer",
    ownerColumn: null,
  },
  harvest_logs: { table: "harvest_logs", createRole: "farmer", ownerColumn: "owner_profile_id" },
  requests: { table: "buyer_requests", createRole: "buyer", ownerColumn: "buyer_profile_id" },
  offers: { table: "offers", createRole: null, ownerColumn: null },
  orders: { table: "orders", createRole: null, ownerColumn: null },
  order_items: { table: "order_items", createRole: null, ownerColumn: null },
  notifications: { table: "notifications", createRole: null, ownerColumn: "owner_profile_id" },
  produce_images: { table: "produce_images", createRole: null, ownerColumn: "owner_profile_id" },
});

export function getResourceConfig(resource) {
  return RESOURCE_CONFIG[resource] ?? null;
}

export function assertResourceRole(config, profile) {
  if (config.createRole && profile.role !== config.createRole) {
    const error = new Error(`This operation requires the ${config.createRole} role.`);
    error.status = 403;
    error.code = "ROLE_NOT_ALLOWED";
    throw error;
  }
}

export function injectOwnership(resource, input, profile) {
  const config = getResourceConfig(resource);
  if (!config) {
    throw new Error("Unsupported business resource");
  }
  const payload = { ...input };
  if (config.ownerColumn) {
    payload[config.ownerColumn] = profile.id;
  }
  return payload;
}

export async function listResource(client, resource) {
  const config = getResourceConfig(resource);
  if (!config) {
    const error = new Error("Unsupported business resource");
    error.status = 404;
    error.code = "RESOURCE_NOT_FOUND";
    throw error;
  }
  const { data, error } = await client.from(config.table).select("*");
  if (error) throw error;
  return data ?? [];
}

export async function createResource(client, resource, input, profile) {
  const config = getResourceConfig(resource);
  if (!config) {
    const error = new Error("Unsupported business resource");
    error.status = 404;
    error.code = "RESOURCE_NOT_FOUND";
    throw error;
  }
  assertResourceRole(config, profile);
  const payload = injectOwnership(resource, input, profile);
  const { data, error } = await client.from(config.table).insert(payload).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateResource(client, resource, id, input, profile) {
  const config = getResourceConfig(resource);
  if (!config) {
    const error = new Error("Unsupported business resource");
    error.status = 404;
    error.code = "RESOURCE_NOT_FOUND";
    throw error;
  }
  assertResourceRole(config, profile);
  const payload = injectOwnership(resource, input, profile);
  const { data, error } = await client
    .from(config.table)
    .update(payload)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const missing = new Error("Record not found or access denied.");
    missing.status = 404;
    missing.code = "RECORD_NOT_FOUND";
    throw missing;
  }
  return data;
}

export async function deleteResource(client, resource, id, profile) {
  const config = getResourceConfig(resource);
  if (!config) {
    const error = new Error("Unsupported business resource");
    error.status = 404;
    error.code = "RESOURCE_NOT_FOUND";
    throw error;
  }
  assertResourceRole(config, profile);
  const { error } = await client.from(config.table).delete().eq("id", id);
  if (error) throw error;
}
