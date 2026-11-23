import "dotenv/config";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { JsonQueue } from "@app/integrations";
import { QueueClient } from "@azure/storage-queue";
import { requireLocalQueueConnection } from "./deployment-validation.js";

const FLOCI_CONNECTION_STRING = process.env.AZURE_STORAGE_CONNECTION_STRING ?? "";
if (!FLOCI_CONNECTION_STRING) throw new Error("AZURE_STORAGE_CONNECTION_STRING_required");
requireLocalQueueConnection(FLOCI_CONNECTION_STRING);

async function verifyFlociQueue(): Promise<void> {
  console.log("[floci-test] Verifying Floci-AZ Queue service compatibility...");
  const queueName = `test-e2e-floci-${Date.now()}`;
  const client = new QueueClient(FLOCI_CONNECTION_STRING, queueName);

  await client.createIfNotExists();
  console.log(`[floci-test] Successfully created queue '${queueName}' in Floci-AZ.`);

  const queue = new JsonQueue<{ test: boolean }>(FLOCI_CONNECTION_STRING, queueName);
  try {
    await queue.send({ test: true });
    const item = await queue.receiveOne(30);
    assert.ok(item, "Expected newly queued message");
    await queue.release(item, 0);
    const retried = await queue.receiveOne(30);
    assert.ok(retried, "Expected released message to be available");
    assert.equal(retried.messageId, item.messageId);
    assert.deepEqual(retried.value, { test: true });
    await queue.delete(retried);
    assert.equal(await queue.receiveOne(30), null);
  } finally {
    await client.delete();
  }
  console.log("[floci-test] Queue send, receive, release, redelivery and delete verified.");
}

async function runE2E(): Promise<void> {
  await verifyFlociQueue();
  if (process.argv.includes("--queue-only")) return;

  console.log("[floci-test] Running Production HTTP E2E suite against Floci-AZ...");
  const result = spawnSync("npx", ["tsx", "scripts/test-e2e.ts", "playwright.prod.config.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      AZURE_STORAGE_CONNECTION_STRING: FLOCI_CONNECTION_STRING,
      APP_MODE: "test",
    },
    shell: process.platform === "win32",
  });

  if (result.status !== 0) {
    console.error(`[floci-test] Playwright suite failed with exit code ${result.status}`);
    process.exit(result.status ?? 1);
  }

  console.log("[floci-test] All Floci-AZ integrated E2E tests PASSED successfully.");
}

runE2E().catch((err) => {
  console.error("[floci-test] Floci-AZ integration test error:", err);
  process.exit(1);
});
