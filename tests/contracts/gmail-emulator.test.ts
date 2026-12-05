import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabase, IdentityRepository, OutreachRepository } from "@app/db";
import { GMAIL_SEND_SCOPE } from "@app/integrations";
import { cookieName, getEnv } from "@app/shared";
import { createServer } from "@emulators/core";
import { getGoogleStore, googlePlugin, seedFromConfig } from "@emulators/google";
import { requireLocalPostgresConnection } from "../../scripts/deployment-validation.js";
import { createTestSessionCookie } from "../support/auth-fixture.js";

test("Profily exchanges a Gmail grant and sends the reviewed profile-based draft to a synthetic inbox", async (t) => {
  assert.equal(process.env.APP_MODE, "test");
  requireLocalPostgresConnection(getEnv("DATABASE_URL"));
  const handler = (await import("../../apps/api/src/floci-handler.js")).handler;
  const id = randomUUID();
  const sender = "sender-" + id + "@example.test";
  const recipient = "recipient-" + id + "@example.test";
  const appOrigin = getEnv("APP_ORIGIN");
  const redirect = new URL("/onboarding", appOrigin).href;
  const clientId = getEnv("GOOGLE_CLIENT_ID");
  const clientSecret = getEnv("GOOGLE_CLIENT_SECRET");
  const emulator = createServer(googlePlugin, { baseUrl: "http://127.0.0.1" });
  seedFromConfig(emulator.store, emulator.baseUrl, {
    strict_scopes: true,
    users: [{ email: sender }, { email: recipient }],
    oauth_clients: [{ client_id: clientId, client_secret: clientSecret, redirect_uris: [redirect] }],
  });
  const google = getGoogleStore(emulator.store);
  const profile = await new IdentityRepository().upsertGoogleIdentity({
    googleSubject: google.users.findOneBy("email", sender)!.uid,
    email: sender,
    displayName: "Synthetic Research Engineer",
  });
  const token = await createTestSessionCookie({ identityId: profile.id });
  async function call(path: string, method = "GET", body?: unknown) {
    const response = await handler({}, {
      method, url: appOrigin + "/api/" + path, params: { route: path },
      headers: { cookie: `${cookieName("session")}=${token}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { rawBody: JSON.stringify(body) }),
    });
    return { status: response.status, payload: JSON.parse(String(response.body)) };
  }
  const providerRoutes = new Map([
    ["https://oauth2.googleapis.com/token", "/oauth2/token"],
    ["https://www.googleapis.com/oauth2/v3/userinfo", "/oauth2/v2/userinfo"],
    ["https://gmail.googleapis.com/gmail/v1/users/me/messages/send", "/gmail/v1/users/me/messages/send"],
  ]);
  const originalFetch = globalThis.fetch;
  let senderAuthorization: string | null = null;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const route = providerRoutes.get(request.url);
    assert.ok(route, "Unexpected outbound request in Gmail emulator test");
    if (route.endsWith("/messages/send")) senderAuthorization = request.headers.get("authorization");
    return emulator.app.fetch(new Request(emulator.baseUrl + route, {
      method: request.method,
      headers: request.headers,
      ...(request.body ? { body: await request.arrayBuffer() } : {}),
    }));
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  async function consent(email: string, query: URLSearchParams) {
    const selection = new URLSearchParams(query);
    selection.set("email", email);
    const auth = await emulator.app.request("/o/oauth2/v2/auth?" + query.toString());
    assert.equal(auth.status, 200);
    const callback = await emulator.app.request("/o/oauth2/v2/auth/callback", {
      method: "POST", body: selection,
    });
    assert.equal(callback.status, 302);
    return new URL(callback.headers.get("location")!);
  }
  const connect = await call("auth/gmail/connect");
  assert.equal(connect.status, 200);
  const grant = new URL(connect.payload.data.authorizationUrl);
  assert.equal(grant.hostname, "accounts.google.com");
  assert.deepEqual(grant.searchParams.get("scope")?.split(" ").sort(), [GMAIL_SEND_SCOPE, "email", "openid"].sort());
  assert.equal(grant.searchParams.get("code_challenge_method"), "S256");
  const callback = await consent(sender, grant.searchParams);
  const connected = await call("auth/gmail/callback", "POST", {
    code: callback.searchParams.get("code"),
    state: callback.searchParams.get("state"),
  });
  assert.equal(connected.status, 200, connected.payload.error?.code);
  const account = await call("me/gmail");
  assert.equal(account.payload.data.email, sender);
  assert.equal(account.payload.data.connected, true);
  assert.equal("encryptedRefreshToken" in account.payload.data, false);

  const instructions = "Find collaborators interested in accessible distributed systems.";
  const context = "I build accessible distributed systems for public-interest teams.";
  const saved = await call("me/prompt-context", "PUT", {
    instructionsMarkdown: instructions, contextText: context, timezone: "UTC",
  });
  assert.equal(saved.status, 200);
  const settings = await getDatabase().userPromptContext.findUniqueOrThrow({ where: { identityId: profile.id } });
  assert.equal(settings.contextText, context);
  const subject = "Research collaboration on accessible systems";
  const body = "Hello,\n\n" + settings.contextText + " I would like to compare research notes.";
  const evidence = "Research coordinator " + recipient + " welcomes collaboration.";
  const fixture = globalThis as typeof globalThis & {
    __TEST_SEARCH_PORT__?: unknown;
    __TEST_AI_PORT__?: unknown;
  };
  fixture.__TEST_SEARCH_PORT__ = { search: async () => [{
    id: "R001", url: "https://example.test/team",
    title: "Example Research Group", content: evidence,
  }] };
  fixture.__TEST_AI_PORT__ = { complete: async ({ user }: { user: string }) => {
    assert.ok(user.includes(context));
    return { finishReason: "stop", content: JSON.stringify({ emails: [{
      company: "Example Research Group",
      recipient_name: "Synthetic Recipient",
      recipient_email: recipient,
      role_or_signal: "Research coordinator",
      fit_reason: "Related research",
      role_source_id: "R001",
      contact_source_id: "R001",
      subject,
      body_text: body,
      verbatim_evidence_excerpt: evidence,
    }] }) };
  } };
  t.after(() => {
    delete fixture.__TEST_SEARCH_PORT__;
    delete fixture.__TEST_AI_PORT__;
  });
  const research = await call("me/outreach/runs", "POST");
  assert.equal(research.status, 200, research.payload.error?.code);
  assert.equal(research.payload.data.status, "completed");
  assert.equal(research.payload.data.acceptedCount, 1);
  const outreach = new OutreachRepository();
  const [draft] = await outreach.listDrafts(profile.id);
  assert.ok(draft);
  const path = `me/outreach/drafts/${draft.id}/send`;
  const sent = await call(path, "POST");
  assert.equal(sent.status, 200, sent.payload.error?.code);
  assert.notEqual((await call(path, "POST")).status, 200);
  const [message] = google.messages.all();
  assert.equal(google.messages.all().length, 1);
  assert.ok(message);
  assert.ok(message.label_ids.includes("SENT"));
  assert.equal(message.to, recipient);
  assert.equal(message.subject, subject);
  assert.equal(message.body_text?.replaceAll("\r\n", "\n").trim(), body);
  const ledger = await call("me/outreach/ledger");
  assert.equal(ledger.payload.data.ledger[0].status, "accepted_by_gmail");
  assert.equal(ledger.payload.data.ledger[0].gmailMessageId, message.gmail_id);
  const readWithSendGrant = await emulator.app.request("/gmail/v1/users/me/messages", {
    headers: { authorization: senderAuthorization ?? "" },
  });
  assert.equal(readWithSendGrant.status, 403);

  // The emulator stores sends in Sent. Model inbox delivery separately using
  // the synthetic recipient's own grant, which Profily never sees.
  const recipientCallback = await consent(recipient, new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, scope: "https://www.googleapis.com/auth/gmail.modify",
  }));
  const recipientGrant = await emulator.app.request("/oauth2/token", {
    method: "POST", body: new URLSearchParams({
      grant_type: "authorization_code", code: recipientCallback.searchParams.get("code")!,
      client_id: clientId, client_secret: clientSecret, redirect_uri: redirect,
    }),
  });
  assert.equal(recipientGrant.status, 200);
  const recipientAccess = (await recipientGrant.json()).access_token;
  assert.ok(message.raw);
  const imported = await emulator.app.request("/gmail/v1/users/me/messages/import", {
    method: "POST",
    headers: { authorization: "Bearer " + recipientAccess, "content-type": "application/json" },
    body: JSON.stringify({ raw: message.raw }),
  });
  assert.equal(imported.status, 200);
  const delivered = google.messages.all().find((item) => item.user_email === recipient);
  assert.ok(delivered?.label_ids.includes("INBOX"));
  assert.equal(delivered.subject, subject);
});
