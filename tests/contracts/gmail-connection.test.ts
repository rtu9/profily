import "dotenv/config";

process.env.APP_MODE = process.env.APP_MODE || "test";
process.env.APP_NAME = process.env.APP_NAME || "Application";
process.env.APP_TAGLINE = process.env.APP_TAGLINE || "Verified professional profiles";
process.env.APP_SLUG = process.env.APP_SLUG || "app";
process.env.APP_ORIGIN = process.env.APP_ORIGIN || "http://127.0.0.1:3000";
process.env.BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET || "test-secret-at-least-32-characters-long";
process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/app";
process.env.DATA_ENCRYPTION_KEY =
  process.env.DATA_ENCRYPTION_KEY ||
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || "test-google-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET =
  process.env.GOOGLE_CLIENT_SECRET || "test-google-client-secret-12345";

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { getDatabase, IdentityRepository } from "@app/db";
import { decryptSecret, GMAIL_SEND_SCOPE } from "@app/integrations";
import { cookieName, getEnv } from "@app/shared";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import {
  gmailCallbackHandler,
  gmailConnectHandler,
  gmailDisconnectHandler,
  gmailStatusHandler,
  gmailRedirectUri,
  gmailPkceVerifier,
  signOAuthState,
  verifyOAuthState,
} from "../../apps/api/src/functions/gmail.js";
import { createTestSessionCookie } from "../support/auth-fixture.js";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

interface TestResponse {
  status?: number;
  jsonBody?: {
    ok?: boolean;
    data?: Record<string, unknown> | Array<Record<string, unknown>> | boolean;
    error?: { code?: string; message?: string };
  };
}

function makeRequest(options: {
  method: string;
  url: string;
  sessionToken?: string;
  body?: unknown;
}): AzHttpRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (options.sessionToken) {
    headers.cookie = `${cookieName("session")}=${options.sessionToken}`;
  }
  return new HttpRequest({
    method: options.method,
    url: options.url,
    headers,
    body: options.body !== undefined ? { string: JSON.stringify(options.body) } : undefined,
  });
}

