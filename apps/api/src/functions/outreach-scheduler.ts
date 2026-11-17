import { timingSafeEqual } from "node:crypto";
import { getDatabase, OutreachRepository } from "@app/db";
import { OutreachDispatcher, OutreachWorker, type OutreachJobMessage } from "@app/domain";
import { JsonQueue } from "@app/integrations";
import { queueName, fail } from "@app/shared";
import type { HttpRequest } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { app } from "../floci-app.js";
import { parseBody, success, toError, json } from "../http.js";

function requireSchedulerAccess(request: HttpRequest): void {
  const expected = process.env.OUTREACH_SCHEDULER_SECRET;
  const provided = request.headers.get("authorization");
  if (!expected || !provided) throw new Error("unauthorized");
  const expectedBytes = Buffer.from(`Bearer ${expected}`);
  const providedBytes = Buffer.from(provided);
  if (
    expectedBytes.length !== providedBytes.length ||
    !timingSafeEqual(expectedBytes, providedBytes)
  ) {
    throw new Error("unauthorized");
  }
}

function getOutreachQueue(): JsonQueue<OutreachJobMessage> {
  const connectionString =
    process.env.AZURE_STORAGE_CONNECTION_STRING ||
    process.env.FLOCI_FUNCTION_STORAGE_CONNECTION_STRING;
  if (!connectionString) {
    throw new Error("AZURE_STORAGE_CONNECTION_STRING_required");
  }
  return new JsonQueue<OutreachJobMessage>(connectionString, queueName("outreach"));
}

function getDeadLetterQueue(): JsonQueue<OutreachJobMessage> {
  const connectionString =
    process.env.AZURE_STORAGE_CONNECTION_STRING ||
    process.env.FLOCI_FUNCTION_STORAGE_CONNECTION_STRING;
  if (!connectionString) {
    throw new Error("AZURE_STORAGE_CONNECTION_STRING_required");
  }
  return new JsonQueue<OutreachJobMessage>(connectionString, queueName("outreach_dead_letter"));
}

const EmergencyStopSchema = z.object({
  enabled: z.boolean(),
});

const TenantPauseSchema = z.object({
  enabled: z.boolean(),
});

const DispatcherTickSchema = z.object({
  batchSize: z.number().int().min(1).max(100).optional(),
});

/**
 * POST /api/internal/outreach/dispatcher/tick
 * Global dispatcher timer trigger / tick handler.
 * Claims bounded batches of due tenants and enqueues tenant jobs.
 */
export async function dispatcherTickHandler(request: HttpRequest) {
  try {
    requireSchedulerAccess(request);
    const outreachRepo = new OutreachRepository();
    const queue = getOutreachQueue();
    await queue.ensure();

    const body = await parseBody(request, DispatcherTickSchema).catch(() => ({
      batchSize: undefined,
    }));
    const dispatcher = new OutreachDispatcher(outreachRepo, queue);
    const result = await dispatcher.tick(
      body.batchSize !== undefined ? { batchSize: body.batchSize } : undefined,
    );

    return success(result);
  } catch (err) {
    return toError(err);
  }
}

/**
 * POST /api/internal/outreach/worker/process-next
 * Claims next job from queue with lease and processes stages.
 */
export async function workerProcessNextHandler(request: HttpRequest) {
  try {
    requireSchedulerAccess(request);
    const outreachRepo = new OutreachRepository();
    const queue = getOutreachQueue();
    const dlq = getDeadLetterQueue();
    await queue.ensure();
    await dlq.ensure();

    const worker = new OutreachWorker(outreachRepo, queue, dlq);
    const result = await worker.processNextMessage();

    return success(result);
  } catch (err) {
    return toError(err);
  }
}

/**
 * GET /api/admin/outreach/operations
 * Admin/Owner operations overview.
 * Exposes account email, tier, Gmail status, usage, and job health.
 * STRICT PRIVACY INVARIANT: Never exposes refresh tokens, mailbox bodies, or private prompts.
 */
