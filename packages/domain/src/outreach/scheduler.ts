import type { JsonQueue, ReceivedQueueMessage } from "@app/integrations";
import type { OutreachRepository } from "@app/db";

export interface OutreachJobMessage {
  jobId: string;
  identityId: string;
}

export interface QueuePort<T> {
  ensure(): Promise<void>;
  send(value: T, visibilityTimeout?: number): Promise<void>;
  receiveOne(visibilityTimeout: number): Promise<ReceivedQueueMessage<T> | null>;
  delete(message: Pick<ReceivedQueueMessage<T>, "messageId" | "popReceipt">): Promise<void>;
  release(
    message: Pick<ReceivedQueueMessage<T>, "messageId" | "popReceipt" | "value">,
    visibilityTimeout: number,
  ): Promise<void>;
}

/**
 * Advances by the explicit owner-managed elapsed-hour cadence.
 * This is not a local-calendar appointment or an implicit daily default.
 */
export function calculateNextRun(now: Date, _timezone: string, advanceHours: number): Date {
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(advanceHours) || advanceHours < 1 || advanceHours > 8760)
    throw new Error("invalid_outreach_run_interval_hours");
  return new Date(now.getTime() + advanceHours * 3600 * 1000);
}

export interface DispatcherResult {
  emergencyStop: boolean;
  dispatchedCount: number;
  jobIds: string[];
  skippedCount: number;
  reason?: string;
}

export class OutreachDispatcher {
  constructor(
    private readonly outreachRepo: OutreachRepository,
    private readonly queue: QueuePort<OutreachJobMessage>,
  ) {}

  async tick(options?: { batchSize?: number; now?: Date }): Promise<DispatcherResult> {
    const now = options?.now ?? new Date();
    const settings = await this.outreachRepo.getDispatcherSettings();

    if (settings.emergencyStop) {
      return {
        emergencyStop: true,
        dispatchedCount: 0,
        jobIds: [],
        skippedCount: 0,
        reason: "emergency_stop_active",
      };
    }

    const batchLimit = Math.min(options?.batchSize ?? settings.batchSize, 100);
    const jobIds: string[] = [];
    let skippedCount = 0;

    // First recover SQL outbox rows that were stranded between createRun
    // and queue.send, or after a worker died. The SQL claim throttles concurrent
    // dispatchers; duplicate transport copies remain safe under worker leases.
    const stale = await this.outreachRepo.claimStaleOutreachRuns(batchLimit, settings.leaseSeconds);
    for (const job of stale) {
      await this.queue.send({ jobId: job.jobId, identityId: job.identityId });
      jobIds.push(job.jobId);
    }

    const remaining = batchLimit - stale.length;
    const dueTenants = remaining > 0 ? await this.outreachRepo.findDueTenants(remaining, now) : [];
    const limits = await this.outreachRepo.getOwnerLimits();

    for (const tenant of dueTenants) {
      const timezone = tenant.timezone || "UTC";
      // Recheck eligibility and advance schedule inside the same transaction
      // that reserves quota and creates the durable outbox row.
      const run = await this.outreachRepo.tryCreateResearchRun(
        tenant.identityId,
        timezone,
        limits.dailyResearchSessions,
        "queued",
        { dueAt: now, nextRunAt: calculateNextRun(now, timezone, settings.runIntervalHours) },
      );
      if (!run) {
        skippedCount++;
        continue;
      }

      // Enqueue only stable identifiers; the SQL outbox survives queue failure.
      await this.queue.send({
        jobId: run.id,
        identityId: tenant.identityId,
      });

      jobIds.push(run.id);
    }

    return {
      emergencyStop: false,
      dispatchedCount: jobIds.length,
      jobIds,
      skippedCount,
    };
  }
}

export interface WorkerExecutionResult {
  empty?: boolean;
  emergencyStop?: boolean;
  skipped?: boolean;
  success?: boolean;
  terminal?: boolean;
  jobId?: string;
  identityId?: string;
  stage?: string;
  error?: string;
  reason?: string;
}

export class OutreachWorker {
  constructor(
    private readonly outreachRepo: OutreachRepository,
    private readonly queue: QueuePort<OutreachJobMessage>,
    private readonly deadLetterQueue?: QueuePort<OutreachJobMessage>,
  ) {}

