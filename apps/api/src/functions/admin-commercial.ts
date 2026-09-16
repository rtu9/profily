import { getPrisma } from "@app/db";
import { PlanVersionInputSchema } from "@app/domain";
import { encryptSecret } from "@app/integrations";
import { getEnv } from "@app/shared";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { parseBody, success, toError } from "../http.js";
import { dodo } from "../runtime.js";

const PlanState = z.enum(["enabled", "disabled", "coming_soon"]);
const CreatePlan = z
  .object({
    key: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9._-]*$/),
    audience: z.enum(["candidate", "recruiter"]),
    displayName: z.string().trim().min(1).max(160),
    description: z.string().trim().max(1200).optional(),
    state: PlanState.default("disabled"),
    isDefault: z.boolean().default(false),
    sortOrder: z.number().int().min(-10000).max(10000).default(0),
    version: PlanVersionInputSchema,
  })
  .superRefine((value, ctx) => {
    if (value.isDefault && value.version.billingMode !== "free")
      ctx.addIssue({ code: "custom", message: "The default fallback plan must be free" });
    if (value.isDefault && value.state !== "enabled")
      ctx.addIssue({ code: "custom", message: "The default fallback plan must be enabled" });
  });

type PlanSyncDescriptor = Pick<
  z.infer<typeof CreatePlan>,
  "key" | "displayName" | "description" | "state" | "version"
>;

async function markVersionReadyForSales(
  planVersionId: string,
  state: z.infer<typeof PlanState>,
  providerData: {
    externalProductId?: string;
    providerSyncStatus: string;
    providerSyncError?: string | null;
  },
) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    const current = await tx.planVersion.findUniqueOrThrow({ where: { id: planVersionId } });
    const now = new Date();
    const updated = await tx.planVersion.update({
      where: { id: planVersionId },
      data: {
        ...providerData,
        retiredAt: null,
        purchasableAt: state === "enabled" ? now : null,
      },
    });
    if (state === "enabled") {
      // A successful new version becomes the only version offered for new sales.
      // Historical subscriptions continue referencing their immutable version.
      await tx.planVersion.updateMany({
        where: { planId: current.planId, NOT: { id: current.id } },
        data: { purchasableAt: null, retiredAt: now },
      });
    }
    return updated;
  });
}

async function syncPlanVersion(planVersionId: string, input: PlanSyncDescriptor) {
  if (input.version.billingMode === "free") {
    return markVersionReadyForSales(planVersionId, input.state, {
      providerSyncStatus: "not_required",
      providerSyncError: null,
    });
  }
  try {
    const provider = await dodo();
    const created = await provider.createProduct({
      name: input.displayName,
      ...(input.description ? { description: input.description } : {}),
      billingMode: input.version.billingMode,
      amountMinor: input.version.amountMinor,
      currency: input.version.currency,
      interval: input.version.interval,
      intervalCount: input.version.intervalCount,
      trialPeriodDays: input.version.trialPeriodDays,
      metadata: { local_plan_key: input.key, local_plan_version_id: planVersionId },
    });
    return markVersionReadyForSales(planVersionId, input.state, {
      externalProductId: created.productId,
      providerSyncStatus: "synced",
      providerSyncError: null,
    });
  } catch (error) {
    // Do not retire the prior working version when a replacement fails to sync.
    return getPrisma().planVersion.update({
      where: { id: planVersionId },
      data: {
        providerSyncStatus: "error",
        providerSyncError:
          error instanceof Error ? error.message.slice(0, 1200) : "unknown_sync_error",
        purchasableAt: null,
      },
    });
  }
}

