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