  async processNextMessage(options?: {
    leaseSeconds?: number;
    maxAttempts?: number;
    retryBackoffSeconds?: number;
    now?: Date;
    pipelineRunner?: (
      jobId: string,
      identityId: string,
      leaseToken: string,
    ) => Promise<void | "committed">;
  }): Promise<WorkerExecutionResult> {
    if (!options?.pipelineRunner) throw new Error("outreach_pipeline_not_configured");
    const now = options?.now ?? new Date();
    const settings = await this.outreachRepo.getDispatcherSettings();

    if (settings.emergencyStop) {
      return { emergencyStop: true, reason: "emergency_stop_active" };
    }

    const leaseSeconds = options?.leaseSeconds ?? settings.leaseSeconds;
    const maxAttempts = options?.maxAttempts ?? settings.maxAttempts;
    const retryBackoff = options?.retryBackoffSeconds ?? 60;

    const msg = await this.queue.receiveOne(leaseSeconds);
    if (!msg) {
      return { empty: true };
    }

    const payload = msg.value;
    if (
      !payload ||
      typeof payload.jobId !== "string" ||
      !payload.jobId ||
      typeof payload.identityId !== "string" ||
      !payload.identityId
    ) {
      // Invalid payloads have no trustworthy tenant or run to dead-letter.
      await this.queue.delete(msg);
      return { terminal: true, error: "invalid_message_payload" };
    }
    const { jobId, identityId } = payload;

    // 1. Atomic SQL Lease Claim
    const leaseToken = crypto.randomUUID();
    const leaseExpiresAt = new Date(now.getTime() + leaseSeconds * 1000);
    const claimedRun = await this.outreachRepo.claimRunLease(
      jobId,
      leaseToken,
      leaseExpiresAt,
      now,
      identityId,
    );

    if (!claimedRun) {
      // Never discard the sole queue copy of unfinished work merely because a
      // different worker owns a lease. Terminal/missing runs can be acknowledged.
      const existing = await this.outreachRepo.getRun(jobId, identityId);
      if (!existing || ["completed", "failed", "dead_letter"].includes(existing.status)) {
        await this.queue.delete(msg);
        return { skipped: true, reason: "already_terminal_or_missing", jobId };
      }
      await this.queue.release(msg, retryBackoff);
      return { skipped: true, reason: "lease_unavailable_retry_scheduled", jobId };
    }

    if (claimedRun.identityId !== identityId) {
      // A message must never execute as a different tenant than the leased row.
      await this.outreachRepo.failRun(jobId, leaseToken, "tenant_mismatch", maxAttempts, now);
      await this.queue.delete(msg);
      return { terminal: true, error: "tenant_mismatch", jobId };
    }

    try {
      // 2. Pre-execution checks: tenant must still have active prompt context and connected Gmail
      const promptContext = await this.outreachRepo.getPromptContext(identityId);
      if (!promptContext || !promptContext.automationEnabled) {
        const paused = await this.outreachRepo.failRun(
          jobId,
          leaseToken,
          "tenant_automation_paused",
          maxAttempts,
          now,
        );
        if (paused?.status === "dead_letter") await this.queue.delete(msg);
        else await this.queue.release(msg, retryBackoff);
        return {
          skipped: true,
          reason: "tenant_automation_paused",
          jobId,
          identityId,
        };
      }

      // Checkpoint 1: Research stage
      const started = await this.outreachRepo.checkpointRun(
        jobId,
        leaseToken,
        "research",
        { stageStartedAt: new Date().toISOString() },
        now,
      );
      if (!started) throw new Error("outreach_lease_lost");

      // Execute pipeline runner if provided
      const outcome = await options.pipelineRunner(jobId, identityId, leaseToken);

      if (outcome !== "committed") {
        // Checkpoint 2: Drafting stage
        const drafted = await this.outreachRepo.checkpointRun(
          jobId,
          leaseToken,
          "drafting",
          { stageStartedAt: new Date().toISOString() },
          now,
        );
        if (!drafted) throw new Error("outreach_lease_lost");

        // Checkpoint 3: Completed
        const completed = await this.outreachRepo.completeRun(jobId, leaseToken, now);
        if (!completed) throw new Error("outreach_lease_lost");
      }
      await this.queue.delete(msg);

      return {
        success: true,
        jobId,
        identityId,
        stage: "completed",
      };
    } catch {
      // Provider exceptions can contain message bodies, addresses or credentials.
      const errorMessage = "worker_execution_failed";
      const failed = await this.outreachRepo.failRun(
        jobId,
        leaseToken,
        errorMessage,
        maxAttempts,
        now,
      );

      if (failed?.status === "dead_letter") {
        await this.queue.delete(msg);
        if (this.deadLetterQueue) {
          await this.deadLetterQueue.send({ jobId, identityId });
        }
        return { terminal: true, error: errorMessage, jobId, identityId };
      } else {
        // Release back to queue with retry visibility delay
        await this.queue.release(msg, retryBackoff);
        return { success: false, error: errorMessage, jobId, identityId };
      }
    }
  }
}
