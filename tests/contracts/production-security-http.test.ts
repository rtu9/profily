import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toError } from "../../apps/api/src/http.js";
import { getCorsHeaders, isOriginAllowed } from "../../apps/api/src/security.js";

describe("Managed Functions boundary security contracts", () => {
  it("keeps separate authentication cookies when serializing a Functions response", async () => {
    const { responseHeadersForFunctionsHost } = await import("../../apps/api/src/floci-handler.js");
    const session = "session=fixture; Expires=Wed, 01 Jan 2027 00:00:00 GMT; HttpOnly";
    const state = "state=; Max-Age=0; HttpOnly";
    const headers = responseHeadersForFunctionsHost([
      ["Set-Cookie", session],
      ["set-cookie", state],
      ["Content-Type", "application/json"],
    ]);
    assert.deepEqual(headers && Object.fromEntries(Object.entries(headers)), {
      "set-cookie": [session, state],
      "content-type": "application/json",
    });
  });

  it("keeps unexpected exception contents out of logs and responses in development", () => {
    const originalMode = process.env.APP_MODE;
    const originalLog = console.error;
    const logs: unknown[][] = [];
    try {
      process.env.APP_MODE = "development";
      console.error = (...args) => {
        logs.push(args);
      };
      const result = toError(new Error("provider credential=private-test-value"));
      assert.equal(result.status, 500);
      assert.equal(JSON.stringify([result, logs]).includes("private-test-value"), false);
    } finally {
      console.error = originalLog;
      if (originalMode === undefined) delete process.env.APP_MODE;
      else process.env.APP_MODE = originalMode;
    }
  });

  it("allows only configured origins in production", () => {
    const originalMode = process.env.APP_MODE;
    const originalOrigins = process.env.CORS_ALLOWED_ORIGINS;
    try {
      process.env.APP_MODE = "production";
      process.env.CORS_ALLOWED_ORIGINS = "https://app.talent.test,https://admin.talent.test";
      assert.equal(isOriginAllowed("https://app.talent.test"), true);
      assert.equal(isOriginAllowed("https://attacker.evil.test"), false);
      const headers = getCorsHeaders("https://app.talent.test");
      assert.equal(headers["Access-Control-Allow-Origin"], "https://app.talent.test");
      assert.equal(headers["Access-Control-Allow-Credentials"], "true");
      assert.equal(headers.Vary, "Origin");
    } finally {
      process.env.APP_MODE = originalMode;
      process.env.CORS_ALLOWED_ORIGINS = originalOrigins;
    }
  });

  it("permits localhost only outside production", () => {
    const originalMode = process.env.APP_MODE;
    const originalOrigins = process.env.CORS_ALLOWED_ORIGINS;
    try {
      process.env.APP_MODE = "test";
      delete process.env.CORS_ALLOWED_ORIGINS;
      assert.equal(isOriginAllowed("http://localhost:3000"), true);
      assert.equal(isOriginAllowed("https://random-external-site.test"), false);
    } finally {
      process.env.APP_MODE = originalMode;
      process.env.CORS_ALLOWED_ORIGINS = originalOrigins;
    }
  });

  it("sanitizes unexpected errors at the Functions response boundary", () => {
    const originalMode = process.env.APP_MODE;
    try {
      process.env.APP_MODE = "production";
      const response = toError(
        new Error("SensitiveDatabaseError: Password=SuperSecret123! at /var/data/internal.db"),
      );
      assert.equal(response.status, 500);
      const body = JSON.stringify(response.jsonBody);
      assert.equal(body.includes("SuperSecret123!"), false);
      assert.equal(body.includes("internal.db"), false);
    } finally {
      process.env.APP_MODE = originalMode;
    }
  });
});
