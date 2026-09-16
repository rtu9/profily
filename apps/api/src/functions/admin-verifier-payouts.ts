import { randomUUID } from "node:crypto";
import { getPrisma } from "@app/db";
import type { VerifierDisbursementResult } from "@app/integrations";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { parseBody, success, toError } from "../http.js";
import { dodoVerifierDisbursements } from "../runtime.js";

const CreatePayout = z.object({
  verifierId: z.string().min(1),
  ticketCandidateIds: z
    .array(z.string().min(1))
    .min(1)
    .max(500)
    .superRefine((ids, ctx) => {
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({ code: "custom", message: "Ticket candidate IDs must be unique" });
    }),
});

const RecipientConfig = z.object({
  externalRecipientId: z.string().trim().min(1).max(255),
  status: z.enum(["pending", "verified", "active", "on_hold", "disabled"]),
  country: z
    .string()
    .trim()
    .length(2)
    .transform((value) => value.toUpperCase())
    .optional(),
  currency: z
    .string()
    .trim()
    .length(3)
    .transform((value) => value.toUpperCase())
    .optional(),
});

app.http("admin-verifier-payout-recipient-put", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/verifier-payouts/verifiers/{verifierId}/recipient",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.payout.manage");
      const verifierId = z.string().min(1).parse(request.params.verifierId);
      const input = await parseBody(request, RecipientConfig);
      const prisma = getPrisma();
      const verifier = await prisma.verifierProfile.update({
        where: { id: verifierId },
        data: {
          payoutProvider: "dodo",
          externalPayoutRecipientId: input.externalRecipientId,
          payoutRecipientStatus: input.status,
          payoutCountry: input.country ?? null,
          payoutCurrency: input.currency ?? null,
          payoutRecipientUpdatedAt: new Date(),
        },
      });
      await prisma.auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "verification.payout.recipient.configure",
          entityType: "VerifierProfile",
          entityId: verifierId,
          metadataText: JSON.stringify({
            provider: "dodo",
            status: input.status,
            country: input.country ?? null,
            currency: input.currency ?? null,
          }),
        },
      });
      return success({
        verifierId: verifier.id,
        provider: verifier.payoutProvider,
        recipientStatus: verifier.payoutRecipientStatus,
        country: verifier.payoutCountry,
        currency: verifier.payoutCurrency,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verifier-payables", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/verifier-payouts/payables",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "verification.payout.manage");
      const verifierId = request.query.get("verifierId") ?? undefined;
      const prisma = getPrisma();
      const [items, adjustments, payouts] = await Promise.all([
        prisma.verificationTicketCandidate.findMany({
          where: {
            verifierPayableStatus: "payable",
            payoutLine: null,
            ...(verifierId ? { ticket: { verifierId } } : {}),
          },
          select: {
            id: true,
            ticketId: true,
            candidateId: true,
            verificationStatus: true,
            verifierPayableMinor: true,
            verifierPayableEarnedAt: true,
            refundAmountMinor: true,
            ticket: {
              select: {
                verifierId: true,
                quotedCurrency: true,
                closedAt: true,
                paymentStatus: true,
              },
            },
          },
          orderBy: { verifierPayableEarnedAt: "asc" },
        }),
        prisma.verifierBalanceAdjustment.findMany({
          where: { status: "open", ...(verifierId ? { verifierId } : {}) },
          orderBy: { createdAt: "asc" },
        }),
        prisma.verifierPayout.findMany({
          ...(verifierId ? { where: { verifierId } } : {}),
          select: {
            id: true,
            verifierId: true,
            currency: true,
            amountMinor: true,
            status: true,
            provider: true,
            providerStatus: true,
            providerPayoutId: true,
            requestedAt: true,
            settledAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);
      return success({ items, adjustments, payouts });
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verifier-payout-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/verifier-payouts",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.payout.manage");
      const input = await parseBody(request, CreatePayout);
      const prisma = getPrisma();
      const payout = await prisma.$transaction(async (tx) => {
        const verifier = await tx.verifierProfile.findUniqueOrThrow({
          where: { id: input.verifierId },
        });
        const items = await tx.verificationTicketCandidate.findMany({
          where: { id: { in: input.ticketCandidateIds }, ticket: { verifierId: input.verifierId } },
          include: { payoutLine: true, ticket: true },
        });
        if (items.length !== input.ticketCandidateIds.length)
          throw new Error("payout_item_not_found");
        if (
          items.some(
            (item) =>
              item.verifierPayableStatus !== "payable" ||
              item.payoutLine ||
              !item.verifierPayableMinor ||
              item.refundAmountMinor > 0 ||
              !new Set(["approved", "rejected"]).has(item.verificationStatus) ||
              item.ticket.paymentStatus !== "paid" ||
              !item.ticket.quotedCurrency,
          )
        )
          throw new Error("payout_item_not_payable");

        const currencies = new Set(items.map((item) => item.ticket.quotedCurrency));
        if (currencies.size !== 1) throw new Error("payout_currency_mismatch");
        const currency = items[0]?.ticket.quotedCurrency;
        if (!currency) throw new Error("payout_currency_missing");
        if (verifier.payoutCurrency && verifier.payoutCurrency !== currency)
          throw new Error("verifier_payout_currency_mismatch");

        // All open adjustments for this verifier/currency are mandatory in the
        // next batch. An admin cannot cherry-pick positive adjustments while
        // deferring chargeback/refund debits, which would overpay the verifier.
        const adjustments = await tx.verifierBalanceAdjustment.findMany({
          where: { verifierId: input.verifierId, currency, status: "open" },
          orderBy: { createdAt: "asc" },
        });
        const itemAmount = items.reduce((sum, item) => sum + (item.verifierPayableMinor ?? 0), 0);
        const adjustmentAmount = adjustments.reduce(
          (sum, adjustment) => sum + adjustment.amountMinor,
          0,
        );
        const amountMinor = itemAmount + adjustmentAmount;
        if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0)
          throw new Error("payout_amount_must_be_positive");

        const created = await tx.verifierPayout.create({
          data: {
            verifierId: input.verifierId,
            currency,
            amountMinor,
            provider: "dodo",
            providerIdempotencyKey: `verification-payout:${randomUUID()}`,
            recipientReferenceSnapshot: verifier.externalPayoutRecipientId,
            status: "draft",
            providerStatus: "not_submitted",
            requestedByIdentityId: actor.identityId,
            lines: {
              create: items.map((item) => ({
                ticketId: item.ticketId,
                ticketCandidateId: item.id,
                verifierAmountMinor: item.verifierPayableMinor ?? 0,
              })),
            },
          },
          include: { lines: true },
        });
        await tx.verificationTicketCandidate.updateMany({
          where: { id: { in: items.map((item) => item.id) } },
          data: { verifierPayableStatus: "allocated" },
        });
        if (adjustments.length) {
          await tx.verifierBalanceAdjustment.updateMany({
            where: { id: { in: adjustments.map((adjustment) => adjustment.id) } },
            data: { status: "allocated", settledPayoutId: created.id },
          });
        }
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "verification.payout.create",
            entityType: "VerifierPayout",
            entityId: created.id,
            metadataText: JSON.stringify({
              provider: "dodo",
              verifierId: input.verifierId,
              amountMinor,
              currency,
              itemCount: items.length,
              adjustmentCount: adjustments.length,
            }),
          },
        });
        return created;
      });
      return success(payout, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

async function blockPayout(
  payoutId: string,
  actorIdentityId: string,
  code: string,
  reason: string,
) {
  const prisma = getPrisma();
  const blocked = await prisma.verifierPayout.update({
    where: { id: payoutId },
    data: {
      status: "blocked",
      providerStatus: "blocked",
      providerFailureCode: code,
      providerFailureReason: reason.slice(0, 1200),
    },
  });
  await prisma.auditLog.create({
    data: {
      actorIdentityId,
      action: "verification.payout.blocked",
      entityType: "VerifierPayout",
      entityId: payoutId,
      metadataText: JSON.stringify({ reason: code }),
    },
  });
  return blocked;
}

app.http("admin-verifier-payout-submit", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/verifier-payouts/{payoutId}/submit",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.payout.manage");
      const payoutId = z.string().min(1).parse(request.params.payoutId);
      const prisma = getPrisma();
      const [payout, capability] = await Promise.all([
        prisma.verifierPayout.findUniqueOrThrow({
          where: { id: payoutId },
          include: {
            verifier: true,
            lines: { include: { ticketCandidate: true, ticket: true } },
            adjustments: true,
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
      ]);
      if (!new Set(["draft", "blocked", "failed"]).has(payout.status))
        throw new Error("payout_not_submittable");
      if (capability?.status !== "approved")
        throw new Error("dodo_verifier_disbursement_not_approved");
      if (
        !payout.verifier.externalPayoutRecipientId ||
        !new Set(["verified", "active"]).has(payout.verifier.payoutRecipientStatus)
      )
        throw new Error("verifier_dodo_recipient_not_ready");
      if (
        payout.recipientReferenceSnapshot &&
        payout.recipientReferenceSnapshot !== payout.verifier.externalPayoutRecipientId
      )
        throw new Error("verifier_recipient_changed_recreate_payout");

      // Revalidate every financial line immediately before the external side
      // effect. A refund, dispute, consent withdrawal or moderation action may
      // have happened after this draft was created.
      const invalidLine = payout.lines.find(
        (line) =>
          line.ticketCandidate.verifierPayableStatus !== "allocated" ||
          line.ticketCandidate.verificationStatus === "cancelled" ||
          line.ticketCandidate.refundAmountMinor > 0 ||
          !new Set(["approved", "rejected"]).has(line.ticketCandidate.verificationStatus) ||
          line.ticket.paymentStatus !== "paid" ||
          line.ticket.quotedCurrency !== payout.currency ||
          line.verifierAmountMinor !== line.ticketCandidate.verifierPayableMinor,
      );
      if (invalidLine) {
        return success(
          await blockPayout(
            payoutId,
            actor.identityId,
            "PAYOUT_REVALIDATION_FAILED",
            `Payout item ${invalidLine.ticketCandidateId} changed after batch creation. Cancel and recreate the batch.`,
          ),
        );
      }
      const invalidAdjustment = payout.adjustments.find(
        (adjustment) =>
          adjustment.status !== "allocated" ||
          adjustment.settledPayoutId !== payout.id ||
          adjustment.currency !== payout.currency,
      );
      if (invalidAdjustment) {
        return success(
          await blockPayout(
            payoutId,
            actor.identityId,
            "PAYOUT_ADJUSTMENT_CHANGED",
            `Adjustment ${invalidAdjustment.id} is no longer allocated to this batch.`,
          ),
        );
      }
      const recomputedAmount =
        payout.lines.reduce(
          (sum, line) => sum + line.verifierAmountMinor + line.adjustmentMinor,
          0,
        ) + payout.adjustments.reduce((sum, adjustment) => sum + adjustment.amountMinor, 0);
      if (recomputedAmount !== payout.amountMinor || recomputedAmount <= 0) {
        return success(
          await blockPayout(
            payoutId,
            actor.identityId,
            "PAYOUT_AMOUNT_CHANGED",
            "The immutable batch amount no longer matches its financial lines.",
          ),
        );
      }

      const recipientReference =
        payout.recipientReferenceSnapshot ?? payout.verifier.externalPayoutRecipientId;
      const provider = await dodoVerifierDisbursements();
      if (!provider.publicApiAvailable) {
        const blocked = await prisma.verifierPayout.update({
          where: { id: payoutId },
          data: {
            status: "blocked",
            providerStatus: "api_unavailable",
            recipientReferenceSnapshot: recipientReference,
            providerFailureCode: "DODO_DISBURSEMENT_API_UNAVAILABLE",
            providerFailureReason:
              "Dodo Distribution is the required second-leg provider, but the verified public SDK/API contract for merchant-initiated third-party disbursement is not available to this adapter yet.",
            requestedByIdentityId: actor.identityId,
          },
        });
        await prisma.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "verification.payout.blocked",
            entityType: "VerifierPayout",
            entityId: payoutId,
            metadataText: JSON.stringify({ reason: blocked.providerFailureCode }),
          },
        });
        return success(blocked);
      }

      // Claim before the Dodo side effect. Retrying the same batch retains the
      // same provider idempotency key; a second admin click cannot submit it.
      const claimed = await prisma.verifierPayout.updateMany({
        where: {
          id: payoutId,
          status: { in: ["draft", "blocked", "failed"] },
          providerPayoutId: null,
        },
        data: {
          status: "submitting",
          providerStatus: "submitting",
          recipientReferenceSnapshot: recipientReference,
          requestedByIdentityId: actor.identityId,
          requestedAt: payout.requestedAt ?? new Date(),
          providerFailureCode: null,
          providerFailureReason: null,
        },
      });
      if (claimed.count !== 1) throw new Error("payout_submission_already_claimed");

      let result: VerifierDisbursementResult;
      try {
        result = await provider.submit({
          recipientReference,
          amountMinor: payout.amountMinor,
          currency: payout.currency,
          idempotencyKey: payout.providerIdempotencyKey,
          description: `Verification payout ${payout.id}`,
          metadata: { local_payout_id: payout.id, verifier_id: payout.verifierId },
        });
      } catch (cause) {
        // Submission errors may be ambiguous after the request left our process.
        // Keep the idempotency key fixed so provider reconciliation/retry cannot
        // double-pay the verifier.
        await prisma.verifierPayout.update({
          where: { id: payoutId },
          data: {
            status: "failed",
            providerStatus: "submission_unknown",
            providerFailureCode: "DODO_DISBURSEMENT_SUBMIT_FAILED",
            providerFailureReason:
              cause instanceof Error
                ? cause.message.slice(0, 1200)
                : "Unknown Dodo disbursement submission failure",
          },
        });
        throw cause;
      }

      const settled = result.status === "succeeded";
      const updated = await prisma.$transaction(async (tx) => {
        const row = await tx.verifierPayout.update({
          where: { id: payoutId },
          data: {
            status: settled ? "paid" : "processing",
            providerPayoutId: result.providerPayoutId,
            providerStatus: result.rawStatus ?? result.status,
            providerFailureCode: null,
            providerFailureReason: null,
            settledAt: settled ? new Date() : null,
          },
        });
        if (settled) {
          await tx.verificationTicketCandidate.updateMany({
            where: {
              id: { in: payout.lines.map((line) => line.ticketCandidateId) },
              verifierPayableStatus: "allocated",
            },
            data: { verifierPayableStatus: "paid" },
          });
          if (payout.adjustments.length) {
            await tx.verifierBalanceAdjustment.updateMany({
              where: { id: { in: payout.adjustments.map((adjustment) => adjustment.id) } },
              data: { status: "settled", settledAt: new Date() },
            });
          }
        }
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "verification.payout.submit",
            entityType: "VerifierPayout",
            entityId: payoutId,
            metadataText: JSON.stringify({
              provider: "dodo",
              providerPayoutId: result.providerPayoutId,
              providerStatus: result.status,
            }),
          },
        });
        return row;
      });
      return success(updated);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verifier-payout-cancel", {
  methods: ["DELETE"],
  authLevel: "anonymous",
  route: "admin/verifier-payouts/{payoutId}",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "verification.payout.manage");
      const payoutId = z.string().min(1).parse(request.params.payoutId);
      const prisma = getPrisma();
      await prisma.$transaction(async (tx) => {
        const payout = await tx.verifierPayout.findUniqueOrThrow({
          where: { id: payoutId },
          include: { lines: true, adjustments: true },
        });
        if (!new Set(["draft", "blocked", "failed"]).has(payout.status) || payout.providerPayoutId)
          throw new Error("payout_cannot_be_cancelled");
        await tx.verificationTicketCandidate.updateMany({
          where: {
            id: { in: payout.lines.map((line) => line.ticketCandidateId) },
            verifierPayableStatus: "allocated",
          },
          data: { verifierPayableStatus: "payable" },
        });
        if (payout.adjustments.length) {
          await tx.verifierBalanceAdjustment.updateMany({
            where: { id: { in: payout.adjustments.map((adjustment) => adjustment.id) } },
            data: { status: "open", settledPayoutId: null },
          });
        }
        await tx.verifierPayout.delete({ where: { id: payoutId } });
        await tx.auditLog.create({
          data: {
            actorIdentityId: actor.identityId,
            action: "verification.payout.cancel",
            entityType: "VerifierPayout",
            entityId: payoutId,
          },
        });
      });
      return success({ cancelled: true });
    } catch (error) {
      return toError(error);
    }
  },
});