describe("Gmail OAuth connection and tenant isolation contracts (#15)", () => {
  it("rejects unauthenticated requests to all Gmail endpoints with 401", async () => {
    const unauthReq = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/gmail",
    });

    const statusRes = (await gmailStatusHandler(unauthReq)) as TestResponse;
    assert.equal(statusRes.status, 401);
    assert.equal(statusRes.jsonBody?.error?.code, "unauthorized");

    const connectRes = (await gmailConnectHandler(unauthReq)) as TestResponse;
    assert.equal(connectRes.status, 401);
    assert.equal(connectRes.jsonBody?.error?.code, "unauthorized");

    const callbackReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/auth/gmail/callback",
      body: { code: "abc", state: "xyz" },
    });
    const callbackRes = (await gmailCallbackHandler(callbackReq)) as TestResponse;
    assert.equal(callbackRes.status, 401);

    const disconnectReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/auth/gmail/disconnect",
    });
    const disconnectRes = (await gmailDisconnectHandler(disconnectReq)) as TestResponse;
    assert.equal(disconnectRes.status, 401);
  });

  it("returns disconnected status when user has not connected Gmail", async () => {
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);
    const identity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-user-${uid}`,
      email: `user-${uid}@test.local`,
      displayName: `User ${uid}`,
    });
    const sessionToken = await createTestSessionCookie({ identityId: identity.id });

    const req = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/gmail",
      sessionToken,
    });
    const res = (await gmailStatusHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.ok, true);
    const data = res.jsonBody?.data as Record<string, unknown>;
    assert.equal(data.connected, false);
    assert.equal(data.status, "disconnected");
  });

  it("generates signed authorization URL with strict gmail.send scope", async () => {
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);
    const identity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-user-${uid}`,
      email: `user-${uid}@test.local`,
      displayName: `User ${uid}`,
    });
    const sessionToken = await createTestSessionCookie({ identityId: identity.id });

    const req = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/auth/gmail/connect",
      sessionToken,
    });
    const res = (await gmailConnectHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    const data = res.jsonBody?.data as { authorizationUrl: string };
    assert.ok(data.authorizationUrl, "Must return authorizationUrl");

    const parsed = new URL(data.authorizationUrl);
    assert.equal(parsed.hostname, "accounts.google.com");
    assert.equal(parsed.searchParams.get("access_type"), "offline");
    assert.equal(parsed.searchParams.get("prompt"), "consent");
    assert.equal(
      parsed.searchParams.get("redirect_uri"),
      new URL("/onboarding", process.env.APP_ORIGIN).toString(),
      "Google must return to the static onboarding page for authenticated callback exchange",
    );

    const scopes = parsed.searchParams.get("scope")?.split(" ") ?? [];
    assert.ok(scopes.includes(GMAIL_SEND_SCOPE), "Scope must include gmail.send");
    assert.ok(
      !scopes.includes("https://www.googleapis.com/auth/gmail.readonly"),
      "Must not include gmail.readonly",
    );
    assert.ok(!scopes.includes("https://mail.google.com/"), "Must not include mail.google.com");

    const state = parsed.searchParams.get("state")!;
    assert.ok(state, "Must include state parameter");
    const verified = verifyOAuthState(state);
    assert.equal(verified.identityId, identity.id);
    const verifier = gmailPkceVerifier(state);
    assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
    assert.equal(
      parsed.searchParams.get("code_challenge"),
      createHash("sha256").update(verifier).digest("base64url"),
    );
  });

  it("validates OAuth state tamper resistance and expiration", () => {
    const identityId = randomUUID();
    const validState = signOAuthState(identityId);

    // 1. Valid state succeeds
    const verified = verifyOAuthState(validState);
    assert.equal(verified.identityId, identityId);

    // 2. Tampered signature fails
    const [payload, signature] = validState.split(".");
    assert.throws(
      () => verifyOAuthState(`${payload}.invalid-sig`),
      (err: Error) => err.message === "invalid_oauth_state",
    );

    // 3. Tampered payload fails
    const tamperedPayload = Buffer.from(
      JSON.stringify({ identityId: randomUUID(), nonce: "fake", timestamp: Date.now() }),
    ).toString("base64url");
    assert.throws(
      () => verifyOAuthState(`${tamperedPayload}.${signature}`),
      (err: Error) => err.message === "invalid_oauth_state",
    );

    // 4. Expired state fails
    assert.throws(
      () => verifyOAuthState(validState, -1000), // Max age in the past
      (err: Error) => err.message === "oauth_state_expired",
    );
    // 5. Random signature tampering never grants a future-dated session.
    assert.throws(
      () => verifyOAuthState(validState.split(".")[0] + ".bad_signature"),
      /invalid_oauth_state/,
    );

  });

  it("connects Gmail, stores tenant-bound encrypted tokens, prevents disclosure, and disconnects", async () => {
    const identityRepo = new IdentityRepository();
    const uidA = randomUUID().slice(0, 8);
    const identityA = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-user-${uidA}`,
      email: `user-${uidA}@test.local`,
      displayName: `User ${uidA}`,
    });
    const sessionTokenA = await createTestSessionCookie({ identityId: identityA.id });

    const uidB = randomUUID().slice(0, 8);
    const identityB = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-user-${uidB}`,
      email: `user-${uidB}@test.local`,
      displayName: `User ${uidB}`,
    });

    const stateA = signOAuthState(identityA.id);
    const testRefreshToken = "1//mock-google-refresh-token-secret-xyz";

    // Intercept Google OAuth fetch during callback
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({
            access_token: "mock-access-token",
            refresh_token: testRefreshToken,
            scope: `${GMAIL_SEND_SCOPE} openid email profile`,
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("googleapis.com/oauth2/v3/userinfo")) {
        return new Response(
          JSON.stringify({
            sub: `google-sub-${uidA}`,
            email: `operator-${uidA}@gmail.com`,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("oauth2.googleapis.com/revoke")) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    };

    try {
      // 1. Cross-identity state mismatch is rejected
      const stateB = signOAuthState(identityB.id);
      const mismatchReq = makeRequest({
        method: "POST",
        url: "http://127.0.0.1:3000/api/auth/gmail/callback",
        sessionToken: sessionTokenA,
        body: { code: "mock-code", state: stateB },
      });
      const mismatchRes = (await gmailCallbackHandler(mismatchReq)) as TestResponse;
      assert.equal(mismatchRes.status, 400);
      assert.equal(mismatchRes.jsonBody?.error?.code, "oauth_state_identity_mismatch");

      // 2. Successful callback saves connection
      const callbackReq = makeRequest({
        method: "POST",
        url: "http://127.0.0.1:3000/api/auth/gmail/callback",
        sessionToken: sessionTokenA,
        body: { code: "mock-code", state: stateA },
      });
      const callbackRes = (await gmailCallbackHandler(callbackReq)) as TestResponse;
      assert.equal(callbackRes.status, 200);
      assert.equal(callbackRes.jsonBody?.ok, true);

      // Verify response does NOT expose refresh token
      const callbackBodyStr = JSON.stringify(callbackRes.jsonBody);
      assert.ok(
        !callbackBodyStr.includes(testRefreshToken),
        "Must not leak refresh token in response",
      );

      // 3. Verify database record is encrypted with tenant-bound AAD
      const db = getDatabase();
      const savedConnection = await db.gmailConnection.findFirst({
        where: { identityId: identityA.id },
      });
      assert.ok(savedConnection, "Connection record must exist in DB");
      assert.equal(savedConnection.status, "connected");
      assert.equal(savedConnection.email, `operator-${uidA}@gmail.com`);
      assert.ok(savedConnection.encryptedRefreshToken, "Token must be saved");
      assert.notEqual(
        savedConnection.encryptedRefreshToken,
        testRefreshToken,
        "Stored token must be encrypted, not plaintext",
      );

      // 4. Verify tenant isolation: Decrypting with identityA succeeds, but identityB fails closed
      const encKey = getEnv("DATA_ENCRYPTION_KEY");
      const decryptedA = decryptSecret(savedConnection.encryptedRefreshToken, encKey, identityA.id);
      assert.equal(
        decryptedA,
        testRefreshToken,
        "Owner must be able to decrypt token with their identityId",
      );

      assert.throws(
        () => decryptSecret(savedConnection.encryptedRefreshToken, encKey, identityB.id),
        (err: Error) => err.message === "invalid_encrypted_secret",
        "Cross-tenant decryption must fail closed via AAD authentication tag check",
      );

      // 5. GET /api/me/gmail returns connected status and NEVER leaks token
      const statusReq = makeRequest({
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/gmail",
        sessionToken: sessionTokenA,
      });
      const statusRes = (await gmailStatusHandler(statusReq)) as TestResponse;
      assert.equal(statusRes.status, 200);
      const statusData = statusRes.jsonBody?.data as Record<string, unknown>;
      assert.equal(statusData.connected, true);
      assert.equal(statusData.email, `operator-${uidA}@gmail.com`);
      assert.equal(statusData.status, "connected");
      assert.ok(!("encryptedRefreshToken" in statusData), "Must not return encryptedRefreshToken");
      assert.ok(!("refreshToken" in statusData), "Must not return refreshToken");
      assert.ok(!("accessToken" in statusData), "Must not return accessToken");

      // 6. POST /api/auth/gmail/disconnect disconnects and clears token
      const disconnectReq = makeRequest({
        method: "POST",
        url: "http://127.0.0.1:3000/api/auth/gmail/disconnect",
        sessionToken: sessionTokenA,
      });
      const disconnectRes = (await gmailDisconnectHandler(disconnectReq)) as TestResponse;
      assert.equal(disconnectRes.status, 200);

      const updatedConn = await db.gmailConnection.findFirst({
        where: { identityId: identityA.id },
      });
      assert.equal(updatedConn?.status, "disconnected");
      assert.equal(updatedConn?.encryptedRefreshToken, "");

      // 7. GET /api/me/gmail now reports disconnected
      const finalStatusRes = (await gmailStatusHandler(statusReq)) as TestResponse;
      assert.equal(finalStatusRes.status, 200);
      const finalData = finalStatusRes.jsonBody?.data as Record<string, unknown>;
      assert.equal(finalData.connected, false);
      assert.equal(finalData.status, "disconnected");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  it("rejects cross-origin or server-POST OAuth redirect configuration", () => {
    const origin = "https://profily.example";
    assert.equal(gmailRedirectUri(origin), "https://profily.example/onboarding");
    assert.throws(
      () => gmailRedirectUri(origin, "https://evil.example/onboarding"),
      /invalid_gmail_redirect_uri/,
    );
    assert.throws(
      () => gmailRedirectUri(origin, "https://profily.example/api/auth/gmail/callback"),
      /invalid_gmail_redirect_uri/,
    );
    assert.throws(
      () => gmailRedirectUri("http://profily.example"),
      /invalid_gmail_redirect_uri/,
    );
  });

});
