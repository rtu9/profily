import { getDatabase } from "@app/db";
import { PlanVersionInputSchema } from "@app/domain";
import { encryptSecret } from "@app/integrations";
import { getEnv } from "@app/shared";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { app } from "../floci-app.js";
import { parseBody, success, toError } from "../http.js";
import { razorpay } from "../runtime.js";

const PlanState = z.enum(["enabled", "disabled", "coming_soon"]);

function providerReadyForPlanVersion(version: {
  billingMode: string;
  provider: string;
  providerSyncStatus: string;
  externalProductId: string | null;
}): boolean {
  if (version.billingMode === "free") return true;
  if (version.provider !== "razorpay") return false;
  if (version.billingMode === "one_time") return version.providerSyncStatus === "not_required";
  return (
    version.billingMode === "recurring" &&
    version.providerSyncStatus === "synced" &&
    Boolean(version.externalProductId)
  );
}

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
      ctx.addIssue({ code: "custom", message: "The default plan must be free" });
    if (value.isDefault && value.state !== "enabled")
      ctx.addIssue({ code: "custom", message: "The default plan must be enabled" });
  });

type PlanSyncDescriptor = Pick<
  z.infer<typeof CreatePlan>,
  "key" | "displayName" | "description" | "state" | "version"
>;

