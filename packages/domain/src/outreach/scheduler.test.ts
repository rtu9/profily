import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateNextRun,
  OutreachDispatcher,
  OutreachWorker,
  type OutreachJobMessage,
  type QueuePort,
} from "./scheduler";
import type { OutreachRepository } from "@app/db";
import type { ReceivedQueueMessage } from "@app/integrations";

class InMemoryTestQueue<T> implements QueuePort<T> {
  public messages: Array<ReceivedQueueMessage<T>> = [];
  public deletedMessages: string[] = [];
  public releasedMessages: Array<{ id: string; delay: number }> = [];

  async ensure(): Promise<void> {}

  async send(value: T, visibilityTimeout = 0): Promise<void> {
    this.messages.push({
      value,
      messageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      popReceipt: `receipt-${Date.now()}`,
      dequeueCount: 1,
    });
  }

  async receiveOne(visibilityTimeout: number): Promise<ReceivedQueueMessage<T> | null> {
    const msg = this.messages.shift();
    return msg ?? null;
  }

  async delete(message: Pick<ReceivedQueueMessage<T>, "messageId" | "popReceipt">): Promise<void> {
    this.deletedMessages.push(message.messageId);
  }

  async release(
    message: Pick<ReceivedQueueMessage<T>, "messageId" | "popReceipt">,
    visibilityTimeout: number,
  ): Promise<void> {
    this.releasedMessages.push({ id: message.messageId, delay: visibilityTimeout });
  }
}

function createMockOutreachRepo(overrides: Partial<any> = {}): OutreachRepository {
  return {
    getDispatcherSettings: async () => ({
      emergencyStop: false,
      batchSize: 10,
      intervalSeconds: 60,
      runIntervalHours: 24,
      leaseSeconds: 300,
      maxAttempts: 3,
      ...overrides.dispatcherSettings,
    }),
    findDueTenants: async (limit: number, now: Date) => {
      if (overrides.dueTenants) return overrides.dueTenants;
      return [];
    },
    claimStaleOutreachRuns: async () => overrides.staleRuns ?? [],
    getOwnerLimits: async () => ({
      dailyResearchSessions: 2,
      dailySends: 3,
      ...overrides.ownerLimits,
    }),
    getTodayResearchSessionsCount: async (identityId: string, tz: string) => {
      return overrides.todaySessions ?? 0;
    },
    createRun: async (identityId: string, status: string) => {
      return { id: `run-${Date.now()}`, identityId, status };
    },
    tryCreateResearchRun: async (
      identityId: string,
      timezone: string,
      dailyLimit: number,
      stage: "planning" | "queued",
      schedule?: { dueAt: Date; nextRunAt: Date },
    ) => {
      if (overrides.onReserve) overrides.onReserve(identityId, timezone, dailyLimit, stage);
      if (schedule && overrides.onUpdateSchedule)
        overrides.onUpdateSchedule(identityId, schedule.nextRunAt, schedule.dueAt);
      if ((overrides.todaySessions ?? 0) >= dailyLimit) return null;
      return { id: `run-${identityId}` };
    },
    updateTenantSchedule: async (identityId: string, nextRun: Date, lastRun: Date) => {
      if (overrides.onUpdateSchedule) overrides.onUpdateSchedule(identityId, nextRun, lastRun);
      return {};
    },
    claimRunLease: async (
      runId: string,
      token: string,
      expires: Date,
      now: Date,
      identityId: string,
    ) => {
      if (overrides.claimLeaseResult !== undefined) return overrides.claimLeaseResult;
      return { id: runId, identityId, leaseToken: token, attemptCount: 1 };
    },
    getRun: async (runId: string, identityId: string) =>
      overrides.existingRun ?? { id: runId, identityId, status: "queued" },
    getPromptContext: async (identityId: string) => {
      if (overrides.promptContext !== undefined) return overrides.promptContext;
      return { identityId, automationEnabled: true };
    },
    checkpointRun: async (runId: string, token: string, stage: string, data?: any) => {
      if (overrides.onCheckpoint) overrides.onCheckpoint(runId, stage, data);
      return { id: runId, stage };
    },
    completeRun: async (runId: string, token: string, now: Date) => {
      if (overrides.onComplete) overrides.onComplete(runId, token);
      return { id: runId, status: "completed" };
    },
    failRun: async (
      runId: string,
      token: string,
      error: string,
      maxAttempts: number,
      now: Date,
    ) => {
      if (overrides.onFail) overrides.onFail(runId, error);
      return overrides.failResult ?? { id: runId, status: "queued", attemptCount: 1 };
    },
    ...overrides,
  } as unknown as OutreachRepository;
}

test("calculateNextRun: correctly advances timestamp by specified hours", () => {
  const base = new Date("2026-11-03T12:00:00Z");
  const next = calculateNextRun(base, "UTC", 24);
  assert.equal(next.toISOString(), "2026-11-04T12:00:00.000Z");
});

