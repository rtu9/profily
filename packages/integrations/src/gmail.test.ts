import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  buildGmailAuthorizeUrl,
  exchangeGmailCode,
  formatRfc2822Message,
  GMAIL_SEND_SCOPE,
  refreshGmailAccessToken,
  validateGmailScopes,
} from "./gmail.js";

describe("Gmail OAuth authorization and send integration contracts", () => {
  const dummyClientId = "test-client-id.apps.googleusercontent.com";
  const dummySecret = "test-client-secret-123";
  const dummyRedirectUri = "http://localhost:3000/api/auth/gmail/callback";
  const dummyState = "test-signed-oauth-state-token";

  it("builds least-privilege Gmail authorization URL with gmail.send only", () => {
    const urlString = buildGmailAuthorizeUrl({
      clientId: dummyClientId,
      redirectUri: dummyRedirectUri,
      state: dummyState,
    });

    const parsed = new URL(urlString);
    assert.equal(parsed.hostname, "accounts.google.com");
    assert.equal(parsed.pathname, "/o/oauth2/v2/auth");
    assert.equal(parsed.searchParams.get("client_id"), dummyClientId);
    assert.equal(parsed.searchParams.get("redirect_uri"), dummyRedirectUri);
    assert.equal(parsed.searchParams.get("access_type"), "offline");
    assert.equal(parsed.searchParams.get("prompt"), "consent");
    assert.equal(parsed.searchParams.get("state"), dummyState);

    const scopes = parsed.searchParams.get("scope")?.split(" ") ?? [];
    assert.ok(scopes.includes(GMAIL_SEND_SCOPE), "Must contain gmail.send scope");
    assert.ok(
      !scopes.includes("https://www.googleapis.com/auth/gmail.readonly"),
      "Must not request readonly",
    );
    assert.ok(!scopes.includes("https://mail.google.com/"), "Must not request mail.google.com");
  });

  it("adds an S256 PKCE challenge but never exposes the server verifier", () => {
    const verifier = "test-stable-verifier-string-sufficiently-long-000000";
    const codeChallenge = createHash("sha256").update(verifier).digest("base64url");
    const url = new URL(buildGmailAuthorizeUrl({
      clientId: dummyClientId, redirectUri: dummyRedirectUri,
      state: dummyState, codeChallenge,
    }));
    assert.equal(url.searchParams.get("code_challenge"), codeChallenge);
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.toString().includes(verifier), false);
    assert.throws(
      () => buildGmailAuthorizeUrl({
        clientId: dummyClientId, redirectUri: dummyRedirectUri,
        state: dummyState, codeChallenge: "short",
      }),
      /invalid_gmail_pkce_challenge/,
    );
  });

  it("sends the server-only PKCE verifier to Google token exchange", async () => {
    const verifier = "valid-pkce-verifier-000000000000000000000000000";
    let exchangedWithVerifier = false;
    const fetchImpl: typeof fetch = async (input, init) => {
      const uri = String(input);
      if (uri.includes("/token")) {
        const params = new URLSearchParams(String(init?.body));
        assert.equal(params.get("code_verifier"), verifier);
        exchangedWithVerifier = true;
        return new Response(JSON.stringify({
          access_token: "oauth-access-test",
          refresh_token: "oauth-refresh-test",
          scope: GMAIL_SEND_SCOPE,
        }), { status: 200 });
      }
      if (uri.includes("/userinfo")) {
        return new Response(JSON.stringify({
          sub: "stable-subject", email: "verified@example.test",
        }), { status: 200 });
      }
      throw new Error("unexpected provider endpoint");
    };
    const result = await exchangeGmailCode({
      code: "mock-code", clientId: dummyClientId,
      clientSecret: dummySecret, redirectUri: dummyRedirectUri,
      codeVerifier: verifier, fetchImpl,
    });
    assert.equal(exchangedWithVerifier, true);
    assert.equal(result.googleSubject, "stable-subject");
  });

  it("rejects decoded but unverified ID token when userinfo is unavailable", async () => {
    const forgedClaims = Buffer.from(JSON.stringify({
      sub: "spoofed-subject", email: "spoofed@example.test",
    })).toString("base64url");
    const fetchImpl: typeof fetch = async input => {
      if (String(input).includes("/token")) {
        return new Response(JSON.stringify({
          access_token: "mock-access",
          refresh_token: "mock-refresh",
          scope: GMAIL_SEND_SCOPE,
          id_token: "fake." + forgedClaims + ".fake",
        }), { status: 200 });
      }
      return new Response("not authorized", { status: 401 });
    };
    await assert.rejects(
      exchangeGmailCode({
        code: "code", clientId: dummyClientId, clientSecret: dummySecret,
        redirectUri: dummyRedirectUri, fetchImpl,
      }),
      /google_provider_subject_missing/,
    );
  });

  it("validates granted scopes and strictly rejects forbidden mailbox reading scopes", () => {
    const valid = `${GMAIL_SEND_SCOPE} openid email profile`;
    const scopes = validateGmailScopes(valid);
    assert.ok(scopes.includes(GMAIL_SEND_SCOPE));

    // Reject gmail.readonly
    assert.throws(
      () =>
        validateGmailScopes(`${GMAIL_SEND_SCOPE} https://www.googleapis.com/auth/gmail.readonly`),
      (err: Error) => err.message.includes("forbidden_mailbox_scope_rejected"),
    );

    // Reject mail.google.com
    assert.throws(
      () => validateGmailScopes(`${GMAIL_SEND_SCOPE} https://mail.google.com/`),
      (err: Error) => err.message.includes("forbidden_mailbox_scope_rejected"),
    );

    // Reject missing gmail.send
    assert.throws(
      () => validateGmailScopes("openid email profile"),
      (err: Error) => err.message.includes("missing_required_gmail_send_scope"),
    );
  });

  it("exchanges code, retrieves stable googleSubject, and validates response", async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({
            access_token: "mock-access-token",
            refresh_token: "mock-refresh-token-xyz",
            scope: `${GMAIL_SEND_SCOPE} openid email profile`,
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("googleapis.com/oauth2/v3/userinfo")) {
        return new Response(
          JSON.stringify({
            sub: "google-stable-subject-12345",
            email: "operator@example.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    };

    const result = await exchangeGmailCode({
      code: "valid-auth-code",
      clientId: dummyClientId,
      clientSecret: dummySecret,
      redirectUri: dummyRedirectUri,
      fetchImpl: mockFetch,
    });

    assert.equal(result.refreshToken, "mock-refresh-token-xyz");
    assert.equal(result.googleSubject, "google-stable-subject-12345");
    assert.equal(result.email, "operator@example.com");
    assert.ok(result.scopes.includes(GMAIL_SEND_SCOPE));
  });


  it("never includes upstream response bodies or provider tokens in errors", async () => {
    const fakeSecret = "sensitive-refresh-token-must-not-escape";
    const responder: typeof fetch = async () =>
      new Response(JSON.stringify({ error: fakeSecret }), { status: 401 });
    await assert.rejects(
      exchangeGmailCode({
        code: "bad", clientId: dummyClientId,
        clientSecret: dummySecret, redirectUri: dummyRedirectUri,
        fetchImpl: responder,
      }),
      (error: unknown) => error instanceof Error &&
        /google_oauth_token_exchange_failed: HTTP 401/.test(error.message) &&
        !error.message.includes(fakeSecret),
    );
    await assert.rejects(
      refreshGmailAccessToken({
        clientId: dummyClientId, clientSecret: dummySecret,
        refreshToken: fakeSecret, fetchImpl: responder,
      }),
      (error: unknown) => error instanceof Error &&
        /gmail_token_refresh_failed: HTTP 401/.test(error.message) &&
        !error.message.includes(fakeSecret),
    );
  });

  it("refreshes access token with Google OAuth endpoint", async () => {
    const mockFetch: typeof fetch = async () => {
      return new Response(
        JSON.stringify({
          access_token: "refreshed-access-token-abc",
          expires_in: 3600,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const result = await refreshGmailAccessToken({
      clientId: dummyClientId,
      clientSecret: dummySecret,
      refreshToken: "mock-refresh-token",
      fetchImpl: mockFetch,
    });

    assert.equal(result.accessToken, "refreshed-access-token-abc");
    assert.equal(result.expiresIn, 3600);
  });

  it("formats standard RFC 2822 plain text email message", () => {
    const rfcMessage = formatRfc2822Message({
      from: "alice@example.com",
      to: "bob@target.com",
      subject: "Quick question on partnership",
      textBody: "Hi Bob,\n\nI saw your recent work and wanted to connect.\n\nBest,\nAlice",
    });

    assert.ok(rfcMessage.includes("From: alice@example.com"));
    assert.ok(rfcMessage.includes("To: bob@target.com"));
    assert.ok(rfcMessage.includes("Subject: Quick question on partnership"));
    assert.ok(rfcMessage.includes('Content-Type: text/plain; charset="UTF-8"'));
    assert.ok(rfcMessage.includes("Hi Bob,"));
  });

  it("rejects line breaks and control characters in mail headers", () => {
    const base = { to: "bob@example.test", subject: "Hello", textBody: "Test message" };
    for (const override of [
      { subject: "Hello\r\nBcc: hidden@example.test" },
      { to: "bob@example.test\nCc: hidden@example.test" },
      { from: "alice@example.test\rX-Test: injected" },
      { references: "<valid>\nBcc: hidden@example.test" },
    ]) {
      assert.throws(() => formatRfc2822Message({ ...base, ...override }), /invalid_mail_header/);
    }
  });

  it("exercises DeterministicFakeGmailAdapter outcomes", async () => {
    const { DeterministicFakeGmailAdapter } = await import("./gmail.js");
    const adapter = new DeterministicFakeGmailAdapter({ type: "success", messageId: "msg_123" });
    const res = await adapter.send({ accessToken: "tok", rawMessage: "raw" });
    assert.equal(res.messageId, "msg_123");

    adapter.setOutcome({ type: "reject", error: "Recipient mailbox full" });
    await assert.rejects(
      async () => adapter.send({ accessToken: "tok", rawMessage: "raw" }),
      /Recipient mailbox full/,
    );

    adapter.setOutcome({ type: "timeout_uncertain" });
    await assert.rejects(
      async () => adapter.send({ accessToken: "tok", rawMessage: "raw" }),
      (err: any) => err.isTimeout === true && err.message.includes("Gateway Timeout"),
    );
  });
});
