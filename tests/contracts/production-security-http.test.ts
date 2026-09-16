import assert from "node:assert/strict";
import type http from "node:http";
import { after, before, describe, it } from "node:test";
import azFuncPkg from "@azure/functions";
import { createApiServer, isOriginAllowed } from "../../apps/api/src/server.js";

const { app } = azFuncPkg as unknown as {
  app: {
    http?: (name: string, opts: unknown) => void;
  };
};

describe("Production HTTP Server: CORS and Error Sanitization", () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    // Set standard production branding values so health check succeeds
    process.env.APP_NAME = process.env.APP_NAME || "App";
    process.env.APP_SLUG = process.env.APP_SLUG || "app";
    process.env.APP_TAGLINE = process.env.APP_TAGLINE || "Verification Platform";

    // Register a deliberate error-throwing test route to verify internal error sanitization
    if (typeof app?.http === "function") {
      app.http("test-sensitive-error", {
        methods: ["GET"],
        authLevel: "anonymous",
        route: "test-sensitive-error",
        handler: async () => {
          throw new Error(
            "SensitiveDatabaseError: Password=SuperSecret123! at /var/data/internal-db.sqlite",
          );
        },
      });
    }

    server = createApiServer();
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  describe("CORS: Configured and Unknown Origins", () => {
    it("allows configured origin with credentials and Vary: Origin in production mode", async () => {
      const origMode = process.env.APP_MODE;
      const origCors = process.env.CORS_ALLOWED_ORIGINS;
      try {
        process.env.APP_MODE = "production";
        process.env.CORS_ALLOWED_ORIGINS = "https://app.talent.test,https://admin.talent.test";

        assert.equal(isOriginAllowed("https://app.talent.test"), true);
        assert.equal(isOriginAllowed("https://admin.talent.test"), true);
        assert.equal(isOriginAllowed("https://attacker.evil.test"), false);

        // Test GET with configured origin
        const res = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: "https://app.talent.test" },
        });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), "https://app.talent.test");
        assert.equal(res.headers.get("access-control-allow-credentials"), "true");
        assert.equal(res.headers.get("vary"), "Origin");
      } finally {
        process.env.APP_MODE = origMode;
        process.env.CORS_ALLOWED_ORIGINS = origCors;
      }
    });

    it("rejects unknown origin from receiving credentialed CORS headers", async () => {
      const origMode = process.env.APP_MODE;
      const origCors = process.env.CORS_ALLOWED_ORIGINS;
      try {
        process.env.APP_MODE = "production";
        process.env.CORS_ALLOWED_ORIGINS = "https://app.talent.test";

        const res = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: "https://malicious-site.attacker.test" },
        });
        assert.equal(res.status, 200);
        // Sensitive CORS headers MUST NOT be present
        assert.equal(res.headers.get("access-control-allow-origin"), null);
        assert.equal(res.headers.get("access-control-allow-credentials"), null);
        // Vary: Origin must still be emitted for cache correctness
        assert.equal(res.headers.get("vary"), "Origin");
      } finally {
        process.env.APP_MODE = origMode;
        process.env.CORS_ALLOWED_ORIGINS = origCors;
      }
    });

    it("handles preflight OPTIONS correctly for allowed vs unknown origin", async () => {
      const origMode = process.env.APP_MODE;
      const origCors = process.env.CORS_ALLOWED_ORIGINS;
      try {
        process.env.APP_MODE = "production";
        process.env.CORS_ALLOWED_ORIGINS = "https://app.talent.test";

        // Allowed origin preflight
        const allowedPreflight = await fetch(`${baseUrl}/api/health`, {
          method: "OPTIONS",
          headers: {
            Origin: "https://app.talent.test",
            "Access-Control-Request-Method": "GET",
          },
        });
        assert.equal(allowedPreflight.status, 204);
        assert.equal(
          allowedPreflight.headers.get("access-control-allow-origin"),
          "https://app.talent.test",
        );
        assert.equal(allowedPreflight.headers.get("access-control-allow-credentials"), "true");
        assert.ok(allowedPreflight.headers.get("access-control-allow-methods")?.includes("GET"));

        // Unknown origin preflight
        const deniedPreflight = await fetch(`${baseUrl}/api/health`, {
          method: "OPTIONS",
          headers: {
            Origin: "https://unauthorized-domain.test",
            "Access-Control-Request-Method": "GET",
          },
        });
        assert.equal(deniedPreflight.status, 403);
        assert.equal(deniedPreflight.headers.get("access-control-allow-origin"), null);
        assert.equal(deniedPreflight.headers.get("access-control-allow-credentials"), null);
      } finally {
        process.env.APP_MODE = origMode;
        process.env.CORS_ALLOWED_ORIGINS = origCors;
      }
    });

    it("retains practical localhost support in development and test modes", async () => {
      const origMode = process.env.APP_MODE;
      const origCors = process.env.CORS_ALLOWED_ORIGINS;
      try {
        process.env.APP_MODE = "test";
        delete process.env.CORS_ALLOWED_ORIGINS;

        assert.equal(isOriginAllowed("http://localhost:3000"), true);
        assert.equal(isOriginAllowed("http://127.0.0.1:3000"), true);
        assert.equal(isOriginAllowed("https://random-external-site.test"), false);

        const res = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: "http://localhost:3000" },
        });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:3000");
        assert.equal(res.headers.get("access-control-allow-credentials"), "true");
      } finally {
        process.env.APP_MODE = origMode;
        process.env.CORS_ALLOWED_ORIGINS = origCors;
      }
    });
  });

  describe("Error Sanitization: Internal Exceptions", () => {
    it("sanitizes uncaught internal exceptions in production mode without leaking sensitive data", async () => {
      const origMode = process.env.APP_MODE;
      try {
        process.env.APP_MODE = "production";

        const res = await fetch(`${baseUrl}/api/test-sensitive-error`);
        assert.equal(res.status, 500);

        const body = (await res.json()) as { ok: boolean; error: { message: string } };
        assert.equal(body.ok, false);
        assert.equal(body.error.message, "Internal server error");

        const rawText = JSON.stringify(body);
        assert.equal(rawText.includes("SuperSecret123!"), false);
        assert.equal(rawText.includes("/var/data/internal-db.sqlite"), false);
        assert.equal(rawText.includes("SensitiveDatabaseError"), false);
      } finally {
        process.env.APP_MODE = origMode;
      }
    });

    it("returns clean 404 response for unmatched API routes", async () => {
      const res = await fetch(`${baseUrl}/api/nonexistent-route-xyz-12345`);
      assert.equal(res.status, 404);

      const body = (await res.json()) as { ok: boolean; error: { message: string } };
      assert.equal(body.ok, false);
      assert.ok(body.error.message.includes("Route not found"));
    });
  });
});
