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
import { createServer } from "node:http";
import { dispatchOutreachTick, runOutreachCycle } from "../../scripts/outreach-tick.js";
import { after, before, beforeEach, describe, it } from "node:test";
import { getDatabase, IdentityRepository, OutreachRepository } from "@app/db";
import { encryptSecret, GMAIL_SEND_SCOPE, JsonQueue } from "@app/integrations";
import { cookieName, queueName } from "@app/shared";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import {
  dispatcherTickHandler,
  emergencyStopToggleHandler,
  operationsOverviewHandler,
  tenantPauseToggleHandler,
  workerProcessNextHandler,
} from "../../apps/api/src/functions/outreach-scheduler.js";
import { createTestSessionCookie } from "../support/auth-fixture.js";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

process.env.OUTREACH_SCHEDULER_SECRET = "test-only-scheduler-credential";
process.env.OUTREACH_SEND_RECOVERY_SECONDS = "300";

interface TestResponse {
  status?: number;
  jsonBody?: {
    ok?: boolean;
    data?: Record<string, any>;
    error?: { code?: string; message?: string; details?: Record<string, any> };
  };
}

function makeRequest(options: {
  method?: string;
  url?: string;
  sessionToken?: string;
  body?: Record<string, unknown>;
  params?: Record<string, string>;
}): AzHttpRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${process.env.OUTREACH_SCHEDULER_SECRET}`,
  };
  if (options.sessionToken) {
    headers.cookie = `${cookieName("session")}=${options.sessionToken}`;
  }
  return new HttpRequest({
    method: options.method ?? "GET",
    url: options.url ?? "http://127.0.0.1:3000/api/test",
    headers,
    params: options.params ?? {},
    body: options.body ? { string: JSON.stringify(options.body) } : undefined,
  });
}

describe("Milestone M6 Contract Tests: Multi-Tenant Dispatcher, Worker Leases, and Admin Operations", () => {
  const identityRepo = new IdentityRepository();
  const outreachRepo = new OutreachRepository();
  const database = getDatabase();

  let adminUser: { id: string; email: string };
  let adminSessionToken: string;

  let tenantA: { id: string; email: string };
  let tenantASessionToken: string;

  let tenantB: { id: string; email: string };
  let tenantBSessionToken: string;

  it("rejects unauthenticated dispatcher and worker requests before queue access", async () => {
    for (const handler of [dispatcherTickHandler, workerProcessNextHandler]) {
      for (const authorization of [undefined, "Bearer wrong-credential"]) {
        const headers = authorization ? { authorization } : {};
        const response = await handler(
          new HttpRequest({ method: "POST", url: "http://localhost/api/internal", headers }),
        );
        assert.equal(response.status, 401);
      }
    }
  });

  before(async () => {
    // 1. Create Admin User with system-owner role
    const adminUid = randomUUID().slice(0, 8);
    const adminEmail = `admin-${adminUid}@example.test`;
    const adminIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `sub-admin-${adminUid}`,
      email: adminEmail,
      displayName: `Admin User ${adminUid}`,
    });
    adminUser = { id: adminIdentity.id, email: adminEmail };
    adminSessionToken = await createTestSessionCookie({ identityId: adminUser.id });

    const ownerRole = await database.adminRole.upsert({
      where: { name: "system-owner" },
      update: { systemOwner: true },
      create: { name: "system-owner", permissionsText: JSON.stringify(["*"]), systemOwner: true },
    });
    await database.adminMembership.upsert({
      where: { identityId_roleId: { identityId: adminUser.id, roleId: ownerRole.id } },
      update: {},
      create: { identityId: adminUser.id, roleId: ownerRole.id },
    });

    // 2. Create Tenant A
    const uidA = randomUUID().slice(0, 8);
    const emailA = `tenant-a-${uidA}@example.test`;
    const identityA = await identityRepo.upsertGoogleIdentity({
      googleSubject: `sub-tenant-a-${uidA}`,
      email: emailA,
      displayName: `Tenant A ${uidA}`,
    });
    tenantA = { id: identityA.id, email: emailA };
    tenantASessionToken = await createTestSessionCookie({ identityId: tenantA.id });

    // 3. Create Tenant B
    const uidB = randomUUID().slice(0, 8);
    const emailB = `tenant-b-${uidB}@example.test`;
    const identityB = await identityRepo.upsertGoogleIdentity({
      googleSubject: `sub-tenant-b-${uidB}`,
      email: emailB,
      displayName: `Tenant B ${uidB}`,
    });
    tenantB = { id: identityB.id, email: emailB };
    tenantBSessionToken = await createTestSessionCookie({ identityId: tenantB.id });
  });

  beforeEach(async () => {
    for(const [key,valueText] of [
      ["outreach.dispatcher.batch_size","10"],
      ["outreach.dispatcher.interval_seconds","60"],
      ["outreach.dispatcher.run_interval_hours","24"],
      ["outreach.worker.lease_seconds","300"],
      ["outreach.worker.max_attempts","3"],
    ] as const) {
      await database.appSetting.upsert({
        where:{key},
        update:{valueText},
        create:{key,valueText,valueType:"number"},
      });
    }
    // Reset emergency stop to false
    await outreachRepo.setEmergencyStop(false);

    // Setup Tenant A: Connected Gmail, active prompt context, automation enabled, due for run
    const encKey = process.env.DATA_ENCRYPTION_KEY!;
    await database.gmailConnection.upsert({
      where: { id: `gmail-conn-${tenantA.id}` },
      update: { status: "connected" },
      create: {
        id: `gmail-conn-${tenantA.id}`,
        identityId: tenantA.id,
        email: tenantA.email,
        googleSubject: `sub-${tenantA.id}`,
        encryptedRefreshToken: encryptSecret("mock-refresh-token-a", encKey, tenantA.id),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    await database.userPromptContext.upsert({
      where: { identityId: tenantA.id },
      update: {
        automationEnabled: true,
        nextEligibleRunAt: new Date(Date.now() - 3600 * 1000), // Due in the past
      },
      create: {
        identityId: tenantA.id,
        instructionsMarkdown:
          "# Outreach instructions for Tenant A\n\nResearch relevant contacts and prepare individualized outreach.",
        contextText: "Tenant A B2B infra context",
        timezone: "America/New_York",
        automationEnabled: true,
        nextEligibleRunAt: new Date(Date.now() - 3600 * 1000),
      },
    });

    // Setup Tenant B: Paused automation
    await database.gmailConnection.upsert({
      where: { id: `gmail-conn-${tenantB.id}` },
      update: { status: "connected" },
      create: {
        id: `gmail-conn-${tenantB.id}`,
        identityId: tenantB.id,
        email: tenantB.email,
        googleSubject: `sub-${tenantB.id}`,
        encryptedRefreshToken: encryptSecret("mock-refresh-token-b", encKey, tenantB.id),
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
      },
    });

    await database.userPromptContext.upsert({
      where: { identityId: tenantB.id },
      update: {
        automationEnabled: false, // PAUSED
        nextEligibleRunAt: new Date(Date.now() - 3600 * 1000),
      },
      create: {
        identityId: tenantB.id,
        instructionsMarkdown: "# Outreach instructions for Tenant B",
        contextText: "Tenant B context",
        timezone: "UTC",
        automationEnabled: false,
        nextEligibleRunAt: new Date(Date.now() - 3600 * 1000),
      },
    });
  });

  it("dispatches due work and consumes it through PostgreSQL and the queue", async (t) => {
    const env = await serveScheduler(t);
    const previousQueue = process.env.OUTREACH_QUEUE_NAME;
    process.env.OUTREACH_QUEUE_NAME = "outreach-test-" + randomUUID();
    const fixture = globalThis as typeof globalThis & {
      __TEST_SEARCH_PORT__?: unknown;
      __TEST_AI_PORT__?: unknown;
    };
    t.after(() => {
      if (previousQueue === undefined) delete process.env.OUTREACH_QUEUE_NAME;
      else process.env.OUTREACH_QUEUE_NAME = previousQueue;
      delete fixture.__TEST_SEARCH_PORT__;
      delete fixture.__TEST_AI_PORT__;
    });

    fixture.__TEST_SEARCH_PORT__ = {
      search: async () => [
        {
          id: "R001",
          url: "https://example.com/team",
          title: "Example team",
          content: "Contact Ada at ada@example.com for engineering partnerships.",
        },
      ],
    };
    fixture.__TEST_AI_PORT__ = {
      complete: async () => ({
        finishReason: "stop",
        content: JSON.stringify({
          emails: [
            {
              company: "Example",
              recipient_name: "Ada",
              recipient_email: "ada@example.com",
              role_or_signal: "Engineering partnerships",
              fit_reason: "Infrastructure partnerships",
              role_source_id: "R001",
              contact_source_id: "R001",
              subject: "Engineering partnerships",
              body_text: "Hi Ada, I'd like to discuss infrastructure partnerships with your team.",
              verbatim_evidence_excerpt:
                "Contact Ada at ada@example.com for engineering partnerships.",
            },
          ],
        }),
      }),
    };

    const result = await runOutreachCycle({ ...env, OUTREACH_SCHEDULER_MAX_MESSAGES: "2" });
    assert.deepEqual(result, {
      emergencyStop: false,
      dispatchedCount: 1,
      messagesHandled: 1,
      workerFailures: 0,
      stop: "queue_empty",
    });
    const runs = await database.outreachRun.findMany({
      where: { identityId: tenantA.id, status: "completed" },
    });
    assert.equal(runs.length, 1);
    const run = await outreachRepo.getRun(runs[0].id, tenantA.id);
    assert.equal(run?.drafts.length, 1);
    assert.equal(await outreachRepo.getRun(runs[0].id, tenantB.id), null);
    await database.outreachRun.delete({ where: { id: runs[0].id } });
  });

  it("1. Single dispatcher tick claims bounded due work and advances schedule", async () => {
    const req = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/internal/outreach/dispatcher/tick",
      body: { batchSize: 5 },
    });

    const res = (await dispatcherTickHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.ok, true);
    assert.equal(res.jsonBody?.data?.emergencyStop, false);
    assert.ok(res.jsonBody?.data?.dispatchedCount >= 1);

    // Verify Tenant A schedule was advanced into the future
    const updatedA = await database.userPromptContext.findUnique({
      where: { identityId: tenantA.id },
    });
    assert.ok(updatedA?.nextEligibleRunAt);
    assert.ok(new Date(updatedA.nextEligibleRunAt).getTime() > Date.now());

    // Verify enqueued run was created in queued status
    const runs = await database.outreachRun.findMany({
      where: { identityId: tenantA.id, status: "queued" },
    });
    assert.ok(runs.length >= 1);
  });

  it("2. Dispatcher skips paused tenants (Tenant B)", async () => {
    // Reset Tenant A next run into the future so only Tenant B would be due
    await database.userPromptContext.update({
      where: { identityId: tenantA.id },
      data: { nextEligibleRunAt: new Date(Date.now() + 86400 * 1000) },
    });

    const req = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/internal/outreach/dispatcher/tick",
      body: { batchSize: 10 },
    });

    const res = (await dispatcherTickHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.ok, true);

    // Tenant B has automationEnabled = false, so dispatchedCount should be 0
    const runsB = await database.outreachRun.findMany({
      where: { identityId: tenantB.id },
    });
    assert.equal(runsB.length, 0);
  });

  it("3. Dispatcher halts immediately when global emergency stop is active", async () => {
    // Set emergency stop to true
    await outreachRepo.setEmergencyStop(true);

    const req = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/internal/outreach/dispatcher/tick",
      body: { batchSize: 10 },
    });

    const res = (await dispatcherTickHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.ok, true);
    assert.equal(res.jsonBody?.data?.emergencyStop, true);
    assert.equal(res.jsonBody?.data?.dispatchedCount, 0);
    assert.equal(res.jsonBody?.data?.reason, "emergency_stop_active");
  });

  async function serveScheduler(t: import("node:test").TestContext) {
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const handler = req.url?.endsWith("/process-next")
        ? workerProcessNextHandler
        : dispatcherTickHandler;
      const result = await handler(
        new HttpRequest({
          method: req.method,
          url: "http://localhost" + req.url,
          headers: { authorization: req.headers.authorization ?? "" },
          body: { string: Buffer.concat(chunks).toString() },
        }),
      );
      res.writeHead(result.status ?? 200, { "content-type": "application/json" });
      res.end(JSON.stringify(result.jsonBody));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    return {
      OUTREACH_SCHEDULER_ORIGIN: `http://127.0.0.1:${address.port}`,
      OUTREACH_SCHEDULER_SECRET: process.env.OUTREACH_SCHEDULER_SECRET,
      OUTREACH_SCHEDULER_TIMEOUT_MS: "5000",
    };
  }

  it("project wake-up command reaches the authenticated dispatcher over HTTP", async (t) => {
    await outreachRepo.setEmergencyStop(true);
    const env = await serveScheduler(t);
    assert.deepEqual(await dispatchOutreachTick(env), { emergencyStop: true, dispatchedCount: 0 });
    await assert.rejects(
      dispatchOutreachTick({ ...env, OUTREACH_SCHEDULER_SECRET: "wrong" }),
      /outreach_dispatch_http_401/,
    );
  });

  it("4. A configured worker respects the global emergency stop", async () => {
    await outreachRepo.setEmergencyStop(true);
    const reqWorker = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/internal/outreach/worker/process-next",
    });

    const resWorker = (await workerProcessNextHandler(reqWorker)) as TestResponse;
    assert.equal(resWorker.status, 200);
    assert.equal(resWorker.jsonBody?.data?.emergencyStop, true);
  });

  it("fences stale research writes and commits the active batch only once", async () => {
    const run = await outreachRepo.createRun(tenantA.id, "queued");
    const lease = randomUUID();
    assert.ok(await outreachRepo.claimRunLease(run.id, lease, 60));
    const drafts = [
      {
        company: "Example",
        recipient_name: "Example",
        recipient_email: "contact@example.test",
        role_or_signal: "Example",
        fit_reason: "Example",
        role_source_id: "R1",
        contact_source_id: "R1",
        subject: "Test subject",
        body_text: "Test body",
        verbatim_evidence_excerpt: "contact@example.test",
      },
    ];
    await assert.rejects(
      outreachRepo.saveResearchResults(tenantA.id, run.id, drafts, randomUUID()),
      /outreach_lease_lost/,
    );
    assert.equal((await outreachRepo.getRun(run.id, tenantA.id))?.drafts.length, 0);
    const attempts = await Promise.allSettled([
      outreachRepo.saveResearchResults(tenantA.id, run.id, drafts, lease),
      outreachRepo.saveResearchResults(tenantA.id, run.id, drafts, lease),
    ]);
    assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
    const completed = await outreachRepo.getRun(run.id, tenantA.id);
    assert.equal(completed?.status, "completed");
    assert.equal(completed?.drafts.length, 1);
  });

  it("5. Worker concurrent claim safety: expired lease recovery and active lease protection", async () => {
    // Manually create a run held by an active lease
    const activeRun = await database.outreachRun.create({
      data: {
        id: randomUUID(),
        identityId: tenantA.id,
        status: "claimed",
        stage: "research",
        leaseToken: "active-token-999",
        leaseExpiresAt: new Date(Date.now() + 600 * 1000), // Valid for 10 more minutes
      },
    });

    // Attempting to claim this run must fail because lease has not expired
    const claimAttempt = await outreachRepo.claimRunLease(
      activeRun.id,
      "intruder-token",
      new Date(Date.now() + 300 * 1000),
    );
    assert.equal(claimAttempt, null, "Active lease must NOT be overridden by another worker");

    // Now test expired lease recovery: lease expired 5 minutes ago
    const expiredRun = await database.outreachRun.create({
      data: {
        id: randomUUID(),
        identityId: tenantA.id,
        status: "claimed",
        stage: "research",
        leaseToken: "old-expired-token",
        leaseExpiresAt: new Date(Date.now() - 300 * 1000), // Expired 5 mins ago
      },
    });

    const recoveryClaim = await outreachRepo.claimRunLease(
      expiredRun.id,
      "recovery-token-111",
      new Date(Date.now() + 300 * 1000),
    );
    assert.ok(recoveryClaim, "Expired lease must be safely reclaimable");
    assert.equal(recoveryClaim.leaseToken, "recovery-token-111");
  });

  it("6. Admin Operations: unauthenticated access rejected with 401", async () => {
    const req = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/admin/outreach/operations",
    });

    const res = (await operationsOverviewHandler(req)) as TestResponse;
    assert.equal(res.status, 401);
    assert.equal(res.jsonBody?.ok, false);
  });

  it("7. Admin Operations: non-admin tenant rejected with 403", async () => {
    const req = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/admin/outreach/operations",
      sessionToken: tenantASessionToken, // Regular tenant, not admin
    });

    const res = (await operationsOverviewHandler(req)) as TestResponse;
    assert.equal(res.status, 403);
    assert.equal(res.jsonBody?.ok, false);
  });

  it("8. Admin Operations: authorized admin receives operations status with STRICT privacy invariants", async () => {
    const req = makeRequest({
      method: "GET",
      url: "http://127.0.0.1:3000/api/admin/outreach/operations",
      sessionToken: adminSessionToken,
    });

    const res = (await operationsOverviewHandler(req)) as TestResponse;
    assert.equal(res.status, 200);
    assert.equal(res.jsonBody?.ok, true);

    const data = res.jsonBody?.data;
    assert.ok(data);
    assert.equal(typeof data.emergencyStop, "boolean");
    assert.ok(data.settings);
    assert.ok(Array.isArray(data.tenants));
    assert.ok(Array.isArray(data.recentJobs));

    // Verify Tenant A is listed with metadata
    const tA = data.tenants.find((t: any) => t.identityId === tenantA.id);
    assert.ok(tA);
    assert.equal(tA.tier, "Free");
    assert.equal(tA.gmailStatus, "connected");
    assert.equal(tA.automationEnabled, true);

    // Verify Tenant B is listed with automationEnabled = false
    const tB = data.tenants.find((t: any) => t.identityId === tenantB.id);
    assert.ok(tB);
    assert.equal(tB.automationEnabled, false);

    // CRITICAL SECURITY & PRIVACY ASSERTION:
    // Ensure that NO refresh tokens, client secrets, private prompts, or draft bodies appear anywhere in the response!
    const jsonStr = JSON.stringify(data);
    assert.ok(!jsonStr.includes("encryptedRefreshToken"), "Must not expose encryptedRefreshToken");
    assert.ok(!jsonStr.includes("mock-refresh-token"), "Must not expose refresh tokens");
    assert.ok(
      !jsonStr.includes("instructionsMarkdown"),
      "Must not expose private instructionsMarkdown",
    );
    assert.ok(!jsonStr.includes("contextText"), "Must not expose private contextText");
    assert.ok(!jsonStr.includes("bodyText"), "Must not expose draft body text");
  });

  it("9. Admin Emergency Stop Toggle: switches global emergency stop", async () => {
    // 1. Enable emergency stop
    const reqEnable = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/admin/outreach/emergency-stop",
      sessionToken: adminSessionToken,
      body: { enabled: true },
    });

    const resEnable = (await emergencyStopToggleHandler(reqEnable)) as TestResponse;
    assert.equal(resEnable.status, 200);
    assert.equal(resEnable.jsonBody?.data?.emergencyStop, true);

    // Verify DB setting was persisted
    const stopState = await outreachRepo.getEmergencyStop();
    assert.equal(stopState, true);

    // 2. Disable emergency stop
    const reqDisable = makeRequest({
      method: "POST",
      url: "http://127.0.0.1:3000/api/admin/outreach/emergency-stop",
      sessionToken: adminSessionToken,
      body: { enabled: false },
    });

    const resDisable = (await emergencyStopToggleHandler(reqDisable)) as TestResponse;
    assert.equal(resDisable.status, 200);
    assert.equal(resDisable.jsonBody?.data?.emergencyStop, false);
    assert.equal(await outreachRepo.getEmergencyStop(), false);
    const audit = await database.auditLog.findMany({
      where: {
        actorIdentityId: adminUser.id,
        action: "outreach.emergency_stop_changed",
      },
    });
    assert.ok(audit.length >= 2, "Owner changes must be audited");
  });

  it("delegated outreach admins cannot change the owner global stop", async()=>{
    const delegated=await identityRepo.upsertGoogleIdentity({
      googleSubject:"test-delegated-"+randomUUID(),
      email:"delegated-"+randomUUID()+"@example.test",
      displayName:"Delegated Outreach Admin",
    });
    const role=await database.adminRole.upsert({
      where:{name:"outreach-operations-delegated"},
      update:{systemOwner:false,permissionsText:JSON.stringify(["outreach:admin"])},
      create:{name:"outreach-operations-delegated",
        systemOwner:false,permissionsText:JSON.stringify(["outreach:admin"])},
    });
    await database.adminMembership.upsert({
      where:{identityId_roleId:{identityId:delegated.id,roleId:role.id}},
      update:{},
      create:{identityId:delegated.id,roleId:role.id},
    });
    const sessionToken=await createTestSessionCookie({identityId:delegated.id});
    const response=await emergencyStopToggleHandler(makeRequest({
      method:"POST",sessionToken,body:{enabled:true},
    })) as TestResponse;
    assert.equal(response.status,403);
    assert.equal(await outreachRepo.getEmergencyStop(),false);
  });

  it("10. Admin Tenant Pause: pauses and resumes a specific tenant's automation", async () => {
    // Pause Tenant A
    const reqPause = makeRequest({
      method: "POST",
      url: `http://127.0.0.1:3000/api/admin/outreach/tenants/${tenantA.id}/pause`,
      sessionToken: adminSessionToken,
      params: { id: tenantA.id },
      body: { enabled: false },
    });

    const resPause = (await tenantPauseToggleHandler(reqPause)) as TestResponse;
    assert.equal(resPause.status, 200);
    assert.equal(resPause.jsonBody?.data?.automationEnabled, false);

    const ctxPaused = await database.userPromptContext.findUnique({
      where: { identityId: tenantA.id },
    });
    assert.equal(ctxPaused?.automationEnabled, false);

    // Resume Tenant A
    const reqResume = makeRequest({
      method: "POST",
      url: `http://127.0.0.1:3000/api/admin/outreach/tenants/${tenantA.id}/pause`,
      sessionToken: adminSessionToken,
      params: { id: tenantA.id },
      body: { enabled: true },
    });

    const resResume = (await tenantPauseToggleHandler(reqResume)) as TestResponse;
    assert.equal(resResume.status, 200);
    assert.equal(resResume.jsonBody?.data?.automationEnabled, true);

    const ctxResumed = await database.userPromptContext.findUnique({
      where: { identityId: tenantA.id },
    });
    assert.equal(ctxResumed?.automationEnabled, true);
  });
  it("admits one scheduled run for concurrent dispatchers and recovers its unsent outbox row", async () => {
    await outreachRepo.toggleTenantAutomation(tenantB.id, true);
    const dueAt = new Date();
    const nextRunAt = new Date(dueAt.getTime() + 86_400_000);
    const schedule = { dueAt, nextRunAt };
    const results = await Promise.all([
      outreachRepo.tryCreateResearchRun(tenantB.id, "UTC", 10, "queued", schedule),
      outreachRepo.tryCreateResearchRun(tenantB.id, "UTC", 10, "queued", schedule),
    ]);
    const runs = results.filter((run) => run !== null);
    assert.equal(runs.length, 1);
    const prompt = await outreachRepo.getPromptContext(tenantB.id);
    assert.equal(prompt?.nextEligibleRunAt?.getTime(), nextRunAt.getTime());

    const jobId = runs[0]!.id;
    await database.outreachRun.update({
      where: { id: jobId, identityId: tenantB.id },
      data: { updatedAt: new Date(dueAt.getTime() - 60_000) },
    });
    const recovered = await outreachRepo.claimStaleOutreachRuns(100, 30);
    assert.deepEqual(
      recovered.find((job) => job.jobId === jobId),
      {
        jobId,
        identityId: tenantB.id,
      },
    );
    assert.ok(
      !(await outreachRepo.claimStaleOutreachRuns(100, 30)).some((job) => job.jobId === jobId),
    );
  });
});