app.http("admin-plan-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/commercial/plans",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "commercial.manage");
      return success(
        await getPrisma().planDefinition.findMany({
          include: { versions: { orderBy: { version: "desc" } } },
          orderBy: [{ audience: "asc" }, { sortOrder: "asc" }],
        }),
      );
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-plan-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/commercial/plans",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const input = await parseBody(request, CreatePlan);
      const created = await getPrisma().$transaction(async (tx) => {
        if (input.isDefault)
          await tx.planDefinition.updateMany({
            where: { audience: input.audience, isDefault: true },
            data: { isDefault: false },
          });
        const plan = await tx.planDefinition.create({
          data: {
            key: input.key,
            audience: input.audience,
            displayName: input.displayName,
            description: input.description ?? null,
            state: input.state,
            isDefault: input.isDefault,
            sortOrder: input.sortOrder,
          },
        });
        const version = await tx.planVersion.create({
          data: {
            planId: plan.id,
            version: 1,
            billingMode: input.version.billingMode,
            amountMinor: input.version.amountMinor,
            currency: input.version.currency,
            intervalUnit: input.version.interval,
            intervalCount: input.version.intervalCount,
            trialPeriodDays: input.version.trialPeriodDays,
            accessDurationDays: input.version.accessDurationDays,
            entitlementsText: JSON.stringify(input.version.entitlements),
            providerSyncStatus: input.version.billingMode === "free" ? "not_required" : "pending",
          },
        });
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "commercial.plan.create",
            entityType: "PlanDefinition",
            entityId: plan.id,
            metadataText: JSON.stringify({ key: input.key, version: 1 }),
          },
        });
        return { plan, version };
      });
      const version = await syncPlanVersion(created.version.id, input);
      return success({ plan: created.plan, version }, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

const CreatePlanVersion = z.object({ version: PlanVersionInputSchema });

app.http("admin-plan-version-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/commercial/plans/{planId}/versions",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const planId = z.string().min(1).parse(request.params.planId);
      const input = await parseBody(request, CreatePlanVersion);
      const prisma = getPrisma();
      const created = await prisma.$transaction(async (tx) => {
        const plan = await tx.planDefinition.findUniqueOrThrow({ where: { id: planId } });
        if (plan.isDefault && input.version.billingMode !== "free")
          throw new Error("default_plan_versions_must_be_free");
        const latest = await tx.planVersion.findFirst({
          where: { planId },
          orderBy: { version: "desc" },
          select: { version: true },
        });
        const nextVersion = (latest?.version ?? 0) + 1;
        const version = await tx.planVersion.create({
          data: {
            planId,
            version: nextVersion,
            billingMode: input.version.billingMode,
            amountMinor: input.version.amountMinor,
            currency: input.version.currency,
            intervalUnit: input.version.interval,
            intervalCount: input.version.intervalCount,
            trialPeriodDays: input.version.trialPeriodDays,
            accessDurationDays: input.version.accessDurationDays,
            entitlementsText: JSON.stringify(input.version.entitlements),
            providerSyncStatus: input.version.billingMode === "free" ? "not_required" : "pending",
          },
        });
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "commercial.plan.version.create",
            entityType: "PlanVersion",
            entityId: version.id,
            metadataText: JSON.stringify({ planId, version: nextVersion }),
          },
        });
        return { plan, version };
      });
      const version = await syncPlanVersion(created.version.id, {
        key: created.plan.key,
        displayName: created.plan.displayName,
        description: created.plan.description ?? undefined,
        state: PlanState.parse(created.plan.state),
        version: input.version,
      });
      return success({ plan: created.plan, version }, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-plan-version-sync", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/commercial/plans/{planId}/versions/{versionId}/sync",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const planId = z.string().min(1).parse(request.params.planId);
      const versionId = z.string().min(1).parse(request.params.versionId);
      const prisma = getPrisma();
      const plan = await prisma.planDefinition.findUniqueOrThrow({
        where: { id: planId },
        include: { versions: { orderBy: { version: "desc" } } },
      });
      const version = plan.versions.find((item) => item.id === versionId);
      if (!version) throw new Error("plan_version_not_found");
      if (plan.versions[0]?.id !== versionId)
        throw new Error("only_latest_plan_version_can_be_synced_for_new_sales");
      if (version.providerSyncStatus === "synced" && version.externalProductId)
        return success(version);
      const parsed = PlanVersionInputSchema.parse({
        billingMode: version.billingMode,
        amountMinor: version.amountMinor,
        currency: version.currency,
        interval: version.intervalUnit,
        intervalCount: version.intervalCount,
        trialPeriodDays: version.trialPeriodDays,
        accessDurationDays: version.accessDurationDays,
        entitlements: JSON.parse(version.entitlementsText),
      });
      await prisma.planVersion.update({
        where: { id: versionId },
        data: {
          providerSyncStatus: parsed.billingMode === "free" ? "not_required" : "pending",
          providerSyncError: null,
        },
      });
      const synced = await syncPlanVersion(versionId, {
        key: plan.key,
        displayName: plan.displayName,
        description: plan.description ?? undefined,
        state: PlanState.parse(plan.state),
        version: parsed,
      });
      await prisma.auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "commercial.plan.version.sync",
          entityType: "PlanVersion",
          entityId: versionId,
          metadataText: JSON.stringify({ result: synced.providerSyncStatus }),
        },
      });
      return success(synced);
    } catch (error) {
      return toError(error);
    }
  },
});

