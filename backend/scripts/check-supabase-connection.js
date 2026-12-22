import { env } from "../src/config/env.js";

const REQUEST_TIMEOUT_MS = 10_000;

function fail(message) {
  console.error(`Supabase Auth endpoint connectivity: FAIL (${message})`);
  process.exitCode = 1;
}

async function checkSupabaseConnection() {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    fail("SUPABASE_URL and SUPABASE_ANON_KEY must be configured");
    return;
  }

  let authSettingsUrl;
  let projectHost;
  try {
    const projectUrl = new URL(env.supabaseUrl);
    if (
      projectUrl.protocol !== "https:" ||
      !/^[a-z0-9-]+\.supabase\.co$/.test(projectUrl.hostname) ||
      projectUrl.username ||
      projectUrl.password
    ) {
      throw new TypeError("Unsupported project URL");
    }
    projectHost = projectUrl.host;
    authSettingsUrl = new URL("/auth/v1/settings", projectUrl);
  } catch {
    fail("SUPABASE_URL is invalid");
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(authSettingsUrl, {
      headers: {
        apikey: env.supabaseAnonKey,
        Authorization: `Bearer ${env.supabaseAnonKey}`,
      },
      signal: controller.signal,
    });

    if (response.ok) {
      if (new URL(response.url).host !== projectHost) {
        fail("response host does not match configured project");
        return;
      }
      console.log(
        `Supabase Auth endpoint connectivity: PASS (HTTP ${response.status})`,
      );
      return;
    }

    if (response.status === 401 || response.status === 403) {
      fail("authentication rejected");
    } else if (response.status >= 500) {
      fail("Supabase service unavailable");
    } else {
      fail(`Auth endpoint returned HTTP ${response.status}`);
    }
  } catch (error) {
    if (error.name === "AbortError") {
      fail("request timed out");
    } else {
      fail("network request failed");
    }
  } finally {
    clearTimeout(timeout);
  }
}

await checkSupabaseConnection();
