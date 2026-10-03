import { createHash, randomUUID } from "node:crypto";
import { getDatabase } from "@app/db";
import type { VerifierDisbursementResult } from "@app/integrations";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { parseBody, success, toError } from "../http.js";
import { razorpayxVerifierDisbursements } from "../runtime.js";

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
      const database = getDatabase();
      const verifier = await database.verifierProfile.update({
        where: { id: verifierId },
        data: {
          payoutProvider: "razorpayx",
          externalPayoutRecipientId: input.externalRecipientId,
          payoutRecipientStatus: input.status,
          payoutCountry: input.country ?? null,
          payoutCurrency: input.currency ?? null,
          payoutRecipientUpdatedAt: new Date(),
        },
      });
      await database.auditLog.create({
        data: {
          actorIdentityId: actor.identityId,
          action: "verification.payout.recipient.configure",
          entityType: "VerifierProfile",
          entityId: verifierId,
          metadataText: JSON.stringify({
            provider: "razorpayx",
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
      const database = getDatabase();
      const [items, adjustments, payouts] = await Promise.all([
        database.verificationTicketCandidate.findMany({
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
        database.verifierBalanceAdjustment.findMany({
          where: { status: "open", ...(verifierId ? { verifierId } : {}) },
          orderBy: { createdAt: "asc" },
        }),
        database.verifierPayout.findMany({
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
      const database = getDatabase();
      const payout = await database.$transaction(async (tx) => {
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
            provider: "razorpayx",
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
              provider: "razorpayx",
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
  const database = getDatabase();
  const blocked = await database.verifierPayout.update({
    where: { id: payoutId },
    data: {
      status: "blocked",
      providerStatus: "blocked",
      providerFailureCode: code,
      providerFailureReason: reason.slice(0, 1200),
    },
  });
  await database.auditLog.create({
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
      const database = getDatabase();
      const [payout, capability] = await Promise.all([
        database.verifierPayout.findUniqueOrThrow({
          where: { id: payoutId },
          include: {
            verifier: true,
            lines: { include: { ticketCandidate: true, ticket: true } },
            adjustments: true,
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
      ]);
      if (!new Set(["draft", "blocked", "failed"]).has(payout.status))
        throw new Error("payout_not_submittable");
      if (capability?.status !== "approved")
        throw new Error("razorpay_verifier_disbursement_not_approved");
      if (
        !payout.verifier.externalPayoutRecipientId ||
        !new Set(["verified", "active"]).has(payout.verifier.payoutRecipientStatus)
      )
        throw new Error("verifier_razorpay_recipient_not_ready");
      if (
        payout.recipientReferenceSnapshot &&
        payout.recipientReferenceSnapshot !== payout.verifier.externalPayoutRecipientId
      )
        throw new Error("verifier_recipient_changed_recreate_payout");

      // Revalidate every financial line immediately before the external side
      // effect. A refund, dispute, consent withdrawal or moderation action may
      // have happened after this draft was created.
      const invalidLine = payout.lines.find(
        (line: any) =>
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
        (adjustment: any) =>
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
          (sum: number, line: any) => sum + line.verifierAmountMinor + line.adjustmentMinor,
          0,
        ) +
        payout.adjustments.reduce(
          (sum: number, adjustment: any) => sum + adjustment.amountMinor,
          0,
        );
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
      const provider = await razorpayxVerifierDisbursements();

      // Claim before the Razorpay side effect. Retrying the same batch retains the
      // same provider idempotency key; a second admin click cannot submit it.
      const claimed = await database.verifierPayout.updateMany({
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
        await database.verifierPayout.update({
          where: { id: payoutId },
          data: {
            status: "failed",
            providerStatus: "submission_unknown",
            providerFailureCode: "RAZORPAYX_DISBURSEMENT_SUBMIT_FAILED",
            providerFailureReason:
              cause instanceof Error
                ? cause.message.slice(0, 1200)
                : "Unknown Razorpay disbursement submission failure",
          },
        });
        throw cause;
      }

      const settled = result.status === "succeeded";
      const updated = await database.$transaction(async (tx) => {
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
              id: { in: payout.lines.map((line: any) => line.ticketCandidateId) },
              verifierPayableStatus: "allocated",
            },
            data: { verifierPayableStatus: "paid" },
          });
          if (payout.adjustments.length) {
            await tx.verifierBalanceAdjustment.updateMany({
              where: { id: { in: payout.adjustments.map((adjustment: any) => adjustment.id) } },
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
              provider: "razorpayx",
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
      const database = getDatabase();
      await database.$transaction(async (tx) => {
        const payout = await tx.verifierPayout.findUniqueOrThrow({
          where: { id: payoutId },
          include: { lines: true, adjustments: true },
        });
        if (!new Set(["draft", "blocked", "failed"]).has(payout.status) || payout.providerPayoutId)
          throw new Error("payout_cannot_be_cancelled");
        await tx.verificationTicketCandidate.updateMany({
          where: {
            id: { in: payout.lines.map((line: any) => line.ticketCandidateId) },
            verifierPayableStatus: "allocated",
          },
          data: { verifierPayableStatus: "payable" },
        });
        if (payout.adjustments.length) {
          await tx.verifierBalanceAdjustment.updateMany({
            where: { id: { in: payout.adjustments.map((adjustment: any) => adjustment.id) } },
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

const RazorpayXPayoutWebhook = z.object({
  type: z.enum([
    "payout.processed",
    "payout.failed",
    "payout.reversed",
    "payout.cancelled",
    "payout.queued",
    "payout.pending",
    "payout.processing",
  ]),
  timestamp: z.date(),
  data: z.object({
    payout_id: z.string().min(1),
    status: z.string().min(1),
    amount: z.number().int().nonnegative(),
    currency: z.string().length(3),
    metadata: z.record(z.string(), z.string()),
  }),
});

app.http("razorpayx-payout-webhook", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "billing/razorpayx/webhook",
  handler: async (request) => {
    const database = getDatabase();
    let receiptId: string | undefined;
    try {
      const raw = await request.text();
      const headers = Object.fromEntries(request.headers.entries());
      const provider = await razorpayxVerifierDisbursements();
      const event = RazorpayXPayoutWebhook.parse(provider.verifyWebhook(raw, headers));
      const externalEventId = z.string().min(1).parse(headers["x-razorpay-event-id"]);
      const payloadHash = createHash("sha256").update(raw).digest("hex");
      const receipt = await database.webhookReceipt.upsert({
        where: { provider_externalEventId: { provider: "razorpayx", externalEventId } },
        update: {},
        create: {
          provider: "razorpayx",
          externalEventId,
          eventType: event.type,
          payloadHash,
          providerTimestamp: event.timestamp,
          status: "pending",
        },
      });
      receiptId = receipt.id;
      if (receipt.payloadHash !== payloadHash) throw new Error("webhook_id_payload_mismatch");
      if (receipt.status === "processed" && receipt.processedAt)
        return success({ duplicate: true });

      const claimed = await database.webhookReceipt.updateMany({
        where: {
          id: receipt.id,
          OR: [
            { status: { in: ["pending", "failed"] } },
            {
              status: "processing",
              processingStartedAt: { lt: new Date(Date.now() - 5 * 60_000) },
            },
          ],
        },
        data: { status: "processing", processingStartedAt: new Date(), lastError: null },
      });
      if (claimed.count !== 1) return success({ received: true, processing: true });

      await database.$transaction(async (tx) => {
        const payout = await tx.verifierPayout.findUnique({
          where: { providerPayoutId: event.data.payout_id },
          include: { lines: true, adjustments: true },
        });
        if (!payout) throw new Error("razorpayx_payout_not_found");
        if (payout.provider !== "razorpayx") throw new Error("payout_provider_mismatch");
        if (payout.amountMinor !== event.data.amount)
          throw new Error("razorpayx_payout_amount_mismatch");
        if (payout.currency !== event.data.currency)
          throw new Error("razorpayx_payout_currency_mismatch");

        const isProcessed = event.type === "payout.processed";
        const isReversed = event.type === "payout.reversed";
        const isFailed = event.type === "payout.failed" || event.type === "payout.cancelled";
        const nextStatus = isProcessed
          ? "paid"
          : isReversed
            ? "reversed"
            : isFailed
              ? "failed"
              : "processing";
        await tx.verifierPayout.update({
          where: { id: payout.id },
          data: {
            status: nextStatus,
            providerStatus: event.data.status,
            ...(isProcessed
              ? { settledAt: payout.settledAt ?? new Date(), providerFailureCode: null }
              : isReversed
                ? {
                    providerFailureCode: "RAZORPAYX_PAYOUT_REVERSED",
                    providerFailureReason: "Provider reversed a previously submitted payout",
                  }
                : isFailed
                  ? {
                      providerFailureCode: "RAZORPAYX_PAYOUT_FAILED",
                      providerFailureReason: "Provider reported a terminal payout failure",
                    }
                  : {}),
          },
        });
        if (isProcessed) {
          await tx.verificationTicketCandidate.updateMany({
            where: {
              id: {
                in: payout.lines.map(
                  (line: { ticketCandidateId: string }) => line.ticketCandidateId,
                ),
              },
              verifierPayableStatus: "allocated",
            },
            data: { verifierPayableStatus: "paid" },
          });
          if (payout.adjustments.length) {
            await tx.verifierBalanceAdjustment.updateMany({
              where: {
                id: { in: payout.adjustments.map((adjustment: { id: string }) => adjustment.id) },
              },
              data: { status: "settled", settledAt: payout.settledAt ?? new Date() },
            });
          }
        }
        await tx.auditLog.create({
          data: {
            action: "verification.payout.webhook",
            entityType: "VerifierPayout",
            entityId: payout.id,
            metadataText: JSON.stringify({
              provider: "razorpayx",
              providerPayoutId: event.data.payout_id,
              eventType: event.type,
              providerStatus: event.data.status,
            }),
          },
        });
        await tx.webhookReceipt.update({
          where: { id: receipt.id },
          data: { status: "processed", processedAt: new Date(), lastError: null },
        });
      });
      return success({ received: true });
    } catch (error) {
      if (receiptId) {
        try {
          await database.webhookReceipt.update({
            where: { id: receiptId },
            data: {
              status: "failed",
              lastError:
                error instanceof Error ? error.message.slice(0, 1200) : "unknown_webhook_error",
            },
          });
        } catch {
          // Preserve the provider error so it can retry the same event.
        }
      }
      return toError(error);
    }
  },
});