const UpdatePlan = z
  .object({
    state: PlanState.optional(),
    isDefault: z.boolean().optional(),
    displayName: z.string().trim().min(1).max(160).optional(),
    description: z.union([z.string().trim().max(1200), z.null()]).optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "At least one plan property is required",
  });

app.http("admin-plan-update", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "admin/commercial/plans/{planId}",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const planId = z.string().min(1).parse(request.params.planId);
      const input = await parseBody(request, UpdatePlan);
      const prisma = getPrisma();
      const updated = await prisma.$transaction(async (tx) => {
        const current = await tx.planDefinition.findUniqueOrThrow({ where: { id: planId } });
        const effectiveDefault = input.isDefault ?? current.isDefault;
        const effectiveState = input.state ?? PlanState.parse(current.state);
        if (effectiveDefault) {
          if (effectiveState !== "enabled") throw new Error("default_plan_must_be_enabled");
          const latestVersion = await tx.planVersion.findFirst({
            where: { planId },
            orderBy: { version: "desc" },
            select: { billingMode: true },
          });
          if (latestVersion?.billingMode !== "free") throw new Error("default_plan_must_be_free");
        }
        if (input.isDefault === true)
          await tx.planDefinition.updateMany({
            where: { audience: current.audience, isDefault: true, NOT: { id: planId } },
            data: { isDefault: false },
          });
        const plan = await tx.planDefinition.update({
          where: { id: planId },
          data: {
            ...(input.state === undefined ? {} : { state: input.state }),
            ...(input.isDefault === undefined ? {} : { isDefault: input.isDefault }),
            ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
            ...(input.description === undefined ? {} : { description: input.description || null }),
            ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
          },
        });
        if (input.state !== undefined) {
          await tx.planVersion.updateMany({ where: { planId }, data: { purchasableAt: null } });
          if (input.state === "enabled") {
            // If a newer version failed Dodo sync, keep selling the newest prior
            // ready, non-retired version until the replacement synchronizes.
            const ready = await tx.planVersion.findFirst({
              where: {
                planId,
                retiredAt: null,
                OR: [
                  { billingMode: "free" },
                  {
                    provider: "dodo",
                    providerSyncStatus: "synced",
                    externalProductId: { not: null },
                  },
                ],
              },
              orderBy: { version: "desc" },
            });
            if (ready)
              await tx.planVersion.update({
                where: { id: ready.id },
                data: { purchasableAt: new Date() },
              });
          }
        }
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "commercial.plan.update",
            entityType: "PlanDefinition",
            entityId: planId,
            metadataText: JSON.stringify(input),
          },
        });
        return plan;
      });
      return success(updated);
    } catch (error) {
      return toError(error);
    }
  },
});

