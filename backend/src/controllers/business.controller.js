import { getAuthenticatedSupabaseClient } from "../config/supabase.js";
import {
  createResource,
  deleteResource,
  listResource,
  updateResource,
} from "../services/business.service.js";

function getClient(request) {
  return getAuthenticatedSupabaseClient(request.auth.accessToken);
}

export async function list(request, response, next) {
  try {
    const data = await listResource(getClient(request), request.params.resource);
    response.status(200).json({ status: "ok", data });
  } catch (error) {
    next(error);
  }
}

export async function create(request, response, next) {
  try {
    const data = await createResource(
      getClient(request),
      request.params.resource,
      request.body,
      request.auth.profile,
    );
    response.status(201).json({ status: "ok", data });
  } catch (error) {
    next(error);
  }
}

export async function update(request, response, next) {
  try {
    const data = await updateResource(
      getClient(request),
      request.params.resource,
      request.params.id,
      request.body,
      request.auth.profile,
    );
    response.status(200).json({ status: "ok", data });
  } catch (error) {
    next(error);
  }
}

export async function remove(request, response, next) {
  try {
    await deleteResource(
      getClient(request),
      request.params.resource,
      request.params.id,
      request.auth.profile,
    );
    response.status(204).end();
  } catch (error) {
    next(error);
  }
}
