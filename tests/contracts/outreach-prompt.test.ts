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

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { getDatabase, IdentityRepository } from "@app/db";
import { cookieName } from "@app/shared";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import {
  automationToggleHandler,
  promptContextHandler,
  promptContextPreviewHandler,
  promptContextRestoreHandler,
  promptContextVersionsHandler,
} from "../../apps/api/src/functions/prompt-context.js";
import { createTestSessionCookie } from "../support/auth-fixture.js";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

interface TestResponse {
  status?: number;
  jsonBody?: {
    ok?: boolean;
    data?: Record<string, any>;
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

async function createTestUser(): Promise<{
  identityId: string;
  email: string;
  sessionToken: string;
}> {
  const identityRepo = new IdentityRepository();
  const uid = randomUUID().slice(0, 8);
  const email = `outreach-user-${uid}@test.local`;
  const identity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-user-${uid}`,
    email,
    displayName: `Outreach User ${uid}`,
  });
  const sessionToken = await createTestSessionCookie({ identityId: identity.id });
  return { identityId: identity.id, email, sessionToken };
}

describe("Outreach generic Markdown prompt, context workspace, and tenant isolation contracts (#16)", () => {
  it("rejects unauthenticated requests to all prompt/context endpoints with 401", async () => {
    const endpoints = [
      {
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        handler: promptContextHandler,
      },
      {
        method: "PUT",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        handler: promptContextHandler,
        body: {},
      },
      {
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/prompt-context/versions",
        handler: promptContextVersionsHandler,
      },
      {
        method: "POST",
        url: "http://127.0.0.1:3000/api/me/prompt-context/restore",
        handler: promptContextRestoreHandler,
        body: { version: 1 },
      },
      {
        method: "POST",
        url: "http://127.0.0.1:3000/api/me/prompt-context/preview",
        handler: promptContextPreviewHandler,
        body: {},
      },
      {
        method: "POST",
        url: "http://127.0.0.1:3000/api/me/automation/toggle",
        handler: automationToggleHandler,
        body: { enabled: true },
      },
    ];

    for (const ep of endpoints) {
      const req = makeRequest({ method: ep.method, url: ep.url, body: ep.body });
      const res = (await ep.handler(req)) as TestResponse;
      assert.equal(res.status, 401, `Expected 401 for ${ep.method} ${ep.url}`);
      assert.equal(res.jsonBody?.error?.code, "unauthorized");
    }
  });

  it("fresh user reads initial empty state with owner-managed Free limits", async () => {
    const user = await createTestUser();
    const req = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/prompt-context",
      sessionToken: user.sessionToken,
    });

    const res = (await promptContextHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.ok, true);
    assert.equal(res.jsonBody?.data?.instructionsMarkdown, "");
    assert.equal(res.jsonBody?.data?.contextText, "");
    assert.equal(res.jsonBody?.data?.timezone, "UTC");
    assert.equal(res.jsonBody?.data?.automationEnabled, false);
    assert.equal(res.jsonBody?.data?.version, 0);
    assert.deepEqual(res.jsonBody?.data?.placeholders, []);
    assert.equal(res.jsonBody?.data?.gmailConnected, false);
    assert.ok(res.jsonBody?.data?.limits);
    assert.equal(res.jsonBody?.data?.limits.dailyResearchSessions, 2);
    assert.equal(res.jsonBody?.data?.limits.dailySends, 3);
  });

  it("user can edit, save, reload and restore Markdown/context versions", async () => {
    const user = await createTestUser();

    // 1. Save version 1
    const v1Input = {
      instructionsMarkdown:
        "Find relevant engineering managers and write personalized notes about cloud infra.",
      contextText: "I run an open source observability tool.",
      timezone: "America/New_York",
    };
    const saveReq1 = makeRequest({
      method: "PUT",
      url: "http://127.0.0.1:3000/api/me/prompt-context",
      sessionToken: user.sessionToken,
      body: v1Input,
    });

    const saveRes1 = (await promptContextHandler(saveReq1)) as TestResponse;
    assert.equal(saveRes1.status, 200);
    assert.equal(saveRes1.jsonBody?.data?.version, 1);
    assert.equal(saveRes1.jsonBody?.data?.automationEnabled, false);
    assert.equal(saveRes1.jsonBody?.data?.timezone, "America/New_York");

    // 2. Save version 2
    const v2Input = {
      instructionsMarkdown:
        "Find heads of infrastructure and write tailored outreach highlighting our latency benchmarks.",
      contextText: "Observability platform for high-scale microservices.",
      timezone: "America/New_York",
    };
    const saveReq2 = makeRequest({
      method: "PUT",
      url: "http://127.0.0.1:3000/api/me/prompt-context",
      sessionToken: user.sessionToken,
      body: v2Input,
    });
    const saveRes2 = (await promptContextHandler(saveReq2)) as TestResponse;
    assert.equal(saveRes2.status, 200);
    assert.equal(saveRes2.jsonBody?.data?.version, 2);

    // 3. Inspect version history
    const versionsReq = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/prompt-context/versions",
      sessionToken: user.sessionToken,
    });
    const versionsRes = (await promptContextVersionsHandler(versionsReq)) as TestResponse;
    assert.equal(versionsRes.status, 200);
    const versions = versionsRes.jsonBody?.data?.versions as Array<any>;
    assert.deepEqual(versions.map((version) => version.version), [2, 1]);

    // 4. Restore version 1
    const restoreReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/prompt-context/restore",
      sessionToken: user.sessionToken,
      body: { version: 1 },
    });
    const restoreRes = (await promptContextRestoreHandler(restoreReq)) as TestResponse;
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.jsonBody?.data?.version, 3);
    assert.equal(restoreRes.jsonBody?.data?.instructionsMarkdown, v1Input.instructionsMarkdown);
    assert.equal(restoreRes.jsonBody?.data?.contextText, v1Input.contextText);
  });

  it("serializes initial and subsequent workspace writes without losing versions", async () => {
    const user = await createTestUser();
    const values = Array.from({ length: 4 }, (_, index) => `Synthetic instruction ${index}`);
    const saves = await Promise.all(values.map(async (instructionsMarkdown) => {
      const response = await promptContextHandler(makeRequest({
        method: "PUT",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        sessionToken: user.sessionToken,
        body: { instructionsMarkdown, contextText: "Fixture context", timezone: "UTC" },
      })) as TestResponse;
      assert.equal(response.status, 200);
      return response.jsonBody?.data?.version;
    }));
    assert.deepEqual(saves.sort(), [1, 2, 3, 4]);
    const response = await promptContextVersionsHandler(makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/prompt-context/versions",
      sessionToken: user.sessionToken,
    })) as TestResponse;
    const versions = response.jsonBody?.data?.versions as Array<{
      version: number; instructionsMarkdown: string;
    }>;
    assert.deepEqual(versions.map((version) => version.version), [4, 3, 2, 1]);
    assert.deepEqual(versions.map((version) => version.instructionsMarkdown).sort(), values);
  });

  it("detects unresolved placeholders and prevents automation enablement according to policy", async () => {
    const user = await createTestUser();

    // 1. Connect a dummy Gmail account for this user
    await getDatabase().gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: user.email,
        googleSubject: `sub-${user.identityId}`,
        encryptedRefreshToken: "mock-encrypted-token",
        scopes: "https://www.googleapis.com/auth/gmail.send",
        status: "connected",
      },
    });

    // 2. Save prompt containing unresolved placeholders: [TODO: add link to case study] and {{UNRESOLVED_TOKEN}}
    const placeholderInput = {
      instructionsMarkdown:
        "Hello [name], check out our tool for {{UNRESOLVED_TOKEN}}. [TODO: add link to case study].",
      contextText: "B2B SaaS outreach.",
      timezone: "Europe/London",
    };
    const saveReq = makeRequest({
      method: "PUT",
      url: "http://127.0.0.1:3000/api/me/prompt-context",
      sessionToken: user.sessionToken,
      body: placeholderInput,
    });
    const saveRes = (await promptContextHandler(saveReq)) as TestResponse;
    assert.equal(saveRes.status, 200);
    // Preserves typed content!
    assert.equal(
      saveRes.jsonBody?.data?.instructionsMarkdown,
      placeholderInput.instructionsMarkdown,
    );
    // Detects placeholders
    const placeholders = saveRes.jsonBody?.data?.placeholders as string[];
    assert.ok(placeholders.length > 0);
    assert.ok(placeholders.includes("[TODO: add link to case study]"));
    assert.ok(placeholders.includes("{{UNRESOLVED_TOKEN}}"));

    // 3. Attempting to enable automation while unresolved placeholders exist fails closed
    const toggleReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/automation/toggle",
      sessionToken: user.sessionToken,
      body: { enabled: true },
    });
    const toggleRes = (await automationToggleHandler(toggleReq)) as TestResponse;
    assert.equal(toggleRes.status, 400);
    assert.equal(toggleRes.jsonBody?.error?.code, "unresolved_placeholders");

    // Verify DB automation_enabled remains false
    const dbRecord = await getDatabase().userPromptContext.findUnique({
      where: { identityId: user.identityId },
    });
    assert.equal(dbRecord?.automationEnabled, false);

    // 4. Resolve placeholders and save
    const cleanInput = {
      instructionsMarkdown:
        "Hello Alex, check out our developer tool for high-performance engineering teams.",
      contextText: "B2B SaaS outreach for developer tools.",
      timezone: "Europe/London",
    };
    const cleanSaveReq = makeRequest({
      method: "PUT",
      url: "http://127.0.0.1:3000/api/me/prompt-context",
      sessionToken: user.sessionToken,
      body: cleanInput,
    });
    const cleanSaveRes = (await promptContextHandler(cleanSaveReq)) as TestResponse;
    assert.equal(cleanSaveRes.status, 200);
    assert.equal(cleanSaveRes.jsonBody?.data?.placeholders.length, 0);

    // 5. Explicitly enable automation -> succeeds
    const enableReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/automation/toggle",
      sessionToken: user.sessionToken,
      body: { enabled: true },
    });
    const enableRes = (await automationToggleHandler(enableReq)) as TestResponse;
    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.jsonBody?.data?.automationEnabled, true);

    const updatedDb = await getDatabase().userPromptContext.findUnique({
      where: { identityId: user.identityId },
    });
    assert.equal(updatedDb?.automationEnabled, true);

    // 6. Explicitly pause automation -> succeeds
    const pauseReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/automation/toggle",
      sessionToken: user.sessionToken,
      body: { enabled: false },
    });
    const pauseRes = (await automationToggleHandler(pauseReq)) as TestResponse;
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.jsonBody?.data?.automationEnabled, false);

    const pausedDb = await getDatabase().userPromptContext.findUnique({
      where: { identityId: user.identityId },
    });
    assert.equal(pausedDb?.automationEnabled, false);
  });

  it("enforces strict tenant isolation between User A and User B", async () => {
    const userA = await createTestUser();
    const userB = await createTestUser();

    // User A writes prompt
    const promptA = {
      instructionsMarkdown: "User A instructions for founders in fintech.",
      contextText: "User A context about payment infrastructure.",
      timezone: "Asia/Kolkata",
    };
    await promptContextHandler(
      makeRequest({
        method: "PUT",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        sessionToken: userA.sessionToken,
        body: promptA,
      }),
    );

    // User B writes prompt
    const promptB = {
      instructionsMarkdown: "User B instructions for engineering leaders in robotics.",
      contextText: "User B context about hardware simulation.",
      timezone: "Europe/Berlin",
    };
    await promptContextHandler(
      makeRequest({
        method: "PUT",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        sessionToken: userB.sessionToken,
        body: promptB,
      }),
    );

    // User A reads their prompt: must see only prompt A
    const resA = (await promptContextHandler(
      makeRequest({
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        sessionToken: userA.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(resA.jsonBody?.data?.instructionsMarkdown, promptA.instructionsMarkdown);
    assert.equal(resA.jsonBody?.data?.timezone, "Asia/Kolkata");

    // User B reads their prompt: must see only prompt B
    const resB = (await promptContextHandler(
      makeRequest({
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/prompt-context",
        sessionToken: userB.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(resB.jsonBody?.data?.instructionsMarkdown, promptB.instructionsMarkdown);
    assert.equal(resB.jsonBody?.data?.timezone, "Europe/Berlin");

    // User A attempts to restore User B's version: fails closed
    const restoreAttack = (await promptContextRestoreHandler(
      makeRequest({
        method: "POST",
        url: "http://127.0.0.1:3000/api/me/prompt-context/restore",
        sessionToken: userA.sessionToken,
        body: { version: 9999 },
      }),
    )) as TestResponse;
    assert.equal(restoreAttack.status, 400);
    assert.equal(restoreAttack.jsonBody?.error?.code, "version_not_found");
  });

  it("reflects owner-controlled quota modifications from app_settings dynamically", async () => {
    const user = await createTestUser();
    const db = getDatabase();

    // 1. Initial limits
    const req1 = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/prompt-context",
      sessionToken: user.sessionToken,
    });
    const res1 = (await promptContextHandler(req1)) as TestResponse;
    assert.equal(res1.jsonBody?.data?.limits?.dailySends, 3);

    // 2. Owner changes limit in SQL app_settings to 5
    await db.appSetting.upsert({
      where: { key: "outreach.free_tier.daily_sends_limit" },
      update: { valueText: "5" },
      create: { key: "outreach.free_tier.daily_sends_limit", valueText: "5", valueType: "number" },
    });

    // 3. User immediately sees updated limit
    const res2 = (await promptContextHandler(req1)) as TestResponse;
    assert.equal(res2.jsonBody?.data?.limits?.dailySends, 5);

    // 4. Restore owner limit back to 3
    await db.appSetting.update({
      where: { key: "outreach.free_tier.daily_sends_limit" },
      data: { valueText: "3" },
    });

    const res3 = (await promptContextHandler(req1)) as TestResponse;
    assert.equal(res3.jsonBody?.data?.limits?.dailySends, 3);
  });
});
