import { pathToFileURL } from "node:url";
import { z } from "zod";

const reply = z.object({
  ok: z.literal(true),
  data: z.object({
    emergencyStop: z.boolean(),
    dispatchedCount: z.number().int().nonnegative(),
  }),
});

/** One wake-up. The host decides when to invoke it; PostgreSQL decides what is due. */
export async function dispatchOutreachTick(env: NodeJS.ProcessEnv) {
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
  const response = await fetch(new URL("/api/internal/outreach/dispatcher/tick", origin), {
    method: "POST",
    redirect: "error",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`outreach_dispatch_http_${response.status}`);
  const result = reply.safeParse(await response.json());
  if (!result.success) throw new Error("outreach_dispatch_response_invalid");
  return result.data.data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  dispatchOutreachTick(process.env).then(
    (result) => console.log(JSON.stringify(result)),
    () => {
      console.error("Outreach dispatcher tick failed");
      process.exitCode = 1;
    },
  );
}