export async function operationsOverviewHandler(request: HttpRequest) {
  try {
    await requireAdminPermission(request, "outreach:admin");
    const outreachRepo = new OutreachRepository();
    const database = getDatabase();

    const [settings, limits, tenantsRaw, recentJobs] = await Promise.all([
      outreachRepo.getDispatcherSettings(),
      outreachRepo.getOwnerLimits(),
      outreachRepo.listOperationsTenants(),
      outreachRepo.listRecentRuns(50),
    ]);

    // Enhance tenants with today's sends and research counts
    const tenants = await Promise.all(
      tenantsRaw.map(async (t) => {
        const timezone = t.timezone || "UTC";
        const [todaySendsCount, todayResearchCount] = await Promise.all([
          outreachRepo.getTodaySendsCount(t.identityId, timezone).catch(() => 0),
          outreachRepo.getTodayResearchSessionsCount(t.identityId, timezone).catch(() => 0),
        ]);

        return {
          identityId: t.identityId,
          email: t.email,
          displayName: t.displayName,
          tier: "Free" as const,
          gmailStatus: t.gmailStatus ?? "not_connected",
          automationEnabled: t.automationEnabled,
          timezone: t.timezone,
          nextEligibleRunAt: t.nextEligibleRunAt,
          lastRunAt: t.lastRunAt,
          consecutiveFailures: t.consecutiveFailures,
          todaySendsCount,
          todayResearchCount,
        };
      }),
    );

    return success({
      emergencyStop: settings.emergencyStop,
      settings: {
        batchSize: settings.batchSize,
        intervalSeconds: settings.intervalSeconds,
        leaseSeconds: settings.leaseSeconds,
        maxAttempts: settings.maxAttempts,
        dailyResearchSessions: limits.dailyResearchSessions,
        dailySends: limits.dailySends,
      },
      tenants,
      recentJobs: recentJobs.map((j) => ({
        id: j.id,
        identityId: j.identityId,
        tenantEmail: j.tenantEmail,
        status: j.status,
        stage: j.stage,
        attemptCount: j.attemptCount,
        leaseExpiresAt: j.leaseExpiresAt,
        errorMessage: j.errorMessage,
        checkpointData: j.checkpointData,
        deadLetteredAt: j.deadLetteredAt,
        startedAt: j.startedAt,
        completedAt: j.completedAt,
        createdAt: j.createdAt,
      })),
    });
  } catch (err) {
    return toError(err);
  }
}

/**
 * POST /api/admin/outreach/emergency-stop
 * Owner/Admin kill switch to halt all dispatchers and workers.
 */
export async function emergencyStopToggleHandler(request: HttpRequest) {
  try {
    await requireAdminPermission(request, "outreach:admin");
    const outreachRepo = new OutreachRepository();
    const body = await parseBody(request, EmergencyStopSchema);

    await outreachRepo.setEmergencyStop(body.enabled);
    return success({ emergencyStop: body.enabled });
  } catch (err) {
    return toError(err);
  }
}

/**
 * POST /api/admin/outreach/tenants/:id/pause
 * Owner/Admin action to pause or resume a specific tenant's automation.
 */
export async function tenantPauseToggleHandler(request: HttpRequest) {
  try {
    await requireAdminPermission(request, "outreach:admin");
    const outreachRepo = new OutreachRepository();
    const tenantId = request.params.id;
    if (!tenantId) {
      return json(400, fail("missing_tenant_id", "Tenant ID parameter is required"));
    }

    const body = await parseBody(request, TenantPauseSchema);
    await outreachRepo.toggleTenantAutomation(tenantId, body.enabled);

    return success({ tenantId, automationEnabled: body.enabled });
  } catch (err) {
    return toError(err);
  }
}

// Register routes in Azure Functions / Floci
app.http("outreachDispatcherTick", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "internal/outreach/dispatcher/tick",
  handler: dispatcherTickHandler,
});

app.http("outreachWorkerProcessNext", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "internal/outreach/worker/process-next",
  handler: workerProcessNextHandler,
});

app.http("adminOutreachOperations", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/outreach/operations",
  handler: operationsOverviewHandler,
});

app.http("adminOutreachEmergencyStop", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/outreach/emergency-stop",
  handler: emergencyStopToggleHandler,
});

app.http("adminOutreachTenantPause", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/outreach/tenants/{id}/pause",
  handler: tenantPauseToggleHandler,
});