async function markVersionReadyForSales(
  planVersionId: string,
  state: z.infer<typeof PlanState>,
  providerData: {
    externalProductId?: string | null;
    providerSyncStatus: string;
    providerSyncError?: string | null;
  },
) {
  const database = getDatabase();
  return database.$transaction(async (tx) => {
    const current = await tx.planVersion.findUniqueOrThrow({ where: { id: planVersionId } });
    const now = new Date();
    const updated = await tx.planVersion.update({
      where: { id: planVersionId },
      data: {
        provider: "razorpay",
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

async function markVersionSyncError(planVersionId: string): Promise<void> {
  await getDatabase().planVersion.update({
    where: { id: planVersionId },
    data: {
      provider: "razorpay",
      providerSyncStatus: "error",
      providerSyncError: "provider_sync_failed",
      purchasableAt: null,
    },
  });
}

async function syncPlanVersion(planVersionId: string, input: PlanSyncDescriptor) {
  if (input.version.billingMode === "recurring") {
    if (!input.version.interval || !input.version.intervalCount)
      throw new Error("recurring_plan_requires_interval");
    let remotePlan: { productId: string };
    try {
      const provider = await razorpay();
      remotePlan = await provider.createRecurringPlan({
        name: input.displayName,
        description: input.description ?? null,
        amountMinor: input.version.amountMinor,
        currency: input.version.currency,
        interval: input.version.interval,
        intervalCount: input.version.intervalCount,
        metadata: { planKey: input.key, planVersionId },
      });
    } catch {
      await markVersionSyncError(planVersionId);
      throw new Error("provider_sync_failed");
    }
    return markVersionReadyForSales(planVersionId, input.state, {
      externalProductId: remotePlan.productId,
      providerSyncStatus: "synced",
      providerSyncError: null,
    });
  }

  // One-time Razorpay payment links are amount-based. Pricing and version
  // activation remain application-owned, so no remote product is needed.
  return markVersionReadyForSales(planVersionId, input.state, {
    externalProductId: null,
    providerSyncStatus: "not_required",
    providerSyncError: null,
  });
}

app.http("admin-plan-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/commercial/plans",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "commercial.manage");
      return success(
        await getDatabase().planDefinition.findMany({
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
      const created = await getDatabase().$transaction(async (tx) => {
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
            provider: "razorpay",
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
      const database = getDatabase();
      const created = await database.$transaction(async (tx) => {
        const plan = await tx.planDefinition.findUniqueOrThrow({ where: { id: planId } });
        const now = new Date();
        // A new version is an explicit replacement candidate. If provider
        // synchronization fails, stop new sales rather than silently selling
        // an older price.
        await tx.planVersion.updateMany({
          where: { planId, purchasableAt: { not: null }, retiredAt: null },
          data: { purchasableAt: null, retiredAt: now },
        });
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
            provider: "razorpay",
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
      const database = getDatabase();
      const plan = await database.planDefinition.findUniqueOrThrow({
        where: { id: planId },
        include: { versions: { orderBy: { version: "desc" } } },
      });
      const version = plan.versions.find((item: Record<string, unknown>) => item.id === versionId);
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
      await database.planVersion.update({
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
      await database.auditLog.create({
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
      const database = getDatabase();
      const updated = await database.$transaction(async (tx) => {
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
            const latest = await tx.planVersion.findFirst({
              where: { planId },
              orderBy: { version: "desc" },
            });
            if (
              latest &&
              providerReadyForPlanVersion({
                billingMode: String(latest.billingMode),
                provider: String(latest.provider),
                providerSyncStatus: String(latest.providerSyncStatus),
                externalProductId:
                  typeof latest.externalProductId === "string" ? latest.externalProductId : null,
              }) &&
              !latest.retiredAt
            )
              await tx.planVersion.update({
                where: { id: latest.id },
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

const RazorpayConfig = z.object({
  keyId: z.string().trim().min(1),
  keySecret: z.string().trim().min(1),
  webhookSecret: z.string().trim().min(1),
  enabled: z.boolean().default(true),
});

app.http("admin-razorpay-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/integrations/razorpay",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "integrations.manage");
      const record = await getDatabase().integrationCredential.findUnique({
        where: { provider: "razorpay" },
      });
      if (!record)
        return success({
          configured: false,
          enabled: false,
          status: "not_configured",
        });
      return success({
        configured: true,
        enabled: record.enabled,
        status: record.status,
        lastValidatedAt: record.lastValidatedAt,
        lastValidationError: record.lastValidationError,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-razorpay-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/integrations/razorpay",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "integrations.manage");
      const input = await parseBody(request, RazorpayConfig);
      const encryptedSecretsText = encryptSecret(
        JSON.stringify({
          keyId: input.keyId,
          keySecret: input.keySecret,
          webhookSecret: input.webhookSecret,
        }),
        getEnv("DATA_ENCRYPTION_KEY"),
      );
      const record = await getDatabase().integrationCredential.upsert({
        where: { provider: "razorpay" },
        update: {
          encryptedSecretsText,
          settingsText: JSON.stringify({}),
          enabled: input.enabled,
          status: "configured",
          lastValidationError: null,
          updatedByIdentityId: actor.identityId,
        },
        create: {
          provider: "razorpay",
          encryptedSecretsText,
          settingsText: JSON.stringify({}),
          enabled: input.enabled,
          status: "configured",
          updatedByIdentityId: actor.identityId,
        },
      });
      await getDatabase().auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "integration.razorpay.configure",
          entityType: "IntegrationCredential",
          entityId: record.id,
          metadataText: JSON.stringify({ enabled: input.enabled }),
        },
      });
      return success({
        configured: true,
        enabled: record.enabled,
        status: record.status,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

const RazorpayXConfig = z.object({
  keyId: z.string().trim().min(1),
  keySecret: z.string().trim().min(1),
  webhookSecret: z.string().trim().min(1),
  accountNumber: z.string().trim().min(1),
  enabled: z.boolean().default(true),
});

app.http("admin-razorpayx-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/integrations/razorpayx",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "integrations.manage");
      const record = await getDatabase().integrationCredential.findUnique({
        where: { provider: "razorpayx" },
      });
      return success(
        record
          ? {
              configured: true,
              enabled: record.enabled,
              status: record.status,
              lastValidatedAt: record.lastValidatedAt,
              lastValidationError: record.lastValidationError,
            }
          : { configured: false, enabled: false, status: "not_configured" },
      );
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-razorpayx-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/integrations/razorpayx",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "integrations.manage");
      const input = await parseBody(request, RazorpayXConfig);
      const encryptedSecretsText = encryptSecret(
        JSON.stringify({
          keyId: input.keyId,
          keySecret: input.keySecret,
          webhookSecret: input.webhookSecret,
          accountNumber: input.accountNumber,
        }),
        getEnv("DATA_ENCRYPTION_KEY"),
      );
      const record = await getDatabase().integrationCredential.upsert({
        where: { provider: "razorpayx" },
        update: {
          encryptedSecretsText,
          settingsText: JSON.stringify({}),
          enabled: input.enabled,
          status: "configured",
          lastValidationError: null,
          updatedByIdentityId: actor.identityId,
        },
        create: {
          provider: "razorpayx",
          encryptedSecretsText,
          settingsText: JSON.stringify({}),
          enabled: input.enabled,
          status: "configured",
          updatedByIdentityId: actor.identityId,
        },
      });
      await getDatabase().auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "integration.razorpayx.configure",
          entityType: "IntegrationCredential",
          entityId: record.id,
          metadataText: JSON.stringify({ enabled: input.enabled }),
        },
      });
      return success({ configured: true, enabled: record.enabled, status: record.status });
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
    minAmountMinor: z.number().int().nonnegative().optional(),
    maxAmountMinor: z.number().int().positive().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.collectionApprovalConfirmed && !value.collectionApprovalEvidenceReference)
      ctx.addIssue({
        code: "custom",
        message: "Razorpay BGV collection approval evidence/reference is required",
      });
    if (value.disbursementApprovalConfirmed && !value.disbursementApprovalEvidenceReference)
      ctx.addIssue({
        code: "custom",
        message: "Razorpay provider-disbursement approval evidence/reference is required",
      });
    if (
      value.minAmountMinor !== undefined &&
      value.maxAmountMinor !== undefined &&
      value.minAmountMinor > value.maxAmountMinor
    )
      ctx.addIssue({ code: "custom", message: "Minimum amount cannot exceed maximum amount" });
  });

app.http("admin-razorpay-verification-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/integrations/razorpay/verification",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "integrations.manage");
      const database = getDatabase();
      const [collection, disbursement, settings] = await Promise.all([
        database.paymentCapabilityApproval.findUnique({
          where: {
            provider_capability: {
              provider: "razorpay",
              capability: "verification_marketplace_collection",
            },
          },
        }),
        database.paymentCapabilityApproval.findUnique({
          where: {
            provider_capability: {
              provider: "razorpayx",
              capability: "verification_provider_disbursement",
            },
          },
        }),
        database.appSetting.findMany({
          where: {
            key: {
              in: [
                "payments.razorpay.verification.minAmountMinor",
                "payments.razorpay.verification.maxAmountMinor",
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
        },
        minAmountMinor: Number(byKey.get("payments.razorpay.verification.minAmountMinor") || 0),
        maxAmountMinor: byKey.get("payments.razorpay.verification.maxAmountMinor")
          ? Number(byKey.get("payments.razorpay.verification.maxAmountMinor"))
          : null,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-razorpay-verification-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/integrations/razorpay/verification",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "integrations.manage");
      const input = await parseBody(request, VerificationBillingConfig);
      const database = getDatabase();
      await database.$transaction(async (tx) => {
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
            where: {
              provider_capability: {
                provider:
                  capability.key === "verification_provider_disbursement"
                    ? "razorpayx"
                    : "razorpay",
                capability: capability.key,
              },
            },
            update: {
              status: capability.approved ? "approved" : "disabled",
              evidenceReference: capability.evidence ?? null,
              approvedAt: capability.approved ? new Date() : null,
              updatedByIdentityId: actor.identityId,
            },
            create: {
              provider:
                capability.key === "verification_provider_disbursement" ? "razorpayx" : "razorpay",
              capability: capability.key,
              status: capability.approved ? "approved" : "disabled",
              evidenceReference: capability.evidence ?? null,
              approvedAt: capability.approved ? new Date() : null,
              updatedByIdentityId: actor.identityId,
            },
          });
        }
        for (const [key, value, type] of [
          [
            "payments.razorpay.verification.minAmountMinor",
            String(input.minAmountMinor ?? 0),
            "number",
          ],
          [
            "payments.razorpay.verification.maxAmountMinor",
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
            action: "integration.razorpay.verification.configure",
            entityType: "PaymentCapabilityApproval",
            metadataText: JSON.stringify({
              collectionApprovalConfirmed: input.collectionApprovalConfirmed,
              disbursementApprovalConfirmed: input.disbursementApprovalConfirmed,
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
  const database = getDatabase();
  if (input.planVersionId) {
    const version = await database.planVersion.findUniqueOrThrow({
      where: { id: input.planVersionId },
      include: { plan: true },
    });
    if (version.plan.audience !== input.audience) throw new Error("coupon_plan_audience_mismatch");
    if (input.planId && input.planId !== version.planId)
      throw new Error("coupon_plan_scope_mismatch");
    return { restrictedToProductIds: [] as string[] };
  }
  if (input.planId) {
    const plan = await database.planDefinition.findUniqueOrThrow({ where: { id: input.planId } });
    if (plan.audience !== input.audience) throw new Error("coupon_plan_audience_mismatch");
  }
  // Plan-family and audience restrictions are additionally enforced server-side
  // at checkout. Only a version-specific coupon can be safely pinned to a Razorpay
  // product ID without making future plan versions unexpectedly ineligible.
  return { restrictedToProductIds: [] as string[] };
}

async function syncCoupon(couponId: string) {
  const database = getDatabase();
  // Coupon enforcement and redemption accounting are application-owned. Razorpay
  // receives the final discounted amount through the payment link request.
  return database.couponDefinition.update({
    where: { id: couponId },
    data: {
      providerDiscountId: null,
      providerSyncStatus: "not_required",
      providerSyncError: null,
    },
  });
}

app.http("admin-coupons-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/coupons",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "commercial.manage");
      return success(
        await getDatabase().couponDefinition.findMany({ orderBy: { createdAt: "desc" } }),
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
      const coupon = await getDatabase().couponDefinition.create({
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
      await getDatabase().auditLog.create({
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
      const current = await getDatabase().couponDefinition.findUniqueOrThrow({
        where: { id: couponId },
      });
      if (body.enabled && current.providerSyncStatus !== "synced")
        throw new Error("coupon_provider_not_synced");
      const updated = await getDatabase().couponDefinition.update({
        where: { id: couponId },
        data: { enabled: body.enabled },
      });
      await getDatabase().auditLog.create({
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
      const current = await getDatabase().couponDefinition.findUniqueOrThrow({
        where: { id: couponId },
      });
      if (current.providerDiscountId)
        throw new Error("coupon_already_synced_create_new_code_for_term_changes");
      const synced = await syncCoupon(couponId);
      await getDatabase().auditLog.create({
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
