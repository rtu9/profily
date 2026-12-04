import { pathToFileURL } from "node:url";
import { z } from "zod";

const reply = z.object({
  ok: z.literal(true),
  data: z.object({
    emergencyStop: z.boolean(),
    dispatchedCount: z.number().int().nonnegative(),
  }),
});

const workerReply = z.object({
  ok: z.literal(true),
  data: z.union([
    z.object({ empty: z.literal(true) }),
    z.object({ emergencyStop: z.literal(true) }),
    z.object({ success: z.literal(true) }),
    z.object({ skipped: z.literal(true) }),
    z.object({ terminal: z.literal(true) }),
    z.object({ error: z.string().min(1) }),
  ]),
});

function schedulerClient(env: NodeJS.ProcessEnv) {
  const origin = new URL(env.OUTREACH_SCHEDULER_ORIGIN ?? "");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if (
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/" ||
    (origin.protocol !== "https:" && !(origin.protocol === "http:" && loopback))
  ) {
    throw new Error("invalid_outreach_scheduler_origin");
  }
  const secret = env.OUTREACH_SCHEDULER_SECRET?.trim();
  if (!secret) throw new Error("outreach_scheduler_secret_required");
  const timeout = z.coerce
    .number()
    .int()
    .positive()
    .max(300_000)
    .parse(env.OUTREACH_SCHEDULER_TIMEOUT_MS);
  const signal = AbortSignal.timeout(timeout);
  return async <T>(path: string, operation: string, schema: z.ZodType<{ data: T }>) => {
    const response = await fetch(new URL(path, origin), {
      method: "POST",
      redirect: "error",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: "{}",
      signal,
    });
    if (!response.ok) throw new Error(`outreach_${operation}_http_${response.status}`);
    const result = schema.safeParse(await response.json());
    if (!result.success) throw new Error(`outreach_${operation}_response_invalid`);
    return result.data.data;
  };
}

/** One wake-up. The host decides when to invoke it; PostgreSQL decides what is due. */
export async function dispatchOutreachTick(env: NodeJS.ProcessEnv) {
  return schedulerClient(env)("/api/internal/outreach/dispatcher/tick", "dispatch", reply);
}

export async function runOutreachCycle(env: NodeJS.ProcessEnv) {
  const maxMessages = z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .parse(env.OUTREACH_SCHEDULER_MAX_MESSAGES);
  const post = schedulerClient(env);
  const dispatch = await post("/api/internal/outreach/dispatcher/tick", "dispatch", reply);
  let messagesHandled = 0;
  let workerFailures = 0;
  const summary = (stop: string) => ({ ...dispatch, messagesHandled, workerFailures, stop });
  if (dispatch.emergencyStop) return summary("emergency_stop");

  // Recover already queued work even when this tick did not admit any new runs.
  while (messagesHandled < maxMessages) {
    const result = await post("/api/internal/outreach/worker/process-next", "worker", workerReply);
    if ("empty" in result) return summary("queue_empty");
    if ("emergencyStop" in result) {
      return { ...summary("emergency_stop"), emergencyStop: true };
    }
    messagesHandled++;
    if ("error" in result || "terminal" in result) workerFailures++;
  }
  return summary("batch_limit");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = process.argv.includes("--consume") ? runOutreachCycle : dispatchOutreachTick;
  run(process.env).then(
    (result) => console.log(JSON.stringify(result)),
    () => {
      console.error("Outreach scheduler invocation failed");
      process.exitCode = 1;
    },
  );
}
