import { randomUUID } from "node:crypto";
import { getPrisma } from "@app/db";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { success, toError } from "../http.js";
import { dodo } from "../runtime.js";

const IN_FLIGHT_REFUND_STATES = new Set([
  "pending",
  "submitting",
  "submitted",
  "processing",
  "review",
  "succeeded",
  "submission_unknown",
]);

async function setting(key: string): Promise<string | null> {
  return (await getPrisma().appSetting.findUnique({ where: { key } }))?.valueText ?? null;
}

async function markRefundFailure(input: {
  requestId: string;
  ticketCandidateId: string;
  code: string;
  reason: string;
  ambiguous?: boolean;
}) {
  const prisma = getPrisma();
  const status = input.ambiguous ? "submission_unknown" : "failed";
  await prisma.$transaction(async (tx) => {
    await tx.verificationRefundRequest.update({
      where: { id: input.requestId },
      data: {
        status,
        providerStatus: status,
        providerFailureCode: input.code,
        providerFailureReason: input.reason.slice(0, 1200),
      },
    });
    await tx.verificationTicketCandidate.update({
      where: { id: input.ticketCandidateId },
      data: { financialStatus: input.ambiguous ? "refund_review" : "refund_due" },
    });
  });
}

async function submitCandidateRefund(
  ticketCandidateId: string,
  requestedByIdentityId: string | null,
  allowRetry: boolean,
) {
  const prisma = getPrisma();
  const item = await prisma.verificationTicketCandidate.findUniqueOrThrow({
    where: { id: ticketCandidateId },
    include: {
      ticket: true,
      refundRequests: { orderBy: { requestedAt: "desc" }, take: 1 },
    },
  });
  const latest = item.refundRequests[0];
  if (latest && IN_FLIGHT_REFUND_STATES.has(latest.status)) return latest;
  if (latest?.status === "failed" && !allowRetry) throw new Error("refund_retry_requires_admin");
  if (item.financialStatus !== "refund_due") throw new Error("verification_refund_not_due");
  if (item.verifierPayableStatus === "paid")
    throw new Error("verification_refund_requires_financial_review_after_payout");
  if (!item.ticket.providerPaymentId || !item.ticket.paymentReferenceId)
    throw new Error("verification_payment_reference_missing");
  if (!item.ticket.quotedCurrency) throw new Error("verification_refund_currency_missing");

  const requestedAmountMinor = (item.baseAmountMinor ?? 0) + (item.commissionAmountMinor ?? 0);
  if (!Number.isSafeInteger(requestedAmountMinor) || requestedAmountMinor <= 0)
    throw new Error("verification_refund_amount_invalid");

  const payment = await prisma.paymentRecord.findUniqueOrThrow({
    where: { id: item.ticket.paymentReferenceId },
  });
  if (
    payment.externalPaymentId !== item.ticket.providerPaymentId ||
    payment.purpose !== "background_verification" ||
    payment.purposeReferenceId !== item.ticketId
  ) {
    throw new Error("verification_refund_payment_mismatch");
  }
  if (!payment.succeededAt) throw new Error("verification_refund_payment_not_succeeded");
  if (payment.disputed) throw new Error("verification_refund_payment_disputed");
  if (payment.currency !== item.ticket.quotedCurrency)
    throw new Error("verification_refund_currency_mismatch");
  if (payment.succeededAt.getTime() < Date.now() - 30 * 86_400_000) {
    await prisma.verificationTicketCandidate.update({
      where: { id: item.id },
      data: { financialStatus: "refund_review" },
    });
    throw new Error("dodo_refund_window_expired");
  }

  const claimed = await prisma.verificationTicketCandidate.updateMany({
    where: { id: item.id, financialStatus: "refund_due" },
    data: { financialStatus: "refund_submitting", verifierPayableStatus: "held" },
  });
  if (claimed.count !== 1) throw new Error("refund_submission_already_claimed");

  const requestRow = await prisma.verificationRefundRequest.create({
    data: {
      ticketCandidateId: item.id,
      provider: "dodo",
      externalPaymentId: payment.externalPaymentId,
      requestedAmountMinor,
      currency: payment.currency,
      status: "pending",
      reason:
        item.consentStatus === "denied"
          ? "Candidate did not consent to verification"
          : "Verification SLA refund policy",
      localIdempotencyKey: `verification-refund:${randomUUID()}`,
      requestedByIdentityId,
    },
  });

  let providerLineItemId: string;
  try {
    const provider = await dodo();
    const [lineItems, configuredProductId] = await Promise.all([
      provider.retrieveRefundableLineItems(payment.externalPaymentId),
      setting("payments.dodo.verification.dynamicProductId"),
    ]);
    const exact = configuredProductId
      ? lineItems.find((line) => line.itemId === configuredProductId)
      : undefined;
    const line = exact ?? (lineItems.length === 1 ? lineItems[0] : undefined);
    if (!line) {
      await markRefundFailure({
        requestId: requestRow.id,
        ticketCandidateId: item.id,
        code: "DODO_REFUND_LINE_AMBIGUOUS",
        reason: "Could not identify the Dodo BGV payment line item deterministically.",
      });
      throw new Error("dodo_refund_line_ambiguous");
    }
    providerLineItemId = line.itemId;
    if (line.refundableAmountMinor < requestedAmountMinor) {
      await markRefundFailure({
        requestId: requestRow.id,
        ticketCandidateId: item.id,
        code: "DODO_REFUND_AMOUNT_UNAVAILABLE",
        reason: `Requested ${requestedAmountMinor} ${payment.currency}, but Dodo reports only ${line.refundableAmountMinor} refundable on the BGV line.`,
      });
      throw new Error("dodo_refundable_amount_insufficient");
    }

    await prisma.verificationRefundRequest.update({
      where: { id: requestRow.id },
      data: {
        status: "submitting",
        providerStatus: "submitting",
        providerLineItemId,
        submittedAt: new Date(),
      },
    });

    let result: Awaited<ReturnType<typeof provider.createRefund>>;
    try {
      result = await provider.createRefund({
        paymentId: payment.externalPaymentId,
        items: [
          { itemId: providerLineItemId, amountMinor: requestedAmountMinor, taxInclusive: false },
        ],
        reason: requestRow.reason,
        metadata: {
          purpose: "background_verification_candidate_refund",
          verificationTicketId: item.ticketId,
          verificationTicketCandidateId: item.id,
          verificationRefundRequestId: requestRow.id,
        },
      });
    } catch (cause) {
      await markRefundFailure({
        requestId: requestRow.id,
        ticketCandidateId: item.id,
        code: "DODO_REFUND_SUBMISSION_UNKNOWN",
        reason: cause instanceof Error ? cause.message : "Unknown Dodo refund submission failure",
        ambiguous: true,
      });
      throw cause;
    }

    const terminalFailure = result.status === "failed";
    const updated = await prisma.$transaction(async (tx) => {
      const refundRequest = await tx.verificationRefundRequest.update({
        where: { id: requestRow.id },
        data: {
          providerRefundId: result.refundId,
          providerStatus: result.status,
          status: terminalFailure
            ? "failed"
            : result.status === "succeeded"
              ? "submitted"
              : "processing",
          providerFailureCode: terminalFailure ? "DODO_REFUND_FAILED" : null,
          providerFailureReason: terminalFailure ? "Dodo returned a failed refund status." : null,
        },
      });
      await tx.verificationTicketCandidate.update({
        where: { id: item.id },
        data: {
          financialStatus: terminalFailure ? "refund_due" : "refund_pending",
          verifierPayableStatus: "held",
        },
      });
      await tx.auditLog.create({
        data: {
          actorIdentityId: requestedByIdentityId,
          action: "verification.refund.submit",
          entityType: "VerificationRefundRequest",
          entityId: requestRow.id,
          metadataText: JSON.stringify({
            ticketCandidateId: item.id,
            provider: "dodo",
            providerRefundId: result.refundId,
            providerStatus: result.status,
            amountMinor: requestedAmountMinor,
            currency: payment.currency,
          }),
        },
      });
      return refundRequest;
    });
    return updated;
  } catch (error) {
    const row = await prisma.verificationRefundRequest.findUnique({ where: { id: requestRow.id } });
    if (row?.status === "pending") {
      await markRefundFailure({
        requestId: requestRow.id,
        ticketCandidateId: item.id,
        code: "DODO_REFUND_PREFLIGHT_FAILED",
        reason: error instanceof Error ? error.message : "Unknown Dodo refund preflight failure",
      });
    }
    throw error;
  }
}