const DodoConfig = z.object({
  apiKey: z.string().trim().min(1),
  webhookKey: z.string().trim().min(1),
  environment: z.enum(["test_mode", "live_mode"]),
  enabled: z.boolean().default(true),
});

app.http("admin-dodo-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/integrations/dodo",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "integrations.manage");
      const record = await getPrisma().integrationCredential.findUnique({
        where: { provider: "dodo" },
      });
      if (!record)
        return success({
          configured: false,
          enabled: false,
          environment: null,
          status: "not_configured",
        });
      const settings = z
        .object({ environment: z.enum(["test_mode", "live_mode"]) })
        .parse(JSON.parse(record.settingsText));
      return success({
        configured: true,
        enabled: record.enabled,
        environment: settings.environment,
        status: record.status,
        lastValidatedAt: record.lastValidatedAt,
        lastValidationError: record.lastValidationError,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-dodo-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/integrations/dodo",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "integrations.manage");
      const input = await parseBody(request, DodoConfig);
      const encryptedSecretsText = encryptSecret(
        JSON.stringify({ apiKey: input.apiKey, webhookKey: input.webhookKey }),
        getEnv("DATA_ENCRYPTION_KEY"),
      );
      const record = await getPrisma().integrationCredential.upsert({
        where: { provider: "dodo" },
        update: {
          encryptedSecretsText,
          settingsText: JSON.stringify({ environment: input.environment }),
          enabled: input.enabled,
          status: "configured",
          lastValidationError: null,
          updatedByIdentityId: actor.identityId,
        },
        create: {
          provider: "dodo",
          encryptedSecretsText,
          settingsText: JSON.stringify({ environment: input.environment }),
          enabled: input.enabled,
          status: "configured",
          updatedByIdentityId: actor.identityId,
        },
      });
      await getPrisma().auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "integration.dodo.configure",
          entityType: "IntegrationCredential",
          entityId: record.id,
          metadataText: JSON.stringify({ environment: input.environment, enabled: input.enabled }),
        },
      });
      return success({
        configured: true,
        enabled: record.enabled,
        environment: input.environment,
        status: record.status,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

const VerificationBillingConfig = z
  .object({
    collectionApprovalConfirmed: z.boolean(),
    collectionApprovalEvidenceReference: z.string().trim().max(1200).optional(),
    disbursementApprovalConfirmed: z.boolean(),
    disbursementApprovalEvidenceReference: z.string().trim().max(1200).optional(),
    dynamicProductId: z.string().trim().max(255).optional(),
    minAmountMinor: z.number().int().nonnegative().optional(),
    maxAmountMinor: z.number().int().positive().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.collectionApprovalConfirmed && !value.collectionApprovalEvidenceReference)
      ctx.addIssue({
        code: "custom",
        message: "Dodo BGV collection approval evidence/reference is required",
      });
    if (value.collectionApprovalConfirmed && !value.dynamicProductId)
      ctx.addIssue({
        code: "custom",
        message: "A Dodo one-time dynamic-pricing product ID is required for BGV checkout",
      });
    if (value.disbursementApprovalConfirmed && !value.disbursementApprovalEvidenceReference)
      ctx.addIssue({
        code: "custom",
        message: "Dodo provider-disbursement approval evidence/reference is required",
      });
    if (
      value.minAmountMinor !== undefined &&
      value.maxAmountMinor !== undefined &&
      value.minAmountMinor > value.maxAmountMinor
    )
      ctx.addIssue({ code: "custom", message: "Minimum amount cannot exceed maximum amount" });
  });

app.http("admin-dodo-verification-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/integrations/dodo/verification",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "integrations.manage");
      const prisma = getPrisma();
      const [collection, disbursement, settings] = await Promise.all([
        prisma.paymentCapabilityApproval.findUnique({
          where: {
            provider_capability: {
              provider: "dodo",
              capability: "verification_marketplace_collection",
            },
          },
        }),
        prisma.paymentCapabilityApproval.findUnique({
          where: {
            provider_capability: {
              provider: "dodo",
              capability: "verification_provider_disbursement",
            },
          },
        }),
        prisma.appSetting.findMany({
          where: {
            key: {
              in: [
                "payments.dodo.verification.dynamicProductId",
                "payments.dodo.verification.minAmountMinor",
                "payments.dodo.verification.maxAmountMinor",
              ],
            },
          },
        }),
      ]);
      const byKey = new Map(settings.map((setting) => [setting.key, setting.valueText]));
      return success({
        collection: {
          status: collection?.status ?? "not_requested",
          evidenceReference: collection?.evidenceReference ?? null,
          approvedAt: collection?.approvedAt ?? null,
        },
        disbursement: {
          status: disbursement?.status ?? "not_requested",
          evidenceReference: disbursement?.evidenceReference ?? null,
          approvedAt: disbursement?.approvedAt ?? null,
          publicApiAvailable: false,
        },
        dynamicProductId: byKey.get("payments.dodo.verification.dynamicProductId") || null,
        minAmountMinor: Number(byKey.get("payments.dodo.verification.minAmountMinor") || 0),
        maxAmountMinor: byKey.get("payments.dodo.verification.maxAmountMinor")
          ? Number(byKey.get("payments.dodo.verification.maxAmountMinor"))
          : null,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-dodo-verification-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/integrations/dodo/verification",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "integrations.manage");
      const input = await parseBody(request, VerificationBillingConfig);
      const prisma = getPrisma();
      await prisma.$transaction(async (tx) => {
        for (const capability of [
          {
            key: "verification_marketplace_collection",
            approved: input.collectionApprovalConfirmed,
            evidence: input.collectionApprovalEvidenceReference,
          },
          {
            key: "verification_provider_disbursement",
            approved: input.disbursementApprovalConfirmed,
            evidence: input.disbursementApprovalEvidenceReference,
          },
        ]) {
          await tx.paymentCapabilityApproval.upsert({
            where: { provider_capability: { provider: "dodo", capability: capability.key } },
            update: {
              status: capability.approved ? "approved" : "disabled",
              evidenceReference: capability.evidence ?? null,
              approvedAt: capability.approved ? new Date() : null,
              updatedByIdentityId: actor.identityId,
            },
            create: {
              provider: "dodo",
              capability: capability.key,
              status: capability.approved ? "approved" : "disabled",
              evidenceReference: capability.evidence ?? null,
              approvedAt: capability.approved ? new Date() : null,
              updatedByIdentityId: actor.identityId,
            },
          });
        }
        for (const [key, value, type] of [
          ["payments.dodo.verification.dynamicProductId", input.dynamicProductId ?? "", "string"],
          [
            "payments.dodo.verification.minAmountMinor",
            String(input.minAmountMinor ?? 0),
            "number",
          ],
          [
            "payments.dodo.verification.maxAmountMinor",
            input.maxAmountMinor === undefined ? "" : String(input.maxAmountMinor),
            "number_optional",
          ],
        ] as const) {
          await tx.appSetting.upsert({
            where: { key },
            update: { valueText: value, valueType: type, updatedByIdentityId: actor.identityId },
            create: {
              key,
              valueText: value,
              valueType: type,
              updatedByIdentityId: actor.identityId,
            },
          });
        }
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "integration.dodo.verification.configure",
            entityType: "PaymentCapabilityApproval",
            metadataText: JSON.stringify({
              collectionApprovalConfirmed: input.collectionApprovalConfirmed,
              disbursementApprovalConfirmed: input.disbursementApprovalConfirmed,
              dynamicProductConfigured: Boolean(input.dynamicProductId),
            }),
          },
        });
      });
      return success({
        saved: true,
        chargingEnabled: input.collectionApprovalConfirmed,
        providerDisbursementApproved: input.disbursementApprovalConfirmed,
        providerDisbursementPublicApiAvailable: false,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

const CouponInput = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(16)
      .transform((value) => value.toUpperCase())
      .refine((value) => /^[A-Z0-9_-]+$/.test(value), "Use A-Z, 0-9, underscore or hyphen"),
    audience: z.enum(["candidate", "recruiter"]),
    planId: z.string().min(1).optional(),
    planVersionId: z.string().min(1).optional(),
    percentageBps: z.number().int().min(1).max(10000),
    validFrom: z.string().datetime().optional(),
    validUntil: z.string().datetime().optional(),
    maxRedemptions: z.number().int().positive().optional(),
    perIdentityLimit: z.number().int().positive().max(100).default(1),
    subscriptionCycles: z.number().int().positive().max(120).optional(),
    preserveOnPlanChange: z.boolean().default(false),
    enabled: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (
      value.validFrom &&
      value.validUntil &&
      new Date(value.validFrom) >= new Date(value.validUntil)
    )
      ctx.addIssue({ code: "custom", message: "Coupon start must be before expiry" });
    if (value.maxRedemptions !== undefined && value.perIdentityLimit > value.maxRedemptions)
      ctx.addIssue({ code: "custom", message: "Per-user limit cannot exceed total uses" });
  });

