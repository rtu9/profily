import { spawnSync } from "node:child_process";
import { QueueClient } from "@azure/storage-queue";

const FLOCI_CONNECTION_STRING =
  process.env.AZURE_STORAGE_CONNECTION_STRING ||
  "DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMh0==;BlobEndpoint=http://127.0.0.1:4577/devstoreaccount1;QueueEndpoint=http://127.0.0.1:4577/devstoreaccount1-queue;TableEndpoint=http://127.0.0.1:4577/devstoreaccount1-table;";

async function verifyFlociQueue(): Promise<void> {
  console.log("[floci-test] Verifying Floci-AZ Queue service compatibility...");
  const queueName = `test-e2e-floci-${Date.now()}`;
  const client = new QueueClient(FLOCI_CONNECTION_STRING, queueName);

  await client.createIfNotExists();
  console.log(`[floci-test] Successfully created queue '${queueName}' in Floci-AZ.`);

  const messageText = Buffer.from(
    JSON.stringify({ test: true, timestamp: new Date().toISOString() }),
  ).toString("base64");
  await client.sendMessage(messageText);
  console.log("[floci-test] Successfully sent message to Floci-AZ queue.");

  const response = await client.receiveMessages({ numberOfMessages: 1 });
  const item = response.receivedMessageItems[0];
  if (!item) {
    throw new Error("Failed to receive message from Floci-AZ queue");
  }
  console.log(`[floci-test] Received message ${item.messageId} from Floci-AZ queue.`);

  await client.deleteMessage(item.messageId, item.popReceipt);
  console.log("[floci-test] Successfully deleted message from Floci-AZ queue.");

  await client.delete();
  console.log(`[floci-test] Deleted queue '${queueName}'. Floci-AZ Queue integration verified!`);
}

async function runE2E(): Promise<void> {
  await verifyFlociQueue();

  console.log("[floci-test] Running Production HTTP E2E suite against Floci-AZ...");
  const result = spawnSync("npx", ["playwright", "test", "--config", "playwright.prod.config.ts"], {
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