app.http("admin-verification-refund-submit", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "admin/verification-refunds/{ticketCandidateId}/submit",
  handler: async (request) => {
    try {
      const actor = await requireAdminPermission(request, "billing.manage");
      const ticketCandidateId = z.string().min(1).parse(request.params.ticketCandidateId);
      const result = await submitCandidateRefund(ticketCandidateId, actor.identityId, true);
      return success(result, 202);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("admin-verification-refunds-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/verification-refunds",
  handler: async (request) => {
    try {
      await requireAdminPermission(request, "billing.manage");
      const status = request.query.get("status") ?? undefined;
      const rows = await getPrisma().verificationRefundRequest.findMany({
        ...(status ? { where: { status } } : {}),
        include: {
          ticketCandidate: {
            select: {
              ticketId: true,
              candidateId: true,
              financialStatus: true,
              verificationStatus: true,
            },
          },
        },
        orderBy: { requestedAt: "desc" },
        take: 200,
      });
      return success(rows);
    } catch (error) {
      return toError(error);
    }
  },
});

// Each timer invocation intentionally processes at most one refund. This keeps
// the serverless unit of work bounded and lets Azure scale invocations without
// coupling unrelated customer refunds into one long-running function.
app.timer("verification-refund-sweeper", {
  schedule: "0 * * * * *",
  runOnStartup: false,
  handler: async () => {
    const candidate = await getPrisma().verificationTicketCandidate.findFirst({
      where: { financialStatus: "refund_due", refundRequests: { none: {} } },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    if (!candidate) return;
    try {
      await submitCandidateRefund(candidate.id, null, false);
    } catch {
      // Failure state is persisted by submitCandidateRefund. Timer retries are
      // intentionally not used for a financial POST with an ambiguous outcome.
    }
  },
});
