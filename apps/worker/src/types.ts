import { z } from "zod";

export const BlueprintStepSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("goto"), url: z.string().url() }),
  z.object({ kind: z.literal("fill"), selector: z.string().min(1), valueKey: z.string().min(1) }),
  z.object({ kind: z.literal("select"), selector: z.string().min(1), valueKey: z.string().min(1) }),
  z.object({
    kind: z.literal("check"),
    selector: z.string().min(1),
    checked: z.boolean().default(true),
  }),
  z.object({ kind: z.literal("click"), selector: z.string().min(1) }),
  z.object({
    kind: z.literal("waitFor"),
    selector: z.string().min(1),
    timeoutMs: z.number().int().positive().max(15_000).default(5_000),
  }),
  z.object({
    kind: z.literal("assertText"),
    selector: z.string().min(1),
    contains: z.string().min(1),
  }),
  z.object({ kind: z.literal("register"), selector: z.string().min(1) }),
  z.object({ kind: z.literal("emailCode"), selector: z.string().min(1) }),
  z.object({ kind: z.literal("confirm"), selector: z.string().min(1) }),
  z.object({ kind: z.literal("submit"), selector: z.string().min(1) }),
]);
export type BlueprintStep = z.infer<typeof BlueprintStepSchema>;
export const ApplicationPayloadSchema = z.object({
  queueItemId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  deadlineMs: z.number().int().positive().max(600_000).default(120_000),
  startUrl: z.string().url(),
  steps: z.array(BlueprintStepSchema).max(200),
  values: z.record(z.string(), z.string()),
  captchaEnabled: z.boolean().default(false),
});
export type ApplicationPayload = z.infer<typeof ApplicationPayloadSchema>;