async function validateCouponScope(input: z.infer<typeof CouponInput>) {
  const prisma = getPrisma();
  if (input.planVersionId) {
    const version = await prisma.planVersion.findUniqueOrThrow({
      where: { id: input.planVersionId },
      include: { plan: true },
    });
    if (version.plan.audience !== input.audience) throw new Error("coupon_plan_audience_mismatch");
    if (input.planId && input.planId !== version.planId)
      throw new Error("coupon_plan_scope_mismatch");
    return { restrictedToProductIds: version.externalProductId ? [version.externalProductId] : [] };
  }
  if (input.planId) {
    const plan = await prisma.planDefinition.findUniqueOrThrow({ where: { id: input.planId } });
    if (plan.audience !== input.audience) throw new Error("coupon_plan_audience_mismatch");
  }
  // Plan-family and audience restrictions are additionally enforced server-side
  // at checkout. Only a version-specific coupon can be safely pinned to a Dodo
  // product ID without making future plan versions unexpectedly ineligible.
  return { restrictedToProductIds: [] as string[] };
}

async function syncCoupon(couponId: string) {
  const prisma = getPrisma();
  const coupon = await prisma.couponDefinition.findUniqueOrThrow({ where: { id: couponId } });
  const scope = await validateCouponScope({
    code: coupon.code,
    audience: z.enum(["candidate", "recruiter"]).parse(coupon.audience),
    planId: coupon.planId ?? undefined,
    planVersionId: coupon.planVersionId ?? undefined,
    percentageBps: Number(coupon.effectValueText),
    validFrom: coupon.validFrom?.toISOString(),
    validUntil: coupon.validUntil?.toISOString(),
    maxRedemptions: coupon.maxRedemptions ?? undefined,
    perIdentityLimit: coupon.perIdentityLimit,
    subscriptionCycles: coupon.subscriptionCycles ?? undefined,
    preserveOnPlanChange: coupon.preserveOnPlanChange,
    enabled: coupon.enabled,
  });
  try {
    const provider = await dodo();
    const result = await provider.createPercentageDiscount({
      code: coupon.code,
      percentageBps: Number(coupon.effectValueText),
      startsAt: coupon.validFrom,
      expiresAt: coupon.validUntil,
      usageLimit: coupon.maxRedemptions,
      perCustomerUsageLimit: coupon.perIdentityLimit,
      subscriptionCycles: coupon.subscriptionCycles,
      restrictedToProductIds: scope.restrictedToProductIds,
      preserveOnPlanChange: coupon.preserveOnPlanChange,
      metadata: {
        local_coupon_id: coupon.id,
        audience: coupon.audience,
        ...(coupon.planId ? { local_plan_id: coupon.planId } : {}),
        ...(coupon.planVersionId ? { local_plan_version_id: coupon.planVersionId } : {}),
      },
    });
    return prisma.couponDefinition.update({
      where: { id: coupon.id },
      data: {
        providerDiscountId: result.discountId,
        providerSyncStatus: "synced",
        providerSyncError: null,
      },
    });
  } catch (error) {
    return prisma.couponDefinition.update({
      where: { id: coupon.id },
      data: {
        providerSyncStatus: "error",
        providerSyncError:
          error instanceof Error ? error.message.slice(0, 1200) : "dodo_coupon_sync_failed",
        enabled: false,
      },
    });
  }
}

