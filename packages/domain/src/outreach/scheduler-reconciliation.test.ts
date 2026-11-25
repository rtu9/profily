import test from "node:test";
import assert from "node:assert/strict";
import { calculateNextRun, OutreachDispatcher, OutreachWorker, type OutreachJobMessage, type QueuePort } from "./scheduler.js";
import type { OutreachRepository } from "@app/db";

const now = new Date("2026-11-25T00:00:00Z");
const tenant = { identityId: "tenant-1", timezone: "UTC" };
function fixture() {
  const messages: OutreachJobMessage[] = [];
  let deleted = 0;
  let received: unknown = null;
  let separateUpdates = 0;
  let leaseCalls = 0;
  let reserved = 0;
  let admission: { dueAt: Date; nextRunAt: Date } | undefined;
  const repo = {
    getDispatcherSettings: async () => ({ emergencyStop: false, batchSize: 5, runIntervalHours: 6, leaseSeconds: 300, maxAttempts: 3 }),
    claimStaleOutreachRuns: async () => [],
    findDueTenants: async () => [tenant],
    getOwnerLimits: async () => ({ dailyResearchSessions: 2 }),
    tryCreateResearchRun: async (_id: string, _tz: string, _limit: number, _stage: string, schedule?: { dueAt: Date; nextRunAt: Date }) => {
      admission = schedule;
      if (schedule && reserved) return null;
      return { id: `run-${++reserved}` };
    },
    updateTenantSchedule: async () => { separateUpdates++; },
    claimRunLease: async () => { leaseCalls++; return null; },
    getRun: async () => null,
  } as unknown as OutreachRepository;
  const queue: QueuePort<OutreachJobMessage> = {
    ensure: async () => {},
    send: async value => { messages.push(value); },
    receiveOne: async () => ({ value: received as OutreachJobMessage, messageId: "m", popReceipt: "r", dequeueCount: 1 }),
    delete: async () => { deleted++; },
    release: async () => {},
  };
  return { repo, queue, messages, setPayload: (value: unknown) => { received = value; }, stats: () => ({ deleted, separateUpdates, leaseCalls, admission }) };
}

test("dispatch passes schedule admission in same repository operation, with no independent advance", async () => {
  const f = fixture();
  await new OutreachDispatcher(f.repo, f.queue).tick({ now });
  assert.deepEqual(f.stats().admission, { dueAt: now, nextRunAt: new Date("2026-11-25T06:00:00Z") });
  assert.equal(f.stats().separateUpdates, 0);
});

test("stale simultaneous selections rely on atomic admission, enqueue only one run", async () => {
  const f = fixture();
  const results = await Promise.all([new OutreachDispatcher(f.repo, f.queue).tick({ now }), new OutreachDispatcher(f.repo, f.queue).tick({ now })]);
  assert.equal(results.reduce((sum, x) => sum + x.dispatchedCount, 0), 1);
  assert.equal(f.messages.length, 1);
  assert.equal(f.stats().separateUpdates, 0);
});

for (const payload of [null, {jobId: 12, identityId: "tenant"}, {jobId: "job", identityId: {id: "tenant"}}]) {
  test(`malformed queue payload ${JSON.stringify(payload)} never reaches SQL`, async () => {
    const f = fixture();
    f.setPayload(payload);
    const result = await new OutreachWorker(f.repo, f.queue).processNextMessage({pipelineRunner: async () => { throw Error("not called"); }});
    assert.equal(result.error, "invalid_message_payload");
    assert.equal(f.stats().leaseCalls, 0);
    assert.equal(f.stats().deleted, 1);
  });
}

test("invalid or absent owner cadence fails closed, never uses 24 hours implicitly", () => {
  for (const hours of [NaN, 0, -1, 1.5, 8761, undefined as unknown as number]) {
    assert.throws(() => calculateNextRun(now, "UTC", hours), /invalid_outreach_run_interval_hours/);
  }
});