test("OutreachDispatcher: halts when emergency stop is active", async () => {
  const repo = createMockOutreachRepo({
    dispatcherSettings: { emergencyStop: true },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  const dispatcher = new OutreachDispatcher(repo, queue);

  const res = await dispatcher.tick();
  assert.equal(res.emergencyStop, true);
  assert.equal(res.dispatchedCount, 0);
  assert.equal(queue.messages.length, 0);
});

test("OutreachDispatcher: bounded batch claims up to limit and enqueues minimal payload", async () => {
  const dueTenants = [
    {
      identityId: "user-1",
      timezone: "UTC",
      nextEligibleRunAt: null,
      lastRunAt: null,
      gmailStatus: "connected",
    },
    {
      identityId: "user-2",
      timezone: "America/New_York",
      nextEligibleRunAt: null,
      lastRunAt: null,
      gmailStatus: "connected",
    },
  ];
  const schedulesUpdated: string[] = [];
  const quotaAdmissions: string[] = [];

  const repo = createMockOutreachRepo({
    dueTenants,
    dispatcherSettings: { runIntervalHours: 6 },
    onReserve: (id: string, tz: string, limit: number, stage: string) => {
      assert.equal(limit, 2);
      assert.equal(stage, "queued");
      quotaAdmissions.push(`${id}:${tz}`);
    },
    onUpdateSchedule: (id: string, nextRun: Date, dueAt: Date) => {
      assert.equal(nextRun.getTime() - dueAt.getTime(), 6 * 60 * 60 * 1000);
      schedulesUpdated.push(id);
    },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  const dispatcher = new OutreachDispatcher(repo, queue);

  const res = await dispatcher.tick({ batchSize: 5 });
  assert.equal(res.emergencyStop, false);
  assert.equal(res.dispatchedCount, 2);
  assert.equal(queue.messages.length, 2);
  assert.equal(schedulesUpdated.length, 2);
  assert.deepEqual(quotaAdmissions, ["user-1:UTC", "user-2:America/New_York"]);

  // Assert minimal payload invariant: only jobId and identityId
  const msg0 = queue.messages[0]!.value;
  assert.ok(msg0.jobId);
  assert.equal(msg0.identityId, "user-1");
  assert.equal(Object.keys(msg0).length, 2);
});

test("OutreachDispatcher: skips tenants with exhausted daily research sessions quota", async () => {
  const dueTenants = [
    {
      identityId: "user-quota-full",
      timezone: "UTC",
      nextEligibleRunAt: null,
      lastRunAt: null,
      gmailStatus: "connected",
    },
  ];
  let scheduleAdvanced = false;

  const repo = createMockOutreachRepo({
    dueTenants,
    todaySessions: 2, // limit is 2
    ownerLimits: { dailyResearchSessions: 2 },
    onUpdateSchedule: () => {
      scheduleAdvanced = true;
    },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  const dispatcher = new OutreachDispatcher(repo, queue);

  const res = await dispatcher.tick();
  assert.equal(res.dispatchedCount, 0);
  assert.equal(res.skippedCount, 1);
  assert.equal(queue.messages.length, 0);
  assert.equal(scheduleAdvanced, true);
});

test("OutreachWorker: returns empty when queue is empty", async () => {
  const repo = createMockOutreachRepo();
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  const worker = new OutreachWorker(repo, queue);

  const res = await worker.processNextMessage({ pipelineRunner: async () => {} });
  assert.equal(res.empty, true);
});

test("OutreachWorker: missing pipeline leaves queued jobs untouched", async () => {
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-1", identityId: "user-1" });
  const worker = new OutreachWorker(createMockOutreachRepo(), queue);
  await assert.rejects(worker.processNextMessage(), /outreach_pipeline_not_configured/);
  assert.equal(queue.messages.length, 1);
  assert.equal(queue.deletedMessages.length, 0);
});

test("OutreachWorker: dead-letters poison messages with missing IDs", async () => {
  const repo = createMockOutreachRepo();
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "", identityId: "" });
  const worker = new OutreachWorker(repo, queue);

  const res = await worker.processNextMessage({ pipelineRunner: async () => {} });
  assert.equal(res.terminal, true);
  assert.equal(queue.deletedMessages.length, 1);
});

test("OutreachWorker: releases an unfinished job when another lease prevents claiming", async () => {
  const repo = createMockOutreachRepo({
    claimLeaseResult: null, // Lease cannot be claimed
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-123", identityId: "user-123" });
  const worker = new OutreachWorker(repo, queue);

  const res = await worker.processNextMessage({ pipelineRunner: async () => {} });
  assert.equal(res.skipped, true);
  assert.equal(queue.deletedMessages.length, 0);
  assert.equal(queue.releasedMessages.length, 1);
});

test("OutreachWorker: handles paused tenant safely without throwing", async () => {
  let failedReason = "";
  const repo = createMockOutreachRepo({
    promptContext: { identityId: "user-123", automationEnabled: false }, // Tenant paused automation
    onFail: (jobId: string, err: string) => {
      failedReason = err;
    },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-123", identityId: "user-123" });
  const worker = new OutreachWorker(repo, queue);

  const res = await worker.processNextMessage({ pipelineRunner: async () => {} });
  assert.equal(res.skipped, true);
  assert.equal(res.reason, "tenant_automation_paused");
  assert.equal(failedReason, "tenant_automation_paused");
  assert.equal(queue.deletedMessages.length, 0);
  assert.equal(queue.releasedMessages.length, 1);
});

test("OutreachWorker: successfully claims lease, checkpoints stages, and completes run", async () => {
  const stages: string[] = [];
  let completedJob = "";

  const repo = createMockOutreachRepo({
    onCheckpoint: (jobId: string, stage: string) => stages.push(stage),
    onComplete: (jobId: string) => {
      completedJob = jobId;
    },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-valid", identityId: "user-valid" });
  const worker = new OutreachWorker(repo, queue);

  const res = await worker.processNextMessage({
    pipelineRunner: async () => {
      // Pipeline execution succeeds
    },
  });

  assert.equal(res.success, true);
  assert.equal(res.jobId, "job-valid");
  assert.deepEqual(stages, ["research", "drafting"]);
  assert.equal(completedJob, "job-valid");
  assert.equal(queue.deletedMessages.length, 1);
});

test("OutreachWorker: retries with visibility backoff on transient failure", async () => {
  let storedError = "";
  const repo = createMockOutreachRepo({
    failResult: { id: "job-err", status: "queued", attemptCount: 1 },
    onFail: (_id: string, error: string) => {
      storedError = error;
    },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-err", identityId: "user-err" });
  const worker = new OutreachWorker(repo, queue);

  const res = await worker.processNextMessage({
    pipelineRunner: async () => {
      throw new Error("private message and credential");
    },
  });

  assert.equal(res.success, false);
  assert.equal(res.error, "worker_execution_failed");
  assert.equal(storedError, "worker_execution_failed");
  assert.equal(queue.releasedMessages.length, 1);
  assert.equal(queue.deletedMessages.length, 0);
});

test("OutreachWorker: transitions to dead_letter when max attempts exceeded", async () => {
  const dlq = new InMemoryTestQueue<OutreachJobMessage>();
  const repo = createMockOutreachRepo({
    failResult: { id: "job-poison", status: "dead_letter", attemptCount: 3 },
  });
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-poison", identityId: "user-poison" });
  const worker = new OutreachWorker(repo, queue, dlq);

  const res = await worker.processNextMessage({
    pipelineRunner: async () => {
      throw new Error("fatal_unrecoverable_error");
    },
  });

  assert.equal(res.terminal, true);
  assert.equal(res.error, "worker_execution_failed");
  assert.equal(queue.deletedMessages.length, 1); // Removed from main queue
  assert.equal(dlq.messages.length, 1); // Sent to dead-letter queue
});

test("OutreachWorker: acknowledges completed duplicate without rerunning pipeline", async () => {
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-done", identityId: "tenant-1" });
  const repo = createMockOutreachRepo({
    claimLeaseResult: null,
    existingRun: { id: "job-done", identityId: "tenant-1", status: "completed" },
  });
  const worker = new OutreachWorker(repo, queue);
  const result = await worker.processNextMessage({
    pipelineRunner: async () => {
      throw new Error("must not run");
    },
  });
  assert.equal(result.skipped, true);
  assert.equal(queue.deletedMessages.length, 1);
  assert.equal(queue.releasedMessages.length, 0);
});

test("OutreachWorker: never completes if the database lease was lost", async () => {
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-expired", identityId: "tenant-1" });
  let completed = 0;
  const repo = createMockOutreachRepo({
    completeRun: async () => {
      completed++;
      return null;
    },
  });
  const worker = new OutreachWorker(repo, queue);
  const result = await worker.processNextMessage({ pipelineRunner: async () => {} });
  assert.equal(completed, 1);
  assert.equal(result.success, false);
  assert.equal(queue.deletedMessages.length, 0);
  assert.equal(queue.releasedMessages.length, 1);
});

test("OutreachWorker: rejects a lease belonging to another tenant", async () => {
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  await queue.send({ jobId: "job-1", identityId: "tenant-forged" });
  const worker = new OutreachWorker(
    createMockOutreachRepo({
      claimLeaseResult: { id: "job-1", identityId: "other-tenant", attemptCount: 1 },
    }),
    queue,
  );
  const result = await worker.processNextMessage({
    pipelineRunner: async () => {
      throw new Error("must not run");
    },
  });
  assert.equal(result.error, "tenant_mismatch");
  assert.equal(queue.deletedMessages.length, 1);
});

test("OutreachDispatcher: recovers stranded outbox rows before scheduling new runs", async () => {
  const queue = new InMemoryTestQueue<OutreachJobMessage>();
  const repo = createMockOutreachRepo({
    staleRuns: [{ jobId: "stranded-1", identityId: "tenant-1" }],
    dueTenants: [{ identityId: "tenant-2", timezone: "UTC" }],
  });
  const result = await new OutreachDispatcher(repo, queue).tick({ batchSize: 1 });
  assert.equal(result.dispatchedCount, 1);
  assert.deepEqual(queue.messages[0]?.value, {
    jobId: "stranded-1",
    identityId: "tenant-1",
  });
  assert.equal(queue.messages.length, 1);
});