app.http("admin-coupons-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/coupons",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "commercial.manage");
      return success(
        await getPrisma().couponDefinition.findMany({ orderBy: { createdAt: "desc" } }),
      );
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-coupons-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/coupons",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const input = await parseBody(request, CouponInput);
      await validateCouponScope(input);
      const coupon = await getPrisma().couponDefinition.create({
        data: {
          code: input.code,
          audience: input.audience,
          planId: input.planId ?? null,
          planVersionId: input.planVersionId ?? null,
          effectType: "percentage",
          effectValueText: String(input.percentageBps),
          validFrom: input.validFrom ? new Date(input.validFrom) : null,
          validUntil: input.validUntil ? new Date(input.validUntil) : null,
          maxRedemptions: input.maxRedemptions ?? null,
          perIdentityLimit: input.perIdentityLimit,
          subscriptionCycles: input.subscriptionCycles ?? null,
          preserveOnPlanChange: input.preserveOnPlanChange,
          enabled: input.enabled,
          providerSyncStatus: "pending",
        },
      });
      const synced = await syncCoupon(coupon.id);
      await getPrisma().auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "commercial.coupon.create",
          entityType: "CouponDefinition",
          entityId: coupon.id,
          metadataText: JSON.stringify({
            code: input.code,
            audience: input.audience,
            percentageBps: input.percentageBps,
            providerSyncStatus: synced.providerSyncStatus,
          }),
        },
      });
      return success(synced, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-coupons-toggle", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "admin/coupons/{couponId}",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const couponId = z.string().min(1).parse(request.params.couponId);
      const body = await parseBody(request, z.object({ enabled: z.boolean() }));
      const current = await getPrisma().couponDefinition.findUniqueOrThrow({
        where: { id: couponId },
      });
      if (body.enabled && current.providerSyncStatus !== "synced")
        throw new Error("coupon_provider_not_synced");
      const updated = await getPrisma().couponDefinition.update({
        where: { id: couponId },
        data: { enabled: body.enabled },
      });
      await getPrisma().auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "commercial.coupon.toggle",
          entityType: "CouponDefinition",
          entityId: couponId,
          metadataText: JSON.stringify(body),
        },
      });
      return success(updated);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-coupons-resync", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/coupons/{couponId}/sync",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "commercial.manage");
      const couponId = z.string().min(1).parse(request.params.couponId);
      const current = await getPrisma().couponDefinition.findUniqueOrThrow({
        where: { id: couponId },
      });
      if (current.providerDiscountId)
        throw new Error("coupon_already_synced_create_new_code_for_term_changes");
      const synced = await syncCoupon(couponId);
      await getPrisma().auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "commercial.coupon.sync",
          entityType: "CouponDefinition",
          entityId: couponId,
          metadataText: JSON.stringify({ providerSyncStatus: synced.providerSyncStatus }),
        },
      });
      return success(synced);
    } catch (error) {
      return toError(error);
    }
  },
});
