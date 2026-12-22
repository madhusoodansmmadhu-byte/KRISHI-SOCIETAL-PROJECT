import assert from "node:assert/strict";
import test from "node:test";

import app from "../src/app.js";

test("Supabase business routes reject missing auth and auth login rejects incomplete input", async () => {
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const businessResponse = await fetch(`${baseUrl}/api/business/farms`);
    assert.equal(businessResponse.status, 401);
    const businessJson = await businessResponse.json();
    assert.equal(businessJson.error.code, "UNAUTHORIZED");

    const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    assert.equal(csrfResponse.status, 200);
    const csrfJson = await csrfResponse.json();
    const cookie = csrfResponse.headers.get("set-cookie")?.split(";")[0];

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfJson.data.csrfToken,
        Cookie: cookie,
      },
      body: JSON.stringify({}),
    });

    test("server-managed registration draft round-trips without browser storage", async () => {
      const server = app.listen(0);
      try {
        const { port } = server.address();
        const baseUrl = `http://127.0.0.1:${port}`;
        const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
        const csrfJson = await csrfResponse.json();
        const cookie = csrfResponse.headers.get("set-cookie")?.split(";")[0];
        const headers = {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfJson.data.csrfToken,
          Cookie: cookie,
        };

        const draft = {
          role: "small-farmer",
          personal: { fullName: "Test Farmer" },
        };
        const saveResponse = await fetch(`${baseUrl}/api/auth/draft`, {
          method: "POST",
          headers,
          body: JSON.stringify({ draft }),
        });
        assert.equal(saveResponse.status, 204);

        const getResponse = await fetch(`${baseUrl}/api/auth/draft`, {
          headers: { Cookie: cookie },
        });
        const getJson = await getResponse.json();
        assert.deepEqual(getJson.data.draft, draft);

        const clearResponse = await fetch(`${baseUrl}/api/auth/draft`, {
          method: "DELETE",
          headers,
        });
        assert.equal(clearResponse.status, 204);

        const clearedResponse = await fetch(`${baseUrl}/api/auth/draft`, {
          headers: { Cookie: cookie },
        });
        const clearedJson = await clearedResponse.json();
        assert.equal(clearedJson.data.draft, null);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
    assert.equal(loginResponse.status, 400);
    const loginJson = await loginResponse.json();
    assert.equal(loginJson.error.code, "INVALID_AUTH_INPUT");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
