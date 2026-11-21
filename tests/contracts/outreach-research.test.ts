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
import { IdentityRepository, OutreachRepository, getDatabase } from "@app/db";
import type {
  AiCompletionPort,
  AiCompletionRequest,
  AiCompletionResult,
  WebSource,
} from "@app/domain";
import { DeterministicFixtureSearchAdapter } from "@app/integrations";
import { cookieName } from "@app/shared";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import {
  outreachDraftsHandler,
  outreachRunDetailHandler,
  outreachRunRetryHandler,
  outreachRunsHandler,
  outreachSuppressionsHandler,
} from "../../apps/api/src/functions/outreach-research.js";
import { createTestSessionCookie } from "../support/auth-fixture.js";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

interface TestResponse {
  status?: number;
  jsonBody?: {
    ok?: boolean;
    data?: Record<string, any>;
    error?: { code?: string; message?: string; details?: Record<string, any> };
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
  const email = `research-user-${uid}@test.local`;
  const identity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-sub-${uid}`,
    email,
    displayName: `User ${uid}`,
  });

  const sessionToken = await createTestSessionCookie({ identityId: identity.id });

  return { identityId: identity.id, email, sessionToken };
}

class TestMockAiPort implements AiCompletionPort {
  private responseJson: string;

  constructor(responseJson: string) {
    this.responseJson = responseJson;
  }

  setResponse(responseJson: string) {
    this.responseJson = responseJson;
  }

  async complete(_input: AiCompletionRequest): Promise<AiCompletionResult> {
    return {
      content: this.responseJson,
      finishReason: "stop",
    };
  }
}

describe("Outreach bounded research, recipient evidence & draft generation contracts (#17)", () => {
  const fixtureSources: WebSource[] = [
    {
      id: "R001",
      title: "Acme Cloud Leadership",
      url: "https://acmecloud.com/team",
      content:
        "Acme Cloud engineering: Alex Rivera is VP of Engineering. Reach out at alex@acmecloud.com for partnerships.",
      snippet: "Reach out at alex@acmecloud.com",
    },
    {
      id: "R002",
      title: "Beta Systems Engineering Careers",
      url: "https://betasystems.org/careers",
      content: "Direct infrastructure inquiries to Sarah Chen at sarah@betasystems.org.",
      snippet: "Inquiries to sarah@betasystems.org",
    },
  ];

  it("rejects unauthenticated requests to research endpoints with 401", async () => {
    const endpoints = [
      {
        method: "POST",
        url: "http://127.0.0.1:3000/api/me/outreach/runs",
        handler: outreachRunsHandler,
      },
      {
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/outreach/runs",
        handler: outreachRunsHandler,
      },
      {
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/outreach/drafts",
        handler: outreachDraftsHandler,
      },
      {
        method: "GET",
        url: "http://127.0.0.1:3000/api/me/outreach/suppressions",
        handler: outreachSuppressionsHandler,
      },
      {
        method: "POST",
        url: "http://127.0.0.1:3000/api/me/outreach/suppressions",
        handler: outreachSuppressionsHandler,
      },
    ];

    for (const ep of endpoints) {
      const req = makeRequest({ method: ep.method, url: ep.url });
      const res = (await ep.handler(req)) as TestResponse;
      assert.equal(res.status, 401, `Expected 401 for ${ep.method} ${ep.url}`);
      assert.equal(res.jsonBody?.error?.code, "unauthorized");
    }
  });

  it("fails closed when prompt instructions are missing or contain unresolved placeholders", async () => {
    const user = await createTestUser();

    // 1. No prompt context saved yet
    const req1 = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const res1 = (await outreachRunsHandler(req1)) as TestResponse;
    assert.equal(res1.status, 400);
    assert.equal(res1.jsonBody?.error?.code, "missing_prompt_context");

    // 2. Save prompt context with unresolved placeholders
    const db = getDatabase();
    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown: "Hello [name], reach out for Acme Cloud. [TODO: add demo link].",
        contextText: "B2B SaaS",
        timezone: "UTC",
        version: 1,
        automationEnabled: false,
      },
    });

    const req2 = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const res2 = (await outreachRunsHandler(req2)) as TestResponse;
    assert.equal(res2.status, 400);
    assert.equal(res2.jsonBody?.error?.code, "unresolved_placeholders");
  });

  it("executes staged research, discovering sources and generating individualized source-backed drafts", async () => {
    const user = await createTestUser();
    const db = getDatabase();

    // Configure valid prompt context
    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown:
          "Reach out to engineering leaders at distributed cloud infrastructure companies.",
        contextText: "We offer scaling developer tooling.",
        timezone: "UTC",
        version: 1,
        automationEnabled: false,
      },
    });

    // Set up test search port and AI port
    const validBatchJson = JSON.stringify({
      emails: [
        {
          company: "Acme Cloud",
          recipient_name: "Alex Rivera",
          recipient_email: "alex@acmecloud.com",
          role_or_signal: "VP of Engineering",
          fit_reason: "Specializes in cloud infrastructure scaling",
          role_source_id: "R001",
          contact_source_id: "R001",
          subject: "Connecting on cloud infrastructure scaling",
          body_text:
            "Hi Alex,\n\nI noticed Acme Cloud's leadership in distributed systems and wanted to connect.\n\nBest regards,\nSender",
          verbatim_evidence_excerpt: "Reach out at alex@acmecloud.com for partnerships.",
        },
      ],
    });

    (globalThis as any).__TEST_SEARCH_PORT__ = new DeterministicFixtureSearchAdapter(
      fixtureSources,
    );
    (globalThis as any).__TEST_AI_PORT__ = new TestMockAiPort(validBatchJson);

    const runReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const runRes = (await outreachRunsHandler(runReq)) as TestResponse;
    assert.equal(runRes.status, 200);
    assert.equal(runRes.jsonBody?.data?.status, "completed");
    assert.equal(runRes.jsonBody?.data?.acceptedCount, 1);
    const runId = runRes.jsonBody?.data?.runId;
    assert.ok(runId);

    // Verify DB state
    const runRecord = await db.outreachRun.findUnique({ where: { id: runId } });
    assert.equal(runRecord?.status, "completed");
    assert.equal(runRecord?.stage, "completed");
    assert.ok(runRecord?.completedAt);

    // Verify contact in DB
    const contacts = await db.outreachContact.findMany({ where: { runId } });
    assert.equal(contacts.length, 1);
    const contact = contacts[0]!;
    assert.equal(contact.email, "alex@acmecloud.com");
    assert.equal(contact.name, "Alex Rivera");
    assert.equal(contact.sourceType, "first_party");
    assert.equal(contact.evidenceUrl, "https://acmecloud.com/team");
    assert.equal(contact.evidenceExcerpt, "Reach out at alex@acmecloud.com for partnerships.");

    // Verify draft in DB
    const drafts = await db.outreachDraft.findMany({ where: { runId } });
    assert.equal(drafts.length, 1);
    const draft = drafts[0]!;
    assert.equal(draft.contactId, contact.id);
    assert.equal(draft.subject, "Connecting on cloud infrastructure scaling");
    assert.ok(draft.bodyText.includes("Hi Alex"));

    // Verify GET /api/me/outreach/drafts returns the draft with contact
    const draftsReq = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/outreach/drafts",
      sessionToken: user.sessionToken,
    });
    const draftsRes = (await outreachDraftsHandler(draftsReq)) as TestResponse;
    assert.equal(draftsRes.status, 200);
    assert.equal(draftsRes.jsonBody?.data?.drafts?.length, 1);
    assert.equal(draftsRes.jsonBody?.data?.drafts?.[0]?.contact?.email, "alex@acmecloud.com");
  });

  it("rejects hallucinated contacts and enforces strict contact evidence traceability", async () => {
    const user = await createTestUser();
    const db = getDatabase();

    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown: "Target enterprise infrastructure leaders.",
        contextText: "Developer tools.",
        timezone: "UTC",
        version: 1,
        automationEnabled: false,
      },
    });

    // LLM outputs a contact email not present in retrieved source text
    const hallucinatedBatch = JSON.stringify({
      emails: [
        {
          company: "Acme Cloud",
          recipient_name: "Invented Person",
          recipient_email: "invented.person@acmecloud.com", // not in R001 or R002!
          role_or_signal: "Engineering lead",
          fit_reason: "Reason",
          role_source_id: "R001",
          contact_source_id: "R001",
          subject: "Scaling discussions for Acme Cloud",
          body_text: "Hi Invented,\n\nI wanted to discuss distributed infrastructure scaling.",
          verbatim_evidence_excerpt: "invented.person@acmecloud.com",
        },
      ],
    });

    (globalThis as any).__TEST_SEARCH_PORT__ = new DeterministicFixtureSearchAdapter(
      fixtureSources,
    );
    (globalThis as any).__TEST_AI_PORT__ = new TestMockAiPort(hallucinatedBatch);

    const runReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const runRes = (await outreachRunsHandler(runReq)) as TestResponse;
    assert.equal(runRes.status, 200);
    // Accepted count is 0, rejected count is 1
    assert.equal(runRes.jsonBody?.data?.acceptedCount, 0);
    assert.equal(runRes.jsonBody?.data?.rejectedCount, 1);

    // No draft was saved to the DB
    const savedDrafts = await db.outreachDraft.findMany({ where: { identityId: user.identityId } });
    assert.equal(savedDrafts.length, 0);
  });

  it("strictly enforces tenant isolation between User A and User B", async () => {
    const userA = await createTestUser();
    const userB = await createTestUser();
    const db = getDatabase();

    // User A has a completed run and draft
    const runA = await db.outreachRun.create({
      data: {
        id: randomUUID(),
        identityId: userA.identityId,
        status: "completed",
        stage: "completed",
      },
    });
    const contactA = await db.outreachContact.create({
      data: {
        id: randomUUID(),
        identityId: userA.identityId,
        runId: runA.id,
        email: "alex@acmecloud.com",
        name: "Alex Rivera",
        domain: "acmecloud.com",
        status: "discovered",
      },
    });
    await db.outreachDraft.create({
      data: {
        id: randomUUID(),
        identityId: userA.identityId,
        runId: runA.id,
        contactId: contactA.id,
        subject: "Private Subject for User A",
        bodyText: "Private Body for User A",
        status: "drafted",
      },
    });

    // 1. User B listing runs sees 0 runs
    const listRunsReq = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: userB.sessionToken,
    });
    const listRunsRes = (await outreachRunsHandler(listRunsReq)) as TestResponse;
    assert.equal(listRunsRes.status, 200);
    assert.equal(listRunsRes.jsonBody?.data?.runs?.length, 0);

    // 2. User B cannot fetch User A's run by ID (fails with 404 run_not_found)
    const detailReq = makeRequest({
      method: "GET",
      url: `http://127.0.0.1:3000/api/me/outreach/runs/${runA.id}`,
      sessionToken: userB.sessionToken,
    });
    const detailRes = (await outreachRunDetailHandler(detailReq)) as TestResponse;
    assert.equal(detailRes.status, 404);
    assert.equal(detailRes.jsonBody?.error?.code, "run_not_found");

    // 3. User B listing drafts sees 0 drafts
    const listDraftsReq = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/outreach/drafts",
      sessionToken: userB.sessionToken,
    });
    const listDraftsRes = (await outreachDraftsHandler(listDraftsReq)) as TestResponse;
    assert.equal(listDraftsRes.status, 200);
    assert.equal(listDraftsRes.jsonBody?.data?.drafts?.length, 0);
  });

  it("enforces suppression list opt-out and duplicate rejection", async () => {
    const user = await createTestUser();
    const db = getDatabase();

    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown: "Target engineering leaders at Beta Systems.",
        contextText: "Developer tooling.",
        timezone: "UTC",
        version: 1,
        automationEnabled: false,
      },
    });

    // Add sarah@betasystems.org to suppressions
    const suppReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/suppressions",
      sessionToken: user.sessionToken,
      body: { email: "sarah@betasystems.org", reason: "opt_out" },
    });
    const suppRes = (await outreachSuppressionsHandler(suppReq)) as TestResponse;
    assert.equal(suppRes.status, 200);

    // Verify GET suppressions
    const getSuppReq = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/me/outreach/suppressions",
      sessionToken: user.sessionToken,
    });
    const getSuppRes = (await outreachSuppressionsHandler(getSuppReq)) as TestResponse;
    assert.equal(getSuppRes.status, 200);
    assert.equal(getSuppRes.jsonBody?.data?.suppressions?.length, 1);
    assert.equal(getSuppRes.jsonBody?.data?.suppressions?.[0]?.email, "sarah@betasystems.org");

    // Run research pipeline returning sarah@betasystems.org
    const betaBatch = JSON.stringify({
      emails: [
        {
          company: "Beta Systems",
          recipient_name: "Sarah Chen",
          recipient_email: "sarah@betasystems.org",
          role_or_signal: "VP of Engineering",
          fit_reason: "Infrastructure focus",
          role_source_id: "R002",
          contact_source_id: "R002",
          subject: "Connecting on infrastructure systems",
          body_text:
            "Hi Sarah,\n\nI noticed Beta Systems' work in infrastructure and wanted to connect.\n\nBest regards,\nSender",
          verbatim_evidence_excerpt: "inquiries to Sarah Chen at sarah@betasystems.org.",
        },
      ],
    });

    (globalThis as any).__TEST_SEARCH_PORT__ = new DeterministicFixtureSearchAdapter(
      fixtureSources,
    );
    (globalThis as any).__TEST_AI_PORT__ = new TestMockAiPort(betaBatch);

    const runReq = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const runRes = (await outreachRunsHandler(runReq)) as TestResponse;
    assert.equal(runRes.status, 200);
    // Rejected because email is on suppression list!
    assert.equal(runRes.jsonBody?.data?.acceptedCount, 0);
    assert.equal(runRes.jsonBody?.data?.rejectedCount, 1);
  });

  it("enforces daily research sessions limit (Free tier) dynamically from app_settings", async () => {
    const user = await createTestUser();
    const db = getDatabase();

    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown: "Target cloud leaders.",
        contextText: "Cloud scaling.",
        timezone: "UTC",
        version: 1,
        automationEnabled: false,
      },
    });

    // Simulate 2 already completed runs today for this user
    await db.outreachRun.create({
      data: {
        id: randomUUID(),
        identityId: user.identityId,
        status: "completed",
        stage: "completed",
        startedAt: new Date(),
      },
    });
    await db.outreachRun.create({
      data: {
        id: randomUUID(),
        identityId: user.identityId,
        status: "completed",
        stage: "completed",
        startedAt: new Date(),
      },
    });

    // Attempting a 3rd session triggers 429 daily_research_quota_exceeded
    const req = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const res = (await outreachRunsHandler(req)) as TestResponse;
    assert.equal(res.status, 429);
    assert.equal(res.jsonBody?.error?.code, "daily_research_quota_exceeded");
  });

  it("serializes concurrent manual/scheduled research admissions and counts queued runs", async () => {
    const user = await createTestUser();
    const repo = new OutreachRepository();

    // Mixed callers must share one tenant-day reservation lock. Failures
    // and queued runs still consume a research session, so retries cannot
    // exceed Owner settings through a race.
    const admissions = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        repo.tryCreateResearchRun(user.identityId, "UTC", 2, i % 2 ? "queued" : "planning"),
      ),
    );
    const accepted = admissions.filter((result): result is { id: string } => result !== null);
    assert.equal(accepted.length, 2);
    assert.equal(new Set(accepted.map((run) => run.id)).size, 2);
    const stored = await getDatabase().outreachRun.findMany({
      where: { identityId: user.identityId },
    });
    assert.equal(stored.length, 2);
    assert.equal(await repo.getTodayResearchSessionsCount(user.identityId, "UTC"), 2);
    assert.equal(
      await repo.tryCreateResearchRun(user.identityId, "UTC", 2, "planning"),
      null,
    );
  });

  it("records visible error and failed status on search provider failure", async () => {
    const user = await createTestUser();
    const db = getDatabase();

    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown: "Find cloud infrastructure contacts.",
        contextText: "Developer tools.",
        timezone: "UTC",
        version: 1,
        automationEnabled: false,
      },
    });

    // Search provider throws error
    (globalThis as any).__TEST_SEARCH_PORT__ = {
      async search() {
        throw new Error("Tavily search rate limit exceeded (HTTP 429)");
      },
    };

    const req = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/me/outreach/runs",
      sessionToken: user.sessionToken,
    });
    const res = (await outreachRunsHandler(req)) as TestResponse;
    assert.equal(res.status, 502);
    assert.equal(res.jsonBody?.error?.code, "research_pipeline_failed");
    assert.equal(res.jsonBody?.error?.message, "Research pipeline failed");

    const runId = res.jsonBody?.error?.details?.runId;
    assert.ok(runId);

    // Verify run in DB is failed
    const failedRun = await db.outreachRun.findUnique({ where: { id: runId } });
    assert.equal(failedRun?.status, "failed");
    assert.equal(failedRun?.stage, "failed");
    assert.equal(failedRun?.errorMessage, "research_pipeline_failed");
    assert.doesNotMatch(JSON.stringify(res.jsonBody), /Tavily search rate limit exceeded/);

    // Verify retry endpoint
    // Fix search provider
    (globalThis as any).__TEST_SEARCH_PORT__ = new DeterministicFixtureSearchAdapter(
      fixtureSources,
    );
    const validBatchJson = JSON.stringify({
      emails: [
        {
          company: "Acme Cloud",
          recipient_name: "Alex Rivera",
          recipient_email: "alex@acmecloud.com",
          role_or_signal: "VP of Engineering",
          fit_reason: "Infrastructure focus",
          role_source_id: "R001",
          contact_source_id: "R001",
          subject: "Retry discussion on cloud scaling",
          body_text:
            "Hi Alex,\n\nI wanted to reconnect regarding distributed infrastructure scaling.",
          verbatim_evidence_excerpt: "Reach out at alex@acmecloud.com for partnerships.",
        },
      ],
    });
    (globalThis as any).__TEST_AI_PORT__ = new TestMockAiPort(validBatchJson);

    const retryReq = makeRequest({
      method: "POST",
      url: `http://127.0.0.1:3000/api/me/outreach/runs/${runId}/retry`,
      sessionToken: user.sessionToken,
    });
    const retryRes = (await outreachRunRetryHandler(retryReq)) as TestResponse;
    assert.equal(retryRes.status, 503);

    const retriedRun = await db.outreachRun.findUnique({ where: { id: runId } });
    assert.equal(retriedRun?.status, "failed");
  });
});
