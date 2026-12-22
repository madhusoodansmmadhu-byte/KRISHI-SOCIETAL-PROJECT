import { createClient } from "@supabase/supabase-js";

import { env } from "./env.js";

export function getSupabaseClient() {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_ANON_KEY must be configured before using Supabase",
    );
  }

  return createClient(env.supabaseUrl, env.supabaseAnonKey);
}

export function getAuthenticatedSupabaseClient(accessToken) {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_ANON_KEY must be configured before using Supabase",
    );
  }
  if (!accessToken) {
    throw new Error("A Supabase access token is required");
  }

  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
