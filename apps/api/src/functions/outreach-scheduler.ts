import { timingSafeEqual } from "node:crypto";
import { getDatabase, OutreachRepository } from "@app/db";
import {
  OutreachDispatcher,
  OutreachWorker,
  executeOutreachPipeline,
  renderPreviewDraft,
  type OutreachJobMessage,
} from "@app/domain";
import { JsonQueue } from "@app/integrations";
import { queueName, fail } from "@app/shared";
import type { HttpRequest } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { app } from "../floci-app.js";
import { parseBody, success, toError, json } from "../http.js";
import { agentOrbit, searchProvider } from "../runtime.js";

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
    const body = await parseBody(request, DispatcherTickSchema);
    const outreachRepo = new OutreachRepository();
    const recoverAfter = z.coerce
      .number()
      .int()
      .min(120)
      .max(86400)
      .parse(process.env.OUTREACH_SEND_RECOVERY_SECONDS);
    const settings = await outreachRepo.getDispatcherSettings();
    const recoveredSends = await outreachRepo.recoverInterruptedGmailSends(
      recoverAfter,
      Math.min(settings.batchSize, 100),
    );
    const queue = getOutreachQueue();
    await queue.ensure();

    const dispatcher = new OutreachDispatcher(outreachRepo, queue);
    const result = await dispatcher.tick(
      body.batchSize !== undefined ? { batchSize: body.batchSize } : undefined,
    );

    return success({ ...result, recoveredSends });
  } catch (err) {
    return toError(err);
  }
}

/**
 * Researches and saves tenant-scoped drafts only. Automated Gmail sending is a
 * separate, reviewed operation with its own quota and send-ledger reservation.
 * A queue message is never acknowledged merely because this callback ran.
 */
async function executeQueuedResearch(
  repo: OutreachRepository,
  jobId: string,
  identityId: string,
  leaseToken: string,
): Promise<"committed"> {
  const database = getDatabase();
  const [run, prompt, gmail, limits] = await Promise.all([
    repo.getRun(jobId, identityId),
    repo.getPromptContext(identityId),
    database.gmailConnection.findFirst({ where: { identityId, status: "connected" } }),
    repo.getOwnerLimits(),
  ]);
  if (!run || run.status !== "claimed" || run.identityId !== identityId) {
    throw new Error("outreach_run_not_claimed");
  }
  if (!prompt?.automationEnabled || !prompt.instructionsMarkdown?.trim()) {
    throw new Error("outreach_automation_unavailable");
  }
  if (!gmail || !gmail.scopes.split(/\s+/).includes("https://www.googleapis.com/auth/gmail.send")) {
    throw new Error("gmail_send_permission_unavailable");
  }
  if (run.contacts.length > 0 || run.drafts.length > 0) {
    // Earlier partial persistence needs human reconciliation, not another
    // autonomous research pass that duplicates source contacts and drafts.
    throw new Error("outreach_partial_run_requires_review");
  }
  const preview = renderPreviewDraft({
    instructionsMarkdown: prompt.instructionsMarkdown,
    contextText: prompt.contextText || "",
  });
  if (!preview.valid || preview.placeholders.length > 0) {
    throw new Error("outreach_unresolved_instructions");
  }
  const sessions = await repo.getTodayResearchSessionsCount(identityId, prompt.timezone);
  if (sessions > limits.dailyResearchSessions) {
    throw new Error("outreach_research_quota_exceeded");
  }
  const [suppressions, existingContactEmails] = await Promise.all([
    repo.listSuppressions(identityId),
    repo.getExistingContactEmails(identityId),
  ]);
  const result = await executeOutreachPipeline({
    instructionsMarkdown: prompt.instructionsMarkdown,
    contextText: prompt.contextText || "",
    searchPort: searchProvider(),
    aiPort: agentOrbit(),
    maxCandidates: limits.dailySends,
    suppressions,
    existingContactEmails,
  });
  await repo.saveResearchResults(identityId, jobId, result.validation.accepted, leaseToken);
  return "committed";
}

/**
 * POST /api/internal/outreach/worker/process-next
 * Processes one durable queued outreach research job through the real providers.
 * Sends are never automatic here: every generated draft requires user review.
 */
export async function workerProcessNextHandler(request: HttpRequest) {
  try {
    requireSchedulerAccess(request);
    const connectionString =
      process.env.AZURE_STORAGE_CONNECTION_STRING ||
      process.env.FLOCI_FUNCTION_STORAGE_CONNECTION_STRING;
    if (!connectionString) {
      return json(503, fail("outreach_storage_unavailable", "Outreach storage is unavailable"));
    }
    const repo = new OutreachRepository();
    const queue = getOutreachQueue();
    const deadLetters = new JsonQueue<OutreachJobMessage>(
      connectionString,
      queueName("outreach_dead_letter"),
    );
    await Promise.all([queue.ensure(), deadLetters.ensure()]);
    const worker = new OutreachWorker(repo, queue, deadLetters);
    const result = await worker.processNextMessage({
      pipelineRunner: (jobId, identityId, leaseToken) =>
        executeQueuedResearch(repo, jobId, identityId, leaseToken),
    });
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
          outreachRepo.getTodaySendsCount(t.identityId, timezone),
          outreachRepo.getTodayResearchSessionsCount(t.identityId, timezone),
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
        runIntervalHours: settings.runIntervalHours,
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
    const admin = await requireAdminPermission(request, "outreach:admin");
    if (!admin.systemOwner) throw new Error("forbidden");
    const outreachRepo = new OutreachRepository();
    const body = await parseBody(request, EmergencyStopSchema);

    await outreachRepo.setEmergencyStop(body.enabled, admin.identityId);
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
