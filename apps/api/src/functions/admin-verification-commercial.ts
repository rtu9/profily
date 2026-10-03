import { getDatabase } from "@app/db";
import { CommissionPolicyBaseSchema } from "@app/domain";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { parseBody, success, toError } from "../http.js";

const PolicyCreate = CommissionPolicyBaseSchema.extend({
  key: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9][a-z0-9._-]*$/),
  currency: z
    .string()
    .trim()
    .length(3)
    .transform((value) => value.toUpperCase())
    .nullable()
    .default(null),
  effectiveFrom: z.coerce.date().default(() => new Date()),
  effectiveUntil: z.coerce.date().nullable().default(null),
  enabled: z.boolean().default(true),
}).superRefine((value, ctx) => {
  if (value.effectiveUntil && value.effectiveUntil <= value.effectiveFrom)
    ctx.addIssue({ code: "custom", message: "effectiveUntil must be after effectiveFrom" });
});

const PolicyPatch = z
  .object({
    enabled: z.boolean().optional(),
    effectiveUntil: z.coerce.date().nullable().optional(),
  })
  .refine((value) => value.enabled !== undefined || value.effectiveUntil !== undefined, {
    message: "At least one property is required",
  });

const Settings = z.object({
  quoteTtlMinutes: z.number().int().min(5).max(1440),
  requesterCanSetDeadline: z.boolean(),
  defaultDeadlineHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .nullable(),
  refundOnDeadlineMiss: z.boolean(),
});

app.http("admin-verification-commission-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/verification/commission-policies",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "verification.policy");
      return success(
        await getDatabase().verificationCommissionPolicy.findMany({
          orderBy: [{ currency: "asc" }, { effectiveFrom: "desc" }],
        }),
      );
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verification-commission-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/verification/commission-policies",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.policy");
      const input = await parseBody(request, PolicyCreate);
      const database = getDatabase();
      const created = await database.$transaction(async (tx) => {
        // Policies are versioned rather than edited in place. Close currently
        // active policies for the same currency scope at the new start time so
        // quote selection is deterministic and old quotes remain immutable.
        if (input.enabled) {
          await tx.verificationCommissionPolicy.updateMany({
            where: {
              enabled: true,
              currency: input.currency,
              effectiveFrom: { lt: input.effectiveFrom },
              OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: input.effectiveFrom } }],
            },
            data: { effectiveUntil: input.effectiveFrom },
          });
        }
        const policy = await tx.verificationCommissionPolicy.create({ data: input });
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "verification.commission_policy.create",
            entityType: "VerificationCommissionPolicy",
            entityId: policy.id,
            metadataText: JSON.stringify({
              key: policy.key,
              currency: policy.currency,
              percentageBps: policy.percentageBps,
              fixedMinor: policy.fixedMinor,
            }),
          },
        });
        return policy;
      });
      return success(created, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verification-commission-update", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "admin/verification/commission-policies/{policyId}",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.policy");
      const policyId = z.string().min(1).parse(request.params.policyId);
      const input = await parseBody(request, PolicyPatch);
      const database = getDatabase();
      const current = await database.verificationCommissionPolicy.findUniqueOrThrow({
        where: { id: policyId },
      });
      if (input.effectiveUntil && input.effectiveUntil <= current.effectiveFrom)
        throw new Error("commission_policy_end_before_start");
      const policy = await database.verificationCommissionPolicy.update({
        where: { id: policyId },
        data: {
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.effectiveUntil !== undefined ? { effectiveUntil: input.effectiveUntil } : {}),
        },
      });
      await database.auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "verification.commission_policy.update",
          entityType: "VerificationCommissionPolicy",
          entityId: policyId,
          metadataText: JSON.stringify(input),
        },
      });
      return success(policy);
    } catch (error) {
      return toError(error);
    }
  },
});

async function readSetting(key: string): Promise<string | null> {
  return (await getDatabase().appSetting.findUnique({ where: { key } }))?.valueText ?? null;
}

app.http("admin-verification-commercial-settings-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/verification/commercial-settings",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "verification.policy");
      const [ttl, deadlineAllowed, defaultDeadline, refundOnMiss] = await Promise.all([
        readSetting("verification.quoteTtlMinutes"),
        readSetting("verification.requesterCanSetDeadline"),
        readSetting("verification.defaultDeadlineHours"),
        readSetting("verification.refundOnDeadlineMiss"),
      ]);
      return success({
        quoteTtlMinutes: Number(ttl || 30),
        requesterCanSetDeadline: deadlineAllowed === "true",
        defaultDeadlineHours: defaultDeadline ? Number(defaultDeadline) : null,
        refundOnDeadlineMiss: refundOnMiss !== "false",
      });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verification-commercial-settings-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/verification/commercial-settings",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.policy");
      const input = await parseBody(request, Settings);
      const database = getDatabase();
      await database.$transaction(async (tx) => {
        for (const [key, value, valueType] of [
          ["verification.quoteTtlMinutes", String(input.quoteTtlMinutes), "number"],
          [
            "verification.requesterCanSetDeadline",
            String(input.requesterCanSetDeadline),
            "boolean",
          ],
          [
            "verification.defaultDeadlineHours",
            input.defaultDeadlineHours === null ? "" : String(input.defaultDeadlineHours),
            "number_optional",
          ],
          ["verification.refundOnDeadlineMiss", String(input.refundOnDeadlineMiss), "boolean"],
        ] as const) {
          await tx.appSetting.upsert({
            where: { key },
            update: { valueText: value, valueType, updatedByIdentityId: actor.identityId },
            create: { key, valueText: value, valueType, updatedByIdentityId: actor.identityId },
          });
        }
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "verification.commercial_settings.update",
            entityType: "AppSetting",
            metadataText: JSON.stringify(input),
          },
        });
      });
      return success(input);
    } catch (error) {
      return toError(error);
    }
  },
});
