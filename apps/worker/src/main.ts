import { disconnectDatabase, getDatabase } from "@app/db";
import { JsonQueue, type ReceivedQueueMessage } from "@app/integrations";
import { getEnv, queueName } from "@app/shared";
import { executeApplication } from "./executor";
import { retryDelaySeconds } from "./retry";
import { type ApplicationPayload, ApplicationPayloadSchema } from "./types";

type ExecutionResult = Awaited<ReturnType<typeof executeApplication>>;

interface DeadLetterEnvelope {
  payload: ApplicationPayload;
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

async function recordResult(
  payload: ApplicationPayload,
  result: ExecutionResult,
  terminal: boolean,
  retryDelay?: number,
): Promise<void> {
  if (!process.env.DATABASE_URL) {
    if ((process.env.APP_MODE ?? "test") === "production")
      throw new Error("DATABASE_URL is required in production");
    return;
  }

  const database = getDatabase();
  const now = new Date();
  const queueStatus =
    result.status === "submitted"
      ? "submitted"
      : result.status === "blocked_captcha"
        ? "blocked_captcha"
        : result.status === "portal_changed"
          ? "portal_changed"
          : terminal
            ? "failed_terminal"
            : "retry_wait";

  const failureCode = result.status === "submitted" ? null : result.code;
  const failureDetail =
    "detail" in result && typeof result.detail === "string" ? result.detail : null;

  await database.$transaction(async (tx) => {
    const queueItem = await tx.applicationQueueItem.findUnique({
      where: { id: payload.queueItemId },
      select: { id: true, portalId: true, blueprintId: true },
    });

    if (queueItem) {
      await tx.applicationQueueItem.update({
        where: { id: payload.queueItemId },
        data: {
          status: queueStatus,
          attempt: { increment: 1 },
          notBefore: retryDelay ? new Date(now.getTime() + retryDelay * 1000) : now,
          leaseId: null,
          leaseExpiresAt: null,
        },
      });

      if (result.status === "portal_changed") {
        if (queueItem.blueprintId) {
          await tx.applicationBlueprint.updateMany({
            where: { id: queueItem.blueprintId, status: "active" },
            data: { status: "stale" },
          });
        }
        await tx.portal.update({
          where: { id: queueItem.portalId },
          data: { healthStatus: "degraded", consecutiveFailures: { increment: 1 } },
        });
      } else if (result.status === "submitted") {
        await tx.portal.update({
          where: { id: queueItem.portalId },
          data: { healthStatus: "healthy", consecutiveFailures: 0, circuitOpenedAt: null },
        });
        if (queueItem.blueprintId) {
          await tx.applicationBlueprint.update({
            where: { id: queueItem.blueprintId },
            data: { lastSuccessAt: now },
          });
        }
      }
    }

    await tx.applicationLedger.updateMany({
      where: { idempotencyKey: payload.idempotencyKey },
      data: {
        status: queueStatus,
        attemptCount: { increment: 1 },
        attemptedAt: now,
        ...(result.status === "submitted" ? { submittedAt: now } : {}),
        failureCode,
        failureDetail,
      },
    });
  });
}

async function executeDirect(raw: string): Promise<void> {
  const payload = ApplicationPayloadSchema.parse(JSON.parse(raw));
  const result = await executeApplication(payload);
  const terminal = result.status !== "failed_transient";
  await recordResult(payload, result, terminal);
  process.stdout.write(`${JSON.stringify({ mode: "direct", result })}\n`);
  if (!terminal) process.exitCode = 2;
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
  } catch (error) {
    const malformed = {
      payload: message.value as ApplicationPayload,
      failure: {
        status: "failed_transient",
        code: "invalid_queue_payload",
        detail: error instanceof Error ? error.message.slice(0, 500) : "invalid payload",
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

  const result = await executeApplication(payload);
  if (result.status !== "failed_transient") {
    await recordResult(payload, result, true);
    await applicationQueue.delete(message);
    process.stdout.write(
      `${JSON.stringify({ mode: "queue", result, dequeueCount: message.dequeueCount })}\n`,
    );
    return;
  }

  if (message.dequeueCount >= maxAttempts) {
    await recordResult(payload, result, true);
    await deadLetterQueue.send({
      payload,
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
  await recordResult(payload, result, false, retryDelay);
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
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase().catch(() => undefined);
  });
