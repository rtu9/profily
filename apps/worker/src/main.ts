import { disconnectDatabase } from "@app/db";
import { JsonQueue, type ReceivedQueueMessage } from "@app/integrations";
import { getEnv, queueName } from "@app/shared";
import { executeDurably } from "./durable";
import type { executeApplication } from "./executor";
import { retryDelaySeconds } from "./retry";
import { type ApplicationPayload, ApplicationPayloadSchema } from "./types";

type ExecutionResult = Awaited<ReturnType<typeof executeApplication>>;

interface DeadLetterEnvelope {
  queueItemId?: string;
  failure: ExecutionResult;
  dequeueCount: number;
  failedAt: string;
}

function integerEnv(name: string, fallback: number, minimum: number, maximum: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

async function executeDirect(raw: string): Promise<void> {
  const payload = ApplicationPayloadSchema.parse(JSON.parse(raw));
  const result = await executeDurably(payload, true);
  process.stdout.write(`${JSON.stringify({ mode: "direct", result })}\n`);
  if (result?.status === "failed_transient") process.exitCode = 2;
}

async function executeQueued(): Promise<void> {
  const connectionString = getEnv("AZURE_STORAGE_CONNECTION_STRING");
  const applicationQueue = new JsonQueue<ApplicationPayload>(
    connectionString,
    queueName("applications"),
  );
  const deadLetterQueue = new JsonQueue<DeadLetterEnvelope>(
    connectionString,
    queueName("application_dead_letter"),
  );
  await Promise.all([applicationQueue.ensure(), deadLetterQueue.ensure()]);

  // Payload deadline is allowed up to ten minutes. A conservative visibility
  // timeout avoids a second worker receiving the same message while Playwright
  // still owns the first attempt.
  const visibilitySeconds = integerEnv("WORKER_QUEUE_VISIBILITY_SECONDS", 660, 30, 3600);
  const maxAttempts = integerEnv("WORKER_MAX_QUEUE_ATTEMPTS", 4, 1, 20);
  const retryBaseSeconds = integerEnv("WORKER_RETRY_BASE_SECONDS", 60, 1, 3600);
  const retryMaxSeconds = integerEnv("WORKER_RETRY_MAX_SECONDS", 1800, retryBaseSeconds, 86400);

  const message = await applicationQueue.receiveOne(visibilitySeconds);
  if (!message) {
    process.stdout.write(`${JSON.stringify({ mode: "queue", status: "no_work" })}\n`);
    return;
  }

  let payload: ApplicationPayload;
  try {
    payload = ApplicationPayloadSchema.parse(message.value);
  } catch {
    const malformed = {
      failure: {
        status: "failed_transient",
        code: "invalid_queue_payload",
      } as ExecutionResult,
      dequeueCount: message.dequeueCount,
      failedAt: new Date().toISOString(),
    };
    await deadLetterQueue.send(malformed);
    await applicationQueue.delete(message as ReceivedQueueMessage<ApplicationPayload>);
    process.stdout.write(
      `${JSON.stringify({ mode: "queue", status: "dead_lettered", code: "invalid_queue_payload" })}\n`,
    );
    return;
  }

  const result = await executeDurably(payload, message.dequeueCount >= maxAttempts);
  if (!result || result.status !== "failed_transient") {
    await applicationQueue.delete(message);
    process.stdout.write(
      `${JSON.stringify({ mode: "queue", result, dequeueCount: message.dequeueCount })}\n`,
    );
    return;
  }

  if (message.dequeueCount >= maxAttempts) {
    await deadLetterQueue.send({
      queueItemId: payload.queueItemId,
      failure: result,
      dequeueCount: message.dequeueCount,
      failedAt: new Date().toISOString(),
    });
    await applicationQueue.delete(message);
    process.stdout.write(
      `${JSON.stringify({ mode: "queue", result, dequeueCount: message.dequeueCount, deadLettered: true })}\n`,
    );
    return;
  }

  const retryDelay = retryDelaySeconds(message.dequeueCount, retryBaseSeconds, retryMaxSeconds);
  await applicationQueue.release(message, retryDelay);
  process.stdout.write(
    `${JSON.stringify({ mode: "queue", result, dequeueCount: message.dequeueCount, retryInSeconds: retryDelay })}\n`,
  );
}

async function main(): Promise<void> {
  const raw = process.env.APPLICATION_PAYLOAD?.trim();
  if (raw) await executeDirect(raw);
  else await executeQueued();
}

main()
  .catch(() => {
    console.error("application_worker_failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase().catch(() => undefined);
  });
