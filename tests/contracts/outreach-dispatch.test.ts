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
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "test-google-client-id";
process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "test-google-client-secret";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { getDatabase, IdentityRepository, OutreachRepository } from "@app/db";
import {
  computeContentHash,
  DeterministicFakeGmailAdapter,
  encryptSecret,
  GMAIL_SEND_SCOPE,
} from "@app/integrations";
import { cookieName, getEnv } from "@app/shared";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import {
  quotaHandler,
  sendDraftHandler,
  sendLedgerHandler,
  confirmUncertainSendHandler,
} from "../../apps/api/src/functions/outreach-dispatch.js";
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
  params?: Record<string, string>;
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
    params: options.params ?? {},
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
  const email = `dispatch-user-${uid}@test.local`;
  const identity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-sub-${uid}`,
    email,
    displayName: `User ${uid}`,
  });

  const sessionToken = await createTestSessionCookie({ identityId: identity.id });
  return { identityId: identity.id, email, sessionToken };
}

describe("Outreach transactional quota, durable send ledger & Gmail send contracts (#18)", () => {
  const fakeGmail = new DeterministicFakeGmailAdapter({ type: "success" });
  let originalFetch: typeof fetch;

  before(() => {
    (globalThis as any).__TEST_GMAIL_SEND_PORT__ = fakeGmail;
    originalFetch = globalThis.fetch;
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({
            access_token: "mock-valid-access-token-xyz",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return originalFetch(input, init);
    };
  });

  after(() => {
    delete (globalThis as any).__TEST_GMAIL_SEND_PORT__;
    globalThis.fetch = originalFetch;
  });

  beforeEach(() => {
    fakeGmail.setOutcome({ type: "success" });
  });

  it("rejects unauthenticated requests across send, ledger, and quota with 401", async () => {
    // 1. Send draft without session
    const sendReq = makeRequest({
      method: "POST",
      url: "http://test.local/api/me/outreach/drafts/draft_anon/send",
      params: { id: "draft_anon" },
    });
    const sendRes = (await sendDraftHandler(sendReq)) as TestResponse;
    assert.equal(sendRes.status, 401);
    assert.equal(sendRes.jsonBody?.error?.code, "unauthorized");

    // 2. List ledger without session
    const ledgerReq = makeRequest({
      method: "GET",
      url: "http://test.local/api/me/outreach/ledger",
    });
    const ledgerRes = (await sendLedgerHandler(ledgerReq)) as TestResponse;
    assert.equal(ledgerRes.status, 401);
    assert.equal(ledgerRes.jsonBody?.error?.code, "unauthorized");

    // 3. Quota check without session
    const quotaReq = makeRequest({
      method: "GET",
      url: "http://test.local/api/me/outreach/quota",
    });
    const quotaRes = (await quotaHandler(quotaReq)) as TestResponse;
    assert.equal(quotaRes.status, 401);
    assert.equal(quotaRes.jsonBody?.error?.code, "unauthorized");
  });

  it("global emergency environment stop blocks manual dispatch before draft or provider access", async()=>{
    const user=await createTestUser();
    const previous=process.env.OUTREACH_EMERGENCY_STOP;
    process.env.OUTREACH_EMERGENCY_STOP="true";
    try{
      const result=await sendDraftHandler(makeRequest({
        method:"POST",url:"http://test.local/api/me/outreach/drafts/blocked/send",
        params:{id:"blocked"},sessionToken:user.sessionToken,
      })) as TestResponse;
      assert.equal(result.status,409);
      assert.equal(result.jsonBody?.error?.code,"emergency_stop_active");
    }finally{
      if(previous===undefined)delete process.env.OUTREACH_EMERGENCY_STOP;
      else process.env.OUTREACH_EMERGENCY_STOP=previous;
    }
  });

  it("pre-dispatch validation: fails closed when Gmail account is not connected", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    // Create prompt context & run & draft, but NO Gmail connection
    await db.userPromptContext.create({
      data: {
        identityId: user.identityId,
        instructionsMarkdown:
          "# Lead outreach\n\nHi Alex,\n\nReaching out regarding distributed data.",
        contextText: "Engineering team scaling",
        timezone: "America/New_York",
        version: 1,
        automationEnabled: true,
      },
    });

    const run = await outreachRepo.createRun(user.identityId, "completed");
    await outreachRepo.saveResearchResults(user.identityId, run.id, [
      {
        company: "Acme",
        recipient_name: "Alex",
        recipient_email: "alex@acme.com",
        role_or_signal: "VP",
        fit_reason: "Lead",
        role_source_id: "R1",
        contact_source_id: "R1",
        subject: "Connecting on cloud infrastructure",
        body_text:
          "Hi Alex,\n\nI noticed Acme's recent work and wanted to connect.\n\nBest,\nOperator",
        verbatim_evidence_excerpt: "VP of Engineering Alex: alex@acme.com",
        exact_source_url: "https://acme.com/team",
        source_type: "first_party",
      },
    ]);

    const drafts = await outreachRepo.listDrafts(user.identityId);
    const draftId = drafts[0].id;

    const req = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });

    const res = (await sendDraftHandler(req)) as TestResponse;
    assert.equal(res.status, 400);
    assert.equal(res.jsonBody?.error?.code, "not_connected");
  });

  it("pre-dispatch validation: fails closed when draft contains unresolved placeholders", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    // Connect Gmail
    await db.gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: "sender@gmail.com",
        googleSubject: "google-sub-" + user.identityId,
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    const run = await outreachRepo.createRun(user.identityId, "completed");
    await outreachRepo.saveResearchResults(user.identityId, run.id, [
      {
        company: "Acme",
        recipient_name: "Alex",
        recipient_email: "alex@acme.com",
        role_or_signal: "VP",
        fit_reason: "Lead",
        role_source_id: "R1",
        contact_source_id: "R1",
        subject: "Connecting with {{NAME}}",
        body_text: "Hi {{NAME}},\n\nReaching out to [TODO: insert reason].",
        verbatim_evidence_excerpt: "VP of Engineering Alex: alex@acme.com",
        exact_source_url: "https://acme.com/team",
        source_type: "first_party",
      },
    ]);

    const drafts = await outreachRepo.listDrafts(user.identityId);
    const draftId = drafts[0].id;

    const req = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });

    const res = (await sendDraftHandler(req)) as TestResponse;
    assert.equal(res.status, 400);
    assert.equal(res.jsonBody?.error?.code, "unresolved_placeholders");
  });

  it("pre-dispatch validation: fails closed when recipient lacks verified source evidence", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    await db.gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: "sender@gmail.com",
        googleSubject: "google-sub-" + user.identityId,
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    // Create a contact with excerpt that does NOT include the email
    const contactId = randomUUID();
    await db.outreachContact.create({
      data: {
        id: contactId,
        identityId: user.identityId,
        email: "alex@acme.com",
        name: "Alex",
        evidenceExcerpt: "General info page with no email addresses listed.",
        evidenceUrl: "https://acme.com/about",
        sourceType: "first_party",
        status: "sourced",
      },
    });

    const draftId = randomUUID();
    await db.outreachDraft.create({
      data: {
        id: draftId,
        identityId: user.identityId,
        contactId,
        subject: "Connecting regarding data systems",
        bodyText: "Hi Alex,\n\nI wanted to connect about data systems.\n\nBest,\nOperator",
        status: "drafted",
      },
    });

    const req = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });

    const res = (await sendDraftHandler(req)) as TestResponse;
    assert.equal(res.status, 400);
    assert.equal(res.jsonBody?.error?.code, "email_not_in_source");
  });

  it("pre-dispatch validation: blocks dispatch when recipient is on suppression list", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    await db.gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: "sender@gmail.com",
        googleSubject: "google-sub-" + user.identityId,
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    // Add recipient to suppression list
    await outreachRepo.addSuppression(user.identityId, {
      email: "optout@acme.com",
      reason: "user_opt_out",
    });

    const run = await outreachRepo.createRun(user.identityId, "completed");
    await outreachRepo.saveResearchResults(user.identityId, run.id, [
      {
        company: "Acme",
        recipient_name: "OptOut Person",
        recipient_email: "optout@acme.com",
        role_or_signal: "Director",
        fit_reason: "Testing",
        role_source_id: "R1",
        contact_source_id: "R1",
        subject: "Connecting on cloud partnerships",
        body_text: "Hi there,\n\nWanted to connect.\n\nBest,\nOperator",
        verbatim_evidence_excerpt: "Contact: optout@acme.com",
        exact_source_url: "https://acme.com/team",
        source_type: "first_party",
      },
    ]);

    const drafts = await outreachRepo.listDrafts(user.identityId);
    const draftId = drafts[0].id;

    const req = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });

    const res = (await sendDraftHandler(req)) as TestResponse;
    assert.equal(res.status, 400);
    assert.equal(res.jsonBody?.error?.code, "suppressed");
  });

  it("dispatches draft through Gmail API, records accepted status, messageId, and updates draft state", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    fakeGmail.setOutcome({ type: "success", messageId: "gmail_msg_987654321" });

    await db.gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: "sender@gmail.com",
        googleSubject: "google-sub-" + user.identityId,
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    const run = await outreachRepo.createRun(user.identityId, "completed");
    await outreachRepo.saveResearchResults(user.identityId, run.id, [
      {
        company: "Acme Cloud",
        recipient_name: "Alex Rivera",
        recipient_email: "alex@acmecloud.com",
        role_or_signal: "VP Engineering",
        fit_reason: "Infrastructure scaling lead",
        role_source_id: "R1",
        contact_source_id: "R1",
        subject: "Scaling cloud infrastructure partnership",
        body_text:
          "Hi Alex,\n\nI was impressed by Acme Cloud's distributed systems.\n\nBest,\nOperator",
        verbatim_evidence_excerpt: "Alex Rivera: alex@acmecloud.com VP Engineering",
        exact_source_url: "https://acmecloud.com/team",
        source_type: "first_party",
      },
    ]);

    const drafts = await outreachRepo.listDrafts(user.identityId);
    const draftId = drafts[0].id;

    await db.gmailConnection.update({
      where: { identityId: user.identityId },
      data: { encryptedRefreshToken: "invalid-test-token" },
    });
    const invalidTokenReq = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });
    const invalidTokenRes = (await sendDraftHandler(invalidTokenReq)) as TestResponse;
    assert.notEqual(invalidTokenRes.status, 200);
    assert.equal((await outreachRepo.listSendLedger(user.identityId)).length, 0);
    await db.gmailConnection.update({
      where: { identityId: user.identityId },
      data: {
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
      },
    });

    const req = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });

    const res = (await sendDraftHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.data?.status, "accepted_by_gmail");
    assert.equal(res.jsonBody?.data?.gmailMessageId, "gmail_msg_987654321");
    assert.equal(res.jsonBody?.data?.recipientEmail, "alex@acmecloud.com");

    // Verify draft status in database
    const updatedDraft = await outreachRepo.getDraft(user.identityId, draftId);
    assert.equal(updatedDraft?.status, "sent");

    // Verify ledger entry in database
    const ledger = await outreachRepo.listSendLedger(user.identityId);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].status, "accepted_by_gmail");
    assert.equal(ledger[0].gmailMessageId, "gmail_msg_987654321");
    assert.equal(ledger[0].attemptCount, 1);

    // Verify quota endpoint reflects 1 send used
    const quotaReq = makeRequest({
      method: "GET",
      url: "http://test.local/api/me/outreach/quota",
      sessionToken: user.sessionToken,
    });
    const quotaRes = (await quotaHandler(quotaReq)) as TestResponse;
    assert.equal(quotaRes.status, 200);
    assert.equal(quotaRes.jsonBody?.data?.sends?.used, 1);
  });

  it("duplicate send prevention: blocks duplicate dispatch for already accepted draft", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    fakeGmail.setOutcome({ type: "success", messageId: "gmail_msg_dup_111" });

    await db.gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: "sender@gmail.com",
        googleSubject: "google-sub-" + user.identityId,
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    const run = await outreachRepo.createRun(user.identityId, "completed");
    await outreachRepo.saveResearchResults(user.identityId, run.id, [
      {
        company: "Beta Systems",
        recipient_name: "Sarah Chen",
        recipient_email: "sarah@betasystems.org",
        role_or_signal: "CTO",
        fit_reason: "Architecture lead",
        role_source_id: "R2",
        contact_source_id: "R2",
        subject: "Database architecture connection",
        body_text:
          "Hi Sarah,\n\nWanted to connect regarding database reliability.\n\nBest,\nOperator",
        verbatim_evidence_excerpt: "Sarah Chen, CTO: sarah@betasystems.org",
        exact_source_url: "https://betasystems.org/team",
        source_type: "first_party",
      },
    ]);

    const drafts = await outreachRepo.listDrafts(user.identityId);
    const draftId = drafts[0].id;

    // Send attempt 1 -> SUCCESS
    const req1 = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });
    const res1 = (await sendDraftHandler(req1)) as TestResponse;
    assert.equal(res1.status, 200);

    // Send attempt 2 -> BLOCKED with already_sent
    const req2 = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
      params: { id: draftId },
      sessionToken: user.sessionToken,
    });
    const res2 = (await sendDraftHandler(req2)) as TestResponse;
    assert.equal(res2.status, 400);
    assert.equal(res2.jsonBody?.error?.code, "already_sent");
    const ledger = await outreachRepo.listSendLedger(user.identityId);
    assert.equal(ledger[0].status, "accepted_by_gmail");
    assert.equal(ledger[0].attemptCount, 1);
    const reservation = {
      draftId,
      recipientEmail: "quota-concurrency@example.test",
      subject: "Database architecture connection",
      contentHash: "synthetic-test-hash",
      timezone: "UTC",
      dailyLimit: 2,
    };
    const concurrent = await Promise.allSettled([
      outreachRepo.reserveSendWithinQuota(user.identityId, {
        ...reservation,
        idempotencyKey: `test-a-${user.identityId}`,
      }),
      outreachRepo.reserveSendWithinQuota(user.identityId, {
        ...reservation,
        idempotencyKey: `test-b-${user.identityId}`,
      }),
    ]);
    assert.equal(concurrent.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = concurrent.find((result) => result.status === "rejected");
    assert.ok(rejected && rejected.status === "rejected");
    assert.equal(rejected.reason.message, "daily_send_quota_exceeded");
    const duplicateReservation = {
      ...reservation,
      recipientEmail: "duplicate-concurrency@example.test",
      dailyLimit: 5,
      idempotencyKey: `same-test-${user.identityId}`,
    };
    const duplicates = await Promise.allSettled([
      outreachRepo.reserveSendWithinQuota(user.identityId, duplicateReservation),
      outreachRepo.reserveSendWithinQuota(user.identityId, duplicateReservation),
    ]);
    assert.equal(duplicates.filter((result) => result.status === "fulfilled").length, 1);
  });

  for (const failure of ["timeout", "provider_error"] as const) {
    it(`${failure}: persists uncertain status, retains quota, and blocks blind retry`, async () => {
      const user = await createTestUser();
      const db = getDatabase();
      const outreachRepo = new OutreachRepository();

      // Configure fake adapter to simulate network timeout contacting Gmail API
      fakeGmail.setOutcome(
        failure === "timeout"
          ? { type: "timeout_uncertain" }
          : { type: "reject", error: "sensitive-provider-detail" },
      );

      await db.gmailConnection.create({
        data: {
          identityId: user.identityId,
          email: "sender@gmail.com",
          googleSubject: "google-sub-" + user.identityId,
          encryptedRefreshToken: encryptSecret(
            "mock-refresh-token",
            getEnv("DATA_ENCRYPTION_KEY"),
            user.identityId,
          ),
          scopes: GMAIL_SEND_SCOPE,
          status: "connected",
        },
      });

      const run = await outreachRepo.createRun(user.identityId, "completed");
      await outreachRepo.saveResearchResults(user.identityId, run.id, [
        {
          company: "Gamma Network",
          recipient_name: "David Kim",
          recipient_email: "david@gammanetwork.io",
          role_or_signal: "Head of Infrastructure",
          fit_reason: "Network scale",
          role_source_id: "R3",
          contact_source_id: "R3",
          subject: "Network infrastructure scaling",
          body_text: "Hi David,\n\nReaching out regarding network scale.\n\nBest,\nOperator",
          verbatim_evidence_excerpt: "Infrastructure inquiries: david@gammanetwork.io",
          exact_source_url: "https://gammanetwork.io/careers",
          source_type: "first_party",
        },
      ]);

      const drafts = await outreachRepo.listDrafts(user.identityId);
      const draftId = drafts[0].id;

      // Send attempt times out
      const req1 = makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
        params: { id: draftId },
        sessionToken: user.sessionToken,
      });

      const res1 = (await sendDraftHandler(req1)) as TestResponse;
      assert.equal(res1.status, 502);
      assert.equal(res1.jsonBody?.error?.code, "dispatch_uncertain");
      assert.doesNotMatch(JSON.stringify(res1.jsonBody), /sensitive-provider-detail/);

      // Ledger must record uncertain
      const ledger = await outreachRepo.listSendLedger(user.identityId);
      assert.equal(ledger[0].status, "uncertain");
      assert.ok(ledger[0].errorMessage?.includes("uncertain"));
      assert.doesNotMatch(ledger[0].errorMessage ?? "", /sensitive-provider-detail/);

      // Quota remains reserved!
      const quotaReq = makeRequest({
        method: "GET",
        url: "http://test.local/api/me/outreach/quota",
        sessionToken: user.sessionToken,
      });
      const quotaRes = (await quotaHandler(quotaReq)) as TestResponse;
      assert.equal(quotaRes.jsonBody?.data?.sends?.used, 1);

      // Blind retry must be strictly blocked!
      const req2 = makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${draftId}/send`,
        params: { id: draftId },
        sessionToken: user.sessionToken,
      });
      const res2 = (await sendDraftHandler(req2)) as TestResponse;
      assert.equal(res2.status, 400);
      assert.equal(res2.jsonBody?.error?.code, "uncertain_dispatch_blocked");
      const confirm = (sessionToken:string) => confirmUncertainSendHandler(makeRequest({
        method:"POST",url:"http://test.local/api/me/outreach/ledger/confirm",
        params:{id:ledger[0]!.id},sessionToken,
        body:{confirmed:true,gmailMessageId:"verified-test-receipt"},
      }));
      const other = await createTestUser();
      assert.equal((await confirm(other.sessionToken)).status,409);
      assert.equal((await confirm(user.sessionToken)).status,200);
      assert.equal((await confirm(user.sessionToken)).status,409);
      assert.equal((await outreachRepo.getDraft(user.identityId,draftId))?.status,"sent");
    });
  }

  it("daily send quota enforcement (Free tier): enforces 3 sends/day and blocks over-dispatch with 429", async () => {
    const user = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    fakeGmail.setOutcome({ type: "success" });

    await db.gmailConnection.create({
      data: {
        identityId: user.identityId,
        email: "sender@gmail.com",
        googleSubject: "google-sub-" + user.identityId,
        encryptedRefreshToken: encryptSecret(
          "mock-refresh-token",
          getEnv("DATA_ENCRYPTION_KEY"),
          user.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    // Create 4 distinct drafts
    const run = await outreachRepo.createRun(user.identityId, "completed");
    const candidates = [1, 2, 3, 4].map((i) => ({
      company: `Company ${i}`,
      recipient_name: `Target ${i}`,
      recipient_email: `target${i}@corp${i}.com`,
      role_or_signal: "Lead",
      fit_reason: "Scaling",
      role_source_id: `R${i}`,
      contact_source_id: `R${i}`,
      subject: `Partnership inquiry ${i}`,
      body_text: `Hi Target ${i},\n\nReaching out.\n\nBest,\nOperator`,
      verbatim_evidence_excerpt: `Contact target${i}@corp${i}.com`,
      exact_source_url: `https://corp${i}.com/contact`,
      source_type: "first_party" as const,
    }));

    await outreachRepo.saveResearchResults(user.identityId, run.id, candidates);
    const drafts = await outreachRepo.listDrafts(user.identityId);
    assert.equal(drafts.length, 4);

    // Dispatch draft 1 -> 200
    const res1 = (await sendDraftHandler(
      makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${drafts[0].id}/send`,
        params: { id: drafts[0].id },
        sessionToken: user.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(res1.status, 200);

    // Dispatch draft 2 -> 200
    const res2 = (await sendDraftHandler(
      makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${drafts[1].id}/send`,
        params: { id: drafts[1].id },
        sessionToken: user.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(res2.status, 200);

    // Dispatch draft 3 -> 200 (limit reached)
    const res3 = (await sendDraftHandler(
      makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${drafts[2].id}/send`,
        params: { id: drafts[2].id },
        sessionToken: user.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(res3.status, 200);

    // Dispatch draft 4 -> 429 quota exceeded!
    const res4 = (await sendDraftHandler(
      makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${drafts[3].id}/send`,
        params: { id: drafts[3].id },
        sessionToken: user.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(res4.status, 429);
    assert.equal(res4.jsonBody?.error?.code, "daily_send_quota_exceeded");

    // Dynamically raise limit in app_settings to 5
    await db.appSetting.upsert({
      where: { key: "outreach.free_tier.daily_sends_limit" },
      update: { valueText: "5", updatedAt: new Date() },
      create: {
        id: randomUUID(),
        key: "outreach.free_tier.daily_sends_limit",
        valueText: "5",
        valueType: "number",
        description: "Dynamic Free daily sends limit",
        isSecret: false,
        updatedBy: "owner",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    // Now draft 4 succeeds!
    const res4Retry = (await sendDraftHandler(
      makeRequest({
        method: "POST",
        url: `http://test.local/api/me/outreach/drafts/${drafts[3].id}/send`,
        params: { id: drafts[3].id },
        sessionToken: user.sessionToken,
      }),
    )) as TestResponse;
    assert.equal(res4Retry.status, 200);

    // Cleanup app setting back to 3
    await db.appSetting.update({
      where: { key: "outreach.free_tier.daily_sends_limit" },
      data: { valueText: "3" },
    });
  });

  it("strict tenant isolation: User A cannot dispatch User B's draft or inspect User B's send ledger", async () => {
    const userA = await createTestUser();
    const userB = await createTestUser();
    const db = getDatabase();
    const outreachRepo = new OutreachRepository();

    fakeGmail.setOutcome({ type: "success" });

    // User A connects Gmail
    await db.gmailConnection.create({
      data: {
        identityId: userA.identityId,
        email: "usera@gmail.com",
        googleSubject: "google-sub-" + userA.identityId,
        encryptedRefreshToken: encryptSecret(
          "token-a",
          getEnv("DATA_ENCRYPTION_KEY"),
          userA.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    // User B connects Gmail
    await db.gmailConnection.create({
      data: {
        identityId: userB.identityId,
        email: "userb@gmail.com",
        googleSubject: "google-sub-" + userB.identityId,
        encryptedRefreshToken: encryptSecret(
          "token-b",
          getEnv("DATA_ENCRYPTION_KEY"),
          userB.identityId,
        ),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    // User A creates draft
    const runA = await outreachRepo.createRun(userA.identityId, "completed");
    await outreachRepo.saveResearchResults(userA.identityId, runA.id, [
      {
        company: "Isolated Corp",
        recipient_name: "Tenant Target",
        recipient_email: "tenant@isolated.com",
        role_or_signal: "Lead",
        fit_reason: "Testing isolation",
        role_source_id: "R1",
        contact_source_id: "R1",
        subject: "Isolation test subject",
        body_text: "Hi Tenant Target,\n\nIsolation message body.\n\nBest,\nOperator",
        verbatim_evidence_excerpt: "Contact: tenant@isolated.com",
        exact_source_url: "https://isolated.com/contact",
        source_type: "first_party",
      },
    ]);

    const draftsA = await outreachRepo.listDrafts(userA.identityId);
    const draftIdA = draftsA[0].id;

    // User B tries to send User A's draft -> 404 (draft_not_found)
    const reqBDispatchA = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftIdA}/send`,
      params: { id: draftIdA },
      sessionToken: userB.sessionToken,
    });
    const resBDispatchA = (await sendDraftHandler(reqBDispatchA)) as TestResponse;
    assert.equal(resBDispatchA.status, 404);
    assert.equal(resBDispatchA.jsonBody?.error?.code, "draft_not_found");

    // User A dispatches their draft -> 200
    const reqADispatch = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/drafts/${draftIdA}/send`,
      params: { id: draftIdA },
      sessionToken: userA.sessionToken,
    });
    const resADispatch = (await sendDraftHandler(reqADispatch)) as TestResponse;
    assert.equal(resADispatch.status, 200);

    // User B checks ledger -> empty!
    const reqBLedger = makeRequest({
      method: "GET",
      url: "http://test.local/api/me/outreach/ledger",
      sessionToken: userB.sessionToken,
    });
    const resBLedger = (await sendLedgerHandler(reqBLedger)) as TestResponse;
    assert.equal(resBLedger.status, 200);
    assert.equal(resBLedger.jsonBody?.data?.ledger?.length, 0);

    // User A checks ledger -> exactly 1 entry
    const reqALedger = makeRequest({
      method: "GET",
      url: "http://test.local/api/me/outreach/ledger",
      sessionToken: userA.sessionToken,
    });
    const resALedger = (await sendLedgerHandler(reqALedger)) as TestResponse;
    assert.equal(resALedger.status, 200);
    assert.equal(resALedger.jsonBody?.data?.ledger?.length, 1);
    assert.equal(resALedger.jsonBody?.data?.ledger?.[0]?.recipientEmail, "tenant@isolated.com");
  });
  it("recovers interrupted sends without releasing quota or discarding a late genuine receipt", async () => {
    const user = await createTestUser();
    const repo = new OutreachRepository();
    const pool = getDatabase().pool;
    const stale = randomUUID();
    const recent = randomUUID();
    const accepted = randomUUID();
    for (const [id, status, age] of [
      [stale, "sending", 3600],
      [recent, "sending", 30],
      [accepted, "accepted_by_gmail", 3600],
    ]) {
      await pool.query(
        `INSERT INTO send_ledger
           (id,identity_id,recipient_email,subject_hash,status,idempotency_key,last_attempt_at)
         VALUES ($1,$2,$1 || '@example.test','fixture',$3,$1,
                 (now() AT TIME ZONE 'UTC')-($4::int * interval '1 second'))`,
        [id, user.identityId, status, age],
      );
    }
    const recovered = await Promise.all([
      repo.recoverInterruptedGmailSends(300, 100),
      repo.recoverInterruptedGmailSends(300, 100),
    ]);
    assert.equal(recovered[0]! + recovered[1]!, 1);
    const ledger = await repo.listSendLedger(user.identityId);
    assert.equal(ledger.find(row => row.id === stale)?.status, "uncertain");
    assert.equal(ledger.find(row => row.id === recent)?.status, "sending");
    assert.equal(ledger.find(row => row.id === accepted)?.status, "accepted_by_gmail");
    const late = await repo.updateSendLedgerStatus(stale, user.identityId, "accepted_by_gmail", {
      gmailMessageId: "lateProviderReceipt",
    });
    assert.equal(late.status, "accepted_by_gmail");
    await assert.rejects(repo.updateSendLedgerStatus(stale, user.identityId, "uncertain"),
      /send_ledger_transition_conflict/);
  });

  it("manual Gmail Sent receipt confirmation is tenant-bound, auditable, and never resends", async () => {
    const owner = await createTestUser();
    const anotherUser = await createTestUser();
    const database = getDatabase();
    const ledgerId = randomUUID();
    await database.sendLedger.create({
      data: {
        id: ledgerId,
        identityId: owner.identityId,
        draftId: null,
        recipientEmail: "contact@example.test",
        subjectHash: "f".repeat(64),
        status: "uncertain",
        idempotencyKey: randomUUID(),
        attemptCount: 1,
      },
    });
    const body = { confirmed: true, gmailMessageId: "testGmailMessage123" };
    const someoneElse = makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/ledger/${ledgerId}/confirm`,
      params: { id: ledgerId }, sessionToken: anotherUser.sessionToken, body,
    });
    const unauthorized = await confirmUncertainSendHandler(someoneElse) as TestResponse;
    assert.equal(unauthorized.status, 409);
    const ownerReq = () => makeRequest({
      method: "POST",
      url: `http://test.local/api/me/outreach/ledger/${ledgerId}/confirm`,
      params: { id: ledgerId }, sessionToken: owner.sessionToken, body,
    });
    const ok = await confirmUncertainSendHandler(ownerReq()) as TestResponse;
    assert.equal(ok.status, 200);
    assert.equal(ok.jsonBody?.data?.status, "accepted_by_gmail");
    const row = await database.sendLedger.findFirst({
      where: { id: ledgerId, identityId: owner.identityId },
    });
    assert.equal(row?.gmailMessageId, "testGmailMessage123");
    assert.equal(row?.status, "accepted_by_gmail");
    assert.match(row?.errorMessage || "", /Manually confirmed/);
    const audit = await database.auditLog.findMany({
      where: { actorIdentityId: owner.identityId, targetId: ledgerId },
    });
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "outreach.manual_gmail_confirmation");
    const repeat = await confirmUncertainSendHandler(ownerReq()) as TestResponse;
    assert.equal(repeat.status, 409);
    const invalid = makeRequest({
      method: "POST", url: `http://test.local/api/me/outreach/ledger/${ledgerId}/confirm`,
      params: { id: ledgerId }, sessionToken: owner.sessionToken,
      body: { confirmed: false, gmailMessageId: "abc123" },
    });
    const noConfirmation = await confirmUncertainSendHandler(invalid) as TestResponse;
    assert.equal(noConfirmation.status, 400);
  });


  it("ledger terminal updates cannot cross tenants or downgrade Gmail acceptance",async()=>{
    const owner=await createTestUser();
    const other=await createTestUser();
    const database=getDatabase();
    const repo=new OutreachRepository();
    const ledgerId=randomUUID();
    await database.sendLedger.create({
      data:{
        id:ledgerId,identityId:owner.identityId,
        draftId:null,recipientEmail:"unique-"+ledgerId+"@example.test",
        subjectHash:"a".repeat(64),status:"sending",
        idempotencyKey:randomUUID(),attemptCount:1,
      },
    });
    await assert.rejects(
      repo.updateSendLedgerStatus(
        ledgerId,other.identityId,"accepted_by_gmail",
        {gmailMessageId:"gmail_cross_tenant_123"},
      ),/send_ledger_transition_conflict/,
    );
    const before=await database.sendLedger.findFirst({
      where:{id:ledgerId,identityId:owner.identityId},
    });
    assert.equal(before?.status,"sending");
    await repo.updateSendLedgerStatus(
      ledgerId,owner.identityId,"accepted_by_gmail",
      {gmailMessageId:"gmail_single_accepted_123"},
    );
    await assert.rejects(
      repo.updateSendLedgerStatus(
        ledgerId,owner.identityId,"uncertain",
        {errorMessage:"Network uncertain after database acceptance"},
      ),/send_ledger_transition_conflict/,
    );
    const after=await database.sendLedger.findFirst({
      where:{id:ledgerId,identityId:owner.identityId},
    });
    assert.equal(after?.status,"accepted_by_gmail");
    assert.equal(after?.gmailMessageId,"gmail_single_accepted_123");
  });


});
